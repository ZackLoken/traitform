"""The institution's records: what each holds, as it is written and as it is read back.

A record is made in code or read from the store and never changed in place: a change is a copy
(``model_copy``) that the store validates as it writes it. An id that names another record is a
reference, and :mod:`traitform_store.tables` says to which kind each one leads.
"""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Callable
from datetime import date
from typing import Annotated, ClassVar, Literal, Self, get_args

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from traitform_store.places import FilePath, Place
from traitform_store.values import FiniteJsonObject

Kind = Literal[
    "institution",
    "farm",
    "orchard",
    "crop",
    "accession",
    "family",
    "plant",
    "capture",
    "sample",
    "dataset",
    "item",
    "person",
    "tier",
    "assignment",
    "window",
    "saved_view",
    "removal",
]
"""What a record is, and the name of the table it lies in."""

NEVER_REMOVED: tuple[Kind, ...] = (
    "institution",
    "person",
    "window",
    "removal",
)
"""The kinds no removal may list."""

REMOVABLE: tuple[Kind, ...] = tuple(
    kind for kind in get_args(Kind) if kind not in NEVER_REMOVED
)
"""The kinds a removal may list."""

_LADDER_KINDS: tuple[str, ...] = (
    "farm",
    "orchard",
    "plant",
    "crop",
    "accession",
    "family",
)

PICK_KINDS: dict[Kind, tuple[str, ...]] = {
    "window": ("farm", "orchard", "crop"),
    "assignment": _LADDER_KINDS,
    "saved_view": (*_LADDER_KINDS, "year", "capture"),
}
"""What each record that holds picks may pick."""


def new_id() -> str:
    """Return an id no record has: 32 lowercase hexadecimal digits."""
    return uuid.uuid4().hex


def _real_day(day: str) -> str:
    date.fromisoformat(day)
    return day


Id = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{32}$")]
"""A record's id: 32 lowercase hexadecimal digits."""

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
"""Text as typed, its ends trimmed, never empty."""

Day = Annotated[
    str,
    StringConstraints(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"),
    AfterValidator(_real_day),
]
"""A calendar day, ``YYYY-MM-DD``."""

YearNumber = Annotated[int, Field(ge=1000, le=9999)]
"""A calendar year of four digits."""

Sha256 = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
"""A file's sha256: 64 lowercase hexadecimal digits."""

_Finite = Annotated[float, Field(allow_inf_nan=False)]


class _Value(BaseModel):
    """A value that is never changed in place, with no field but those it states."""

    model_config = ConfigDict(
        frozen=True, extra="forbid", revalidate_instances="always"
    )


class Thing(_Value):
    """One record, named by its kind and its id."""

    kind: Kind
    id: Id


class YearPick(_Value):
    """A calendar year, picked on the time ladder."""

    kind: Literal["year"] = "year"
    number: YearNumber


Pick = Annotated[Thing | YearPick, Field(discriminator="kind")]
"""One thing selected on a ladder, or one year."""


def _in_order(thing: Thing | YearPick) -> tuple[str, str]:
    return thing.kind, (
        str(thing.number) if isinstance(thing, YearPick) else thing.id
    )


def _once_each[T: Thing | YearPick](things: tuple[T, ...]) -> tuple[T, ...]:
    return tuple(sorted(set(things), key=_in_order))


def _picks_of(
    owner: Kind,
) -> Callable[[tuple[Pick, ...]], tuple[Pick, ...]]:
    """Return the check that ``owner`` may hold each pick, which answers them once each, sorted."""

    def checked(picks: tuple[Pick, ...]) -> tuple[Pick, ...]:
        allowed = PICK_KINDS[owner]
        for pick in picks:
            if pick.kind not in allowed:
                raise ValueError(
                    f"a {owner} picks none of the kind {pick.kind!r}; it may pick "
                    f"{', '.join(allowed)}"
                )
        return _once_each(picks)

    return checked


def _texts_once(texts: tuple[str, ...]) -> tuple[str, ...]:
    return tuple(sorted(set(texts)))


TextSet = Annotated[tuple[Text, ...], AfterValidator(_texts_once)]
"""Texts with no order and none twice, answered sorted."""

ThingSet = Annotated[tuple[Thing, ...], AfterValidator(_once_each)]
"""Things with no order and none twice, answered sorted."""


class Record(_Value):
    """What every record holds: its id, and the revision it was read at, 0 before it is stored."""

    record_kind: ClassVar[Kind]

    id: Id = Field(default_factory=new_id)
    revision: int = Field(default=0, ge=0)


def thing_of(record: Record) -> Thing:
    """Return the kind and the id that name ``record``."""
    return Thing(kind=record.record_kind, id=record.id)


class CoordinateSystem(_Value):
    """A coordinate system, as the authority that defines it and its code there."""

    authority: Text
    code: Text


class Institution(Record):
    """The institution, of which a store holds one, with the units and coordinates it shows."""

    record_kind = "institution"

    name: Text
    shows_lengths_in: Text
    shows_areas_in: Text
    shows_positions_in: CoordinateSystem


class Farm(Record):
    """A group of orchards in one location."""

    record_kind = "farm"

    name: Text


class Orchard(Record):
    """An orchard, with the farm it is on where it is on one."""

    record_kind = "orchard"

    name: Text
    farm: Id | None = None


class Crop(Record):
    """A crop."""

    record_kind = "crop"

    name: Text


class Accession(Record):
    """An accession of a crop, with its other names and its pedigree as read."""

    record_kind = "accession"

    name: Text
    crop: Id
    synonyms: TextSet = ()
    seed_parent: Id | None = None
    pollen_parent: Id | None = None
    cross_type: Text | None = None


class Family(Record):
    """A cross or a family, as the field app holds it."""

    record_kind = "family"

    name: Text
    kind: Literal["cross", "family"]


class Retired(_Value):
    """The year a plant was retired, and why."""

    year: YearNumber
    reason: Text


class Position(_Value):
    """Where a plant stands, in the frame and at the epoch it was read in, and how it was found.

    ``epoch`` is a decimal year.
    """

    latitude: Annotated[_Finite, Field(ge=-90, le=90)]
    longitude: Annotated[_Finite, Field(ge=-180, le=180)]
    frame: Text | None = None
    epoch: _Finite | None = None
    found_by: Text


class Plant(Record):
    """A plant of an orchard, at a row and a column or at none.

    It is of its accession's crop, and holds a crop of its own where it has no accession and only
    then. A replacement is a second plant at the same row and column, of the next generation.
    """

    record_kind = "plant"

    name: Text
    orchard: Id
    row: int | None = None
    column: int | None = None
    generation: int = Field(default=1, ge=1)
    accession: Id | None = None
    crop: Id | None = None
    family: Id | None = None
    retired: Retired | None = None
    position: Position | None = None

    @model_validator(mode="after")
    def _whole(self) -> Self:
        if (self.row is None) != (self.column is None):
            raise ValueError(
                "a plant has a row and a column, or neither of them"
            )
        if (self.accession is None) == (self.crop is None):
            raise ValueError(
                "a plant has an accession, or a crop where it has none, and never both"
            )
        return self


class Capture(Record):
    """A day in an orchard on which photographs were taken, each unknown until it is given."""

    record_kind = "capture"

    date: Day | None = None
    date_from_metadata: bool | None = None
    orchard: Id | None = None

    @model_validator(mode="after")
    def _whole(self) -> Self:
        if (self.date is None) != (self.date_from_metadata is None):
            raise ValueError(
                "a capture with a date says whether its images gave it, and one with none does not"
            )
        return self


class Sample(Record):
    """Something collected from a plant or of an accession, with its bag's label."""

    record_kind = "sample"

    collected_on: Day
    plant: Id | None = None
    accession: Id | None = None
    label: Text | None = None
    bags: Annotated[int, Field(ge=1)] | None = None

    @model_validator(mode="after")
    def _whole(self) -> Self:
        if (self.plant is None) == (self.accession is None):
            raise ValueError("a sample is of a plant or of an accession")
        if self.bags is not None and self.label is None:
            raise ValueError("a sample counts bags only under a label")
        return self


class Dataset(Record):
    """Files in one folder."""

    record_kind = "dataset"

    name: Text
    place: Place


class ItemFile(_Value):
    """A file of an item: its path relative to the dataset's place, and the sum of its bytes."""

    path: FilePath
    sha256: Sha256


ItemKind = Literal["photograph", "orthomosaic", "height model", "point cloud"]
"""What an item is."""


class Item(Record):
    """One photograph, orthomosaic, height model or point cloud of a dataset.

    Its files stand in the order that matters where there are several.
    """

    record_kind = "item"

    dataset: Id
    kind: ItemKind
    files: Annotated[tuple[ItemFile, ...], Field(min_length=1)]
    capture: Id | None = None
    sample: Id | None = None

    @model_validator(mode="after")
    def _whole(self) -> Self:
        paths = Counter(file.path for file in self.files)
        twice = [path for path, times in paths.items() if times > 1]
        if twice:
            raise ValueError(f"an item lists the file {twice[0]!r} twice")
        return self


class Person(Record):
    """A person, with what names them to a sign-in, the field app and the plant database."""

    record_kind = "person"

    name: Text
    sign_in: Text | None = None
    field_app_slug: Text | None = None
    plant_database_user: Text | None = None
    active: bool


class Tier(Record):
    """A named set of acts: every one there is, or those it lists by name."""

    record_kind = "tier"

    name: Text
    every_act: bool
    acts: TextSet = ()

    @model_validator(mode="after")
    def _whole(self) -> Self:
        if self.every_act and self.acts:
            raise ValueError("a tier that allows every act lists none")
        return self


class Assignment(Record):
    """A tier given to a person, everywhere or over the things its scope picks."""

    record_kind = "assignment"

    person: Id
    tier: Id
    everywhere: bool
    scope: Annotated[
        tuple[Pick, ...], AfterValidator(_picks_of("assignment"))
    ] = ()

    @model_validator(mode="after")
    def _whole(self) -> Self:
        if self.everywhere and self.scope:
            raise ValueError("an assignment that is everywhere picks nothing")
        return self


class Window(Record):
    """What a person's window opens with. Its id is the person's."""

    record_kind = "window"

    home_view: Annotated[
        tuple[Pick, ...], AfterValidator(_picks_of("window"))
    ] = ()


class SavedView(Record):
    """A named set of picks."""

    record_kind = "saved_view"

    name: Text
    picks: Annotated[
        tuple[Pick, ...], AfterValidator(_picks_of("saved_view"))
    ] = ()


def _refuse_never_removed(thing: Thing) -> Thing:
    if thing.kind not in REMOVABLE:
        raise ValueError(f"a thing of the kind {thing.kind!r} is not removed")
    return thing


_Removable = Annotated[Thing, AfterValidator(_refuse_never_removed)]


class Removal(Record):
    """A thing that was removed with what went along with it, and whether it was put back."""

    record_kind = "removal"

    thing: _Removable
    with_it: ThingSet = ()
    put_back: bool
    reason: Text | None = None


class RemovalList(_Value):
    """What removing ``thing`` takes: the things that go along with it, and the others that use any.

    It is what a person confirms, and what the removal compares with what it finds.
    """

    thing: _Removable
    with_it: ThingSet
    used_by: ThingSet


class Maker(_Value):
    """Who makes a change: a person, the agent working for a person, or the application.

    The agent states its harness and its session, and the person it works for. The application
    states none of the three.
    """

    person: Id | None
    harness: Text | None
    session: Text | None

    @model_validator(mode="after")
    def _one_of_three(self) -> Self:
        if (self.harness is None) != (self.session is None) or (
            self.harness is not None and self.person is None
        ):
            raise ValueError(
                "a maker is a person, or a harness with its session and the person it works for, "
                "or the application, which states none of them"
            )
        return self

    @classmethod
    def a_person(cls, person: str) -> Self:
        """Return the person of the id ``person`` as a maker."""
        return cls(person=person, harness=None, session=None)

    @classmethod
    def the_agent(cls, person: str, harness: str, session: str) -> Self:
        """Return the agent in ``session`` of ``harness``, working for ``person``, as a maker."""
        return cls(person=person, harness=harness, session=session)


APPLICATION = Maker(person=None, harness=None, session=None)
"""The application as a maker."""


class _Line(_Value):
    """What every line of History holds: its id, its time in UTC, and its maker."""

    id: int
    at: str
    maker: Maker


class Change(_Line):
    """A line that says a record was saved: which, the revision that left, and by which act."""

    line: Literal["change"] = "change"
    record: Thing
    revision: int
    act: Text


class Event(_Line):
    """A line that says something happened that changed no record."""

    line: Literal["event"] = "event"
    name: Text
    about: ThingSet
    carries: FiniteJsonObject


class HistoryPage(_Value):
    """Lines of History, and the id the page ended at, from which the next page is read.

    ``ended_at`` of an empty page is the id it was read from, or nothing where there was none.
    """

    lines: tuple[Annotated[Change | Event, Field(discriminator="line")], ...]
    ended_at: int | None


class ViewCount(_Value):
    """How many things of a kind in view are of an orchard and a year, each nothing if unknown."""

    kind: Literal["plant", "capture", "sample", "item"]
    orchard: Id | None
    year: YearNumber | None
    count: int
