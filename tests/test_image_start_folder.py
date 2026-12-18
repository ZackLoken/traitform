"""The start folder's compose file, the image's first program and the build tool agree."""

from __future__ import annotations

import re

import yaml

from tests import REPO_ROOT
from tools import build_image
from traitform_web import container
from traitform_web.trust_boundary import PUBLISHED_PORT_ENV

_LOCKS = REPO_ROOT / "packages" / "traitform-web" / "image"


def _service() -> dict:
    composed = yaml.safe_load(
        (REPO_ROOT / build_image.COMPOSE_FILE).read_text(encoding="utf-8")
    )
    (service,) = composed["services"].values()
    return service


def test_the_published_port_reaches_the_forwarder_and_is_stated_to_the_backend() -> (
    None
):
    service = _service()
    (published,) = service["ports"]
    host, inside = re.fullmatch(
        r"127\.0\.0\.1:(\$\{[^}]+\}):(\d+)", published
    ).groups()

    assert int(inside) == container.FORWARDED_PORT
    assert service["environment"][PUBLISHED_PORT_ENV] == host


def test_each_build_the_tool_offers_has_its_lock_and_names_its_image() -> None:
    service = _service()

    assert sorted(lock.stem for lock in _LOCKS.glob("*.txt")) == sorted(
        build_image.BUILDS
    )
    assert f"${{{build_image.BUILD_VARIABLE}:?" in service["image"]
