"""Web backend fixtures over a scratch workspace.

They start the web backend over a scratch workspace, make a test directory a project, open it
in the web backend, and post the focus tool's own event through the panel route.
"""

from __future__ import annotations

import asyncio
import os
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import TYPE_CHECKING

from traitform_mcp.project_record import CaptureInvariances

if TYPE_CHECKING:
    from collections.abc import Callable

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


@contextmanager
def backend_session(workspace: Path) -> Iterator[TestClient]:
    """Start the web backend serving ``workspace`` and yield a loopback client of it.

    The backend starts with the store bound, ``TRAITFORM_WORKSPACE`` naming ``workspace`` and
    ``TRAITFORM_IMAGE_ROOTS`` unset, configured with the workspace and no additive image roots. On
    exit, by return or by exception, the backend the session started with is bound again whatever
    a test bound or unbound meanwhile, the open project is closed, that backend's connections are
    closed and both environment variables are restored.
    """
    from fastapi.testclient import TestClient

    import traitform_store
    from traitform_web.app import app
    from traitform_web.state import store

    names = ("TRAITFORM_WORKSPACE", "TRAITFORM_IMAGE_ROOTS")
    saved = {name: os.environ.get(name) for name in names}
    backend = traitform_store.bind()
    os.environ["TRAITFORM_WORKSPACE"] = str(workspace)
    os.environ.pop("TRAITFORM_IMAGE_ROOTS", None)
    store.configure(workspace, ())
    try:
        yield TestClient(app, base_url="http://127.0.0.1")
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
    assert job is not None and job.thread is not None, job_id
    job.thread.join(timeout=WAIT_S)
    assert not job.thread.is_alive(), job_id
    done = registry.get(job_id)
    assert done is not None, job_id
    return done
