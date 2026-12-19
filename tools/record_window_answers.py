"""Record what the window's routes answer over the made-up programs, for the frontend's tests.

Each program is made through ``programs.make_program`` (the first run is a folder with nothing in
it) and served by the web app, and each request the frontend's tests make is sent as the page
sends it, with the window's key and the person working and, where a route acts for them, without
the person. One program is asked by a page that holds no key. What differs from one making to
the next (ids, times, the folder, a window key) is written in one spelling, the first three by
:func:`steady`. The code is served as from :data:`SOURCE`, whatever checkout records it.

    python -m tools.record_window_answers
"""

from __future__ import annotations

import base64
import functools
import json
import re
import shutil
import tempfile
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path, PurePath
from typing import TYPE_CHECKING, Any

from fastapi.testclient import TestClient

import traitform_store as ts
from tests import FRONTEND_SRC, formatted, write_generated
from traitform_mcp.institution import doors, problems, programs
from traitform_mcp.source import Source
from traitform_web.app import app
from traitform_web.routes.window import NOTIFICATIONS_PAGE, PERSON_HEADER
from traitform_web.trust_boundary import (
    ENTER_PATH,
    WAY_IN_SECONDS,
    keys,
    new_key,
    way_in_code,
)
from traitform_web.window import Window

if TYPE_CHECKING:
    from collections.abc import Callable

RECORDED_PATH = FRONTEND_SRC / "test" / "answers.generated.json"

START_KEY = new_key()
"""The start key the app is recorded under, which signs each recorder's way in."""

STEADY_KEY = "a-recorded-window-key"
"""The window key a record states a way in was answered: made up, since each making's differs."""

ORIGIN = {"Origin": "http://127.0.0.1"}
"""The Origin a browser on the backend's own page sends with a change."""

FIRST_RUN: dict[str, Any] = {
    "name": "Made-up Institute",
    "shows_lengths_in": "m",
    "shows_areas_in": "ha",
    "shows_positions_in": {"authority": "EPSG", "code": "4326"},
    "person": "Ada",
}
"""The first run's answers: made up, with the coordinate system the made-up programs use."""

FREE_BYTES = {"trouble": 0}
"""How much the made-up drives have free: none on trouble's, so both its drives are nearly full,
and on the others :data:`PLENTY`."""

PLENTY = 2**60
"""Bytes free on a made-up drive with room for any backup: made up, past any drive sold."""

STEADY_TIME = datetime(2026, 12, 1, 9, tzinfo=UTC)
"""The first time a record states; each later time is a minute after the one before: made up."""

STORE_SIZE = 2**20
"""The size a record states the store is: made up, since the store's own differs at each making."""

SOURCE = Source(repository=None, commit="0" * 40, changes=None)
"""Where a record states the code it runs is from: made up, a commit of a whole object name's
length with no changes, so that no checkout's own commit or refusal reaches the record."""

FILES = ("exports", "exports/values.csv", "exports/notes.docx")
"""A folder and the files of it Files' tests open: the export a made-up program writes, and a
document beside it that Files cannot show."""

REFUSED_PATHS = ("..", "./institution.db", "C:/Windows/win.ini", "gone.txt")
"""Paths Files' tests ask for that it refuses or does not find."""

ZIP_MADE_ON = 3
"""The system a made-up document's zip states it was made on: Unix, as the zip format numbers it,
whichever system records it."""

FILLED = NOTIFICATIONS_PAGE + 5
"""How many times the paged program's second drive fills and empties again since the page last
started: made up, so that the lines of a problem mended are a page of Notifications and five more,
and no page count is whole. One drive fills, so that no look mends two problems, whose lines it
writes in no set order."""

_STAMP = "%Y-%m-%dT%H:%M:%S.%fZ"


def _docx() -> bytes:
    """Return a document as a word processor saves one: a zip, which Files cannot show."""
    import io
    import zipfile

    member = zipfile.ZipInfo(
        "word/document.xml", date_time=STEADY_TIME.timetuple()[:6]
    )
    # zipfile states the system it runs on, 0 on Windows and 3 elsewhere, unless told.
    member.create_system = ZIP_MADE_ON
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as made:
        made.writestr(member, "<w:document/>")
    return out.getvalue()


@dataclass
class _Drives:
    """A measure of two made-up drives.

    The institution's folder is on one, with ``free`` bytes free, and every other folder on the
    second, with ``outside`` bytes free.
    """

    free: int
    outside: int

    def __call__(self, folder: Path) -> problems.Drive:
        """Return the drive ``folder`` is on."""
        if folder.name == programs.INSTITUTION:
            return problems.Drive(device=0, free=self.free)
        return problems.Drive(device=1, free=self.outside)


class _Recorder:
    """The requests sent over one program and what each was answered, by its request."""

    def __init__(
        self, institution: Path, environ: dict[str, str], drives: _Drives
    ) -> None:
        app.state.window = Window(
            folders=ts.folders_of(institution, environ),
            where=str(institution),
            kinds={
                problems.DATASET_NOT_FOUND: problems.datasets_not_found,
                problems.DRIVE_NEARLY_FULL: functools.partial(
                    problems.drives_nearly_full, measure=drives
                ),
            },
            source=SOURCE,
            store=None,
        )
        self.client = TestClient(app, base_url="http://127.0.0.1")
        window_key = keys.enter(way_in_code(START_KEY, WAY_IN_SECONDS))
        self.client.headers["Authorization"] = f"Bearer {window_key}"
        self.person: str | None = None
        self.answers: list[dict[str, Any]] = []

    def send(
        self,
        method: str,
        path: str,
        params: dict[str, Any] | None = None,
        body: dict[str, Any] | None = None,
        *,
        nobody_too: bool = False,
        kept: bool = True,
    ) -> dict[str, Any]:
        """Send a request as the person working, keep its answer where ``kept``, and return it.

        ``nobody_too`` sends it first with no person, and keeps that answer too.
        """
        asked = {"method": method, "path": path, "params": params or {}}
        if nobody_too:
            self.answers.append(
                {**asked, "person": False, **self._sent(asked, body, None)}
            )
        answer = self._sent(asked, body, self.person)
        if kept:
            self.answers.append({**asked, "person": True, **answer})
        return answer

    def _sent(
        self,
        asked: dict[str, Any],
        body: dict[str, Any] | None,
        person: str | None,
    ) -> dict[str, Any]:
        headers = {**ORIGIN, **({PERSON_HEADER: person} if person else {})}
        response = self.client.request(
            asked["method"],
            asked["path"],
            params=asked["params"],
            json=body,
            headers=headers,
        )
        kind = response.headers.get("content-type")
        answer: dict[str, Any] = {"status": response.status_code}
        if kind == "application/json":
            answer["body"] = response.json()
        else:
            answer["headers"] = {
                name: response.headers[name]
                for name in ("content-type", "content-disposition")
                if name in response.headers
            }
            answer["body"] = (
                response.text
                if kind is not None and kind.startswith("text/")
                else base64.b64encode(response.content).decode("ascii")
            )
        return answer

    def close(self) -> _Written:
        """Close the store the requests opened; return what its History holds."""
        window = app.state.window
        app.state.window = None
        written = _Written(added={}, lines=[], opened={})
        if window.store is not None:
            with window.store.read() as reading:
                lines = reading.history(limit=2**31, after=0).lines
            for line in lines:
                written.lines.append(line.id)
                if isinstance(line, ts.Change):
                    written.added.setdefault(line.record.id, line.id)
                elif line.name == doors.WINDOW_OPENED:
                    at = line.model_dump(mode="json")["at"]
                    written.opened.setdefault(at, line.id)
            window.store.close()
        return written


@dataclass
class _Written:
    """What a program's History holds.

    The line adding each record, every line's id, and the line saying a page started at each
    time one did.
    """

    added: dict[str, int]
    lines: list[int]
    opened: dict[str, int]


def _views(recorder: _Recorder, home: list[dict[str, Any]]) -> None:
    for picks in ([], home):
        spelled = {"pick": [_spelled(pick) for pick in picks]}
        recorder.send("GET", "/api/view", spelled)
        recorder.send("GET", "/api/ladders", spelled)


def _spelled(pick: dict[str, Any]) -> str:
    if pick["kind"] == "year":
        return f"year:{pick['number']}"
    return f"{pick['kind']}:{pick['id']}"


def _window(recorder: _Recorder) -> None:
    """Send what a page sends as it starts, as the program's first person."""
    shown = recorder.send("GET", "/api/window")["body"]
    recorder.person = shown["people"][0]["id"]
    opened = recorder.send(
        "POST", "/api/window/opened", body={}, nobody_too=True
    )
    _views(recorder, list(opened["body"]["home_view"]))
    recorder.send("GET", "/api/problems")
    recorder.send("GET", "/api/notifications")
    recorder.send("GET", "/api/saved-views", nobody_too=True)
    recorder.send("GET", "/api/files", {"path": "."})


def _first(folder: Path) -> list[dict[str, Any]]:
    institution = folder / programs.INSTITUTION
    institution.mkdir()
    recorder = _Recorder(institution, {}, _Drives(PLENTY, PLENTY))
    try:
        recorder.send("GET", "/api/window")
        recorder.send("GET", "/api/coordinate-systems", {"find": "4326"})
        recorder.send("POST", "/api/institution", body=FIRST_RUN)
        _window(recorder)
        recorder.send("POST", "/api/institution", body=FIRST_RUN)
    finally:
        written = recorder.close()
    return steady(recorder.answers, folder, written)


def _elsewhere(folder: Path) -> list[dict[str, Any]]:
    """Serve a first run whose folder another application names before the page saves."""
    institution = folder / programs.INSTITUTION
    institution.mkdir()
    recorder = _Recorder(institution, {}, _Drives(PLENTY, PLENTY))
    try:
        recorder.send("GET", "/api/window")
        doors.name_institution(
            institution,
            ts.Institution(
                name=FIRST_RUN["name"],
                shows_lengths_in=FIRST_RUN["shows_lengths_in"],
                shows_areas_in=FIRST_RUN["shows_areas_in"],
                shows_positions_in=ts.CoordinateSystem(
                    **FIRST_RUN["shows_positions_in"]
                ),
            ),
            ts.Person(name=FIRST_RUN["person"], active=True),
        ).close()
        recorder.send("GET", "/api/coordinate-systems", {"find": "4326"})
        recorder.send("POST", "/api/institution", body=FIRST_RUN)
        _window(recorder)
    finally:
        written = recorder.close()
    return steady(recorder.answers, folder, written)


def _unplugged(folder: Path) -> list[dict[str, Any]]:
    """Serve the program in trouble made in ``folder`` with its drive still not connected.

    Its drives have room for any backup, its page starts as its first person, and Retry is
    pressed while the drive is still away.
    """
    recorder = _Recorder(
        folder / programs.INSTITUTION,
        programs.environment("trouble", folder),
        _Drives(PLENTY, PLENTY),
    )
    try:
        _window(recorder)
        recorder.send("POST", "/api/problems/retry", body={})
    finally:
        written = recorder.close()
    return steady(recorder.answers, folder, written)


def _replugged(folder: Path) -> list[dict[str, Any]]:
    """Make the program in trouble in ``folder`` and serve it as its drive comes back.

    Its drives have room for any backup and its page starts as its first person with the drive
    away; the drive is connected again, Retry is pressed, and the problems and Notifications are
    read again.
    """
    programs.make_program("trouble", folder).close()
    recorder = _Recorder(
        folder / programs.INSTITUTION,
        programs.environment("trouble", folder),
        _Drives(PLENTY, PLENTY),
    )
    try:
        _window(recorder)
        shutil.move(folder / programs.UNPLUGGED, folder / programs.FIELD_DRIVE)
        recorder.send("POST", "/api/problems/retry", body={})
        recorder.send("GET", "/api/problems")
        recorder.send("GET", "/api/notifications")
    finally:
        written = recorder.close()
    return steady(recorder.answers, folder, written)


def _program(
    program: programs.Program, folder: Path
) -> dict[str, list[dict[str, Any]]]:
    """Make ``program`` in ``folder`` and answer what was recorded over it, by program.

    The program in trouble is recorded first as :func:`_unplugged`, then with its drive back.
    """
    programs.make_program(program, folder).close()
    made = {"unplugged": _unplugged(folder)} if program == "trouble" else {}
    institution = folder / programs.INSTITUTION
    free = FREE_BYTES.get(program, PLENTY)
    recorder = _Recorder(
        institution, programs.environment(program, folder), _Drives(free, free)
    )
    try:
        if program == "trouble":
            shown = recorder.send("GET", "/api/window", kept=False)["body"]
            recorder.person = shown["people"][0]["id"]
            recorder.send("POST", "/api/window/opened", body={}, kept=False)
            shutil.move(
                folder / programs.UNPLUGGED, folder / programs.FIELD_DRIVE
            )
            recorder.send("POST", "/api/problems/retry", body={})
        _window(recorder)
        if program == "empty":
            for path in REFUSED_PATHS:
                recorder.send("GET", "/api/files/read", {"path": path})
                recorder.send("GET", "/api/files", {"path": path})
            recorder.send(
                "POST", "/api/people", body={"name": "Bo"}, nobody_too=True
            )
        if program == "small":
            ladders = recorder.send("GET", "/api/ladders", kept=False)["body"]
            year = next(
                x["pick"] for x in ladders if x["pick"]["kind"] == "year"
            )
            recorder.send("GET", "/api/view", {"pick": [_spelled(year)]})
            recorder.send("GET", "/api/ladders", {"pick": [_spelled(year)]})
            (institution / FILES[2]).write_bytes(_docx())
            recorder.send("GET", "/api/files", {"path": FILES[0]})
            for path in FILES[1:]:
                recorder.send("GET", "/api/files/read", {"path": path})
            recorder.send("GET", "/api/ladders", {"pick": [], "find": "0001"})
            recorder.send(
                "POST",
                "/api/saved-views",
                body={"name": "North", "picks": [year]},
                nobody_too=True,
            )
            recorder.send(
                "POST",
                "/api/saved-views",
                body={"name": "North again", "picks": [year]},
            )
            recorder.send("GET", "/api/saved-views")
            recorder.send(
                "POST", "/api/people", body={"name": "Bo"}, nobody_too=True
            )
    finally:
        written = recorder.close()
    return {**made, program: steady(recorder.answers, folder, written)}


def _paged(folder: Path) -> list[dict[str, Any]]:
    """Serve the empty program with more new lines than a page of Notifications holds.

    Its second drive fills and empties again :data:`FILLED` times since the page last started,
    and Notifications' second page is read too.
    """
    programs.make_program("empty", folder).close()
    drives = _Drives(PLENTY, PLENTY)
    recorder = _Recorder(
        folder / programs.INSTITUTION,
        programs.environment("empty", folder),
        drives,
    )
    try:
        shown = recorder.send("GET", "/api/window", kept=False)["body"]
        recorder.person = shown["people"][0]["id"]
        recorder.send("POST", "/api/window/opened", body={}, kept=False)
        for free in [0, PLENTY] * FILLED:
            drives.outside = free
            recorder.send("POST", "/api/problems/retry", body={}, kept=False)
        _window(recorder)
        first = next(
            answer["body"]
            for answer in recorder.answers
            if answer["path"] == "/api/notifications"
        )
        recorder.send(
            "GET", "/api/notifications", {"before": first["ended_at"]}
        )
    finally:
        written = recorder.close()
    return steady(recorder.answers, folder, written)


def _unstarted(folder: Path) -> list[dict[str, Any]]:
    """Serve the empty program to a page that holds no window key and takes one way in twice.

    The way in is answered a key the first time, recorded as :data:`STEADY_KEY`, and refused the
    second, and the window is refused the page that sends no key.
    """
    programs.make_program("empty", folder).close()
    recorder = _Recorder(
        folder / programs.INSTITUTION,
        programs.environment("empty", folder),
        _Drives(PLENTY, PLENTY),
    )
    try:
        del recorder.client.headers["Authorization"]
        taken = {"code": way_in_code(START_KEY, WAY_IN_SECONDS)}
        recorder.send("POST", ENTER_PATH, body=taken)
        recorder.answers[0]["body"]["key"] = STEADY_KEY
        recorder.send("POST", ENTER_PATH, body=taken)
        recorder.send("GET", "/api/window")
    finally:
        written = recorder.close()
    return steady(recorder.answers, folder, written)


_ID = re.compile(r"\b[0-9a-f]{32}\b")
_TIME = re.compile(
    r"\b\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)"
)


def _timed(
    node: object, minute: Callable[[int], str], written: _Written
) -> None:
    """Give each time in ``node`` the time of the line of History that states it.

    A line's own time is that of its place among those written, and a time a page last started
    that of the line that says so.
    """
    if isinstance(node, dict):
        if isinstance(node.get("id"), int) and "at" in node:
            node["at"] = minute(node["id"])
        if node.get("last_opened") is not None:
            node["last_opened"] = minute(written.opened[node["last_opened"]])
        for value in node.values():
            _timed(value, minute, written)
    elif isinstance(node, list):
        for value in node:
            _timed(value, minute, written)


def steady(
    answers: list[dict[str, Any]], folder: Path, written: _Written
) -> list[dict[str, Any]]:
    """Return ``answers`` with what differs from one making to the next in one spelling.

    A record's id is the number of the line of History that added it, as ``written`` gives it,
    and any other id the count of those met before it. Each line of History is a minute after
    the one written before it, and each file's :data:`STEADY_TIME`. The folder is the one under
    ``folder`` it names, and the store's size :data:`STORE_SIZE`. The view's counts and
    orchards, which the store answers in the order of their ids, are put in the order of the ids
    written here. Refuses (``ValueError``) a time no line of History or file states.
    """
    place = {line: n for n, line in enumerate(sorted(written.lines))}

    def minute(line: int) -> str:
        return (STEADY_TIME + timedelta(minutes=place[line])).strftime(_STAMP)

    _timed(answers, minute, written)
    for answer in answers:
        body = answer.get("body")
        if isinstance(body, dict) and "source" in body:
            body["folder"] = (
                PurePath(body["folder"]).relative_to(folder).as_posix()
            )
        if answer["path"] == "/api/files" and answer["status"] == 200:
            for entry in answer["body"]:
                entry["changed"] = STEADY_TIME.strftime(_STAMP)
                if entry["is_store"]:
                    entry["size"] = STORE_SIZE
    text = json.dumps(answers)
    stated = {minute(line) for line in written.lines} | {
        STEADY_TIME.strftime(_STAMP)
    }
    if stray := set(_TIME.findall(text)) - stated:
        raise ValueError(f"times no line of History states: {sorted(stray)}")
    ids = {found: f"{line:032x}" for found, line in written.added.items()}
    for found in _ID.findall(text):
        ids.setdefault(found, f"f{len(ids):031x}")
    text = _ID.sub(lambda found: ids[found.group()], text)
    steadied: list[dict[str, Any]] = json.loads(text)
    for answer in steadied:
        if answer["path"] == "/api/view":
            answer["body"]["counts"].sort(
                key=lambda count: (
                    count["kind"],
                    count["orchard"] or "",
                    count["year"] or 0,
                )
            )
            answer["body"]["orchards"].sort(key=lambda orchard: orchard["id"])
    return steadied


def record(folder: Path) -> dict[str, list[dict[str, Any]]]:
    """Make each program in its own folder under ``folder`` and return what was answered.

    The app is started under :data:`START_KEY`, which ends every key of a start before.
    """
    keys.start(START_KEY, published_port=None, dev_origin=None)
    first, elsewhere = folder / "first", folder / "elsewhere"
    first.mkdir()
    elsewhere.mkdir()
    made = {"first": _first(first), "elsewhere": _elsewhere(elsewhere)}
    made_up: tuple[programs.Program, ...] = ("empty", "small", "trouble")
    for program in made_up:
        under = folder / program
        under.mkdir()
        made.update(_program(program, under))
    replugged = folder / "replugged"
    replugged.mkdir()
    made["replugged"] = _replugged(replugged)
    paged = folder / "paged"
    paged.mkdir()
    made["paged"] = _paged(paged)
    unstarted = folder / "unstarted"
    unstarted.mkdir()
    made["unstarted"] = _unstarted(unstarted)
    return made


def render(folder: Path) -> str:
    """Return the record's text, formatted as the frontend formats a JSON file."""
    return formatted(
        json.dumps(record(folder), indent=2) + "\n", RECORDED_PATH
    )


def main() -> int:
    """Write the record and return 0."""
    with tempfile.TemporaryDirectory() as folder:
        return write_generated(RECORDED_PATH, render(Path(folder)))


if __name__ == "__main__":
    raise SystemExit(main())
