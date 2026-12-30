"""The window's routes over the institution's store, served by the web app.

The first run names the institution in an empty folder; every route that changes something
refuses a request that names no person; Files sends what it shows with headers that run nothing;
problems are looked at when the app starts and on Retry, and each page is told over its socket
when the list changed.
"""

from __future__ import annotations

import io
import json
import zipfile
from typing import TYPE_CHECKING

import pytest
import traitform_store as ts
from fastapi.testclient import TestClient
from PIL import Image
from traitform_mcp.institution import backup, doors, problems
from traitform_mcp.source import SourceUnknownError, loaded_source
from traitform_web import page
from traitform_web.app import app
from traitform_web.routes.window import (
    FILE_NOT_FOUND,
    MAY_NOT_ADD,
    NAME_BLANK,
    NAMED_ALREADY,
    NO_PICK,
    NOT_A_PERSON,
    NOT_NAMED,
    NOT_SHOWN,
    NOT_THERE,
    PERSON_HEADER,
    SHOWN_FILE_HEADERS,
)
from traitform_web.window import (
    INSTITUTION_VOLUME_VARIABLE,
    PAGE_NOT_BUILT,
    opened,
)

from tests._institution_doors_fixtures import Named
from tests._web_fixtures import entered

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path

ORIGIN = {"Origin": "http://127.0.0.1"}
"""The Origin a browser on the backend's own page sends with a change."""

FIRST_RUN = {
    "name": "Made-up Institute",
    "shows_lengths_in": "m",
    "shows_areas_in": "ha",
    "shows_positions_in": {"authority": "EPSG", "code": "4326"},
    "person": "Ada",
}
"""A first run's answers, each a sample."""


@pytest.fixture
def served() -> Iterator[None]:
    """Leave the app with no institution once the test ends."""
    yield
    window = app.state.window
    app.state.window = None
    if window is not None and window.store is not None:
        window.store.close()


def _client() -> TestClient:
    return entered(TestClient(app, base_url="http://127.0.0.1"))


@pytest.fixture
def first_run(request: pytest.FixtureRequest, tmp_path: Path) -> Path:
    """Serve the app over an empty folder, where no institution is named."""
    request.getfixturevalue("served")
    folder = tmp_path / "institution"
    folder.mkdir()
    app.state.window = opened(folder, {}, None)
    return folder


@pytest.fixture
def named(request: pytest.FixtureRequest, tmp_path: Path) -> Named:
    """Serve the app over an institution named through its door, its outside folder ``drive``."""
    request.getfixturevalue("served")
    drive = tmp_path / "drive"
    drive.mkdir()
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    environ = {
        ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps({"drive": str(drive)}),
        ts.OUTPUTS_VARIABLE: str(outputs),
    }
    made = Named(tmp_path / "institution", environ)
    made.store.close()
    app.state.window = opened(made.folders.institution, environ, None)
    made.store = app.state.window.store
    return made


def _as(named: Named) -> dict[str, str]:
    return {**ORIGIN, PERSON_HEADER: named.person.id}


def test_the_first_run_names_the_institution_and_nothing_else_is_served_before(
    first_run: Path,
) -> None:
    client = _client()
    before = client.get("/api/window").json()
    refused = client.get("/api/files", params={"path": "."})

    named = client.post("/api/institution", json=FIRST_RUN, headers=ORIGIN)
    again = client.post("/api/institution", json=FIRST_RUN, headers=ORIGIN)

    assert before["institution"] is None
    assert before["folder"] == str(first_run)
    assert (refused.status_code, refused.json()["detail"]) == (409, NOT_NAMED)
    assert named.status_code == 200, named.text
    assert named.json()["institution"]["name"] == FIRST_RUN["name"]
    assert [p["name"] for p in named.json()["people"]] == ["Ada"]
    assert again.status_code == 409
    assert client.get("/api/files", params={"path": "."}).status_code == 200


@pytest.mark.usefixtures("served")
def test_an_institution_in_a_docker_volume_is_said_to_lie_in_it_by_its_name(
    tmp_path: Path,
) -> None:
    folder = tmp_path / "institution"
    folder.mkdir()
    app.state.window = opened(
        folder, {INSTITUTION_VOLUME_VARIABLE: "a-volume"}, None
    )

    shown = _client().get("/api/window").json()

    assert shown["folder"] == "Docker volume a-volume"


def test_an_institution_named_in_the_folder_after_the_start_is_served_at_the_next_request(
    first_run: Path,
) -> None:
    client = _client()
    doors.name_institution(
        first_run,
        ts.Institution(
            name="Made-up Institute",
            shows_lengths_in="m",
            shows_areas_in="ha",
            shows_positions_in=ts.CoordinateSystem(
                authority="EPSG", code="4326"
            ),
        ),
        ts.Person(name="Ada", active=True),
    ).close()

    asked = client.post("/api/institution", json=FIRST_RUN, headers=ORIGIN)
    shown = client.get("/api/window").json()
    looked = client.get("/api/problems")

    assert (asked.status_code, asked.json()["detail"]) == (409, NAMED_ALREADY)
    assert shown["institution"]["name"] == "Made-up Institute"
    assert [p["name"] for p in shown["people"]] == ["Ada"]
    assert looked.status_code == 200, looked.text


@pytest.mark.usefixtures("first_run")
def test_the_window_states_the_source_loaded_source_answers_or_its_refusal() -> (
    None
):
    stated = _client().get("/api/window").json()["source"]

    expected: dict[str, object]
    try:
        found = loaded_source()
    except SourceUnknownError as exc:
        expected = {"kind": "refused", "refused": str(exc)}
    else:
        expected = {
            "kind": "known",
            "commit": found.commit,
            "changed": found.changes is not None,
        }
    assert stated == expected


@pytest.mark.usefixtures("first_run")
def test_a_coordinate_system_is_found_by_its_code_or_its_name_the_exact_one_first() -> (
    None
):
    client = _client()

    by_code = client.get("/api/coordinate-systems", params={"find": "4326"})
    by_name = client.get("/api/coordinate-systems", params={"find": "wgs 84"})

    assert by_code.json()[0] == {
        "authority": "EPSG",
        "code": "4326",
        "name": "WGS 84",
    }
    assert by_name.json()[0]["code"] == "4326"


@pytest.mark.parametrize(
    ("route", "body"),
    [
        ("/api/window/opened", {}),
        ("/api/people", {"name": "Bo"}),
        (
            "/api/saved-views",
            {"name": "Mine", "picks": [{"kind": "year", "number": 2025}]},
        ),
    ],
)
def test_a_change_naming_no_person_is_refused_and_one_naming_a_person_is_made(
    named: Named, route: str, body: dict | None
) -> None:
    client = _client()

    refused = client.post(route, json=body, headers=ORIGIN)
    made = client.post(route, json=body, headers=_as(named))

    assert refused.status_code == 422
    assert PERSON_HEADER in refused.text
    assert made.status_code == 200, made.text


@pytest.mark.parametrize("person", ["nonsense", "0" * 32])
@pytest.mark.parametrize(
    ("method", "route", "body"),
    [
        ("POST", "/api/window/opened", {}),
        ("POST", "/api/people", {"name": "Bo"}),
        ("GET", "/api/saved-views", None),
        (
            "POST",
            "/api/saved-views",
            {"name": "Mine", "picks": [{"kind": "year", "number": 2025}]},
        ),
    ],
)
def test_a_request_naming_none_of_the_people_is_refused_in_words_and_theirs_is_made(
    named: Named, person: str, method: str, route: str, body: dict | None
) -> None:
    client = _client()

    refused = client.request(
        method, route, json=body, headers={**ORIGIN, PERSON_HEADER: person}
    )
    made = client.request(method, route, json=body, headers=_as(named))

    assert (refused.status_code, refused.json()["detail"]) == (
        403,
        NOT_A_PERSON,
    )
    assert made.status_code == 200, made.text


@pytest.mark.parametrize(
    ("route", "body"),
    [
        ("/api/people", {"name": "  "}),
        (
            "/api/saved-views",
            {"name": "", "picks": [{"kind": "year", "number": 2025}]},
        ),
    ],
)
def test_a_blank_name_is_refused_in_words(
    named: Named, route: str, body: dict
) -> None:
    refused = _client().post(route, json=body, headers=_as(named))

    assert (refused.status_code, refused.json()["detail"]) == (422, NAME_BLANK)


@pytest.mark.usefixtures("first_run")
def test_a_blank_name_in_the_first_run_is_refused_in_words() -> None:
    refused = _client().post(
        "/api/institution", json={**FIRST_RUN, "name": " "}, headers=ORIGIN
    )

    assert (refused.status_code, refused.json()["detail"]) == (422, NAME_BLANK)


def test_the_page_starting_answers_when_it_last_did_and_the_home_view(
    named: Named,
) -> None:
    client = _client()

    first = client.post(
        "/api/window/opened", json={}, headers=_as(named)
    ).json()
    second = client.post(
        "/api/window/opened", json={}, headers=_as(named)
    ).json()

    assert first == {"last_opened": None, "home_view": []}
    assert second["last_opened"] is not None


def test_a_person_added_is_one_who_may_work_and_one_without_the_act_adds_none(
    named: Named,
) -> None:
    client = _client()
    added = client.post(
        "/api/people", json={"name": "Bo"}, headers=_as(named)
    ).json()

    people = client.get("/api/window").json()["people"]
    refused = client.post(
        "/api/people",
        json={"name": "Cyd"},
        headers={**ORIGIN, PERSON_HEADER: added["id"]},
    )

    assert sorted(p["name"] for p in people) == ["Ada", "Bo"]
    assert (refused.status_code, refused.json()["detail"]) == (
        403,
        MAY_NOT_ADD,
    )


def test_a_saved_view_is_listed_for_the_person_who_saved_it_alone(
    named: Named,
) -> None:
    client = _client()
    other = named.someone("Bo")
    year = {"kind": "year", "number": 2025}
    client.post(
        "/api/saved-views",
        json={"name": "Mine", "picks": [year]},
        headers=_as(named),
    )

    mine = client.get("/api/saved-views", headers=_as(named)).json()
    theirs = client.get(
        "/api/saved-views", headers={PERSON_HEADER: str(other.person)}
    ).json()

    assert [(v["name"], v["picks"]) for v in mine] == [("Mine", [year])]
    assert theirs == []


def test_the_view_and_the_ladders_answer_the_store_s_counts_by_name(
    named: Named,
) -> None:
    farm, crop = named.add(ts.Farm(name="Hill"), ts.Crop(name="Apple"))
    (orchard,) = named.add(ts.Orchard(name="A", farm=farm.id))
    named.add(
        *(
            ts.Plant(name=f"A{n}", orchard=orchard.id, crop=crop.id)
            for n in range(3)
        )
    )
    client = _client()
    pick = f"crop:{crop.id}"

    view = client.get("/api/view", params={"pick": pick}).json()
    ladders = client.get("/api/ladders", params={"pick": pick}).json()
    with named.store.read() as reading:
        counted = reading.counts_in_view([ts.thing_of(crop)])

    assert view["counts"] == [c.model_dump(mode="json") for c in counted]
    assert view["orchards"] == [{"id": orchard.id, "name": "A"}]
    assert {(v["name"], v["farm"], v["count"]) for v in ladders} == {
        ("Hill", None, 3),
        ("A", farm.id, 3),
        ("Apple", None, 3),
    }


def test_an_accession_picked_stays_on_its_ladder_when_the_search_finds_it_no_longer(
    named: Named,
) -> None:
    (crop,) = named.add(ts.Crop(name="Apple"))
    honey, gala = named.add(
        ts.Accession(name="Honeycrisp", crop=crop.id),
        ts.Accession(name="Gala", crop=crop.id),
    )
    client = _client()

    found = client.get(
        "/api/ladders",
        params={"pick": f"accession:{honey.id}", "find": "gal"},
    ).json()

    assert {v["name"] for v in found} == {"Apple", "Honeycrisp", "Gala"}


@pytest.mark.usefixtures("named")
def test_a_spelling_that_is_no_pick_is_refused() -> None:
    answer = _client().get("/api/view", params={"pick": "orchard"})

    assert (answer.status_code, answer.json()["detail"]) == (422, NO_PICK)


def test_a_pick_of_a_thing_not_there_is_refused_in_words_and_one_there_is_answered(
    named: Named,
) -> None:
    (crop,) = named.add(ts.Crop(name="Apple"))
    (gala,) = named.add(ts.Accession(name="Gala", crop=crop.id))
    client = _client()
    ghost = {"kind": "accession", "id": "1" * 32}
    real = {"kind": "accession", "id": gala.id}

    ladders = [
        client.get("/api/ladders", params={"pick": f"accession:{pick['id']}"})
        for pick in (ghost, real)
    ]
    saved = [
        client.post(
            "/api/saved-views",
            json={"name": "North", "picks": [pick]},
            headers=_as(named),
        )
        for pick in (ghost, real)
    ]

    for refused, made in (ladders, saved):
        assert (refused.status_code, refused.json()["detail"]) == (
            404,
            NOT_THERE,
        )
        assert made.status_code == 200, made.text


def _png() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (2, 2)).save(out, format="PNG")
    return out.getvalue()


def _docx() -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as made:
        made.writestr("word/document.xml", "<w:document/>")
    return out.getvalue()


@pytest.mark.parametrize(
    ("name", "content", "media_type", "disposition"),
    [
        (
            "page.html",
            b"<script>alert(1)</script>",
            "text/plain; charset=utf-8",
            None,
        ),
        ("leaf.png", None, "image/png", None),
        ("notes.docx", None, None, 'attachment; filename="notes.docx"'),
    ],
)
def test_a_file_is_sent_as_files_shows_it_with_headers_that_run_nothing(
    named: Named,
    name: str,
    content: bytes | None,
    media_type: str | None,
    disposition: str | None,
) -> None:
    written = {"leaf.png": _png, "notes.docx": _docx}
    data = content if content is not None else written[name]()
    (named.folders.institution / name).write_bytes(data)

    sent = _client().get("/api/files/read", params={"path": name})

    assert sent.status_code == 200
    assert sent.content == data
    assert sent.headers.get("content-type") == media_type
    assert sent.headers.get("content-disposition", None) in (
        disposition,
        None if disposition else "inline",
    )
    for header, value in SHOWN_FILE_HEADERS.items():
        assert sent.headers[header] == value


def test_a_file_is_sent_in_the_part_the_browser_asks_for(named: Named) -> None:
    (named.folders.institution / "notes.txt").write_text(
        "0123456789", encoding="utf-8"
    )

    sent = _client().get(
        "/api/files/read",
        params={"path": "notes.txt"},
        headers={"Range": "bytes=2-4"},
    )

    assert sent.status_code == 206
    assert sent.content == b"234"
    assert sent.headers["X-Content-Type-Options"] == "nosniff"


def test_a_file_files_leaves_out_is_refused_and_one_not_there_is_not_found(
    named: Named,
) -> None:
    (named.folders.institution / ".hidden").write_text("x", encoding="utf-8")
    client = _client()

    hidden = client.get("/api/files/read", params={"path": ".hidden"})
    gone = client.get("/api/files/read", params={"path": "gone.txt"})
    store = client.get("/api/files/read", params={"path": "institution.db"})

    assert (hidden.status_code, hidden.json()["detail"]) == (403, NOT_SHOWN)
    assert (gone.status_code, gone.json()["detail"]) == (404, FILE_NOT_FOUND)
    assert (store.status_code, store.json()["detail"]) == (403, NOT_SHOWN)


@pytest.mark.parametrize(
    "path",
    [
        "..",
        "./institution.db",
        "C:/Windows/win.ini",
        "a/../../outside.txt",
        "",
    ],
)
@pytest.mark.parametrize("route", ["/api/files", "/api/files/read"])
def test_a_path_that_is_no_place_of_the_institution_s_is_refused_in_words(
    named: Named, route: str, path: str
) -> None:
    (named.folders.institution / "notes.txt").write_text("x", encoding="utf-8")
    client = _client()

    refused = client.get(route, params={"path": path})
    shown = client.get(
        route, params={"path": "." if route == "/api/files" else "notes.txt"}
    )

    assert (refused.status_code, refused.json()["detail"]) == (403, NOT_SHOWN)
    assert shown.status_code == 200, shown.text


def test_the_folder_lists_what_files_shows_with_the_store_as_its_own_row(
    named: Named,
) -> None:
    (named.folders.institution / "runs").mkdir()

    listed = _client().get("/api/files", params={"path": "."}).json()

    assert [(e["name"], e["is_folder"], e["is_store"]) for e in listed] == [
        ("institution.db", False, True),
        ("runs", True, False),
    ]


def _lost_dataset(named: Named) -> None:
    """Add a dataset on the outside folder whose own folder is not there."""
    named.add(
        ts.Dataset(name="Flight", place=ts.Place(root="drive", path="flight"))
    )


def test_a_look_runs_as_the_app_starts_and_a_page_is_told_when_retry_changes_it(
    named: Named,
) -> None:
    with _client() as client:
        started = client.get("/api/problems").json()
        _lost_dataset(named)
        with client.websocket_connect(
            "ws://127.0.0.1/ws/window", headers=ORIGIN
        ) as socket:
            retried = client.post(
                "/api/problems/retry", json={}, headers=ORIGIN
            ).json()
            told = socket.receive_json()

    def kinds(shown: dict) -> list[str]:
        return [
            p["cause"]["kind"]
            for p in shown["problems"]
            if p["cause"]["kind"] != PAGE_NOT_BUILT
        ]

    assert (kinds(started), started["not_recorded"]) == ([], None)
    assert kinds(retried) == [problems.DATASET_NOT_FOUND]
    assert told == {"changed": "problems"}


def test_a_problem_mended_is_listed_with_what_completed_after_the_page_last_started(
    named: Named, tmp_path: Path
) -> None:
    _lost_dataset(named)
    client = _client()
    client.post("/api/problems/retry", json={}, headers=ORIGIN)
    since = client.post(
        "/api/window/opened", json={}, headers=_as(named)
    ).json()
    (tmp_path / "drive" / "flight").mkdir()
    client.post("/api/problems/retry", json={}, headers=ORIGIN)
    backup.make_backup(named.store, named.maker, named.folders)
    last = client.post(
        "/api/window/opened", json={}, headers=_as(named)
    ).json()

    listed = client.get("/api/notifications").json()["lines"]

    assert since["last_opened"] is None
    assert [line["name"] for line in listed] == [
        backup.BACKUP_MADE,
        problems.PROBLEM_ENDED,
    ]
    assert all(line["at"] > last["last_opened"] for line in listed)


def test_a_backup_with_no_line_is_said_in_history_as_the_app_starts(
    named: Named, tmp_path: Path
) -> None:
    made = backup.make_backup(named.store, named.maker, named.folders)
    again = tmp_path / "put back"
    again.mkdir()
    backup.put_backup_back(made, again)
    environ = {ts.OUTPUTS_VARIABLE: str(named.folders.outputs)}
    named.store.close()
    app.state.window = opened(again, environ, None)
    store = app.state.window.store

    def noted() -> list[str]:
        with store.read() as reading:
            page = reading.history(limit=10, events=[backup.BACKUP_MADE])
        return [line.carries["backup"] for line in page.lines]

    before = noted()
    with TestClient(app, base_url="http://127.0.0.1"):
        pass

    assert before == []
    assert len(noted()) == 1


def test_a_page_not_built_from_its_source_is_a_problem_that_says_what_to_run(
    named: Named, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from traitform_web.window import page_not_built

    monkeypatch.setattr(page, "STATIC_DIR", tmp_path / "static")

    (found,) = page_not_built(None, named.store, named.folders)

    assert found.cause.kind == PAGE_NOT_BUILT
    assert f"npm --prefix {page.FRONTEND_DIR} run build" in found.says
