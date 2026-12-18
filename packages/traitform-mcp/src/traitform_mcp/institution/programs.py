"""Made-up programs, made through the doors into a folder of their own.

There is an empty one, a small one, one with several crops and farms, and one with thousands of
plants, and their data is invented. A program's folder holds the institution's folder, the outside
folder its photographs are read from, and the folder its backups go to; :func:`environment` gives
the settings that serve it.
"""

from __future__ import annotations

import hashlib
import io
import json
import random
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from PIL import Image

import traitform_store as ts
from traitform_mcp import workspace
from traitform_mcp.institution import doors

if TYPE_CHECKING:
    from pathlib import Path

Program = Literal["empty", "small", "several", "thousands"]
"""The made-up programs, by name."""

PHOTOGRAPHS = "photographs"
"""The name of the outside folder a program's photographs lie in."""

INSTITUTION = "institution"
OUTPUTS = "outputs"


@dataclass(frozen=True)
class Size:
    """How much a made-up program holds."""

    farms: int
    orchards: int
    crops: int
    accessions: int
    families: int
    plants: int
    years: int
    datasets: int
    photographs: int
    people: int


SIZES: dict[Program, Size] = {
    # program.yaml's empty, small and large, and several the large at a tenth of its plants.
    "empty": Size(0, 0, 0, 0, 0, 0, 0, 0, 0, 1),
    "small": Size(0, 1, 1, 40, 0, 320, 1, 1, 640, 1),
    "several": Size(3, 6, 5, 31, 6, 751, 4, 8, 4120, 5),
    "thousands": Size(3, 6, 5, 310, 58, 7510, 4, 8, 41200, 5),
}

_CROPS = ("Apple", "Pear", "Plum", "Walnut", "Pecan")
_FARMS = ("North Farm", "River Farm", "Hill Farm")
_PEOPLE = ("Ada", "Bo", "Cyd", "Dee", "Eli")
_RASTERS: tuple[tuple[ts.ItemKind, str], ...] = (
    ("orthomosaic", "orthomosaic.tif"),
    ("height model", "height.tif"),
    ("point cloud", "points.laz"),
)
_FIRST_YEAR = 2023
_SEED = 7
"""Any fixed number, so that a program is made the same each time."""


def environment(folder: Path) -> dict[str, str]:
    """Return the settings that serve the program made in ``folder``."""
    return {
        workspace.WORKSPACE_VARIABLE: str(folder / INSTITUTION),
        ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps(
            {PHOTOGRAPHS: str(folder / PHOTOGRAPHS)}
        ),
        ts.OUTPUTS_VARIABLE: str(folder / OUTPUTS),
    }


def _photograph() -> bytes:
    """Return the bytes of one small JPEG, which every made-up photograph holds."""
    written = io.BytesIO()
    Image.new("RGB", (8, 8), (90, 140, 60)).save(written, format="JPEG")
    return written.getvalue()


class _Making:
    """One program being made: its store, its folders, its first person and its random numbers."""

    def __init__(self, folder: Path) -> None:
        for name in (INSTITUTION, PHOTOGRAPHS, OUTPUTS):
            (folder / name).mkdir(parents=True)
        self.folders = ts.folders_of(folder / INSTITUTION, environment(folder))
        self.person = ts.Person(name=_PEOPLE[0], active=True)
        self.maker = ts.Maker.a_person(self.person.id)
        self.random = random.Random(_SEED)
        self.store = doors.name_institution(
            self.folders.institution,
            ts.Institution(
                name="Made-up Breeding Program",
                shows_lengths_in="m",
                shows_areas_in="ha",
                shows_positions_in=ts.CoordinateSystem(
                    authority="EPSG", code="4326"
                ),
            ),
            self.person,
        )

    def add[R: ts.Record](self, records: list[R]) -> list[R]:
        """Add ``records`` by the first person, and return them."""
        doors.add(self.store, self.maker, self.folders, records)
        return records


def _people(making: _Making, size: Size, farms: list[ts.Farm]) -> None:
    """Add the people after the first, each with a tier.

    One adds and edits on the first farm, two may do all but set tiers, and the rest change
    nothing; the third is no longer active.
    """
    named = _PEOPLE[1 : size.people]
    if not named:
        return
    people = [ts.Person(name=name, active=True) for name in named]
    field = ts.Tier(name="Field", every_act=False, acts=("add", "edit"))
    lead = ts.Tier(
        name="Lead",
        every_act=False,
        acts=("add", "edit", "remove", "put_back"),
    )
    viewer = ts.Tier(name="Viewer", every_act=False, acts=())
    assignments = [
        ts.Assignment(
            person=people[0].id,
            tier=field.id,
            everywhere=not farms,
            scope=(ts.thing_of(farms[0]),) if farms else (),
        ),
        *(
            ts.Assignment(person=person.id, tier=lead.id, everywhere=True)
            for person in people[1:3]
        ),
        *(
            ts.Assignment(person=person.id, tier=viewer.id, everywhere=True)
            for person in people[3:]
        ),
    ]
    stored = doors.set_tiers(
        making.store,
        making.maker,
        [*people, field, lead, viewer, *assignments],
    )
    if len(people) > 2:
        gone = stored[2]
        assert isinstance(gone, ts.Person)
        doors.set_tiers(
            making.store,
            making.maker,
            [gone.model_copy(update={"active": False})],
        )


def _plants(
    making: _Making,
    size: Size,
    orchards: list[ts.Orchard],
    accessions: list[ts.Accession],
    crops: list[ts.Crop],
    families: list[ts.Family],
) -> dict[str, list[ts.Plant]]:
    """Add ``size.plants`` plants in one act, and return them by orchard.

    Each orchard holds a grid of twenty columns. One in fifty was retired and has a second
    generation at its place, and one in a hundred has a crop and no accession.
    """
    by_orchard: dict[str, list[ts.Plant]] = {
        orchard.id: [] for orchard in orchards
    }
    share = -(-size.plants // len(orchards))
    count = 0
    for orchard in orchards:
        planted = by_orchard[orchard.id]
        place = 0
        while len(planted) < share and count < size.plants:
            row, column = divmod(place, 20)
            no_accession = place % 100 == 7
            retired = place % 50 == 49
            plant = ts.Plant(
                name=f"{orchard.name} {row + 1}-{column + 1}",
                orchard=orchard.id,
                row=row + 1,
                column=column + 1,
                accession=None
                if no_accession
                else making.random.choice(accessions).id,
                crop=making.random.choice(crops).id if no_accession else None,
                family=making.random.choice(families).id
                if families and place % 3 == 0
                else None,
                retired=ts.Retired(year=_FIRST_YEAR + 1, reason="Died")
                if retired
                else None,
            )
            planted.append(plant)
            count += 1
            if retired and len(planted) < share and count < size.plants:
                planted.append(
                    plant.model_copy(
                        update={
                            "id": ts.new_id(),
                            "name": f"{plant.name} replanted",
                            "generation": 2,
                            "retired": None,
                        }
                    )
                )
                count += 1
            place += 1
    making.add([plant for plants in by_orchard.values() for plant in plants])
    return by_orchard


def _photographs(
    making: _Making, size: Size, by_orchard: dict[str, list[ts.Plant]]
) -> None:
    """Add the datasets of the outside folder, with their photographs written there.

    Each dataset is a year of the captures of some orchards. In a program with farms the last one
    also holds an orthomosaic, a height model and a point cloud.
    """
    orchards = list(by_orchard)
    per_dataset = size.photographs // size.datasets
    picture = _photograph()
    sha256 = hashlib.sha256(picture).hexdigest()
    groups = max(1, size.datasets // size.years)
    for number in range(size.datasets):
        year = _FIRST_YEAR + number % size.years
        path = f"{year}-{number + 1}"
        folder = making.folders.outside[PHOTOGRAPHS] / path
        folder.mkdir()
        (dataset,) = making.add(
            [
                ts.Dataset(
                    name=f"Photographs {path}",
                    place=ts.Place(root=PHOTOGRAPHS, path=path),
                )
            ]
        )
        captures = making.add(
            [
                ts.Capture(
                    date=f"{year}-0{6 + index % 3}-{10 + index:02d}",
                    date_from_metadata=True,
                    orchard=orchard,
                )
                for index, orchard in enumerate(
                    orchards[number // size.years % groups :: groups]
                )
            ]
        )
        photographed = [
            (capture.id, plant)
            for capture in captures
            for plant in by_orchard[capture.orchard or ""]
        ]
        items = []
        for n in range(per_dataset):
            capture, plant = photographed[n % len(photographed)]
            name = f"{plant.name.replace(' ', '_')}_{n // len(photographed) + 1}.jpg"
            (folder / name).write_bytes(picture)
            items.append(
                ts.Item(
                    dataset=dataset.id,
                    kind="photograph",
                    files=(ts.ItemFile(path=name, sha256=sha256),),
                    capture=capture,
                )
            )
        if size.farms and number == size.datasets - 1:
            for kind, name in _RASTERS:
                (folder / name).write_bytes(picture)
                items.append(
                    ts.Item(
                        dataset=dataset.id,
                        kind=kind,
                        files=(ts.ItemFile(path=name, sha256=sha256),),
                        capture=captures[0].id,
                    )
                )
        making.add(items)


def _files(making: _Making, size: Size) -> None:
    """Write what an export, and with farms a run, leave in the institution's folder."""
    folder = making.folders.institution
    (folder / "exports").mkdir()
    (folder / "exports" / "values.csv").write_text(
        "plant,value\n" + "".join(f"P{n},{n % 7}\n" for n in range(20)),
        encoding="utf-8",
        newline="\n",
    )
    if size.farms:
        run = folder / "runs" / "run-1"
        run.mkdir(parents=True)
        (run / "log.txt").write_text(
            "epoch 1\nepoch 2\n", encoding="utf-8", newline="\n"
        )
        Image.new("RGB", (64, 32), (240, 240, 240)).save(run / "curve.png")


def _views(making: _Making, farms: list[ts.Farm]) -> None:
    """Add a saved view, one removed, and the first person's home view of the first farm."""
    first = (ts.thing_of(farms[0]),)
    making.add([ts.SavedView(name="North orchards", picks=first)])
    (gone,) = making.add(
        [
            ts.SavedView(
                name="Old picks", picks=(ts.YearPick(number=_FIRST_YEAR),)
            )
        ]
    )
    with making.store.read() as reading:
        listed = reading.removal_list(ts.thing_of(gone))
        window = reading.read(ts.Window, making.person.id)
    doors.remove(making.store, making.maker, listed, "No longer used")
    doors.edit(
        making.store,
        making.maker,
        making.folders,
        window.model_copy(update={"home_view": first}),
    )


def make_program(program: Program, folder: Path) -> ts.InstitutionStore:
    """Make the made-up ``program`` in ``folder`` through the doors, and return its store open.

    Refuses (``FileExistsError``) a ``folder`` that holds any of its three folders.
    """
    size = SIZES[program]
    making = _Making(folder)
    if not size.plants:
        return making.store
    farms = making.add([ts.Farm(name=name) for name in _FARMS[: size.farms]])
    orchards = making.add(
        [
            ts.Orchard(
                name=f"Orchard {chr(ord('A') + n)}",
                farm=farms[n % len(farms)].id if farms else None,
            )
            for n in range(size.orchards)
        ]
    )
    crops = making.add([ts.Crop(name=name) for name in _CROPS[: size.crops]])
    accessions = making.add(
        [
            ts.Accession(
                name=f"ACC-{n + 1:04d}", crop=crops[n % len(crops)].id
            )
            for n in range(size.accessions)
        ]
    )
    families = making.add(
        [
            ts.Family(
                name=f"Family {n + 1}", kind="cross" if n % 2 else "family"
            )
            for n in range(size.families)
        ]
    )
    _people(making, size, farms)
    by_orchard = _plants(making, size, orchards, accessions, crops, families)
    _photographs(making, size, by_orchard)
    making.add(
        [
            ts.Sample(
                collected_on=f"{_FIRST_YEAR}-09-0{n % 9 + 1}",
                plant=plants[n].id,
            )
            for plants in by_orchard.values()
            for n in range(min(5, len(plants)))
        ]
    )
    _files(making, size)
    if farms:
        _views(making, farms)
    return making.store
