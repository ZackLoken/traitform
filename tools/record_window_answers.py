"""Record what the window's routes answer over the made-up programs, for the frontend's tests.

Each program is made through ``programs.make_program`` (the first run is a folder with nothing in
it) and served by the web app, and each request the frontend's tests make is sent as the page
sends it, with the person working and, where a route acts for them, without. What differs from one
making to the next (ids, times, the folder, the commit) is written in one spelling by
:func:`steady`.

    python -m tools.record_window_answers
"""

from __future__ import annotations

import base64
import functools
import json
import re
import shutil
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path, PurePath
from typing import TYPE_CHECKING, Any

from fastapi.testclient import TestClient

import traitform_store as ts
from tests import FRONTEND_SRC, formatted, write_generated
from traitform_mcp.institution import doors, problems, programs
from traitform_mcp.source import Source, SourceUnknownError, loaded_source
from traitform_web.app import app
from traitform_web.routes.window import PERSON_HEADER
from traitform_web.window import Window

if TYPE_CHECKING:
    from collections.abc import Callable

RECORDED_PATH = FRONTEND_SRC / "test" / "answers.generated.json"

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

COMMIT = "0" * 40
"""The commit a record states the code it runs is from: made up, of a whole object name's length."""

FILES = ("exports", "exports/values.csv", "exports/notes.docx")
"""A folder and the files of it Files' tests open: the export a made-up program writes, and a
document beside it that Files cannot show."""

REFUSED_PATHS = ("..", "./institution.db", "C:/Windows/win.ini", "gone.txt")
"""Paths Files' tests ask for that it refuses or does not find."""

_STAMP = "%Y-%m-%dT%H:%M:%S.%fZ"


def _docx() -> bytes:
    """Return a document as a word processor saves one: a zip, which Files cannot show."""
    import io
    import zipfile

    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as made:
        made.writestr(
            zipfile.ZipInfo(
                "word/document.xml", date_time=STEADY_TIME.timetuple()[:6]
            ),
            "<w:document/>",
        )
    return out.getvalue()


def _measure(free: int) -> Callable[[Path], problems.Drive]:
    """Return a measure that puts the institution's folder and every other on two drives."""

    def measure(folder: Path) -> problems.Drive:
        return problems.Drive(
            device=int(folder.name != programs.INSTITUTION), free=free
        )

    return measure


def _source() -> Source | SourceUnknownError:
    try:
        return loaded_source()
    except SourceUnknownError as exc:
        return exc


class _Recorder:
    """The requests sent over one program and what each was answered, by its request."""

    def __init__(
        self, institution: Path, environ: dict[str, str], free: int
    ) -> None:
        app.state.window = Window(
            folders=ts.folders_of(institution, environ),
            kinds={
                problems.DATASET_NOT_FOUND: problems.datasets_not_found,
                problems.DRIVE_NEARLY_FULL: functools.partial(
                    problems.drives_nearly_full, measure=_measure(free)
                ),
            },
            source=_source(),
            store=None,
        )
        self.client = TestClient(app, base_url="http://127.0.0.1")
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

    def close(self) -> dict[str, int]:
        """Close the store the requests opened; return the line of History adding each record."""
        window = app.state.window
        app.state.window = None
        added: dict[str, int] = {}
        if window.store is not None:
            with window.store.read() as reading:
                lines = reading.history(limit=2**31, after=0).lines
            for line in lines:
                if isinstance(line, ts.Change):
                    added.setdefault(line.record.id, line.id)
            window.store.close()
        return added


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
    recorder = _Recorder(institution, {}, PLENTY)
    try:
        recorder.send("GET", "/api/window")
        recorder.send("GET", "/api/coordinate-systems", {"find": "4326"})
        recorder.send("POST", "/api/institution", body=FIRST_RUN)
        _window(recorder)
        recorder.send("POST", "/api/institution", body=FIRST_RUN)
    finally:
        added = recorder.close()
    return steady(recorder.answers, folder, added)


def _elsewhere(folder: Path) -> list[dict[str, Any]]:
    """Serve a first run whose folder another application names before the page saves."""
    institution = folder / programs.INSTITUTION
    institution.mkdir()
    recorder = _Recorder(institution, {}, PLENTY)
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
        added = recorder.close()
    return steady(recorder.answers, folder, added)


def _program(program: programs.Program, folder: Path) -> list[dict[str, Any]]:
    programs.make_program(program, folder).close()
    institution = folder / programs.INSTITUTION
    recorder = _Recorder(
        institution,
        programs.environment(program, folder),
        FREE_BYTES.get(program, PLENTY),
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
                "POST", "/api/people", body={"name": "Bo"}, nobody_too=True
            )
    finally:
        added = recorder.close()
    return steady(recorder.answers, folder, added)


_ID = re.compile(r"\b[0-9a-f]{32}\b")
_TIME = re.compile(
    r"\b\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)"
)


def steady(
    answers: list[dict[str, Any]], folder: Path, added: dict[str, int]
) -> list[dict[str, Any]]:
    """Return ``answers`` with what differs from one making to the next in one spelling.

    A record's id is the number of the line of History that added it, as ``added`` gives it, and
    any other id the count of those met before it. Each time of History is a minute after the
    one before it in the order the times run, and each file's :data:`STEADY_TIME`. The folder is
    the one under ``folder`` it names, the commit :data:`COMMIT` with no changes, and the store's
    size :data:`STORE_SIZE`. The view's counts and orchards, which the store answers in the
    order of their ids, are put in the order of the ids written here.
    """
    for answer in answers:
        body = answer.get("body")
        if isinstance(body, dict) and "source" in body:
            body["folder"] = (
                PurePath(body["folder"]).relative_to(folder).as_posix()
            )
            if body["source"]["kind"] == "known":
                body["source"] = {
                    "kind": "known",
                    "commit": COMMIT,
                    "changed": False,
                }
        if answer["path"] == "/api/files" and answer["status"] == 200:
            for entry in answer["body"]:
                entry["changed"] = STEADY_TIME.strftime(_STAMP)
                if entry["is_store"]:
                    entry["size"] = STORE_SIZE
    text = json.dumps(answers)
    ids = {found: f"{line:032x}" for found, line in added.items()}
    for found in _ID.findall(text):
        ids.setdefault(found, f"f{len(ids):031x}")
    at = {
        time: (STEADY_TIME + timedelta(minutes=n)).strftime(_STAMP)
        for n, time in enumerate(sorted(set(_TIME.findall(text))))
    }
    text = _ID.sub(lambda found: ids[found.group()], text)
    text = _TIME.sub(lambda found: at[found.group()], text)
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
    """Make each program in its own folder under ``folder`` and return what was answered."""
    first, elsewhere = folder / "first", folder / "elsewhere"
    first.mkdir()
    elsewhere.mkdir()
    made = {"first": _first(first), "elsewhere": _elsewhere(elsewhere)}
    made_up: tuple[programs.Program, ...] = ("empty", "small", "trouble")
    for program in made_up:
        under = folder / program
        under.mkdir()
        made[program] = _program(program, under)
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
