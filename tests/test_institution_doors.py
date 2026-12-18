"""The doors of the institution's store: each states its act and its maker, and changes records."""

from __future__ import annotations

import inspect
import json
import os
import subprocess
from typing import TYPE_CHECKING

import pytest

import traitform_store as ts
from tests._institution_doors_fixtures import Named
from traitform_mcp.institution import doors

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path


@pytest.fixture
def named(tmp_path: Path) -> Iterator[Named]:
    made = Named(tmp_path / "institution")
    yield made
    made.store.close()


def test_the_acts_a_tier_can_list_are_doors_each_by_its_own_name() -> None:
    assert set(doors.ACTS) == {
        "add",
        "edit",
        "remove",
        "put_back",
        "set_tiers",
    }
    assert set(doors.UNLISTED) == {
        "open_window",
        "note_backup",
        "note_problems",
    }
    for act, door in {**doors.ACTS, **doors.UNLISTED}.items():
        assert door.__name__ == act


def test_every_door_takes_its_maker_with_no_default() -> None:
    for act, door in {**doors.ACTS, **doors.UNLISTED}.items():
        parameters = list(
            inspect.signature(door, follow_wrapped=False).parameters.values()
        )
        assert [p.name for p in parameters[:2]] == ["store", "maker"], act
        assert all(
            p.default is inspect.Parameter.empty for p in parameters[:2]
        ), act


def test_naming_makes_the_first_person_with_every_act_by_that_act(
    named: Named,
) -> None:
    with named.store.read() as read:
        (tier,) = read.find(ts.Tier)
        (assignment,) = read.find(ts.Assignment)
        (person,) = read.find(ts.Person, active=True)
        first = read.first_change(ts.thing_of(read.institution()))

    assert person.id == named.person.id
    assert (tier.name, tier.every_act) == (doors.FIRST_TIER, True)
    assert (assignment.person, assignment.everywhere) == (
        named.person.id,
        True,
    )
    assert (first.act, first.maker) == ("name_institution", named.maker)


def test_each_door_writes_under_its_own_act_by_its_maker(named: Named) -> None:
    farm, orchard = named.add(
        ts.Farm(name="North"), ts.Orchard(name="Block A")
    )
    edited = doors.edit(
        named.store,
        named.maker,
        named.folders,
        orchard.model_copy(update={"farm": farm.id}),
    )
    with named.store.read() as read:
        listed = read.removal_list(ts.thing_of(farm))
    removal = doors.remove(named.store, named.maker, listed, "sold")
    doors.put_back(named.store, named.maker, removal.id)

    acts = [
        (line.act, line.maker)
        for line in reversed(named.lines())
        if isinstance(line, ts.Change) and line.act != "name_institution"
    ]
    assert acts == [
        ("add", named.maker),
        ("add", named.maker),
        ("edit", named.maker),
        ("remove", named.maker),
        ("put_back", named.maker),
    ]
    with named.store.read() as read:
        assert read.read(ts.Orchard, orchard.id) == edited


def test_an_orchard_and_its_plants_are_added_in_one_act_or_not_at_all(
    named: Named,
) -> None:
    crop = ts.Crop(name="Crop A")
    orchard = ts.Orchard(name="Block A")
    plants = [
        ts.Plant(
            name=f"P{n}", orchard=orchard.id, row=1, column=n, crop=crop.id
        )
        for n in (1, 2)
    ]
    twice = ts.Plant(
        name="Again", orchard=orchard.id, row=1, column=1, crop=crop.id
    )

    with pytest.raises(ts.ClaimedError):
        named.add(crop, orchard, *plants, twice)
    with named.store.read() as read:
        assert read.count(ts.Orchard) == 0 == read.count(ts.Crop)

    stored = named.add(crop, orchard, *plants)

    assert [record.record_kind for record in stored] == [
        "crop",
        "orchard",
        "plant",
        "plant",
    ]
    with named.store.read() as read:
        assert read.find(ts.Plant, orchard=orchard.id) == stored[2:]


def test_a_person_is_added_and_changed_by_the_door_that_sets_tiers_alone(
    named: Named,
) -> None:
    for refused in (
        lambda: named.add(ts.Person(name="Bo", active=True)),
        lambda: doors.edit(
            named.store,
            named.maker,
            named.folders,
            named.person.model_copy(update={"revision": 1, "name": "Ada L."}),
        ),
    ):
        with pytest.raises(ts.TransactionMisuseError, match="set_tiers"):
            refused()

    bo = named.someone("Bo", "add")
    doors.add(named.store, bo, named.folders, [ts.Farm(name="South")])
    with named.store.read() as read:
        person = read.read(ts.Person, bo.person or "")
    doors.set_tiers(
        named.store, named.maker, [person.model_copy(update={"active": False})]
    )

    with pytest.raises(ts.NotAllowedError, match="not active"):
        doors.add(named.store, bo, named.folders, [ts.Farm(name="East")])
    with named.store.read() as read:
        assert [one.name for one in read.find(ts.Person, active=True)] == [
            "Ada"
        ]
    assert {line.act for line in named.lines(about=ts.thing_of(person))} == {
        "set_tiers"
    }


def test_the_last_person_who_may_set_tiers_is_not_set_inactive(
    named: Named,
) -> None:
    with named.store.read() as read:
        ada = read.read(ts.Person, named.person.id)

    with pytest.raises(ts.LastTierSetterError):
        doors.set_tiers(
            named.store,
            named.maker,
            [ada.model_copy(update={"active": False})],
        )


def test_a_tier_is_removed_and_put_back_by_the_door_that_sets_tiers_alone(
    named: Named,
) -> None:
    named.someone("Bo", "add")
    with named.store.read() as read:
        (tier,) = read.find(ts.Tier, name="Bo")
        listed = read.removal_list(ts.thing_of(tier))

    with pytest.raises(ts.TransactionMisuseError):
        doors.remove(named.store, named.maker, listed, None)

    (removal,) = doors.set_tiers(
        named.store, named.maker, [], removing=[listed], reason="gone"
    )
    assert isinstance(removal, ts.Removal)
    with named.store.read() as read:
        assert read.find(ts.Tier, name="Bo") == []
        assert read.find(ts.Assignment, tier=tier.id) == []

    doors.set_tiers(named.store, named.maker, [], putting_back=[removal.id])
    with named.store.read() as read:
        assert read.find(ts.Tier, name="Bo") == [tier]


def _dataset(path: str, root: str = "institution") -> ts.Dataset:
    return ts.Dataset(name=path, place=ts.Place(root=root, path=path))


def _photo(dataset: ts.Record, path: str) -> ts.Item:
    return ts.Item(
        dataset=dataset.id,
        kind="photograph",
        files=(ts.ItemFile(path=path, sha256="0" * 64),),
    )


def test_a_dataset_or_a_file_that_files_leaves_out_is_not_added(
    named: Named,
) -> None:
    folder = named.folders.institution
    (folder / "photos" / "day1").mkdir(parents=True)
    (folder / ".hidden").mkdir()
    (folder / "old" / ".traitform").mkdir(parents=True)

    for place in (
        "photos/.day2",
        ".hidden",
        "old",
        "old/inner",
        "institution.db",
    ):
        with pytest.raises(ts.PlaceRefusedError, match="leaves out"):
            named.add(_dataset(place))

    (dataset,) = named.add(_dataset("photos"))
    with pytest.raises(ts.PlaceRefusedError, match="leaves out"):
        named.add(_photo(dataset, "day1/.partial.jpg"))
    (item,) = named.add(_photo(dataset, "day1/a.jpg"))
    assert isinstance(item, ts.Item)


def test_a_dataset_on_an_outside_folder_is_not_asked_of_files(
    named: Named, tmp_path: Path
) -> None:
    drive = tmp_path / "drive"
    (drive / ".cache").mkdir(parents=True)
    folders = ts.folders_of(
        named.folders.institution,
        {ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps({"drive": str(drive)})},
    )

    (dataset,) = doors.add(
        named.store, named.maker, folders, [_dataset(".cache", "drive")]
    )

    assert isinstance(dataset, ts.Dataset)


@pytest.mark.skipif(os.name != "nt", reason="a junction is a Windows link")
def test_a_dataset_through_a_link_is_not_added(
    named: Named, tmp_path: Path
) -> None:
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    subprocess.run(
        [
            "cmd",
            "/c",
            "mklink",
            "/J",
            str(named.folders.institution / "linked"),
            str(elsewhere),
        ],
        check=True,
        capture_output=True,
    )

    with pytest.raises(ts.PlaceRefusedError, match="leaves out"):
        named.add(_dataset("linked"))


def test_ones_own_home_view_is_kept_with_no_act_and_anothers_is_not(
    named: Named,
) -> None:
    (crop,) = named.add(ts.Crop(name="Crop A"))
    bo = named.someone("Bo")
    with named.store.read() as read:
        own = read.read(ts.Window, bo.person or "")
        adas = read.read(ts.Window, named.person.id)
    home = {"home_view": (ts.thing_of(crop),)}

    kept = doors.edit(
        named.store, bo, named.folders, own.model_copy(update=home)
    )

    assert kept.home_view == (ts.thing_of(crop),)
    with pytest.raises(ts.NotAllowedError):
        doors.edit(
            named.store, bo, named.folders, adas.model_copy(update=home)
        )


def test_opening_the_window_answers_when_it_was_last_open(
    named: Named,
) -> None:
    assert doors.open_window(named.store, named.maker) is None

    second = doors.open_window(named.store, named.maker)

    first = named.lines(events=[doors.WINDOW_OPENED])[-1]
    assert second == first.at
    assert doors.open_window(named.store, named.someone("Bo")) is None
    with pytest.raises(ts.TransactionMisuseError, match="no window"):
        doors.open_window(named.store, ts.APPLICATION)


def test_the_door_that_sets_tiers_changes_no_other_record(
    named: Named,
) -> None:
    (farm,) = named.add(ts.Farm(name="North"))
    with named.store.read() as read:
        listed = read.removal_list(ts.thing_of(farm))

    with pytest.raises(ts.TransactionMisuseError, match="'farm'"):
        doors.set_tiers(named.store, named.maker, [ts.Farm(name="South")])
    with pytest.raises(ts.TransactionMisuseError, match="'farm'"):
        doors.set_tiers(named.store, named.maker, [], removing=[listed])

    named.someone("Bo", "add")
    with named.store.read() as read:
        assert [one.name for one in read.find(ts.Farm)] == ["North"]
        assert [one.name for one in read.find(ts.Person, name="Bo")] == ["Bo"]
