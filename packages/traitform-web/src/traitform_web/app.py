"""FastAPI application: the GUI state, the panel-event hub, the built frontend and health probe.

The GUI state is served as a snapshot and over its WebSocket; every domain route is mounted from
``traitform_web.routes``.
"""

from __future__ import annotations

import asyncio
import itertools
import logging
import uuid
from collections import defaultdict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import (
    FastAPI,
    HTTPException,
    Request,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.websockets import WebSocketState
from pydantic import BaseModel, ConfigDict

from traitform_mcp.audit import (
    AuditEntryNotWrittenError,
    now,
    record_event_or_raise,
)
from traitform_mcp.buckets import NotABucketError
from traitform_mcp.identity import NoActorError, actor
from traitform_mcp.web_client import (
    ActiveTab,
    Banner,
    GuiState,
    Panel,
    PanelPost,
    ProjectNotOpenRefusal,
)
from traitform_store import (
    StoreBusyError,
    StoreLostError,
    VersionConflictError,
    bind,
)
from traitform_web import page
from traitform_web.routes import register_all as _register_routes
from traitform_web.routes.audit_gap import audit_gap_409
from traitform_web.state import (
    NoProjectOpenError,
    NoSelectionError,
    PanelEnvelope,
    ProjectNotOpenError,
    SnapshotProject,
    StateNotification,
    StateSnapshotMessage,
    store as _gui_store,
)
from traitform_web.trust_boundary import (
    ENTER_PATH,
    NOT_STARTED_HERE,
    KeyedSession,
    NotEnteredError,
    TrustBoundaryMiddleware,
    keys,
)

logger = logging.getLogger(__name__)


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Size GDAL's block cache, check the bundle and warm the agent terminal before the app serves.

    The institution the entry point opened (``app.state.window``), where there is one, is started
    and looked at again while a page is open, until the app stops. The backend starts with no
    project open. A stale bundle
    (:func:`~traitform_web.page.stale_bundle`, given ``app.state.page_not_rebuilt``) is logged and
    held for the state snapshots until the app stops.
    """
    # GDAL's block cache is sized once per process, at its entry point.
    from traitform_mcp.pipelines.raster_source import configure_gdal_cache

    configure_gdal_cache()
    _app.state.stale_bundle = await asyncio.to_thread(
        page.stale_bundle, _app.state.page_not_rebuilt
    )
    if _app.state.stale_bundle is not None:
        logger.warning(_app.state.stale_bundle)
    try:
        from traitform_web import terminal

        terminal.prewarm()
    except Exception:  # pragma: no cover - prewarm is best-effort
        logger.exception("agent terminal prewarm failed to start")
    window = _app.state.window
    looking = None
    if window is not None:
        await window.started()
        looking = asyncio.create_task(window.keep_looking())
    yield
    if looking is not None:
        looking.cancel()
        with suppress(asyncio.CancelledError):
            await looking
    # Off the loop: terminate can block for seconds, breaking in-flight WebSocket close handshakes.
    try:
        from traitform_web.routes import terminal as terminal_routes

        await asyncio.to_thread(terminal_routes.shutdown_all)
    except Exception:  # pragma: no cover - shutdown cleanup is best-effort
        logger.exception("agent terminal shutdown failed")
    _app.state.stale_bundle = None


# Bound at import, so a route exercised without the app's lifespan running still has a store.
bind()


app = FastAPI(title="Traitform", version="0.1.0", lifespan=_lifespan)
app.state.stale_bundle = None
app.state.page_not_rebuilt = None
app.state.window = None

app.add_middleware(TrustBoundaryMiddleware, keys=keys)

# A label document's JSON grows with its polygon count, to megabytes on a dense image.
app.add_middleware(GZipMiddleware, minimum_size=1000)

_register_routes(app)

_state_watchers: set[WebSocket] = set()


async def _bad_request_handler(
    _request: Request, exc: Exception
) -> JSONResponse:
    """Answer 400 with the reason.

    For a request on the selected capture while none is, a directory read as a bucket it is not,
    or an act naming no person.
    """
    return JSONResponse(status_code=400, content={"detail": str(exc)})


app.add_exception_handler(NoSelectionError, _bad_request_handler)
app.add_exception_handler(NotABucketError, _bad_request_handler)
app.add_exception_handler(NoActorError, _bad_request_handler)


async def _conflict_handler(_request: Request, exc: Exception) -> JSONResponse:
    """Answer 409 with the reason.

    For a request made while no project is open, or whose store write found its record locked
    by another writer or at a version other than the one it expected.
    """
    return JSONResponse(status_code=409, content={"detail": str(exc)})


app.add_exception_handler(NoProjectOpenError, _conflict_handler)
app.add_exception_handler(StoreBusyError, _conflict_handler)
app.add_exception_handler(VersionConflictError, _conflict_handler)


async def _unavailable_handler(
    _request: Request, exc: Exception
) -> JSONResponse:
    """Answer 503 with the reason: a store this backend lost, refused until it restarts."""
    return JSONResponse(status_code=503, content={"detail": str(exc)})


app.add_exception_handler(StoreLostError, _unavailable_handler)


@app.exception_handler(ProjectNotOpenError)
async def _project_not_open_handler(
    _request: Request, exc: ProjectNotOpenError
) -> JSONResponse:
    """Answer 409 naming the open project to a request built for another one."""
    refusal = ProjectNotOpenRefusal(
        message=str(exc), open_project_id=exc.open_project_id
    )
    return JSONResponse(
        status_code=409, content={"detail": refusal.model_dump()}
    )


# Minted per process, so a client's wsVersion guard admits a restarted backend's first snapshot.
SERVER_EPOCH = uuid.uuid4().hex


def state_snapshot_message(
    notification: StateNotification,
) -> StateSnapshotMessage:
    """Return ``notification``'s state-snapshot envelope."""
    opened = _gui_store.opened
    return StateSnapshotMessage(
        type="state_snapshot",
        state=notification.state,
        version=notification.version,
        project=None if opened is None else SnapshotProject.of(opened),
        epoch=SERVER_EPOCH,
        bundle=app.state.stale_bundle,
    )


async def _send_to_each(message: BaseModel, sockets: set[WebSocket]) -> None:
    """Send ``message`` as JSON to every connected socket in ``sockets``.

    A socket that is disconnected, already or by this send, is removed; any other fault raises.
    A panel event the store has withdrawn (``StateStore.withdrawn``) is sent to no socket from
    then on.
    """
    text = message.model_dump_json()
    for ws in list(sockets):
        if ws.application_state is WebSocketState.CONNECTED and not (
            isinstance(message, PanelEnvelope)
            and _gui_store.withdrawn(message)
        ):
            with suppress(WebSocketDisconnect):
                await ws.send_text(text)
        if ws.application_state is WebSocketState.DISCONNECTED:
            sockets.discard(ws)


async def _broadcast_state_snapshot(notification: StateNotification) -> None:
    """Push the new state, version and open project to every state socket."""
    await _send_to_each(state_snapshot_message(notification), _state_watchers)


_gui_store.subscribe(_broadcast_state_snapshot)


@app.get("/api/state")
def get_state() -> GuiState:
    """Return the GUI state the store holds."""
    return _gui_store.state


class ActiveTabPayload(BaseModel):
    """The active tab to record."""

    active_tab: ActiveTab


@app.post("/api/state/tab")
async def set_active_tab(payload: ActiveTabPayload) -> None:
    """Record ``active_tab`` in the GUI state."""
    await _gui_store.mutate(
        lambda _held: {"active_tab": payload.active_tab},
        project=_gui_store.opened,
    )


@app.websocket("/ws/state")
async def state_ws(websocket: WebSocket) -> None:
    """Push live GuiState snapshots over the socket; replays the current snapshot on connect.

    One-directional: an inbound frame is read and discarded, only to detect disconnect.
    """
    await websocket.accept()
    _state_watchers.add(websocket)
    try:
        await websocket.send_text(
            state_snapshot_message(_gui_store.notification()).model_dump_json()
        )
        async for _ in websocket.iter_text():
            pass
    except WebSocketDisconnect:
        pass
    finally:
        _state_watchers.discard(websocket)


# An event id's timestamp keeps it distinct across a restart, which resets this counter.
_event_counter = itertools.count(1)
_panel_subscribers: dict[Panel, set[WebSocket]] = defaultdict(set)


if page.ASSETS_DIR.exists():
    app.mount(
        f"/{page.ASSETS_DIR.name}",
        StaticFiles(directory=str(page.ASSETS_DIR)),
    )


FRONTEND_SERVING_PATHS = frozenset({"/", "/health"})
"""The paths this app serves for itself, the built frontend's page and the health probe; neither
is an API route."""


@app.get("/health")
def health() -> dict:
    """Answer the health probe with ``{"status": "ok"}``."""
    return {"status": "ok"}


class WayInTaken(BaseModel):
    """The code of a way in, as a page read it from its address."""

    model_config = ConfigDict(extra="forbid")

    code: str


class Entered(BaseModel):
    """A window key, answered once to the page whose way in was taken."""

    key: str


@app.post(ENTER_PATH)
def enter(taken: WayInTaken) -> Entered:
    """Take the way in whose code ``taken`` holds, once, and answer a new window key.

    Answers 401 with :data:`~traitform_web.trust_boundary.NOT_STARTED_HERE` for a code used
    before, one whose time has ended, and one this start of the backend did not sign.
    """
    try:
        return Entered(key=keys.enter(taken.code))
    except NotEnteredError as exc:
        raise HTTPException(401, NOT_STARTED_HERE) from exc


@app.get("/")
def index() -> Response:
    """Serve the built frontend's ``index.html``, or a 503 saying the bundle is missing.

    The page is sent with ``frame-ancestors 'none'``, so no other page holds it in a frame.
    """
    index_path = page.STATIC_DIR / "index.html"
    if index_path.exists():
        return FileResponse(
            str(index_path),
            headers={"Content-Security-Policy": "frame-ancestors 'none'"},
        )
    return JSONResponse(
        status_code=503,
        content={
            "error": "GUI not built",
            "detail": (
                "This installation carries no frontend bundle; the repository "
                "README's Setup section states how the bundle is built and installed."
            ),
            "api_docs": "/docs",
        },
    )


NOT_THE_SESSIONS_PROJECT = (
    "An agent's session shows events in the window only for the project it was "
    "started in."
)
"""What a panel event sent under a session's key answers when it names another project."""


@app.post("/api/events/{panel}")
async def post_panel_event(
    panel: Panel, posted: PanelPost, request: Request
) -> None:
    """Accept a pushed panel event (:class:`~traitform_mcp.web_client.PanelPost`) and broadcast it.

    A path naming no panel, or an event that is none of the four panel events, answers 422. An
    event naming any project but the open one answers 409 (``StateStore.admit``), naming the
    open one's ``open_project_id`` when another is open and the none-open message when none is,
    and is neither retained nor broadcast. A focus event is retained and broadcast only once its
    state change is held. The broadcast and replay payload, not this route's response, carries
    the project the event was posted for and the agent identity the sender declared in its
    headers (``agent_identity.HEADERS``, each field ``None`` when not sent). Declared, not
    verified: any sender can set the headers. An event the open project admits that was sent
    under a session's key answers 403 with :data:`NOT_THE_SESSIONS_PROJECT` unless that project
    is the one the session was started in, so one from a session started in none always does.
    """
    from traitform_mcp import agent_identity

    project = _gui_store.admit(posted.project_id)
    session: KeyedSession | None = request.state.keyed_session
    if session is not None and session.project_id != project.id:
        raise HTTPException(403, NOT_THE_SESSIONS_PROJECT)
    focus = posted.event
    # The browser applies a focus event locally and never syncs it back, so the snapshot moves here.
    if focus.event_type == "annotate_focus":
        await _gui_store.mutate(
            lambda _held: {
                "active_tab": "annotate",
                "mode": focus.mode,
                "active_subject": focus.subject,
            },
            project=project,
        )
    envelope = PanelEnvelope(
        panel=panel,
        event=posted.event,
        event_id=f"{now().isoformat()}#{next(_event_counter)}",
        project_id=project.id,
        identity=agent_identity.identity_from_headers(request.headers),
        sent_at_connect=False,
    )
    _gui_store.retain_event(envelope)
    await _send_to_each(envelope, _panel_subscribers[panel])


class PanelDismissal(BaseModel):
    """A dismissal of one panel event by the person ``user`` names, for the project it names."""

    model_config = ConfigDict(extra="forbid")

    user: str
    project_id: str
    event_id: str


class PanelDismissed(BaseModel):
    """What a dismissal did: ``removed`` is whether it took a banner out of the retained events."""

    removed: bool


@app.post("/api/events/{panel}/dismissals")
async def dismiss_panel_event(
    panel: Panel, dismissal: PanelDismissal
) -> PanelDismissed:
    """Remove the banner ``panel`` retains under ``event_id`` and leave one line by the person.

    Once removed, the banner is withdrawn (``StateStore.withdrawn``) and sent to no socket. The
    line, ``panel_event_dismissed``, goes to the log of the project the dismissal was admitted
    for and holds the panel, the event's id and the banner's text. An id ``panel`` retains no
    event under answers ``removed`` false, changes nothing and leaves no line. Answers 400 for a
    ``user`` naming no one and for an id ``panel`` retains an event under that is no banner; 409
    as ``StateStore.admit`` answers for a project that is not the open one, removing nothing; and
    409 stating the removal committed, with its answer, when the line cannot be written
    (:class:`~traitform_web.routes.audit_gap.AuditGapRefusal`).
    """
    person = actor(dismissal.user)
    project = _gui_store.admit(dismissal.project_id)
    held = next(
        (
            event
            for event in _gui_store.retained_events(panel)
            if event.event_id == dismissal.event_id
        ),
        None,
    )
    if held is None:
        return PanelDismissed(removed=False)
    if not isinstance(held.event, Banner):
        raise HTTPException(
            400,
            f"the {panel} panel's event {dismissal.event_id} is a "
            f"{held.event.event_type} event; only a banner is dismissed",
        )
    _gui_store.forget_event(held)
    answer = PanelDismissed(removed=True)
    try:
        await asyncio.to_thread(
            record_event_or_raise,
            "panel_event_dismissed",
            {
                "panel": panel,
                "event_id": held.event_id,
                "text": held.event.text,
            },
            actor=person,
            scope=project.root,
        )
    except AuditEntryNotWrittenError as exc:
        raise audit_gap_409(exc, committed=True, what=answer) from exc
    return answer


@app.websocket("/ws/panel/{panel}")
async def panel_ws(websocket: WebSocket, panel: Panel) -> None:
    """Stream ``panel``'s events over the socket, the open project's retained events first.

    Each retained event is sent as a copy of its envelope with ``sent_at_connect`` set, the
    retained envelope itself unchanged, unless the store has withdrawn it
    (``StateStore.withdrawn``) by its turn. A path naming no panel is closed with 1008 before it
    is accepted. An inbound frame is read and discarded, only to detect disconnect.
    """
    await websocket.accept()
    _panel_subscribers[panel].add(websocket)
    try:
        for event in _gui_store.retained_events(panel):
            if _gui_store.withdrawn(event):
                continue
            await websocket.send_text(
                event.model_copy(
                    update={"sent_at_connect": True}
                ).model_dump_json()
            )
        async for _ in websocket.iter_text():
            pass
    except WebSocketDisconnect:
        pass
    finally:
        _panel_subscribers[panel].discard(websocket)
