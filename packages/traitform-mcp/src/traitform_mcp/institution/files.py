"""The files of the institution's folder a person may see, listed a folder at a time, and read.

What is left out is told by the file itself and not by its name: the store's own files, a folder
that holds ``.traitform`` with all in it, any name that begins with a dot, and every link, followed
by none of the three.
"""

from __future__ import annotations

import codecs
import io
import os
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict

import traitform_store as ts

OLD_STORE_FOLDER = ".traitform"
"""The folder the store of a project or a dataset keeps its database in."""

PICTURES = {
    "PNG": "image/png",
    "JPEG": "image/jpeg",
    "WEBP": "image/webp",
    "GIF": "image/gif",
}
"""The formats a picture is shown in, by the name Pillow gives each, with its media type."""

TEXT_MEDIA_TYPE = "text/plain; charset=utf-8"
"""The media type every file shown as text is sent with."""

_TEXT_SAMPLE = io.DEFAULT_BUFFER_SIZE
"""How many bytes from a file's start decide whether it is text: one read of Python's buffer."""


class FileEntry(BaseModel):
    """One row of a listed folder: a file, a folder, or the store, which does not open."""

    model_config = ConfigDict(frozen=True)

    name: str
    is_folder: bool
    is_store: bool
    size: int | None
    changed: str


class ShownFile(BaseModel):
    """A file to read: where it lies, and whether it is shown as a picture, as text or not at all.

    ``media_type`` is what it is sent as, or nothing for a file that is sent as an attachment of no
    stated type.
    """

    model_config = ConfigDict(frozen=True)

    path: Path
    shown_as: Literal["picture", "text"] | None
    media_type: str | None


def _is_link(path: Path) -> bool:
    return path.is_symlink() or path.is_junction()


def _is_store_file(folder: Path, path: Path) -> bool:
    """Return whether ``path`` is one of the store's own files of ``folder``, by the file itself."""
    return any(
        own.exists() and os.path.samefile(own, path)
        for own in ts.store_files(folder)
    )


def shown(folder: Path, path: str) -> bool:
    """Return whether Files shows what lies at ``path``, a ``PlacePath``, in the folder ``folder``.

    ``folder`` is the institution's, which is shown; below it each name is asked in turn, and what
    is not there yet is asked by its name alone.
    """
    if path == ".":
        return True
    current = folder
    for name in path.split("/"):
        if name.startswith("."):
            return False
        current = current / name
        if _is_link(current):
            return False
        if current.is_dir() and os.path.lexists(current / OLD_STORE_FOLDER):
            return False
    return not (current.is_file() and _is_store_file(folder, current))


def _changed(stat: os.stat_result) -> str:
    return ts.time_text(datetime.fromtimestamp(stat.st_mtime, UTC))


def store_size(folder: Path) -> int:
    """Return how many bytes the store of the institution whose folder is ``folder`` holds."""
    return sum(
        own.stat().st_size for own in ts.store_files(folder) if own.exists()
    )


def _shown_path(folders: ts.ComputerFolders, path: str) -> Path:
    """Return the path of ``path`` in the institution's folder, refusing what Files leaves out."""
    found = ts.located(folders, ts.Place(root=ts.INSTITUTION_ROOT, path=path))
    if not shown(folders.institution.resolve(), path):
        raise ts.PlaceRefusedError(
            f"{path} is not one of the files that can be shown"
        )
    return found


def list_folder(folders: ts.ComputerFolders, path: str) -> list[FileEntry]:
    """Return what Files shows in the folder ``path`` of the institution's folder, by name.

    The institution's folder itself, ``.``, also lists the store as a row of its own, with its
    size. Refuses (``PlaceRefusedError``) a folder Files leaves out, and (``NotADirectoryError``)
    what is not a folder.
    """
    folder = _shown_path(folders, path)
    root = folders.institution.resolve()
    entries = []
    with os.scandir(folder) as listed:
        for entry in listed:
            inner = entry.name if path == "." else f"{path}/{entry.name}"
            if not shown(root, inner):
                continue
            stat = entry.stat()
            is_folder = entry.is_dir()
            entries.append(
                FileEntry(
                    name=entry.name,
                    is_folder=is_folder,
                    is_store=False,
                    size=None if is_folder else stat.st_size,
                    changed=_changed(stat),
                )
            )
    if path == ".":
        database = ts.institution_database(root)
        entries.append(
            FileEntry(
                name=database.name,
                is_folder=False,
                is_store=True,
                size=store_size(root),
                changed=_changed(database.stat()),
            )
        )
    return sorted(entries, key=lambda entry: entry.name.casefold())


def _is_text(path: Path) -> bool:
    """Return whether the start of the file at ``path`` reads as UTF-8 and holds no NUL."""
    with path.open("rb") as handle:
        start = handle.read(_TEXT_SAMPLE)
    if b"\0" in start:
        return False
    try:
        codecs.getincrementaldecoder("utf-8")().decode(start, final=False)
    except UnicodeDecodeError:
        return False
    return True


def file_to_read(folders: ts.ComputerFolders, path: str) -> ShownFile:
    """Return the file ``path`` of the institution's folder and how it is shown.

    A picture is a PNG, JPEG, WebP or GIF by its bytes, and text is a file whose start reads as
    UTF-8 with no NUL. Refuses (``PlaceRefusedError``) a file Files leaves out, and
    (``FileNotFoundError``) what is no file.
    """
    found = _shown_path(folders, path)
    if not found.is_file():
        raise FileNotFoundError(
            f"there is no file {path} in the institution's folder"
        )
    try:
        with Image.open(found) as picture:
            media_type = PICTURES.get(picture.format or "")
    except UnidentifiedImageError:
        media_type = None
    if media_type is not None:
        return ShownFile(path=found, shown_as="picture", media_type=media_type)
    if _is_text(found):
        return ShownFile(
            path=found, shown_as="text", media_type=TEXT_MEDIA_TYPE
        )
    return ShownFile(path=found, shown_as=None, media_type=None)


def shown_files(folder: Path) -> list[str]:
    """Return the path of every file Files shows under the institution's folder ``folder``, sorted.

    Each is a ``FilePath`` relative to ``folder``.
    """
    root = folder.resolve()
    found = []
    for current, folder_names, file_names in os.walk(root):
        here = Path(current)
        inner = here.relative_to(root).as_posix()
        kept = []
        for name in folder_names:
            path = name if inner == "." else f"{inner}/{name}"
            if shown(root, path):
                kept.append(name)
        folder_names[:] = kept
        for name in file_names:
            path = name if inner == "." else f"{inner}/{name}"
            if shown(root, path):
                found.append(path)
    return sorted(found)
