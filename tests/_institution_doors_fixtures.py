"""An institution named through its door for a test, and changed through the other doors."""

from __future__ import annotations

import os
import subprocess
from typing import TYPE_CHECKING

import traitform_store as ts
from traitform_mcp.institution import doors

if TYPE_CHECKING:
    from pathlib import Path


def linked(at: Path, to: Path) -> None:
    """Make ``at`` a link to the folder ``to``, on Windows the kind any user may make."""
    if os.name == "nt":
        subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(at), str(to)],
            check=True,
            capture_output=True,
        )
    else:
        at.symlink_to(to, target_is_directory=True)


class Named:
    """An institution named through its door: its folders, its store and its first person."""

    def __init__(
        self, folder: Path, environ: dict[str, str] | None = None
    ) -> None:
        """Name an institution in the new ``folder``, with the outside folders ``environ`` names."""
        folder.mkdir(parents=True)
        self.folders = ts.folders_of(folder, environ or {})
        self.person = ts.Person(name="Ada", active=True)
        self.store = doors.name_institution(
            folder,
            ts.Institution(
                name="Made-up Institute",
                shows_lengths_in="m",
                shows_areas_in="ha",
                shows_positions_in=ts.CoordinateSystem(
                    authority="EPSG", code="4326"
                ),
            ),
            self.person,
        )
        self.maker = ts.Maker.a_person(self.person.id)

    def add(self, *records: ts.Record) -> list[ts.Record]:
        """Add ``records`` by the first person, through the door that adds."""
        return doors.add(self.store, self.maker, self.folders, records)

    def someone(self, name: str, *acts: str) -> ts.Maker:
        """Add a person with a tier of ``acts`` everywhere, through the door that sets tiers."""
        person = ts.Person(name=name, active=True)
        tier = ts.Tier(name=name, every_act=False, acts=acts)
        doors.set_tiers(
            self.store,
            self.maker,
            [
                person,
                tier,
                ts.Assignment(person=person.id, tier=tier.id, everywhere=True),
            ],
        )
        return ts.Maker.a_person(person.id)

    def lines(
        self, *, about: ts.Thing | None = None, events: list[str] | None = None
    ) -> tuple[ts.Change | ts.Event, ...]:
        """Return the lines of History about ``about`` and of the ``events``, newest first."""
        with self.store.read() as read:
            return read.history(limit=1000, about=about, events=events).lines
