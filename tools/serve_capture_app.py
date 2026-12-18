"""Start or stop the served web app under a scratch environment.

``start`` launches ``python -m traitform_web`` with ``TRAITFORM_WORKSPACE`` pointed at the
``workspace`` directory of a caller-named harness root, on the port named or one the operating
system assigns, and hands it a new start key on its standard input. It is ready when the backend
on the port recorded under that workspace takes a way in signed under that key while the process
it started still runs; it then records pid and port in ``server_info.json`` under the root and
prints them with ``way_in``, the address a browser opens once, within a minute, to get in. The
key is kept nowhere, so a start prints the one way in to its server. A start that fails anywhere
after the process exists ends that process tree before it refuses. ``stop`` kills the recorded
process tree and removes the record, and keeps the record and refuses when the kill fails.

The server is kept to the scratch tree only so far: the caller's ``TRAITFORM_IMAGE_ROOTS`` is not
passed on, and a workspace or project directory resolving outside the root is refused. A dataset
registered by an absolute path outside the root is still a root the served app admits, so data
goes into a scratch project by copy.

Both actions are Windows-only (``taskkill /T``) and refuse on any other host.

    python tools/serve_capture_app.py start <root> [--port 8799]
    python tools/serve_capture_app.py stop <root>
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path

import httpx

import traitform_store
from traitform_mcp.web_client import (
    NoBackendPortError,
    backend_port_key,
    resolve_web_port,
)
from traitform_mcp.workspace import project_dirs
from traitform_web.trust_boundary import (
    ENTER_PATH,
    WAY_IN_SECONDS,
    new_key,
    own_origin,
    way_in,
    way_in_code,
)

REPO_ROOT = Path(__file__).resolve().parent.parent

WORKSPACE_DIRNAME = "workspace"
"""The harness root's child the scratch server serves as its workspace."""

SERVER_LOG_FILENAME = "server.log"
"""The harness root's file the server's output is appended to."""

SERVER_RECORD_FILENAME = "server_info.json"
"""The harness root's record of the running server, its pid and port."""

READY_TIMEOUT_S = 120.0
"""How long a start waits for its server to answer, the value this tool has always waited."""

PROBE_TIMEOUT_S = 2.0
"""How long one request to the served app waits, the value this tool's readiness probe has
always used."""


def refuse_unstoppable_host() -> None:
    """Refuse (``SystemExit``) a host other than Windows, where ``taskkill /T`` cannot run."""
    if sys.platform != "win32":
        raise SystemExit(
            "this tool is Windows-only (it ends the server's process tree with taskkill /T); "
            f"this host is {sys.platform}, which this tool does not support"
        )


def _existing_workspace_conflict(root: Path) -> str | None:
    """Return why ``root`` is unsafe to seed a fresh harness workspace under, or ``None``.

    It is unsafe when ``root`` itself already carries a ``.traitform`` directory (it is already a
    project root), or an immediate child of it other than its own :data:`WORKSPACE_DIRNAME` does
    (a project already lives directly under ``root``). Either means real state already sits where
    a scratch workspace would be built.
    """
    if (root / ".traitform").is_dir():
        return f"{root} already carries its own .traitform state"
    if root.is_dir():
        for child in sorted(root.iterdir()):
            if child.name == WORKSPACE_DIRNAME:
                continue
            if child.is_dir() and (child / ".traitform").is_dir():
                return f"{child} already carries its own .traitform state"
    return None


def _refuse_unsafe_root(root: Path) -> None:
    """Refuse (``SystemExit``) a harness root that would point a scratch server at real state.

    A harness root is never inside this repository. When this process is itself bound to a
    ``TRAITFORM_WORKSPACE``, the root must alias it in neither direction (under it, or containing
    it); when no ``TRAITFORM_WORKSPACE`` is bound, the root must not already look like a workspace,
    by :func:`_existing_workspace_conflict`.
    """
    resolved = root.resolve()
    if resolved.is_relative_to(REPO_ROOT):
        raise SystemExit(
            f"{root} is under the repository ({REPO_ROOT}); name a root outside it"
        )
    current_workspace = os.environ.get("TRAITFORM_WORKSPACE")
    if current_workspace:
        workspace_path = Path(current_workspace).resolve()
        if resolved.is_relative_to(
            workspace_path
        ) or workspace_path.is_relative_to(resolved):
            raise SystemExit(
                f"{root} and this process's own TRAITFORM_WORKSPACE ({current_workspace}) alias "
                "one another (one contains the other, or they are the same directory); a harness "
                "root must never alias the caller's active workspace in either direction"
            )
        return
    conflict = _existing_workspace_conflict(root)
    if conflict:
        raise SystemExit(
            f"{root} already looks like a workspace ({conflict}); name a fresh root"
        )


def _refuse_links_outside(root: Path) -> None:
    """Refuse (``SystemExit``) a workspace, or a project listed in it, resolving outside ``root``.

    ``root`` is resolved; the projects are those ``project_dirs`` lists.
    """
    workspace = root / WORKSPACE_DIRNAME
    if not workspace.is_dir():
        return
    for directory in (workspace, *project_dirs(workspace)):
        if not directory.resolve().is_relative_to(root):
            raise SystemExit(
                f"{directory} resolves outside the harness root {root} "
                f"(to {directory.resolve()}); a scratch server serves the scratch tree alone"
            )


def served_workspace(root: Path) -> Path:
    """Return the resolved workspace directory a server started under ``root`` serves."""
    return (root.resolve() / WORKSPACE_DIRNAME).resolve()


def build_environ(root: Path, port: int | None) -> dict[str, str]:
    """Return the environment the web app, ``python -m traitform_web``, is launched under.

    It names :func:`served_workspace`, the port to bind (``0``, one the operating system
    assigns, for ``None``), unbuffered output, and the repository root prefixed onto
    ``PYTHONPATH``, and drops ``TRAITFORM_IMAGE_ROOTS``. Refuses an unsafe root and a workspace or
    project linked outside it before building anything.
    """
    _refuse_unsafe_root(root)
    _refuse_links_outside(root.resolve())
    env = dict(os.environ)
    env.pop("TRAITFORM_IMAGE_ROOTS", None)
    env["TRAITFORM_WORKSPACE"] = str(served_workspace(root))
    env["TRAITFORM_WEB_PORT"] = str(0 if port is None else port)
    env["PYTHONUNBUFFERED"] = "1"
    existing = env.get("PYTHONPATH", "")
    env["PYTHONPATH"] = str(REPO_ROOT) + (
        os.pathsep + existing if existing else ""
    )
    return env


def window_key(port: int, start_key: str) -> str:
    """Return a new window key of the backend on ``port``, taken by a way in under ``start_key``.

    Raises ``httpx.HTTPStatusError`` when the backend there does not take the way in, which is
    one another start began, and ``httpx.TransportError`` when nothing answers.
    """
    answer = httpx.post(
        f"{own_origin(port)}{ENTER_PATH}",
        json={"code": way_in_code(start_key, WAY_IN_SECONDS)},
        timeout=PROBE_TIMEOUT_S,
    )
    answer.raise_for_status()
    return str(answer.json()["key"])


def answers_for(workspace: Path, start_key: str) -> bool:
    """Return whether the backend recorded under ``workspace`` is the one ``start_key`` began.

    It is when it takes a way in signed under ``start_key``. Returns ``False`` while no port is
    recorded or nothing answers there. Refuses (``SystemExit``) a backend there that does not
    take the way in, since another start began it.
    """
    try:
        port = resolve_web_port(workspace)
    except NoBackendPortError:
        return False
    try:
        window_key(port, start_key)
    except httpx.TransportError:
        return False
    except httpx.HTTPStatusError as refused:
        raise SystemExit(
            f"the backend on port {port} answers for another start, not the one made for "
            f"{workspace}: {refused}"
        ) from refused
    return True


def _await_own_server(
    proc: subprocess.Popen,
    workspace: Path,
    log_path: Path,
    timeout_s: float,
    start_key: str,
) -> int:
    """Return the port ``proc`` serves ``workspace`` on, read from the port it recorded there.

    Refuses (``SystemExit``) a process that has exited, a backend another start began
    (:func:`answers_for`), and no answer within ``timeout_s`` seconds.
    """
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise SystemExit(
                f"server exited early with {proc.returncode}; see {log_path}"
            )
        if answers_for(workspace, start_key) and proc.poll() is None:
            return resolve_web_port(workspace)
        time.sleep(0.5)
    raise SystemExit(
        f"server {proc.pid} did not answer for {workspace} within {timeout_s} s; "
        f"see {log_path}"
    )


def _kill_tree(pid: int) -> subprocess.CompletedProcess[str]:
    """Kill process ``pid`` and its descendants with ``taskkill /T /F`` and return the result."""
    return subprocess.run(
        ["taskkill", "/PID", str(pid), "/T", "/F"],
        check=False,
        capture_output=True,
        text=True,
    )


def _end(proc: subprocess.Popen) -> None:
    """End ``proc``'s tree if it still runs; refuse (``SystemExit``) when the kill fails."""
    if proc.poll() is not None:
        return
    killed = _kill_tree(proc.pid)
    if killed.returncode != 0:
        raise SystemExit(
            f"the started server, process {proc.pid}, could not be ended: "
            f"{(killed.stderr or killed.stdout).strip()}"
        )
    proc.wait()


@dataclass(frozen=True)
class Served:
    """A started scratch server: its record, and the start key its starter handed it.

    The key signs a way in to it (:func:`~traitform_web.trust_boundary.way_in`) and is written
    nowhere.
    """

    pid: int
    port: int
    start_key: str

    def way_in(self, lasts_s: int) -> str:
        """Return an address a browser opens once, within ``lasts_s`` seconds, to get in."""
        return way_in(self.start_key, own_origin(self.port), lasts_s)


def start(
    root: Path, port: int | None = None, timeout_s: float = READY_TIMEOUT_S
) -> Served:
    """Launch the web app under ``root``, wait for it, and record its pid and port.

    ``port`` is the one asked for, ``None`` for one the operating system assigns; the port
    recorded is the one the backend bound, and a port an earlier start left recorded under the
    workspace is removed before launching. The backend is handed a new start key on its standard
    input. Returns what was started. Refuses a host other than Windows,
    an existing :data:`SERVER_RECORD_FILENAME` under ``root``, what :func:`build_environ`
    refuses, and what :func:`record_when_ready` refuses, the last after ending the process tree
    it started.
    """
    refuse_unstoppable_host()
    root = root.resolve()
    info_path = root / SERVER_RECORD_FILENAME
    if info_path.exists():
        raise SystemExit(f"{info_path} exists; stop first")
    env = build_environ(root, port)
    workspace = served_workspace(root)
    workspace.mkdir(parents=True, exist_ok=True)
    port_key = backend_port_key(workspace)
    if traitform_store.exists(port_key):
        traitform_store.delete(port_key)
    start_key = new_key()
    with open(root / SERVER_LOG_FILENAME, "a", encoding="utf-8") as log:
        proc = subprocess.Popen(
            [sys.executable, "-m", "traitform_web", "--start-key-stdin"],
            env=env,
            stdin=subprocess.PIPE,
            stdout=log,
            stderr=subprocess.STDOUT,
            cwd=str(root),
        )
    assert proc.stdin is not None
    proc.stdin.write(f"{start_key}\n".encode("ascii"))
    proc.stdin.close()
    return record_when_ready(proc, root, workspace, timeout_s, start_key)


def record_when_ready(
    proc: subprocess.Popen,
    root: Path,
    workspace: Path,
    timeout_s: float,
    start_key: str,
) -> Served:
    """Write the server's record under ``root`` once ``proc`` serves ``workspace``.

    The record, :data:`SERVER_RECORD_FILENAME`, holds the pid and the port
    :func:`_await_own_server` reads for the backend ``start_key`` began, and never the key.
    Returns what was started. Anything that fails on the way, a refusal of that function or the
    write, ends ``proc``'s tree before it is raised.
    """
    try:
        bound = _await_own_server(
            proc, workspace, root / SERVER_LOG_FILENAME, timeout_s, start_key
        )
        (root / SERVER_RECORD_FILENAME).write_text(
            json.dumps({"pid": proc.pid, "port": bound}), encoding="utf-8"
        )
    except BaseException:
        _end(proc)
        raise
    finally:
        traitform_store.release_root(workspace)
    return Served(proc.pid, bound, start_key)


def stop(root: Path) -> None:
    """Kill the recorded process tree with ``taskkill /T`` and remove its record.

    Refuses on a host other than Windows, with no record, and, keeping the record, when the kill
    fails, naming the process.
    """
    refuse_unstoppable_host()
    info_path = root / SERVER_RECORD_FILENAME
    if not info_path.is_file():
        raise SystemExit(f"no {SERVER_RECORD_FILENAME} under {root}")
    info = json.loads(info_path.read_text(encoding="utf-8"))
    killed = _kill_tree(info["pid"])
    if killed.returncode != 0:
        raise SystemExit(
            f"taskkill could not end process {info['pid']}: "
            f"{(killed.stderr or killed.stdout).strip()}; {info_path} is kept"
        )
    info_path.unlink()
    print(json.dumps({"stopped": info["pid"]}))


def main() -> int:
    """Run the ``start`` or ``stop`` action the command line names and return 0."""
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)

    p_start = sub.add_parser(
        "start", help="launch python -m traitform_web under the harness root"
    )
    p_start.add_argument("root", type=Path)
    p_start.add_argument(
        "--port",
        type=int,
        default=None,
        help="the port to ask for; without it the operating system assigns one",
    )

    p_stop = sub.add_parser(
        "stop", help="kill the recorded server and remove its record"
    )
    p_stop.add_argument("root", type=Path)

    args = parser.parse_args()
    _refuse_unsafe_root(args.root)
    if args.action == "start":
        traitform_store.bind()
        served = start(args.root, args.port)
        print(
            json.dumps(
                {
                    "pid": served.pid,
                    "port": served.port,
                    "way_in": served.way_in(WAY_IN_SECONDS),
                }
            )
        )
    else:
        stop(args.root)
    return 0


if __name__ == "__main__":
    sys.exit(main())
