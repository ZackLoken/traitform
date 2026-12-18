"""Entry point: ``python -m traitform_web``.

Resolves the folder ``TRAITFORM_WORKSPACE`` names once and holds it as the one running
application's before anything else. Then it holds a checkout's page for as long as it serves
(rebuilding it first when it is stale, :func:`traitform_web.page.serving`), binds the loopback
address at ``TRAITFORM_WEB_PORT`` (default 8765), records the port it bound under the folder, opens
the institution there, and serves the app.
"""

from __future__ import annotations

import os

import uvicorn

from traitform_mcp.web_client import (
    LOOPBACK_HOST,
    free_port,
    record_backend_port,
)
from traitform_store import (
    AlreadyRunningError,
    BackupNotPutBackError,
    application_lock,
    bind,
)
from traitform_web.page import serving

DEFAULT_PORT = 8765
"""The port asked for when ``TRAITFORM_WEB_PORT`` is unset."""


def main() -> None:
    """Hold the folder, hold the page, publish the port, open the institution, and serve.

    The page is held (:func:`~traitform_web.page.serving`) before the port is recorded and the app
    imported; why a stale page was not rebuilt is handed to the app as
    ``app.state.page_not_rebuilt``, for its stale-page sentence and the window's problem of it. The
    institution is opened (:func:`traitform_web.window.opened`) as ``app.state.window``, and the
    app is configured with the folder and the image roots. Refuses what
    :func:`~traitform_mcp.workspace.workspace_from_environment` refuses, a folder another
    application holds, and what ``opened`` refuses; one another application holds or a backup was
    not all put back in ends the process with the refusal's sentence alone.
    """
    from traitform_mcp.workspace import workspace_from_environment

    workspace = workspace_from_environment()
    with application_lock(workspace):
        bind()
        requested = int(
            os.environ.get("TRAITFORM_WEB_PORT", str(DEFAULT_PORT))
        )
        with serving() as not_rebuilt:
            port = free_port(requested)
            record_backend_port(workspace, port)
            # Imported only now: the import mounts the page's assets as the page holds them.
            from traitform_web.app import app
            from traitform_web.paths import image_roots_from_environment
            from traitform_web.state import store
            from traitform_web.window import opened

            app.state.page_not_rebuilt = not_rebuilt
            app.state.window = opened(workspace, os.environ, not_rebuilt)
            store.configure(workspace, image_roots_from_environment())
            uvicorn.run(app, host=LOOPBACK_HOST, port=port)


if __name__ == "__main__":
    try:
        main()
    except (AlreadyRunningError, BackupNotPutBackError) as refused:
        raise SystemExit(str(refused)) from refused
