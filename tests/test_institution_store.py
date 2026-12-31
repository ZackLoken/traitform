"""The institution's store: saving, claims, removal, scopes, History, its processes, its copies."""

from __future__ import annotations

import os
import shutil
import stat
import threading
from typing import TYPE_CHECKING

import pytest
import traitform_store as ts

from tests._institution_fixtures import ACT, Program, named, spawn
from tests._record_damage_fixtures import assert_lost, connected_to
from tests._store_worker import wait_for

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator
    from pathlib import Path


@pytest.fixture
def program(tmp_path: Path) -> Iterator[Program]:
    made = named(tmp_path / "home")
    yield made
    made.store.close()


def _lines(
    program: Program, **kept: object
) -> tuple[ts.Change | ts.Event, ...]:
    with program.store.read() as read:
        return read.history(limit=1000, **kept).lines


def _planted(
    program: Program, count: int = 2
) -> tuple[ts.Orchard, list[ts.Plant]]:
    """Store an orchard with ``count`` plants of one crop, each at a row of its own."""
    orchard = program.create(ts.Orchard(name="Orchard"))
    crop = program.create(ts.Crop(name="Crop"))
    with program.store.write(program.maker, ACT) as write:
        plants = write.create_all(
            [
                ts.Plant(
                    name=f"P{row}",
                    orchard=orchard.id,
                    row=row,
                    column=1,
                    crop=crop.id,
                )
                for row in range(count)
            ]
        )
    return orchard, plants


# ── making and saving ───────────────────────────────────────────────────────────


def test_a_new_institution_is_its_first_person_s_who_may_do_everything(
    program: Program,
) -> None:
    with program.store.read() as read:
        assert read.institution().name == "Institute"
        (person,) = read.find(ts.Person)
        assert read.read(ts.Window, person.id).home_view == ()
        assert [a.everywhere for a in read.find(ts.Assignment)] == [True]
    assert {line.act for line in _lines(program)} == {"name_institution"}
    assert {line.maker for line in _lines(program)} == {program.maker}
    assert program.create(ts.Farm(name="Farm")).revision == 1


def test_a_second_institution_in_one_folder_is_refused(
    program: Program,
) -> None:
    person = ts.Person(name="Bo", active=True)
    with program.store.read() as read:
        institution = read.institution()

    with pytest.raises(ts.InstitutionNamedError):
        ts.InstitutionStore.make(
            program.folder,
            institution=institution,
            person=person,
            tier=ts.Tier(name="T", every_act=True),
            act="name_institution",
        )

    with program.store.read() as read:
        assert read.find(ts.Person) == [
            program.person.model_copy(update={"revision": 1})
        ]


def test_an_institution_whose_first_person_may_not_set_tiers_is_not_made(
    tmp_path: Path,
) -> None:
    """Nothing of it is left, so the next try makes one."""
    home = tmp_path / "home"
    home.mkdir()
    institution = ts.Institution(
        name="I",
        shows_lengths_in="m",
        shows_areas_in="ha",
        shows_positions_in=ts.CoordinateSystem(authority="EPSG", code="4326"),
    )
    person = ts.Person(name="Ann", active=True)

    with pytest.raises(ts.LastTierSetterError):
        ts.InstitutionStore.make(
            home,
            institution=institution,
            person=person,
            tier=ts.Tier(name="T", every_act=False, acts=("add",)),
            act="name_institution",
        )
    assert list(home.iterdir()) == []

    ts.InstitutionStore.make(
        home,
        institution=institution,
        person=person,
        tier=ts.Tier(name="T", every_act=False, acts=(ts.SET_TIERS_ACT,)),
        act="name_institution",
    ).close()


def test_two_people_save_one_record_and_the_second_is_told_who_and_when(
    program: Program,
) -> None:
    farm = program.create(ts.Farm(name="Farm"))
    bo = program.someone("Bo", ACT)
    with program.store.write(bo, ACT) as write:
        saved = write.save(farm.model_copy(update={"name": "Bo's"}))

    with pytest.raises(ts.SavedSinceError) as refused:
        program.save(farm, name="Ann's")

    last = refused.value.last
    assert last.maker == bo
    assert "'Bo'" in str(refused.value)
    assert last.at in str(refused.value)
    with program.store.read() as read:
        assert read.read(ts.Farm, farm.id) == saved
        assert saved.revision == 2
        assert saved.name == "Bo's"
    assert program.save(saved, name="Ann's").revision == 3


def test_a_save_that_changes_nothing_writes_nothing(program: Program) -> None:
    crop = program.create(ts.Crop(name="Crop"))
    accession = program.create(
        ts.Accession(name="A", crop=crop.id, synonyms=("x", "y"))
    )
    before = _lines(program)

    assert program.save(accession, synonyms=("y", "x", " x ")) == accession
    assert _lines(program) == before

    assert program.save(accession, synonyms=("y",)).synonyms == ("y",)
    assert len(_lines(program)) == len(before) + 1


def test_a_save_of_what_is_not_there_is_not_found(program: Program) -> None:
    with pytest.raises(ts.NotFoundError, match="no farm"):
        program.save(ts.Farm(name="Farm", revision=3))
    _, (plant, _) = _planted(program)
    with pytest.raises(ts.NotFoundError, match="no orchard"):
        program.save(plant, orchard=ts.new_id())
    with pytest.raises(ts.NotFoundError, match="no crop"):
        program.create(
            ts.SavedView(
                name="V", picks=(ts.Thing(kind="crop", id=ts.new_id()),)
            )
        )


def test_a_record_made_twice_is_refused_and_says_who_made_it(
    program: Program,
) -> None:
    farm = ts.Farm(name="Farm")
    program.create(farm)

    with pytest.raises(ts.SavedSinceError, match="'Ann' saved the farm"):
        program.create(farm)

    with program.store.read() as read:
        assert read.count(ts.Farm) == 1


def test_a_copy_with_a_value_no_record_holds_is_refused_when_it_is_saved(
    program: Program,
) -> None:
    farm = program.create(ts.Farm(name="Farm"))

    with pytest.raises(ValueError, match="at least 1 character"):
        program.save(farm, name="  ")

    assert program.save(farm, name=" Named ").name == "Named"


def test_a_list_of_records_of_two_kinds_is_refused_and_stores_none_of_them(
    program: Program,
) -> None:
    crop, farm = ts.Crop(name="Crop"), ts.Farm(name="Farm")
    before = _lines(program)

    for mixed in ([crop, farm], [farm, farm, crop]):
        with (
            pytest.raises(
                ts.TransactionMisuseError, match="'crop' and 'farm'"
            ),
            program.store.write(program.maker, ACT) as write,
        ):
            write.create_all(mixed)

    assert _lines(program) == before
    with program.store.write(program.maker, ACT) as write:
        assert write.create_all([farm, ts.Farm(name="Other")])
        assert write.create_all([crop])


@pytest.mark.parametrize(
    "record",
    [
        ts.Window(),
        ts.Removal(
            thing=ts.Thing(kind="farm", id=ts.new_id()), put_back=False
        ),
    ],
)
def test_what_the_store_makes_itself_is_not_made_by_create(
    program: Program, record: ts.Record
) -> None:
    with pytest.raises(ts.TransactionMisuseError):
        program.create(record)


# ── claims ──────────────────────────────────────────────────────────────────────


def test_a_second_plant_at_one_place_is_refused_naming_the_one_there(
    program: Program,
) -> None:
    _, (first, second) = _planted(program)

    with pytest.raises(ts.ClaimedError) as refused:
        program.create(
            first.model_copy(update={"id": ts.new_id(), "name": "New"})
        )
    with pytest.raises(ts.ClaimedError) as moved:
        program.save(second, row=first.row)

    for error in (refused.value, moved.value):
        assert error.holder == ts.thing_of(first)
        assert not error.removed
        assert "'P0'" in str(error)
    replacement = {"id": ts.new_id(), "generation": 2}
    assert program.create(first.model_copy(update=replacement)).row == 0
    with program.store.write(program.maker, ACT) as write:
        unplaced = {"row": None, "column": None}
        for _ in range(2):
            write.create(
                first.model_copy(update={"id": ts.new_id(), **unplaced})
            )


def test_a_place_held_twice_within_one_list_of_plants_stores_none_of_it(
    program: Program,
) -> None:
    orchard, (first, _) = _planted(program)
    new = [
        first.model_copy(
            update={"id": ts.new_id(), "row": row, "column": column}
        )
        for row, column in ((None, None), (7, 1), (8, 1), (7, 1))
    ]

    with (
        pytest.raises(ts.ClaimedError) as refused,
        program.store.write(program.maker, ACT) as write,
    ):
        write.create_all(new)

    assert refused.value.holder == ts.thing_of(new[1])
    with program.store.read() as read:
        assert read.count(ts.Plant, orchard=orchard.id) == 2


def _item(dataset: ts.Dataset, *paths: str) -> ts.Item:
    files = tuple(ts.ItemFile(path=path, sha256="a" * 64) for path in paths)
    return ts.Item(dataset=dataset.id, kind="photograph", files=files)


def test_each_other_claim_is_refused_naming_its_holder_and_a_like_one_is_not(
    program: Program,
) -> None:
    """One orchard's date, one sign-in, one folder, and one file of a dataset, each held once."""
    orchard = program.create(ts.Orchard(name="O"))
    place = ts.Place(root="drive", path="a")
    datasets = [
        program.create(ts.Dataset(name="D", place=place)),
        program.create(
            ts.Dataset(name="E", place=ts.Place(root="other", path="a"))
        ),
    ]
    dated = {"date": "2026-05-04", "date_from_metadata": True}
    pairs = [
        (
            ts.Capture(**dated, orchard=orchard.id),
            ts.Capture(**dated, orchard=orchard.id),
            ts.Capture(**dated),
        ),
        (
            ts.Person(name="Bo", sign_in="bo", active=True),
            ts.Person(name="Cy", sign_in="bo", active=True),
            ts.Person(name="Bo", active=True),
        ),
        (
            _item(datasets[0], "1.jpg", "2.jpg"),
            _item(datasets[0], "3.jpg", "2.jpg"),
            _item(datasets[1], "1.jpg", "2.jpg"),
        ),
    ]
    for held, claiming, like in pairs:
        program.create(held)
        with pytest.raises(ts.ClaimedError) as refused:
            program.create(claiming)
        assert refused.value.holder == ts.thing_of(held)
        program.create(like)
    with pytest.raises(ts.ClaimedError) as refused:
        program.create(ts.Dataset(name="Again", place=place))
    assert refused.value.holder == ts.thing_of(datasets[0])


def test_an_item_moves_to_another_dataset_with_its_files(
    program: Program,
) -> None:
    one, two = (
        program.create(
            ts.Dataset(name=n, place=ts.Place(root="drive", path=n))
        )
        for n in ("one", "two")
    )
    item = program.create(_item(one, "a.jpg"))

    moved = program.save(item, dataset=two.id)

    with program.store.read() as read:
        assert read.read(ts.Item, item.id) == moved
        assert read.find(ts.Item, files=item.files[0]) == [moved]
    program.create(_item(one, "a.jpg"))


# ── removing and putting back ───────────────────────────────────────────────────


def test_a_removal_says_what_goes_along_and_what_uses_it_and_is_put_back(
    program: Program,
) -> None:
    orchard, plants = _planted(program)
    view = program.create(
        ts.SavedView(name="V", picks=(ts.thing_of(orchard),))
    )
    capture = program.create(ts.Capture(orchard=orchard.id))
    sample = program.create(
        ts.Sample(collected_on="2026-09-01", plant=plants[0].id)
    )
    thing = ts.thing_of(orchard)
    with program.store.read() as read:
        listed = read.removal_list(thing)
        before = [read.read(type(r), r.id) for r in (orchard, *plants)]

    assert set(listed.with_it) == {ts.thing_of(p) for p in plants}
    assert set(listed.used_by) == {
        ts.thing_of(r) for r in (view, capture, sample)
    }

    with program.store.write(program.maker, "remove") as write:
        removal = write.remove(listed, " sold ")

    assert (removal.thing, removal.reason) == (thing, "sold")
    with program.store.read() as read:
        assert read.find(ts.Orchard) == [] == read.find(ts.Plant)
        assert read.count(ts.Plant) == 0
        assert read.removed(ts.Plant) == {p.id for p in plants}
        assert read.removal_of(ts.thing_of(plants[0])) == removal
        assert before == [read.read(type(r), r.id) for r in (orchard, *plants)]
        assert read.find(ts.Sample) == [sample]

    back = program.put_back(removal)

    assert (back.put_back, back.revision) == (True, 2)
    with program.store.read() as read:
        assert read.find(ts.Orchard) == [orchard]
        assert read.find(ts.Plant) == plants
        assert read.removal_of(thing) is None
    lines = _lines(program, about=ts.thing_of(removal))
    assert [line.act for line in lines] == ["put_back", "remove"]


def test_a_removal_whose_list_changed_since_it_was_confirmed_removes_nothing(
    program: Program,
) -> None:
    """A plant added, and then a use added, each changes the list, which the refusal carries."""
    orchard, plants = _planted(program)
    thing = ts.thing_of(orchard)
    with program.store.read() as read:
        shown = read.removal_list(thing)
    added = [
        plants[0].model_copy(update={"id": ts.new_id(), "row": 9}),
        ts.Capture(orchard=orchard.id),
    ]

    for record in added:
        program.create(record)
        with (
            pytest.raises(ts.ConfirmationChangedError) as refused,
            program.store.write(program.maker, "remove") as write,
        ):
            write.remove(shown, None)
        shown = refused.value.now
        assert ts.thing_of(record) in {*shown.with_it, *shown.used_by}
        with program.store.read() as read:
            assert read.count(ts.Orchard) == 1
            assert read.count(ts.Removal) == 0

    with program.store.write(program.maker, "remove") as write:
        write.remove(shown, None)


def test_a_write_to_a_removed_thing_or_under_a_removed_parent_is_refused(
    program: Program,
) -> None:
    orchard, (first, _) = _planted(program)
    other, _ = _planted(program, 0)
    movable = program.create(
        first.model_copy(
            update={"id": ts.new_id(), "orchard": other.id, "row": 5}
        )
    )
    removal = program.remove(orchard)
    new = first.model_copy(update={"id": ts.new_id(), "row": 6})

    for write in (
        lambda: program.save(orchard, name="New"),
        lambda: program.save(first, name="New"),
        lambda: program.save(first, orchard=other.id),
        lambda: program.save(movable, orchard=orchard.id),
        lambda: program.create(new),
        lambda: program.remove(orchard),
        lambda: program.remove(first),
    ):
        with pytest.raises(ts.RemovedError):
            write()

    program.put_back(removal)
    assert program.save(movable, orchard=orchard.id).revision == 2
    program.create(new)


def test_a_removed_thing_keeps_its_claims_and_the_refusal_says_it_is_removed(
    program: Program,
) -> None:
    _, (first, _) = _planted(program)
    program.remove(first)

    with pytest.raises(ts.ClaimedError, match="can be put back") as refused:
        program.create(first.model_copy(update={"id": ts.new_id()}))

    assert refused.value.removed
    assert refused.value.holder == ts.thing_of(first)


def test_a_thing_removed_before_its_parent_stays_removed_when_that_is_put_back(
    program: Program,
) -> None:
    orchard, (first, second) = _planted(program)
    own = program.remove(first)
    with_orchard = program.remove(orchard)
    assert with_orchard.with_it == (ts.thing_of(second),)

    with pytest.raises(ts.RemovedError, match="'Orchard'"):
        program.put_back(own)
    program.put_back(with_orchard)

    with program.store.read() as read:
        assert read.find(ts.Plant) == [second]
    program.put_back(own)
    with pytest.raises(ts.SavedSinceError, match="'Ann' saved the removal"):
        program.put_back(own)


def test_a_reference_to_a_removed_thing_is_read_through(
    program: Program,
) -> None:
    farm = program.create(ts.Farm(name="Farm"))
    orchard = program.create(ts.Orchard(name="O", farm=farm.id))

    program.remove(farm)

    assert program.save(orchard, name="P").farm == farm.id
    with program.store.read() as read:
        assert read.read(ts.Farm, farm.id) == farm
        assert read.removed(ts.Farm) == {farm.id}


def test_a_tier_goes_with_its_assignments(program: Program) -> None:
    bo = program.someone("Bo", "add")
    with program.store.read() as read:
        (tier,) = read.find(ts.Tier, acts="add")
        (assignment,) = read.find(ts.Assignment, person=bo.person)

    removal = program.remove(tier, ts.SET_TIERS_ACT)

    assert removal.with_it == (ts.thing_of(assignment),)
    with (
        pytest.raises(ts.NotAllowedError),
        program.store.write(bo, "add") as write,
    ):
        write.create(ts.Farm(name="F"))


def test_the_act_that_sets_tiers_changes_people_tiers_and_assignments_alone(
    program: Program,
) -> None:
    farm = program.create(ts.Farm(name="North"))
    cy = program.someone("Cy", ts.SET_TIERS_ACT)

    with (
        pytest.raises(ts.TransactionMisuseError, match="'farm'"),
        program.store.write(cy, ts.SET_TIERS_ACT) as write,
    ):
        write.create(ts.Farm(name="South"))
    with (
        pytest.raises(ts.TransactionMisuseError, match="'farm'"),
        program.store.write(cy, ts.SET_TIERS_ACT) as write,
    ):
        write.remove(write.removal_list(ts.thing_of(farm)), None)
    with program.store.write(cy, ts.SET_TIERS_ACT) as write:
        dee = write.create(ts.Person(name="Dee", active=True))
        tier = write.create(
            ts.Tier(name="Adds", every_act=False, acts=("add",))
        )
        assignment = write.create(
            ts.Assignment(person=dee.id, tier=tier.id, everywhere=True)
        )
        removal = write.remove(
            write.removal_list(ts.thing_of(assignment)), None
        )
        write.put_back(removal.id)

    with program.store.read() as read:
        assert [one.name for one in read.find(ts.Farm)] == ["North"]
        assert read.read(ts.Person, dee.id).name == "Dee"
        assert read.read(ts.Assignment, assignment.id).tier == tier.id


# ── what an act needs ───────────────────────────────────────────────────────────


def _do(
    program: Program,
    maker: ts.Maker,
    change: Callable[[ts.Writing], object],
    act: str = ACT,
) -> object:
    with program.store.write(maker, act) as write:
        return change(write)


def test_a_tier_refuses_an_act_it_does_not_list(program: Program) -> None:
    bo = program.someone("Bo", "add")

    with pytest.raises(ts.NotAllowedError, match="'edit'.*'Bo'"):
        _do(program, bo, lambda w: w.create(ts.Farm(name="F")), "edit")
    with program.store.read() as read:
        assert read.count(ts.Farm) == 0

    _do(program, bo, lambda w: w.create(ts.Farm(name="F")), "add")


def test_a_save_of_what_is_not_there_names_it_by_its_id_to_a_person_with_a_scope(
    program: Program,
) -> None:
    """A farm that is not there lies in no scope, and a view that is not there is no one's."""
    farm = program.create(ts.Farm(name="Farm"))
    bo = program.someone("Bo", ACT, scope=(ts.thing_of(farm),))
    missing = ts.Farm(name="Missing")
    view = ts.SavedView(name="Missing")

    with pytest.raises(ts.NotAllowedError, match=f"the farm {missing.id}"):
        _do(program, bo, lambda w: w.save(missing))
    with pytest.raises(ts.NotFoundError, match=f"no saved_view .* {view.id}"):
        _do(program, bo, lambda w: w.save(view))

    _do(program, bo, lambda w: w.save(farm.model_copy(update={"name": "F"})))


def test_a_tier_refuses_an_act_outside_its_scope_and_allows_it_inside(
    program: Program,
) -> None:
    """The scope is a farm: what is on it may be changed, and nothing enters or leaves it."""
    farm = program.create(ts.Farm(name="Farm"))
    inside, outside = (
        program.create(ts.Orchard(name=name, farm=on))
        for name, on in (("In", farm.id), ("Out", None))
    )
    crop = program.create(ts.Crop(name="Crop"))
    planted, other = (
        program.create(
            ts.Plant(name="P", orchard=o.id, row=1, column=1, crop=crop.id)
        )
        for o in (inside, outside)
    )
    bo = program.someone("Bo", ACT, scope=(ts.thing_of(farm),))
    new = {"id": ts.new_id(), "row": 2}

    refused: list[Callable[[ts.Writing], object]] = [
        lambda w: w.save(other.model_copy(update={"name": "Q"})),
        lambda w: w.create(other.model_copy(update=new)),
        lambda w: w.save(planted.model_copy(update={"orchard": outside.id})),
        lambda w: w.save(
            other.model_copy(update={"orchard": inside.id, "row": 3})
        ),
        lambda w: w.save(inside.model_copy(update={"farm": None})),
        lambda w: w.remove(w.removal_list(ts.thing_of(outside)), None),
        lambda w: w.create(ts.Farm(name="New")),
        lambda w: w.create(ts.Capture()),
    ]
    for change in refused:
        with pytest.raises(ts.NotAllowedError):
            _do(program, bo, change)

    allowed: list[Callable[[ts.Writing], object]] = [
        lambda w: w.save(planted.model_copy(update={"name": "Q"})),
        lambda w: w.create(planted.model_copy(update=new)),
        lambda w: w.create(ts.Capture(orchard=inside.id)),
        lambda w: w.save(farm.model_copy(update={"name": "Renamed"})),
        lambda w: w.create(ts.Orchard(name="New", farm=farm.id)),
    ]
    for change in allowed:
        _do(program, bo, change)
    removal = _do(
        program,
        bo,
        lambda w: w.remove(w.removal_list(ts.thing_of(inside)), None),
    )
    assert isinstance(removal, ts.Removal)
    assert len(removal.with_it) == 2
    _do(program, bo, lambda w: w.put_back(removal.id))


def test_a_scope_of_a_crop_holds_its_plants_and_accessions_and_no_new_one(
    program: Program,
) -> None:
    """A pedigree does not bring an accession of another crop into the scope."""
    orchard = program.create(ts.Orchard(name="O"))
    crop, other = (program.create(ts.Crop(name=n)) for n in ("C", "D"))
    accession = program.create(ts.Accession(name="A", crop=crop.id))
    hybrid = program.create(
        ts.Accession(name="H", crop=other.id, seed_parent=accession.id)
    )
    bo = program.someone("Bo", ACT, scope=(ts.thing_of(crop),))

    _do(
        program,
        bo,
        lambda w: w.save(accession.model_copy(update={"name": "B"})),
    )
    _do(
        program,
        bo,
        lambda w: w.create(
            ts.Plant(name="P", orchard=orchard.id, accession=accession.id)
        ),
    )
    for change in (
        lambda w: w.save(hybrid.model_copy(update={"name": "B"})),
        lambda w: w.create(ts.Accession(name="New", crop=crop.id)),
        lambda w: w.create(
            ts.Plant(name="P", orchard=orchard.id, crop=other.id)
        ),
    ):
        with pytest.raises(ts.NotAllowedError):
            _do(program, bo, change)


def test_a_scope_of_a_crop_moves_a_plant_only_between_orchards_it_holds(
    program: Program,
) -> None:
    """The plant reaches the crop before and after the move, and that holds neither orchard."""
    north, south = (
        program.create(ts.Orchard(name=n)) for n in ("North", "South")
    )
    crop = program.create(ts.Crop(name="C"))
    plant = program.create(
        ts.Plant(name="P", orchard=north.id, row=1, column=1, crop=crop.id)
    )
    moved = plant.model_copy(update={"orchard": south.id})
    bo = program.someone("Bo", ACT, scope=(ts.thing_of(crop),))
    cy = program.someone(
        "Cy", ACT, scope=(ts.thing_of(crop), ts.thing_of(north))
    )

    with pytest.raises(
        ts.NotAllowedError,
        match="'Bo' covers the orchard 'North', which the plant 'P' leaves",
    ):
        _do(program, bo, lambda w: w.save(moved))
    with pytest.raises(
        ts.NotAllowedError,
        match="'Cy' covers the orchard 'South', which the plant 'P' enters",
    ):
        _do(program, cy, lambda w: w.save(moved))
    with program.store.read() as read:
        assert read.read(ts.Plant, plant.id) == plant

    renamed = _do(
        program, bo, lambda w: w.save(plant.model_copy(update={"name": "Q"}))
    )
    assert isinstance(renamed, ts.Plant)
    _do(
        program,
        bo,
        lambda w: w.create(
            ts.Plant(name="New", orchard=south.id, crop=crop.id)
        ),
    )
    both = program.someone(
        "Di",
        ACT,
        scope=(ts.thing_of(crop), ts.thing_of(north), ts.thing_of(south)),
    )
    _do(
        program,
        both,
        lambda w: w.save(renamed.model_copy(update={"orchard": south.id})),
    )


def test_a_save_from_a_copy_another_moved_since_is_refused_as_saved_since(
    program: Program,
) -> None:
    """The copy read in North is refused as stale, never as a move back, and a new read saves."""
    north, south = (
        program.create(ts.Orchard(name=n)) for n in ("North", "South")
    )
    crop = program.create(ts.Crop(name="C"))
    plant = program.create(
        ts.Plant(name="P", orchard=north.id, row=1, column=1, crop=crop.id)
    )
    bo = program.someone(
        "Bo", ACT, scope=(ts.thing_of(crop), ts.thing_of(north))
    )
    program.save(plant, orchard=south.id)

    with pytest.raises(ts.SavedSinceError):
        _do(
            program,
            bo,
            lambda w: w.save(plant.model_copy(update={"name": "Q"})),
        )

    with program.store.read() as read:
        again = read.read(ts.Plant, plant.id)
    renamed = _do(
        program, bo, lambda w: w.save(again.model_copy(update={"name": "Q"}))
    )
    assert isinstance(renamed, ts.Plant)
    assert (renamed.name, renamed.orchard) == ("Q", south.id)


def test_a_move_needs_the_place_left_and_the_place_entered_and_no_place_needs_nothing(
    program: Program,
) -> None:
    """Each end that is a place is reached from the place itself, and no farm needs nothing."""
    farm, other = (program.create(ts.Farm(name=n)) for n in ("Farm", "Other"))
    east, west = (
        program.create(ts.Orchard(name=n, farm=farm.id))
        for n in ("East", "West")
    )
    loose = program.create(ts.Orchard(name="Loose"))
    crop = program.create(ts.Crop(name="C"))
    plant = program.create(
        ts.Plant(name="P", orchard=east.id, row=1, column=1, crop=crop.id)
    )
    capture = program.create(ts.Capture(orchard=east.id))
    of_orchards = program.someone(
        "Cy", ACT, scope=(ts.thing_of(east), ts.thing_of(loose))
    )
    with_farm = program.someone(
        "Di",
        ACT,
        scope=(ts.thing_of(east), ts.thing_of(loose), ts.thing_of(farm)),
    )
    on_farm = program.someone("Bo", ACT, scope=(ts.thing_of(farm),))

    refused: list[tuple[ts.Maker, ts.Record, str]] = [
        (
            of_orchards,
            east.model_copy(update={"farm": other.id}),
            "'Cy' covers the farm 'Farm', which the orchard 'East' leaves",
        ),
        (
            with_farm,
            east.model_copy(update={"farm": other.id}),
            "'Di' covers the farm 'Other', which the orchard 'East' enters",
        ),
        (
            of_orchards,
            east.model_copy(update={"farm": None}),
            "'Cy' covers the farm 'Farm', which the orchard 'East' leaves",
        ),
        (
            of_orchards,
            loose.model_copy(update={"farm": farm.id}),
            "'Cy' covers the farm 'Farm', which the orchard 'Loose' enters",
        ),
        (
            on_farm,
            capture.model_copy(update={"orchard": loose.id}),
            "'Bo' covers it for the capture",
        ),
    ]
    for maker, record, words in refused:
        with pytest.raises(ts.NotAllowedError, match=words):
            _do(program, maker, lambda w, r=record: w.save(r))

    _do(
        program,
        on_farm,
        lambda w: w.save(plant.model_copy(update={"orchard": west.id})),
    )
    _do(
        program,
        on_farm,
        lambda w: w.save(capture.model_copy(update={"orchard": west.id})),
    )
    _do(
        program,
        program.someone(
            "Ed",
            ACT,
            scope=(ts.thing_of(east), ts.thing_of(farm), ts.thing_of(other)),
        ),
        lambda w: w.save(east.model_copy(update={"farm": other.id})),
    )
    placed = _do(
        program,
        with_farm,
        lambda w: w.save(loose.model_copy(update={"farm": farm.id})),
    )
    assert isinstance(placed, ts.Orchard)
    _do(
        program,
        with_farm,
        lambda w: w.save(placed.model_copy(update={"farm": None})),
    )
    with program.store.read() as read:
        moved = read.read(ts.Orchard, east.id)
    _do(
        program,
        program.maker,
        lambda w: w.save(moved.model_copy(update={"farm": None})),
    )


def test_one_s_own_window_and_views_need_no_act_and_another_s_do(
    program: Program,
) -> None:
    crop = program.create(ts.Crop(name="C"))
    view = program.create(ts.SavedView(name="Ann's"))
    bo = program.someone("Bo")
    agent = ts.Maker.the_agent(bo.person, "codex", "s1")
    home = {"home_view": (ts.thing_of(crop),)}
    with program.store.read() as read:
        own = read.read(ts.Window, bo.person)
        anns = read.read(ts.Window, program.person.id)

    _do(program, bo, lambda w: w.save(own.model_copy(update=home)))
    mine = _do(program, agent, lambda w: w.create(ts.SavedView(name="Bo's")))
    assert isinstance(mine, ts.SavedView)
    _do(program, bo, lambda w: w.save(mine.model_copy(update={"name": "M"})))
    _do(
        program,
        bo,
        lambda w: w.remove(w.removal_list(ts.thing_of(mine)), None),
    )

    for change in (
        lambda w: w.save(anns.model_copy(update=home)),
        lambda w: w.save(view.model_copy(update={"name": "B"})),
        lambda w: w.remove(w.removal_list(ts.thing_of(view)), None),
        lambda w: w.create(ts.Farm(name="F")),
    ):
        with pytest.raises(ts.NotAllowedError):
            _do(program, bo, change)


def test_a_person_who_is_not_active_and_the_agent_working_for_them_write_nothing(
    program: Program,
) -> None:
    bo = program.someone("Bo", ACT)
    agent = ts.Maker.the_agent(bo.person, "codex", "s1")
    _do(program, agent, lambda w: w.create(ts.Farm(name="F")))
    with program.store.read() as read:
        person = read.read(ts.Person, bo.person)

    program.save(person, active=False)

    for maker in (bo, agent):
        with pytest.raises(ts.NotAllowedError, match="not active"):
            _do(program, maker, lambda w: w.event("window opened"))


def test_the_application_adds_events_and_changes_no_record(
    program: Program,
) -> None:
    with pytest.raises(ts.NotAllowedError, match="the application"):
        _do(program, ts.APPLICATION, lambda w: w.create(ts.Farm(name="F")))

    _do(program, ts.APPLICATION, lambda w: w.event("backup made"))

    assert _lines(program)[0].name == "backup made"


def _tier(*_args: object) -> ts.Tier:
    return ts.Tier(name="Pickers", every_act=False, acts=("add",))


def _assignment(program: Program) -> ts.Assignment:
    tier = program.create(_tier(), ts.SET_TIERS_ACT)
    return ts.Assignment(
        person=program.person.id, tier=tier.id, everywhere=False
    )


@pytest.mark.parametrize("new", [_tier, _assignment])
@pytest.mark.parametrize("way", ["create", "save", "remove", "put_back"])
def test_a_tier_and_an_assignment_are_changed_under_the_act_that_sets_tiers_alone(
    program: Program,
    new: Callable[[Program], ts.Tier | ts.Assignment],
    way: str,
) -> None:
    """Under another act each way is refused, to a person who may do everything everywhere too."""
    record = new(program)
    if way != "create":
        record = program.create(record, ts.SET_TIERS_ACT)
    removal = (
        program.remove(record, ts.SET_TIERS_ACT) if way == "put_back" else None
    )
    changed: dict[str, object] = (
        {"name": "Others"}
        if isinstance(record, ts.Tier)
        else {"everywhere": True}
    )

    def change(write: ts.Writing) -> object:
        if way == "create":
            return write.create(record)
        if way == "save":
            return write.save(record.model_copy(update=changed))
        if way == "remove":
            return write.remove(write.removal_list(ts.thing_of(record)), None)
        assert removal is not None
        return write.put_back(removal.id)

    before = _lines(program)
    with pytest.raises(ts.TransactionMisuseError, match="'set_tiers' alone"):
        _do(program, program.maker, change, "edit")
    assert _lines(program) == before

    _do(program, program.maker, change, ts.SET_TIERS_ACT)
    assert len(_lines(program)) == len(before) + 1


def test_every_write_a_door_is_offered_asks_the_maker_s_tiers(
    program: Program,
) -> None:
    """A person with no tier is refused by each; an event and the maker change no record."""
    farm = program.create(ts.Farm(name="Farm"))
    removal = program.remove(program.create(ts.Farm(name="Gone")))
    new = ts.Farm(name="New")
    ways: dict[str, Callable[[ts.Writing], object]] = {
        "create": lambda w: w.create(new),
        "create_all": lambda w: w.create_all([new]),
        "save": lambda w: w.save(farm.model_copy(update={"name": "F"})),
        "remove": lambda w: w.remove(w.removal_list(ts.thing_of(farm)), None),
        "put_back": lambda w: w.put_back(removal.id),
    }
    offered = {
        name
        for name in set(dir(ts.Writing)) - set(dir(ts.Reading))
        if not name.startswith("_")
    }
    assert offered == {*ways, "event", "maker"}

    bo = program.someone("Bo")
    for way in ways.values():
        with pytest.raises(ts.NotAllowedError):
            _do(program, bo, way)


def test_the_last_active_person_able_to_set_tiers_stays_able(
    program: Program,
) -> None:
    """The last one is left active, assigned and with their tier, until another is able."""
    program.someone("Bo", ACT)
    program.someone(
        "Cy",
        ts.SET_TIERS_ACT,
        scope=(ts.thing_of(program.create(ts.Farm(name="F"))),),
    )
    with program.store.read() as read:
        person = read.read(ts.Person, program.person.id)
        (assignment,) = read.find(ts.Assignment, person=person.id)
        tier = read.read(ts.Tier, assignment.tier)

    changes = [
        lambda: program.save(person, active=False),
        lambda: program.save(assignment, ts.SET_TIERS_ACT, everywhere=False),
        lambda: program.save(tier, ts.SET_TIERS_ACT, every_act=False),
        lambda: program.remove(assignment, ts.SET_TIERS_ACT),
        lambda: program.remove(tier, ts.SET_TIERS_ACT),
    ]
    for change in changes:
        with pytest.raises(ts.LastTierSetterError):
            change()
    assert program.save(
        tier, ts.SET_TIERS_ACT, every_act=False, acts=(ts.SET_TIERS_ACT,)
    )

    program.someone("Di", ts.SET_TIERS_ACT)
    _do(
        program,
        program.maker,
        lambda w: w.save(person.model_copy(update={"active": False})),
        ts.SET_TIERS_ACT,
    )


# ── History ─────────────────────────────────────────────────────────────────────


def test_a_change_and_its_line_of_history_land_together_or_not_at_all(
    program: Program,
) -> None:
    before = _lines(program)

    def failing_door() -> None:
        with program.store.write(program.maker, ACT) as write:
            write.create(ts.Farm(name="Farm"))
            assert write.count(ts.Farm) == 1
            raise RuntimeError("the door failed")

    with pytest.raises(RuntimeError, match="the door failed"):
        failing_door()

    with program.store.read() as read:
        assert read.count(ts.Farm) == 0
    assert _lines(program) == before

    farm = program.create(ts.Farm(name="Farm"))
    (line,) = _lines(program, about=ts.thing_of(farm))
    assert (line.revision, line.act, line.maker) == (1, ACT, program.maker)


def test_a_refusal_the_caller_catches_leaves_nothing_of_the_refused_change(
    program: Program,
) -> None:
    """The item is refused for its second file, and neither it nor its first file is stored."""
    place = ts.Place(root="drive", path="a")
    dataset = program.create(ts.Dataset(name="D", place=place))
    program.create(_item(dataset, "taken.jpg"))

    with program.store.write(program.maker, ACT) as write:
        with pytest.raises(ts.ClaimedError):
            write.create(_item(dataset, "free.jpg", "taken.jpg"))
        farm = write.create(ts.Farm(name="Farm"))

    with program.store.read() as read:
        assert read.count(ts.Item) == 1
        assert read.find(ts.Farm) == [farm]
    program.create(_item(dataset, "free.jpg"))


def test_a_process_killed_in_a_write_leaves_neither_the_record_nor_its_line(
    program: Program, tmp_path: Path
) -> None:
    before = _lines(program)
    ready = tmp_path / "ready"
    holder = spawn("hold-write", program.folder, program.person.id, ready)
    try:
        wait_for(ready, timeout_s=60)
    finally:
        holder.kill()
        holder.wait(30)

    with program.store.read() as read:
        assert read.count(ts.Farm) == 0
    assert _lines(program) == before
    program.create(ts.Farm(name="Farm"))


def test_history_is_read_by_thing_by_person_by_event_and_by_page(
    program: Program,
) -> None:
    """A page's end stays true while lines are added, in both directions."""
    farm = program.create(ts.Farm(name="Farm"))
    thing = ts.thing_of(farm)
    bo = program.someone("Bo", ACT)
    agent = ts.Maker.the_agent(bo.person, "codex", "s1")
    _do(
        program,
        agent,
        lambda w: w.event("seen", about=[thing], carries={"n": 1}),
    )
    _do(
        program,
        agent,
        lambda w: w.save(farm.model_copy(update={"name": "G"})),
    )

    saved, seen, made = _lines(program, about=thing)
    assert (made.line, seen.line, saved.line) == ("change", "event", "change")
    assert (seen.name, seen.about, seen.carries) == (
        "seen",
        (thing,),
        {"n": 1},
    )
    assert _lines(program, person=bo.person) == (saved, seen)
    assert _lines(program, events=["seen", "other"]) == (seen,)
    with program.store.read() as read:
        assert read.first_change(thing) == made
        assert read.last_change(thing) == saved
        newest = read.history(limit=2)
    everything = _lines(program)
    assert newest.lines == everything[:2]
    _do(program, bo, lambda w: w.event("later"))
    with program.store.read() as read:
        older = read.history(limit=2, before=newest.ended_at)
        newer = read.history(limit=2, after=newest.lines[0].id)
        none = read.history(limit=2, after=newer.ended_at)
    assert older.lines == everything[2:4]
    assert [line.name for line in newer.lines] == ["later"]
    assert (none.lines, none.ended_at) == ((), newer.ended_at)


# ── what is in view ─────────────────────────────────────────────────────────────


def test_what_is_in_view_is_counted_by_orchard_and_year_under_the_picks(
    program: Program,
) -> None:
    """The picks of one ladder add up and the ladders narrow each other."""
    farm = program.create(ts.Farm(name="Farm"))
    north = program.create(ts.Orchard(name="N", farm=farm.id))
    south = program.create(ts.Orchard(name="S"))
    crop, other = (program.create(ts.Crop(name=n)) for n in ("C", "D"))
    accession = program.create(ts.Accession(name="A", crop=crop.id))
    plants = [
        program.create(ts.Plant(name="1", orchard=north.id, crop=other.id)),
        program.create(
            ts.Plant(name="2", orchard=north.id, accession=accession.id)
        ),
        program.create(ts.Plant(name="3", orchard=south.id, crop=other.id)),
    ]
    gone = program.create(ts.Plant(name="4", orchard=south.id, crop=crop.id))
    program.remove(gone)
    dated = {"date_from_metadata": True}
    captures = [
        program.create(ts.Capture(date=day, orchard=orchard, **dated))
        for day, orchard in (
            ("2025-05-01", north.id),
            ("2026-05-01", north.id),
            ("2026-05-01", south.id),
        )
    ]
    undated = program.create(ts.Capture())
    sample = program.create(
        ts.Sample(collected_on="2024-09-01", plant=plants[2].id)
    )
    dataset = program.create(
        ts.Dataset(name="D", place=ts.Place(root="drive", path="a"))
    )
    matched = [
        {"capture": captures[1].id},
        {"capture": captures[2].id},
        {"capture": undated.id},
        {"sample": sample.id},
        {},
    ]
    for number, to in enumerate(matched):
        item = _item(dataset, f"{number}.jpg")
        program.create(item.model_copy(update=to))

    def seen(*picks: ts.Pick) -> dict[tuple[str, str | None, int | None], int]:
        names = {north.id: "N", south.id: "S", None: None}
        with program.store.read() as read:
            return {
                (c.kind, names[c.orchard], c.year): c.count
                for c in read.counts_in_view(picks)
            }

    everything = {
        ("plant", "N", None): 2,
        ("plant", "S", None): 1,
        ("capture", "N", 2025): 1,
        ("capture", "N", 2026): 1,
        ("capture", "S", 2026): 1,
        ("capture", None, None): 1,
        ("sample", "S", 2024): 1,
        ("item", "N", 2026): 1,
        ("item", "S", 2026): 1,
        ("item", "S", 2024): 1,
        ("item", None, None): 2,
    }
    in_north = {k: n for k, n in everything.items() if k[1] == "N"}
    in_south = {k: n for k, n in everything.items() if k[1] == "S"}
    year = ts.YearPick(number=2026)

    assert seen() == everything
    assert seen(ts.thing_of(north)) == in_north == seen(ts.thing_of(farm))
    assert seen(ts.thing_of(farm), ts.thing_of(south)) == in_north | in_south
    assert seen(ts.thing_of(crop)) == in_north | {("plant", "N", None): 1}
    assert seen(ts.thing_of(accession)) == {("plant", "N", None): 1}
    assert seen(ts.thing_of(plants[2])) == {
        ("plant", "S", None): 1,
        ("sample", "S", 2024): 1,
        ("item", "S", 2024): 1,
    }
    assert seen(year) == {k: n for k, n in everything.items() if k[2] == 2026}
    assert seen(year, ts.thing_of(captures[0])) == {
        k: n for k, n in everything.items() if k[2] in {2025, 2026}
    }
    assert seen(year, ts.thing_of(north)) == {
        ("capture", "N", 2026): 1,
        ("item", "N", 2026): 1,
    }


def test_records_are_found_and_counted_by_any_field_and_by_an_entry(
    program: Program,
) -> None:
    orchard, plants = _planted(program, 3)
    crop = plants[0].crop
    accession = program.create(
        ts.Accession(name="A", crop=crop, synonyms=("Alias",))
    )
    view = program.create(
        ts.SavedView(
            name="V", picks=(ts.YearPick(number=2026), ts.thing_of(orchard))
        )
    )
    with program.store.read() as read:
        assert read.find(ts.Plant, orchard=orchard.id, row=1) == [plants[1]]
        assert read.count(ts.Plant, accession=None, crop=crop) == 3
        assert read.find(ts.Accession, synonyms="Alias") == [accession]
        assert read.find(ts.Accession, synonyms="Other") == []
        for pick in view.picks:
            assert read.find(ts.SavedView, picks=pick) == [view]
        assert read.used_by(ts.Thing(kind="crop", id=crop)) == tuple(
            ts.thing_of(r)
            for r in (accession, *sorted(plants, key=lambda p: p.id))
        )


# ── processes, the lock and a store that goes away ──────────────────────────────


def test_two_processes_write_at_once_and_neither_loses_a_write(
    program: Program,
) -> None:
    """Each write reads how many farms there are first, so one lost would repeat a name."""
    writers = [
        spawn("add-farms", program.folder, program.person.id, 40)
        for _ in range(2)
    ]
    for _ in range(40):
        with program.store.write(program.maker, "add") as write:
            write.create(ts.Farm(name=f"Farm {write.count(ts.Farm) + 1}"))
    assert [writer.wait(120) for writer in writers] == [0, 0]

    with program.store.read() as read:
        names = [farm.name for farm in read.find(ts.Farm)]
    assert names == [f"Farm {n}" for n in range(1, 121)]
    made = [x for x in _lines(program) if x.act == "add"]
    assert len(made) == 120


def test_a_read_holds_one_moment_while_another_thread_writes(
    program: Program,
) -> None:
    with program.store.read() as read:
        assert read.count(ts.Farm) == 0
        writer = threading.Thread(
            target=lambda: program.create(ts.Farm(name="F"))
        )
        writer.start()
        writer.join(30)
        assert not writer.is_alive()
        assert read.count(ts.Farm) == 0
    with program.store.read() as read:
        assert read.count(ts.Farm) == 1


def test_a_write_inside_a_write_is_refused_at_once(program: Program) -> None:
    with program.store.write(program.maker, ACT) as write:
        with (
            pytest.raises(ts.TransactionMisuseError),
            program.store.write(program.maker, ACT),
        ):
            pass
        write.create(ts.Farm(name="F"))
    program.create(ts.Farm(name="G"))


def test_a_write_that_waited_too_long_says_to_try_again(
    program: Program, tmp_path: Path
) -> None:
    ready = tmp_path / "ready"
    short = ts.InstitutionStore(program.folder, lock_timeout_s=0.2)
    holder = spawn("hold-write", program.folder, program.person.id, ready)
    try:
        wait_for(ready, timeout_s=60)
        with (
            pytest.raises(ts.SavingElsewhereError) as refused,
            short.write(program.maker, ACT),
        ):
            pass
        with short.read() as read:
            assert read.count(ts.Farm) == 0
    finally:
        holder.kill()
        holder.wait(30)

    assert str(refused.value) == (
        "Something else is saving. Nothing was changed. Try again."
    )
    with short.write(program.maker, ACT) as write:
        write.create(ts.Farm(name="F"))
    short.close()


def test_a_second_application_over_one_folder_is_refused_until_the_first_dies(
    program: Program, tmp_path: Path
) -> None:
    ready = tmp_path / "ready"
    first = spawn("run-application", program.folder, ready)
    try:
        wait_for(ready, timeout_s=60)
        with (
            pytest.raises(ts.AlreadyRunningError, match="already running"),
            ts.application_lock(program.folder),
        ):
            pass
        program.create(ts.Farm(name="A run writes meanwhile"))
    finally:
        first.kill()
        first.wait(30)

    with ts.application_lock(program.folder):
        with (
            pytest.raises(ts.AlreadyRunningError),
            ts.application_lock(program.folder),
        ):
            pass
    with ts.application_lock(program.folder):
        pass


def test_a_store_whose_file_went_away_stays_refused_once_it_is_back(
    program: Program, tmp_path: Path
) -> None:
    """This process opens it no more, and another one reads and writes what is back."""
    program.create(ts.Farm(name="Farm"))
    program.store.close()
    kept = tmp_path / "kept"
    shutil.copytree(program.folder, kept)
    database = ts.institution_database(program.folder)
    for file in ts.store_files(program.folder):
        file.unlink(missing_ok=True)

    with pytest.raises(ts.StoreLostError) as refused, program.store.read():
        pass
    assert_lost(refused.value, database)
    assert not database.exists()

    shutil.copytree(kept, program.folder, dirs_exist_ok=True)
    with pytest.raises(ts.StoreLostError) as still:
        program.create(ts.Farm(name="Another"))
    assert_lost(still.value, database)

    with pytest.raises(ts.StoreLostError):
        ts.InstitutionStore(program.folder)

    other = spawn("add-farms", program.folder, program.person.id, 1)
    assert other.wait(60) == 0
    shutil.copytree(program.folder, tmp_path / "elsewhere")
    elsewhere = ts.InstitutionStore(tmp_path / "elsewhere")
    with elsewhere.read() as read:
        assert read.count(ts.Farm) == 2
    elsewhere.close()


@pytest.mark.parametrize("gone", ["its files", "its folder"])
def test_a_store_that_went_away_is_neither_made_put_back_nor_copied_in_its_process(
    program: Program, tmp_path: Path, gone: str
) -> None:
    """Its folder is known by any spelling, and a folder never held takes a copy."""
    copy = tmp_path / "copy.db"
    program.store.copy_to(copy)
    program.store.close()
    if gone == "its folder":
        shutil.rmtree(program.folder)
    else:
        for file in ts.store_files(program.folder):
            file.unlink(missing_ok=True)
    database = ts.institution_database(program.folder)
    name = "backup put back"

    for refused in (
        lambda: named_in(program.folder),
        lambda: named_in(tmp_path / "other" / ".." / program.folder.name),
        lambda: ts.put_copy_back(copy, program.folder, event=name, carries={}),
        lambda: ts.InstitutionStore(program.folder),
        lambda: program.store.copy_to(tmp_path / "second.db"),
    ):
        with pytest.raises(ts.StoreLostError) as lost:
            refused()
        assert_lost(lost.value, database)
    assert not database.exists()
    assert not (tmp_path / "second.db").exists()

    never_held = tmp_path / "never held"
    never_held.mkdir()
    ts.put_copy_back(copy, never_held, event=name, carries={})
    ts.InstitutionStore(never_held).close()


def test_a_copy_is_put_back_again_once_the_one_before_was_cleared(
    program: Program, tmp_path: Path
) -> None:
    """A folder a copy was put in is held by no one until its store is opened."""
    copy = tmp_path / "copy.db"
    program.store.copy_to(copy)
    home = tmp_path / "back"
    home.mkdir()

    for _ in range(2):
        for file in ts.store_files(home):
            file.unlink(missing_ok=True)
        ts.put_copy_back(copy, home, event="backup put back", carries={})

    ts.InstitutionStore(home).close()


def test_a_store_whose_file_another_took_the_place_of_is_refused(
    program: Program, tmp_path: Path
) -> None:
    other = named(tmp_path / "other")
    for made in (program, other):
        made.store.close()
    for file in ts.store_files(program.folder):
        file.unlink(missing_ok=True)
        source = other.folder / file.name
        if source.exists():
            shutil.copy2(source, file)

    with (
        pytest.raises(ts.StoreLostError, match="another file is in its place"),
        program.store.read(),
    ):
        pass


# ── opening ─────────────────────────────────────────────────────────────────────


def test_a_folder_with_no_store_says_no_institution_is_named_and_makes_none(
    tmp_path: Path,
) -> None:
    with pytest.raises(ts.InstitutionNotNamedError, match="named yet"):
        ts.InstitutionStore(tmp_path)
    assert list(tmp_path.iterdir()) == []


def test_a_store_is_made_or_put_back_in_a_folder_that_is_there(
    program: Program, tmp_path: Path
) -> None:
    copy = tmp_path / "copy.db"
    program.store.copy_to(copy)
    folder = tmp_path / "not there"
    for refused in (
        lambda: named_in(folder),
        lambda: ts.put_copy_back(copy, folder, event="put back", carries={}),
    ):
        with pytest.raises(ts.DatabaseRefusedError, match="is not there"):
            refused()
    assert not folder.exists()

    folder.mkdir()
    named_in(folder).close()


def test_a_log_left_without_its_database_is_neither_opened_nor_made_over(
    program: Program, tmp_path: Path
) -> None:
    program.store.close()
    left = tmp_path / "left"
    shutil.copytree(program.folder, left)
    ts.institution_database(left).unlink()

    for refused in (ts.InstitutionStore, named_in):
        with pytest.raises(ts.DatabaseRefusedError, match="write-ahead log"):
            refused(left)


def test_a_file_that_is_no_database_is_refused_at_the_open_and_not_as_lost(
    tmp_path: Path,
) -> None:
    ts.institution_database(tmp_path).write_bytes(b"not a database" * 500)

    with pytest.raises(ts.DatabaseRefusedError, match="not a database"):
        ts.InstitutionStore(tmp_path)


def test_a_database_of_other_tables_or_another_journal_mode_is_refused(
    program: Program,
) -> None:
    program.store.close()
    database = ts.institution_database(program.folder)

    def told(statement: str) -> None:
        conn = connected_to(database)
        conn.execute(statement).fetchall()
        conn.close()

    told("create table extra (a)")
    with pytest.raises(ts.DatabaseRefusedError, match="unexpected"):
        ts.InstitutionStore(program.folder)
    told("drop table extra")
    told("pragma journal_mode = delete")
    with pytest.raises(ts.DatabaseRefusedError, match="journal mode"):
        ts.InstitutionStore(program.folder)
    told("pragma journal_mode = wal")
    ts.InstitutionStore(program.folder).close()


def test_a_folder_a_backup_is_not_all_put_back_in_is_neither_opened_nor_made(
    program: Program, tmp_path: Path
) -> None:
    program.store.close()
    mark = ts.putting_back_mark(program.folder)
    mark.touch()
    empty = tmp_path / "empty"
    empty.mkdir()
    ts.putting_back_mark(empty).touch()

    with pytest.raises(ts.BackupNotPutBackError, match="not all of it was"):
        ts.InstitutionStore(program.folder)
    with pytest.raises(ts.BackupNotPutBackError):
        named_in(empty)

    mark.unlink()
    ts.InstitutionStore(program.folder).close()


def named_in(folder: Path) -> ts.InstitutionStore:
    """Make an institution in a folder that is there."""
    return ts.InstitutionStore.make(
        folder,
        institution=ts.Institution(
            name="I",
            shows_lengths_in="m",
            shows_areas_in="ha",
            shows_positions_in=ts.CoordinateSystem(
                authority="EPSG", code="4326"
            ),
        ),
        person=ts.Person(name="Ann", active=True),
        tier=ts.Tier(name="T", every_act=True),
        act="name_institution",
    )


# ── a copy, its check and its putting back ──────────────────────────────────────


def test_a_copy_made_while_people_write_is_one_moment_and_is_put_back(
    program: Program, tmp_path: Path
) -> None:
    """It opens from a folder nothing can write to, and put back it holds one more line."""
    _planted(program, 5)
    copy = tmp_path / "backup" / "institution.db"
    copy.parent.mkdir()
    writer = spawn("add-farms", program.folder, program.person.id, 30)
    program.store.copy_to(copy)
    assert writer.wait(120) == 0

    assert [p.name for p in copy.parent.iterdir()] == ["institution.db"]
    copy.chmod(stat.S_IREAD)
    with ts.checked_copy(copy) as read:
        farms = read.count(ts.Farm)
        lines = read.history(limit=1000).lines
    assert len([x for x in lines if x.act == "add"]) == farms
    with pytest.raises(FileExistsError):
        program.store.copy_to(copy)

    home = tmp_path / "back"
    home.mkdir()
    ts.putting_back_mark(home).touch()
    ts.put_copy_back(
        copy, home, event="backup put back", carries={"backup": "b1"}
    )
    ts.putting_back_mark(home).unlink()
    assert [p.name for p in copy.parent.iterdir()] == ["institution.db"]
    copy.chmod(stat.S_IREAD | stat.S_IWRITE)

    back = Program(home, ts.InstitutionStore(home), program.person)
    event, *rest = _lines(back)
    assert (event.name, event.maker) == ("backup put back", ts.APPLICATION)
    assert tuple(rest) == lines
    with back.store.read() as read:
        assert read.count(ts.Plant) == 5
    back.create(ts.Farm(name="After"))
    back.store.close()
    with pytest.raises(ts.InstitutionNamedError):
        ts.put_copy_back(copy, home, event="backup put back", carries={})


def test_a_damaged_copy_is_refused(program: Program, tmp_path: Path) -> None:
    """Bytes that are no database, a page spoiled and a reference to nothing are each refused."""
    orchard, _ = _planted(program, 2)
    for number, damage in enumerate(("bytes", "page", "reference")):
        copy = tmp_path / f"{number}.db"
        program.store.copy_to(copy)
        with ts.checked_copy(copy) as read:
            assert read.find(ts.Orchard) == [orchard]
        if damage == "bytes":
            copy.write_bytes(b"not a database" * 500)
        elif damage == "page":
            data = bytearray(copy.read_bytes())
            at = data.index(orchard.id.encode())
            data[at - 40 : at + 40] = os.urandom(80)
            copy.write_bytes(data)
        else:
            conn = connected_to(copy)
            conn.execute("delete from orchard")
            conn.close()

        with pytest.raises(ts.DatabaseRefusedError), ts.checked_copy(copy):
            pass


def test_every_record_of_a_kind_is_read_removed_or_not(
    program: Program,
) -> None:
    orchard, plants = _planted(program)
    program.remove(plants[0])

    with program.store.read() as read:
        assert read.find(ts.Plant) == plants[1:]
        assert read.every(ts.Plant) == plants
        assert read.every(ts.Orchard) == [orchard]


def test_a_write_says_who_makes_it(program: Program) -> None:
    bo = program.someone("Bo", ACT)

    for maker in (program.maker, bo, ts.APPLICATION):
        with program.store.write(maker, ACT) as write:
            assert write.maker == maker
