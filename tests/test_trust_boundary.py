"""The network trust boundary's own policy functions.

The tests cover the authority parser and the Origin rule, and the arrival and the Host against a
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
)


def _scope(server: tuple[str, int | None] | None, host: str | None) -> dict:
    headers = [(b"host", host.encode())] if host is not None else []
    return {
        "type": "http",
        "scheme": "http",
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
    assert host_allowed(_scope(("127.0.0.1", 8765), "127.0.0.1:8765"))
    assert not host_allowed(_scope(("127.0.0.1", 8765), "127.0.0.1:9999"))
    assert not host_allowed(_scope(("127.0.0.1", 8765), "localhost:8765"))
    assert not host_allowed(_scope(("127.0.0.1", 8765), "orchard-pc:8765"))
    assert not host_allowed(_scope(("127.0.0.1", 8765), None))


def test_a_loopback_origin_at_any_port_is_served() -> None:
    assert origin_allowed("http://127.0.0.1:5173")
    assert not origin_allowed("http://localhost:5173")
    assert origin_allowed("ws://127.0.0.1:8765")
    assert origin_allowed(None)
    assert not origin_allowed("http://evil.example.com")
    assert not origin_allowed("null")
    assert not origin_allowed("http://attacker.invalid@127.0.0.1:8765/x")
    assert not origin_allowed("http://192.168.1.23:8765")
