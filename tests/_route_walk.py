"""The app's routes, and the state-changing ones among them.

The routes are the frontend route generator's own FastAPI route contexts.
"""

from __future__ import annotations

import importlib
from typing import TYPE_CHECKING

from fastapi.routing import APIRoute

STATE_CHANGING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
"""The HTTP methods that change state."""

if TYPE_CHECKING:
    from types import ModuleType

    from fastapi import FastAPI
    from fastapi.routing import RouteContext


def route_generator() -> ModuleType:
    """Import and return ``tools.generate_frontend_routes``."""
    return importlib.import_module("tools.generate_frontend_routes")


SOCKET = "WEBSOCKET"
"""What :func:`registered_calls` names a socket's method."""


def registered_calls(target: FastAPI) -> list[tuple[str, str]]:
    """Return a (method, path) for every route, socket and mount the app ``target`` registers.

    They are read from the app's own route table, plain routes and mounts included: one per
    declared method of a route, :data:`SOCKET` for a socket, and ``GET`` for a mount, whose path
    is one under it. Each path parameter is filled with ``x``.
    """
    from fastapi.routing import iter_route_contexts
    from starlette.routing import Mount, WebSocketRoute

    calls = []
    for context in iter_route_contexts(target.routes):
        # FastAPI states an included socket's prefixed route on starlette_route alone.
        route = (
            getattr(context, "starlette_route", None) or context.original_route
        )
        path = route.path_format.format_map(
            dict.fromkeys(route.param_convertors, "x")
        )
        if isinstance(route, WebSocketRoute):
            calls.append((SOCKET, path))
        elif isinstance(route, Mount):
            calls.append(("GET", path))
        else:
            calls += [(method, path) for method in sorted(context.methods)]
    return calls


def state_changing_routes(target: FastAPI) -> list[RouteContext]:
    """Return the context of every route of the app ``target`` declaring a state-changing method.

    A state-changing method is one in :data:`STATE_CHANGING_METHODS`.
    """
    return [
        context
        for context in route_generator().api_route_contexts(target)
        if isinstance(context.original_route, APIRoute)
        and context.methods & STATE_CHANGING_METHODS
    ]
