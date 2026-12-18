"""The commit the loaded code is from, told from real git checkouts made in a temporary folder."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from typing import TYPE_CHECKING

import pytest

from tests import REPO_ROOT
from traitform_mcp import source

if TYPE_CHECKING:
    from pathlib import Path

_PACKAGES = {
    "traitform_store": "traitform-store",
    "traitform_annotation": "traitform-annotation",
    "traitform_mcp": "traitform-mcp",
}

_COMMIT = "0123456789abcdef0123456789abcdef01234567"


def _git(checkout: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(checkout), *args],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()


def _checkout(folder: Path, *, under: str = "packages") -> dict[str, Path]:
    """Commit a package folder for each package under ``under`` in a new checkout at ``folder``.

    Return each package's loaded file.
    """
    folder.mkdir(parents=True)
    _git(folder, "init", "-q", "-b", "main")
    _git(folder, "config", "user.email", "maker@example.invalid")
    _git(folder, "config", "user.name", "Maker")
    _git(folder, "config", "core.autocrlf", "false")
    loaded = {}
    for package, distribution in _PACKAGES.items():
        file = folder / under / distribution / "src" / package / "__init__.py"
        file.parent.mkdir(parents=True)
        file.write_text(f'"""{package}."""\n', encoding="utf-8")
        loaded[package] = file
    (folder / under / ".gitignore").write_text("build/\n", encoding="utf-8")
    _git(folder, "add", "-A")
    _git(folder, "commit", "-q", "-m", "packages")
    return loaded


def _installed(site: Path, **values: str) -> dict[str, Path]:
    """Lay each package in ``site`` with a source file of ``values``; return the loaded files."""
    loaded = {}
    for package in _PACKAGES:
        folder = site / package
        folder.mkdir(parents=True)
        (folder / "__init__.py").write_text("", encoding="utf-8")
        source.write_source_file(
            folder, values["repository"], values["commit"]
        )
        loaded[package] = folder / "__init__.py"
    return loaded


def test_a_clean_checkout_answers_its_commit_and_no_changes(
    tmp_path: Path,
) -> None:
    loaded = _checkout(tmp_path / "repo")
    _git(
        tmp_path / "repo",
        "remote",
        "add",
        "origin",
        "https://example.org/program/code.git",
    )

    found = source.source_of(loaded)

    assert found == source.Source(
        repository="https://example.org/program/code.git",
        commit=_git(tmp_path / "repo", "rev-parse", "HEAD"),
        changes=None,
    )


def test_a_changed_a_deleted_and_an_untracked_file_each_answer_their_own_changes(
    tmp_path: Path,
) -> None:
    repo = tmp_path / "repo"
    loaded = _checkout(repo)
    mcp = loaded["traitform_mcp"]
    store = loaded["traitform_store"]

    mcp.write_text("one\n", encoding="utf-8")
    changed_once = source.source_of(loaded).changes
    mcp.write_text("two\n", encoding="utf-8")
    changed_twice = source.source_of(loaded).changes
    _git(repo, "checkout", "--", ".")
    store.unlink()
    deleted = source.source_of(loaded)
    _git(repo, "checkout", "--", ".")
    untracked = mcp.parent / "new.py"
    untracked.write_text("x = 1\n", encoding="utf-8")
    added = source.source_of(loaded).changes
    untracked.write_text("x = 2\n", encoding="utf-8")
    added_again = source.source_of(loaded).changes

    answers = [
        changed_once,
        changed_twice,
        deleted.changes,
        added,
        added_again,
    ]
    assert None not in answers
    assert len(set(answers)) == len(answers)


def test_a_file_the_repositorys_own_gitignore_names_is_no_change_and_one_another_list_names_is(
    tmp_path: Path,
) -> None:
    repo = tmp_path / "repo"
    loaded = _checkout(repo)
    built = repo / "packages" / "build" / "out.txt"
    built.parent.mkdir()
    built.write_text("built\n", encoding="utf-8")
    assert source.source_of(loaded).changes is None

    excluded = loaded["traitform_mcp"].parent / "local.py"
    excluded.write_text("y = 1\n", encoding="utf-8")
    (repo / ".git" / "info" / "exclude").write_text(
        "local.py\n", encoding="utf-8"
    )

    assert source.source_of(loaded).changes is not None


def test_a_persons_git_settings_do_not_move_the_changes(
    tmp_path: Path,
) -> None:
    repo = tmp_path / "repo"
    loaded = _checkout(repo)
    loaded["traitform_mcp"].write_text("changed\n", encoding="utf-8")
    before = source.source_of(loaded).changes

    for name, value in (
        ("diff.noprefix", "true"),
        ("diff.renames", "copies"),
        ("core.quotePath", "true"),
        ("status.showUntrackedFiles", "no"),
        ("diff.external", "false"),
    ):
        _git(repo, "config", name, value)

    assert source.source_of(loaded).changes == before


@pytest.mark.parametrize(
    ("remotes", "answer"),
    [
        ({}, None),
        (
            {"upstream": "https://example.org/a.git"},
            "https://example.org/a.git",
        ),
        (
            {
                "origin": "https://example.org/a.git",
                "fork": "https://example.org/b.git",
            },
            "https://example.org/a.git",
        ),
        (
            {
                "origin": "https://name:secret@example.org:8443/a.git?token=1#part"
            },
            "https://example.org:8443/a.git",
        ),
        (
            {"origin": "git@example.org:program/a.git"},
            "example.org:program/a.git",
        ),
    ],
)
def test_the_repository_is_origin_or_the_only_remote_without_its_sign_in(
    tmp_path: Path, remotes: dict[str, str], answer: str | None
) -> None:
    repo = tmp_path / "repo"
    loaded = _checkout(repo)
    for name, address in remotes.items():
        _git(repo, "remote", "add", name, address)

    assert source.source_of(loaded).repository == answer


def test_two_remotes_and_no_origin_are_refused(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    loaded = _checkout(repo)
    _git(repo, "remote", "add", "one", "https://example.org/a.git")
    _git(repo, "remote", "add", "two", "https://example.org/b.git")

    with pytest.raises(source.SourceUnknownError, match="origin"):
        source.source_of(loaded)


def test_a_checkout_that_merely_surrounds_the_code_is_refused(
    tmp_path: Path,
) -> None:
    loaded = _checkout(tmp_path / "repo", under="site-packages")

    with pytest.raises(source.SourceUnknownError, match="packages/"):
        source.source_of(loaded)


def test_git_dir_naming_another_repository_is_not_followed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    loaded = _checkout(tmp_path / "repo")
    other = tmp_path / "other"
    _checkout(other)
    (other / "more.txt").write_text("more\n", encoding="utf-8")
    _git(other, "add", "-A")
    _git(other, "commit", "-q", "-m", "more")
    own = _git(tmp_path / "repo", "rev-parse", "HEAD")
    monkeypatch.setenv("GIT_DIR", str(other / ".git"))
    monkeypatch.setenv("GIT_WORK_TREE", str(other))

    assert source.source_of(loaded).commit == own


def test_packages_from_two_checkouts_are_refused(tmp_path: Path) -> None:
    one = _checkout(tmp_path / "one")
    other = _checkout(tmp_path / "other")

    with pytest.raises(source.SourceUnknownError, match="checkout"):
        source.source_of(one | {"traitform_mcp": other["traitform_mcp"]})


def test_installed_packages_answer_the_commit_their_files_hold(
    tmp_path: Path,
) -> None:
    loaded = _installed(
        tmp_path / "site",
        repository="https://example.org/a.git",
        commit=_COMMIT,
    )

    assert source.source_of(loaded) == source.Source(
        repository="https://example.org/a.git", commit=_COMMIT, changes=None
    )


def test_installed_packages_in_two_folders_are_refused(tmp_path: Path) -> None:
    one = _installed(
        tmp_path / "one",
        repository="https://example.org/a.git",
        commit=_COMMIT,
    )
    two = _installed(
        tmp_path / "two",
        repository="https://example.org/a.git",
        commit=_COMMIT,
    )

    with pytest.raises(source.SourceUnknownError, match="folder"):
        source.source_of(one | {"traitform_mcp": two["traitform_mcp"]})


def test_installed_packages_that_disagree_are_refused(tmp_path: Path) -> None:
    loaded = _installed(
        tmp_path / "site",
        repository="https://example.org/a.git",
        commit=_COMMIT,
    )
    source.write_source_file(
        loaded["traitform_mcp"].parent, "https://example.org/a.git", "f" * 40
    )

    with pytest.raises(source.SourceUnknownError, match="agree"):
        source.source_of(loaded)


def test_a_package_without_its_file_beside_ones_with_it_is_refused(
    tmp_path: Path,
) -> None:
    loaded = _installed(
        tmp_path / "site",
        repository="https://example.org/a.git",
        commit=_COMMIT,
    )
    (loaded["traitform_mcp"].parent / source.SOURCE_FILE).unlink()

    with pytest.raises(source.SourceUnknownError, match="traitform_mcp"):
        source.source_of(loaded)


def test_a_package_with_its_file_and_tracked_by_git_is_refused_saying_to_delete_the_file(
    tmp_path: Path,
) -> None:
    loaded = _checkout(tmp_path / "repo")
    for file in loaded.values():
        source.write_source_file(
            file.parent, "https://example.org/a.git", _COMMIT
        )

    with pytest.raises(source.SourceUnknownError, match="[Dd]elete"):
        source.source_of(loaded)


@pytest.mark.parametrize(
    ("repository", "commit"),
    [
        ("", _COMMIT),
        ("https://example.org/a.git", ""),
        ("https://example.org/a.git", "0123abc"),
        ("https://example.org/a.git", _COMMIT.upper()),
        ("https://example.org/a.git", _COMMIT + "0"),
    ],
)
def test_a_missing_or_malformed_value_is_refused_where_the_file_is_written(
    tmp_path: Path, repository: str, commit: str
) -> None:
    with pytest.raises(source.SourceUnknownError):
        source.write_source_file(tmp_path, repository, commit)
    assert not (tmp_path / source.SOURCE_FILE).exists()


def test_a_written_file_is_read_back_and_one_of_64_digits_is_taken(
    tmp_path: Path,
) -> None:
    longer = "a" * 64
    source.write_source_file(tmp_path, "https://u:p@example.org/a.git", longer)

    assert json.loads(
        (tmp_path / source.SOURCE_FILE).read_text(encoding="utf-8")
    ) == {
        "repository": "https://example.org/a.git",
        "commit": longer,
    }
    assert source.read_source_file(tmp_path / source.SOURCE_FILE) == (
        "https://example.org/a.git",
        longer,
    )


def test_a_source_file_with_a_malformed_value_is_refused_where_it_is_read(
    tmp_path: Path,
) -> None:
    (tmp_path / source.SOURCE_FILE).write_text(
        json.dumps(
            {"repository": "https://example.org/a.git", "commit": "short"}
        ),
        encoding="utf-8",
    )

    with pytest.raises(source.SourceUnknownError, match="commit"):
        source.read_source_file(tmp_path / source.SOURCE_FILE)


def test_the_loaded_code_answers_the_commit_of_this_checkout_once_for_the_process() -> (
    None
):
    found = source.loaded_source()

    assert found.commit == _git(REPO_ROOT, "rev-parse", "HEAD")
    assert source.loaded_source() is found


def test_a_run_records_the_whole_commit_of_clean_code_and_nothing_for_changed_code() -> (
    None
):
    from traitform_mcp.pipelines.model_build import capture_env

    found = source.loaded_source()

    assert capture_env()["traitform_git_commit"] == (
        found.commit if found.changes is None else None
    )


_ASKED = """
import json
import subprocess
import sys
from pathlib import Path

from traitform_mcp import server, source

checkout = Path(sys.argv[1])
if sys.argv[2] == "start":
    server.server_for(server.Session())
    (checkout / "packages" / "traitform-mcp" / "src" / "traitform_mcp" / "later.py").write_text(
        "", encoding="utf-8"
    )
    subprocess.run(["git", "init", "-q", str(checkout)], check=True)
try:
    found = source.loaded_source()
except source.SourceUnknownError as exc:
    print(json.dumps({"refused": str(exc)}))
else:
    print(json.dumps({"commit": found.commit, "changes": found.changes}))
"""


def _copied(tmp_path: Path, *, committed: bool) -> Path:
    """Copy this checkout's packages into a new folder, a checkout of its own if ``committed``."""
    checkout = tmp_path / "copy"
    for package in (*_PACKAGES.values(), "traitform-web"):
        shutil.copytree(
            REPO_ROOT / "packages" / package / "src",
            checkout / "packages" / package / "src",
            ignore=shutil.ignore_patterns("__pycache__", source.SOURCE_FILE),
        )
    shutil.copy(REPO_ROOT / ".gitignore", checkout / ".gitignore")
    if committed:
        _git(checkout, "init", "-q", "-b", "main")
        _git(checkout, "config", "user.email", "maker@example.invalid")
        _git(checkout, "config", "user.name", "Maker")
        _git(checkout, "add", "-A")
        _git(checkout, "commit", "-q", "-m", "packages")
    return checkout


def _asked(checkout: Path, how: str) -> tuple[dict[str, str | None], str]:
    """Ask a new process that loads the packages of ``checkout`` for their source.

    Where ``how`` is ``start`` it starts the server and changes the checkout before it asks.
    Return its answer and what it logged.
    """
    script = checkout.parent / "ask.py"
    script.write_text(_ASKED, encoding="utf-8")
    environ = {
        **os.environ,
        "PYTHONPATH": os.pathsep.join(
            str(checkout / "packages" / package / "src")
            for package in (*_PACKAGES.values(), "traitform-web")
        ),
    }
    done = subprocess.run(
        [sys.executable, str(script), str(checkout), how],
        capture_output=True,
        text=True,
        env=environ,
        cwd=checkout.parent,
        check=True,
    )
    return json.loads(done.stdout.strip().splitlines()[-1]), done.stderr


def test_the_server_keeps_the_source_it_started_from_when_its_checkout_changes_after(
    tmp_path: Path,
) -> None:
    checkout = _copied(tmp_path, committed=True)

    before, _ = _asked(checkout, "ask")
    started, _ = _asked(checkout, "start")
    after, _ = _asked(checkout, "ask")

    assert started == before
    assert after["commit"] == before["commit"]
    assert after["changes"] != before["changes"]


def test_the_server_starts_with_its_source_refused_and_keeps_and_logs_the_refusal(
    tmp_path: Path,
) -> None:
    answered, logged = _asked(_copied(tmp_path, committed=False), "start")

    assert "refused" in answered
    assert (
        "The commit the loaded code is from is unknown: " + answered["refused"]
        in logged
    )


def test_the_store_the_annotation_or_the_mcp_package_not_found_is_refused_and_web_is_optional(
    tmp_path: Path,
) -> None:
    loaded = _checkout(tmp_path / "checkout")

    for missing in _PACKAGES:
        with pytest.raises(source.SourceUnknownError, match=missing):
            source.source_of({k: v for k, v in loaded.items() if k != missing})
    assert source.source_of(loaded).commit == _git(
        tmp_path / "checkout", "rev-parse", "HEAD"
    )
