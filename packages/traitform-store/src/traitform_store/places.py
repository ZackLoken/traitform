"""Where a file lies, as a record states it, and the one way between that and a path on a computer.

A record names a folder it may lie under by a name, and the rest by a path relative to it, so a
record says the same on every computer. :class:`ComputerFolders` says what the names stand for on
this one, :func:`located` answers the path of a place and :func:`address_of` the place of a path.
"""

from __future__ import annotations

import ntpath
import os
import re
from collections.abc import Mapping
from itertools import combinations
from pathlib import Path
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    StringConstraints,
    TypeAdapter,
    model_validator,
)

from traitform_store.errors import (
    PlaceRefusedError,
    RootNotConnectedError,
    RootNotSetUpError,
)
from traitform_store.refusal import validated

INSTITUTION_ROOT = "institution"
"""The root that is the institution's own folder; no outside folder takes its name."""

OUTSIDE_FOLDERS_VARIABLE = "TRAITFORM_OUTSIDE_FOLDERS"
"""The environment variable naming the outside folders: a JSON object, name to absolute path."""

OUTPUTS_VARIABLE = "TRAITFORM_OUTPUTS"
"""The environment variable naming the folder backups and exports are written to."""

_DRIVE = re.compile(r"[A-Za-z]:")


def _refuse_unheld(path: str) -> str:
    """Return ``path``, names joined by ``/``, or refuse it saying which part no record holds."""
    if not path:
        raise ValueError("the path is empty")
    if "\0" in path:
        raise ValueError(f"the path {path!r} holds the character NUL")
    if "\\" in path:
        raise ValueError(
            f"the path {path!r} holds a backslash; its folders are separated by /"
        )
    if path.startswith("/"):
        raise ValueError(
            f"the path {path!r} begins with /; it is relative to its folder"
        )
    for segment in path.split("/"):
        if not segment:
            raise ValueError(
                f"the path {path!r} holds an empty name, after a / with nothing between it and "
                "the next or the end"
            )
        if segment in {".", ".."}:
            raise ValueError(
                f"the path {path!r} holds the step {segment!r}; each folder stands there by name"
            )
        if _DRIVE.match(segment):
            raise ValueError(
                f"the path {path!r} holds {segment!r}, which opens with a Windows drive letter"
            )
    return path


def _refuse_unheld_place(path: str) -> str:
    return path if path == "." else _refuse_unheld(path)


RootName = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]*$")]
"""The name of a folder a place lies under: lowercase letters, digits and hyphens, no hyphen
first."""

PlacePath = Annotated[str, AfterValidator(_refuse_unheld_place)]
"""A folder's or a file's path under its root, names joined by ``/``, or ``.`` for the root."""

FilePath = Annotated[str, AfterValidator(_refuse_unheld)]
"""A file's path relative to its dataset's place, names joined by ``/``."""


class Place(BaseModel):
    """A folder or a file: the name of the root it lies under, and its path there."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    root: RootName
    path: PlacePath

    def __str__(self) -> str:
        """Return the path behind its root's name, a control character escaped."""
        return repr(f"{self.root}:{self.path}")[1:-1]


class ComputerFolders(BaseModel):
    """The folders this computer is set up with, each an absolute path.

    ``institution`` is the institution's own, ``outside`` the folders photographs are read from,
    by name, and ``outputs`` the one backups and exports go to, or nothing. Refuses a folder that
    is, holds or lies in another, links followed, naming both. One that is not there is not
    compared.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    institution: Path
    outside: dict[RootName, Path]
    outputs: Path | None

    @model_validator(mode="after")
    def _apart(self) -> Self:
        if INSTITUTION_ROOT in self.outside:
            raise ValueError(
                f"an outside folder is named {INSTITUTION_ROOT!r}, which names the institution's "
                "own folder; give it another name"
            )
        named = {
            "the institution's folder": self.institution,
            **{
                f"the outside folder {name!r}": folder
                for name, folder in self.outside.items()
            },
        }
        if self.outputs is not None:
            named["the outputs' folder"] = self.outputs
        for what, folder in named.items():
            if not folder.is_absolute():
                raise ValueError(f"{what}, {folder}, is not an absolute path")
        there = [
            (what, folder.resolve())
            for what, folder in named.items()
            if folder.exists()
        ]
        for (one, a), (other, b) in combinations(there, 2):
            if a.is_relative_to(b) or b.is_relative_to(a):
                raise ValueError(
                    f"{one}, {a}, and {other}, {b}, are not apart: neither may be or hold the "
                    "other"
                )
        return self

    def root(self, name: str) -> Path:
        """Return the folder the root ``name`` stands for, links followed.

        Refuses a root this computer is not set up with (``RootNotSetUpError``) and one whose
        folder is not there (``RootNotConnectedError``).
        """
        folder = (
            self.institution
            if name == INSTITUTION_ROOT
            else self.outside.get(name)
        )
        if folder is None:
            raise RootNotSetUpError(name, sorted(self.outside))
        if not folder.is_dir():
            raise RootNotConnectedError(name, folder)
        return folder.resolve()


_OUTSIDE: TypeAdapter[dict[str, Path]] = TypeAdapter(dict[str, Path])


def folders_of(
    institution: Path, environ: Mapping[str, str]
) -> ComputerFolders:
    """Return this computer's folders: ``institution``, and those ``environ`` names.

    With :data:`OUTSIDE_FOLDERS_VARIABLE` unset there is no outside folder, and with
    :data:`OUTPUTS_VARIABLE` unset no folder for outputs. Refuses (``ReadRefusedError``) a value
    that does not read, and folders :class:`ComputerFolders` refuses.
    """
    outside = environ.get(OUTSIDE_FOLDERS_VARIABLE)
    return validated(
        ComputerFolders,
        {
            "institution": institution,
            "outside": {}
            if outside is None
            else validated(
                _OUTSIDE, outside.encode(), OUTSIDE_FOLDERS_VARIABLE
            ),
            "outputs": environ.get(OUTPUTS_VARIABLE),
        },
        "the folders this computer is set up with",
    )


def _under(folder: Path, path: str, what: str) -> Path:
    """Return ``path`` under the resolved ``folder``, links followed, refusing one that leaves it.

    On Windows a name Windows reads as another is refused too.
    """
    if os.name == "nt":
        for segment in path.split("/"):
            if segment != "." and (
                ":" in segment or ntpath.isreserved(segment)
            ):
                raise PlaceRefusedError(
                    f"{what} holds {segment!r}, which Windows reads as another name"
                )
    found = (folder / path).resolve()
    if not found.is_relative_to(folder):
        raise PlaceRefusedError(
            f"{what} leads through a link to {found}, outside {folder}"
        )
    return found


def located(
    folders: ComputerFolders, place: Place, file: str | None = None
) -> Path:
    """Return the path of ``place`` on this computer, or of ``file``, a ``FilePath``, inside it.

    Links are followed, and the answer lies inside the root, and inside ``place`` for a ``file``.
    Whether something is there is not asked. Refuses as :meth:`ComputerFolders.root` does, and
    (``PlaceRefusedError``) a link that leads outside, or on Windows a name it reads as another.
    """
    folder = _under(folders.root(place.root), place.path, str(place))
    if file is None:
        return folder
    return _under(folder, file, f"{file!r} of {place}")


def address_of(folders: ComputerFolders, path: Path) -> Place:
    """Return the place of the file or folder at ``path``, links followed.

    Refuses (``PlaceRefusedError``) a path under none of the folders, naming those set up, and
    (``ReadRefusedError``) one no record can hold.
    """
    found = path.resolve()
    roots = {INSTITUTION_ROOT: folders.institution, **folders.outside}
    for name, folder in roots.items():
        resolved = folder.resolve()
        if found.is_relative_to(resolved):
            return validated(
                Place,
                {
                    "root": name,
                    "path": found.relative_to(resolved).as_posix(),
                },
                str(path),
            )
    raise PlaceRefusedError(
        f"{path} lies in none of the folders this computer is set up with: "
        + ", ".join(f"{name} ({folder})" for name, folder in roots.items())
    )
