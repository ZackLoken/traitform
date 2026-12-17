"""Files: what of the institution's folder a person sees, a folder at a time, and a file read."""

from __future__ import annotations

import os
import subprocess
from typing import TYPE_CHECKING

import pytest
from PIL import Image

import traitform_store as ts
from tests._institution_doors_fixtures import Named
from traitform_mcp.institution import files

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path


@pytest.fixture
def named(tmp_path: Path) -> Iterator[Named]:
    made = Named(tmp_path / "institution")
    yield made
    made.store.close()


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
def filled(named: Named, tmp_path: Path) -> Named:
    """Fill the institution's folder with what Files shows and what it leaves out."""
    folder = named.folders.institution
    (folder / "runs" / "one").mkdir(parents=True)
    (folder / "runs" / "one" / "notes.txt").write_text(
        "a run\n", encoding="utf-8"
    )
    (folder / "report.csv").write_text("plant,value\nP1,3\n", encoding="utf-8")
    (folder / ".hidden.txt").write_text("hidden\n", encoding="utf-8")
    (folder / "project" / ".traitform").mkdir(parents=True)
    (folder / "project" / "kept.txt").write_text("old\n", encoding="utf-8")
    os.link(ts.institution_database(folder), folder / "copy.bin")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    (elsewhere / "far.txt").write_text("far\n", encoding="utf-8")
    _link(folder / "linked", elsewhere)
    return named


def test_a_folder_lists_what_files_shows_and_the_store_as_a_row_of_its_own(
    filled: Named,
) -> None:
    folder = filled.folders.institution

    listed = files.list_folder(filled.folders, ".")

    assert [
        (entry.name, entry.is_folder, entry.is_store) for entry in listed
    ] == [
        ("institution.db", False, True),
        ("report.csv", False, False),
        ("runs", True, False),
    ]
    store_row = listed[0]
    assert store_row.size == files.store_size(folder) > 0
    assert listed[1].size == (folder / "report.csv").stat().st_size
    assert [
        entry.name for entry in files.list_folder(filled.folders, "runs/one")
    ] == ["notes.txt"]
    assert files.shown_files(folder) == ["report.csv", "runs/one/notes.txt"]


@pytest.mark.parametrize(
    "path", [".hidden.txt", "project", "project/kept.txt", "linked"]
)
def test_what_files_leaves_out_is_neither_listed_nor_read(
    filled: Named, path: str
) -> None:
    with pytest.raises(ts.PlaceRefusedError):
        if (filled.folders.institution / path).is_file():
            files.file_to_read(filled.folders, path)
        else:
            files.list_folder(filled.folders, path)


def test_the_store_is_left_out_by_the_file_itself_and_not_by_its_name(
    filled: Named,
) -> None:
    folder = filled.folders.institution

    assert not files.shown(folder, "copy.bin")
    assert not files.shown(folder, "institution.db")
    assert files.shown(folder, "report.csv")
    with pytest.raises(ts.PlaceRefusedError):
        files.file_to_read(filled.folders, "copy.bin")


def test_a_picture_is_told_by_its_bytes_and_text_by_reading_as_text(
    named: Named,
) -> None:
    folder = named.folders.institution
    for name, form in (
        ("a.txt", "PNG"),
        ("b.jpg", "JPEG"),
        ("c", "WEBP"),
        ("d.png", "GIF"),
    ):
        Image.new("RGB", (4, 4), "green").save(folder / name, format=form)
    (folder / "e.svg").write_text(
        "<svg xmlns='http://www.w3.org/2000/svg'/>", encoding="utf-8"
    )
    (folder / "f.html").write_text(
        "<script>alert(1)</script>", encoding="utf-8"
    )
    (folder / "g.png").write_text("not a picture\n", encoding="utf-8")
    (folder / "h.bin").write_bytes(bytes(range(256)))
    Image.new("RGB", (4, 4)).save(folder / "i.tif", format="TIFF")

    answers = {
        name: (shown.shown_as, shown.media_type)
        for name in (
            "a.txt",
            "b.jpg",
            "c",
            "d.png",
            "e.svg",
            "f.html",
            "g.png",
            "h.bin",
            "i.tif",
        )
        for shown in [files.file_to_read(named.folders, name)]
    }

    assert answers == {
        "a.txt": ("picture", "image/png"),
        "b.jpg": ("picture", "image/jpeg"),
        "c": ("picture", "image/webp"),
        "d.png": ("picture", "image/gif"),
        "e.svg": ("text", files.TEXT_MEDIA_TYPE),
        "f.html": ("text", files.TEXT_MEDIA_TYPE),
        "g.png": ("text", files.TEXT_MEDIA_TYPE),
        "h.bin": (None, None),
        "i.tif": (None, None),
    }


def test_a_file_that_is_not_there_is_not_found(named: Named) -> None:
    with pytest.raises(FileNotFoundError):
        files.file_to_read(named.folders, "gone.txt")
