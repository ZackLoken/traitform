"""A new institution's store for a test, made and filled through the store's own calls.

Run as ``python tests/_institution_fixtures.py <command> ...`` it executes one command over a store
in a process of its own.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

import traitform_store as ts

if TYPE_CHECKING:
    from collections.abc import Mapping

ACT = "edit"
"""The act the changes of a test are made by where it is not the matter."""


@dataclass
class Program:
    """An institution's open store, its folder, and its first person, who may do everything."""

    folder: Path
    store: ts.InstitutionStore
    person: ts.Person

    @property
    def maker(self) -> ts.Maker:
        return ts.Maker.a_person(self.person.id)

    def create[R: ts.Record](self, record: R, act: str = ACT) -> R:
        """Store a new record by the first person, in a write of its own."""
        with self.store.write(self.maker, act) as write:
            return write.create(record)

    def save[R: ts.Record](
        self, record: R, act: str = ACT, **fields: object
    ) -> R:
        """Save ``record`` with ``fields`` changed by the first person, in a write of its own."""
        with self.store.write(self.maker, act) as write:
            return write.save(record.model_copy(update=fields))

    def remove(self, record: ts.Record, act: str = "remove") -> ts.Removal:
        """Remove ``record`` by the first person, confirming what goes along as it is."""
        with self.store.write(self.maker, act) as write:
            listed = write.removal_list(ts.thing_of(record))
            return write.remove(listed, None)

    def put_back(
        self, removal: ts.Removal, act: str = "put_back"
    ) -> ts.Removal:
        """Put ``removal`` back by the first person."""
        with self.store.write(self.maker, act) as write:
            return write.put_back(removal.id)

    def someone(
        self, name: str, *acts: str, scope: tuple[ts.Pick, ...] | None = None
    ) -> ts.Maker:
        """Add a person with a tier of ``acts``, on ``scope`` or everywhere, and return them."""
        with self.store.write(self.maker, ts.SET_TIERS_ACT) as write:
            person = write.create(ts.Person(name=name, active=True))
            tier = write.create(ts.Tier(name=name, every_act=False, acts=acts))
            write.create(
                ts.Assignment(
                    person=person.id,
                    tier=tier.id,
                    everywhere=scope is None,
                    scope=scope or (),
                )
            )
        return ts.Maker.a_person(person.id)


def named(folder: Path) -> Program:
    """Make an institution in the new folder ``folder`` and return its program, open."""
    folder.mkdir(parents=True)
    person = ts.Person(name="Ann", active=True)
    store = ts.InstitutionStore.make(
        folder,
        institution=ts.Institution(
            name="Institute",
            shows_lengths_in="m",
            shows_areas_in="ha",
            shows_positions_in=ts.CoordinateSystem(
                authority="EPSG", code="4326"
            ),
        ),
        person=person,
        tier=ts.Tier(name="Everything", every_act=True),
        act="name_institution",
    )
    return Program(folder, store, person)


def spawn(command: str, *args: object) -> subprocess.Popen[bytes]:
    """Start ``command`` of this file in a process that imports the store this one does."""
    source = str(Path(ts.__file__).resolve().parents[1])
    root = str(Path(__file__).resolve().parents[1])
    env: Mapping[str, str] = {
        **os.environ,
        "PYTHONPATH": os.pathsep.join(
            [source, root, os.environ.get("PYTHONPATH", "")]
        ),
    }
    return subprocess.Popen(
        [sys.executable, __file__, command, *map(str, args)], env=env
    )


def _cmd_add_farms(folder: str, person: str, count: str) -> None:
    """Add ``count`` farms, each in a write of its own that reads how many there are first."""
    store = ts.InstitutionStore(Path(folder))
    for _ in range(int(count)):
        with store.write(ts.Maker.a_person(person), "add") as write:
            write.create(ts.Farm(name=f"Farm {write.count(ts.Farm) + 1}"))


def _cmd_hold_write(folder: str, person: str, ready: str) -> None:
    """Add a farm and stay in the write, saying so in the file ``ready``."""
    store = ts.InstitutionStore(Path(folder))
    with store.write(ts.Maker.a_person(person), "add") as write:
        write.create(ts.Farm(name="Never"))
        Path(ready).write_text("held", encoding="utf-8")
        time.sleep(300)


def _cmd_run_application(folder: str, ready: str) -> None:
    """Hold the folder's application lock, saying so in the file ``ready``."""
    with ts.application_lock(Path(folder)):
        Path(ready).write_text("held", encoding="utf-8")
        time.sleep(300)


def _cmd_put_backup_back(made: str, folder: str) -> None:
    """Put the backup in the folder ``made`` back into ``folder``."""
    from traitform_mcp.institution import backup

    backup.put_backup_back(Path(made), Path(folder))


_COMMANDS = {
    "put-backup-back": _cmd_put_backup_back,
    "add-farms": _cmd_add_farms,
    "hold-write": _cmd_hold_write,
    "run-application": _cmd_run_application,
}

if __name__ == "__main__":
    _COMMANDS[sys.argv[1]](*sys.argv[2:])
