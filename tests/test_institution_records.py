"""Each record of the institution against its table, and what neither of the two takes."""

from __future__ import annotations

import sqlite3
import typing
from typing import TYPE_CHECKING, NamedTuple

import pytest
from pydantic import BaseModel, ValidationError

import traitform_store as ts
from tests._institution_fixtures import Program, named
from tests._record_damage_fixtures import connected_to

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path

ID = "0" * 32
SUM = "a" * 64


@pytest.fixture
def program(tmp_path: Path) -> Iterator[Program]:
    made = named(tmp_path / "home")
    yield made
    made.store.close()


PARTS: dict[str, dict[str, dict[str, str]]] = {
    "institution": {
        "shows_positions_in": {
            "authority": "shows_positions_authority",
            "code": "shows_positions_code",
        }
    },
    "plant": {
        "retired": {"year": "retired_year", "reason": "retired_reason"},
        "position": {
            "latitude": "latitude",
            "longitude": "longitude",
            "frame": "frame",
            "epoch": "epoch",
            "found_by": "position_found_by",
        },
    },
    "dataset": {"place": {"root": "root", "path": "path"}},
}
"""The fields of a kind that hold several values, with the column of each."""


class Listed(NamedTuple):
    """Where a kind's list lies.

    ``owner`` are the columns that place an entry under its record, and ``entry`` the column of each
    field of an entry, or of a text that is one.
    """

    fields: tuple[str, ...]
    table: str
    owner: set[str]
    entry: dict[str, str]


def _picks(field: str) -> Listed:
    return Listed(
        (field,),
        "pick",
        {"owner_kind", "owner"},
        {"kind": "kind", "id": "thing", "number": "number"},
    )


LISTS = {
    "accession": Listed(
        ("synonyms",), "accession_synonym", {"accession"}, {"": "name"}
    ),
    "tier": Listed(("acts",), "tier_act", {"tier"}, {"": "act"}),
    "item": Listed(
        ("files",),
        "item_file",
        {"item", "dataset", "position"},
        {"path": "path", "sha256": "sha256"},
    ),
    "window": _picks("home_view"),
    "assignment": _picks("scope"),
    "saved_view": _picks("picks"),
    "removal": Listed(
        ("thing", "with_it"),
        "removal_entry",
        {"removal", "position"},
        {"kind": "kind", "id": "thing"},
    ),
}


def _may_be_nothing(annotation: object) -> bool:
    return type(None) in typing.get_args(annotation)


def _models_in(annotation: object) -> set[type[BaseModel]]:
    """Return every model a field's annotation holds."""
    if isinstance(annotation, type) and issubclass(annotation, BaseModel):
        return {annotation}
    parts = typing.get_args(annotation)
    return {model for part in parts for model in _models_in(part)}


def _inner_fields(annotation: object) -> dict[str, bool]:
    """Return each field of the models in ``annotation``, and whether it may be nothing.

    A text has one, of no name.
    """
    return {
        name: _may_be_nothing(field.annotation)
        for model in _models_in(annotation)
        for name, field in model.model_fields.items()
    } or {"": False}


def _columns(conn: sqlite3.Connection, table: str) -> dict[str, bool]:
    """Return each column of ``table`` in the database, and whether it may hold nothing."""
    rows = conn.execute(
        'select name, "notnull" from pragma_table_info(?)', (table,)
    )
    return {name: not required for name, required in rows}


@pytest.mark.parametrize("kind", sorted(typing.get_args(ts.Kind)))
def test_a_model_s_fields_are_its_table_s_columns_and_lists_both_ways(
    program: Program, kind: ts.Kind
) -> None:
    """Every field lies in a column, in one for each of its parts or in a list, and no other."""
    fields = {
        name: field.annotation
        for name, field in ts.RECORDS[kind].model_fields.items()
    }
    columns = {"only": False} if kind == "institution" else {}
    for field, parts in PARTS.get(kind, {}).items():
        annotation = fields.pop(field)
        inner = _inner_fields(annotation)
        assert set(inner) == set(parts)
        columns |= {
            column: _may_be_nothing(annotation) or inner[part]
            for part, column in parts.items()
        }
    conn = connected_to(ts.institution_database(program.folder))
    try:
        if kind in LISTS:
            listed = LISTS[kind]
            for field in listed.fields:
                inner = _inner_fields(fields.pop(field))
                assert set(inner) == set(listed.entry)
            assert set(_columns(conn, listed.table)) == {
                *listed.owner,
                *listed.entry.values(),
            }
        columns |= {
            name: _may_be_nothing(annotation)
            for name, annotation in fields.items()
        }
        assert _columns(conn, kind) == columns
    finally:
        conn.close()


def test_each_table_is_a_kind_s_a_list_s_or_history_s(
    program: Program,
) -> None:
    conn = connected_to(ts.institution_database(program.folder))
    try:
        tables = {
            name
            for (name,) in conn.execute(
                "select name from sqlite_schema where type = 'table' "
                "and name not like 'sqlite_%'"
            )
        }
    finally:
        conn.close()

    assert tables == {
        *typing.get_args(ts.Kind),
        *(listed.table for listed in LISTS.values()),
        "history",
        "history_about",
    }


def _full(program: Program) -> dict[str, ts.Record]:
    """Store one record of each kind a person makes, every field of it set."""
    farm = program.create(ts.Farm(name="Farm"))
    orchard = program.create(ts.Orchard(name="Orchard", farm=farm.id))
    crop = program.create(ts.Crop(name="Crop"))
    parent = program.create(ts.Accession(name="Parent", crop=crop.id))
    accession = program.create(
        ts.Accession(
            name="Accession",
            crop=crop.id,
            synonyms=("b", "a"),
            seed_parent=parent.id,
            pollen_parent=parent.id,
            cross_type="self",
        )
    )
    family = program.create(ts.Family(name="Family", kind="cross"))
    plant = program.create(
        ts.Plant(
            name="Plant",
            orchard=orchard.id,
            row=-3,
            column=0,
            generation=2,
            accession=accession.id,
            family=family.id,
            retired=ts.Retired(year=2026, reason="storm"),
            position=ts.Position(
                latitude=44.5,
                longitude=-93.25,
                frame="ITRF2020",
                epoch=2026.5,
                found_by="rover",
            ),
        )
    )
    capture = program.create(
        ts.Capture(
            date="2026-05-04", date_from_metadata=False, orchard=orchard.id
        )
    )
    sample = program.create(
        ts.Sample(
            collected_on="2026-09-01", plant=plant.id, label="L1", bags=2
        )
    )
    dataset = program.create(
        ts.Dataset(name="Dataset", place=ts.Place(root="drive", path="a/b"))
    )
    item = program.create(
        ts.Item(
            dataset=dataset.id,
            kind="height model",
            files=(
                ts.ItemFile(path="z.tif", sha256=SUM),
                ts.ItemFile(path="a.tif", sha256="b" * 64),
            ),
            capture=capture.id,
            sample=sample.id,
        )
    )
    person = program.create(
        ts.Person(
            name="Bo",
            sign_in="bo@x",
            field_app_slug="bo",
            plant_database_user="bo1",
            active=False,
        )
    )
    tier = program.create(
        ts.Tier(name="Tier", every_act=False, acts=("b", "a")),
        ts.SET_TIERS_ACT,
    )
    picks = (
        ts.thing_of(plant),
        ts.thing_of(family),
        ts.thing_of(accession),
    )
    return {
        record.record_kind: record
        for record in (
            farm,
            orchard,
            crop,
            accession,
            family,
            plant,
            capture,
            sample,
            dataset,
            item,
            person,
            tier,
            program.create(
                ts.Assignment(
                    person=person.id,
                    tier=tier.id,
                    everywhere=False,
                    scope=picks,
                ),
                ts.SET_TIERS_ACT,
            ),
            program.create(
                ts.SavedView(
                    name="View",
                    picks=(
                        *picks,
                        ts.YearPick(number=2026),
                        ts.thing_of(capture),
                    ),
                )
            ),
        )
    }


def test_each_kind_of_record_is_read_back_as_it_was_stored_with_every_field(
    program: Program,
) -> None:
    stored = _full(program)
    for record in stored.values():
        unset = {
            name
            for name, value in record
            if value is None
            and (record.record_kind, name)
            not in {("plant", "crop"), ("sample", "accession")}
        }
        assert not unset, record.record_kind

    with program.store.read() as read:
        for record in stored.values():
            assert read.read(type(record), record.id) == record
            assert record.revision == 1
        assert [f.path for f in read.find(ts.Item)[0].files] == [
            "z.tif",
            "a.tif",
        ]
        window = read.read(ts.Window, stored["person"].id)
        institution = read.institution()
    assert window.home_view == ()
    assert institution.shows_positions_in.code == "4326"


PLANT = {"name": "P", "orchard": ID, "crop": ID}

REFUSED: dict[str, tuple[type[ts.Record], dict, dict]] = {
    "an empty name": (ts.Farm, {"name": "  "}, {"name": " a "}),
    "a field it has not": (ts.Farm, {"name": "a", "x": 1}, {"name": "a"}),
    "a row alone": (
        ts.Plant,
        {**PLANT, "row": 1},
        {**PLANT, "row": 1, "column": 1},
    ),
    "a crop beside an accession": (
        ts.Plant,
        {**PLANT, "accession": ID},
        PLANT,
    ),
    "neither crop nor accession": (
        ts.Plant,
        {"name": "P", "orchard": ID},
        {"name": "P", "orchard": ID, "accession": ID},
    ),
    "a generation of 0": (
        ts.Plant,
        {**PLANT, "generation": 0},
        {**PLANT, "generation": 1},
    ),
    "a retired year alone": (
        ts.Plant,
        {**PLANT, "retired": {"year": 2026}},
        {**PLANT, "retired": {"year": 2026, "reason": "dead"}},
    ),
    "a latitude out of range": (
        ts.Plant,
        {
            **PLANT,
            "position": {"latitude": 91, "longitude": 0, "found_by": "map"},
        },
        {
            **PLANT,
            "position": {"latitude": 90, "longitude": 0, "found_by": "map"},
        },
    ),
    "a longitude that is no number": (
        ts.Plant,
        {
            **PLANT,
            "position": {
                "latitude": 0,
                "longitude": float("nan"),
                "found_by": "map",
            },
        },
        {**PLANT, "position": None},
    ),
    "a day there is not": (
        ts.Sample,
        {"collected_on": "2026-02-30", "plant": ID},
        {"collected_on": "2026-02-28", "plant": ID},
    ),
    "a date that does not say who gave it": (
        ts.Capture,
        {"date": "2026-02-01"},
        {"date": "2026-02-01", "date_from_metadata": True},
    ),
    "a sample of two things": (
        ts.Sample,
        {"collected_on": "2026-02-01", "plant": ID, "accession": ID},
        {"collected_on": "2026-02-01", "accession": ID},
    ),
    "bags with no label": (
        ts.Sample,
        {"collected_on": "2026-02-01", "plant": ID, "bags": 1},
        {"collected_on": "2026-02-01", "plant": ID, "label": "a", "bags": 1},
    ),
    "a dataset at a Windows path": (
        ts.Dataset,
        {"name": "D", "place": {"root": "drive", "path": "C:/photos"}},
        {"name": "D", "place": {"root": "drive", "path": "photos"}},
    ),
    "an item with no file": (
        ts.Item,
        {"dataset": ID, "kind": "photograph", "files": []},
        {
            "dataset": ID,
            "kind": "photograph",
            "files": [{"path": "a.jpg", "sha256": SUM}],
        },
    ),
    "an item that lists a file twice": (
        ts.Item,
        {
            "dataset": ID,
            "kind": "photograph",
            "files": [{"path": "a.jpg", "sha256": SUM}] * 2,
        },
        {
            "dataset": ID,
            "kind": "photograph",
            "files": [
                {"path": "a.jpg", "sha256": SUM},
                {"path": "b.jpg", "sha256": SUM},
            ],
        },
    ),
    "a kind of item there is not": (
        ts.Item,
        {
            "dataset": ID,
            "kind": "film",
            "files": [{"path": "a.jpg", "sha256": SUM}],
        },
        {
            "dataset": ID,
            "kind": "point cloud",
            "files": [{"path": "a.las", "sha256": SUM}],
        },
    ),
    "a person not said to be active or not": (
        ts.Person,
        {"name": "A"},
        {"name": "A", "active": False},
    ),
    "a tier of every act that lists one": (
        ts.Tier,
        {"name": "T", "every_act": True, "acts": ["a"]},
        {"name": "T", "every_act": False, "acts": ["a"]},
    ),
    "an assignment everywhere that picks": (
        ts.Assignment,
        {
            "person": ID,
            "tier": ID,
            "everywhere": True,
            "scope": [{"kind": "farm", "id": ID}],
        },
        {
            "person": ID,
            "tier": ID,
            "everywhere": False,
            "scope": [{"kind": "farm", "id": ID}],
        },
    ),
    "a scope that picks a year": (
        ts.Assignment,
        {
            "person": ID,
            "tier": ID,
            "everywhere": False,
            "scope": [{"kind": "year", "number": 2026}],
        },
        {"person": ID, "tier": ID, "everywhere": False},
    ),
    "a window that picks a plant": (
        ts.Window,
        {"home_view": [{"kind": "plant", "id": ID}]},
        {"home_view": [{"kind": "crop", "id": ID}]},
    ),
    "a view that picks a dataset": (
        ts.SavedView,
        {"name": "V", "picks": [{"kind": "dataset", "id": ID}]},
        {"name": "V", "picks": [{"kind": "year", "number": 2026}]},
    ),
    "a removal of a person": (
        ts.Removal,
        {"thing": {"kind": "person", "id": ID}, "put_back": False},
        {"thing": {"kind": "farm", "id": ID}, "put_back": False},
    ),
}
"""What a record refuses, beside a like one it takes."""


@pytest.mark.parametrize("what", sorted(REFUSED))
def test_a_record_refuses_what_it_may_not_hold_and_takes_a_like_one(
    what: str,
) -> None:
    model, refused, like = REFUSED[what]

    with pytest.raises(ValidationError):
        model.model_validate(refused)

    model.model_validate(like)


def test_a_maker_is_a_person_or_an_agent_for_one_or_the_application() -> None:
    assert ts.Maker.a_person(ID).harness is None
    assert ts.Maker.the_agent(ID, "codex", "s1").person == ID
    assert ts.APPLICATION.person is None
    for person, harness, session in (
        (None, "codex", "s1"),
        (ID, "codex", None),
        (ID, None, "s1"),
    ):
        with pytest.raises(ValidationError):
            ts.Maker(person=person, harness=harness, session=session)


TABLE_REFUSES = {
    "a second institution": "insert into institution select '{new}', revision, name, "
    "shows_lengths_in, shows_areas_in, shows_positions_authority, shows_positions_code, 1 "
    "from institution",
    "a row without a column": 'update plant set "column" = null',
    "a plant's crop beside its accession": "update plant set crop = (select id from crop)",
    "a plant with neither": "update plant set accession = null",
    "a retired year without its reason": "update plant set retired_reason = null",
    "a latitude without a longitude": "update plant set longitude = null",
    "a frame without a position": "update plant set latitude = null, longitude = null, "
    "position_found_by = null",
    "a reference to nothing": "update plant set orchard = '{new}'",
    "a date alone": "update capture set date_from_metadata = null",
    "a sample of two things": "update sample set accession = (select id from accession)",
    "bags under no label": "update sample set label = null",
    "a kind of item there is not": "update item set kind = 'film'",
    "a file under another dataset": "update item_file set dataset = '{new}'",
    "a pick twice": "insert into pick select * from pick where thing is not null limit 1",
    "a year twice": "insert into pick select * from pick where number is not null",
    "a year with a thing": "update pick set thing = '{new}' where kind = 'year'",
    "a pick its owner may not hold": "update pick set owner_kind = 'window'",
    "a removal neither made nor put back": "insert into removal values ('{new}', 3, 1, null)",
    "a person's removal": "insert into removal_entry values ('{new}', 1, 'person', '{new}')",
    "text for a number": "update plant set generation = 'two'",
    "an agent for no one": "update history set person = null, harness = 'a', session = 'b'",
    "a line of both kinds": "update history set event = 'a', carries = '{{}}'",
    "a revision given twice": "insert into history select null, at, person, harness, session, "
    "kind, record, revision, act, event, carries from history limit 1",
}
"""Statements a table itself refuses, written past the models."""


def test_the_tables_refuse_what_a_record_may_not_hold(
    program: Program,
) -> None:
    """Each statement of :data:`TABLE_REFUSES` is refused by a constraint of its table."""
    _full(program)
    conn = connected_to(ts.institution_database(program.folder))
    conn.execute("pragma foreign_keys = on")
    taken = []
    try:
        for what, statement in TABLE_REFUSES.items():
            conn.execute("begin immediate")
            try:
                conn.execute(statement.format(new=ts.new_id()))
                taken.append(what)
            except sqlite3.IntegrityError:
                pass
            conn.execute("rollback")
        conn.execute("begin immediate")
        conn.execute('update plant set "row" = 9, "column" = 9')
        conn.execute("rollback")
    finally:
        conn.close()

    assert taken == []
