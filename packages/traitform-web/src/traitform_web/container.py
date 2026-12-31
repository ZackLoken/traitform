"""The image's first program, and the two commands run beside it in its container.

    python -m traitform_web.container start     the first program, run as root
    python -m traitform_web.container way-in    print a way in, run as root
    python -m traitform_web.container healthy   exit 0 where the backend answers through it

``start`` refuses folders the store would refuse, then makes the start key and keeps it in
:data:`START_KEY_FILE`, in memory and read by root alone. It starts the forwarder as
:data:`FORWARDER_USER`, from the published port on the container's own address to the same port
on its loopback, and then the backend as :data:`BACKEND_USER` on that loopback port, handing it the
start key on its standard input. When either ends, or the container is told to stop, it stops the
other and exits with the code of the first to end.

Each command reads the port a browser reaches the application on from
:data:`~traitform_web.trust_boundary.PUBLISHED_PORT_ENV`, and refuses where it is unset.
"""

from __future__ import annotations

import argparse
import os
import queue
import signal
import socket
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path
from types import FrameType

import traitform_store as ts
from traitform_mcp.web_client import LOOPBACK_HOST
from traitform_mcp.workspace import workspace_from_environment

from traitform_web.trust_boundary import (
    HEALTH_PATH,
    PUBLISHED_PORT_ENV,
    WAY_IN_SECONDS,
    new_key,
    own_origin,
    way_in,
)

START_KEY_FILE = Path("/dev/shm/traitform/start-key")
"""Where the start key is kept: a folder of root's alone on the container's shared memory, which
Docker mounts in memory in every container."""

BACKEND_USER = "traitform"
"""The ordinary user the backend runs as."""

FORWARDER_USER = "forwarder"
"""The user of the forwarder's own, so that no program of the ordinary user can stop it and stand
in its place."""


def _published_port() -> int:
    """Return the port :data:`PUBLISHED_PORT_ENV` states, refusing where it is unset."""
    stated = os.environ.get(PUBLISHED_PORT_ENV)
    if not stated:
        raise SystemExit(
            f"{PUBLISHED_PORT_ENV} is not set, and the backend needs the port a browser "
            "reaches it on; start Traitform from its start script"
        )
    return int(stated)


def _own_address() -> str:
    """Return the container's address on its network, which Docker names it by in its hosts."""
    return socket.gethostbyname(socket.gethostname())


def checked_folders() -> None:
    """Refuse (``SystemExit``) the folders the environment names where the store refuses them.

    The message is the store's own, which names the folder and the rule it breaks.
    """
    try:
        ts.folders_of(workspace_from_environment(), os.environ)
    except ts.ReadRefusedError as refused:
        raise SystemExit(
            f"Traitform does not start over the folders it was given: {refused}"
        ) from refused


def start() -> int:
    """Keep a new start key, start the forwarder and the backend, and return the first's end.

    The return is the exit code of whichever of the two ends first, once the other has ended. A
    stop of the container (``SIGTERM``, or ``SIGINT``) ends both.
    """
    port = _published_port()
    checked_folders()
    key = new_key()
    START_KEY_FILE.parent.mkdir(mode=0o700, exist_ok=True)
    written = os.open(
        START_KEY_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600
    )
    with os.fdopen(written, "w", encoding="ascii") as kept:
        kept.write(key)
    forwarder = subprocess.Popen(
        [
            "socat",
            f"TCP-LISTEN:{port},bind={_own_address()},fork,reuseaddr",
            f"TCP:{LOOPBACK_HOST}:{port}",
        ],
        user=FORWARDER_USER,
        group=FORWARDER_USER,
        extra_groups=[],
    )
    home = os.path.expanduser(f"~{BACKEND_USER}")
    backend = subprocess.Popen(
        [sys.executable, "-m", "traitform_web", "--start-key-stdin"],
        stdin=subprocess.PIPE,
        text=True,
        cwd=home,
        env={
            **os.environ,
            "HOME": home,
            "TRAITFORM_WEB_PORT": str(port),
        },
        user=BACKEND_USER,
        group=BACKEND_USER,
        extra_groups=[],
    )
    assert backend.stdin is not None
    backend.stdin.write(f"{key}\n")
    backend.stdin.close()
    children = (forwarder, backend)

    def stop(_signal: int, _frame: FrameType | None) -> None:
        """Tell both children to end, on a stop of the container."""
        for child in children:
            child.terminate()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    ended: queue.Queue[int] = queue.Queue()
    for child in children:
        threading.Thread(
            target=lambda child=child: ended.put(child.wait()), daemon=True
        ).start()
    first = ended.get()
    for child in children:
        child.terminate()
        child.wait()
    return first


def way_in_address() -> str:
    """Return a new way in to the backend, signed under the kept start key.

    It lasts :data:`~traitform_web.trust_boundary.WAY_IN_SECONDS`, at the origin of the port a
    browser reaches the application on. Refuses (``SystemExit``) a user who may not read the key.
    """
    try:
        key = START_KEY_FILE.read_text(encoding="ascii")
    except PermissionError as refused:
        raise SystemExit(
            "A way in is asked for as root, since root alone reads the start key: "
            "docker compose exec --user root traitform python -m traitform_web.container way-in"
        ) from refused
    return way_in(key, own_origin(_published_port()), WAY_IN_SECONDS)


def healthy() -> int:
    """Return 0 where the backend's health answer comes through the forwarder.

    The request names the published port in its ``Host``, as a browser's does, and waits as long
    as the health check that runs it lets it. Raises what ``urllib`` raises where no answer comes.
    """
    port = _published_port()
    asked = urllib.request.Request(
        f"http://{_own_address()}:{port}{HEALTH_PATH}",
        headers={"Host": f"{LOOPBACK_HOST}:{port}"},
    )
    with urllib.request.urlopen(asked) as answer:
        return 0 if answer.status == 200 else 1


def main(argv: list[str]) -> int:
    """Run the command ``argv`` names, and return its exit code."""
    parser = argparse.ArgumentParser(
        prog="python -m traitform_web.container",
        description=__doc__.splitlines()[0],
    )
    parser.add_argument("command", choices=("start", "way-in", "healthy"))
    command = parser.parse_args(argv).command
    if command == "start":
        return start()
    if command == "way-in":
        print(way_in_address())
        return 0
    return healthy()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
