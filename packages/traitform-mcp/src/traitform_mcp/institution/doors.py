"""The doors of the institution's store: each the one function of an act, run by its maker.

A door is declared with :func:`door`, which runs its body in one write of the store under the
act of the door's own name, so a body cannot write under another. The declarations are the list of
the acts a tier can list (:data:`ACTS`) and of the doors no tier needs (:data:`UNLISTED`). Naming
the institution makes the store, and is in neither.
"""

from __future__ import annotations

import functools
import itertools
from pathlib import PurePosixPath
from typing import TYPE_CHECKING, Concatenate

import traitform_store as ts

from traitform_mcp.institution.files import shown

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence
    from pathlib import Path

ACTS: dict[str, Callable[..., object]] = {}
"""Every door of an act a tier can list, by the name of its act, which is the door's own."""

UNLISTED: dict[str, Callable[..., object]] = {}
"""Every door no tier needs, which writes lines of History alone, by the name of its act."""

FIRST_TIER = "Every act"
"""The name of the tier the first person of an institution holds, which allows every act."""

WINDOW_OPENED = "window opened"
"""The event of History written when a person's page starts."""


def door[**P, R](
    *, tier_lists: bool
) -> Callable[
    [Callable[Concatenate[ts.Writing, P], R]],
    Callable[Concatenate[ts.InstitutionStore, ts.Maker, P], R],
]:
    """Return what declares a body the door of the act of its own name and returns the door.

    The door goes in :data:`ACTS` where ``tier_lists``, and in :data:`UNLISTED` where not. It takes
    the store and its maker before the body's own arguments, and runs the body in one write of the
    store by that maker under the act, stored whole when it returns or not at all.
    """

    def declared(
        body: Callable[Concatenate[ts.Writing, P], R],
    ) -> Callable[Concatenate[ts.InstitutionStore, ts.Maker, P], R]:
        act = body.__name__

        @functools.wraps(body)
        def run(
            store: ts.InstitutionStore,
            maker: ts.Maker,
            /,
            *args: P.args,
            **kwargs: P.kwargs,
        ) -> R:
            with store.write(maker, act) as write:
                return body(write, *args, **kwargs)

        (ACTS if tier_lists else UNLISTED)[act] = run
        return run

    return declared


def name_institution(
    folder: Path, institution: ts.Institution, person: ts.Person
) -> ts.InstitutionStore:
    """Name the institution in the empty ``folder``, and return its store open.

    ``person`` is its maker and its first person, who holds the tier :data:`FIRST_TIER`
    everywhere. Refuses as ``InstitutionStore.make`` does.
    """
    return ts.InstitutionStore.make(
        folder,
        institution=institution,
        person=person,
        tier=ts.Tier(name=FIRST_TIER, every_act=True),
        act=name_institution.__name__,
    )


def _refuse_people(records: Sequence[ts.Record]) -> None:
    """Refuse (``TransactionMisuseError``) a person among ``records``."""
    for record in records:
        if isinstance(record, ts.Person):
            raise ts.TransactionMisuseError(
                f"a person is added and changed by {set_tiers.__name__} alone"
            )


def _refuse_hidden_places(
    write: ts.Writing,
    folders: ts.ComputerFolders,
    records: Sequence[ts.Record],
) -> None:
    """Refuse (``PlaceRefusedError``) a dataset or an item's file Files leaves out.

    Only a place in the institution's folder is asked, and an item's file outside its dataset is
    refused as ``located`` does.
    """
    folder = folders.institution.resolve()
    for record in records:
        if isinstance(record, ts.Dataset):
            place, files = record.place, list[str]()
        elif isinstance(record, ts.Item):
            place = write.read(ts.Dataset, record.dataset).place
            files = [file.path for file in record.files]
        else:
            continue
        if place.root != ts.INSTITUTION_ROOT:
            continue
        for file in files:
            ts.located(folders, place, file)
        paths = [place.path] + [
            PurePosixPath(place.path, file).as_posix() for file in files
        ]
        for path in paths:
            if not shown(folder, path):
                raise ts.PlaceRefusedError(
                    f"{path} in the institution's folder is one Files leaves out, so a "
                    f"{record.record_kind} is not added there"
                )


def active_people(store: ts.InstitutionStore) -> list[ts.Person]:
    """Return the people who are active, any of whom may be the one working."""
    with store.read() as reading:
        return reading.find(ts.Person, active=True)


@door(tier_lists=True)
def add(
    write: ts.Writing,
    folders: ts.ComputerFolders,
    records: Sequence[ts.Record],
) -> list[ts.Record]:
    """Store the new ``records``, in their order, and return them as stored.

    Records of several kinds go in together, such as an orchard with its plants. Refuses a person
    (``TransactionMisuseError``), a dataset or an item's file in the institution's folder that Files
    leaves out (``PlaceRefusedError``), and what the store refuses, with nothing stored.
    """
    _refuse_people(records)
    stored: list[ts.Record] = []
    for _, run in itertools.groupby(
        records, key=lambda record: record.record_kind
    ):
        kind_run = list(run)
        _refuse_hidden_places(write, folders, kind_run)
        stored += write.create_all(kind_run)
    return stored


@door(tier_lists=True)
def edit[R: ts.Record](
    write: ts.Writing, folders: ts.ComputerFolders, record: R
) -> R:
    """Save ``record`` over the revision it was read at, and return it as stored.

    A person's own window and views are saved by them with no tier asked. Refuses as :func:`add`
    does, and what the store refuses.
    """
    _refuse_people([record])
    _refuse_hidden_places(write, folders, [record])
    return write.save(record)


@door(tier_lists=True)
def remove(
    write: ts.Writing, confirmed: ts.RemovalList, reason: str | None
) -> ts.Removal:
    """Remove the thing ``confirmed`` names and what goes along with it, and return the removal.

    ``confirmed`` is what the person was shown and confirmed, and ``reason`` why, or nothing.
    Refuses as the store's ``remove`` does.
    """
    return write.remove(confirmed, reason)


@door(tier_lists=True)
def put_back(write: ts.Writing, removal: str) -> ts.Removal:
    """Put what the removal of the id ``removal`` lists back in use, and return the removal.

    Refuses as the store's ``put_back`` does.
    """
    return write.put_back(removal)


@door(tier_lists=True)
def set_tiers(
    write: ts.Writing,
    records: Sequence[ts.Record],
    removing: Sequence[ts.RemovalList] = (),
    putting_back: Sequence[str] = (),
    reason: str | None = None,
) -> list[ts.Record]:
    """Change who may do what, and return the records as stored.

    A record of ``records`` at revision 0 is added, such as a person with a tier and an assignment,
    and one read is saved, such as a person set active or not; then the tiers and assignments
    ``removing`` names are removed for ``reason`` and the removals ``putting_back`` names are put
    back. Refuses what the store refuses, a record of another kind and the last person able to set
    tiers among it, with nothing changed.
    """
    stored: list[ts.Record] = [
        write.create(record) if record.revision == 0 else write.save(record)
        for record in records
    ]
    stored += [write.remove(confirmed, reason) for confirmed in removing]
    stored += [write.put_back(removal) for removal in putting_back]
    return stored


@door(tier_lists=False)
def open_window(write: ts.Writing) -> str | None:
    """Say that the maker's page started, and return when it last did before, or nothing.

    Refuses (``TransactionMisuseError``) a maker that is no person.
    """
    person = write.maker.person
    if person is None:
        raise ts.TransactionMisuseError("the application has no window")
    before = write.history(
        limit=1, person=person, events=[WINDOW_OPENED]
    ).lines
    write.event(WINDOW_OPENED, about=[ts.Thing(kind="person", id=person)])
    return before[0].at if before else None
