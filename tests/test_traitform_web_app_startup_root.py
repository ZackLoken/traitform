"""The web backend's start.

``python -m traitform_web``'s ``main`` publishes the port under the workspace and configures the
backend with it, refusing an unset ``TRAITFORM_WORKSPACE``; a started backend holds no project open;
in the suite the backend runs on a scratch workspace of each test's own.
"""

from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING

import pytest
from fastapi.testclient import TestClient

from tests._web_fixtures import entered
from traitform_web.app import app
from traitform_web.state import store

if TYPE_CHECKING:
    from pathlib import Path

    from traitform_web.state import OpenProject


def test_every_test_starts_the_backend_on_its_own_scratch_workspace(
    tmp_path: Path,
) -> None:
    assert store.workspace == tmp_path.parent
    assert store.image_roots == ()


def test_the_backend_refuses_to_start_with_no_workspace(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import traitform_web.__main__ as entry

    served: list = []
    monkeypatch.setattr(
        entry.uvicorn, "run", lambda *a, **_kwargs: served.append(a)
    )
    monkeypatch.delenv("TRAITFORM_WORKSPACE")

    with pytest.raises(ValueError, match="TRAITFORM_WORKSPACE"):
        entry.main([])
    assert served == []


def test_main_publishes_the_port_and_configures_the_backend_on_one_workspace(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    """``main`` publishes the port and configures the backend on one workspace.

    ``python -m traitform_web``, run as an operator runs it, records under its workspace the port it
    serves on, and serves the backend configured with that workspace and its image roots: a
    tool process resolving the port under the same workspace reaches it, the listing names the
    workspace, and an image under the image root is read while one under neither root is
    refused.
    """
    from tests._producer_fixtures import write_image
    from tests._web_fixtures import backend_process, entered
    from traitform_mcp.web_client import resolve_web_port

    from tests._producer_fixtures import write_image

    elsewhere = tmp_path_factory.mktemp("elsewhere").resolve()
    extra = tmp_path_factory.mktemp("extra").resolve()
    outside = tmp_path_factory.mktemp("outside").resolve()
    for root in (extra, outside):
        write_image(root / "IMG_0001.png", (8, 8))
    with (
        backend_process(elsewhere, TRAITFORM_IMAGE_ROOTS=str(extra)) as served,
        served.client() as asking,
    ):
        assert served.start_key is not None
        entered(asking, served.start_key)
        port = resolve_web_port(elsewhere)
        listing = asking.get("/api/projects")
        admitted, refused = (
            asking.get("/api/images/bands", params={"path": str(image)})
            for image in (extra / "IMG_0001.png", outside / "IMG_0001.png")
        )

    assert port == served.port != 0
    assert listing.json()["workspace"] == str(elsewhere)
    assert admitted.status_code == 200, admitted.text
    assert refused.status_code != 200, refused.text


def test_a_started_backend_holds_no_project_open_whichever_was_opened_before(
    made: OpenProject, client: TestClient
) -> None:
    opened = client.post(
        "/api/projects/open", json={"id": made.id, "user": "grower"}
    )
    assert opened.status_code == 200
    asyncio.run(store.close_project(made.id))

    with TestClient(app, base_url="http://127.0.0.1") as started:
        entered(started)
        assert started.get("/api/projects").json()["open_id"] is None
        assert store.opened is None
