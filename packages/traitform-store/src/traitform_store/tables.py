"""The tables the institution's records and its History lie in, and a record's way into them.

Each kind of record has a table of its name. The entries of a record's list lie in a table of
their own (:data:`ENTRIES`), and a value that holds several fields in a column for each
(:data:`GROUPS`). A foreign key says which kind a field names, and its column says whether the
record goes along when the named one is removed.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from typing import Any, NamedTuple, get_args

import sqlalchemy as sa

from traitform_store.records import (
    PICK_KINDS,
    REMOVABLE,
    Accession,
    Assignment,
    Capture,
    Crop,
    Dataset,
    Family,
    Farm,
    Institution,
    Item,
    ItemFile,
    ItemKind,
    Kind,
    Orchard,
    Person,
    Pick,
    Plant,
    Record,
    Removal,
    Sample,
    SavedView,
    Thing,
    Tier,
    Window,
    YearPick,
)

METADATA = sa.MetaData()


def _one_of(column: str, values: Iterable[str]) -> str:
    return f"{column} in ({', '.join(f"'{value}'" for value in values)})"


def _table(name: str, *parts: sa.schema.SchemaItem) -> sa.Table:
    """Return a table whose columns take no value of another type."""
    return sa.Table(name, METADATA, *parts, sqlite_strict=True)


def _text(name: str, *, optional: bool = False) -> sa.Column:
    return sa.Column(name, sa.TEXT, nullable=optional)


def _whole(name: str, *, optional: bool = False) -> sa.Column:
    return sa.Column(name, sa.INTEGER, nullable=optional)


def _real(name: str) -> sa.Column:
    return sa.Column(name, sa.REAL, nullable=True)


def _names(name: str, kind: Kind, *, optional: bool = True) -> sa.Column:
    """Return a column that points at a record of ``kind``."""
    return sa.Column(
        name,
        sa.TEXT,
        sa.ForeignKey(f"{kind}.id"),
        nullable=optional,
        index=True,
        info={"along": False},
    )


def _along(name: str, kind: Kind) -> sa.Column:
    """Return a column that points at the record of ``kind`` this one goes along with."""
    column = _names(name, kind, optional=False)
    column.info["along"] = True
    return column


def _record(kind: Kind, *parts: sa.schema.SchemaItem) -> sa.Table:
    """Return the table of a kind of record: its id, its revision and ``parts``."""
    return _table(
        kind,
        sa.Column("id", sa.TEXT, primary_key=True),
        _whole("revision"),
        *parts,
    )


_record(
    "institution",
    _text("name"),
    _text("shows_lengths_in"),
    _text("shows_areas_in"),
    _text("shows_positions_authority"),
    _text("shows_positions_code"),
    sa.Column("only", sa.INTEGER, nullable=False, default=1, unique=True),
    sa.CheckConstraint("only = 1"),
)
_record("farm", _text("name"))
_record("orchard", _text("name"), _names("farm", "farm"))
_record("crop", _text("name"))
_record(
    "accession",
    _text("name"),
    _names("crop", "crop", optional=False),
    _names("seed_parent", "accession"),
    _names("pollen_parent", "accession"),
    _text("cross_type", optional=True),
)
_accession_synonym = _table(
    "accession_synonym",
    sa.Column("accession", sa.ForeignKey("accession.id"), primary_key=True),
    sa.Column("name", sa.TEXT, primary_key=True),
)
_record(
    "family",
    _text("name"),
    _text("kind"),
    sa.CheckConstraint(_one_of("kind", ("cross", "family"))),
)
_record(
    "plant",
    _text("name"),
    _along("orchard", "orchard"),
    _whole("row", optional=True),
    _whole("column", optional=True),
    _whole("generation"),
    _names("accession", "accession"),
    _names("crop", "crop"),
    _names("family", "family"),
    _whole("retired_year", optional=True),
    _text("retired_reason", optional=True),
    _real("latitude"),
    _real("longitude"),
    _text("frame", optional=True),
    _real("epoch"),
    _text("position_found_by", optional=True),
    sa.UniqueConstraint("orchard", "row", "column", "generation"),
    sa.CheckConstraint('("row" is null) = ("column" is null)'),
    sa.CheckConstraint("(accession is null) <> (crop is null)"),
    sa.CheckConstraint("(retired_year is null) = (retired_reason is null)"),
    sa.CheckConstraint(
        "(latitude is null) = (longitude is null) "
        "and (latitude is null) = (position_found_by is null)"
    ),
    sa.CheckConstraint(
        "latitude is not null or (frame is null and epoch is null)"
    ),
)
_record(
    "capture",
    _text("date", optional=True),
    _whole("date_from_metadata", optional=True),
    _names("orchard", "orchard"),
    sa.UniqueConstraint("orchard", "date"),
    sa.CheckConstraint("(date is null) = (date_from_metadata is null)"),
    sa.CheckConstraint("date_from_metadata in (0, 1)"),
)
_record(
    "sample",
    _text("collected_on"),
    _names("plant", "plant"),
    _names("accession", "accession"),
    _text("label", optional=True),
    _whole("bags", optional=True),
    sa.CheckConstraint("(plant is null) <> (accession is null)"),
    sa.CheckConstraint("bags is null or label is not null"),
)
_record(
    "dataset",
    _text("name"),
    _text("root"),
    _text("path"),
    sa.UniqueConstraint("root", "path"),
)
_record(
    "item",
    _along("dataset", "dataset"),
    _text("kind"),
    _names("capture", "capture"),
    _names("sample", "sample"),
    sa.UniqueConstraint("id", "dataset"),
    sa.CheckConstraint(_one_of("kind", get_args(ItemKind))),
)
_item_file = _table(
    "item_file",
    sa.Column("item", sa.TEXT, primary_key=True),
    sa.Column("position", sa.INTEGER, primary_key=True),
    _text("dataset"),
    _text("path"),
    _text("sha256"),
    sa.ForeignKeyConstraint(["item", "dataset"], ["item.id", "item.dataset"]),
    sa.UniqueConstraint("dataset", "path"),
)
_record(
    "person",
    _text("name"),
    _text("sign_in", optional=True),
    _text("field_app_slug", optional=True),
    _text("plant_database_user", optional=True),
    _whole("active"),
    sa.UniqueConstraint("sign_in"),
    sa.CheckConstraint("active in (0, 1)"),
)
_record(
    "tier",
    _text("name"),
    _whole("every_act"),
    sa.CheckConstraint("every_act in (0, 1)"),
)
_tier_act = _table(
    "tier_act",
    sa.Column("tier", sa.ForeignKey("tier.id"), primary_key=True),
    sa.Column("act", sa.TEXT, primary_key=True),
)
_record(
    "assignment",
    _along("person", "person"),
    _along("tier", "tier"),
    _whole("everywhere"),
    sa.CheckConstraint("everywhere in (0, 1)"),
)
_table(
    "window",
    sa.Column(
        "id",
        sa.TEXT,
        sa.ForeignKey("person.id"),
        primary_key=True,
        info={"along": True},
    ),
    _whole("revision"),
)
_record("saved_view", _text("name"))
_pick = _table(
    "pick",
    _text("owner_kind"),
    _text("owner"),
    _text("kind"),
    _text("thing", optional=True),
    _whole("number", optional=True),
    sa.Index(
        "pick_thing",
        "kind",
        "thing",
        "owner_kind",
        "owner",
        unique=True,
        sqlite_where=sa.text("thing is not null"),
    ),
    sa.Index(
        "pick_number",
        "kind",
        "number",
        "owner_kind",
        "owner",
        unique=True,
        sqlite_where=sa.text("number is not null"),
    ),
    sa.Index("pick_owner", "owner_kind", "owner"),
    sa.CheckConstraint(
        "(kind = 'year') = (number is not null) "
        "and (kind = 'year') = (thing is null)"
    ),
    sa.CheckConstraint(
        " or ".join(
            f"(owner_kind = '{owner}' and {_one_of('kind', kinds)})"
            for owner, kinds in PICK_KINDS.items()
        )
    ),
)
_record(
    "removal",
    _whole("put_back"),
    _text("reason", optional=True),
    sa.CheckConstraint(
        "(revision = 1 and put_back = 0) or (revision = 2 and put_back = 1)"
    ),
)
REMOVAL_ENTRY = _table(
    "removal_entry",
    sa.Column("removal", sa.ForeignKey("removal.id"), primary_key=True),
    sa.Column("position", sa.INTEGER, primary_key=True),
    _text("kind"),
    _text("thing"),
    sa.UniqueConstraint("removal", "kind", "thing"),
    sa.Index("removal_entry_thing", "kind", "thing"),
    sa.CheckConstraint(_one_of("kind", REMOVABLE)),
)

HISTORY = sa.Table(
    "history",
    METADATA,
    sa.Column("id", sa.INTEGER, primary_key=True),
    _text("at"),
    _names("person", "person"),
    _text("harness", optional=True),
    _text("session", optional=True),
    _text("kind", optional=True),
    _text("record", optional=True),
    _whole("revision", optional=True),
    _text("act", optional=True),
    sa.Column("event", sa.TEXT, nullable=True, index=True),
    _text("carries", optional=True),
    sa.UniqueConstraint("kind", "record", "revision"),
    sa.CheckConstraint(
        "(harness is null) = (session is null) "
        "and (harness is null or person is not null)"
    ),
    sa.CheckConstraint(
        "(event is null and carries is null and kind is not null "
        "and record is not null and revision is not null and act is not null) "
        "or (event is not null and carries is not null and kind is null "
        "and record is null and revision is null and act is null)"
    ),
    sqlite_strict=True,
    sqlite_autoincrement=True,
)
"""History, in the order of an id that is never given twice: a line is a change or an event."""

HISTORY_ABOUT = _table(
    "history_about",
    sa.Column("line", sa.ForeignKey("history.id"), primary_key=True),
    sa.Column("kind", sa.TEXT, primary_key=True),
    sa.Column("thing", sa.TEXT, primary_key=True),
    sa.Index("history_about_thing", "kind", "thing"),
)
"""The things an event of History is about."""


RECORDS: dict[Kind, type[Record]] = {
    model.record_kind: model
    for model in (
        Institution,
        Farm,
        Orchard,
        Crop,
        Accession,
        Family,
        Plant,
        Capture,
        Sample,
        Dataset,
        Item,
        Person,
        Tier,
        Assignment,
        Window,
        SavedView,
        Removal,
    )
}
"""The model of each kind of record."""

TABLES: dict[Kind, sa.Table] = {
    kind: METADATA.tables[kind] for kind in RECORDS
}
"""The table of each kind of record."""


class Reference(NamedTuple):
    """A field of a record that names another: its column, the kind it names, and which of two.

    ``along`` is whether the record goes when the named one goes.
    """

    column: str
    to: Kind
    along: bool


_KIND_OF_TABLE: dict[str, Kind] = {
    table.name: kind for kind, table in TABLES.items()
}

REFERENCES: dict[Kind, tuple[Reference, ...]] = {
    kind: tuple(
        Reference(
            column.name,
            _KIND_OF_TABLE[key.column.table.name],
            column.info["along"],
        )
        for column in table.columns
        for key in column.foreign_keys
    )
    for kind, table in TABLES.items()
}
"""Each reference a kind of record holds in a column. Its picks and what a removal lists are
beside these."""

GROUPS: dict[Kind, dict[str, dict[str, str]]] = {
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
"""The column of each field of a value that holds several, by kind and by the value's field."""


@dataclass(frozen=True)
class Entries:
    """How the entries of a record's list lie in a table of their own.

    ``owner`` is the column that names the record. ``listed`` answers a record's entries in order,
    ``held`` the record's fields they make, ``columns`` an entry's columns, ``entry`` the entry a
    row holds, and ``fixed`` the columns every entry of one record shares.
    """

    table: sa.Table
    owner: str
    fields: tuple[str, ...]
    listed: Callable[[Any], Sequence[Any]]
    held: Callable[[Sequence[Any]], dict[str, Any]]
    columns: Callable[[Any], dict[str, Any]]
    entry: Callable[[sa.RowMapping], Any]
    fixed: Callable[[Any], dict[str, Any]] = lambda _record: {}
    kind: Kind | None = None

    def rows(self, record: Record) -> list[dict[str, Any]]:
        """Return the rows of ``record``'s entries, numbered from 1 where their order is kept."""
        numbered = "position" in self.table.c
        return [
            {
                self.owner: record.id,
                **({"position": position} if numbered else {}),
                **({"owner_kind": self.kind} if self.kind else {}),
                **self.fixed(record),
                **self.columns(entry),
            }
            for position, entry in enumerate(self.listed(record), 1)
        ]

    def of(self, owners: sa.ColumnElement[bool]) -> sa.ColumnElement[bool]:
        """Return the condition that a row belongs to a record of this kind ``owners`` names."""
        if self.kind is None:
            return owners
        return sa.and_(self.table.c.owner_kind == self.kind, owners)


def _one_field(
    field: str,
) -> dict[str, Any]:
    """Return the parts of :class:`Entries` that say its entries are one field of the record."""
    return {
        "fields": (field,),
        "listed": lambda record: getattr(record, field),
        "held": lambda entries: {field: tuple(entries)},
    }


def _pick_columns(pick: Pick) -> dict[str, Any]:
    if isinstance(pick, YearPick):
        return {"kind": pick.kind, "thing": None, "number": pick.number}
    return {"kind": pick.kind, "thing": pick.id, "number": None}


def _pick_of(row: sa.RowMapping) -> Pick:
    if row["number"] is not None:
        return YearPick(number=row["number"])
    return Thing(kind=row["kind"], id=row["thing"])


def _picks(kind: Kind, field: str) -> Entries:
    return Entries(
        table=_pick,
        owner="owner",
        kind=kind,
        columns=_pick_columns,
        entry=_pick_of,
        **_one_field(field),
    )


ENTRIES: dict[Kind, Entries] = {
    "accession": Entries(
        table=_accession_synonym,
        owner="accession",
        columns=lambda name: {"name": name},
        entry=lambda row: row["name"],
        **_one_field("synonyms"),
    ),
    "tier": Entries(
        table=_tier_act,
        owner="tier",
        columns=lambda act: {"act": act},
        entry=lambda row: row["act"],
        **_one_field("acts"),
    ),
    "item": Entries(
        table=_item_file,
        owner="item",
        columns=lambda file: {"path": file.path, "sha256": file.sha256},
        entry=lambda row: ItemFile(path=row["path"], sha256=row["sha256"]),
        fixed=lambda item: {"dataset": item.dataset},
        **_one_field("files"),
    ),
    "window": _picks("window", "home_view"),
    "assignment": _picks("assignment", "scope"),
    "saved_view": _picks("saved_view", "picks"),
    "removal": Entries(
        table=REMOVAL_ENTRY,
        owner="removal",
        fields=("thing", "with_it"),
        listed=lambda removal: (removal.thing, *removal.with_it),
        held=lambda things: {"thing": things[0], "with_it": things[1:]},
        columns=lambda thing: {"kind": thing.kind, "thing": thing.id},
        entry=lambda row: Thing(kind=row["kind"], id=row["thing"]),
    ),
}
"""The list of each kind of record that holds one."""


def row_of(record: Record) -> dict[str, Any]:
    """Return ``record``'s row in its table, its list apart."""
    kind = record.record_kind
    listed = ENTRIES[kind].fields if kind in ENTRIES else ()
    row = record.model_dump(exclude=set(listed))
    for field, columns in GROUPS.get(kind, {}).items():
        value = row.pop(field)
        row |= {
            column: None if value is None else value[inner]
            for inner, column in columns.items()
        }
    return row


def record_of[R: Record](
    model: type[R], row: sa.RowMapping, entries: Sequence[Any]
) -> R:
    """Return the record a ``row`` of its table and the ``entries`` of its list hold."""
    kind = model.record_kind
    values = {name: value for name, value in row.items() if name != "only"}
    for field, columns in GROUPS.get(kind, {}).items():
        group = {
            inner: values.pop(column) for inner, column in columns.items()
        }
        values[field] = (
            None if all(v is None for v in group.values()) else group
        )
    if kind in ENTRIES:
        values |= ENTRIES[kind].held(entries)
    return model.model_validate(values)
