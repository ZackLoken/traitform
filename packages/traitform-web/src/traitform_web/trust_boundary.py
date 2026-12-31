"""The network trust boundary: who the backend serves, checked in one place before any route runs.

It serves only a connection arriving through this machine, addressed to the loopback host at the
port it is published on, from its own page, and holding a key (:class:`Keys`). Open to a
connection with no key are :data:`OPEN_PATHS` and the built page's files alone.

Locality is a property of the accepted connection, never of a configured bind host: the ASGI
``scope["server"]`` is the local address the connection arrived on, and a connection through
anything but a loopback address or a UNIX socket is refused. One canonical authority parser serves
the arrival, the Host header and the Origin header.

Three secrets are kept in memory alone, each ``secrets.token_urlsafe()``'s 32 random bytes and
compared in constant time: the start key, which whoever starts the backend holds and which signs a
way in (:func:`way_in`); a window key, answered once to a page that used a way in and good for
every request until the backend ends; and a session key, given to an agent's session and good for
that session's start and its panel events.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import ipaddress
import json
import logging
import re
import secrets
import threading
import time
from collections.abc import Awaitable, Callable, Mapping, MutableMapping
from dataclasses import dataclass
from typing import Any, TextIO
from urllib.parse import urlsplit

from starlette.datastructures import MutableHeaders

from traitform_web import page

logger = logging.getLogger(__name__)

Scope = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Mapping[str, Any]]]
Send = Callable[[MutableMapping[str, Any]], Awaitable[None]]

Authority = tuple[str, int | None]
"""A canonical host and a port; ``None`` stands for the arrival's own port."""

_DEFAULT_PORTS = {"http": 80, "https": 443}

_ORIGIN_REFUSAL_WS = "origin not allowed"
_ORIGIN_REFUSAL_HTTP = (
    f"{_ORIGIN_REFUSAL_WS}: a request from another origin is refused."
)

NOT_STARTED_HERE = (
    "This tab wasn't opened from Traitform's start link. "
    "Use the link it printed when it started."
)
"""What a connection holding no key is answered, and a way in that is not taken."""

ANSWERS_AT = "Traitform only works at {address}. Use that address instead."
"""What a connection naming a Host the backend does not answer to is answered, ``{address}``
the one it does answer at (:func:`answers_at`)."""

PAGE_PATH = "/"
"""The route the built page is served at."""

HEALTH_PATH = "/health"
"""The route of the health answer."""

ENTER_PATH = "/api/enter"
"""The route a page posts its way in's code to."""

FRONTEND_SERVING_PATHS = frozenset({PAGE_PATH, HEALTH_PATH})
"""The paths the app serves for itself, the built page and the health answer; neither is an API
route."""

OPEN_PATHS = FRONTEND_SERVING_PATHS | {ENTER_PATH}
"""The paths a connection with no key is served: the page, which holds no data, the health answer,
which says only that the backend is up, and the way in."""

PAGE_FILES_PREFIX = f"/{page.ASSETS_DIR.name}/"
"""The prefix of the built page's files, which hold no data and are served with no key."""

SESSION_KEY_ROUTES = (
    re.compile(r"/api/events/[^/]+"),
    re.compile(r"/api/terminal/sessions/[^/]+/session-start"),
)
"""The two routes a session key opens, each for a ``POST``: a panel event, and a session's start."""

SOCKET_PROTOCOL = "traitform"
"""The protocol name a page's socket states, its window key the value beside it."""

WAY_IN_PREFIX = "in="
"""What a way in's address holds after its ``#``, before the code."""

WAY_IN_SECONDS = 60
"""How long a way in lasts where a browser opens it at once. Provisional: the design's value for
a start script, beside the 0.04 to 0.81 seconds a browser already open took from a way in's
signing to the answer of ``/api/enter`` (five ways in, one laptop), its own start left out."""

PUBLISHED_PORT_ENV = "TRAITFORM_PUBLISHED_PORT"
"""The variable stating the port a browser reaches the backend on, where a forwarder publishes it
on another than the one the backend binds."""

DEV_ORIGIN_ENV = "TRAITFORM_DEV_ORIGIN"
"""The variable naming the development page's origin, the one other origin a request may come
from."""

EXPOSURE_REFUSAL = (
    "this connection arrived through a network address: the backend serves this machine only, "
    "since what it serves is filesystem reads and writes and an interactive agent terminal, "
    "which is keyboard access to a coding agent."
)


def canonical_host(host: str) -> str:
    """Return the canonical spelling of a host.

    Lower-cased, no trailing dot, IPv6 unbracketed, an IPv4-mapped IPv6 address unwrapped to its
    IPv4 form. Raises ``ValueError`` for anything that is not a host: empty, whitespace or
    control characters, userinfo, a backslash.
    """
    h = host.strip()
    if (
        not h
        or any(c.isspace() or ord(c) < 32 for c in h)
        or "@" in h
        or "\\" in h
    ):
        raise ValueError(f"not a host: {host!r}")
    h = h.lower().rstrip(".")
    if h.startswith("[") and h.endswith("]"):
        h = h[1:-1]
    try:
        ip = ipaddress.ip_address(h)
    except ValueError:
        return h
    mapped = getattr(ip, "ipv4_mapped", None)
    return str(mapped or ip)


def parse_authority(value: str, default_port: int | None) -> Authority:
    """Parse ``host[:port]`` into a canonical authority; a missing port takes ``default_port``.

    Raises ``ValueError`` for a malformed value: a scheme, a path, a query, a fragment, userinfo,
    mismatched IPv6 brackets, or a port that is not a number from 1 to 65535 in the one spelling
    Python writes it in.
    """
    v = value.strip()
    if not v or "/" in v or "?" in v or "#" in v:
        raise ValueError(f"not an authority: {value!r}")
    if v.startswith("["):
        end = v.find("]")
        if end < 0:
            raise ValueError(f"not an authority: {value!r}")
        host, rest = v[: end + 1], v[end + 1 :]
        if rest and not rest.startswith(":"):
            raise ValueError(f"not an authority: {value!r}")
        port_text = rest[1:] if rest else ""
    else:
        host, sep, port_text = v.rpartition(":")
        if not sep:
            host, port_text = v, ""
        elif ":" in host:
            raise ValueError(f"not an authority: {value!r}")
    if not port_text:
        return canonical_host(host), default_port
    try:
        port = int(port_text)
    except ValueError as exc:
        raise ValueError(f"not an authority: {value!r}") from exc
    if str(port) != port_text or not 1 <= port <= 65535:
        raise ValueError(f"not an authority: {value!r}")
    return canonical_host(host), port


def is_loopback_host(host: str) -> bool:
    """Return whether ``host``, canonically spelled, is the one loopback host the servers bind.

    That host is :data:`~traitform_mcp.web_client.LOOPBACK_HOST`; a malformed host is not it.
    """
    from traitform_mcp.web_client import LOOPBACK_HOST

    try:
        return canonical_host(host) == LOOPBACK_HOST
    except ValueError:
        return False


def arrival(scope: Mapping[str, Any]) -> tuple[str, int | None] | None:
    """Return the local address a connection was accepted on, or None when the scope has none."""
    server = scope.get("server")
    if not server or not server[0]:
        return None
    return str(server[0]), server[1]


def local_arrival(scope: Mapping[str, Any]) -> bool:
    """Return whether the connection arrived through this machine.

    That is the loopback host, or a UNIX socket path.
    """
    at = arrival(scope)
    if at is None:
        return False
    host = at[0]
    return is_loopback_host(host) or "/" in host or "\\" in host


def _http_scheme(scheme: str) -> str:
    """Return ``scheme`` with WebSocket schemes replaced by their HTTP counterparts."""
    return {"ws": "http", "wss": "https"}.get(scheme, scheme)


def _request_scheme(scope: Mapping[str, Any]) -> str:
    return _http_scheme(str(scope.get("scheme") or "http"))


def _header_values(scope: Mapping[str, Any], name: bytes) -> list[str]:
    return [
        v.decode("latin-1")
        for k, v in scope.get("headers") or ()
        if k.lower() == name
    ]


def request_authority(scope: Mapping[str, Any]) -> Authority | None:
    """Return the Host header as a canonical authority.

    None when it is absent, duplicated or malformed.
    """
    values = _header_values(scope, b"host")
    if len(values) != 1:
        return None
    try:
        return parse_authority(
            values[0], _DEFAULT_PORTS.get(_request_scheme(scope))
        )
    except ValueError:
        return None


def _reached_port(
    scope: Mapping[str, Any], published_port: int | None
) -> int | None:
    """Return the port a browser reaches the backend on: ``published_port``, else the arrival's."""
    at = arrival(scope)
    return published_port or (at[1] if at else None)


def host_allowed(scope: Mapping[str, Any], published_port: int | None) -> bool:
    """Return whether Host names the loopback host at the port the backend is reached on.

    That port is ``published_port`` where one is stated and the connection's arrival port
    otherwise.
    """
    at = arrival(scope)
    authority = request_authority(scope)
    if at is None or authority is None:
        return False
    port = _reached_port(scope, published_port)
    return is_loopback_host(authority[0]) and (
        port is None or authority[1] == port
    )


def answers_at(scope: Mapping[str, Any], published_port: int | None) -> str:
    """Return the address the backend answers a browser at, for this connection.

    It is the loopback host at the port :func:`host_allowed` holds a Host to, and with no
    port where that one holds a Host to none: an arrival that states no port, with none
    published.
    """
    from traitform_mcp.web_client import LOOPBACK_HOST

    port = _reached_port(scope, published_port)
    return f"http://{LOOPBACK_HOST}" if port is None else own_origin(port)


Origin = tuple[str, Authority]
"""An origin: its scheme, ``ws`` read as ``http`` and ``wss`` as ``https``, and its authority."""


def parse_origin(origin: str) -> Origin | None:
    """Return ``origin`` as a scheme and a canonical authority, or ``None`` for what is no origin.

    No origin: a scheme other than HTTP's and WebSocket's, no host, a path, a query, a fragment
    or userinfo.
    """
    try:
        parts = urlsplit(origin.strip())
    except ValueError:
        return None
    if parts.scheme not in ("http", "https", "ws", "wss") or not parts.netloc:
        return None
    if (
        parts.path not in ("", "/")
        or parts.query
        or parts.fragment
        or "@" in parts.netloc
    ):
        return None
    scheme = _http_scheme(parts.scheme)
    try:
        return scheme, parse_authority(parts.netloc, _DEFAULT_PORTS[scheme])
    except ValueError:
        return None


def origin_allowed(
    origin: str | None,
    scope: Mapping[str, Any],
    published_port: int | None,
    dev_origin: Origin | None,
) -> bool:
    """Return whether an Origin is allowed by this backend.

    Only an absent Origin (``None``) is a non-browser client and is allowed. A present Origin,
    empty included, is refused unless it is the backend's own page's, ``http`` at the loopback
    host at the port the backend is reached on (``published_port`` where one is stated, else the
    arrival's), or it is ``dev_origin``.
    """
    if origin is None:
        return True
    parsed = parse_origin(origin)
    if parsed is None:
        return False
    if parsed == dev_origin:
        return True
    scheme, (host, port) = parsed
    reached = _reached_port(scope, published_port)
    return (
        scheme == "http"
        and is_loopback_host(host)
        and (reached is None or port == reached)
    )


def own_origin(port: int) -> str:
    """Return the origin of the backend's own page where a browser reaches it on ``port``."""
    from traitform_mcp.web_client import LOOPBACK_HOST

    return f"http://{LOOPBACK_HOST}:{port}"


def new_key() -> str:
    """Return a new secret: 32 random bytes, as ``secrets.token_urlsafe`` writes them."""
    return secrets.token_urlsafe()


def read_start_key(stream: TextIO) -> str:
    """Return the start key a starter wrote as the first line of ``stream``.

    Raises ``ValueError``, naming no part of what was read, for a line that is not 32 random
    bytes as :func:`new_key` writes them.
    """
    key = stream.readline().strip()
    try:
        held = base64.urlsafe_b64decode(f"{key}=")
    except (binascii.Error, ValueError):
        held = b""
    if len(held) != secrets.DEFAULT_ENTROPY:
        raise ValueError(
            "the first line of the standard input is no start key: a starter writes there "
            f"{secrets.DEFAULT_ENTROPY} random bytes as Python's secrets.token_urlsafe() "
            "writes them"
        )
    return key


def _digest(key: str) -> bytes:
    return hashlib.sha256(key.encode("utf-8")).digest()


def _signature(start_key: str, signed: bytes) -> bytes:
    """Return the signature of ``signed`` under ``start_key``: HMAC-SHA256, in hexadecimal.

    ``signed`` is a way in's name, a dot and its end, byte for byte as the code holds them.
    """
    return (
        hmac.new(start_key.encode("utf-8"), signed, hashlib.sha256)
        .hexdigest()
        .encode("ascii")
    )


def way_in_code(start_key: str, lasts_s: int) -> str:
    """Return the code of a new way in, which :meth:`Keys.enter` takes once.

    It is a new random name, the time it ends, ``lasts_s`` seconds from now, and their signature
    under ``start_key``, so it is taken for the start ``start_key`` began and for no other.
    """
    signed = f"{new_key()}.{int(time.time()) + lasts_s}".encode("ascii")
    return b".".join((signed, _signature(start_key, signed))).decode("ascii")


def way_in(start_key: str, origin: str, lasts_s: int) -> str:
    """Return a way in at ``origin``: an address a browser opens once to be given a window key.

    It holds a new :func:`way_in_code` after :data:`WAY_IN_PREFIX`, in the part of an address a
    browser sends to no server.
    """
    return f"{origin}/#{WAY_IN_PREFIX}{way_in_code(start_key, lasts_s)}"


class NotEnteredError(Exception):
    """A way in that is not taken: used before, ended, altered, or signed for another start."""


@dataclass(frozen=True)
class KeyedSession:
    """The agent's session a session key was given to, and the project it was started in."""

    session_id: str
    project_id: str | None


class Keys:
    """One backend's secrets, in memory alone, and how its start said a browser reaches it.

    Until :meth:`start` nothing is held, so no way in is taken and no key opens anything.
    ``published_port`` is the port a browser reaches the backend on, ``None`` for the one each
    connection arrives on, and ``dev_origin`` the development page's origin, ``None`` for none.
    """

    def __init__(self) -> None:
        """Hold nothing."""
        self._lock = threading.Lock()
        self._start_key: str | None = None
        self._used: dict[bytes, int] = {}
        self._windows: list[bytes] = []
        self._sessions: dict[str, tuple[bytes, KeyedSession]] = {}
        self.published_port: int | None = None
        self.dev_origin: Origin | None = None

    def start(
        self,
        start_key: str,
        *,
        published_port: int | None,
        dev_origin: str | None,
    ) -> None:
        """Begin a start of the backend under ``start_key``, ending every key of an earlier one.

        Raises ``ValueError`` naming :data:`DEV_ORIGIN_ENV` for a ``dev_origin`` that is no
        origin.
        """
        parsed = None if dev_origin is None else parse_origin(dev_origin)
        if dev_origin is not None and parsed is None:
            raise ValueError(
                f"{DEV_ORIGIN_ENV} names {dev_origin!r}, which is no origin: a scheme, a host "
                "and a port, such as http://127.0.0.1:5173"
            )
        with self._lock:
            self._start_key = start_key
            self._used = {}
            self._windows = []
            self._sessions = {}
            self.published_port = published_port
            self.dev_origin = parsed

    def enter(self, code: str) -> str:
        """Take the way in whose code is ``code``, once, and return a new window key.

        The signature is compared first, over the code's bytes as they arrived, and only a code
        whose signature holds is read. Raises :class:`NotEnteredError` for a code whose signature
        is not this start's, one whose end is not written as :func:`way_in_code` writes it, one
        whose time has ended, and one used before.
        """
        try:
            signed, _, signature = code.encode("utf-8").rpartition(b".")
        except UnicodeEncodeError:
            raise NotEnteredError from None
        with self._lock:
            if self._start_key is None or not hmac.compare_digest(
                signature, _signature(self._start_key, signed)
            ):
                raise NotEnteredError
            name, _, written = signed.partition(b".")
            try:
                ends = int(written)
            except ValueError:
                raise NotEnteredError from None
            if str(ends).encode("ascii") != written:
                raise NotEnteredError
            now = time.time()
            self._used = {
                used: until
                for used, until in self._used.items()
                if until > now
            }
            if ends <= now or name in self._used:
                raise NotEnteredError
            self._used[name] = ends
            key = new_key()
            self._windows.append(_digest(key))
        return key

    def window(self, presented: str | None) -> bool:
        """Return whether ``presented`` is a window key of this start."""
        if presented is None:
            return False
        digest = _digest(presented)
        with self._lock:
            return any(
                hmac.compare_digest(digest, held) for held in self._windows
            )

    def new_session(self, session_id: str, project_id: str | None) -> str:
        """Return a new key for the agent's session ``session_id``, started in ``project_id``.

        ``project_id`` is ``None`` for a session started in no project.
        """
        key = new_key()
        with self._lock:
            self._sessions[session_id] = (
                _digest(key),
                KeyedSession(session_id, project_id),
            )
        return key

    def session(self, presented: str | None) -> KeyedSession | None:
        """Return the session ``presented`` is the key of, or ``None`` when it is no session's."""
        if presented is None:
            return None
        digest = _digest(presented)
        with self._lock:
            return next(
                (
                    session
                    for held, session in self._sessions.values()
                    if hmac.compare_digest(digest, held)
                ),
                None,
            )

    def end_session(self, session_id: str) -> None:
        """End the key of the session ``session_id``, where it has one."""
        with self._lock:
            self._sessions.pop(session_id, None)


keys = Keys()
"""The running backend's keys. Whoever starts the backend begins them (:meth:`Keys.start`)."""


def _presented(scope: Mapping[str, Any]) -> tuple[str | None, bool]:
    """Return the key a connection presents, and whether a socket's protocols carried it.

    A socket's is the value beside :data:`SOCKET_PROTOCOL` among the protocols it states, the one
    thing a page can set on a socket; any connection's is its ``Authorization`` header's bearer
    token.
    """
    if scope["type"] == "websocket":
        stated = scope.get("subprotocols") or []
        if len(stated) == 2 and stated[0] == SOCKET_PROTOCOL:
            return stated[1], True
    values = _header_values(scope, b"authorization")
    if len(values) == 1 and values[0].startswith("Bearer "):
        return values[0].removeprefix("Bearer "), False
    return None, False


def _open(scope: Mapping[str, Any]) -> bool:
    """Return whether the connection asks for a path served with no key."""
    path = str(scope["path"])
    return scope["type"] == "http" and (
        path in OPEN_PATHS or path.startswith(PAGE_FILES_PREFIX)
    )


def _takes_session_key(scope: Mapping[str, Any]) -> bool:
    """Return whether the connection is to one of :data:`SESSION_KEY_ROUTES`."""
    return (
        scope["type"] == "http"
        and scope["method"] == "POST"
        and any(
            route.fullmatch(str(scope["path"])) for route in SESSION_KEY_ROUTES
        )
    )


def _keyed(send: Send, by_protocol: bool) -> Send:
    """Return ``send`` for an answer behind a key.

    An HTTP answer is sent ``no-cache`` and varying on ``Authorization``, so a browser asks again
    before it shows one it kept. A socket whose key came among its protocols (``by_protocol``) is
    accepted under :data:`SOCKET_PROTOCOL` where its route names none, since a socket that states
    a protocol and is answered none fails.
    """

    async def sending(message: MutableMapping[str, Any]) -> None:
        if message["type"] == "http.response.start":
            headers = MutableHeaders(scope=message)
            headers["Cache-Control"] = "no-cache"
            headers.add_vary_header("Authorization")
        elif (
            by_protocol
            and message["type"] == "websocket.accept"
            and not message.get("subprotocol")
        ):
            message["subprotocol"] = SOCKET_PROTOCOL
        await send(message)

    return sending


class TrustBoundaryMiddleware:
    """Refuse connections the backend must not serve, before any route runs.

    Applies to ``http`` and ``websocket`` scopes only; a ``lifespan`` scope carries no arrival. An
    arrival that is not :func:`local_arrival` is refused with the exposure message; a Host the
    backend does not answer to (:func:`host_allowed`) is answered 400 with :data:`ANSWERS_AT`,
    naming the address it does answer at, a socket closed with 1008; and an Origin
    :func:`origin_allowed` does not admit is refused on every method and socket, a duplicated one
    the same way a duplicated Host is. A refused arrival is logged once per client and arrival
    address pair.

    Behind those, a connection is served only with a key of ``keys``. A window key opens every
    route and socket. With none, :data:`OPEN_PATHS` and the paths under :data:`PAGE_FILES_PREFIX`
    are served. A session key opens :data:`SESSION_KEY_ROUTES` alone. Anything else is answered
    401 with :data:`NOT_STARTED_HERE`, a socket closed with 1008. A connection served behind a key
    is answered as :func:`_keyed` sends, and its ``scope["state"]["keyed_session"]`` holds the
    :class:`KeyedSession` whose key opened it, ``None`` for a window key.
    """

    def __init__(
        self,
        app: Callable[[Scope, Receive, Send], Awaitable[None]],
        keys: Keys,
    ) -> None:
        """Wrap the ASGI ``app`` the admitted connections reach, admitted by ``keys``."""
        self.app = app
        self.keys = keys
        self._logged: set[str] = set()

    async def __call__(
        self, scope: Scope, receive: Receive, send: Send
    ) -> None:
        """Pass an admitted scope to the wrapped app, or answer the refusal the class states."""
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        if not local_arrival(scope):
            self._log_refusal(scope)
            await _refuse(scope, send, 403, EXPOSURE_REFUSAL)
            return
        if not host_allowed(scope, self.keys.published_port):
            address = answers_at(scope, self.keys.published_port)
            await _refuse(scope, send, 400, ANSWERS_AT.format(address=address))
            return
        if not self._origin_ok(scope):
            detail = (
                _ORIGIN_REFUSAL_WS
                if scope["type"] == "websocket"
                else _ORIGIN_REFUSAL_HTTP
            )
            await _refuse(scope, send, 403, detail)
            return
        presented, by_protocol = _presented(scope)
        session = None
        if not self.keys.window(presented):
            if _open(scope):
                await self.app(scope, receive, send)
                return
            session = self.keys.session(presented)
            if session is None or not _takes_session_key(scope):
                await _refuse_no_key(scope, send)
                return
        scope.setdefault("state", {})["keyed_session"] = session
        await self.app(scope, receive, _keyed(send, by_protocol))

    def _origin_ok(self, scope: Mapping[str, Any]) -> bool:
        """Return whether this scope's Origin header, if any, is one :func:`origin_allowed` admits.

        A duplicated Origin is refused.
        """
        values = _header_values(scope, b"origin")
        if len(values) > 1:
            return False
        return origin_allowed(
            values[0] if values else None,
            scope,
            self.keys.published_port,
            self.keys.dev_origin,
        )

    def _log_refusal(self, scope: Mapping[str, Any]) -> None:
        client = scope.get("client")
        at = arrival(scope)
        key = f"{client[0] if client else 'unknown client'} via {at[0] if at else 'no address'}"
        if key not in self._logged:
            self._logged.add(key)
            logger.warning("refused %s: %s", key, EXPOSURE_REFUSAL)


async def _answer(
    send: Send, status: int, headers: list[tuple[bytes, bytes]], body: bytes
) -> None:
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [
                *headers,
                (b"content-length", str(len(body)).encode("ascii")),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})


async def _close(send: Send, detail: str) -> None:
    await send(
        {"type": "websocket.close", "code": 1008, "reason": detail[:120]}
    )


async def _refuse(
    scope: Mapping[str, Any], send: Send, status: int, detail: str
) -> None:
    if scope["type"] == "websocket":
        await _close(send, detail)
        return
    await _answer(
        send,
        status,
        [(b"content-type", b"text/plain; charset=utf-8")],
        detail.encode("utf-8"),
    )


async def _refuse_no_key(scope: Mapping[str, Any], send: Send) -> None:
    """Answer 401 with :data:`NOT_STARTED_HERE` as the detail a page reads, or close a socket."""
    if scope["type"] == "websocket":
        await _close(send, NOT_STARTED_HERE)
        return
    await _answer(
        send,
        401,
        [
            (b"content-type", b"application/json"),
            (b"www-authenticate", b"Bearer"),
        ],
        json.dumps({"detail": NOT_STARTED_HERE}).encode("utf-8"),
    )
