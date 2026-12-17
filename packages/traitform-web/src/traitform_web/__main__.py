"""Entry point: ``python -m traitform_web``.

Resolves the workspace ``TRAITFORM_WORKSPACE`` names once, holds a checkout's page for as long as it
serves (rebuilding it first when it is stale, :func:`traitform_web.page.serving`), binds the
loopback address at ``TRAITFORM_WEB_PORT`` (default 8765), records the port it bound under the
workspace, then serves the app configured with that workspace.
"""

from __future__ import annotations

import os

import uvicorn

from traitform_mcp.web_client import (
    LOOPBACK_HOST,
    free_port,
    record_backend_port,
)
from traitform_store import bind
from traitform_web.page import serving

DEFAULT_PORT = 8765
"""The port asked for when ``TRAITFORM_WEB_PORT`` is unset."""


def main() -> None:
    """Resolve the workspace once, hold the page, publish the port under the workspace, and serve.

    The page is held (:func:`~traitform_web.page.serving`) before the port is recorded and the app
    imported; why a stale page was not rebuilt is handed to the app as
    ``app.state.page_not_rebuilt``, for its stale-page sentence. The app is configured with that
    workspace and the image roots. Refuses what
    :func:`~traitform_mcp.workspace.workspace_from_environment` refuses.
    """
    from traitform_mcp.workspace import workspace_from_environment

    workspace = workspace_from_environment()
    bind()
    requested = int(os.environ.get("TRAITFORM_WEB_PORT", str(DEFAULT_PORT)))
    with serving() as not_rebuilt:
        port = free_port(requested)
        record_backend_port(workspace, port)
        # Imported only now: the import mounts the page's assets as the page holds them.
        from traitform_web.app import app
        from traitform_web.paths import image_roots_from_environment
        from traitform_web.state import store

        app.state.page_not_rebuilt = not_rebuilt
        store.configure(workspace, image_roots_from_environment())
        uvicorn.run(app, host=LOOPBACK_HOST, port=port)


if __name__ == "__main__":
    main()
