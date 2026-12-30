"""Launch one cold reader with a browser alone and record its answer.

Each run writes a directory holding the exact prompt, the exact argv, the harness's
stdout and stderr, the extracted final response, and metadata describing what the
harness was, how long it took, and the commit the working directory's checkout was at when the
harness started and when it ended. The two commits are the ends of the run: they do not catch an
uncommitted edit, a stash, or a checkout moved away and back between the reads.

The ``browser-only`` condition is the reader's: Claude, from an empty working directory, with one
headless browser server, no built-in tool, no added directory, in restricted mode, and without the
variables the in-app terminal withholds from its children. Restricted mode ignores the user,
project and local settings files, while managed settings still apply (Claude Code's ``--help`` at
2.1.325), and, measured once at that version, it gave the reader no instruction file or memory. It
does not withhold the account's email address, which still reaches the reader, nor, from a working
directory inside a repository, that repository's git status.

It is imported and has no command line.
"""

from __future__ import annotations

import dataclasses
import datetime
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import sys

from traitform_web.terminal import inherited_env

CLAUDE = (
    os.environ.get("TRAITFORM_CLAUDE_BIN")
    or shutil.which("claude")
    or "claude"
)
"""The Claude Code executable: the explicit override, then the one on the search path."""

CONDITIONS = {
    "browser-only": (
        "A cold reader with a browser alone; tools/cold_reader.py's module docstring "
        "states what its launch withholds and what still reaches it."
    ),
}
"""What each condition a reader runs under gives it, by the condition's name."""

BROWSER_SERVER_NAME = "playwright"
BROWSER_SERVER = {
    "command": "npx",
    "args": [
        "-y",
        "@playwright/mcp@0.0.85",
        "--headless",
        "--isolated",
        "--browser",
        "msedge",
    ],
}
"""The reader's one MCP server: the Playwright MCP server pinned at 0.0.85, headless,
its profile kept in memory, driving the installed Edge; each option is one its own ``--help``
lists at that version."""

BROWSER_DENIED_TOOL = f"mcp__{BROWSER_SERVER_NAME}__browser_run_code_unsafe"
"""The browser server's one tool that runs code outside the page, denied to the reader."""

DEFAULT_TIMEOUT_S = 1800
"""Seconds a run is given before it is cut off."""

PARITY = {"claude": {"model": "opus", "effort": "high"}}
"""The default model and reasoning effort per family, used where the caller names none."""

CLAUDE_EFFORTS = ("low", "medium", "high", "xhigh", "max")

MAX_RAW_STREAM_CHARS = 100_000
"""The longest raw stdout taken as an answer.

The largest recorded legitimate answer is near 39k characters and observed extraction failures on
real runs sit at 127k and 303k, so this separates a real answer from a raw dump."""


@dataclasses.dataclass(frozen=True)
class Launch:
    """What one run launches with: the family, its model and source, and its effort."""

    family: str
    requested_model: str | None
    model: str
    model_source: str
    effort: str


def resolve_launch(
    family: str, model: str | None, effort: str | None
) -> Launch:
    """Return what ``family`` launches with from the caller's ``model`` and ``effort``.

    One left unset takes :data:`PARITY`'s value, and the model's source is recorded as ``flag``
    or ``parity table``. An effort not in :data:`CLAUDE_EFFORTS` raises ``SystemExit``.
    """
    resolved_effort = effort or PARITY[family]["effort"]
    if resolved_effort not in CLAUDE_EFFORTS:
        raise SystemExit(
            f"claude effort {effort!r} is not one of {', '.join(CLAUDE_EFFORTS)}; the harness "
            "would ignore it and run on its default"
        )
    return Launch(
        family,
        model,
        model or PARITY[family]["model"],
        "flag" if model else "parity table",
        resolved_effort,
    )


def claude_model_used(stdout: str) -> str | None:
    """Return the model Claude Code reports it ran, from the JSON result's ``modelUsage`` keys."""
    stripped = stdout.strip()
    start = stripped.find("{")
    if start < 0:
        return None
    try:
        used = json.loads(stripped[start:]).get("modelUsage") or {}
    except (json.JSONDecodeError, AttributeError):
        return None
    return ",".join(sorted(used)) or None


def model_matches(requested: str, used: str) -> bool:
    """Return whether the model the harness reports corresponds to the one requested.

    A full id must appear as itself, an alias must appear inside every reported id.
    """
    return all(
        requested == name or requested in name for name in used.split(",")
    )


def as_text(stream: object) -> str:
    """Return a captured stream as text.

    ``None`` becomes the empty string and bytes decode as UTF-8 with replacement.
    """
    if stream is None:
        return ""
    if isinstance(stream, bytes):
        return stream.decode(errors="replace")
    return str(stream)


def harness_version(exe: str) -> str:
    """Return the first line ``exe`` prints for ``--version``, or ``"unknown"`` when it cannot."""
    try:
        out = subprocess.run(
            [exe, "--version"],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        return (out.stdout or out.stderr).strip().splitlines()[0]
    except (OSError, subprocess.SubprocessError, IndexError):
        return "unknown"


def build_claude(run_dir: pathlib.Path, launch: Launch) -> list[str]:
    """Return the reader's headless Claude Code argv, writing its MCP config into ``run_dir``.

    The prompt goes on stdin. The MCP config is strict and holds :data:`BROWSER_SERVER` alone,
    whose tools but :data:`BROWSER_DENIED_TOOL` are allowed, with no built-in tool, in restricted
    mode.
    """
    cfg = run_dir / "mcp.json"
    cfg.write_text(
        json.dumps(
            {"mcpServers": {BROWSER_SERVER_NAME: BROWSER_SERVER}}, indent=2
        ),
        encoding="utf-8",
    )
    return [
        CLAUDE,
        "--print",
        "--output-format",
        "json",
        "--no-session-persistence",
        "--effort",
        launch.effort,
        "--mcp-config",
        str(cfg),
        "--strict-mcp-config",
        "--restricted",
        "--tools",
        "",
        "--allowedTools",
        f"mcp__{BROWSER_SERVER_NAME}",
        "--disallowedTools",
        BROWSER_DENIED_TOOL,
        "--model",
        launch.model,
    ]


class CommitReadError(RuntimeError):
    """Git failed to name the commit of a directory that is inside a checkout."""


def checkout_commit(directory: pathlib.Path) -> str | None:
    """Return the commit ``directory``'s checkout is at, or None when it is in no checkout.

    A directory is in no checkout when neither it nor any parent holds a ``.git`` entry; that is
    read from the filesystem and runs no command. Inside a checkout the answer is
    ``git rev-parse HEAD``'s, and any failure of that command raises :class:`CommitReadError`,
    never None: carrying git's own message when git ran and exited nonzero, and the operating
    system's error when git could not be started.
    """
    resolved = directory.resolve()
    if not any((d / ".git").exists() for d in (resolved, *resolved.parents)):
        return None
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=str(resolved),
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError as exc:
        raise CommitReadError(
            f"cannot read the commit {resolved} is at: {exc}"
        ) from exc
    if proc.returncode != 0:
        raise CommitReadError(
            f"cannot read the commit {resolved} is at: {proc.stderr.strip()}"
        )
    return proc.stdout.strip()


def describe_fault(meta: dict) -> str:
    """Return why this run does not count as an answer, or an empty string when it does.

    A nonzero exit code, a captured response that is empty once stripped of whitespace
    (``response_chars`` of zero), or a model mismatch each make a run no answer, whatever code
    path emptied the response out; the first that applies is named. A checkout whose commit
    differs between ``commit_at_start`` and ``commit_at_end``, and a nonempty
    ``commit_read_error``, are each added to it, so a run with several faults names all of them,
    joined by "; ".
    """
    faults = []
    if meta["exit_code"] != 0:
        faults.append(f"the harness exited {meta['exit_code']}")
    elif meta["response_chars"] == 0:
        faults.append(
            "it produced no answer text, so there is nothing to review"
        )
    elif meta["model_mismatch"]:
        faults.append(
            f"it ran on {meta['model_used']} after {meta['model_resolved']} was asked for, "
            "so the answer is not the one that was requested"
        )
    start, end = meta["commit_at_start"], meta["commit_at_end"]
    if meta["commit_read_error"]:
        faults.append(meta["commit_read_error"])
    elif start != end:
        faults.append(
            f"the checkout moved from {start} to {end} while the harness ran, so the commit the "
            "harness was started at is not the one it ended at"
        )
    return "; ".join(faults)


def denied_write_text(payload: dict) -> str:
    """Return the longest document a harness tried to write and was refused, or an empty string.

    The documents are the string ``content`` of each ``tool_input`` under the payload's
    ``permission_denials``; the longest is returned stripped.
    """
    best = ""
    for denial in payload.get("permission_denials") or ():
        if not isinstance(denial, dict):
            continue
        tool_input = denial.get("tool_input")
        if not isinstance(tool_input, dict):
            continue
        content = tool_input.get("content")
        if isinstance(content, str) and len(content) > len(best):
            best = content
    return best.strip()


def extract_response(stdout: str) -> tuple[str, str]:
    """Pull the final assistant text out of whatever shape the harness emitted.

    Returns the text and the route it came from. The answer is the ``result`` of the JSON object
    stdout holds, or of the last line that is one when other output surrounds it.
    """
    try:
        payload = json.loads(stdout)
    except json.JSONDecodeError:
        pass
    else:
        if isinstance(payload, dict):
            drafted = denied_write_text(payload)
            result = payload.get("result")
            reply = result.strip() if isinstance(result, str) else ""
            if len(drafted) > len(reply):
                return drafted, "denied_write_draft"
            if reply:
                return reply, "result_field"
            if isinstance(result, str):
                return "", "empty_response"
        return json.dumps(payload, indent=2)[:20000], "whole_payload"
    for line in reversed(stdout.splitlines()):
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(event, dict) and isinstance(event.get("result"), str):
            return event["result"], "result_line"
    stripped = stdout.strip()
    if len(stripped) > MAX_RAW_STREAM_CHARS:
        return "", "extraction_failed"
    return stripped, "raw_stdout"


def launch_harness(
    argv: list[str],
    stdin: str,
    timeout: int,
    cwd: pathlib.Path,
    env: dict[str, str],
) -> subprocess.CompletedProcess[str]:
    """Run one harness to its end and return what it printed.

    ``stdin`` is its input, ``env`` its environment, and every stream is UTF-8. Raises what
    ``subprocess.run`` raises, ``TimeoutExpired`` past ``timeout`` seconds among them.
    """
    return subprocess.run(
        argv,
        input=stdin,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        cwd=str(cwd),
        env=env,
        check=False,
    )


def run_one(
    question_id: str,
    condition_name: str,
    prompt: str,
    cwd: pathlib.Path,
    out_root: pathlib.Path,
    timeout: int,
    launch: Launch,
    prompt_source: str | None = None,
) -> dict:
    """Run one reader on one prompt under one condition and return its metadata row.

    The family, its model and its effort are ``launch``'s (:func:`resolve_launch`). The run's
    directory, ``<out_root>/<question_id>/<condition_name>/<family>``, receives the prompt, the
    argv, stdout, stderr, the extracted response and ``meta.json``. The harness runs through
    :func:`launch_harness` in ``traitform_web.terminal.inherited_env``'s environment. A ``cwd``
    that is not an empty directory is refused (``SystemExit``) before anything is written or
    launched. Inside a checkout the commit is read next, and a failed read raises
    :class:`CommitReadError` with nothing written and no harness started; the record's
    ``commit_at_start`` and ``commit_at_end`` are None for a directory in no checkout, and a
    failed read after the launch is kept in ``commit_read_error``. A run folder that already
    exists, whatever it holds, is refused (``SystemExit``) at the making of it, with nothing
    written or launched.
    """
    description = CONDITIONS[condition_name]
    if not cwd.is_dir() or any(cwd.iterdir()):
        raise SystemExit(
            f"{condition_name} runs from an empty directory, and {cwd} is not an empty "
            "directory"
        )
    commit_at_start = checkout_commit(cwd)
    run_dir = out_root / question_id / condition_name / launch.family
    run_dir.parent.mkdir(parents=True, exist_ok=True)
    try:
        run_dir.mkdir()
    except FileExistsError as exc:
        raise SystemExit(
            f"{run_dir} exists; a run is never written over, so name a new question id"
        ) from exc

    (run_dir / "prompt.txt").write_text(prompt, encoding="utf-8")
    argv = build_claude(run_dir, launch)
    (run_dir / "argv.txt").write_text("\n".join(argv), encoding="utf-8")

    clock = datetime.datetime.now()
    stdout: str | bytes
    stderr: str | bytes
    try:
        completed = launch_harness(argv, prompt, timeout, cwd, inherited_env())
        stdout, stderr, code = (
            completed.stdout,
            completed.stderr,
            completed.returncode,
        )
        timed_out = False
    except subprocess.TimeoutExpired as exc:
        stdout = exc.stdout or ""
        # A timeout's captured output can be bytes whatever the encoding says.
        stderr = as_text(exc.stderr) + f"\nTIMEOUT after {timeout}s"
        code = -1
        timed_out = True
    except OSError as exc:
        stdout, stderr, code, timed_out = (
            "",
            f"launch failed: {exc}",
            -2,
            False,
        )

    duration = (datetime.datetime.now() - clock).total_seconds()
    commit_at_end: str | None = None
    commit_read_error = ""
    try:
        commit_at_end = checkout_commit(cwd)
    except CommitReadError as exc:
        commit_read_error = str(exc)
    stdout, stderr = as_text(stdout), as_text(stderr)
    (run_dir / "stdout.txt").write_text(stdout, encoding="utf-8")
    (run_dir / "stderr.txt").write_text(stderr, encoding="utf-8")
    response, response_source = extract_response(stdout)
    (run_dir / "response.md").write_text(response, encoding="utf-8")

    model_used = claude_model_used(stdout)
    model_mismatch = bool(
        model_used and not model_matches(launch.model, model_used)
    )
    if model_mismatch:
        print(
            f"model mismatch: {launch.family} ran {model_used} for a request of "
            f"{launch.model}; pass the model's full id",
            file=sys.stderr,
        )

    meta = {
        "question_id": question_id,
        "condition": condition_name,
        "condition_description": description,
        "family": launch.family,
        "executable": CLAUDE,
        "harness_version": harness_version(CLAUDE),
        "model_requested": launch.requested_model,
        "model_resolved": launch.model,
        "model_source": launch.model_source,
        "model_used": model_used,
        "model_mismatch": model_mismatch,
        "effort_requested": launch.effort,
        "cwd": str(cwd),
        "prompt_sha256": hashlib.sha256(prompt.encode("utf-8")).hexdigest(),
        "prompt_chars": len(prompt),
        "prompt_source": prompt_source,
        "started": clock.astimezone().isoformat(timespec="seconds"),
        "commit_at_start": commit_at_start,
        "commit_at_end": commit_at_end,
        "commit_read_error": commit_read_error,
        "duration_s": round(duration, 1),
        "exit_code": code,
        "timed_out": timed_out,
        # A whitespace-only capture counts as no characters, though response.md keeps it raw.
        "response_chars": len(response.strip()),
        "response_source": response_source,
    }
    meta["fault"] = describe_fault(meta)
    (run_dir / "meta.json").write_text(
        json.dumps(meta, indent=2), encoding="utf-8"
    )
    return meta
