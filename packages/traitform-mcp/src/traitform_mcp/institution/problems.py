"""What is wrong with the institution, looked for afresh each time, and what completed.

A problem is calculated, never stored: each kind is one function that answers what it finds now.
Only a problem's beginning and its end are lines of History, written by the look.
"""

from __future__ import annotations

import functools
import shutil
import threading
from typing import TYPE_CHECKING, NamedTuple, Self

import traitform_store as ts
from pydantic import BaseModel, ConfigDict, model_validator

from traitform_mcp.institution.backup import (
    BACKUP_MADE,
    every_line,
    next_backup_size,
)
from traitform_mcp.institution.doors import door

if TYPE_CHECKING:
    from collections.abc import Callable, Collection, Mapping, Sequence
    from pathlib import Path

PROBLEM_BEGUN = "problem begun"
"""The event of History that says a problem began, carrying its cause."""

PROBLEM_ENDED = "problem ended"
"""The event of History that says a problem ended, carrying its cause."""

COMPLETED = (BACKUP_MADE,)
"""The events of History that say something completed."""

WORST_FIRST = (
    "makes a delivered number wrong",
    "stops a result",
    "stops a run",
    "is missing",
    "is out of date",
)
"""What a problem does, worst first; a problem's ``order`` is its place here."""

DATASET_NOT_FOUND = "dataset not found"
DRIVE_NEARLY_FULL = "drive nearly full"

_GB = 1e9


class Cause(BaseModel):
    """What a problem is of: its kind, and a thing or the name of a folder.

    Its counts and words are no part of it, so a changed number begins no new problem.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    kind: str
    thing: ts.Thing | None
    folder: str | None

    @model_validator(mode="after")
    def _one(self) -> Self:
        if (self.thing is None) == (self.folder is None):
            raise ValueError(
                "a cause is of a thing or of a folder, and not of both"
            )
        return self


class Problem(BaseModel):
    """One cause, one line: what it holds up with counts, its words, its step, and its order."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    cause: Cause
    holds_up: dict[str, int]
    says: str
    step: str
    order: int


class Look(BaseModel):
    """What a look found, worst first, and why History could not take it, or nothing."""

    model_config = ConfigDict(frozen=True)

    problems: tuple[Problem, ...]
    not_recorded: str | None


type Kind = Callable[[ts.InstitutionStore, ts.ComputerFolders], list[Problem]]
"""A kind of problem: the function that answers each of its problems found now."""


def _many(count: int, one: str, many: str) -> str:
    return f"{count} {one if count == 1 else many}"


def _dataset_found(
    reading: ts.Reading, folders: ts.ComputerFolders, dataset: ts.Dataset
) -> bool:
    """Return whether ``dataset``'s folder is there and, where it holds items, any of their files.

    A place or a file whose link leads out of its root or its dataset is not there. Refuses as
    ``located`` does where the root is not set up (``RootNotSetUpError``) or not there
    (``RootNotConnectedError``).
    """
    try:
        if not ts.located(folders, dataset.place).is_dir():
            return False
        items = reading.find(ts.Item, dataset=dataset.id)
        return not items or any(
            ts.located(folders, dataset.place, file.path).is_file()
            for item in items
            for file in item.files
        )
    except (ts.RootNotSetUpError, ts.RootNotConnectedError):
        raise
    except ts.PlaceRefusedError:
        return False


def datasets_not_found(
    store: ts.InstitutionStore, folders: ts.ComputerFolders
) -> list[Problem]:
    """Answer each dataset that is not found, with how many images wait on it.

    An outside folder that is not connected, or none of whose datasets is found, is one problem in
    place of one for each of its datasets.
    """
    problems = []
    with store.read() as reading:
        by_root: dict[str, list[ts.Dataset]] = {}
        for dataset in reading.find(ts.Dataset):
            by_root.setdefault(dataset.place.root, []).append(dataset)
        for root, datasets in sorted(by_root.items()):
            try:
                lost = [
                    d
                    for d in datasets
                    if not _dataset_found(reading, folders, d)
                ]
            except (ts.RootNotSetUpError, ts.RootNotConnectedError):
                lost = datasets
            if root != ts.INSTITUTION_ROOT and len(lost) == len(datasets):
                problems.append(
                    Problem(
                        cause=Cause(
                            kind=DATASET_NOT_FOUND, thing=None, folder=root
                        ),
                        holds_up={"datasets": len(lost)},
                        says=f"Drive not connected. "
                        f"{_many(len(lost), 'dataset waits', 'datasets wait')} on it.",
                        step="Retry",
                        order=WORST_FIRST.index("is missing"),
                    )
                )
                continue
            for dataset in lost:
                images = reading.count(ts.Item, dataset=dataset.id)
                problems.append(
                    Problem(
                        cause=Cause(
                            kind=DATASET_NOT_FOUND,
                            thing=ts.thing_of(dataset),
                            folder=None,
                        ),
                        holds_up={"images": images},
                        says="Dataset not found: its folder was moved or deleted. "
                        f"{_many(images, 'image waits', 'images wait')} on it.",
                        step="Relink",
                        order=WORST_FIRST.index("is missing"),
                    )
                )
    return problems


class Drive(NamedTuple):
    """A drive a folder lies on: which drive it is, and how many bytes are free on it."""

    device: int
    free: int


def drive_of(folder: Path) -> Drive:
    """Return the drive ``folder`` lies on, as the computer measures it now."""
    return Drive(
        device=folder.stat().st_dev, free=shutil.disk_usage(folder).free
    )


def drives_nearly_full(
    _store: ts.InstitutionStore,
    folders: ts.ComputerFolders,
    *,
    measure: Callable[[Path], Drive],
) -> list[Problem]:
    """Answer each drive, the institution's or the outputs', with less free than a backup copies.

    ``measure`` gives the drive a folder lies on. A drive is named by the folder on it, the
    institution's where both lie on one.
    """
    folder = folders.institution
    needed = next_backup_size(folder)
    drives = {"institution": measure(folder)}
    outputs = folders.outputs
    if outputs is not None and outputs.is_dir():
        on_outputs = measure(outputs)
        if on_outputs.device != drives["institution"].device:
            drives["outputs"] = on_outputs
    return [
        Problem(
            cause=Cause(kind=DRIVE_NEARLY_FULL, thing=None, folder=name),
            holds_up={},
            says=f"{drive.free / _GB:.1f} GB free on the drive. "
            f"The next backup needs {needed / _GB:.1f} GB.",
            step="Open folder",
            order=WORST_FIRST.index("stops a run"),
        )
        for name, drive in drives.items()
        if drive.free < needed
    ]


KINDS: dict[str, Kind] = {
    DATASET_NOT_FOUND: datasets_not_found,
    DRIVE_NEARLY_FULL: functools.partial(drives_nearly_full, measure=drive_of),
}
"""The kinds of problem the institution's records and folders can have, by name."""


def begun_and_not_ended(reading: ts.Reading) -> list[Cause]:
    """Return the causes History says began and did not end since, in the order they began."""
    open_causes: dict[Cause, None] = {}
    for line in every_line(reading, [PROBLEM_BEGUN, PROBLEM_ENDED]):
        assert isinstance(line, ts.Event)
        cause = Cause.model_validate(line.carries)
        if line.name == PROBLEM_BEGUN:
            open_causes[cause] = None
        else:
            open_causes.pop(cause, None)
    return list(open_causes)


@door(tier_lists=False)
def note_problems(
    write: ts.Writing, causes: Sequence[Cause], looked_at: Collection[str]
) -> None:
    """Begin in History each of ``causes`` not begun, and end each begun one no longer there.

    The causes begin in the order ``causes`` lists them and end in the order they began. A cause
    of a kind not in ``looked_at`` neither begins nor ends.
    """
    begun = begun_and_not_ended(write)
    found = dict.fromkeys(causes)
    for cause, event in [
        *((cause, PROBLEM_BEGUN) for cause in found if cause not in begun),
        *(
            (cause, PROBLEM_ENDED)
            for cause in begun
            if cause not in found and cause.kind in looked_at
        ),
    ]:
        write.event(
            event,
            about=[] if cause.thing is None else [cause.thing],
            carries=cause.model_dump(mode="json"),
        )


_ONE_LOOK = threading.Lock()


def look(
    store: ts.InstitutionStore,
    folders: ts.ComputerFolders,
    kinds: Mapping[str, Kind],
) -> Look:
    """Look for each problem of ``kinds``, record when it began and ended; answer them worst first.

    One look runs at a time in a process. A kind that could not be looked at, its folders or the
    store refusing it, answers nothing, and its problems neither begin nor end. The list is
    answered also when History cannot take it, with the refusal's words.
    """
    with _ONE_LOOK:
        found: list[Problem] = []
        looked_at = []
        for name, kind in kinds.items():
            try:
                found += kind(store, folders)
            except (OSError, ts.StoreError):
                continue
            looked_at.append(name)
        found.sort(key=lambda p: (p.order, -sum(p.holds_up.values()), p.says))
        try:
            note_problems(
                store, ts.APPLICATION, [p.cause for p in found], looked_at
            )
        except (OSError, ts.StoreError) as exc:
            return Look(problems=tuple(found), not_recorded=str(exc))
        return Look(problems=tuple(found), not_recorded=None)


def completed(
    store: ts.InstitutionStore, *, limit: int, before: int | None = None
) -> ts.HistoryPage:
    """Return at most ``limit`` lines of History that say something completed, newest first.

    ``before`` is the id an earlier page ended at.
    """
    with store.read() as reading:
        return reading.history(
            limit=limit, events=list(COMPLETED), before=before
        )
