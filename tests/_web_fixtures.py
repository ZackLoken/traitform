"""Web backend fixtures over a scratch workspace.

They start the web backend over a scratch workspace, take a way in for a client of it, make a
test directory a project, open it in the web backend, and post the focus tool's own event through
the panel route.
"""

from __future__ import annotations

import asyncio
import os
import subprocess
import sys
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

from traitform_mcp.project_record import CaptureInvariances
from traitform_web.trust_boundary import (
    ENTER_PATH,
    WAY_IN_PREFIX,
    keys,
    new_key,
    way_in_code,
)

if TYPE_CHECKING:
    from collections.abc import Callable

    import httpx as wire
    import pytest
    from fastapi.testclient import TestClient
    from starlette.testclient import httpx
    from traitform_mcp.workspace import BoundProject
    from traitform_web.jobstore import Job, JobRegistry
    from traitform_web.routes.inference import InferenceJob
    from traitform_web.state import OpenProject

INVARIANCES = CaptureInvariances(
    horizontal_flip=True,
    vertical_flip=True,
    rotation=180,
    color=True,
    intensity=True,
    scale=True,
)
"""A sample breeder's answer: every capture transform leaves the trait's measurement unchanged."""


def inference_job(
    images_dir: str | Path, project: str | Path, **change: object
) -> InferenceJob:
    """Return a job over the capture ``images_dir`` for ``project``, as the launch route makes one.

    It is ``user:tester``'s, publishing the bucket ``out`` from no checkpoint under an empty
    statement, with ``change`` laid over it.
    """
    from traitform_mcp.pipelines.execution import Stated
    from traitform_web.routes.inference import InferenceJob

    return InferenceJob(
        job_id="job",
        project=str(project),
        checkpoint_path="",
        images_dir=str(images_dir),
        bucket="out",
        actor="user:tester",
        stated=Stated(),
    ).model_copy(update=change)


def named_project(
    path: Path,
    display_name: str,
    *,
    invariances: CaptureInvariances = INVARIANCES,
) -> OpenProject:
    """Make ``path`` a project named ``display_name`` through the platform's own creation door.

    ``initialize_project`` writes its record, holding an id, that name, the site "north orchard"
    and ``invariances`` (the sample :data:`INVARIANCES` unless stated), and the call is asserted
    to return no error. Returns an ``OpenProject`` of ``path`` and the id.
    """
    from traitform_mcp.tools.project_tools import initialize_project
    from traitform_web.state import OpenProject

    result = initialize_project(
        str(path), display_name, "north orchard", invariances, actor=None
    )
    assert "error" not in result, result
    return OpenProject(path, result["record"]["id"])


START_KEY = new_key()
"""The start key the tests' backend is started under, which signs their ways in."""

WAY_IN_S = 60
"""How long a way in a test signs lasts: a sample value, the one a start script's lasts."""


def code_in(address: str) -> str:
    """Return the code the way in ``address`` holds after its ``#``, as the page reads it."""
    return urlsplit(address).fragment.removeprefix(WAY_IN_PREFIX)


def entered[C: httpx.Client | wire.Client](
    client: C, start_key: str = START_KEY
) -> C:
    """Take a new way in signed under ``start_key`` through ``client``; return it holding the key.

    The way in is posted to the backend's own route, which is asserted to answer a window key,
    and ``client`` sends that key with every request and socket from then on.
    """
    answer = client.post(
        ENTER_PATH, json={"code": way_in_code(start_key, WAY_IN_S)}
    )
    assert answer.status_code == 200, answer.text
    client.headers["Authorization"] = f"Bearer {answer.json()['key']}"
    return client


BACKEND_COMMAND = [sys.executable, "-m", "traitform_web"]
"""The backend's own entry point, as a person starts it by hand."""

HANDED = [*BACKEND_COMMAND, "--start-key-stdin"]
"""The backend's entry point as a starter starts it, the start key on its standard input."""

START_WAIT_S = 240.0
"""How long a backend's own process may take to answer, a build of the whole frontend included
(about 11 s measured here)."""


def hand_start_key(process: subprocess.Popen[bytes]) -> str:
    """Write a new start key on the standard input of ``process``, as a backend's starter does.

    ``process`` is a backend started as :data:`HANDED` with its standard input a pipe, which is
    closed after the key's line. Returns the key.
    """
    key = new_key()
    assert process.stdin is not None
    process.stdin.write(f"{key}\n".encode("ascii"))
    process.stdin.close()
    return key


def backend_environ(workspace: Path, **named: str) -> dict[str, str]:
    """Return this process's environment for a backend of its own over ``workspace``.

    ``TRAITFORM_WORKSPACE`` names ``workspace``, ``TRAITFORM_WEB_PORT`` asks for a port the
    operating system assigns, ``TRAITFORM_IMAGE_ROOTS`` is dropped, and ``named`` is laid over.
    """
    env = dict(os.environ)
    env.pop("TRAITFORM_IMAGE_ROOTS", None)
    return env | {
        "TRAITFORM_WORKSPACE": str(workspace),
        "TRAITFORM_WEB_PORT": "0",
        "PYTHONUNBUFFERED": "1",
        **named,
    }


def answering_port(
    process: subprocess.Popen[bytes], workspace: Path, host: str | None = None
) -> int:
    """Return the port ``process`` recorded under ``workspace`` once its health answers there.

    The health probe names ``host`` as its Host where one is given. A process that exits first,
    and one that does not answer within :data:`START_WAIT_S`, fail the test.
    """
    import httpx
    from traitform_mcp.web_client import NoBackendPortError, resolve_web_port

    __tracebackhide__ = True
    deadline = time.monotonic() + START_WAIT_S
    while True:
        assert process.poll() is None, "the backend exited before it answered"
        assert time.monotonic() < deadline, "the backend never came up"
        try:
            port = resolve_web_port(workspace)
            health = httpx.get(
                f"http://127.0.0.1:{port}/health",
                headers={} if host is None else {"host": host},
                timeout=5,
            )
            if health.status_code == 200:
                return port
        except (NoBackendPortError, httpx.HTTPError):
            pass
        time.sleep(0.5)


@dataclass(frozen=True)
class BackendProcess:
    """A backend running as its own process over a scratch workspace.

    ``start_key`` is the key it was handed, ``None`` for one started by hand, which makes its
    own; ``output`` is the file both its output streams go to.
    """

    process: subprocess.Popen[bytes]
    port: int
    start_key: str | None
    output: Path

    def client(self) -> wire.Client:
        """Return a client of the backend holding no key."""
        import httpx

        return httpx.Client(base_url=f"http://127.0.0.1:{self.port}")

    def said(self) -> str:
        """Return what the backend has written so far."""
        return self.output.read_text(encoding="utf-8", errors="replace")


@contextmanager
def backend_process(
    workspace: Path, *, by_hand: bool = False, **named: str
) -> Iterator[BackendProcess]:
    """Run the backend over ``workspace`` as its own process until the block ends.

    It is started as :data:`HANDED` and handed a new start key, or ``by_hand`` as
    :data:`BACKEND_COMMAND`, under :func:`backend_environ` with ``named`` laid over, its output
    written to a file beside ``workspace``. Yields once its health answers
    (:func:`answering_port`); the process is ended on exit.
    """
    workspace.mkdir(parents=True, exist_ok=True)
    output = workspace.parent / f"{workspace.name}.out"
    with output.open("wb") as out:
        process = subprocess.Popen(
            BACKEND_COMMAND if by_hand else HANDED,
            env=backend_environ(workspace, **named),
            cwd=str(workspace),
            stdin=subprocess.PIPE,
            stdout=out,
            stderr=subprocess.STDOUT,
        )
    try:
        start_key = None if by_hand else hand_start_key(process)
        yield BackendProcess(
            process, answering_port(process, workspace), start_key, output
        )
    finally:
        process.terminate()
        process.wait(timeout=30)


@contextmanager
def backend_session(workspace: Path) -> Iterator[TestClient]:
    """Start the web backend serving ``workspace`` and yield a loopback client of it.

    The backend starts with the store bound, ``TRAITFORM_WORKSPACE`` naming ``workspace`` and
    ``TRAITFORM_IMAGE_ROOTS`` unset, configured with the workspace and no additive image roots,
    its keys begun under :data:`START_KEY` with no published port and no development origin. The
    client has taken a way in (:func:`entered`). On exit, by return or by exception, the backend
    the session started with is bound again whatever a test bound or unbound meanwhile, the open
    project is closed, that backend's connections are closed and both environment variables are
    restored.
    """
    import traitform_store
    from fastapi.testclient import TestClient
    from traitform_web.app import app
    from traitform_web.state import store

    names = ("TRAITFORM_WORKSPACE", "TRAITFORM_IMAGE_ROOTS")
    saved = {name: os.environ.get(name) for name in names}
    backend = traitform_store.bind()
    os.environ["TRAITFORM_WORKSPACE"] = str(workspace)
    os.environ.pop("TRAITFORM_IMAGE_ROOTS", None)
    store.configure(workspace, ())
    keys.start(START_KEY, published_port=None, dev_origin=None)
    try:
        yield entered(TestClient(app, base_url="http://127.0.0.1"))
    finally:
        traitform_store.bind(backend)
        try:
            opened = store.opened
            if opened is not None:
                asyncio.run(store.close_project(opened.id))
        finally:
            backend.close()
            for key, value in saved.items():
                if value is None:
                    os.environ.pop(key, None)
                else:
                    os.environ[key] = value


class ObservedTurn:
    """A lock that delegates to ``lock``, recording each thread's attempt, acquisition and release.

    ``events`` holds ``(event, thread id)`` pairs in the order they happened, and ``changed`` is
    notified at each one.
    """

    def __init__(self, lock: threading.Lock) -> None:
        self.lock = lock
        self.events: list[tuple[str, int]] = []
        self.changed = threading.Condition()

    def _record(self, event: str) -> None:
        with self.changed:
            self.events.append((event, threading.get_ident()))
            self.changed.notify_all()

    def __enter__(self) -> None:
        self._record("attempted")
        self.lock.acquire()
        self._record("acquired")

    def __exit__(self, *exc: object) -> None:
        self._record("released")
        self.lock.release()


def bound_to(project: OpenProject) -> BoundProject:
    """Return a ``BoundProject`` of ``project``'s root and id.

    The binding is under the workspace this process names (``TRAITFORM_WORKSPACE``).
    """
    from traitform_mcp.workspace import (
        BoundProject,
        workspace_from_environment,
    )

    return BoundProject(project.root, project.id, workspace_from_environment())


def posted_focus(
    client: TestClient,
    project: OpenProject,
    monkeypatch: pytest.MonkeyPatch,
    focus: Callable[[BoundProject], dict],
) -> httpx.Response:
    """Post the event ``focus`` makes ``focus_human_attention`` send, through the panel route.

    ``focus`` calls the tool for the bound ``project``; the tool's own post is replaced, through
    ``monkeypatch``, by a capture of its target, panel and event. The tool's answer is asserted
    to carry no error and one ``AnnotateFocus`` to be captured. Returns the route's answer.
    """
    from traitform_mcp import web_client
    from traitform_mcp.web_client import (
        AnnotateFocus,
        Panel,
        PanelEvent,
        PanelEventAnswer,
        PanelEventTaken,
        PanelPost,
    )

    posted: list[tuple[Panel, PanelPost]] = []

    def captured(
        target: BoundProject, panel: Panel, event: PanelEvent
    ) -> PanelEventAnswer:
        posted.append((panel, PanelPost(event=event, project_id=target.id)))
        return PanelEventTaken(url="u")

    monkeypatch.setattr(web_client, "post_panel_event", captured)
    answer = focus(bound_to(project))
    assert "error" not in answer, answer
    ((panel, post),) = posted
    assert isinstance(post.event, AnnotateFocus), post
    return client.post(
        f"/api/events/{panel}", json=post.model_dump(mode="json")
    )


def new_project(path: Path) -> OpenProject:
    """Make ``path`` a project named "Test project" (:func:`named_project`)."""
    return named_project(path, "Test project")


def open_new_project(path: Path) -> OpenProject:
    """Make ``path`` a project (:func:`new_project`) and open it in the web backend."""
    from traitform_web.state import store

    project = new_project(path)
    asyncio.run(store.open_project(project))
    return project


BROWSER = {"Origin": "http://127.0.0.1"}
"""The Origin a browser on the backend's own page sends, which an acknowledgment requires."""


def acknowledged_post(
    client: TestClient,
    url: str,
    body: dict,
    *,
    reason: str,
    user: str = "breeder",
) -> httpx.Response:
    """Post ``body`` to ``url`` as ``user``, refused, then again under an acknowledgment.

    The first post is asserted to answer 400 naming a result hash; the second carries the
    browser headers and an acknowledgment of that hash for ``reason``. Returns the second
    response.
    """
    body = {**body, "user": user}
    refused = client.post(url, json=body)
    assert refused.status_code == 400, refused.text
    digest = refused.json()["detail"]["shipping"]["result_sha256"]
    assert digest is not None, refused.text
    return client.post(
        url,
        headers=BROWSER,
        json={
            **body,
            "acknowledgment": {"reason": reason, "result_sha256": digest},
        },
    )


WAIT_S = 60.0
"""How long a test waits on a route's background worker to end. A sample bound, far above a
scratch workspace's worker time."""


def ended[J: Job](registry: JobRegistry[J], job_id: str) -> J:
    """Wait for the job ``job_id`` names in ``registry`` to end and return its snapshot then.

    The job's own thread is joined for at most :data:`WAIT_S`; one still running raises.
    """
    job = registry.get(job_id)
    assert job is not None, job_id
    assert job.thread is not None, job_id
    job.thread.join(timeout=WAIT_S)
    assert not job.thread.is_alive(), job_id
    done = registry.get(job_id)
    assert done is not None, job_id
    return done
