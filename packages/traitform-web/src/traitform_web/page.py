"""The frontend's built page: where it is served from, whether its source builds it, its rebuild.

In a checkout the frontend's source sits beside the package (``FRONTEND_DIR``), and a backend
starting there rebuilds a page its source would not build (:func:`serving`). Every backend serving
a checkout holds a shared lock on it while it runs, and a rebuild holds the exclusive one, so no
rebuild empties the page under a backend that serves it.
"""

from __future__ import annotations

import errno
import json
import logging
import os
import shutil
import subprocess
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from filelock import ReadWriteLock, Timeout

logger = logging.getLogger(__name__)

STATIC_DIR = Path(__file__).parent / "static"
"""The frontend build's output, inside the package in a checkout, an editable install or a wheel."""

ASSETS_DIR = STATIC_DIR / "assets"
"""The bundle's assets, which its page references absolutely under Vite's default base ``/``."""

FRONTEND_DIR = Path(__file__).parents[2] / "frontend"
"""The frontend's package in a checkout; no directory beside an installed ``traitform_web``."""

# Its own folder, outside STATIC_DIR, which a build empties: SQLite writes side files beside it.
SERVING_LOCK = Path(__file__).parent / ".page-lock" / "serving.db"
"""The lock a backend serving the checkout holds shared and a rebuild holds exclusive."""


def _build_path() -> str:
    """Return the search path for npm and the build: this interpreter's folder, then the ``PATH``.

    An unset ``PATH`` reads as ``os.defpath``, as ``shutil.which`` reads it.
    """
    return os.pathsep.join(
        [str(Path(sys.executable).parent), os.environ.get("PATH", os.defpath)]
    )


UNWRITABLE = (errno.EACCES, errno.EPERM, errno.EROFS)
"""The errors a write answers for a path the account may not write, and on a read-only mount."""


def bundle_record(root: Path) -> dict[str, str]:
    """Return the build record the frontend source under ``root`` would be built with.

    The record is what ``FRONTEND_DIR``'s ``bundleSource.mjs`` prints over ``root`` when run under
    ``node``, found as the operating system finds a program: ``source``, the source's identity,
    and ``record``, the file name a build writes it to. Raises ``FileNotFoundError`` when no
    ``node`` can be started and ``CalledProcessError`` when the script fails.
    """
    return json.loads(
        subprocess.run(
            [
                "node",
                str(FRONTEND_DIR / "scripts" / "bundleSource.mjs"),
                str(root),
            ],
            capture_output=True,
            text=True,
            check=True,
        ).stdout
    )


def _built_from_source() -> bool | None:
    """Return whether ``STATIC_DIR`` holds the :func:`bundle_record` of ``FRONTEND_DIR``'s source.

    Returns ``None`` when no ``node`` can be started to read the source's record with.
    """
    try:
        current = bundle_record(FRONTEND_DIR)
    except FileNotFoundError:
        return None
    record = STATIC_DIR / current["record"]
    return (
        record.exists()
        and json.loads(record.read_text("utf-8"))["source"]
        == current["source"]
    )


def stale_bundle(not_rebuilt: str | None) -> str | None:
    """Return a sentence saying the served bundle was not built from the frontend's source.

    The bundle is ``STATIC_DIR``'s and the source ``FRONTEND_DIR``'s; the bundle is stale when
    ``STATIC_DIR`` holds no :func:`bundle_record` of the source or one of another source.
    ``not_rebuilt`` is what :func:`serving` yields: why a start that tried to rebuild the page
    did not, with what to do instead, which the sentence ends with. ``None``, for a start that
    tried nothing, ends it with the build command. Returns ``None`` for a bundle built from the
    source, for a package with no ``FRONTEND_DIR`` or an output with no page, where there is
    nothing to compare, and where no ``node`` can be started to compare them with.
    """
    if not FRONTEND_DIR.is_dir() or not (STATIC_DIR / "index.html").exists():
        return None
    if _built_from_source() is not False:
        return None
    stale = f"The frontend bundle in {STATIC_DIR} was not built from the source in {FRONTEND_DIR}"
    if not_rebuilt is None:
        return f"{stale}; run `npm --prefix {FRONTEND_DIR} run build` and hard-reload the page."
    return f"{stale}, and was not rebuilt at start: {not_rebuilt}."


def _rebuild_if_stale() -> str | None:
    """Rebuild a stale page with the frontend's own build; return why it did not, or ``None``.

    npm is the first on :func:`_build_path`, which the build runs with as its ``PATH``. The reason
    names what to do instead: no npm found, no installed frontend packages, or a build that
    failed, whose output is logged. Returns ``None`` for an output with no page, a page built from
    its source, a page it rebuilt, which it logs, and a page whose staleness cannot be read
    because no ``node`` can be started, which it logs. Holds no lock itself.
    """
    if not (STATIC_DIR / "index.html").exists():
        return None
    current = _built_from_source()
    if current is None:
        logger.warning(
            "No Node could be started, so the frontend page in %s was neither checked against "
            "nor rebuilt from the source in %s.",
            STATIC_DIR,
            FRONTEND_DIR,
        )
        return None
    if current:
        return None
    tools = _build_path()
    npm = shutil.which("npm", path=tools)
    if npm is None:
        return (
            "no npm was found beside this backend's Python or on the PATH; install Node.js, "
            "which carries npm, then start the backend again"
        )
    if not (FRONTEND_DIR / "node_modules").is_dir():
        return (
            f"the frontend's packages are not installed; run `npm --prefix {FRONTEND_DIR} ci`, "
            "then start the backend again"
        )
    built = subprocess.run(
        [npm, "run", "build"],
        cwd=FRONTEND_DIR,
        env={**os.environ, "PATH": tools},
        stdin=subprocess.DEVNULL,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if built.returncode != 0:
        logger.warning(
            "`npm run build` in %s said:\n%s%s",
            FRONTEND_DIR,
            built.stdout,
            built.stderr,
        )
        return (
            f"its build failed; run `npm --prefix {FRONTEND_DIR} run build` to see the error, "
            "fix it, then start the backend again"
        )
    logger.warning(
        "Rebuilt the frontend page in %s from the source in %s.",
        STATIC_DIR,
        FRONTEND_DIR,
    )
    return None


@contextmanager
def serving() -> Iterator[str | None]:
    """Hold the checkout's page for a backend serving it, rebuilding it first when it is stale.

    Yields why the page was not rebuilt, with what to do instead, for :func:`stale_bundle`, which
    uses it only while the page is still stale; ``None`` when nothing stopped a rebuild. In a
    package with no ``FRONTEND_DIR`` this does nothing, writes nothing and yields ``None``.
    Otherwise it takes :data:`SERVING_LOCK` exclusively without waiting and, holding it, rebuilds
    a stale page (:func:`_rebuild_if_stale`); then it waits for the shared hold and keeps it until
    the context exits. When the exclusive hold is refused, another backend serves the checkout or
    another start is rebuilding it: the page is left as it is, and the reason says so. When the
    lock's folder cannot be made or its file opened for writing (:data:`UNWRITABLE`), no lock is
    held and nothing is rebuilt, and the reason says so; any other ``OSError`` raises.
    """
    if not FRONTEND_DIR.is_dir():
        yield None
        return
    try:
        SERVING_LOCK.parent.mkdir(exist_ok=True)
        lock = ReadWriteLock(SERVING_LOCK, is_singleton=False)
    except OSError as refused:
        if refused.errno not in UNWRITABLE:
            raise
        yield (
            f"the account running this backend cannot write its lock in "
            f"{SERVING_LOCK.parent.parent}; make that folder and everything in it writable to "
            "that account, then start the backend again"
        )
        return
    try:
        lock.acquire_write(blocking=False)
    except Timeout:
        not_rebuilt: str | None = (
            "another backend serves this checkout; stop that backend, then start this one again"
        )
    else:
        try:
            not_rebuilt = _rebuild_if_stale()
        finally:
            lock.release()
    lock.acquire_read()
    try:
        yield not_rebuilt
    finally:
        lock.close()
