"""Made-up programs, made through the doors into a folder of their own.

They are made-up programs, as far as the institution's records reach: an empty one, a small one,
a large one, and one in trouble. The one in trouble is laid out as the large one is, and holds a
fault of each kind those records can have in place of the notifications and the one problem the
large one's use left. Their data is invented. A program's folder holds the institution's folder,
the outside folders its photographs are read from, and the folder its backups go to;
:func:`environment` gives the settings that serve it.
"""

from __future__ import annotations

import hashlib
import io
import json
import random
import shutil
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from PIL import Image

import traitform_store as ts
from traitform_mcp import workspace
from traitform_mcp.institution import doors, problems

if TYPE_CHECKING:
    from pathlib import Path

Program = Literal["empty", "small", "large", "trouble"]
"""The made-up programs, by name."""

PHOTOGRAPHS = "photographs"
"""The name of the outside folder a program's photographs lie in."""

FIELD_DRIVE = "field-drive"
"""The name of the outside folder of the program in trouble that is not connected."""

UNPLUGGED = "field-drive-unplugged"
"""Where the program in trouble keeps what its unconnected outside folder holds."""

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


_LARGE = Size(3, 6, 5, 310, 58, 7510, 4, 8, 41200, 5)

SIZES: dict[Program, Size] = {
    # trouble is like large.
    "empty": Size(0, 0, 0, 0, 0, 0, 0, 0, 0, 1),
    "small": Size(0, 1, 1, 40, 0, 320, 1, 1, 640, 1),
    "large": _LARGE,
    "trouble": _LARGE,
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
_ORIGIN = (45.0, -120.0)
"""An invented place on land, from which each orchard lies a hundredth of a degree north."""
_METER = 1 / 111_000
"""About a meter, in degrees of latitude."""
_SEED = 7
"""Any fixed number, so that a program is made the same each time."""


def environment(program: Program, folder: Path) -> dict[str, str]:
    """Return the settings that serve ``program`` made in ``folder``."""
    outside = {PHOTOGRAPHS: str(folder / PHOTOGRAPHS)}
    if program == "trouble":
        outside[FIELD_DRIVE] = str(folder / FIELD_DRIVE)
    return {
        workspace.WORKSPACE_VARIABLE: str(folder / INSTITUTION),
        ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps(outside),
        ts.OUTPUTS_VARIABLE: str(folder / OUTPUTS),
    }


def _photograph(color: tuple[int, int, int] = (90, 140, 60)) -> bytes:
    """Return the bytes of one small JPEG of ``color``, which a made-up photograph holds."""
    written = io.BytesIO()
    Image.new("RGB", (8, 8), color).save(written, format="JPEG")
    return written.getvalue()


class _Making:
    """One program being made: its store, its folders, its first person and its random numbers."""

    def __init__(self, program: Program, folder: Path) -> None:
        settings = environment(program, folder)
        for name in (
            settings[workspace.WORKSPACE_VARIABLE],
            *json.loads(settings[ts.OUTSIDE_FOLDERS_VARIABLE]).values(),
            settings[ts.OUTPUTS_VARIABLE],
        ):
            (folder / name).mkdir(parents=True)
        self.folders = ts.folders_of(folder / INSTITUTION, settings)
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

    def edit[R: ts.Record](self, record: R) -> R:
        """Save ``record`` by the first person, and return it as stored."""
        return doors.edit(self.store, self.maker, self.folders, record)

    def dataset(
        self,
        root: str,
        path: str,
        name: str,
        pictures: dict[str, bytes],
        capture: ts.Capture,
    ) -> ts.Dataset:
        """Add a dataset at ``root``:``path`` named ``name``, and return it.

        Each of ``pictures`` is written there under its file name, as an item of ``capture``,
        which is added with them.
        """
        folder = self.folders.outside[root] / path
        folder.mkdir(parents=True)
        (dataset,) = self.add(
            [ts.Dataset(name=name, place=ts.Place(root=root, path=path))]
        )
        self.add([capture])
        for file, picture in pictures.items():
            (folder / file).write_bytes(picture)
        self.add(
            [
                ts.Item(
                    dataset=dataset.id,
                    kind="photograph",
                    files=(
                        ts.ItemFile(
                            path=file,
                            sha256=hashlib.sha256(picture).hexdigest(),
                        ),
                    ),
                    capture=capture.id,
                )
                for file, picture in pictures.items()
            ]
        )
        return dataset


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
    unplaced: ts.Orchard | None,
) -> dict[str, list[ts.Plant]]:
    """Add ``size.plants`` plants in one act, and return them by orchard.

    Each orchard holds a grid of twenty columns, a plant a meter apart in a program with farms,
    whose plants each have a position but those of ``unplaced``. One in fifty was retired and
    has a second generation at its place, and one in a hundred has a crop and no accession.
    """
    by_orchard: dict[str, list[ts.Plant]] = {
        orchard.id: [] for orchard in orchards
    }
    share = -(-size.plants // len(orchards))
    count = 0
    for number, orchard in enumerate(orchards):
        placed = bool(size.farms) and orchard is not unplaced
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
                position=ts.Position(
                    latitude=_ORIGIN[0] + number * 0.01 + row * _METER,
                    longitude=_ORIGIN[1] + column * _METER,
                    found_by="survey",
                )
                if placed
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
    making: _Making,
    size: Size,
    by_orchard: dict[str, list[ts.Plant]],
    rasters: int,
    uncaptured: tuple[str, int] | None,
) -> list[ts.Dataset]:
    """Add the datasets of the outside folder, with their photographs written there.

    Each dataset is a year of the captures of some orchards, and ``uncaptured`` is an orchard's id
    and a year it has no capture in, or nothing. In a program with farms the last one also holds
    an orthomosaic, a height model and a point cloud, and so does the one before it in the program
    in trouble.
    """
    orchards = list(by_orchard)
    datasets = []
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
                if (orchard, year) != uncaptured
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
        if size.farms and size.datasets - number <= rasters:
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
        datasets.append(dataset)
    return datasets


def _files(making: _Making, size: Size) -> None:
    """Write what an export, and with farms two runs, leave in the institution's folder.

    Each run's log has the same name, and the first run also leaves a model, which is neither a
    picture nor text.
    """
    folder = making.folders.institution
    (folder / "exports").mkdir()
    (folder / "exports" / "values.csv").write_text(
        "plant,value\n" + "".join(f"P{n},{n % 7}\n" for n in range(20)),
        encoding="utf-8",
        newline="\n",
    )
    if size.farms:
        for number in (1, 2):
            run = folder / "runs" / f"run-{number}"
            run.mkdir(parents=True)
            (run / "log.txt").write_text(
                "".join(f"epoch {n + 1}\n" for n in range(number + 1)),
                encoding="utf-8",
                newline="\n",
            )
        Image.new("RGB", (64, 32), (240, 240, 240)).save(
            folder / "runs" / "run-1" / "curve.png"
        )
        (folder / "runs" / "run-1" / "model.pt").write_bytes(bytes(range(256)))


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


_LOOKED: dict[str, problems.Kind] = {
    problems.DATASET_NOT_FOUND: problems.datasets_not_found
}
"""The kind of problem a making looks for: the one its moves of folders make, and no drive's free
space, which is the computer's own."""


def _away_and_back(making: _Making, folder: Path, away: Path) -> None:
    """Move ``folder`` to ``away`` and look, then move it back and look, so a problem ends."""
    folder.rename(away)
    problems.look(making.store, making.folders, _LOOKED)
    away.rename(folder)
    problems.look(making.store, making.folders, _LOOKED)


def _unplugged_and_back(making: _Making) -> None:
    """Unplug the drive of the photographs and look, then plug it back in and look."""
    photographs = making.folders.outside[PHOTOGRAPHS]
    _away_and_back(
        making, photographs, photographs.with_name(f"{PHOTOGRAPHS}-unplugged")
    )


def _used(making: _Making, datasets: list[ts.Dataset]) -> None:
    """Lay out what a year of use leaves in the large program: notifications and one problem.

    The drive of the photographs was unplugged and plugged back in before the first person's page
    last started. Since then two datasets were each moved away and back and the drive unplugged and
    plugged back in again between them, and one more dataset was moved away, which is not found.
    """
    photographs = making.folders.outside[PHOTOGRAPHS]
    _unplugged_and_back(making)
    doors.open_window(making.store, making.maker)
    for number, dataset in enumerate(datasets[:2]):
        if number:
            _unplugged_and_back(making)
        folder = photographs / dataset.place.path
        _away_and_back(making, folder, folder.with_name(f"{folder.name}-away"))
    lost = photographs / datasets[3].place.path
    (photographs / "moved").mkdir()
    lost.rename(photographs / "moved" / lost.name)
    problems.look(making.store, making.folders, _LOOKED)


def _trouble(
    making: _Making,
    farms: list[ts.Farm],
    orchards: list[ts.Orchard],
    crops: list[ts.Crop],
    accessions: list[ts.Accession],
    datasets: list[ts.Dataset],
) -> None:
    """Lay out the faults of the program in trouble, through the doors and in its folders.

    A look finds the problems of those that are problems, and one more began and ended before.
    """
    photographs = making.folders.outside[PHOTOGRAPHS]
    making.add([ts.Orchard(name=orchards[0].name, farm=farms[1].id)])
    picture = _photograph()
    making.dataset(
        PHOTOGRAPHS,
        "again/2023-1",
        datasets[0].name,
        {
            **{f"undated_{n + 1}.jpg": picture for n in range(10)},
            **{f"dark_{n + 1}.jpg": _photograph((0, 0, 0)) for n in range(5)},
            **{f"broken_{n + 1}.jpg": b"not a picture" for n in range(5)},
        },
        ts.Capture(date=None, date_from_metadata=None, orchard=None),
    )
    for n in range(2):
        making.dataset(
            FIELD_DRIVE,
            f"{_FIRST_YEAR + 3}-field-{n + 1}",
            f"Field photographs {n + 1}",
            {f"field_{m + 1}.jpg": picture for m in range(20)},
            ts.Capture(
                date=f"{_FIRST_YEAR + 3}-07-0{n + 1}",
                date_from_metadata=True,
                orchard=orchards[n].id,
            ),
        )
    for file in sorted((photographs / datasets[0].place.path).iterdir())[:3]:
        file.write_bytes(_photograph((200, 60, 60)))
    for _, name in _RASTERS:
        (photographs / datasets[-2].place.path / name).unlink()
        (photographs / datasets[-1].place.path / name).write_bytes(
            _photograph((10, 10, 10))
        )
    making.add(
        [
            ts.Sample(
                collected_on=f"{_FIRST_YEAR}-09-{n + 10}",
                accession=accessions[0].id,
            )
            for n in range(3)
        ]
        + [
            ts.Accession(
                name=accessions[2].name.replace("-", " "), crop=crops[0].id
            )
        ]
    )
    with making.store.read() as reading:
        renamed = reading.read(ts.Accession, accessions[1].id)
    making.edit(renamed.model_copy(update={"name": f"{renamed.name}R"}))
    doors.set_tiers(
        making.store, making.maker, [ts.Person(name=_PEOPLE[3], active=True)]
    )
    (south,) = making.add([ts.Farm(name="South Farm")])
    making.add([ts.SavedView(name="South rows", picks=(ts.thing_of(south),))])
    with making.store.read() as reading:
        listed = reading.removal_list(ts.thing_of(south))
        (bo,) = reading.find(ts.Person, name=_PEOPLE[1])
    doors.remove(making.store, making.maker, listed, "Sold")
    doors.add(
        making.store,
        ts.Maker.a_person(bo.id),
        making.folders,
        [
            ts.SavedView(
                name="North orchards", picks=(ts.thing_of(orchards[0]),)
            )
        ],
    )
    mended = photographs / datasets[3].place.path
    mended.rename(mended.with_name("away"))
    problems.look(making.store, making.folders, problems.KINDS)
    mended.with_name("away").rename(mended)
    problems.look(making.store, making.folders, problems.KINDS)
    moved = photographs / datasets[2].place.path
    (photographs / "moved").mkdir()
    moved.rename(photographs / "moved" / moved.name)
    shutil.move(
        making.folders.outside[FIELD_DRIVE],
        making.folders.outside[FIELD_DRIVE].with_name(UNPLUGGED),
    )
    problems.look(making.store, making.folders, problems.KINDS)


def make_program(program: Program, folder: Path) -> ts.InstitutionStore:
    """Make the made-up ``program`` in ``folder`` through the doors, and return its store open.

    Refuses (``FileExistsError``) a ``folder`` that already holds one of the folders it makes.
    """
    size = SIZES[program]
    making = _Making(program, folder)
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
    trouble = program == "trouble"
    by_orchard = _plants(
        making,
        size,
        orchards,
        accessions,
        crops,
        families,
        orchards[-1] if trouble else None,
    )
    datasets = _photographs(
        making,
        size,
        by_orchard,
        2 if trouble else 1,
        # The second orchard of the first farm, which the first person's home view holds.
        (orchards[len(farms)].id, _FIRST_YEAR + size.years - 1)
        if farms
        else None,
    )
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
    if trouble:
        _trouble(making, farms, orchards, crops, accessions, datasets)
    elif program == "large":
        _used(making, datasets)
    else:
        _unplugged_and_back(making)
    return making.store
