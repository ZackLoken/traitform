"""One moment of the institution's store: its records, what names them, counts in view, History."""

from __future__ import annotations

import json
from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa

from traitform_store.errors import NotFoundError, RemovedError
from traitform_store.records import (
    PICK_KINDS,
    REMOVABLE,
    Change,
    Event,
    HistoryPage,
    Institution,
    Kind,
    Maker,
    Pick,
    Record,
    Removal,
    RemovalList,
    Thing,
    ViewCount,
)
from traitform_store.tables import (
    ENTRIES,
    HISTORY,
    HISTORY_ABOUT,
    RECORDS,
    REFERENCES,
    REMOVAL_ENTRY,
    TABLES,
    record_of,
)

if TYPE_CHECKING:
    from typing import Literal


def among(
    column: sa.ColumnElement[Any], values: Iterable[str | int]
) -> sa.ColumnElement[bool]:
    """Return the condition that ``column`` is one of ``values``, of which there may be any number.

    The values go as one JSON parameter, since SQLite limits how many a statement takes.
    """
    listed = sa.func.json_each(json.dumps(list(values))).table_valued("value")
    return column.in_(sa.select(listed.c.value))


def _ids_removed(kind: Kind) -> sa.Select[Any]:
    """Return the query for the ids of ``kind`` a removal that was not put back lists."""
    removal = TABLES["removal"]
    return (
        sa.select(REMOVAL_ENTRY.c.thing)
        .join(removal, removal.c.id == REMOVAL_ENTRY.c.removal)
        .where(REMOVAL_ENTRY.c.kind == kind, removal.c.put_back == 0)
    )


def in_use(kind: Kind) -> sa.ColumnElement[bool]:
    """Return the condition that a record of ``kind`` is not removed."""
    if kind not in REMOVABLE:
        return sa.true()
    return TABLES[kind].c.id.not_in(_ids_removed(kind))


def by_kind(things: Iterable[Thing]) -> dict[Kind, list[str]]:
    """Return the ids of ``things`` under each kind among them."""
    ids: dict[Kind, list[str]] = defaultdict(list)
    for thing in things:
        ids[thing.kind].append(thing.id)
    return ids


class Reading:
    """What can be asked of the store at one moment, however many questions are asked of it."""

    def __init__(self, conn: sa.Connection) -> None:
        """Take the connection whose transaction is the moment read."""
        self._conn = conn

    # ── records ─────────────────────────────────────────────────────────────────

    def _records[R: Record](
        self, model: type[R], *where: sa.ColumnElement[bool]
    ) -> list[R]:
        """Return the records of ``model`` that meet ``where``, in the order they were made."""
        kind = model.record_kind
        table = TABLES[kind]
        rows = (
            self._conn.execute(
                sa.select(table)
                .where(*where)
                .order_by(sa.literal_column(f"{table.name}.rowid"))
            )
            .mappings()
            .all()
        )
        listed: dict[str, list[Any]] = defaultdict(list)
        if kind in ENTRIES:
            entries = ENTRIES[kind]
            owner = entries.table.c[entries.owner]
            order = entries.table.c.get("position", owner)
            for row in self._conn.execute(
                sa.select(entries.table)
                .where(
                    entries.of(owner.in_(sa.select(table.c.id).where(*where)))
                )
                .order_by(order)
            ).mappings():
                listed[row[entries.owner]].append(entries.entry(row))
        return [record_of(model, row, listed[row["id"]]) for row in rows]

    def _matching(
        self, kind: Kind, fields: Mapping[str, object]
    ) -> list[sa.ColumnElement[bool]]:
        """Return the conditions that a record of ``kind`` is in use and holds ``fields``."""
        table = TABLES[kind]
        where = [in_use(kind)]
        entries = ENTRIES.get(kind)
        for field, value in fields.items():
            if entries is not None and field in entries.fields:
                holds = [
                    entries.table.c[name] == held
                    for name, held in entries.columns(value).items()
                ]
                owners = sa.select(entries.table.c[entries.owner]).where(
                    entries.of(sa.and_(*holds))
                )
                where.append(table.c.id.in_(owners))
            else:
                where.append(table.c[field] == value)
        return where

    def read[R: Record](self, model: type[R], record: str) -> R:
        """Return the record of ``model`` with the id ``record``, removed or not.

        Refuses (``NotFoundError``) an id no such record has.
        """
        found = self._records(model, TABLES[model.record_kind].c.id == record)
        if not found:
            raise NotFoundError(
                f"there is no {model.record_kind} with the id {record}"
            )
        return found[0]

    def institution(self) -> Institution:
        """Return the institution."""
        (found,) = self._records(Institution)
        return found

    def every[R: Record](self, model: type[R]) -> list[R]:
        """Return every record of ``model``, removed or not, oldest first."""
        return self._records(model)

    def find[R: Record](self, model: type[R], **fields: object) -> list[R]:
        """Return the records of ``model`` in use whose ``fields`` hold these values, oldest first.

        A field is a column of the record's table, ``None`` finding those where it is nothing, or
        the record's list, the value then being one entry of it.
        """
        return self._records(model, *self._matching(model.record_kind, fields))

    def count(self, model: type[Record], **fields: object) -> int:
        """Return how many records :meth:`find` would answer."""
        kind = model.record_kind
        return self._conn.execute(
            sa.select(sa.func.count())
            .select_from(TABLES[kind])
            .where(*self._matching(kind, fields))
        ).scalar_one()

    # ── what is removed, and what uses a thing ──────────────────────────────────

    def removed(self, model: type[Record]) -> frozenset[str]:
        """Return the ids of the records of ``model`` that are removed."""
        return frozenset(
            self._conn.execute(_ids_removed(model.record_kind)).scalars()
        )

    def removal_of(self, thing: Thing) -> Removal | None:
        """Return the removal that keeps ``thing`` removed, or nothing when it is in use."""
        entry = REMOVAL_ENTRY.c
        listing = sa.select(entry.removal).where(
            entry.kind == thing.kind, entry.thing == thing.id
        )
        removal = TABLES["removal"].c
        found = self._records(
            Removal, removal.id.in_(listing), removal.put_back == 0
        )
        return found[0] if found else None

    def _require_in_use(self, things: Iterable[Thing]) -> None:
        """Refuse (``RemovedError``) when any of ``things`` is removed, naming the first found."""
        for kind, ids in by_kind(things).items():
            found = self._conn.execute(
                _ids_removed(kind)
                .where(among(REMOVAL_ENTRY.c.thing, ids))
                .limit(1)
            ).scalar()
            if found is not None:
                thing = Thing(kind=kind, id=found)
                raise RemovedError(thing, self._called(thing))

    def _called(self, thing: Thing) -> str:
        """Return the words that name ``thing`` to a person: its kind, and its name or its id."""
        table = TABLES[thing.kind]
        words = thing.kind.replace("_", " ")
        name = None
        if "name" in table.c:
            name = self._conn.execute(
                sa.select(table.c.name).where(table.c.id == thing.id)
            ).scalar()
        return f"the {words} {thing.id if name is None else repr(name)}"

    def used_by(self, *things: Thing) -> tuple[Thing, ...]:
        """Return each record in use that names one of ``things``, in a field or as a pick.

        A removal that lists a thing does not use it.
        """
        found: set[Thing] = set()
        for to, ids in by_kind(things).items():
            for kind, references in REFERENCES.items():
                table = TABLES[kind]
                naming = [
                    among(table.c[reference.column], ids)
                    for reference in references
                    if reference.to == to
                ]
                if naming:
                    found |= self._things(kind, sa.or_(*naming))
            for kind in PICK_KINDS:
                pick = ENTRIES[kind].table.c
                picking = sa.select(pick.owner).where(
                    pick.owner_kind == kind,
                    pick.kind == to,
                    among(pick.thing, ids),
                )
                found |= self._things(kind, TABLES[kind].c.id.in_(picking))
        return tuple(sorted(found, key=lambda thing: (thing.kind, thing.id)))

    def _things(self, kind: Kind, where: sa.ColumnElement[bool]) -> set[Thing]:
        """Return the records of ``kind`` in use that meet ``where``."""
        rows = self._conn.execute(
            sa.select(TABLES[kind].c.id).where(where, in_use(kind))
        )
        return {Thing(kind=kind, id=row.id) for row in rows}

    def removal_list(self, thing: Thing) -> RemovalList:
        """Return what removing ``thing`` takes: what goes along with it, and what uses any of it.

        Refuses a thing that is not there (``NotFoundError``) or is removed already
        (``RemovedError``).
        """
        self.read(RECORDS[thing.kind], thing.id)
        self._require_in_use([thing])
        with_it: set[Thing] = set()
        level = {thing}
        while level:
            parents = by_kind(level)
            level = set()
            for kind, references in REFERENCES.items():
                for column, to, along in references:
                    if along and to in parents:
                        level |= self._things(
                            kind, among(TABLES[kind].c[column], parents[to])
                        )
            with_it |= level
        taken = {thing, *with_it}
        return RemovalList(
            thing=thing,
            with_it=tuple(with_it),
            used_by=tuple(
                user for user in self.used_by(*taken) if user not in taken
            ),
        )

    # ── what is in view ─────────────────────────────────────────────────────────

    def counts_in_view(self, picks: Collection[Pick]) -> list[ViewCount]:
        """Return how many plants, captures, samples and items ``picks`` leave in view.

        Each count is of one kind in one orchard and one year. The picks of one ladder add up and
        the three ladders narrow each other, and a thing that reaches no level of a ladder is in
        view only while nothing is picked on it.
        """
        counts: list[ViewCount] = []
        for kind, reach in _REACH.items():
            level = reach.subquery()
            rows = self._conn.execute(
                sa.select(
                    level.c.orchard, level.c.year, sa.func.count().label("n")
                )
                .where(*_in_view(kind, level, picks))
                .group_by(level.c.orchard, level.c.year)
                .order_by(level.c.orchard, level.c.year)
            )
            counts += [
                ViewCount(
                    kind=kind,
                    orchard=row.orchard,
                    year=None if row.year is None else int(row.year),
                    count=row.n,
                )
                for row in rows
            ]
        return counts

    # ── History ─────────────────────────────────────────────────────────────────

    def history(
        self,
        *,
        limit: int,
        about: Thing | None = None,
        person: str | None = None,
        events: Collection[str] | None = None,
        before: int | None = None,
        after: int | None = None,
    ) -> HistoryPage:
        """Return at most ``limit`` lines of History, newest first, or oldest first with ``after``.

        ``about`` keeps the lines about one thing, ``person`` those whose maker is that person or
        works for them, and ``events`` the events of these names. ``before`` and ``after`` are the
        id an earlier page ended at, and the lines are those older or newer than it.
        """
        line = HISTORY.c
        where = []
        if about is not None:
            events_about = sa.select(HISTORY_ABOUT.c.line).where(
                HISTORY_ABOUT.c.kind == about.kind,
                HISTORY_ABOUT.c.thing == about.id,
            )
            where.append(
                sa.or_(
                    sa.and_(line.kind == about.kind, line.record == about.id),
                    line.id.in_(events_about),
                )
            )
        if person is not None:
            where.append(line.person == person)
        if events is not None:
            where.append(line.event.in_(events))
        if before is not None:
            where.append(line.id < before)
        if after is not None:
            where.append(line.id > after)
        lines = self._lines(
            sa.select(HISTORY)
            .where(*where)
            .order_by(line.id.desc() if after is None else line.id)
            .limit(limit)
        )
        start = before if after is None else after
        return HistoryPage(
            lines=tuple(lines), ended_at=lines[-1].id if lines else start
        )

    def _lines(self, query: sa.Select[Any]) -> list[Change | Event]:
        """Return the lines of History ``query`` finds, in its order."""
        rows = self._conn.execute(query).all()
        about: dict[int, list[Thing]] = defaultdict(list)
        for row in self._conn.execute(
            sa.select(HISTORY_ABOUT).where(
                among(
                    HISTORY_ABOUT.c.line,
                    [row.id for row in rows if row.event is not None],
                )
            )
        ):
            about[row.line].append(Thing(kind=row.kind, id=row.thing))
        return [_line_of(row, about[row.id]) for row in rows]

    def first_change(self, thing: Thing) -> Change:
        """Return the line of History that says who made ``thing``, and when.

        Refuses (``NotFoundError``) a thing that is not there.
        """
        return self._change(thing, HISTORY.c.revision)

    def last_change(self, thing: Thing) -> Change:
        """Return the line of History that says who last changed ``thing``, and when.

        Refuses (``NotFoundError``) a thing that is not there.
        """
        return self._change(thing, HISTORY.c.revision.desc())

    def _change(self, thing: Thing, order: sa.ColumnElement[Any]) -> Change:
        lines = self._lines(
            sa.select(HISTORY)
            .where(HISTORY.c.kind == thing.kind, HISTORY.c.record == thing.id)
            .order_by(order)
            .limit(1)
        )
        if not lines:
            raise NotFoundError(
                f"there is no {thing.kind} with the id {thing.id}"
            )
        (line,) = lines
        assert isinstance(line, Change)
        return line


def _line_of(row: sa.Row[Any], about: Sequence[Thing]) -> Change | Event:
    """Return the line of History a row holds, with the things an event is ``about``."""
    maker = Maker(person=row.person, harness=row.harness, session=row.session)
    if row.event is not None:
        return Event(
            id=row.id,
            at=row.at,
            maker=maker,
            name=row.event,
            about=tuple(about),
            carries=json.loads(row.carries),
        )
    return Change(
        id=row.id,
        at=row.at,
        maker=maker,
        record=Thing(kind=row.kind, id=row.record),
        revision=row.revision,
        act=row.act,
    )


def _year(day: sa.ColumnElement[Any]) -> sa.ColumnElement[Any]:
    return sa.func.substr(day, 1, 4)


def _reaches() -> dict[
    Literal["plant", "capture", "sample", "item"], sa.Select[Any]
]:
    """Return, for each kind counted in view, the levels of the ladders each thing in use reaches.

    A year is an item's capture's, or its sample's where it has no capture.
    """
    orchard, plant, accession, capture, sample, item = (
        TABLES[kind]
        for kind in (
            "orchard",
            "plant",
            "accession",
            "capture",
            "sample",
            "item",
        )
    )
    nothing = sa.null()

    def levels(
        where_at: sa.ColumnElement[Any],
        year: sa.ColumnElement[Any],
        captured: sa.ColumnElement[Any],
        *,
        planted: bool,
    ) -> list[sa.ColumnElement[Any]]:
        crop = sa.func.coalesce(plant.c.crop, accession.c.crop)
        return [
            orchard.c.farm.label("farm"),
            where_at.label("orchard"),
            (plant.c.id if planted else nothing).label("plant"),
            (crop if planted else nothing).label("crop"),
            (accession.c.id if planted else nothing).label("accession"),
            (plant.c.family if planted else nothing).label("family"),
            year.label("year"),
            captured.label("capture"),
        ]

    item_at = sa.func.coalesce(capture.c.orchard, plant.c.orchard)
    sampled = sa.func.coalesce(sample.c.accession, plant.c.accession)
    return {
        "plant": sa.select(
            *levels(plant.c.orchard, nothing, nothing, planted=True)
        )
        .select_from(
            plant.join(orchard, orchard.c.id == plant.c.orchard).outerjoin(
                accession, accession.c.id == plant.c.accession
            )
        )
        .where(in_use("plant")),
        "capture": sa.select(
            *levels(
                capture.c.orchard,
                _year(capture.c.date),
                capture.c.id,
                planted=False,
            )
        )
        .select_from(
            capture.outerjoin(orchard, orchard.c.id == capture.c.orchard)
        )
        .where(in_use("capture")),
        "sample": sa.select(
            *levels(
                plant.c.orchard,
                _year(sample.c.collected_on),
                nothing,
                planted=True,
            )
        )
        .select_from(
            sample.outerjoin(plant, plant.c.id == sample.c.plant)
            .outerjoin(accession, accession.c.id == sampled)
            .outerjoin(orchard, orchard.c.id == plant.c.orchard)
        )
        .where(in_use("sample")),
        "item": sa.select(
            *levels(
                item_at,
                _year(
                    sa.case(
                        (item.c.capture.is_(None), sample.c.collected_on),
                        else_=capture.c.date,
                    )
                ),
                item.c.capture,
                planted=True,
            )
        )
        .select_from(
            item.outerjoin(capture, capture.c.id == item.c.capture)
            .outerjoin(sample, sample.c.id == item.c.sample)
            .outerjoin(plant, plant.c.id == sample.c.plant)
            .outerjoin(accession, accession.c.id == sampled)
            .outerjoin(orchard, orchard.c.id == item_at)
        )
        .where(in_use("item")),
    }


_REACH = _reaches()

_LADDERS: tuple[tuple[str, ...], ...] = (
    ("farm", "orchard", "plant"),
    ("crop", "accession", "family"),
    ("year", "capture"),
)
"""The levels of the place, the plant and the time ladder."""


def _in_view(
    kind: str, level: sa.Subquery, picks: Collection[Pick]
) -> list[sa.ColumnElement[bool]]:
    """Return a condition for each ladder ``picks`` picks on, over the ``level``s a thing reaches.

    A capture and an item are under each crop a plant of their orchard is of.
    """
    picked: dict[str, list[str]] = defaultdict(list)
    for pick in picks:
        picked[pick.kind].append(
            pick.id if isinstance(pick, Thing) else str(pick.number)
        )
    plants = _REACH["plant"].subquery()
    conditions = []
    for ladder in _LADDERS:
        any_of = [
            among(level.c[name], picked[name])
            for name in ladder
            if name in picked
        ]
        if "crop" in ladder and "crop" in picked and kind in _BY_ORCHARD:
            any_of.append(
                level.c.orchard.in_(
                    sa.select(plants.c.orchard).where(
                        among(plants.c.crop, picked["crop"])
                    )
                )
            )
        if any_of:
            conditions.append(sa.or_(*any_of))
    return conditions


_BY_ORCHARD = frozenset({"capture", "item"})
"""The kinds that are under a crop by the plants of their orchard."""
