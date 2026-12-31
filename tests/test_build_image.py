"""``tools/build_image.py`` exports one commit of a checkout, checked, for the image's build."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from tools import build_image


def _git(folder: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(folder), *args],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()


def _checkout(folder: Path, remote: str | None) -> Path:
    """Return a new checkout in ``folder`` with one commit of a package file, and ``remote``."""
    folder.mkdir()
    _git(folder, "init", "-q")
    _git(folder, "config", "user.email", "builder@example.org")
    _git(folder, "config", "user.name", "builder")
    package = folder / "packages" / "one"
    package.mkdir(parents=True)
    (package / "code.py").write_text("one = 1\n", encoding="utf-8")
    _git(folder, "add", ".")
    _git(folder, "commit", "-q", "-m", "first")
    if remote is not None:
        _git(folder, "remote", "add", "origin", remote)
    return folder


def test_a_named_revision_is_exported_as_its_one_commit_with_the_remote_cleaned(
    tmp_path: Path,
) -> None:
    checkout = _checkout(
        tmp_path / "checkout", "https://someone:secret@example.org/a.git"
    )
    _git(checkout, "tag", "v1")
    (checkout / "packages" / "one" / "code.py").write_text(
        "one = 2\n", encoding="utf-8"
    )
    out = tmp_path / "out"
    out.mkdir()

    repository, commit = build_image.exported(checkout, "v1", out)

    assert repository == "https://example.org/a.git"
    assert commit == _git(checkout, "rev-parse", "HEAD")
    assert (out / "context" / "packages" / "one" / "code.py").read_text(
        encoding="utf-8"
    ) == "one = 1\n"


def test_a_checkout_with_no_remote_builds_no_image(tmp_path: Path) -> None:
    checkout = _checkout(tmp_path / "checkout", None)

    with pytest.raises(build_image.BuildRefusedError, match="no remote"):
        build_image.exported(checkout, "HEAD", tmp_path)


def test_attributes_in_the_git_folder_are_refused_from_the_checkout_and_its_worktree(
    tmp_path: Path,
) -> None:
    checkout = _checkout(tmp_path / "checkout", "https://example.org/a.git")
    worktree = tmp_path / "worktree"
    _git(checkout, "worktree", "add", "-q", str(worktree))
    attributes = checkout / ".git" / "info" / "attributes"
    attributes.parent.mkdir(exist_ok=True)
    attributes.write_text("*.py export-ignore\n", encoding="utf-8")

    for each in (checkout, worktree):
        with pytest.raises(build_image.BuildRefusedError, match="attributes"):
            build_image.exported(each, "HEAD", tmp_path)


def test_an_archive_whose_header_names_another_commit_is_refused_and_writes_nothing(
    tmp_path: Path,
) -> None:
    checkout = _checkout(tmp_path / "checkout", "https://example.org/a.git")
    first = _git(checkout, "rev-parse", "HEAD")
    _git(checkout, "commit", "-q", "--allow-empty", "-m", "second")
    archive = tmp_path / "first.tar"
    _git(checkout, "archive", "--format=tar", f"--output={archive}", first)
    context = tmp_path / "context"

    with pytest.raises(build_image.BuildRefusedError, match="header"):
        build_image.unpacked(
            archive, _git(checkout, "rev-parse", "HEAD"), context
        )
    assert not context.exists()

    build_image.unpacked(archive, first, context)
    assert (context / "packages" / "one" / "code.py").is_file()
