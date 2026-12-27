"""The Python floor is one fact: every package's requires-python agrees."""

from __future__ import annotations

import re
import tomllib
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
PACKAGES = (
    "traitform-store",
    "traitform-annotation",
    "traitform-mcp",
    "traitform-web",
)


def floor_of(package: str) -> str:
    """Return the minor version ``package``'s ``requires-python`` floor names, as ``3.N``."""
    project = tomllib.loads(
        (REPO / "packages" / package / "pyproject.toml").read_text(
            encoding="utf-8"
        )
    )
    requires = project["project"]["requires-python"]
    match = re.fullmatch(r">=(\d+\.\d+)", requires)
    assert match, f"{package} states requires-python {requires!r}, not >=3.N"
    return match.group(1)


def test_every_package_states_one_python_floor() -> None:
    floors = {package: floor_of(package) for package in PACKAGES}
    assert len(set(floors.values())) == 1, floors
