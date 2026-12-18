"""Entry point: ``python -m traitform_web [--start-key-stdin]``.

Resolves the folder ``TRAITFORM_WORKSPACE`` names once and holds it as the one running
application's before anything else. Then it holds a checkout's page for as long as it serves
(rebuilding it first when it is stale, :func:`traitform_web.page.serving`), binds the loopback
address at ``TRAITFORM_WEB_PORT`` (default 8765), records the port it bound under the folder, opens
the institution there, begins its keys, and serves the app.

Started by hand it makes its own start key and prints one way in, the address to open. A starter
that hands it the start key on its standard input (``--start-key-stdin``) signs its own ways in
(:func:`traitform_web.trust_boundary.way_in`), and none is printed. Where
``TRAITFORM_PUBLISHED_PORT`` states the port a browser reaches the backend on, it binds the port it
was told or refuses to start.
"""

from __future__ import annotations

import argparse
import os
import sys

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
from traitform_web.trust_boundary import (
    DEV_ORIGIN_ENV,
    PUBLISHED_PORT_ENV,
    WAY_IN_SECONDS,
    keys,
    new_key,
    own_origin,
    read_start_key,
    way_in,
)

DEFAULT_PORT = 8765
"""The port asked for when ``TRAITFORM_WEB_PORT`` is unset."""


class PortTakenError(Exception):
    """The port the backend was told to bind is taken, where it is published and cannot move."""


def _bound_port(requested: int, published: int | None) -> int:
    """Return the port to bind: ``requested``, or where it is taken a free one.

    Raises :class:`PortTakenError` in place of moving where ``published`` states a port, since
    what publishes the backend there forwards to the port it was told.
    """
    port = free_port(requested)
    if published is not None and port != requested:
        raise PortTakenError(
            f"Port {requested} is taken, and the backend is published on port {published} "
            f"from it, so it cannot move to another. Free port {requested}, then start "
            "Traitform again."
        )
    return port


def main(argv: list[str]) -> None:
    """Hold the folder and the page, publish the port, open the institution, begin the keys, serve.

    ``argv`` is the command line after the program's name. The page is held
    (:func:`~traitform_web.page.serving`) before the port is recorded and the app imported; why
    a stale page was not rebuilt is handed to the app as
    ``app.state.page_not_rebuilt``, for its stale-page sentence and the window's problem of it. The
    institution is opened (:func:`traitform_web.window.opened`) as ``app.state.window``, and the
    app is configured with the folder and the image roots. The keys begin under the start key
    read from the standard input (``--start-key-stdin``) or, without it, a new one, whose one way
    in is printed, at ``TRAITFORM_DEV_ORIGIN`` where that names the development page's origin.
    Refuses what :func:`~traitform_mcp.workspace.workspace_from_environment` refuses, a folder
    another application holds, what ``opened`` refuses, a standard input that holds no start key
    (:func:`~traitform_web.trust_boundary.read_start_key`), a ``TRAITFORM_DEV_ORIGIN`` that is no
    origin, and a taken port where ``TRAITFORM_PUBLISHED_PORT`` is stated
    (:class:`PortTakenError`).
    """
    from traitform_mcp.workspace import workspace_from_environment

    parser = argparse.ArgumentParser(
        prog="python -m traitform_web", description=__doc__.splitlines()[0]
    )
    parser.add_argument(
        "--start-key-stdin",
        action="store_true",
        help="read the start key from the first line of the standard input, and print no "
        "way in",
    )
    handed = parser.parse_args(argv).start_key_stdin
    start_key = read_start_key(sys.stdin) if handed else new_key()
    stated = os.environ.get(PUBLISHED_PORT_ENV)
    published = int(stated) if stated else None
    dev_origin = os.environ.get(DEV_ORIGIN_ENV) or None

    workspace = workspace_from_environment()
    with application_lock(workspace):
        bind()
        requested = int(
            os.environ.get("TRAITFORM_WEB_PORT", str(DEFAULT_PORT))
        )
        with serving() as not_rebuilt:
            port = _bound_port(requested, published)
            keys.start(
                start_key, published_port=published, dev_origin=dev_origin
            )
            record_backend_port(workspace, port)
            # Imported only now: the import mounts the page's assets as the page holds them.
            from traitform_web.app import app
            from traitform_web.paths import image_roots_from_environment
            from traitform_web.state import store
            from traitform_web.window import opened

            app.state.page_not_rebuilt = not_rebuilt
            app.state.window = opened(workspace, os.environ, not_rebuilt)
            store.configure(workspace, image_roots_from_environment())
            if not handed:
                address = way_in(
                    start_key,
                    (dev_origin or own_origin(published or port)).rstrip("/"),
                    WAY_IN_SECONDS,
                )
                print(
                    f"Open Traitform here, once, within {WAY_IN_SECONDS} seconds: "
                    f"{address}",
                    flush=True,
                )
            uvicorn.run(app, host=LOOPBACK_HOST, port=port)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except (
        AlreadyRunningError,
        BackupNotPutBackError,
        PortTakenError,
    ) as refused:
        raise SystemExit(str(refused)) from refused
