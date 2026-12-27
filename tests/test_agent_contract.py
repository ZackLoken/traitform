"""The agent's operating contract, where every launch puts it and what binds the agent beside it.

The contract is one knowledge document; the root ``CLAUDE.md`` names it and states none of its
sentences, and Claude's and Antigravity's rows' deny rules protect what a launch writes into the
workspace and every project's store.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import TYPE_CHECKING

import pytest
from pathspec import GitIgnoreSpec
from traitform_mcp.knowledge import read_document
from traitform_mcp.knowledge.harness_files import CONTRACT
from traitform_web import terminal as pty_host

from tests import REPO_ROOT

if TYPE_CHECKING:
    from traitform_web.state import OpenProject

_PATH_TOOLS = re.compile(r"^(Edit|Read)\((.+)\)$")
"""A permission rule naming a path: Claude Code's ``Edit`` and ``Read`` rules."""


def _sentences(markdown: str) -> set[str]:
    """Return every sentence of ``markdown``, its whitespace collapsed and list markers dropped."""
    prose = re.sub(r"(?m)^\s*(?:[-*]|#+)\s+", "", markdown)
    return {
        sentence
        for sentence in re.split(r"(?<=[.?!])\s+", " ".join(prose.split()))
        if sentence
    }


def test_the_root_claude_md_states_none_of_the_operating_contracts_sentences() -> (
    None
):
    """The root ``CLAUDE.md`` names the contract and restates none of its sentences."""
    contract = _sentences(read_document(CONTRACT))
    developer = (REPO_ROOT / "CLAUDE.md").read_text(encoding="utf-8")

    assert contract, "the contract holds no sentence to compare"
    assert sorted(contract & _sentences(developer)) == []


def _claude_posix(path: Path) -> str:
    """Return ``path`` as Claude Code's permissions page normalizes it, drive ``C:`` as ``/c``."""
    if path.drive:
        return "/".join(["", path.drive[0].lower(), *path.parts[1:]])
    return path.as_posix()


def _denies(pattern: str, file: Path, settings: Path, workspace: Path) -> bool:
    """Return whether the deny rule ``pattern`` of the settings file ``settings`` matches ``file``.

    The pattern is a gitignore pattern, matched by pathspec, under its anchor as Claude Code's
    permissions page states it: ``//`` the filesystem root, ``~/`` the home directory, ``/`` the
    directory of a ``--settings`` file, and any other pattern the agent's working directory, the
    workspace, where a deny rule's pattern of a single directory segment, such as ``src/**``,
    matches that directory at any depth.
    """
    if pattern.startswith("//"):
        anchor, pattern = "", pattern[2:]
    elif pattern.startswith("~/"):
        anchor, pattern = _claude_posix(Path.home()), pattern[2:]
    elif pattern.startswith("/"):
        anchor, pattern = _claude_posix(settings.parent), pattern[1:]
    else:
        anchor, pattern = _claude_posix(workspace), pattern.removeprefix("./")
        if pattern.partition("/")[2] == "**":
            pattern = f"**/{pattern}"
    target = _claude_posix(file)
    return target.startswith(f"{anchor}/") and GitIgnoreSpec.from_lines(
        [pattern]
    ).match_file(target.removeprefix(f"{anchor}/"))


_WRITE_FILE = re.compile(r"^write_file\((.+)\)$")
"""An Antigravity deny rule of its file-writing tool, naming one path."""


def _agy_denies(rule: str, file: Path) -> bool:
    """Return whether Antigravity's ``write_file`` rule for the path ``rule`` covers ``file``.

    A rule covers its path and everything under it, as Antigravity's permissions page states for
    ``read_file`` and says holds for ``write_file`` alike; both are compared forward-slashed.
    """
    target = file.as_posix()
    return target == rule or target.startswith(f"{rule}/")


def test_each_rows_deny_rules_protect_what_a_launch_writes_and_every_projects_store(
    opened: OpenProject,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Claude's and Antigravity's rows deny edits of every file a launch writes and of the stores.

    Claude's rules are the deny list of the settings file the row hands its harness, read by
    :func:`_denies`; Antigravity's are the ``write_file`` entries of the settings file its
    preparation wrote, read by :func:`_agy_denies`. The files are every one each row's
    preparation writes into the workspace and the open project's database, which the tools alone
    write; Antigravity's rules cover the workspace's own database and a removed project too. A
    script in the project's own directory stays editable under both.
    """
    from traitform_mcp.web_client import record_backend_port
    from traitform_mcp.workspace import REMOVED_DIRNAME
    from traitform_store import database_file
    from traitform_web.state import store

    agy_settings = tmp_path.parent.parent / "agy-settings.json"
    monkeypatch.setattr(pty_host, "ANTIGRAVITY_SETTINGS", agy_settings)
    monkeypatch.setattr(pty_host, "run_to_completion", lambda _argv: "added")
    record_backend_port(store.workspace, 8765)
    before = set(store.workspace.rglob("*"))
    for row in pty_host.PROVIDERS:
        row.prepare(row.files, row.executable, opened, "term_contract")
    written = [
        p for p in set(store.workspace.rglob("*")) - before if p.is_file()
    ]
    settings = pty_host.write_claude_settings()
    deny = json.loads(settings.read_text(encoding="utf-8"))["permissions"][
        "deny"
    ]
    patterns = [m[2] for rule in deny if (m := _PATH_TOOLS.match(rule))]

    def denied(file: Path) -> bool:
        """Return whether a deny rule of Claude's handed settings covers ``file``."""
        return any(
            _denies(pattern, file, settings, store.workspace)
            for pattern in patterns
        )

    assert written
    protected = [*written, database_file(str(opened.root))]
    assert sorted(p for p in protected if not denied(p)) == []
    script = opened.root / "code" / "measure.py"
    assert not denied(script)

    agy_rules = [
        m[1]
        for rule in json.loads(agy_settings.read_text(encoding="utf-8"))[
            "permissions"
        ].get("deny", [])
        if (m := _WRITE_FILE.match(rule))
    ]

    def agy_denied(file: Path) -> bool:
        """Return whether a ``write_file`` rule of Antigravity's settings covers ``file``."""
        return any(_agy_denies(rule, file) for rule in agy_rules)

    agy_protected = [
        *protected,
        database_file(str(store.workspace)),
        store.workspace / REMOVED_DIRNAME / "project-removed" / "notes.txt",
    ]
    assert sorted(p for p in agy_protected if not agy_denied(p)) == []
    assert not agy_denied(script)


def test_the_settings_a_launch_hands_refuse_file_tool_writes_outside_the_workspace() -> (
    None
):
    """Claude's row settings refuse the file tools' writes outside its working directories.

    The key is read from the settings file a launch writes, where Claude Code honors it in every
    permission mode.
    """
    settings = pty_host.write_claude_settings()
    permissions = json.loads(settings.read_text(encoding="utf-8"))[
        "permissions"
    ]

    assert permissions["blockWritesOutsideWorkingDirectories"] is True
