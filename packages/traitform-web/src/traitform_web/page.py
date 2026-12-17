"""The frontend's built page: where it is served from, whether its source builds it, its rebuild.

In a checkout the frontend's source sits beside the package (``FRONTEND_DIR``), and a backend
starting there rebuilds a page its source would not build (:func:`serving`). Every backend serving
a checkout holds a shared lock on it while it runs, and a rebuild holds the exclusive one, so no
rebuild empties the page under a backend that serves it.
"""

from __future__ import annotations

import json
import logging
import shutil
import subprocess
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

SERVING_LOCK = Path(__file__).parent / ".page-lock" / "serving.db"
"""The lock a backend serving the checkout holds shared and a rebuild holds exclusive.

Its folder is its own, since the lock writes files beside it, and lies outside ``STATIC_DIR``,
which a build empties."""


def bundle_record(root: Path) -> dict[str, str]:
    """Return the build record the frontend source under ``root`` would be built with.

    The record is what ``FRONTEND_DIR``'s ``bundleSource.mjs`` prints over ``root`` when run under
    the Node on this machine's ``PATH``: ``source``, the source's identity, and ``record``, the
    file name a build writes it to. Raises when no Node is on the ``PATH`` or the script fails.
    """
    node = shutil.which("node")
    if node is None:
        raise FileNotFoundError("Node is not on this machine's PATH")
    return json.loads(
        subprocess.run(
            [
                node,
                str(FRONTEND_DIR / "scripts" / "bundleSource.mjs"),
                str(root),
            ],
            capture_output=True,
            text=True,
            check=True,
        ).stdout
    )


def stale_bundle() -> str | None:
    """Return a sentence saying the served bundle was not built from the frontend's source.

    The bundle is ``STATIC_DIR``'s and the source ``FRONTEND_DIR``'s; the bundle is stale when
    ``STATIC_DIR`` holds no :func:`bundle_record` of the source or one of another source. Returns
    ``None`` for a bundle built from the source, for a package with no ``FRONTEND_DIR`` or an
    output with no page, where there is nothing to compare, and where no Node is on the ``PATH``
    to compare them with.
    """
    if not FRONTEND_DIR.is_dir() or not (STATIC_DIR / "index.html").exists():
        return None
    if shutil.which("node") is None:
        return None
    current = bundle_record(FRONTEND_DIR)
    record = STATIC_DIR / current["record"]
    if (
        record.exists()
        and json.loads(record.read_text("utf-8"))["source"]
        == current["source"]
    ):
        return None
    return (
        f"The frontend bundle in {STATIC_DIR} was not built from the source in {FRONTEND_DIR}; "
        f"run `npm --prefix {FRONTEND_DIR} run build` and hard-reload the page."
    )


def _rebuild_if_stale() -> None:
    """Rebuild a stale page with the frontend's own build, logging what it did or why it did not.

    Does nothing for an output with no page. A page whose staleness cannot be read for want of
    Node, a stale page with no npm on the ``PATH`` or no installed frontend packages, and a build
    that fails leave the page as it is, each with a warning saying why; a failed build's warning
    carries its output. Holds no lock itself.
    """
    if not (STATIC_DIR / "index.html").exists():
        return
    if shutil.which("node") is None:
        logger.warning(
            "Node is not on this machine's PATH, so the frontend page in %s was neither checked "
            "against nor rebuilt from the source in %s.",
            STATIC_DIR,
            FRONTEND_DIR,
        )
        return
    if stale_bundle() is None:
        return
    npm = shutil.which("npm")
    if npm is None:
        logger.warning(
            "npm is not on this machine's PATH, so the stale frontend page in %s was not rebuilt.",
            STATIC_DIR,
        )
        return
    if not (FRONTEND_DIR / "node_modules").is_dir():
        logger.warning(
            "The frontend's packages are not installed, so the stale frontend page in %s was not "
            "rebuilt; run `npm --prefix %s ci` and start the backend again.",
            STATIC_DIR,
            FRONTEND_DIR,
        )
        return
    built = subprocess.run(
        [npm, "run", "build"],
        cwd=FRONTEND_DIR,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if built.returncode != 0:
        logger.warning(
            "The rebuild of the frontend page failed, so the stale page in %s is served; "
            "`npm run build` in %s said:\n%s%s",
            STATIC_DIR,
            FRONTEND_DIR,
            built.stdout,
            built.stderr,
        )
        return
    logger.warning(
        "Rebuilt the frontend page in %s from the source in %s.",
        STATIC_DIR,
        FRONTEND_DIR,
    )


@contextmanager
def serving() -> Iterator[None]:
    """Hold the checkout's page for a backend serving it, rebuilding it first when it is stale.

    In a package with no ``FRONTEND_DIR`` this does nothing and writes nothing. Otherwise it takes
    :data:`SERVING_LOCK` exclusively without waiting and, holding it, rebuilds a stale page
    (:func:`_rebuild_if_stale`); then it waits for the shared hold and keeps it until the context
    exits. When the exclusive hold is refused, another backend serves the checkout or another start
    is rebuilding it: the page is left as it is, and a page still stale once the shared hold is
    taken is logged with that reason.
    """
    if not FRONTEND_DIR.is_dir():
        yield
        return
    SERVING_LOCK.parent.mkdir(exist_ok=True)
    lock = ReadWriteLock(SERVING_LOCK, is_singleton=False)
    try:
        lock.acquire_write(blocking=False)
    except Timeout:
        held_elsewhere = True
    else:
        held_elsewhere = False
        try:
            _rebuild_if_stale()
        finally:
            lock.release()
    lock.acquire_read()
    try:
        if held_elsewhere and stale_bundle() is not None:
            logger.warning(
                "The stale frontend page in %s was not rebuilt, since another backend serves this "
                "checkout; stop it and start this one again to rebuild the page.",
                STATIC_DIR,
            )
        yield
    finally:
        lock.close()
