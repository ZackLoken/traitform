"""One write of the institution's store: what a person changes by one act, all of it or nothing.

Each change asks, inside the write, whether the maker may do it, whether the record is still the
one that was read and whether it is in use, and goes in with its line of History.
"""

from __future__ import annotations

import functools
import sqlite3
from collections.abc import (
    Collection,
    Generator,
    Iterable,
    Mapping,
    Sequence,
)
from contextlib import contextmanager
from typing import TYPE_CHECKING, Any, NamedTuple

import sqlalchemy as sa

from traitform_store.errors import (
    ClaimedError,
    ConfirmationChangedError,
    LastTierSetterError,
    NotAllowedError,
    NotFoundError,
    SavedSinceError,
    TransactionMisuseError,
)
from traitform_store.reading import Reading, among, by_kind, in_use
from traitform_store.records import (
    Assignment,
    Institution,
    Kind,
    Maker,
    Person,
    Record,
    Removal,
    RemovalList,
    Thing,
    Tier,
    Window,
    thing_of,
)
from traitform_store.tables import (
    ENTRIES,
    HISTORY,
    HISTORY_ABOUT,
    RECORDS,
    REFERENCES,
    TABLES,
    row_of,
)
from traitform_store.values import encode_log_line

if TYPE_CHECKING:
    from pydantic import JsonValue

SET_TIERS_ACT = "set_tiers"
"""The name of the act that changes who may do what, the one act the store knows by name.

A tier and an assignment are changed under it alone, and some active person must always be left who
may do it everywhere.
"""

_MADE_BY_THE_STORE: dict[Kind, str] = {
    "institution": "the institution is made with its store",
    "window": "a person's window is made with the person",
    "removal": "a removal is made by remove() and changed by put_back()",
}
"""The kinds :meth:`Writing.create` makes none of, each with what does."""

_SET_BY_TIERS_ACT: frozenset[Kind] = frozenset({"tier", "assignment"})
"""The kinds changed under :data:`SET_TIERS_ACT` alone."""

_RIGHTS: frozenset[Kind] = _SET_BY_TIERS_ACT | {"person"}
"""The kinds :data:`SET_TIERS_ACT` changes, whose change may leave no one able to set tiers."""

_PLACES: frozenset[Kind] = frozenset({"farm", "orchard"})
"""The kinds a thing stands in, a change of which is a move."""


class Scope(NamedTuple):
    """Where a maker may do an act: everywhere, or on what ``picks`` hold or lead to."""

    everywhere: bool
    picks: frozenset[Thing]


def _at_first[R: Record](record: R) -> R:
    """Return ``record`` validated, at the revision it is first stored at."""
    return (
        type(record).model_validate(record).model_copy(update={"revision": 1})
    )


class Writing(Reading):
    """What can be changed by one act of one maker, beside all that can be read."""

    def __init__(
        self,
        conn: sa.Connection,
        *,
        maker: Maker,
        act: str,
        at: str,
    ) -> None:
        """Take the connection whose write is open, its maker, the act and the time of its lines."""
        super().__init__(conn)
        self._maker = maker
        self._act = act
        self._at = at
        self._changed: set[Kind] = set()
        self._reached: dict[Thing, bool] = {}

    @property
    def maker(self) -> Maker:
        """Who makes this write."""
        return self._maker

    # ── who may ─────────────────────────────────────────────────────────────────

    def _require_active(self) -> None:
        """Refuse (``NotAllowedError``) a maker that is, or works for, a person not active."""
        person = self._maker.person
        if person is not None and not self.read(Person, person).active:
            raise NotAllowedError(
                f"{self._called(Thing(kind='person', id=person))} is not active, and may do "
                "nothing"
            )

    @functools.cached_property
    def _scope(self) -> Scope:
        """Where the maker's assignments, read before the write's first change, allow the act."""
        tier, act = TABLES["tier"], ENTRIES["tier"].table
        allowing = (
            sa.select(tier.c.id)
            .outerjoin(act, act.c.tier == tier.c.id)
            .where(sa.or_(tier.c.every_act == 1, act.c.act == self._act))
        )
        assignment = TABLES["assignment"].c
        assigned = self._records(
            Assignment,
            in_use("assignment"),
            assignment.person == self._maker.person,
            assignment.tier.in_(allowing),
        )
        return Scope(
            everywhere=any(one.everywhere for one in assigned),
            picks=frozenset(
                pick
                for one in assigned
                for pick in one.scope
                if isinstance(pick, Thing)
            ),
        )

    def _reaches(self, thing: Thing, row: dict[str, Any] | None) -> bool:
        """Return whether a pick of the act's scope is ``thing``, or is reached from its ``row``.

        A pedigree, a reference to a thing of its own kind, leads to no scope.
        """
        if thing in self._scope.picks:
            return True
        return row is not None and any(
            self._reached_from(Thing(kind=to, id=row[column]))
            for column, to, _ in REFERENCES[thing.kind]
            if to != thing.kind and row[column] is not None
        )

    def _reached_from(self, thing: Thing) -> bool:
        """Return :meth:`_reaches` of a stored thing, asked of the store once in a write."""
        if thing not in self._reached:
            table = TABLES[thing.kind]
            row = (
                self._conn.execute(
                    sa.select(table).where(table.c.id == thing.id)
                )
                .mappings()
                .first()
            )
            self._reached[thing] = self._reaches(
                thing, None if row is None else dict(row)
            )
        return self._reached[thing]

    def _is_own(self, record: Record, *, stored: bool) -> bool:
        """Return whether ``record`` is the maker's own window or a view of theirs, needing no act.

        A view is its maker's, whom its first line of History names, and one not ``stored`` yet is
        the maker's of this write.
        """
        person = self._maker.person
        if person is None:
            return False
        if record.record_kind == "window":
            return record.id == person
        return record.record_kind == "saved_view" and (
            not stored
            or self.first_change(thing_of(record)).maker.person == person
        )

    def _require_act_for(self, kinds: Iterable[Kind]) -> None:
        """Refuse (``TransactionMisuseError``) an act that changes no record of one of ``kinds``.

        The act :data:`SET_TIERS_ACT` changes a person, a tier and an assignment alone, and every
        other act changes no tier and no assignment.
        """
        for kind in kinds:
            if self._act == SET_TIERS_ACT and kind not in _RIGHTS:
                raise TransactionMisuseError(
                    f"the act {SET_TIERS_ACT!r} changes people, tiers and assignments alone, "
                    f"and no record of the kind {kind!r}"
                )
            if kind in _SET_BY_TIERS_ACT and self._act != SET_TIERS_ACT:
                raise TransactionMisuseError(
                    f"a record of the kind {kind!r} is changed under the act {SET_TIERS_ACT!r} "
                    f"alone, and this write's act is {self._act!r}"
                )

    def _require_allowed(
        self, records: Iterable[Record], *, stored: bool = True
    ) -> None:
        """Refuse (``NotAllowedError``) when the maker may not do the act on one of ``records``.

        ``stored`` is whether they are read from the store or new to it. A new farm, crop,
        accession or family needs the act everywhere.
        """
        if self._scope.everywhere:
            return
        for record in records:
            if self._is_own(record, stored=stored):
                continue
            inside = self._reaches(thing_of(record), row_of(record))
            if not inside or (
                not stored and record.record_kind == "accession"
            ):
                what = record.record_kind.replace("_", " ")
                raise NotAllowedError(
                    f"the act {self._act!r} is not allowed here: no tier of "
                    f"{self._maker_called()} covers it for "
                    + (
                        self._called(thing_of(record))
                        if stored
                        else f"a new {what}"
                    )
                )

    def _require_move_allowed(self, stored: Record, record: Record) -> None:
        """Refuse (``NotAllowedError``) a move of ``stored`` the act's scope does not hold.

        The scope holds a move of ``stored`` to where ``record`` stands when it holds the place it
        leaves and the place it enters, each reached from itself and never through the thing that
        moves. An end of none, such as no farm, needs nothing.
        """
        if self._scope.everywhere:
            return
        before, after = row_of(stored), row_of(record)
        for column, to, _ in REFERENCES[record.record_kind]:
            if to not in _PLACES or before[column] == after[column]:
                continue
            for end, way in zip(
                (before[column], after[column]),
                ("leaves", "enters"),
                strict=True,
            ):
                place = None if end is None else Thing(kind=to, id=end)
                if place is None or self._reached_from(place):
                    continue
                raise NotAllowedError(
                    f"the act {self._act!r} is not allowed here: no tier of "
                    f"{self._maker_called()} covers {self._called(place)}, "
                    f"which {self._called(thing_of(stored))} {way}"
                )

    def _maker_called(self) -> str:
        person = self._maker.person
        if person is None:
            return "the application"
        return self._called(Thing(kind="person", id=person))

    def _require_tier_setter(self) -> None:
        """Refuse (``LastTierSetterError``) a write that leaves no active person to set tiers."""
        if not self._changed & _RIGHTS:
            return
        assignment, person, tier = (
            TABLES[kind] for kind in ("assignment", "person", "tier")
        )
        act = ENTRIES["tier"].table
        able = self._conn.execute(
            sa.select(assignment.c.id)
            .join(person, person.c.id == assignment.c.person)
            .join(tier, tier.c.id == assignment.c.tier)
            .outerjoin(act, act.c.tier == tier.c.id)
            .where(
                person.c.active == 1,
                assignment.c.everywhere == 1,
                in_use("assignment"),
                sa.or_(tier.c.every_act == 1, act.c.act == SET_TIERS_ACT),
            )
            .limit(1)
        ).first()
        if able is None:
            raise LastTierSetterError

    # ── making and saving ───────────────────────────────────────────────────────

    def create[R: Record](self, record: R) -> R:
        """Store a new record and return it as stored. See :meth:`create_all`."""
        (stored,) = self.create_all([record])
        return stored

    def create_all[R: Record](self, records: Sequence[R]) -> list[R]:
        """Store new records of one kind, in their order, and return them as stored.

        A person's window is made with them. Refuses, with nothing stored, records of more than
        one kind and a kind the store makes itself or another act makes
        (``TransactionMisuseError``), a record the maker may not make (``NotAllowedError``), one
        whose id is there already (``SavedSinceError``), one under a removed parent
        (``RemovedError``), one that names a thing that is not there (``NotFoundError``) and one
        whose place or name another record holds (``ClaimedError``).
        """
        if not records:
            return []
        kinds = sorted({record.record_kind for record in records})
        if len(kinds) > 1:
            raise TransactionMisuseError(
                f"the records of one list are of the kinds {' and '.join(map(repr, kinds))}; each "
                "kind is stored by a call of its own"
            )
        (kind,) = kinds
        if kind in _MADE_BY_THE_STORE:
            raise TransactionMisuseError(_MADE_BY_THE_STORE[kind])
        self._require_act_for([kind])
        new = [_at_first(record) for record in records]
        self._require_allowed(new, stored=False)
        self._require_in_use(self._parents(new))
        self._insert(new)
        if kind == "person":
            self._insert([_at_first(Window(id=one.id)) for one in new])
        return new

    def _insert(self, records: Sequence[Record]) -> None:
        """Put new records of one kind in their table, their lists and their History beside them.

        Refuses as :meth:`create_all` does for what the tables refuse, and asks nothing else.
        """
        kind = records[0].record_kind
        with self._conn.begin_nested():
            try:
                self._conn.execute(
                    TABLES[kind].insert(), [row_of(one) for one in records]
                )
                self._put_entries(records)
            except sa.exc.IntegrityError as exc:
                raise self._refusal(records, exc) from exc
            self._log_changes(records)

    def save[R: Record](self, record: R) -> R:
        """Store ``record`` over the revision it was read at, and return it as stored.

        One that equals what is stored writes nothing. Refuses, in this order, with nothing
        stored: a kind the store or another act changes (``TransactionMisuseError``); a change the
        maker may not make, of what the record was or of what it becomes (``NotAllowedError``); a
        record that is not there (``NotFoundError``); one saved since it was read
        (``SavedSinceError``, which says by whom and when); a move out of a farm or an orchard,
        or into one, the maker may not make (``NotAllowedError``); and one that is removed, or
        whose old or new parent is (``RemovedError``). Then as :meth:`create_all`.
        """
        kind = record.record_kind
        if kind == "removal":
            raise TransactionMisuseError(_MADE_BY_THE_STORE[kind])
        self._require_act_for([kind])
        record = type(record).model_validate(record)
        table = TABLES[kind]
        found = self._records(type(record), table.c.id == record.id)
        self._require_allowed([*found, record])
        if not found:
            raise NotFoundError(f"there is no {kind} with the id {record.id}")
        (stored,) = found
        if stored.revision != record.revision:
            raise self._saved_since(record)
        self._require_move_allowed(stored, record)
        self._require_in_use(
            [thing_of(record), *self._parents([stored, record])]
        )
        if record == stored:
            return stored
        saved = record.model_copy(update={"revision": record.revision + 1})
        self._replace(saved)
        return saved

    def _replace(self, record: Record) -> None:
        """Put a stored record's new content and list in place, and add its line of History."""
        kind = record.record_kind
        table = TABLES[kind]
        with self._conn.begin_nested():
            try:
                if kind in ENTRIES:
                    entries = ENTRIES[kind]
                    self._conn.execute(
                        entries.table.delete().where(
                            entries.of(
                                entries.table.c[entries.owner] == record.id
                            )
                        )
                    )
                self._conn.execute(
                    table.update()
                    .where(table.c.id == record.id)
                    .values(row_of(record))
                )
                self._put_entries([record])
            except sa.exc.IntegrityError as exc:
                raise self._refusal([record], exc) from exc
            self._log_changes([record])

    def _parents(self, records: Iterable[Record]) -> set[Thing]:
        """Return the things ``records`` go along with."""
        return {
            Thing(kind=to, id=getattr(record, column))
            for record in records
            for column, to, along in REFERENCES[record.record_kind]
            if along
        }

    def _put_entries(self, records: Sequence[Record]) -> None:
        """Put the lists of ``records``, of one kind, in their table.

        Refuses (``NotFoundError``) a pick of a thing that is not there.
        """
        kind = records[0].record_kind
        if kind not in ENTRIES:
            return
        entries = ENTRIES[kind]
        listed = [entry for one in records for entry in entries.listed(one)]
        for to, ids in by_kind(
            entry for entry in listed if isinstance(entry, Thing)
        ).items():
            self._require_there(to, ids)
        if listed:
            self._conn.execute(
                entries.table.insert(),
                [row for one in records for row in entries.rows(one)],
            )

    def _require_there(self, kind: Kind, ids: Collection[str]) -> None:
        table = TABLES[kind]
        there = {
            row.id
            for row in self._conn.execute(
                sa.select(table.c.id).where(among(table.c.id, ids))
            )
        }
        for one in ids:
            if one not in there:
                raise NotFoundError(f"there is no {kind} with the id {one}")

    # ── a refusal in words ──────────────────────────────────────────────────────

    def _saved_since(self, record: Record) -> SavedSinceError:
        """Return the refusal of a write over a revision ``record`` does not name."""
        thing = thing_of(record)
        last = self.last_change(thing)
        person = last.maker.person
        by = (
            "the application"
            if person is None
            else self._called(Thing(kind="person", id=person))
        )
        if last.maker.harness is not None:
            by = f"the agent, working for {by},"
        return SavedSinceError(
            f"{by} saved {self._called(thing)} at {last.at}, after it was read. Nothing was "
            "changed",
            last,
        )

    def _refusal(
        self, records: Sequence[Record], exc: sa.exc.IntegrityError
    ) -> Exception:
        """Return why a table refused one of ``records``, which are of one kind, in words.

        It is a thing a record names that is not there, an id that is there already, or the
        record that holds what another claims. Any other refusal is returned as it came.
        """
        code = getattr(exc.orig, "sqlite_errorcode", None)
        kind = records[0].record_kind
        if code == sqlite3.SQLITE_CONSTRAINT_FOREIGNKEY:
            rows = [row_of(record) for record in records]
            for column, to, _ in REFERENCES[kind]:
                named = {row[column] for row in rows} - {None}
                try:
                    self._require_there(to, named)
                except NotFoundError as missing:
                    return missing
        for record in records:
            if code == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY:
                logged = sa.select(HISTORY.c.id).where(
                    HISTORY.c.kind == kind, HISTORY.c.record == record.id
                )
                if self._conn.execute(logged).first() is not None:
                    return self._saved_since(record)
            if code == sqlite3.SQLITE_CONSTRAINT_UNIQUE:
                claimed = self._claimed(record)
                if claimed is not None:
                    return claimed
        return exc

    def _claimed(self, record: Record) -> ClaimedError | None:
        """Return the refusal naming the record that holds a claim of ``record``, if one does."""
        kind = record.record_kind
        tables = [(TABLES[kind], "id", [row_of(record)])]
        if kind in ENTRIES:
            entries = ENTRIES[kind]
            tables.append((entries.table, entries.owner, entries.rows(record)))
        for table, owner, rows in tables:
            for claim in table.constraints:
                if not isinstance(claim, sa.UniqueConstraint):
                    continue
                names = [column.name for column in claim.columns]
                for row in rows:
                    if any(row.get(name) is None for name in names):
                        continue
                    holder = self._conn.execute(
                        sa.select(table.c[owner]).where(
                            table.c[owner] != record.id,
                            *(table.c[name] == row[name] for name in names),
                        )
                    ).scalar()
                    if holder is not None:
                        thing = Thing(kind=kind, id=holder)
                        return ClaimedError(
                            thing,
                            self._called(thing),
                            {name: row[name] for name in names},
                            removed=self.removal_of(thing) is not None,
                        )
        return None

    # ── removing and putting back ───────────────────────────────────────────────

    def remove(self, confirmed: RemovalList, reason: str | None) -> Removal:
        """Remove the thing ``confirmed`` names and what goes along with it; return the removal.

        Nothing is deleted or changed in what it lists. Refuses, with nothing removed: a thing
        another act removes (``TransactionMisuseError``); one the maker may not remove, or one
        that goes along (``NotAllowedError``); one that is not there (``NotFoundError``) or removed
        already (``RemovedError``); and a list that is not the one ``confirmed``
        (``ConfirmationChangedError``, which carries the list as it is now).
        """
        found = self.removal_list(confirmed.thing)
        self._require_listed_allowed((found.thing, *found.with_it))
        if found != confirmed:
            raise ConfirmationChangedError(found)
        removal = Removal(
            revision=1,
            thing=found.thing,
            with_it=found.with_it,
            put_back=False,
            reason=reason,
        )
        self._insert([removal])
        self._changed |= {thing.kind for thing in found.with_it}
        self._changed.add(found.thing.kind)
        return removal

    def put_back(self, removal: str) -> Removal:
        """Put everything the removal of the id ``removal`` lists back in use, and return it.

        Refuses one that is not there (``NotFoundError``), one another act puts back
        (``TransactionMisuseError``), one the maker may not put back (``NotAllowedError``), one put
        back already (``SavedSinceError``, which says by whom and when) and one whose thing goes
        along with a thing that is still removed (``RemovedError``).
        """
        found = self.read(Removal, removal)
        self._require_listed_allowed((found.thing, *found.with_it))
        if found.put_back:
            raise self._saved_since(found)
        thing = self.read(RECORDS[found.thing.kind], found.thing.id)
        self._require_in_use(self._parents([thing]))
        saved = found.model_copy(update={"revision": 2, "put_back": True})
        self._replace(saved)
        return saved

    def _require_listed_allowed(self, things: Collection[Thing]) -> None:
        """Refuse an act that may not remove or put back each of ``things``."""
        self._require_act_for(thing.kind for thing in things)
        if self._scope.everywhere:
            return
        for kind, ids in by_kind(things).items():
            self._require_allowed(
                self._records(RECORDS[kind], among(TABLES[kind].c.id, ids))
            )

    # ── History ─────────────────────────────────────────────────────────────────

    def _line(self) -> dict[str, Any]:
        """Return the columns every line of this write holds."""
        return {"at": self._at, **self._maker.model_dump()}

    def _log_changes(self, records: Sequence[Record]) -> None:
        """Add the line of History of each saved record."""
        self._changed.add(records[0].record_kind)
        line = self._line()
        self._conn.execute(
            HISTORY.insert(),
            [
                {
                    **line,
                    "kind": record.record_kind,
                    "record": record.id,
                    "revision": record.revision,
                    "act": self._act,
                }
                for record in records
            ],
        )

    def event(
        self,
        name: str,
        *,
        about: Collection[Thing] = (),
        carries: Mapping[str, JsonValue] | None = None,
    ) -> None:
        """Add an event to History: its name, the things it is about and what it carries."""
        line = self._conn.execute(
            HISTORY.insert().values(
                **self._line(),
                event=name,
                carries=encode_log_line(dict(carries or {})).decode(),
            )
        ).inserted_primary_key
        assert line is not None
        if about:
            self._conn.execute(
                HISTORY_ABOUT.insert(),
                [
                    {"line": line[0], "kind": thing.kind, "thing": thing.id}
                    for thing in set(about)
                ],
            )


@contextmanager
def one_write(
    conn: sa.Connection, *, maker: Maker, act: str, at: str
) -> Generator[Writing]:
    """Yield the write of ``maker`` by ``act`` on a connection whose write is open.

    Its lines of History are of the time ``at``. Refuses a maker that is, or works for, a person
    who is not active (``NotAllowedError``), and at its end a write that leaves no active person
    who may set tiers (``LastTierSetterError``).
    """
    write = Writing(conn, maker=maker, act=act, at=at)
    write._require_active()
    yield write
    write._require_tier_setter()


def write_first(
    conn: sa.Connection,
    *,
    institution: Institution,
    person: Person,
    tier: Tier,
    act: str,
    at: str,
) -> None:
    """Fill the empty tables ``conn`` is writing with the first records, made by ``person``.

    They are the institution, the person with their window, and ``tier`` assigned to them
    everywhere. Refuses (``LastTierSetterError``) a person who may then not set tiers.
    """
    write = Writing(conn, maker=Maker.a_person(person.id), act=act, at=at)
    for record in (
        person,
        Window(id=person.id),
        institution,
        tier,
        Assignment(person=person.id, tier=tier.id, everywhere=True),
    ):
        write._insert([_at_first(record)])
    write._require_tier_setter()
