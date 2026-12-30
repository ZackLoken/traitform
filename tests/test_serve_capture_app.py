"""tools/serve_capture_app.py: the environment it builds, the roots it refuses, and its server.

The environment and refusal tests start no server and run on every host. The tests marked
``ON_WINDOWS`` start real backends over scratch harness roots through the tool's command line,
since the tool ends one with ``taskkill /T``; each ends whatever backend it left running.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING

import psutil
import pytest
from traitform_mcp.web_client import (
    free_port,
    record_backend_port,
    resolve_web_port,
)

from tests._scratch_server_fixtures import (
    ON_WINDOWS,
    answered,
    answered_workspace,
    end_served_processes,
    kill_recorded_server,
    serve,
    served_processes,
    started,
    stopped,
)
from tools import cold_walkthrough, serve_capture_app
from traitform_mcp.institution.programs import PHOTOGRAPHS
from traitform_mcp.web_client import (
    free_port,
    record_backend_port,
    resolve_web_port,
)
from traitform_web.trust_boundary import new_key

if TYPE_CHECKING:
    from pathlib import Path


@pytest.fixture
def make_root(
    tmp_path_factory: pytest.TempPathFactory,
) -> Iterator[Callable[[], Path]]:
    """Yield a maker of fresh harness roots outside the test's own workspace.

    Every backend still running over a root it made is ended after the test.
    """
    made: list[Path] = []

    def make() -> Path:
        made.append(tmp_path_factory.mktemp("harness").resolve())
        return made[-1]

    yield make
    for root in made:
        end_served_processes(root)


@pytest.fixture
def harness(make_root: Callable[[], Path]) -> Path:
    """Return one fresh harness root (:func:`make_root`)."""
    return make_root()


def test_the_workspace_and_port_point_under_the_given_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The built environment sets the workspace under the root, the requested port, unbuffered.

    ``TRAITFORM_WORKSPACE`` is ``<root>/institution``, ``TRAITFORM_WEB_PORT`` is ``"8799"`` and
    ``PYTHONUNBUFFERED`` is ``"1"``.
    """
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path / "harness"
    env = serve_capture_app.build_environ(root, 8799, {})

    assert env["TRAITFORM_WORKSPACE"] == str(root / "institution")
    assert env["TRAITFORM_WEB_PORT"] == "8799"
    assert env["PYTHONUNBUFFERED"] == "1"


def test_pythonpath_carries_the_repository_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The built ``PYTHONPATH`` leads with the repository root and keeps its existing entries."""
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    monkeypatch.setenv("PYTHONPATH", str(tmp_path / "existing"))
    root = tmp_path / "harness"

    env = serve_capture_app.build_environ(root, 8799, {})

    parts = env["PYTHONPATH"].split(os.pathsep)
    assert str(serve_capture_app.REPO_ROOT) == parts[0]
    assert str(tmp_path / "existing") in parts


def test_a_root_under_the_repository_is_refused() -> None:
    root = serve_capture_app.REPO_ROOT / "scratch_harness"
    with pytest.raises(SystemExit, match="is under the repository"):
        serve_capture_app.build_environ(root, 8799, {})


def test_the_repository_root_itself_is_refused() -> None:
    with pytest.raises(SystemExit, match="is under the repository"):
        serve_capture_app.build_environ(serve_capture_app.REPO_ROOT, 8799, {})


def test_a_root_under_the_callers_own_active_workspace_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    active_workspace = tmp_path / "S" / "real-project"
    monkeypatch.setenv("TRAITFORM_WORKSPACE", str(active_workspace))
    root = active_workspace / "harness"

    with pytest.raises(SystemExit, match="own TRAITFORM_WORKSPACE"):
        serve_capture_app.build_environ(root, 8799, {})


def test_a_root_outside_both_is_admitted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TRAITFORM_WORKSPACE", str(tmp_path / "elsewhere"))
    root = tmp_path / "harness"

    env = serve_capture_app.build_environ(root, 8799, {})

    assert env["TRAITFORM_WORKSPACE"] == str(root / "institution")


def test_a_root_containing_the_callers_own_active_workspace_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A root containing the process's own active workspace is refused.

    A root holding the process's own TRAITFORM_WORKSPACE as a subdirectory is refused naming that
    workspace variable.
    """
    root = tmp_path / "harness"
    active_workspace = root / "nested" / "real-project"
    monkeypatch.setenv("TRAITFORM_WORKSPACE", str(active_workspace))

    with pytest.raises(SystemExit, match="own TRAITFORM_WORKSPACE"):
        serve_capture_app.build_environ(root, 8799, {})


def test_a_root_that_already_carries_its_own_traitform_state_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path / "harness"
    (root / ".traitform").mkdir(parents=True)

    with pytest.raises(SystemExit, match="already looks like a workspace"):
        serve_capture_app.build_environ(root, 8799, {})


def test_a_root_whose_child_already_carries_traitform_state_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path / "harness"
    (root / "existing_project" / ".traitform").mkdir(parents=True)

    with pytest.raises(SystemExit, match="already looks like a workspace"):
        serve_capture_app.build_environ(root, 8799, {})


def test_a_fresh_root_with_no_traitform_workspace_bound_is_admitted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A fresh root with no workspace bound and no ``.traitform`` under it is admitted."""
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path / "harness"

    env = serve_capture_app.build_environ(root, 8799, {})

    assert env["TRAITFORM_WORKSPACE"] == str(root / "institution")


def test_stop_refuses_outright_on_a_non_windows_host(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(serve_capture_app.sys, "platform", "linux")

    with pytest.raises(SystemExit, match="Windows-only"):
        serve_capture_app.stop(tmp_path)


def test_stop_is_not_refused_for_platform_on_windows(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """On a Windows host, stop passes the platform check and reaches its real work.

    It reaches the missing server record's refusal.
    """
    monkeypatch.setattr(serve_capture_app.sys, "platform", "win32")

    with pytest.raises(
        SystemExit, match=f"no {serve_capture_app.SERVER_RECORD_FILENAME}"
    ):
        serve_capture_app.stop(tmp_path)


def test_the_callers_image_roots_do_not_reach_the_scratch_server(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """``TRAITFORM_IMAGE_ROOTS`` in the caller's environment is absent from the server's."""
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    monkeypatch.setenv("TRAITFORM_IMAGE_ROOTS", str(tmp_path))

    env = serve_capture_app.build_environ(tmp_path / "harness", 8799, {})

    assert "TRAITFORM_IMAGE_ROOTS" not in env


def test_a_workspace_linked_outside_the_root_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path / "harness"
    root.mkdir()
    (tmp_path / "elsewhere").mkdir()
    os.symlink(
        tmp_path / "elsewhere", root / "institution", target_is_directory=True
    )

    with pytest.raises(SystemExit, match="resolves outside"):
        serve_capture_app.build_environ(root, 8799, {})


def test_an_outside_folder_linked_from_outside_the_root_is_refused(
    tmp_path_factory: pytest.TempPathFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The small program's photographs folder, made by the console, linked to one outside."""
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path_factory.mktemp("harness").resolve()
    settings = cold_walkthrough.make_program("small", root)
    elsewhere = tmp_path_factory.mktemp("elsewhere").resolve()
    (root / PHOTOGRAPHS).rename(elsewhere / PHOTOGRAPHS)
    os.symlink(
        elsewhere / PHOTOGRAPHS, root / PHOTOGRAPHS, target_is_directory=True
    )

    with pytest.raises(SystemExit, match="resolves outside"):
        serve_capture_app.build_environ(root, 8799, settings)


def test_a_project_linked_into_the_institutions_folder_from_outside_the_root_is_refused(
    project: Path,
    tmp_path_factory: pytest.TempPathFactory,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A project made by ``initialize_project`` outside the root, linked into the served folder."""
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path_factory.mktemp("harness").resolve()
    (root / "institution").mkdir()
    os.symlink(
        project, root / "institution" / "linked", target_is_directory=True
    )

    with pytest.raises(SystemExit, match="resolves outside"):
        serve_capture_app.build_environ(root, 8799, {})


def test_a_project_made_inside_the_root_is_served(
    tmp_path_factory: pytest.TempPathFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A project ``initialize_project`` makes in the served folder itself is no refusal."""
    from tests._web_fixtures import new_project

    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path_factory.mktemp("harness").resolve()
    new_project(root / "institution" / "inside")

    env = serve_capture_app.build_environ(root, 8799, {})

    assert env["TRAITFORM_WORKSPACE"] == str(root / "institution")


def test_a_wait_for_processes_that_outlive_it_refuses_naming_them() -> None:
    """A process left running past the wait is named, and the wait returns once all have ended."""
    alive = subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(60)"]
    )
    tree = [psutil.Process(alive.pid)]
    try:
        with pytest.raises(SystemExit, match=f"process {alive.pid}"):
            serve_capture_app.wait_gone(tree, 0.1)
    finally:
        alive.kill()
    serve_capture_app.wait_gone(tree, serve_capture_app.STOP_WAIT_S)


def test_the_settings_of_a_program_made_in_the_root_reach_the_server(
    harness: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The settings the console printed for the trouble program are the server's, whole."""
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    settings = cold_walkthrough.make_program("trouble", harness)

    env = serve_capture_app.build_environ(harness, 8799, settings)

    assert {name: env[name] for name in settings} == settings


def test_settings_naming_another_institutions_folder_are_refused(
    harness: Path, tmp_path_factory: pytest.TempPathFactory
) -> None:
    """A program made elsewhere is not served from this root, whose institution is its own."""
    settings = cold_walkthrough.make_program(
        "empty", tmp_path_factory.mktemp("elsewhere").resolve()
    )

    with pytest.raises(SystemExit, match="make the program in the root"):
        serve_capture_app.build_environ(harness, 8799, settings)


@ON_WINDOWS
def test_a_start_over_a_made_program_serves_its_institution_and_its_photographs(
    harness: Path,
) -> None:
    """The small program the console made is the window's, and no dataset of it is lost.

    Its photographs lie in an outside folder only its settings name, so a server without them
    finds the program's dataset not found.
    """
    settings = harness.parent / f"{harness.name}-settings.json"
    settings.write_text(
        json.dumps(cold_walkthrough.make_program("small", harness)),
        encoding="utf-8",
    )

    info = started(str(harness), "--settings", str(settings))
    shown, found = answered(info, "/api/window", "/api/problems")

    assert os.path.samefile(shown["folder"], harness / "institution")
    assert shown["institution"]["name"] == "Made-up Breeding Program"
    assert [
        x for x in found["problems"] if x["cause"]["folder"] == PHOTOGRAPHS
    ] == []
    stopped(str(harness))


def test_a_root_whose_workspace_holds_the_backends_own_port_record_is_admitted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """What a first start leaves, the backend's port record under the workspace, refuses nothing.

    The record is written through the backend's own writer, ``record_backend_port``.
    """
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    root = tmp_path / "harness"
    (root / "institution").mkdir(parents=True)
    record_backend_port(root / "institution", 8799)
    assert (root / "institution" / ".traitform").is_dir()

    env = serve_capture_app.build_environ(root, 8799, {})

    assert env["TRAITFORM_WORKSPACE"] == str(root / "institution")


def test_start_refuses_a_host_it_cannot_stop_on_before_starting_anything(
    harness: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(serve_capture_app.sys, "platform", "linux")

    with pytest.raises(SystemExit, match="Windows-only"):
        serve_capture_app.start(harness, {}, free_port(0))
    assert not (harness / serve_capture_app.SERVER_LOG_FILENAME).exists()
    assert served_processes(harness) == []


@ON_WINDOWS
def test_a_start_naming_no_port_serves_its_own_workspace_on_the_port_the_backend_recorded(
    harness: Path,
) -> None:
    info = started(str(harness))
    workspace = harness / "institution"
    record = (harness / serve_capture_app.SERVER_RECORD_FILENAME).read_text(
        encoding="utf-8"
    )

    assert set(info) == {"pid", "port", "way_in"}
    assert json.loads(record) == {"pid": info["pid"], "port": info["port"]}
    assert info["port"] == resolve_web_port(workspace)
    assert info["way_in"].startswith(f"http://127.0.0.1:{info['port']}/#in=")
    assert os.path.samefile(answered_workspace(info), workspace)
    stopped(str(harness))
    assert served_processes(harness) == []


@ON_WINDOWS
def test_a_start_naming_a_free_port_serves_its_own_workspace_there(
    harness: Path,
) -> None:
    port = free_port(0)

    info = started(str(harness), "--port", str(port))

    assert info["port"] == port
    assert os.path.samefile(answered_workspace(info), harness / "institution")
    stopped(str(harness))


@ON_WINDOWS
def test_a_port_another_backend_holds_is_never_taken_for_the_started_server(
    harness: Path, make_root: Callable[[], Path]
) -> None:
    """Asked for the port a second scratch backend holds, the start serves on its own port.

    The second backend still answers for its own workspace afterwards.
    """
    other = make_root()
    holder = started(str(other), "--port", str(free_port(0)))
    taken = holder["port"]

    info = started(str(harness), "--port", str(taken))

    assert info["port"] != taken
    assert os.path.samefile(answered_workspace(info), harness / "institution")
    assert os.path.samefile(answered_workspace(holder), other / "institution")
    stopped(str(harness))
    stopped(str(other))


@ON_WINDOWS
def test_a_used_root_starts_again_when_another_backend_holds_its_last_port(
    harness: Path, make_root: Callable[[], Path]
) -> None:
    """The port a used root's workspace last recorded, now another backend's, is not its own.

    The second backend holds the port the first start bound, which that start's record still
    names after its stop.
    """
    last = started(str(harness), "--port", str(free_port(0)))["port"]
    stopped(str(harness))
    other = make_root()
    assert started(str(other), "--port", str(last))["port"] == last

    info = started(str(harness))

    assert info["port"] != last
    assert os.path.samefile(answered_workspace(info), harness / "institution")
    stopped(str(harness))
    stopped(str(other))


@ON_WINDOWS
def test_an_answer_for_another_start_is_refused_and_leaves_that_backend_running(
    harness: Path, make_root: Callable[[], Path]
) -> None:
    """A recorded port another start's backend answers on is refused, the waited-on process ended.

    The workspace's record names a second real backend's port, written by the backend's own
    writer; the process waited on is the test's own, and the key waited with is not that
    backend's. No server record is written, and the second backend still answers for its own
    workspace.
    """
    other = make_root()
    holder = started(str(other), "--port", str(free_port(0)))
    taken = holder["port"]
    workspace = harness / "institution"
    workspace.mkdir()
    record_backend_port(workspace, taken)
    waited = subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(300)"]
    )

    with pytest.raises(SystemExit, match="answers for another start"):
        serve_capture_app.record_when_ready(
            waited, harness, workspace, 60, new_key()
        )
    assert waited.poll() is not None
    assert not (harness / serve_capture_app.SERVER_RECORD_FILENAME).exists()
    assert os.path.samefile(answered_workspace(holder), other / "institution")
    stopped(str(other))


@ON_WINDOWS
def test_a_root_named_by_a_relative_path_serves_that_roots_workspace(
    harness: Path,
) -> None:
    info = started(
        harness.name, "--port", str(free_port(0)), cwd=harness.parent
    )

    assert os.path.samefile(answered_workspace(info), harness / "institution")
    stopped(harness.name, cwd=harness.parent)


@ON_WINDOWS
def test_a_start_whose_server_exits_early_leaves_no_process(
    harness: Path,
) -> None:
    """A port no socket can bind ends the backend at its start; the refusal says so."""
    done = serve("start", str(harness), "--port", "70000")

    assert done.returncode != 0
    assert "exited early" in done.stderr
    assert served_processes(harness) == []
    assert not (harness / serve_capture_app.SERVER_RECORD_FILENAME).exists()


@ON_WINDOWS
def test_a_start_that_times_out_ends_the_process_it_started(
    harness: Path,
) -> None:
    with pytest.raises(SystemExit, match="did not answer"):
        serve_capture_app.start(harness, {}, None, timeout_s=0)
    assert served_processes(harness) == []
    assert not (harness / serve_capture_app.SERVER_RECORD_FILENAME).exists()


@ON_WINDOWS
def test_a_stop_whose_kill_fails_refuses_and_keeps_the_record(
    harness: Path,
) -> None:
    """A stop whose server is already gone cannot kill it: it refuses naming the process."""
    started(str(harness), "--port", str(free_port(0)))
    pid = kill_recorded_server(harness)

    done = serve("stop", str(harness))

    assert done.returncode != 0
    assert f"process {pid}" in done.stderr
    assert (harness / serve_capture_app.SERVER_RECORD_FILENAME).is_file()


@ON_WINDOWS
def test_a_second_start_and_stop_over_a_used_root_succeed(
    harness: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """With no workspace bound to the caller, a used root holding a made program starts again."""
    monkeypatch.delenv("TRAITFORM_WORKSPACE", raising=False)
    settings = harness.parent / f"{harness.name}-settings.json"
    settings.write_text(
        json.dumps(cold_walkthrough.make_program("small", harness)),
        encoding="utf-8",
    )
    for _ in range(2):
        info = started(
            str(harness),
            "--settings",
            str(settings),
            "--port",
            str(free_port(0)),
        )
        assert os.path.samefile(
            answered_workspace(info), harness / "institution"
        )
        stopped(str(harness))
    assert served_processes(harness) == []
