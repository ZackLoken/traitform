"""A checkout's backend rebuilds its stale page at start, unless it cannot or another one serves it.

Each test starts ``python -m traitform_web`` as an operator does, over a scratch copy of the
``traitform-web`` package, so that no build ever writes into this checkout's own page while other
tests serve it. The child imports the copy first (its ``src`` leads ``PYTHONPATH``), so the copy's
``frontend/`` is the one beside the package it runs. The copy's frontend finds its installed
packages through a link to this checkout's own install (:data:`tests.INSTALL`), removed before
the scratch folder is. A page is made stale by a page with no build record beside it, and current
by the record the frontend's own ``bundleSource.mjs`` prints over the copy's source.
"""

from __future__ import annotations

import errno
import getpass
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import NoReturn

import httpx
import pytest
from traitform_mcp.web_client import NoBackendPortError, resolve_web_port
from websockets.sync.client import connect
from websockets.typing import Subprotocol

from tests import FRONTEND, INSTALL, REPO_ROOT, SCRIPTS, printed_json
from tests._web_fixtures import START_WAIT_S, entered, hand_start_key
from traitform_mcp.web_client import NoBackendPortError, resolve_web_port
from traitform_web.trust_boundary import SOCKET_PROTOCOL

pytestmark = pytest.mark.full_checkout

PACKAGE_SRC = (
    REPO_ROOT / "packages" / "traitform-web" / "src" / "traitform_web"
)
"""The ``traitform_web`` package this checkout serves, copied into each scratch package."""

STALE_PAGE = "<!doctype html><title>a page built from older source</title>"
"""A page with no build record beside it, which no source builds."""


class Copy:
    """A scratch ``traitform-web`` package: its ``src`` folder, its page and its frontend."""

    def __init__(self, root: Path) -> None:
        self.src = root / "traitform-web" / "src"
        self.static = self.src / "traitform_web" / "static"
        self.frontend = root / "traitform-web" / "frontend"

    def page_files(self) -> dict[str, bytes]:
        """Return every file of the page by its path under the page's folder."""
        return {
            path.relative_to(self.static).as_posix(): path.read_bytes()
            for path in sorted(self.static.rglob("*"))
            if path.is_file()
        }

    def package_files(self) -> set[str]:
        """Return every file and folder under the copy's ``src``, bytecode left out."""
        return {
            path.relative_to(self.src).as_posix()
            for path in self.src.rglob("*")
            if "__pycache__" not in path.parts
        }

    def record(self) -> dict:
        """Return the build record the copy's frontend source would be built with."""
        return printed_json(SCRIPTS / "bundleSource.mjs", self.frontend)


def _link_install(link: Path) -> None:
    """Make ``link`` a directory link to :data:`tests.INSTALL`; a junction on Windows."""
    if sys.platform == "win32":
        subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(link), str(INSTALL)],
            check=True,
            capture_output=True,
        )
    else:
        link.symlink_to(INSTALL, target_is_directory=True)


def _copy(root: Path, *, frontend: bool, install: bool) -> Iterator[Copy]:
    """Yield a scratch package under ``root`` with a stale page; remove its install link after."""
    copy = Copy(root)
    shutil.copytree(
        PACKAGE_SRC,
        copy.src / "traitform_web",
        ignore=shutil.ignore_patterns("static", "__pycache__", ".page-lock"),
    )
    copy.static.mkdir()
    (copy.static / "index.html").write_text(STALE_PAGE, encoding="utf-8")
    link = copy.frontend / "node_modules"
    if frontend:
        shutil.copytree(
            FRONTEND,
            copy.frontend,
            ignore=shutil.ignore_patterns(
                "node_modules", "coverage", "*.tsbuildinfo"
            ),
        )
        if install:
            _link_install(link)
    try:
        yield copy
    finally:
        if link.is_symlink():
            link.unlink()
        elif link.is_junction():
            os.rmdir(link)


@pytest.fixture
def checkout(tmp_path: Path) -> Iterator[Copy]:
    """Yield a scratch package with its frontend, installed, and a stale page."""
    yield from _copy(tmp_path / "checkout", frontend=True, install=True)


@pytest.fixture
def uninstalled(tmp_path: Path) -> Iterator[Copy]:
    """Yield a scratch package with its frontend, not installed, and a stale page."""
    yield from _copy(tmp_path / "checkout", frontend=True, install=False)


@pytest.fixture
def installed_package(tmp_path: Path) -> Iterator[Copy]:
    """Yield a scratch package with a stale page and no frontend beside it, as installed."""
    yield from _copy(tmp_path / "installed", frontend=False, install=False)


class Backend:
    """A ``python -m traitform_web`` started over a scratch package, serving its own workspace."""

    def __init__(
        self,
        copy: Copy,
        workspace: Path,
        env: dict[str, str] | None = None,
        interpreter: str = sys.executable,
    ) -> None:
        __tracebackhide__ = True
        workspace.mkdir(parents=True)
        self.workspace = workspace
        self.log = workspace.parent / f"{workspace.name}.log"
        base = dict(os.environ if env is None else env)
        base.pop("TRAITFORM_IMAGE_ROOTS", None)
        inherited = base.get("PYTHONPATH")
        base |= {
            "TRAITFORM_WORKSPACE": str(workspace),
            "TRAITFORM_WEB_PORT": "0",
            "PYTHONPATH": os.pathsep.join(
                [str(copy.src), *([inherited] if inherited else [])]
            ),
        }
        with self.log.open("wb") as log:
            self.process = subprocess.Popen(
                [interpreter, "-m", "traitform_web", "--start-key-stdin"],
                env=base,
                cwd=str(workspace),
                stdin=subprocess.PIPE,
                stdout=subprocess.DEVNULL,
                stderr=log,
            )
        self.start_key = hand_start_key(self.process)
        self.port = self._ready()

    def _ready(self) -> int:
        """Return the port the backend serves on once its health probe answers."""
        __tracebackhide__ = True
        deadline = time.monotonic() + START_WAIT_S
        while True:
            assert self.process.poll() is None, self.logged()
            assert time.monotonic() < deadline, "the backend never came up"
            try:
                port = resolve_web_port(self.workspace)
                with urllib.request.urlopen(
                    f"http://127.0.0.1:{port}/health", timeout=5
                ) as answer:
                    if answer.status == 200:
                        return port
            except (NoBackendPortError, OSError):
                pass
            time.sleep(0.5)

    def page(self, path: str = "/") -> tuple[int, bytes]:
        """Return the status and body the backend answers ``path`` with."""
        try:
            with urllib.request.urlopen(
                f"http://127.0.0.1:{self.port}{path}", timeout=5
            ) as answer:
                return answer.status, answer.read()
        except urllib.error.HTTPError as refused:
            return refused.code, refused.read()

    def stale_sentence(self) -> str | None:
        """Return the ``bundle`` of the first state snapshot the backend sends a window."""
        address = f"127.0.0.1:{self.port}"
        with httpx.Client(base_url=f"http://{address}") as asking:
            held = entered(asking, self.start_key).headers["Authorization"]
        with connect(
            f"ws://{address}/ws/state",
            subprotocols=[
                Subprotocol(SOCKET_PROTOCOL),
                Subprotocol(held.removeprefix("Bearer ")),
            ],
            open_timeout=10,
        ) as ws:
            return json.loads(ws.recv(timeout=10))["bundle"]

    def stop(self) -> None:
        """End the backend and wait for it."""
        if self.process.poll() is None:
            self.process.terminate()
        self.process.wait(timeout=30)

    def logged(self) -> str:
        """Return what the backend wrote to its standard error so far."""
        return self.log.read_text(encoding="utf-8", errors="replace")


@pytest.fixture
def backends() -> Iterator[list[Backend]]:
    """Yield a list the test adds its backends to; every one is stopped after."""
    started: list[Backend] = []
    yield started
    for backend in started:
        backend.stop()


def test_a_start_over_a_stale_page_rebuilds_it_logs_it_and_serves_the_new_page(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    backend = Backend(checkout, tmp_path / "workspace")
    backends.append(backend)

    status, served = backend.page()
    sentence = backend.stale_sentence()
    (asset,) = re.findall(r'src="(/assets/[^"]+\.js)"', served.decode())
    asset_status, _ = backend.page(asset)
    backend.stop()

    built = checkout.page_files()
    assert json.loads(built["build.json"]) == checkout.record()
    assert status == 200
    assert served == built["index.html"]
    assert served != STALE_PAGE.encode()
    assert asset_status == 200
    assert sentence is None
    assert (
        f"Rebuilt the frontend page in {checkout.static}" in backend.logged()
    )


def test_a_package_with_no_frontend_beside_it_serves_its_page_and_writes_nothing(
    installed_package: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    before = installed_package.package_files()
    backend = Backend(installed_package, tmp_path / "workspace")
    backends.append(backend)

    status, served = backend.page()
    sentence = backend.stale_sentence()
    backend.stop()

    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is None
    assert installed_package.package_files() == before
    assert "frontend page" not in backend.logged()


def test_a_checkout_with_no_page_answers_503_and_builds_none(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    shutil.rmtree(checkout.static)
    backend = Backend(checkout, tmp_path / "workspace")
    backends.append(backend)

    status, answered = backend.page()
    backend.stop()

    assert status == 503
    assert json.loads(answered)["error"] == "GUI not built"
    assert not checkout.static.exists()


def test_a_start_while_another_backend_serves_the_checkout_leaves_the_page_and_says_why(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    (checkout.static / "build.json").write_text(
        json.dumps(checkout.record()), encoding="utf-8"
    )
    first = Backend(checkout, tmp_path / "first")
    backends.append(first)
    (checkout.frontend / "src" / "addedSinceTheBuild.ts").write_text(
        "export const added = true;\n", encoding="utf-8"
    )
    page = checkout.page_files()

    second = Backend(checkout, tmp_path / "second")
    backends.append(second)
    status, served = second.page()
    sentence = second.stale_sentence()
    second.stop()

    assert checkout.page_files() == page
    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is not None
    assert "another backend serves this checkout" in sentence
    assert "start this one again" in sentence
    assert "run build" not in sentence
    assert second.logged().count(sentence) == 1


def test_a_start_whose_rebuild_fails_serves_the_old_page_and_logs_the_build_output(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    (checkout.frontend / "src" / "doesNotTypeCheck.ts").write_text(
        'export const count: number = "seven";\n', encoding="utf-8"
    )
    page = checkout.page_files()
    backend = Backend(checkout, tmp_path / "workspace")
    backends.append(backend)

    status, served = backend.page()
    sentence = backend.stale_sentence()
    backend.stop()

    assert checkout.page_files() == page
    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is not None
    assert "its build failed" in sentence
    assert f"npm --prefix {checkout.frontend} run build" in sentence
    assert "doesNotTypeCheck.ts" not in sentence
    logged = backend.logged()
    assert logged.count(sentence) == 1
    assert "doesNotTypeCheck.ts" in logged


def test_a_start_whose_frontend_is_not_installed_serves_the_old_page_and_says_why(
    uninstalled: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    page = uninstalled.page_files()
    backend = Backend(uninstalled, tmp_path / "workspace")
    backends.append(backend)

    status, served = backend.page()
    sentence = backend.stale_sentence()
    backend.stop()

    assert uninstalled.page_files() == page
    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is not None
    assert f"npm --prefix {uninstalled.frontend} ci" in sentence
    assert "start the backend again" in sentence
    assert "run build" not in sentence
    assert backend.logged().count(sentence) == 1


def _path_without(program: str) -> list[str]:
    """Return this process's ``PATH`` entries, leaving out each that holds ``program``."""
    return [
        entry
        for entry in os.environ["PATH"].split(os.pathsep)
        if entry and shutil.which(program, path=entry) is None
    ]


BESIDE_INTERPRETER = str(Path(sys.executable).parent)
"""The folder of the tests' interpreter, which runs a backend unless a test names another."""


@pytest.fixture(scope="session")
def bare_python(tmp_path_factory: pytest.TempPathFactory) -> str:
    """Return a virtual environment's interpreter over this one's packages, no npm in its folder."""
    venv = tmp_path_factory.mktemp("bare-python")
    subprocess.run(
        [
            sys.executable,
            "-m",
            "venv",
            "--system-site-packages",
            "--without-pip",
            str(venv),
        ],
        check=True,
        capture_output=True,
    )
    folder = venv / ("Scripts" if sys.platform == "win32" else "bin")
    assert shutil.which("npm", path=str(folder)) is None
    return str(folder / Path(sys.executable).name)


def test_a_start_with_node_and_no_npm_to_find_serves_the_old_page_and_says_why(
    checkout: Copy, tmp_path: Path, backends: list[Backend], bare_python: str
) -> None:
    found = shutil.which(
        "node", path=os.pathsep.join([BESIDE_INTERPRETER, os.environ["PATH"]])
    )
    assert found is not None, (
        "this test needs Node beside its interpreter or on the PATH"
    )
    node = Path(found)
    node_alone = tmp_path / "node-alone"
    node_alone.mkdir()
    if sys.platform == "win32":
        os.link(node, node_alone / node.name)
    else:
        (node_alone / node.name).symlink_to(node.resolve())
    page = checkout.page_files()
    backend = Backend(
        checkout,
        tmp_path / "workspace",
        env={
            **os.environ,
            "PATH": os.pathsep.join([*_path_without("npm"), str(node_alone)]),
        },
        interpreter=bare_python,
    )
    backends.append(backend)

    status, served = backend.page()
    sentence = backend.stale_sentence()
    backend.stop()

    assert checkout.page_files() == page
    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is not None
    assert (
        "no npm was found beside this backend's Python or on the PATH"
        in sentence
    )
    assert "run build" not in sentence
    assert backend.logged().count(sentence) == 1


NODE_STARTS_BESIDE_INTERPRETER = (
    sys.platform == "win32"
    and shutil.which("node", path=BESIDE_INTERPRETER) is not None
)
"""Whether a backend this interpreter runs starts the ``node`` beside it whatever its ``PATH``."""


@pytest.mark.skipif(
    NODE_STARTS_BESIDE_INTERPRETER,
    reason="Windows starts the node beside this interpreter whatever the PATH holds",
)
def test_a_start_with_no_node_to_start_serves_the_old_page_and_logs_why(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    page = checkout.page_files()
    backend = Backend(
        checkout,
        tmp_path / "workspace",
        env={**os.environ, "PATH": os.pathsep.join(_path_without("node"))},
    )
    backends.append(backend)

    status, served = backend.page()
    sentence = backend.stale_sentence()
    backend.stop()

    assert checkout.page_files() == page
    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is None
    assert "No Node could be started" in backend.logged()


@pytest.mark.skipif(
    not NODE_STARTS_BESIDE_INTERPRETER
    or shutil.which("npm", path=BESIDE_INTERPRETER) is None,
    reason="no node that Windows starts and no npm beside this interpreter",
)
def test_a_start_with_node_and_npm_beside_the_interpreter_and_neither_on_the_path_rebuilds(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    unactivated = [
        entry
        for entry in _path_without("node")
        if shutil.which("npm", path=entry) is None
    ]
    backend = Backend(
        checkout,
        tmp_path / "workspace",
        env={**os.environ, "PATH": os.pathsep.join(unactivated)},
    )
    backends.append(backend)

    status, served = backend.page()
    sentence = backend.stale_sentence()
    backend.stop()

    built = checkout.page_files()
    assert json.loads(built["build.json"]) == checkout.record()
    assert (status, served) == (200, built["index.html"])
    assert sentence is None
    assert (
        f"Rebuilt the frontend page in {checkout.static}" in backend.logged()
    )


@contextmanager
def _unwritable_folder(folder: Path) -> Iterator[None]:
    """Deny this account making anything in ``folder`` while the context lasts, then allow it."""
    if sys.platform == "win32":
        account = getpass.getuser()
        subprocess.run(
            ["icacls", str(folder), "/deny", f"{account}:(WD,AD)"],
            check=True,
            capture_output=True,
        )
        try:
            yield
        finally:
            subprocess.run(
                ["icacls", str(folder), "/remove:d", account],
                check=True,
                capture_output=True,
            )
    else:
        mode = folder.stat().st_mode
        folder.chmod(0o555)
        try:
            yield
        finally:
            folder.chmod(mode)


def _lock(copy: Copy) -> Path:
    """Return the serving lock of ``copy``'s package, as its ``page`` module names it."""
    return copy.src / "traitform_web" / ".page-lock" / "serving.db"


def test_a_start_in_a_package_it_cannot_write_serves_a_current_page_and_says_nothing(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    (checkout.static / "build.json").write_text(
        json.dumps(checkout.record()), encoding="utf-8"
    )
    page = checkout.page_files()
    with _unwritable_folder(checkout.src / "traitform_web"):
        backend = Backend(checkout, tmp_path / "workspace")
        backends.append(backend)
        status, served = backend.page()
        sentence = backend.stale_sentence()
        backend.stop()

    assert checkout.page_files() == page
    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is None
    assert not _lock(checkout).parent.exists()
    assert "cannot write its lock" not in backend.logged()


def test_a_start_in_a_package_it_cannot_write_serves_a_stale_page_and_says_why(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    page = checkout.page_files()
    with _unwritable_folder(checkout.src / "traitform_web"):
        backend = Backend(checkout, tmp_path / "workspace")
        backends.append(backend)
        status, served = backend.page()
        sentence = backend.stale_sentence()
        backend.stop()

    assert checkout.page_files() == page
    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is not None
    assert (
        f"cannot write its lock in {checkout.src / 'traitform_web'}; make that "
        "folder and everything in it writable" in sentence
    )
    assert "start the backend again" in sentence
    assert "run build" not in sentence
    assert backend.logged().count(sentence) == 1


def test_a_start_whose_lock_it_cannot_open_for_writing_serves_a_stale_page_and_says_why(
    checkout: Copy, tmp_path: Path, backends: list[Backend]
) -> None:
    record = checkout.static / "build.json"
    record.write_text(json.dumps(checkout.record()), encoding="utf-8")
    first = Backend(checkout, tmp_path / "first")
    backends.append(first)
    first.stop()
    lock = _lock(checkout)
    assert lock.is_file()
    record.unlink()
    page = checkout.page_files()
    lock.chmod(stat.S_IREAD)
    try:
        second = Backend(checkout, tmp_path / "second")
        backends.append(second)
        status, served = second.page()
        sentence = second.stale_sentence()
        second.stop()
    finally:
        lock.chmod(stat.S_IREAD | stat.S_IWRITE)

    assert checkout.page_files() == page
    assert (status, served) == (200, STALE_PAGE.encode())
    assert sentence is not None
    assert f"cannot write its lock in {lock.parent.parent}" in sentence
    assert second.logged().count(sentence) == 1


def test_a_lock_on_a_read_only_mount_is_a_reason_and_any_other_failure_raises(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from traitform_web import page

    def refusing(code: int) -> Callable[..., NoReturn]:
        def opened(*_args: object, **_kwargs: object) -> NoReturn:
            raise OSError(code, os.strerror(code))

        return opened

    monkeypatch.setattr(page, "SERVING_LOCK", tmp_path / "held" / "serving.db")
    monkeypatch.setattr(page, "ReadWriteLock", refusing(errno.EROFS))
    with page.serving() as not_rebuilt:
        assert not_rebuilt is not None
        assert f"cannot write its lock in {tmp_path}" in not_rebuilt

    monkeypatch.setattr(page, "ReadWriteLock", refusing(errno.ENOSPC))
    with (
        pytest.raises(OSError, match=os.strerror(errno.ENOSPC)) as raised,
        page.serving(),
    ):
        pytest.fail("the page was served")
    assert raised.value.errno == errno.ENOSPC
