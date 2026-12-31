"""The start key: who the backend serves, over every route and socket it registers.

A client with a window key gets in; one with none, with a way in that is not taken, or from a
foreign page is refused and told what to do; and an agent's session gets a key for its own start
and its own project's panel events alone. The routes and sockets are read from the application's
own table (``tests._route_walk.registered_calls``), and a session's key is the one its launch
handed the agent it started.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import socket
import subprocess
from typing import TYPE_CHECKING, NoReturn
from urllib.parse import urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from traitform_mcp.web_client import SESSION_KEY_ENV, Banner, PanelPost
from traitform_web import page
from traitform_web import terminal as pty_host
from traitform_web.app import app
from traitform_web.trust_boundary import keys, new_key, way_in_code

from tests._route_walk import SOCKET, registered_calls
from tests._terminal_fixtures import LAUNCH, launched_session
from tests._web_fixtures import (
    HANDED,
    START_KEY,
    START_WAIT_S,
    WAY_IN_S,
    answering_port,
    backend_environ,
    backend_process,
    code_in,
    entered,
    hand_start_key,
    named_project,
)

if TYPE_CHECKING:
    from pathlib import Path

    from traitform_web.state import OpenProject

SAYS = (
    "This tab wasn't opened from Traitform's start link. "
    "Use the link it printed when it started."
)
"""What a client holding no key is told."""

ANSWERS_AT = "Traitform only works at {address}. Use that address instead."
"""What a client naming a Host the backend does not answer to is told."""

OPEN = {("GET", "/"), ("GET", "/health"), ("POST", "/api/enter")}
"""The routes the design leaves open to a client with no key, beside the built page's files."""

PAGE_FILES = "/assets/"
"""Where the built page's files are served, open as the page is."""

HERE = "http://127.0.0.1"


def _anyone() -> TestClient:
    """Return a client of the backend that holds no key, a route's own failure answered 500."""
    return TestClient(app, base_url=HERE, raise_server_exceptions=False)


def _holding(key: str) -> TestClient:
    """Return a client of the backend that sends ``key`` with every request and socket."""
    client = _anyone()
    client.headers["Authorization"] = f"Bearer {key}"
    return client


def _is_open(method: str, path: str) -> bool:
    return (method, path) in OPEN or (
        method == "GET" and path.startswith(PAGE_FILES)
    )


def _refused_for_no_key(client: TestClient, method: str, path: str) -> bool:
    """Return whether ``client``'s call is refused for holding no key that opens it.

    A request is, answered 401 with :data:`SAYS`; a socket is, closed with 1008 and those words
    before it opens.
    """
    __tracebackhide__ = True
    if method != SOCKET:
        answer = client.request(method, path, json={})
        if answer.status_code != 401:
            return False
        assert answer.headers["www-authenticate"] == "Bearer"
        assert method == "HEAD" or answer.json() == {"detail": SAYS}
        return True
    try:
        with client.websocket_connect(f"ws://127.0.0.1{path}"):
            return False
    except WebSocketDisconnect as closed:
        return closed.code == 1008 and closed.reason == SAYS
    except AttributeError:
        # The window's socket fails with no institution served, so the check let it through.
        return False


def test_the_walk_finds_the_routes_the_sockets_and_the_plain_routes() -> None:
    calls = registered_calls(app)
    for known in (
        ("GET", "/api/window"),
        ("GET", "/api/images/view"),
        ("GET", "/api/files/read"),
        ("POST", "/api/events/x"),
        ("POST", "/api/events/x/dismissals"),
        ("POST", "/api/terminal/sessions/x/session-start"),
        ("GET", "/api/training/runs/x/tensorboard/x"),
        ("GET", "/openapi.json"),
        ("GET", "/docs"),
        (SOCKET, "/ws/window"),
        (SOCKET, "/ws/state"),
        (SOCKET, "/api/terminal/ws/x"),
        *OPEN,
    ):
        assert known in calls, known


@pytest.mark.usefixtures("client")
def test_no_route_or_socket_but_the_open_ones_answers_a_client_with_no_key() -> (
    None
):
    """Every registered route and socket refuses a client with no key, but for the open list.

    One with a key that is no window's is refused the same way.
    """
    for client in (_anyone(), _holding(new_key())):
        answered = [
            call
            for call in registered_calls(app)
            if not _refused_for_no_key(client, *call)
        ]
        assert all(_is_open(*call) for call in answered), answered
        assert {call for call in answered if call in OPEN} == OPEN


@pytest.mark.usefixtures("client")
def test_each_open_route_answers_a_client_with_no_key() -> None:
    """The health answer, the page, its files and the way in serve a client holding no key."""
    anyone = _anyone()
    assert anyone.get("/health").json() == {"status": "ok"}
    served = anyone.get("/")
    assert served.status_code == (
        200 if (page.STATIC_DIR / "index.html").exists() else 503
    )
    if page.ASSETS_DIR.exists():
        asset = next(p for p in page.ASSETS_DIR.iterdir() if p.is_file())
        assert anyone.get(f"{PAGE_FILES}{asset.name}").status_code == 200
    code = way_in_code(START_KEY, WAY_IN_S)
    assert anyone.post("/api/enter", json={"code": code}).status_code == 200


def test_a_window_key_opens_every_route_and_socket(client: TestClient) -> None:
    """No registered route or socket refuses the tests' own client for its key."""
    holder = _holding(client.headers["Authorization"].removeprefix("Bearer "))
    refused = [
        call
        for call in registered_calls(app)
        if _refused_for_no_key(holder, *call)
    ]
    assert refused == []


def _entering(code: str) -> httpx.Response:
    return _anyone().post("/api/enter", json={"code": code})


def _assert_not_taken(answer: httpx.Response) -> None:
    """Assert the way in was refused in the design's words, printing nothing an answer holds."""
    __tracebackhide__ = True
    assert answer.status_code == 401
    assert answer.json() == {"detail": SAYS}


def _signed_by_hand(name: str, ends: str) -> str:
    """Return a code over ``name`` and ``ends`` as written, signed under the tests' start key."""
    signature = hmac.new(
        START_KEY.encode(), f"{name}.{ends}".encode(), hashlib.sha256
    ).hexdigest()
    return f"{name}.{ends}.{signature}"


@pytest.mark.usefixtures("client")
def test_a_way_in_is_taken_once_and_its_key_opens_the_backend() -> None:
    code = way_in_code(START_KEY, WAY_IN_S)

    first = _entering(code)

    assert first.status_code == 200, first.text
    assert _holding(first.json()["key"]).get("/api/state").status_code == 200
    _assert_not_taken(_entering(code))


@pytest.mark.usefixtures("client")
def test_a_late_an_altered_and_an_earlier_starts_way_in_are_not_taken() -> (
    None
):
    """A way in whose time ended, one changed after it was signed and one another start signed."""
    late = way_in_code(START_KEY, -1)
    name, ends, signature = way_in_code(START_KEY, WAY_IN_S).split(".")
    longer = f"{name}.{int(ends) + 3600}.{signature}"
    renamed = f"{name}x.{ends}.{signature}"
    resigned = (
        f"{name}.{ends}.{signature[:-1]}{'0' if signature[-1] != '0' else '1'}"
    )
    earlier = way_in_code(new_key(), WAY_IN_S)

    for code in (
        late,
        longer,
        renamed,
        resigned,
        earlier,
        "",
        "a.b.c",
        "é.1.é",
    ):
        _assert_not_taken(_entering(code))
    assert _entering(f"{name}.{ends}.{signature}").status_code == 200


RESPELLED = [
    pytest.param("9" * 5000, id="more-digits-than-a-number-reads"),
    pytest.param("0{ends}", id="a-leading-zero"),
    pytest.param("+{ends}", id="a-plus-sign"),
    pytest.param("-{ends}", id="a-minus-sign"),
    pytest.param(" {ends}", id="a-space-before"),
    pytest.param("{ends} ", id="a-space-after"),
    pytest.param("{ends}x", id="a-letter"),
    pytest.param("1_{ends}", id="an-underscore"),
    pytest.param("{ends}.0", id="a-fraction"),
    pytest.param("١٢٣٤٥٦٧٨٩٠١", id="digits-of-another-script"),
    pytest.param("", id="nothing"),
]
"""Ends of a way in that are not as its signer writes one, ``{ends}`` standing for a true end."""


@pytest.mark.parametrize("respelled", RESPELLED)
@pytest.mark.usefixtures("client")
def test_a_way_in_whose_end_was_respelled_is_not_taken_and_the_one_signed_still_is(
    respelled: str,
) -> None:
    """An end changed after the signing is refused as any altered code is, and nothing fails."""
    name, ends, signature = way_in_code(START_KEY, WAY_IN_S).split(".")

    altered = f"{name}.{respelled.format(ends=ends)}.{signature}"

    _assert_not_taken(_entering(altered))
    assert _entering(f"{name}.{ends}.{signature}").status_code == 200


@pytest.mark.parametrize("respelled", RESPELLED)
@pytest.mark.usefixtures("client")
def test_a_way_in_signed_over_an_end_in_another_spelling_is_not_taken(
    respelled: str,
) -> None:
    """A code whose signature holds is taken only with its end in the one spelling a signer writes.

    Signed by hand under the start key, an end in another spelling is refused, and the same name
    with its end as a signer writes it is taken.
    """
    name, ends, _ = way_in_code(START_KEY, WAY_IN_S).split(".")

    _assert_not_taken(
        _entering(_signed_by_hand(name, respelled.format(ends=ends)))
    )
    assert _entering(_signed_by_hand(name, ends)).status_code == 200


@pytest.mark.usefixtures("client")
def test_a_code_that_is_no_text_a_signer_could_write_is_refused_and_nothing_fails() -> (
    None
):
    """A code holding half of a character pair, which no encoding writes, is answered a refusal."""
    name, ends, signature = way_in_code(START_KEY, WAY_IN_S).split(".")
    for body in (
        f'{{"code": "{name}.{ends}.\\ud800"}}',
        f'{{"code": "{name}.\\ud800.{signature}"}}',
        '{"code": "\\ud800"}',
    ):
        answer = _anyone().post(
            "/api/enter",
            content=body.encode("ascii"),
            headers={"content-type": "application/json"},
        )
        _assert_not_taken(answer)

    assert _entering(f"{name}.{ends}.{signature}").status_code == 200


def test_a_backend_started_again_takes_no_key_of_the_start_before(
    client: TestClient,
) -> None:
    assert client.get("/api/state").status_code == 200

    keys.start(new_key(), published_port=None, dev_origin=None)

    assert client.get("/api/state").status_code == 401
    assert client.get("/api/state").json() == {"detail": SAYS}
    _assert_not_taken(_entering(way_in_code(START_KEY, WAY_IN_S)))


@pytest.mark.usefixtures("client")
def test_a_backend_no_one_started_takes_no_way_in_and_serves_the_open_list_alone() -> (
    None
):
    """Keys no start began hold nothing: no way in is taken and no key opens a closed route."""
    from traitform_web.trust_boundary import (
        Keys,
        NotEnteredError,
        TrustBoundaryMiddleware,
    )

    unstarted = Keys()
    under = TestClient(TrustBoundaryMiddleware(app, unstarted), base_url=HERE)
    held = entered(_anyone()).headers["Authorization"]

    assert under.get("/health").status_code == 200
    assert under.get("/api/state").status_code == 401
    assert (
        under.get("/api/state", headers={"Authorization": held}).status_code
        == 401
    )
    with pytest.raises(NotEnteredError):
        unstarted.enter(way_in_code(START_KEY, WAY_IN_S))


@pytest.mark.parametrize("method", ["GET", "POST"])
def test_a_request_is_served_from_no_page_and_from_the_backends_own_alone(
    method: str, client: TestClient
) -> None:
    """An Origin is refused on every method unless it is the backend's own page's.

    A foreign one, another port's, ``https`` and ``null`` are refused; none and the own page's
    reach the route.
    """
    for origin in (
        "http://evil.example",
        "http://127.0.0.1:5173",
        "http://localhost",
        "https://127.0.0.1",
        "null",
        "http://[",
        "http://[x]",
        "http://127.0.0.1:080",
    ):
        refused = client.request(
            method, "/api/state", headers={"origin": origin}
        )
        assert refused.status_code == 403, origin
        assert "origin not allowed" in refused.text
    for headers in ({}, {"origin": HERE}, {"origin": "ws://127.0.0.1"}):
        reached = client.request(method, "/api/state", headers=headers)
        assert reached.status_code == (200 if method == "GET" else 405)


@pytest.mark.usefixtures("client")
def test_the_development_pages_origin_is_taken_only_when_the_start_names_it() -> (
    None
):
    dev = {"origin": "http://127.0.0.1:5173"}
    keys.start(
        START_KEY, published_port=None, dev_origin="http://127.0.0.1:5173"
    )
    named = entered(_anyone())

    assert named.get("/api/state", headers=dev).status_code == 200
    assert named.get("/api/state", headers={"origin": HERE}).status_code == 200
    assert (
        named.get(
            "/api/state", headers={"origin": "http://127.0.0.1:5174"}
        ).status_code
        == 403
    )
    with pytest.raises(ValueError, match="TRAITFORM_DEV_ORIGIN"):
        keys.start(START_KEY, published_port=None, dev_origin="5173")


@pytest.mark.parametrize(
    "port",
    ["08765", "+8765", " 8765", "8_765", "²", "9" * 5000, "0", "65536"],
)
@pytest.mark.usefixtures("client")
def test_a_host_whose_port_is_not_spelled_as_a_port_is_refused_and_nothing_fails(
    port: str,
) -> None:
    """A Host is taken with its port in the one spelling of a port, and any other is refused."""
    inside = TestClient(
        app, base_url="http://127.0.0.1:8765", raise_server_exceptions=False
    )

    assert inside.get("/health").status_code == 200
    named = f"127.0.0.1:{port}".encode("latin-1")
    respelled = inside.get("/health", headers={"host": named})
    assert respelled.status_code == 400
    assert respelled.text == ANSWERS_AT.format(address="http://127.0.0.1:8765")


@pytest.mark.usefixtures("client")
def test_a_request_to_localhost_is_told_the_address_that_answers_and_that_address_answers() -> (
    None
):
    """A Host the backend does not answer to reads the address it does, at the port it checks.

    That is the port the request arrived on, and the published one where one is stated.
    """
    inside = TestClient(
        app, base_url="http://127.0.0.1:8765", raise_server_exceptions=False
    )

    for published, host in (
        (None, "localhost:8765"),
        (9000, "localhost:9000"),
    ):
        keys.start(START_KEY, published_port=published, dev_origin=None)
        refused = inside.get("/health", headers={"host": host})
        address = f"http://127.0.0.1:{published or 8765}"

        assert refused.status_code == 400
        assert refused.text == ANSWERS_AT.format(address=address)
        told = urlsplit(address).netloc
        assert inside.get("/health", headers={"host": told}).status_code == 200


@pytest.mark.usefixtures("client")
def test_a_refused_host_on_an_arrival_with_no_port_is_told_the_address_without_one() -> (
    None
):
    """A UNIX socket states no port, so any port of the loopback host is answered there."""
    sent: list[dict] = []

    async def send(message: dict) -> None:
        sent.append(message)

    async def receive() -> NoReturn:
        raise AssertionError("a refused request is not read")

    scope = {
        "type": "http",
        "scheme": "http",
        "method": "GET",
        "path": "/health",
        "server": ["/run/traitform.sock", None],
        "headers": [(b"host", b"localhost")],
    }

    asyncio.run(app(scope, receive, send))

    assert sent[0]["status"] == 400
    assert sent[1]["body"].decode() == ANSWERS_AT.format(
        address="http://127.0.0.1"
    )


@pytest.mark.usefixtures("client")
def test_a_published_port_that_differs_from_the_one_inside_is_the_one_named() -> (
    None
):
    """Where a port is published, Host and Origin name it and never the port bound inside."""
    keys.start(START_KEY, published_port=9000, dev_origin=None)
    inside = TestClient(app, base_url="http://127.0.0.1:8765")
    published = {"host": "127.0.0.1:9000"}

    assert inside.get("/health").status_code == 400
    assert inside.get("/health", headers=published).status_code == 200
    inside.headers["host"] = published["host"]
    holder = entered(inside)
    assert (
        holder.get(
            "/api/state", headers={"origin": "http://127.0.0.1:9000"}
        ).status_code
        == 200
    )
    assert (
        holder.get(
            "/api/state", headers={"origin": "http://127.0.0.1:8765"}
        ).status_code
        == 403
    )


def test_a_published_backend_takes_the_port_it_was_told_or_refuses_to_start(
    tmp_path: Path,
) -> None:
    """With a published port stated, a taken port refuses the start and a free one is bound.

    The backend bound to the port it was told answers a Host naming the published port alone.
    """
    from traitform_mcp.web_client import LOOPBACK_HOST, free_port

    workspace = tmp_path / "published"
    workspace.mkdir()
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as taken:
        taken.bind((LOOPBACK_HOST, 0))
        port = taken.getsockname()[1]
        refused = subprocess.run(
            HANDED,
            env=backend_environ(
                workspace,
                TRAITFORM_WEB_PORT=str(port),
                TRAITFORM_PUBLISHED_PORT="9000",
            ),
            cwd=str(workspace),
            input=f"{new_key()}\n",
            capture_output=True,
            text=True,
            check=False,
            timeout=START_WAIT_S,
        )
    assert refused.returncode != 0
    assert refused.stderr.strip().endswith(
        f"Port {port} is taken, and the backend is published on port 9000 from it, so it "
        f"cannot move to another. Free port {port}, then start Traitform again."
    )

    told = free_port(0)
    with (tmp_path / "published.out").open("wb") as out:
        process = subprocess.Popen(
            HANDED,
            env=backend_environ(
                workspace,
                TRAITFORM_WEB_PORT=str(told),
                TRAITFORM_PUBLISHED_PORT="9000",
            ),
            cwd=str(workspace),
            stdin=subprocess.PIPE,
            stdout=out,
            stderr=subprocess.STDOUT,
        )
    try:
        hand_start_key(process)
        bound = answering_port(process, workspace, host="127.0.0.1:9000")
        inside = httpx.get(f"http://127.0.0.1:{bound}/health", timeout=5)
    finally:
        process.terminate()
        process.wait(timeout=30)
    assert bound == told
    assert inside.status_code == 400


def test_a_backend_started_by_hand_prints_one_way_in_that_works_once(
    tmp_path: Path,
) -> None:
    """Started by hand, the backend makes its own key and prints the address to open."""
    with backend_process(tmp_path / "by-hand", by_hand=True) as backend:
        (line,) = (
            said
            for said in backend.said().splitlines()
            if said.startswith("Open Traitform")
        )
        address = line.rpartition(" ")[2]
        with backend.client() as anyone:
            code = {"code": code_in(address)}
            first = anyone.post("/api/enter", json=code)
            again = anyone.post("/api/enter", json=code)
            unkeyed = anyone.get("/api/state")
            keyed = anyone.get(
                "/api/state",
                headers={"Authorization": f"Bearer {first.json()['key']}"},
            )
    assert address.startswith(f"http://127.0.0.1:{backend.port}/#in=")
    assert line == f"Open Traitform here, once, within 60 seconds: {address}"
    assert (first.status_code, keyed.status_code) == (200, 200)
    _assert_not_taken(again)
    _assert_not_taken(unkeyed)


def test_a_starters_backend_prints_no_way_in_and_logs_no_key(
    tmp_path: Path,
) -> None:
    """A backend handed its start key takes the way in its starter signs and writes no secret.

    Nothing it writes while it starts, serves a keyed request and socket, and refuses a request,
    a socket and a way in holds the start key, a window key, a refused key or a way in's code.
    """
    from websockets.exceptions import InvalidStatus
    from websockets.sync.client import connect
    from websockets.typing import Subprotocol

    wrong = new_key()
    with backend_process(tmp_path / "handed") as backend:
        assert backend.start_key is not None
        code = way_in_code(backend.start_key, WAY_IN_S)
        sockets = f"ws://127.0.0.1:{backend.port}/ws/state"
        with backend.client() as holder:
            entered(holder, backend.start_key)
            window = holder.headers["Authorization"].removeprefix("Bearer ")
            assert holder.get("/api/state").status_code == 200
            taken = holder.post("/api/enter", json={"code": code})
            _assert_not_taken(holder.post("/api/enter", json={"code": code}))
            _assert_not_taken(
                holder.get(
                    "/api/state", headers={"Authorization": f"Bearer {wrong}"}
                )
            )
        stated = [Subprotocol("traitform"), Subprotocol(window)]
        with connect(sockets, subprotocols=stated) as opened:
            assert opened.subprotocol == "traitform"
            assert json.loads(opened.recv(timeout=10))["type"] == (
                "state_snapshot"
            )
        with pytest.raises(InvalidStatus):
            connect(
                sockets,
                subprotocols=[Subprotocol("traitform"), Subprotocol(wrong)],
            )
    said = backend.said()
    assert taken.status_code == 200
    assert "Open Traitform" not in said
    assert "#in=" not in said
    assert "/api/enter" in said, said
    assert "401" in said, said
    name, _ends, signature = code.split(".")
    for secret in (
        backend.start_key,
        window,
        wrong,
        taken.json()["key"],
        name,
        signature,
    ):
        assert secret not in said


def test_a_start_key_is_32_random_bytes_on_the_first_line_of_what_a_starter_writes() -> (
    None
):
    """A starter's line is read as the key, and one that is no key refuses, naming none of it."""
    import io

    from traitform_web.trust_boundary import read_start_key

    handed = new_key()
    assert read_start_key(io.StringIO(f"{handed}\nanother line\n")) == handed
    for no_key in ("", "\n", "short\n", f"{handed}{handed}\n", "é" * 43):
        with pytest.raises(ValueError, match="no start key") as refused:
            read_start_key(io.StringIO(no_key))
        assert no_key.strip() == "" or no_key.strip() not in str(refused.value)


def test_an_answer_behind_the_key_is_asked_for_again_and_the_page_is_held_in_no_frame(
    client: TestClient,
) -> None:
    """A keyed answer is ``no-cache`` and varies on the key; the page forbids every frame."""
    keyed = client.get("/api/state")
    assert keyed.headers["cache-control"] == "no-cache"
    assert "Authorization" in keyed.headers["vary"]
    if (page.STATIC_DIR / "index.html").exists():
        served = _anyone().get("/")
        assert (
            served.headers["content-security-policy"]
            == "frame-ancestors 'none'"
        )


def test_a_socket_is_opened_by_the_key_among_its_protocols(
    client: TestClient,
) -> None:
    """A page's socket states ``traitform`` and its key, and is answered ``traitform``."""
    key = client.headers["Authorization"].removeprefix("Bearer ")
    anyone = _anyone()

    with anyone.websocket_connect(
        "ws://127.0.0.1/ws/state", subprotocols=["traitform", key]
    ) as opened:
        assert opened.accepted_subprotocol == "traitform"
        assert opened.receive_json()["type"] == "state_snapshot"
    with client.websocket_connect("ws://127.0.0.1/ws/state") as opened:
        assert opened.accepted_subprotocol is None
        assert opened.receive_json()["type"] == "state_snapshot"
    for stated in (["traitform"], ["traitform", new_key()], [key], None):
        with pytest.raises(WebSocketDisconnect) as closed:
            with anyone.websocket_connect(
                "ws://127.0.0.1/ws/state", subprotocols=stated
            ):
                pass
        assert (closed.value.code, closed.value.reason) == (1008, SAYS)


def _event(project_id: str) -> dict:
    return PanelPost(
        event=Banner(text="a note"), project_id=project_id
    ).model_dump(mode="json")


EVENTS = "/api/events/results"

START = {"conversation": "c-1", "source": "startup", "transcript_path": None}

NOT_THE_SESSIONS_PROJECT = {
    "detail": "An agent's session shows events in the window only for the project it was "
    "started in."
}


def _open(client: TestClient, project: OpenProject) -> None:
    answer = client.post(
        "/api/projects/open", json={"id": project.id, "user": "tester"}
    )
    assert answer.status_code == 200, answer.text


@pytest.mark.usefixtures("fake_terminal")
def test_a_sessions_key_opens_its_own_start_and_its_projects_events_alone(
    opened: OpenProject,
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A session's key opens two routes of the whole table, for its own session and project.

    Every other route and socket refuses it as it refuses no key, an acknowledgment's and a
    dismissal's among them; another session's start answers 403; and once the session ends its
    key opens nothing.
    """
    session_id, key = launched_session(client, tmp_path, monkeypatch)
    agent = _holding(key)
    start = f"/api/terminal/sessions/{session_id}/session-start"

    answered = [
        call
        for call in registered_calls(app)
        if not _refused_for_no_key(agent, *call) and not _is_open(*call)
    ]
    assert sorted(answered) == [
        ("POST", "/api/events/x"),
        ("POST", "/api/terminal/sessions/x/session-start"),
    ]
    assert agent.post(EVENTS, json=_event(opened.id)).status_code == 200
    assert agent.post(start, json=START).json()["kind"] == "told"
    not_its_own = agent.post(
        "/api/terminal/sessions/term_another/session-start", json=START
    )
    assert not_its_own.status_code == 403
    assert not_its_own.json() == {
        "detail": "An agent's session reports its own start alone."
    }
    assert _refused_for_no_key(agent, "GET", EVENTS)
    assert _refused_for_no_key(agent, "POST", f"{EVENTS}/dismissals")
    assert _refused_for_no_key(agent, "POST", "/api/results/export_csv")

    ended = client.post(
        f"/api/terminal/sessions/{session_id}/end", json={"user": "tester"}
    )
    assert ended.status_code == 200, ended.text
    assert _refused_for_no_key(agent, "POST", EVENTS)
    assert _refused_for_no_key(agent, "POST", start)


@pytest.mark.usefixtures("fake_terminal")
def test_a_sessions_key_shows_no_event_for_a_project_opened_after_its_start(
    opened: OpenProject,
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The session's own project is compared, whichever project is open by then."""
    _session_id, key = launched_session(client, tmp_path, monkeypatch)
    agent = _holding(key)
    other = named_project(tmp_path.parent / "other", "other")
    assert agent.post(EVENTS, json=_event(other.id)).status_code == 409

    _open(client, other)
    later = agent.post(EVENTS, json=_event(other.id))

    assert later.status_code == 403
    assert later.json() == NOT_THE_SESSIONS_PROJECT
    assert agent.post(EVENTS, json=_event(opened.id)).status_code == 409
    assert client.post(EVENTS, json=_event(other.id)).status_code == 200


@pytest.mark.usefixtures("fake_terminal")
def test_a_session_started_in_no_project_shows_no_event_whatever_is_open_by_then(
    made: OpenProject,
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session_id, key = launched_session(client, tmp_path, monkeypatch)
    agent = _holding(key)
    _open(client, made)

    refused = agent.post(EVENTS, json=_event(made.id))

    assert refused.status_code == 403
    assert refused.json() == NOT_THE_SESSIONS_PROJECT
    assert client.post(EVENTS, json=_event(made.id)).status_code == 200
    assert (
        agent.post(
            f"/api/terminal/sessions/{session_id}/session-start", json=START
        ).status_code
        == 200
    )


@pytest.mark.usefixtures("fake_terminal")
def test_a_launch_that_starts_no_agent_leaves_no_session_key(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A launch whose spawn fails holds no key afterwards, and the next launch is given one."""
    handed: list[str] = []
    spawn = pty_host.spawn_pty

    def failing(*launch: object) -> NoReturn:
        env = launch[-1]
        assert isinstance(env, dict)
        handed.append(env[SESSION_KEY_ENV])
        raise OSError("no such program")

    monkeypatch.setattr(pty_host, "spawn_pty", failing)
    refused = client.post("/api/terminal/sessions", json=LAUNCH)
    monkeypatch.setattr(pty_host, "spawn_pty", spawn)

    assert refused.status_code == 503
    (key,) = handed
    assert keys.session(key) is None
    assert _refused_for_no_key(_holding(key), "POST", EVENTS)


@pytest.mark.usefixtures("fake_terminal")
def test_no_key_is_written_to_a_launch_argument_a_record_or_a_log(
    opened: OpenProject,
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A session's key, the window's and the start key stand in no argv, audit line or log line.

    The launch, a refused request and a refused socket are made while every logger is captured.
    """
    from tests._audit_fixtures import audit_rows

    argv_file = tmp_path / "agent-argv.json"
    monkeypatch.setenv("FAKE_TERMINAL_ARGV_FILE", str(argv_file))
    window = client.headers["Authorization"].removeprefix("Bearer ")
    wrong = new_key()
    with caplog.at_level(0):
        _session_id, session = launched_session(client, tmp_path, monkeypatch)
        assert _refused_for_no_key(_holding(wrong), "GET", "/api/state")
        assert _refused_for_no_key(_holding(wrong), SOCKET, "/ws/state")
        _assert_not_taken(_entering(f"{wrong}.1.{wrong}"))

    written = "\n".join(
        [
            argv_file.read_text(encoding="utf-8"),
            json.dumps(audit_rows(opened.root), default=str),
            caplog.text,
            *(str(record.__dict__) for record in caplog.records),
        ]
    )
    assert "agent_terminal_started" in written
    for secret in (session, window, wrong, START_KEY):
        assert secret not in written


@pytest.mark.usefixtures("fake_terminal")
def test_a_process_the_terminal_did_not_start_works_and_says_the_window_was_not_shown(
    opened: OpenProject,
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A tool run with no session key does its work and answers that the window shows nothing.

    Over a served backend with the project open, ``save_annotations`` writes the label document
    and passes on the answer that nothing was posted; run again under a session's key, it
    passes on that the window took the event.
    """
    from traitform_mcp.dataset_layout import UNDATED_BUCKET, image_dir
    from traitform_mcp.tools.annotation_tools import save_annotations
    from traitform_mcp.web_client import NOT_SHOWN

    from tests._producer_fixtures import write_image
    from tests._web_fixtures import bound_to
    from tools.smoke_terminal_e2e import served

    bound = bound_to(opened)
    image = write_image(image_dir(opened.root, UNDATED_BUCKET) / "IMG_1.JPG")
    monkeypatch.setenv("TRAITFORM_ALLOW_PANEL_EVENTS", "1")
    monkeypatch.delenv(SESSION_KEY_ENV, raising=False)
    _session, key = launched_session(client, tmp_path, monkeypatch)
    with served(app, bound.workspace):
        apart = save_annotations(bound, str(image), [], actor=None)
        monkeypatch.setenv(SESSION_KEY_ENV, key)
        within = save_annotations(bound, str(image), [], actor=None)

    assert apart["written"] == within["written"] == [image.stem]
    assert apart["window"] == {"kind": "not_posted", "reason": NOT_SHOWN}
    assert within["window"]["kind"] == "taken"
