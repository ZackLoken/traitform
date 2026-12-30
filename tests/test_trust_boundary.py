"""The network trust boundary's own policy functions.

The tests cover the authority parser, the arrival, the Host and the Origin rule against a
constructed ASGI scope.
"""

from __future__ import annotations

import pytest
from traitform_web.trust_boundary import (
    canonical_host,
    host_allowed,
    is_loopback_host,
    local_arrival,
    origin_allowed,
    parse_authority,
    parse_origin,
)


def _scope(
    server: tuple[str, int | None] | None,
    host: str | None,
    scheme: str = "http",
) -> dict:
    headers = [(b"host", host.encode())] if host is not None else []
    return {
        "type": "websocket" if scheme in ("ws", "wss") else "http",
        "scheme": scheme,
        "server": list(server) if server else None,
        "headers": headers,
    }


def test_the_authority_parser_canonicalises_every_spelling() -> None:
    assert canonical_host("ORCHARD-PC.") == "orchard-pc"
    assert canonical_host("[::ffff:127.0.0.1]") == "127.0.0.1"
    assert parse_authority("[::1]:8765", 80) == ("::1", 8765)
    assert parse_authority("192.168.1.23", 80) == ("192.168.1.23", 80)
    for bad in (
        "a:b:c",
        "host:0",
        "host:abc",
        "[::1",
        "host/x",
        "host?x",
        "user@host",
    ):
        with pytest.raises(ValueError, match="not an authority|not a host"):
            parse_authority(bad, 80)


def test_an_arrival_is_local_or_not() -> None:
    assert local_arrival(_scope(("127.0.0.1", 8765), None))
    assert local_arrival(_scope(("::ffff:127.0.0.1", 8765), None))
    assert local_arrival(_scope(("/tmp/traitform.sock", None), None))
    assert not local_arrival(_scope(("192.168.1.23", 8765), None))
    assert not local_arrival(_scope(("localhost", 80), None))
    for unclassifiable in (("testserver", 80), ("", None), None):
        assert not local_arrival(_scope(unclassifiable, None))
    assert is_loopback_host("[::ffff:127.0.0.1]")
    assert not is_loopback_host("0.0.0.0")


def test_the_host_must_be_the_loopback_host_at_the_arrival_port() -> None:
    def allowed(host: str | None) -> bool:
        return host_allowed(_scope(("127.0.0.1", 8765), host), None)

    assert allowed("127.0.0.1:8765")
    assert not allowed("127.0.0.1:9999")
    assert not allowed("localhost:8765")
    assert not allowed("orchard-pc:8765")
    assert not allowed(None)


def test_the_host_must_name_the_published_port_where_one_is_stated() -> None:
    def allowed(host: str) -> bool:
        return host_allowed(_scope(("127.0.0.1", 8765), host), 9000)

    assert allowed("127.0.0.1:9000")
    assert not allowed("127.0.0.1:8765")
    assert not allowed("localhost:9000")


def test_an_origin_is_served_only_as_the_backends_own_page_or_the_named_one() -> (
    None
):
    scope = _scope(("127.0.0.1", 8765), "127.0.0.1:8765", scheme="ws")
    dev = parse_origin("http://127.0.0.1:5173")

    def allowed(origin: str | None) -> bool:
        return origin_allowed(origin, scope, None, None)

    assert allowed("http://127.0.0.1:8765")
    assert allowed("ws://127.0.0.1:8765")
    assert allowed(None)
    assert not allowed("http://127.0.0.1:5173")
    assert not allowed("https://127.0.0.1:8765")
    assert not allowed("http://localhost:8765")
    assert not allowed("http://evil.example.com")
    assert not allowed("null")
    assert not allowed("http://attacker.invalid@127.0.0.1:8765/x")
    assert not allowed("http://192.168.1.23:8765")
    assert origin_allowed("http://127.0.0.1:5173", scope, None, dev)
    assert not origin_allowed("http://127.0.0.1:5174", scope, None, dev)
    assert origin_allowed("http://127.0.0.1:9000", scope, 9000, None)
    assert not origin_allowed("http://127.0.0.1:8765", scope, 9000, None)
