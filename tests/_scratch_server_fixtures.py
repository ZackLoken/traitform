"""Helpers for tests that start the web backend as its own process over a scratch harness root.

They run ``tools/serve_capture_app.py``'s command line as its users do, find the backends still
running over a harness root, ask a running backend which workspace it serves, and stand in for
the reader's launch, ``cold_reader.launch_harness``.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

import httpx
import psutil
import pytest
from traitform_mcp.web_client import LOOPBACK_HOST

from tests._web_fixtures import code_in
from tools import serve_capture_app
from traitform_mcp.web_client import LOOPBACK_HOST
from traitform_web.trust_boundary import ENTER_PATH

ON_WINDOWS = pytest.mark.skipif(
    sys.platform != "win32",
    reason="the serving tool ends its server with taskkill /T, which only Windows has",
)


def serve(
    *args: str, cwd: Path | None = None
) -> subprocess.CompletedProcess[str]:
    """Run ``python tools/serve_capture_app.py`` with ``args`` and return what it did."""
    script = serve_capture_app.REPO_ROOT / "tools" / "serve_capture_app.py"
    return subprocess.run(
        [sys.executable, str(script), *args],
        capture_output=True,
        text=True,
        cwd=cwd,
        check=False,
        timeout=300,
    )


def started(*args: str, cwd: Path | None = None) -> dict:
    """Run a ``start`` that must succeed and return what it printed: pid, port and a way in."""
    done = serve("start", *args, cwd=cwd)
    assert done.returncode == 0, done.stderr
    return dict(json.loads(done.stdout))


def stopped(root: str, cwd: Path | None = None) -> None:
    """Run a ``stop`` of ``root`` that must succeed."""
    done = serve("stop", root, cwd=cwd)
    assert done.returncode == 0, done.stderr


def served_processes(root: Path) -> list[psutil.Process]:
    """Return the live web backends (``-m traitform_web``) whose working directory is ``root``."""
    found = []
    for process in psutil.process_iter():
        try:
            if "traitform_web" in process.cmdline() and os.path.samefile(
                process.cwd(), root
            ):
                found.append(process)
        except (psutil.Error, OSError):
            continue
    return found


def end_served_processes(root: Path) -> None:
    """Kill every backend :func:`served_processes` finds over ``root``, so a failure leaves none."""
    for process in served_processes(root):
        try:
            process.kill()
        except psutil.Error:
            continue


def kill_recorded_server(root: Path) -> int:
    """Kill the process ``root``'s server record names, wait for it to end, and return its pid."""
    record = root / serve_capture_app.SERVER_RECORD_FILENAME
    pid = int(json.loads(record.read_text(encoding="utf-8"))["pid"])
    served = psutil.Process(pid)
    served.kill()
    served.wait(timeout=30)
    return pid


def answered(printed: dict, *paths: str) -> list:
    """Return what each of ``paths`` answers, from the backend ``printed`` is the record of.

    The way in the start printed is taken for the requests, so a printed record answers once.
    """
    with httpx.Client(
        base_url=f"http://{LOOPBACK_HOST}:{printed['port']}", timeout=10
    ) as client:
        taken = client.post(
            ENTER_PATH, json={"code": code_in(printed["way_in"])}
        )
        assert taken.status_code == 200, taken.text
        key = {"Authorization": f"Bearer {taken.json()['key']}"}
        return [client.get(path, headers=key).json() for path in paths]


def answered_workspace(printed: dict) -> str:
    """Return the institution's folder the window names, from the backend ``printed`` records."""
    (shown,) = answered(printed, "/api/window")
    return str(shown["folder"])


def recording_launch(
    seen: list[dict], code: int = 0, during: Callable[[], None] | None = None
) -> Callable[..., subprocess.CompletedProcess[str]]:
    """Return a stand-in for the reader's launch that records each call.

    Each record holds the argv, the prompt on stdin, the working directory, its entries at launch
    and the environment. ``during``, when given, runs next, as the reader would while it runs, and
    may raise in place of an answer; the stand-in then answers "a stand-in report" with ``code``.
    """

    def launch(
        argv: list[str],
        stdin: str | None,
        _timeout: int,
        cwd: Path,
        env: dict[str, str] | None,
    ) -> subprocess.CompletedProcess[str]:
        seen.append(
            {
                "argv": argv,
                "stdin": stdin,
                "cwd": cwd,
                "entries": list(cwd.iterdir()),
                "env": env,
            }
        )
        if during is not None:
            during()
        answer = json.dumps({"result": "a stand-in report"})
        return subprocess.CompletedProcess(
            argv, code, stdout=answer, stderr=""
        )

    return launch
