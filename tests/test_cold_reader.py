"""tools/cold_reader.py: the launch of one cold reader with a browser alone, and its record.

Every test calls ``run_one`` or ``resolve_launch``. The reader's launch and its version probe are
the things replaced; git and the launch's own arguments are real.
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
from typing import TYPE_CHECKING, NoReturn

import pytest
from traitform_web import terminal

from tests._scratch_repo_fixtures import commit_all, scratch_repo, write
from tests._scratch_server_fixtures import recording_launch
from tests._web_fixtures import backend_session
from tools import cold_reader

if TYPE_CHECKING:
    from collections.abc import Callable
    from pathlib import Path


def _stand_in_harness(
    monkeypatch: pytest.MonkeyPatch,
    launch: Callable[..., subprocess.CompletedProcess[str]],
) -> None:
    """Replace the harness launch and its version probe, leaving git and the argv real."""
    monkeypatch.setattr(cold_reader, "launch_harness", launch)
    monkeypatch.setattr(
        cold_reader, "harness_version", lambda *_a, **_k: "stub-version"
    )


def _printing(
    stdout: object, stderr: object = "", code: int = 0
) -> Callable[..., subprocess.CompletedProcess]:
    """Return a stand-in launch that exits ``code`` having printed the streams verbatim."""

    def launch(*args: object) -> subprocess.CompletedProcess:
        return subprocess.CompletedProcess(args[0], code, stdout, stderr)

    return launch


def _empty_folder(parent: Path) -> Path:
    """Make and return an empty folder in ``parent`` for a reader to start in."""
    folder = parent / "reader"
    folder.mkdir()
    return folder


def _run_reader(cwd: Path, out: Path, prompt: str = "a goal") -> dict:
    """Run one reader from ``cwd`` as a walk does, its run folder under ``out``."""
    return cold_reader.run_one(
        "qid",
        "browser-only",
        prompt,
        cwd,
        out,
        5,
        cold_reader.resolve_launch("claude", None, None),
    )


def _run_dir(out: Path) -> Path:
    """Return the folder the run of :func:`_run_reader` writes under ``out``."""
    return out / "qid" / "browser-only" / "claude"


def _meta_on_disk(out: Path) -> dict:
    """Return the ``meta.json`` the run of :func:`_run_reader` wrote under ``out``."""
    return json.loads(
        (_run_dir(out) / "meta.json").read_text(encoding="utf-8")
    )


def _snapshot(root: Path) -> dict[str, bytes | None]:
    """Return every path under ``root`` with its bytes, a folder's being ``None``."""
    return {
        str(path.relative_to(root)): path.read_bytes()
        if path.is_file()
        else None
        for path in root.rglob("*")
    }


# ── the launch ──────────────────────────────────────────────────────────────


def test_the_reader_launches_with_one_browser_server_and_no_repository(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The argv holds one headless, in-memory browser server and no built-in tool.

    Its MCP configuration is strict, it runs in restricted mode, it allows that server's tools
    but the one that runs code outside the page, and it carries neither an added directory, plan
    mode nor a setting-source list. The model and effort are the ones the record names.
    """
    seen: list[dict] = []
    _stand_in_harness(monkeypatch, recording_launch(seen))

    meta = _run_reader(_empty_folder(tmp_path), tmp_path / "out")

    ((launched,), run_dir) = seen, _run_dir(tmp_path / "out")
    argv = launched["argv"]
    config = json.loads((run_dir / "mcp.json").read_text(encoding="utf-8"))
    ((name, server),) = config["mcpServers"].items()
    assert argv[:4] == [
        cold_reader.CLAUDE,
        "--print",
        "--output-format",
        "json",
    ]
    assert "--no-session-persistence" in argv
    assert {"--headless", "--isolated"} <= set(server["args"])
    assert any(arg.startswith("@playwright/mcp@") for arg in server["args"])
    assert argv[argv.index("--mcp-config") + 1] == str(run_dir / "mcp.json")
    assert "--strict-mcp-config" in argv
    assert "--restricted" in argv
    assert "--setting-sources" not in argv
    assert argv[argv.index("--tools") + 1] == ""
    assert argv[argv.index("--allowedTools") + 1] == f"mcp__{name}"
    assert (
        argv[argv.index("--disallowedTools") + 1]
        == f"mcp__{name}__browser_run_code_unsafe"
    )
    assert "--add-dir" not in argv
    assert "--permission-mode" not in argv
    assert argv[argv.index("--model") + 1] == meta["model_resolved"] == "opus"
    assert (
        argv[argv.index("--effort") + 1] == meta["effort_requested"] == "high"
    )
    assert meta["model_source"] == "parity table"


def test_the_reader_launches_from_an_empty_folder_with_no_claude_variable(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The reader's launch drops what the in-app terminal withholds; the run records the condition.

    Two variables a Claude Code session sets and ``PYTHONPATH`` are absent from the launch's
    environment; ``PATH`` is kept.
    """
    seen: list[dict] = []
    _stand_in_harness(monkeypatch, recording_launch(seen))
    monkeypatch.setenv("CLAUDECODE", "1")
    monkeypatch.setenv("CLAUDE_CODE_ENTRYPOINT", "cli")
    monkeypatch.setenv("PYTHONPATH", str(tmp_path))
    empty = _empty_folder(tmp_path)

    meta = _run_reader(empty, tmp_path / "out")

    (launched,) = seen
    assert launched["cwd"] == empty
    assert launched["entries"] == []
    assert launched["env"] is not None
    assert not {"CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "PYTHONPATH"} & set(
        launched["env"]
    )
    assert "PATH" in {k.upper() for k in launched["env"]}
    assert meta["condition"] == "browser-only"
    assert meta["fault"] == ""


def test_the_reader_and_the_in_app_terminals_child_inherit_one_environment(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The reader's launch and the in-app terminal's ``spawn_env`` agree.

    Each route's own answer is compared, under one environment holding a variable of each
    withheld kind: the environment the reader's launch is handed, and the terminal child's less
    the three variables the terminal sets for its own child.
    """
    seen: list[dict] = []
    _stand_in_harness(monkeypatch, recording_launch(seen))
    for name in (
        "CLAUDECODE",
        "FORCE_PROMPT_CACHING_5M",
        "DISABLE_PROMPT_CACHING_OPUS",
        "PYTHONPATH",
    ):
        monkeypatch.setenv(name, "1")
    empty = _empty_folder(tmp_path)
    (tmp_path / "workspace").mkdir()

    with backend_session(tmp_path / "workspace"):
        _run_reader(empty, tmp_path / "out")
        child = terminal.spawn_env("t1", "a-sample-session-key")

    (launched,) = seen
    own = {"PWD", terminal.TERMINAL_SESSION_ENV, terminal.SESSION_KEY_ENV}
    assert {k: v for k, v in launched["env"].items() if k not in own} == {
        k: v for k, v in child.items() if k not in own
    }


def test_a_reader_is_refused_from_a_working_directory_holding_a_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[dict] = []
    _stand_in_harness(monkeypatch, recording_launch(seen))
    used = _empty_folder(tmp_path)
    (used / "CLAUDE.md").write_text("an instruction", encoding="utf-8")

    with pytest.raises(SystemExit, match="not an empty directory"):
        _run_reader(used, tmp_path / "out")
    assert seen == []
    assert not (tmp_path / "out").exists()


def test_a_character_outside_the_console_codepage_survives_the_trip_to_the_reader(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A box-drawing character reaches a real child's stdin and its stdout decodes intact."""
    real_launch = cold_reader.launch_harness
    echo_child = [
        sys.executable,
        "-c",
        "import sys; sys.stdout.write(sys.stdin.read())",
    ]
    _stand_in_harness(
        monkeypatch, lambda _argv, *rest: real_launch(echo_child, *rest)
    )
    prompt = "a box-drawing rule: ───"

    meta = _run_reader(_empty_folder(tmp_path), tmp_path / "out", prompt)

    run_dir = _run_dir(tmp_path / "out")
    assert (run_dir / "prompt.txt").read_text(encoding="utf-8") == prompt
    assert (run_dir / "stdout.txt").read_text(encoding="utf-8") == prompt
    assert (
        meta["prompt_sha256"]
        == hashlib.sha256(prompt.encode("utf-8")).hexdigest()
    )
    assert meta["exit_code"] == 0


def test_a_model_and_effort_named_are_what_the_launch_carries() -> None:
    launch = cold_reader.resolve_launch("claude", "claude-opus-5", "max")

    assert (launch.model, launch.effort) == ("claude-opus-5", "max")
    assert launch.model_source == "flag"


def test_an_effort_the_harness_would_ignore_is_refused() -> None:
    with pytest.raises(SystemExit, match="claude effort 'turbo'"):
        cold_reader.resolve_launch("claude", None, "turbo")


# ── the answer ──────────────────────────────────────────────────────────────


@pytest.mark.parametrize("stdout", [None, b"bytes not str"])
def test_a_reader_returning_no_usable_stdout_still_records_its_run(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, stdout: bytes | None
) -> None:
    _stand_in_harness(monkeypatch, _printing(stdout))

    meta = _run_reader(_empty_folder(tmp_path), tmp_path / "out")

    assert (_run_dir(tmp_path / "out") / "stdout.txt").is_file()
    assert meta == _meta_on_disk(tmp_path / "out")


@pytest.mark.parametrize(
    ("stdout", "source", "answer"),
    [
        (json.dumps({"result": " a report "}), "result_field", "a report"),
        (
            'a warning\n{"result": "a report"}\n',
            "result_line",
            "a report",
        ),
        ("a short plain-text answer", "raw_stdout", None),
        (
            json.dumps({"unexpected_field": "some value"}, indent=2),
            "whole_payload",
            None,
        ),
        (
            json.dumps({"result": [{"text": "a report"}]}, indent=2),
            "whole_payload",
            None,
        ),
        (json.dumps({"result": None}, indent=2), "whole_payload", None),
        (
            json.dumps(
                {
                    "result": "see the file",
                    "permission_denials": [
                        {
                            "tool_input": {
                                "content": "the whole report, drafted"
                            }
                        }
                    ],
                }
            ),
            "denied_write_draft",
            "the whole report, drafted",
        ),
    ],
    ids=[
        "result",
        "result-after-a-warning",
        "plain-text",
        "no-result-key",
        "a-list-result",
        "a-null-result",
        "a-refused-write",
    ],
)
def test_a_readers_answer_is_kept_whatever_shape_it_arrived_in(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    stdout: str,
    source: str,
    answer: str | None,
) -> None:
    """Each shape yields its answer and no fault; an ``answer`` of ``None`` is stdout itself."""
    _stand_in_harness(monkeypatch, _printing(stdout))

    meta = _run_reader(_empty_folder(tmp_path), tmp_path / "out")

    response = _run_dir(tmp_path / "out") / "response.md"
    assert response.read_text(encoding="utf-8") == (answer or stdout)
    assert meta["response_source"] == source
    assert meta["fault"] == ""


@pytest.mark.parametrize(
    ("stdout", "source"),
    [
        ("", "raw_stdout"),
        (json.dumps({"result": ""}), "empty_response"),
        (json.dumps({"result": "  \n "}), "empty_response"),
        ("not json, just noise " * 6000, "extraction_failed"),
    ],
    ids=["nothing", "empty", "whitespace", "oversized"],
)
def test_a_reader_that_gave_no_answer_is_a_faulted_run(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, stdout: str, source: str
) -> None:
    _stand_in_harness(monkeypatch, _printing(stdout))

    meta = _run_reader(_empty_folder(tmp_path), tmp_path / "out")

    assert meta["response_source"] == source
    assert meta["response_chars"] == 0
    assert "no answer text" in meta["fault"]
    assert meta == _meta_on_disk(tmp_path / "out")


@pytest.mark.parametrize(
    ("used", "mismatch"),
    [("claude-opus-5-6", False), ("claude-haiku-5", True)],
    ids=["the-alias's", "another"],
)
def test_a_reader_that_ran_on_another_model_is_a_faulted_run(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, used: str, mismatch: bool
) -> None:
    stdout = json.dumps({"result": "a report", "modelUsage": {used: {}}})
    _stand_in_harness(monkeypatch, _printing(stdout))

    meta = _run_reader(_empty_folder(tmp_path), tmp_path / "out")

    assert meta["model_used"] == used
    assert meta["model_mismatch"] is mismatch
    assert (f"it ran on {used}" in meta["fault"]) is mismatch


@pytest.mark.parametrize(
    ("failure", "code", "says"),
    [
        (
            subprocess.TimeoutExpired("claude", 5, output=b"partial"),
            -1,
            "TIMEOUT after 5s",
        ),
        (PermissionError("access is denied"), -2, "access is denied"),
    ],
    ids=["timeout", "launch-refused"],
)
def test_a_reader_cut_off_or_never_started_is_recorded_with_its_fault(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    failure: Exception,
    code: int,
    says: str,
) -> None:
    def fail(*_args: object) -> NoReturn:
        __tracebackhide__ = True
        raise failure

    _stand_in_harness(monkeypatch, fail)

    meta = _run_reader(_empty_folder(tmp_path), tmp_path / "out")

    stderr = _run_dir(tmp_path / "out") / "stderr.txt"
    assert says in stderr.read_text(encoding="utf-8")
    assert meta["exit_code"] == code
    assert f"the harness exited {code}" in meta["fault"]
    assert meta == _meta_on_disk(tmp_path / "out")


# ── the run folder ──────────────────────────────────────────────────────────


@pytest.mark.parametrize("left_by", ["a run", "a launch that raised", "none"])
def test_a_run_into_a_folder_that_exists_is_refused_and_leaves_it_as_it_was(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, left_by: str
) -> None:
    """A folder holding a whole run, one with no record and an empty one are each refused."""
    out = tmp_path / "out"
    empty = _empty_folder(tmp_path)
    if left_by == "a run":
        _stand_in_harness(monkeypatch, recording_launch([]))
        _run_reader(empty, out)
    elif left_by == "a launch that raised":

        def raising_launch(*_args: object) -> NoReturn:
            raise RuntimeError("a launch failure the run does not catch")

        _stand_in_harness(monkeypatch, raising_launch)
        with pytest.raises(RuntimeError, match="does not catch"):
            _run_reader(empty, out)
        assert (_run_dir(out) / "prompt.txt").is_file()
        assert not (_run_dir(out) / "meta.json").exists()
    else:
        _run_dir(out).mkdir(parents=True)
    seen: list[dict] = []
    _stand_in_harness(monkeypatch, recording_launch(seen))
    first = _snapshot(out)

    with pytest.raises(SystemExit) as refused:
        _run_reader(empty, out)

    assert str(_run_dir(out)) in str(refused.value)
    assert "new question id" in str(refused.value)
    assert seen == []
    assert _snapshot(out) == first


# ── the commit of the checkout the reader starts in ─────────────────────────


def _commit_while_running(repo: Path, made: list[str]) -> Callable[[], None]:
    """Return a stand-in's action that commits a new file in ``repo`` and appends the new HEAD."""

    def commit() -> None:
        write(repo / "moved.txt", "moved")
        made.append(commit_all(repo, "moved while the harness ran"))

    return commit


@pytest.mark.parametrize("code", [0, 1])
def test_a_checkout_that_moved_during_the_run_is_named_in_the_fault_by_both_commits(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, code: int
) -> None:
    """The fault names both hashes, beside the harness's own exit where that failed too."""
    repo = scratch_repo(tmp_path)
    first = commit_all(repo, "first")
    made: list[str] = []
    _stand_in_harness(
        monkeypatch,
        recording_launch([], code, during=_commit_while_running(repo, made)),
    )

    meta = _run_reader(_empty_folder(repo), tmp_path / "out")

    (second,) = made
    assert first in meta["fault"]
    assert second in meta["fault"]
    assert ("the harness exited 1" in meta["fault"]) is (code == 1)
    assert meta["commit_at_start"] == first
    assert meta["commit_at_end"] == second
    assert meta == _meta_on_disk(tmp_path / "out")


def test_a_checkout_left_alone_records_one_commit_at_both_ends_and_no_fault(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    repo = scratch_repo(tmp_path)
    head = commit_all(repo, "first")
    _stand_in_harness(monkeypatch, recording_launch([]))

    meta = _run_reader(_empty_folder(repo), tmp_path / "out")

    assert meta["commit_at_start"] == head
    assert meta["commit_at_end"] == head
    assert meta["commit_read_error"] == ""
    assert meta["fault"] == ""
    assert meta == _meta_on_disk(tmp_path / "out")


def test_a_checkout_whose_commit_cannot_be_read_after_the_run_keeps_the_record_and_faults(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A stand-in that damages HEAD: the record is written, holds git's message and is faulted."""
    repo = scratch_repo(tmp_path)
    head = commit_all(repo, "first")
    _stand_in_harness(
        monkeypatch,
        recording_launch(
            [],
            during=lambda: write(
                repo / ".git" / "HEAD", "ref: refs/heads/missing\n"
            ),
        ),
    )

    meta = _run_reader(_empty_folder(repo), tmp_path / "out")

    assert meta["commit_read_error"] != ""
    assert meta["commit_read_error"] in meta["fault"]
    assert meta["commit_at_start"] == head
    assert meta["commit_at_end"] is None
    assert meta == _meta_on_disk(tmp_path / "out")


def test_a_checkout_whose_commit_cannot_be_read_refuses_the_run_before_the_launch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A repository with no commit refuses the run with git's message and writes nothing."""
    repo = scratch_repo(tmp_path)
    git_says = subprocess.run(
        ["git", "rev-parse", "HEAD"],
        cwd=str(repo),
        capture_output=True,
        text=True,
        check=False,
    ).stderr.strip()
    assert git_says
    seen: list[dict] = []
    _stand_in_harness(monkeypatch, recording_launch(seen))

    with pytest.raises(cold_reader.CommitReadError, match=re.escape(git_says)):
        _run_reader(_empty_folder(repo), tmp_path / "out")

    assert seen == []
    assert not (tmp_path / "out").exists()


def test_a_directory_in_no_checkout_records_no_commit_and_runs_no_git(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """From a directory with no checkout the commit keys hold None, with no fault and no command."""
    commands: list[object] = []

    def record_command(*args: object, **_kwargs: object) -> NoReturn:
        commands.append(args)
        raise AssertionError(
            "no command is run for a directory in no checkout"
        )

    _stand_in_harness(monkeypatch, recording_launch([]))
    monkeypatch.setattr(cold_reader.subprocess, "run", record_command)

    meta = _run_reader(_empty_folder(tmp_path), tmp_path / "out")

    assert meta["commit_at_start"] is None
    assert meta["commit_at_end"] is None
    assert meta["fault"] == ""
    assert commands == []
    assert meta == _meta_on_disk(tmp_path / "out")
