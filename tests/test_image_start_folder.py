"""The start folder's compose file, the image's first program and the build tool agree."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import pytest
import yaml

import traitform_store as ts
from tests import REPO_ROOT
from tools import build_image
from traitform_web import container
from traitform_web.trust_boundary import PUBLISHED_PORT_ENV
from traitform_web.window import INSTITUTION_VOLUME_VARIABLE

if TYPE_CHECKING:
    from pathlib import Path

_LOCKS = REPO_ROOT / "packages" / "traitform-web" / "image"


def _service() -> dict:
    composed = yaml.safe_load(
        (REPO_ROOT / build_image.COMPOSE_FILE).read_text(encoding="utf-8")
    )
    (service,) = composed["services"].values()
    return service


def test_the_compose_file_states_the_port_and_the_volume_by_the_names_the_backend_reads() -> (
    None
):
    service = _service()
    (published,) = service["ports"]

    assert service["environment"][PUBLISHED_PORT_ENV] == published["published"]
    assert published["target"] == published["published"]
    assert INSTITUTION_VOLUME_VARIABLE in service["environment"]


def test_each_build_the_tool_offers_has_its_lock_and_names_its_image() -> None:
    service = _service()

    assert sorted(lock.stem for lock in _LOCKS.glob("*.txt")) == sorted(
        build_image.BUILDS
    )
    assert f"${{{build_image.BUILD_VARIABLE}:?" in service["image"]


def test_the_first_program_refuses_a_folder_s_name_the_store_refuses_and_takes_one_it_takes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TRAITFORM_WORKSPACE", str(tmp_path / "institution"))
    photos = str(tmp_path / "photos")

    for name in ("Photos", "a=b", "a/b", ""):
        monkeypatch.setenv(
            ts.OUTSIDE_FOLDERS_VARIABLE, json.dumps({name: photos})
        )
        with pytest.raises(
            SystemExit, match="does not start over the folders"
        ):
            container.checked_folders()

    monkeypatch.setenv(
        ts.OUTSIDE_FOLDERS_VARIABLE, json.dumps({"photos": photos})
    )
    container.checked_folders()
