"""The suite's lister of tracked files lists a whole checkout and refuses a sparse one."""

from __future__ import annotations

from typing import TYPE_CHECKING

import pytest

from tests import tracked
from tests._scratch_repo_fixtures import commit_all, git, scratch_repo, write

if TYPE_CHECKING:
    from pathlib import Path


def _two_folders(tmp_path: Path) -> Path:
    """Return a scratch repository committing ``kept/a.txt``, ``left/b.txt`` and ``notes.txt``."""
    repo = scratch_repo(tmp_path)
    for name in ("kept/a.txt", "left/b.txt"):
        (repo / name).parent.mkdir()
        write(repo / name, "text\n")
    commit_all(repo, "two folders")
    return repo


def test_a_whole_checkout_lists_every_tracked_file(tmp_path: Path) -> None:
    repo = _two_folders(tmp_path)

    assert tracked(repo, []) == ["kept/a.txt", "left/b.txt", "notes.txt"]


def test_a_sparse_checkout_is_refused_naming_a_file_it_leaves_out(
    tmp_path: Path,
) -> None:
    repo = _two_folders(tmp_path)
    git(repo, "sparse-checkout", "set", "--no-cone", "/*", "!/left/")

    with pytest.raises(RuntimeError, match="left/b.txt"):
        tracked(repo, [])
