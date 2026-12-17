"""A stored path's form, the folders of a computer, and the way between a place and a path."""

from __future__ import annotations

import json
import os
import subprocess
from typing import TYPE_CHECKING

import pytest
from pydantic import BaseModel, ValidationError

import traitform_store as ts

if TYPE_CHECKING:
    from pathlib import Path


class _Held(BaseModel):
    """One field of each path type."""

    place: ts.PlacePath
    file: ts.FilePath


REFUSED = {
    "empty": ("", "is empty", "a"),
    "an empty segment": ("a//b.jpg", "empty name", "a/b.jpg"),
    "a trailing slash": ("a/", "empty name", "a"),
    "a step in place": ("a/./b.jpg", "the step '.'", "a/.b.jpg"),
    "a step upward": ("a/../b.jpg", "the step '..'", "a/..b.jpg"),
    "a leading slash": ("/data/b.jpg", "begins with /", "data/b.jpg"),
    "a backslash": ("a\\b.jpg", "a backslash", "a/b.jpg"),
    "a share": ("\\\\host\\share\\b.jpg", "a backslash", "host/share/b.jpg"),
    "a drive": ("C:/photos/b.jpg", "Windows drive letter", "C/photos/b.jpg"),
    "a drive's own folder": ("c:b.jpg", "Windows drive letter", "cb.jpg"),
    "a drive further in": ("a/D:/b.jpg", "Windows drive letter", "a/D/b.jpg"),
    "a NUL": ("a\0b.jpg", "the character NUL", "a\tb.jpg"),
}
"""Each refused form, the words its refusal says, and a like path that passes."""


@pytest.mark.parametrize("form", sorted(REFUSED))
def test_a_path_no_record_holds_is_refused_by_name_and_a_like_one_is_held(
    form: str,
) -> None:
    path, words, like = REFUSED[form]

    for field in ("place", "file"):
        with pytest.raises(ValidationError) as refused:
            _Held.model_validate({"place": "a", "file": "a", field: path})
        assert words in str(refused.value)
        assert len(refused.value.errors()) == 1

    assert _Held(place=like, file=like).file == like


def test_a_place_may_be_its_root_and_a_file_may_not() -> None:
    assert ts.Place(root="institution", path=".").path == "."
    with pytest.raises(ValidationError, match="the step"):
        _Held(place="a", file=".")


@pytest.mark.parametrize("root", ["", "-a", "Drive", "a b", "a/b", "a\n"])
def test_a_root_of_another_form_is_refused(root: str) -> None:
    with pytest.raises(ValidationError):
        ts.Place(root=root, path="a")
    assert ts.Place(root="drive-2", path="a").root == "drive-2"


def test_a_place_is_shown_with_a_control_character_escaped() -> None:
    assert str(ts.Place(root="drive", path="a\nb")) == "drive:a\\nb"


def _folder(path: Path) -> Path:
    path.mkdir(parents=True)
    return path


def _link(at: Path, to: Path) -> None:
    """Make ``at`` a link to the folder ``to``, on Windows the kind any user may make."""
    if os.name == "nt":
        subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(at), str(to)],
            check=True,
            capture_output=True,
        )
    else:
        at.symlink_to(to, target_is_directory=True)


@pytest.fixture
def folders(tmp_path: Path) -> ts.ComputerFolders:
    """Return the institution's folder, an outside one and the outputs', each there."""
    outside = {"drive": str(_folder(tmp_path / "drive"))}
    return ts.folders_of(
        _folder(tmp_path / "institution"),
        {
            ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps(outside),
            ts.OUTPUTS_VARIABLE: str(_folder(tmp_path / "outputs")),
        },
    )


def test_with_neither_variable_set_there_is_the_institution_s_folder_alone(
    tmp_path: Path,
) -> None:
    folders = ts.folders_of(tmp_path, {})

    assert folders.outside == {}
    assert folders.outputs is None


@pytest.mark.parametrize(
    ("value", "words"),
    [
        ("not json", "TRAITFORM_OUTSIDE_FOLDERS"),
        ('{"Drive": "/a"}', "should match pattern"),
        ('{"drive": "photos"}', "'drive', photos, is not an absolute path"),
        ('{"institution": "/a"}', "named 'institution'"),
    ],
)
def test_outside_folders_that_do_not_read_are_refused(
    tmp_path: Path, value: str, words: str
) -> None:
    with pytest.raises(ts.ReadRefusedError, match=words):
        ts.folders_of(tmp_path, {ts.OUTSIDE_FOLDERS_VARIABLE: value})


@pytest.mark.parametrize(
    ("outside", "outputs", "names"),
    [
        (
            {"one": "photos", "two": "photos/2026"},
            "out",
            ("'one'", "'two'"),
        ),
        ({"one": "photos"}, "photos/out", ("'one'", "the outputs' folder")),
        (
            {"one": "home/photos"},
            "out",
            ("the institution's folder", "'one'"),
        ),
        ({"one": "link"}, "out", ("the institution's folder", "'one'")),
    ],
)
def test_folders_that_are_not_apart_are_refused_by_both_names(
    tmp_path: Path, outside: dict[str, str], outputs: str, names: tuple[str]
) -> None:
    for name in ("home", "home/photos", "photos/2026", "photos/out", "out"):
        (tmp_path / name).mkdir(parents=True, exist_ok=True)
    _link(tmp_path / "link", tmp_path / "home")

    with pytest.raises(ts.ReadRefusedError) as refused:
        ts.folders_of(
            tmp_path / "home",
            {
                ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps(
                    {n: str(tmp_path / f) for n, f in outside.items()}
                ),
                ts.OUTPUTS_VARIABLE: str(tmp_path / outputs),
            },
        )

    for name in names:
        assert name in str(refused.value)


def test_a_folder_that_is_not_there_is_no_refusal_until_a_place_in_it_is_asked_for(
    tmp_path: Path,
) -> None:
    folders = ts.folders_of(
        tmp_path,
        {
            ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps(
                {"drive": str(tmp_path / "unplugged")}
            )
        },
    )

    with pytest.raises(ts.RootNotConnectedError, match="'drive' is not conn"):
        ts.located(folders, ts.Place(root="drive", path="a"))
    with pytest.raises(ts.RootNotSetUpError, match="'other'"):
        ts.located(folders, ts.Place(root="other", path="a"))


def test_a_file_that_is_not_there_is_answered_where_it_would_be(
    folders: ts.ComputerFolders,
) -> None:
    """An empty folder, as an unplugged drive's is, and a file about to be written."""
    empty = ts.located(folders, ts.Place(root="drive", path="."))
    written = ts.located(
        folders, ts.Place(root="institution", path="runs/7"), "new/a.txt"
    )

    assert empty == folders.outside["drive"].resolve()
    assert not list(empty.iterdir())
    assert written == folders.institution.resolve() / "runs/7/new/a.txt"


def test_a_link_out_of_a_root_or_out_of_a_dataset_is_refused(
    folders: ts.ComputerFolders, tmp_path: Path
) -> None:
    drive = folders.outside["drive"]
    _folder(drive / "one")
    _folder(drive / "two")
    _link(drive / "away", _folder(tmp_path / "elsewhere"))
    _link(drive / "one" / "next", drive / "two")
    _link(drive / "one" / "own", _folder(drive / "one" / "kept"))
    one = ts.Place(root="drive", path="one")

    with pytest.raises(ts.PlaceRefusedError, match="outside"):
        ts.located(folders, ts.Place(root="drive", path="away"))
    with pytest.raises(ts.PlaceRefusedError, match="outside"):
        ts.located(folders, one, "next/a.jpg")

    assert (
        ts.located(folders, ts.Place(root="drive", path="one/next"))
        == (drive / "two").resolve()
    )
    assert (
        ts.located(folders, one, "own/a.jpg")
        == (drive / "one" / "kept" / "a.jpg").resolve()
    )


def test_a_root_that_is_a_link_is_followed(tmp_path: Path) -> None:
    real = _folder(tmp_path / "real")
    (real / "a.jpg").write_bytes(b"a")
    _link(tmp_path / "linked", real)
    folders = ts.folders_of(
        _folder(tmp_path / "institution"),
        {
            ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps(
                {"drive": str(tmp_path / "linked")}
            )
        },
    )

    place = ts.address_of(folders, tmp_path / "linked" / "a.jpg")

    assert place == ts.Place(root="drive", path="a.jpg")
    assert ts.located(folders, place).read_bytes() == b"a"


@pytest.mark.parametrize("path", ["a.jpg", "rows 1-4/ümlaut/a b.jpg"])
@pytest.mark.parametrize("root", ["institution", "drive"])
def test_the_address_of_a_file_leads_back_to_it(
    folders: ts.ComputerFolders, root: str, path: str
) -> None:
    file = folders.root(root) / path
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_bytes(b"a")

    place = ts.address_of(folders, file)

    assert place == ts.Place(root=root, path=path)
    assert ts.located(folders, place) == file
    assert ts.address_of(folders, folders.root(root)).path == "."


def test_a_path_in_no_folder_set_up_is_refused_naming_those_that_are(
    folders: ts.ComputerFolders, tmp_path: Path
) -> None:
    with pytest.raises(ts.PlaceRefusedError) as refused:
        ts.address_of(folders, tmp_path / "outputs" / "a.jpg")

    assert "institution (" in str(refused.value)
    assert "drive (" in str(refused.value)


@pytest.mark.skipif(os.name != "nt", reason="Windows' own names")
@pytest.mark.parametrize("name", ["NUL", "nul.txt", "a.", "a.jpg:stream"])
def test_a_name_windows_reads_as_another_is_refused_there(
    folders: ts.ComputerFolders, name: str
) -> None:
    place = ts.Place(root="drive", path=f"a/{name}")

    with pytest.raises(ts.PlaceRefusedError, match="Windows reads as another"):
        ts.located(folders, place)
    ts.located(folders, ts.Place(root="drive", path="a/null.jpg"))
