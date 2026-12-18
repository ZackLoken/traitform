"""What is in view, counted on each ladder within the rest of the view.

The plants a value holds are compared with the plants the store finds of it, and the images of a
year with the files the made-up program wrote.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import pytest

import traitform_store as ts
from tests._institution_doors_fixtures import Named
from traitform_mcp.institution import doors, programs
from traitform_mcp.institution.view import LadderCount, ladder_counts

if TYPE_CHECKING:
    from pathlib import Path


def _counts(
    store: ts.InstitutionStore,
    picks: list[ts.Pick],
    also: list[ts.Thing] | None = None,
) -> dict[ts.Pick, int]:
    with store.read() as reading:
        counted = ladder_counts(reading, picks, also or [])
    assert all(isinstance(count, LadderCount) for count in counted)
    return {count.pick: count.count for count in counted}


@pytest.fixture
def placed(tmp_path: Path) -> tuple[Named, dict[str, ts.Record]]:
    """Name an institution with a farm of one orchard, an orchard on no farm and one crop."""
    named = Named(tmp_path / "institution")
    farm, crop = named.add(ts.Farm(name="Hill"), ts.Crop(name="Apple"))
    on_farm, alone = named.add(
        ts.Orchard(name="A", farm=farm.id), ts.Orchard(name="B")
    )
    named.add(
        *(
            ts.Plant(name=f"A{n}", orchard=on_farm.id, crop=crop.id)
            for n in range(3)
        ),
        *(
            ts.Plant(name=f"B{n}", orchard=alone.id, crop=crop.id)
            for n in range(2)
        ),
    )
    return named, {
        "farm": farm,
        "crop": crop,
        "on_farm": on_farm,
        "alone": alone,
    }


def test_each_place_and_crop_counts_the_plants_the_store_finds_of_it(
    placed: tuple[Named, dict[str, ts.Record]],
) -> None:
    named, made = placed
    with named.store.read() as reading:
        found = {
            orchard: len(reading.find(ts.Plant, orchard=made[orchard].id))
            for orchard in ("on_farm", "alone")
        }

    assert _counts(named.store, []) == {
        ts.thing_of(made["farm"]): found["on_farm"],
        ts.thing_of(made["on_farm"]): found["on_farm"],
        ts.thing_of(made["alone"]): found["alone"],
        ts.thing_of(made["crop"]): found["on_farm"] + found["alone"],
    }


def test_a_pick_narrows_the_other_ladders_and_leaves_its_own_counted_whole(
    placed: tuple[Named, dict[str, ts.Record]],
) -> None:
    named, made = placed
    alone = ts.thing_of(made["alone"])

    counted = _counts(named.store, [alone])

    assert counted[ts.thing_of(made["crop"])] == 2
    assert counted[ts.thing_of(made["on_farm"])] == 3
    assert counted[alone] == 2


def test_a_removed_orchard_is_no_value_of_the_ladder(
    placed: tuple[Named, dict[str, ts.Record]],
) -> None:
    named, made = placed
    alone = ts.thing_of(made["alone"])
    with named.store.read() as reading:
        listed = reading.removal_list(alone)
    doors.remove(named.store, named.maker, listed, None)

    assert alone not in _counts(named.store, [])


@pytest.fixture(scope="module")
def small(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Make the small program once for this file, and return its folder."""
    folder = tmp_path_factory.mktemp("made") / "small"
    programs.make_program("small", folder).close()
    return folder


def test_a_year_counts_the_images_written_for_it_and_never_narrows_plants(
    small: Path,
) -> None:
    store = ts.InstitutionStore(small / programs.INSTITUTION)
    try:
        written = sum(
            1
            for file in (small / programs.PHOTOGRAPHS).rglob("*")
            if file.is_file()
        )
        with store.read() as reading:
            (orchard,) = reading.every(ts.Orchard)
            plants = len(reading.every(ts.Plant))
            accession = reading.every(ts.Accession)[0]
            of_accession = len(reading.find(ts.Plant, accession=accession.id))
        whole = _counts(store, [])
        (year,) = [pick for pick in whole if isinstance(pick, ts.YearPick)]

        picked = _counts(store, [year], [ts.thing_of(accession)])

        assert whole[year] == written
        assert picked[ts.thing_of(orchard)] == plants
        assert picked[ts.thing_of(accession)] == of_accession
    finally:
        store.close()
