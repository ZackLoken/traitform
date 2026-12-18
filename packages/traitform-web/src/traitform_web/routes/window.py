"""The window's routes over the institution's store.

They serve the first run, who is working, the view, problems, what completed, and Files.

Each acts on the institution the backend opened as it started (``app.state.window``). Before the
institution is named every route but the first run's and its coordinate systems answers 409. A
route that changes something builds its maker from the person the page sends in
:data:`PERSON_HEADER` and calls a door.
"""

from __future__ import annotations

import functools
from pathlib import Path
from typing import Annotated, Literal

from fastapi import (
    APIRouter,
    Depends,
    Header,
    HTTPException,
    Query,
    Request,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

import traitform_store as ts
from traitform_mcp.institution import doors, files, problems
from traitform_mcp.institution.view import LadderCount, ladder_counts
from traitform_mcp.source import SourceUnknownError
from traitform_web.routes._body_common import EmptyBodyPayload
from traitform_web.window import Window

router = APIRouter(tags=["window"])

PERSON_HEADER = "X-Traitform-Person"
"""The header a page sends the id of the person working at it in."""

NOT_NAMED = "No institution named yet"
"""What a route answers before the institution is named, in the words of the design's states."""

FOUND_AT_MOST = 12
"""How many accessions and families a search of the plant ladder shows, as the mockup's ladder
shows; each is counted with a query of its own."""

NOTIFICATIONS_PAGE = 50
"""How many lines of what completed and what was mended a page of Notifications reads: provisional,
a page that fills the pane."""

SHOWN_FILE_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
}
"""What every file Files sends carries: no guessing of its type, and a policy that runs nothing."""


def _window(request: Request) -> Window:
    window: Window = request.app.state.window
    return window


def _store(window: Annotated[Window, Depends(_window)]) -> ts.InstitutionStore:
    if window.store is None:
        raise HTTPException(409, NOT_NAMED)
    return window.store


def _maker(
    person: Annotated[str, Header(alias=PERSON_HEADER)],
) -> ts.Maker:
    return ts.Maker.a_person(person)


WindowOf = Annotated[Window, Depends(_window)]
StoreOf = Annotated[ts.InstitutionStore, Depends(_store)]
MakerOf = Annotated[ts.Maker, Depends(_maker)]

_PICK: TypeAdapter[ts.Pick] = TypeAdapter(ts.Pick)


def _picks(spelled: tuple[str, ...]) -> list[ts.Pick]:
    """Read each ``kind:id`` or ``year:<number>`` of ``spelled`` as a pick; else answer 422."""
    picks = []
    for one in spelled:
        kind, _, of = one.partition(":")
        try:
            picks.append(
                _PICK.validate_python(
                    {"kind": kind, "number": of}
                    if kind == "year"
                    else {"kind": kind, "id": of}
                )
            )
        except ValidationError as exc:
            raise HTTPException(422, f"{one!r} is no pick: {exc}") from exc
    return picks


PicksOf = Annotated[tuple[str, ...], Query(alias="pick")]


class PersonShown(BaseModel):
    """A person who may be the one working."""

    id: str
    name: str


class SourceShown(BaseModel):
    """Where the running code is from: its commit, and whether it differs from it."""

    kind: Literal["known"] = "known"
    commit: str
    changed: bool


class SourceRefused(BaseModel):
    """Why where the running code is from cannot be told."""

    kind: Literal["refused"] = "refused"
    refused: str


class WindowShown(BaseModel):
    """What the window opens with: the institution or nothing, its folder, and its people.

    ``source`` is where the running code is from, or why that cannot be told.
    """

    institution: ts.Institution | None
    folder: str
    people: list[PersonShown]
    source: Annotated[SourceShown | SourceRefused, Field(discriminator="kind")]


def _shown(window: Window) -> WindowShown:
    store = window.store
    institution, people = None, []
    if store is not None:
        with store.read() as reading:
            institution = reading.institution()
        people = [
            PersonShown(id=person.id, name=person.name)
            for person in doors.active_people(store)
        ]
    return WindowShown(
        institution=institution,
        folder=str(window.folders.institution),
        people=people,
        source=SourceRefused(refused=str(window.source))
        if isinstance(window.source, SourceUnknownError)
        else SourceShown(
            commit=window.source.commit,
            changed=window.source.changes is not None,
        ),
    )


@router.get("/api/window")
def window_shown(window: WindowOf) -> WindowShown:
    """Answer what the window opens with."""
    return _shown(window)


class FirstRun(BaseModel):
    """What the first run asks: the institution's name, units and coordinates, and who works."""

    model_config = ConfigDict(extra="forbid")

    name: str
    shows_lengths_in: str
    shows_areas_in: str
    shows_positions_in: ts.CoordinateSystem
    person: str


@router.post("/api/institution")
async def name_institution(asked: FirstRun, window: WindowOf) -> WindowShown:
    """Name the institution in the backend's folder, its first person the one ``asked`` names.

    Then look for problems. Answers 409 once one is named, and 422 for what a record refuses.
    """
    try:
        institution = ts.Institution(
            name=asked.name,
            shows_lengths_in=asked.shows_lengths_in,
            shows_areas_in=asked.shows_areas_in,
            shows_positions_in=asked.shows_positions_in,
        )
        person = ts.Person(name=asked.person, active=True)
    except ValidationError as exc:
        raise HTTPException(422, str(exc)) from exc
    try:
        window.store = doors.name_institution(
            window.folders.institution, institution, person
        )
    except ts.InstitutionNamedError as exc:
        raise HTTPException(409, str(exc)) from exc
    await window.look_again()
    return _shown(window)


class CoordinateSystemShown(BaseModel):
    """A coordinate system to choose: its authority, its code there and its name."""

    authority: str
    code: str
    name: str


@functools.cache
def _coordinate_systems() -> tuple[CoordinateSystemShown, ...]:
    from pyproj.database import query_crs_info
    from pyproj.enums import PJType

    return tuple(
        CoordinateSystemShown(
            authority=info.auth_name, code=info.code, name=info.name
        )
        for info in query_crs_info(
            auth_name="EPSG",
            pj_types=[PJType.GEOGRAPHIC_2D_CRS, PJType.PROJECTED_CRS],
        )
        if not info.deprecated
    )


@router.get("/api/coordinate-systems")
def coordinate_systems(
    find: Annotated[str, Query(min_length=1)],
) -> list[CoordinateSystemShown]:
    """Answer each coordinate system of the EPSG whose code or name holds ``find``.

    One whose code or name is ``find`` comes first, then those that begin with it, each group
    shortest name first.
    """
    found = find.casefold()

    def nearness(system: CoordinateSystemShown) -> tuple[bool, bool, int]:
        name = system.name.casefold()
        return (
            found not in (system.code, name),
            not (system.code.startswith(found) or name.startswith(found)),
            len(name),
        )

    return sorted(
        (
            system
            for system in _coordinate_systems()
            if found in system.code or found in system.name.casefold()
        ),
        key=nearness,
    )


class Opened(BaseModel):
    """A person's page started: when it last did before, or nothing, and their home view."""

    last_opened: str | None
    home_view: tuple[ts.Pick, ...]


@router.post("/api/window/opened")
def window_opened(
    store: StoreOf, maker: MakerOf, payload: EmptyBodyPayload
) -> Opened:
    """Say in History that the person's page started; answer when it last did, and their view."""
    last = doors.open_window(store, maker)
    with store.read() as reading:
        mine = reading.read(ts.Window, str(maker.person))
    return Opened(last_opened=last, home_view=mine.home_view)


class NewPerson(BaseModel):
    """A person to add, who may then be the one working."""

    model_config = ConfigDict(extra="forbid")

    name: str


@router.post("/api/people")
def add_person(
    asked: NewPerson, store: StoreOf, maker: MakerOf
) -> PersonShown:
    """Add an active person by the person working, through the door that sets tiers.

    Answers 403 where they may not set tiers.
    """
    try:
        person = ts.Person(name=asked.name, active=True)
    except ValidationError as exc:
        raise HTTPException(422, str(exc)) from exc
    try:
        doors.set_tiers(store, maker, [person])
    except ts.NotAllowedError as exc:
        raise HTTPException(403, str(exc)) from exc
    return PersonShown(id=person.id, name=person.name)


class LadderValue(BaseModel):
    """A value of a ladder: its pick, its name, its farm for an orchard, and what it holds."""

    pick: ts.Pick
    name: str
    farm: str | None
    count: int


def _named(reading: ts.Reading, counted: LadderCount) -> LadderValue:
    pick = counted.pick
    if isinstance(pick, ts.YearPick):
        return LadderValue(
            pick=pick, name=str(pick.number), farm=None, count=counted.count
        )
    record = reading.read(ts.RECORDS[pick.kind], pick.id)
    assert isinstance(
        record, ts.Farm | ts.Orchard | ts.Crop | ts.Accession | ts.Family
    )
    return LadderValue(
        pick=pick,
        name=record.name,
        farm=record.farm if isinstance(record, ts.Orchard) else None,
        count=counted.count,
    )


def _found(
    records: list[ts.Accession] | list[ts.Family], found: str
) -> list[ts.Thing]:
    return [
        ts.thing_of(record)
        for record in records
        if found in record.name.casefold()
    ][:FOUND_AT_MOST]


@router.get("/api/ladders")
def ladders(
    store: StoreOf,
    pick: PicksOf = (),
    find: str = "",
) -> list[LadderValue]:
    """Answer each value of the ladders with what it holds within the rest of the view ``pick`` is.

    The accessions and families picked are counted too, and those whose names hold ``find``, at
    most :data:`FOUND_AT_MOST` of each and none for an empty ``find``.
    """
    picks = _picks(pick)
    found = find.strip().casefold()
    with store.read() as reading:
        picked = [
            one
            for one in picks
            if isinstance(one, ts.Thing)
            and one.kind in ("accession", "family")
        ]
        also = picked + [
            thing
            for thing in (
                [
                    *_found(reading.find(ts.Accession), found),
                    *_found(reading.find(ts.Family), found),
                ]
                if found
                else []
            )
            if thing not in picked
        ]
        return [
            _named(reading, counted)
            for counted in ladder_counts(reading, picks, also)
        ]


class Named(BaseModel):
    """A record's id and name."""

    id: str
    name: str


class ViewShown(BaseModel):
    """What is in view: each count by kind, orchard and year, and the names of the orchards."""

    counts: list[ts.ViewCount]
    orchards: list[Named]


@router.get("/api/view")
def in_view(store: StoreOf, pick: PicksOf = ()) -> ViewShown:
    """Answer what the picks ``pick`` spells put in view."""
    picks = _picks(pick)
    with store.read() as reading:
        return ViewShown(
            counts=reading.counts_in_view(picks),
            orchards=[
                Named(id=orchard.id, name=orchard.name)
                for orchard in reading.find(ts.Orchard)
            ],
        )


@router.get("/api/saved-views")
def saved_views(store: StoreOf, maker: MakerOf) -> list[ts.SavedView]:
    """Answer the person's saved views, whose first line of History they made."""
    with store.read() as reading:
        return [
            view
            for view in reading.find(ts.SavedView)
            if reading.first_change(ts.thing_of(view)).maker.person
            == maker.person
        ]


class NewView(BaseModel):
    """A view to save: its name and its picks."""

    model_config = ConfigDict(extra="forbid")

    name: str
    picks: list[ts.Pick] = Field(min_length=1)


@router.post("/api/saved-views")
def save_view(
    asked: NewView, window: WindowOf, store: StoreOf, maker: MakerOf
) -> ts.SavedView:
    """Save the person's view, through the door that adds."""
    try:
        view = ts.SavedView(name=asked.name, picks=tuple(asked.picks))
    except ValidationError as exc:
        raise HTTPException(422, str(exc)) from exc
    (saved,) = doors.add(store, maker, window.folders, [view])
    assert isinstance(saved, ts.SavedView)
    return saved


class ProblemsShown(BaseModel):
    """What the last look found, worst first, and why History could not take it, or nothing."""

    problems: tuple[problems.Problem, ...]
    not_recorded: str | None


def _problems_shown(look: problems.Look) -> ProblemsShown:
    return ProblemsShown(
        problems=look.problems, not_recorded=look.not_recorded
    )


@router.get("/api/problems", dependencies=[Depends(_store)])
async def problems_found(window: WindowOf) -> ProblemsShown:
    """Answer what the last look found, looking first where none has run."""
    look = (
        window.look if window.look is not None else await window.look_again()
    )
    return _problems_shown(look)


@router.post("/api/problems/retry", dependencies=[Depends(_store)])
async def retry(window: WindowOf, payload: EmptyBodyPayload) -> ProblemsShown:
    """Look again, as the application, and answer what it found."""
    return _problems_shown(await window.look_again())


def _notified(
    store: ts.InstitutionStore, before: int | None
) -> ts.HistoryPage:
    with store.read() as reading:
        return reading.history(
            limit=NOTIFICATIONS_PAGE,
            events=[*problems.COMPLETED, problems.PROBLEM_ENDED],
            before=before,
        )


@router.get("/api/notifications")
def notifications(store: StoreOf, before: int | None = None) -> ts.HistoryPage:
    """Answer a page of what completed and of the problems that ended, newest first.

    ``before`` is the id an earlier page ended at.
    """
    return _notified(store, before)


class Overview(BaseModel):
    """How many lines Notifications lists that came since the person's page last started."""

    new_since: int


@router.get("/api/overview")
def overview(store: StoreOf, since: str | None = None) -> Overview:
    """Count the lines Notifications lists after the time ``since``, or ever where it is nothing."""
    counted, before = 0, None
    while True:
        page = _notified(store, before)
        newer = [
            line for line in page.lines if since is None or line.at > since
        ]
        counted += len(newer)
        if (
            len(newer) < len(page.lines)
            or len(page.lines) < NOTIFICATIONS_PAGE
        ):
            return Overview(new_since=counted)
        before = page.ended_at


@router.get("/api/files", dependencies=[Depends(_store)])
def listed(path: str, window: WindowOf) -> list[files.FileEntry]:
    """Answer what Files shows in the folder ``path`` of the institution's folder, ``.`` its own.

    Answers 403 for a folder Files leaves out and 404 for what is no folder.
    """
    try:
        return files.list_folder(window.folders, path)
    except ts.PlaceRefusedError as exc:
        raise HTTPException(403, str(exc)) from exc
    except (FileNotFoundError, NotADirectoryError) as exc:
        raise HTTPException(404, str(exc)) from exc


@router.get("/api/files/read", dependencies=[Depends(_store)])
def read_file(path: str, window: WindowOf) -> FileResponse:
    """Send the file ``path`` of the institution's folder, in parts where the browser asks.

    A picture and text go with their media type; anything else as an attachment of no stated
    type. Each carries :data:`SHOWN_FILE_HEADERS`. Answers 403 for a file Files leaves out and
    404 for what is no file.
    """
    try:
        shown = files.file_to_read(window.folders, path)
    except ts.PlaceRefusedError as exc:
        raise HTTPException(403, str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc)) from exc
    if shown.media_type is not None:
        return FileResponse(
            shown.path,
            media_type=shown.media_type,
            headers=SHOWN_FILE_HEADERS,
            content_disposition_type="inline",
        )
    attached = FileResponse(
        shown.path, headers=SHOWN_FILE_HEADERS, filename=Path(path).name
    )
    del attached.headers["content-type"]
    return attached


@router.websocket("/ws/window")
async def window_socket(websocket: WebSocket) -> None:
    """Tell the page each time the list of problems changed; a frame it sends is dropped."""
    window: Window = websocket.app.state.window
    await websocket.accept()
    window.sockets.add(websocket)
    try:
        async for _ in websocket.iter_text():
            pass
    except WebSocketDisconnect:
        pass
    finally:
        window.sockets.discard(websocket)
