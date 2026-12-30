"""A delivery's plant distance and source equal those worked by hand from the photographs' places.

Three plants stand along one parallel and each photograph is taken a stated few hundredths of an
arcsecond from one of them. The distance each delivered row carries is compared with the arc worked
here from the WGS84 ellipsoid's own two constants, and the source with the order the photographs
were taken in.
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING

import pytest

pytest.importorskip("torch")

from tests import csv_rows
from tests import test_deliver_per_plant_csv as door

if TYPE_CHECKING:
    from pathlib import Path

pytestmark = pytest.mark.usefixtures("confirmed_count_aggregate")

ARCSECOND = 1 / 3600
LATITUDE = 43.2
PLANTS = {
    plant: (LATITUDE, -90.05 + i * ARCSECOND)
    for i, plant in enumerate(("P1", "P2", "P3"))
}
"""Each plant's ``(lat, lon)`` in degrees, each one arcsecond, 22.6 m, east of the one before."""
TAKEN = {
    "a": ("P1", 0.01, 0.0),
    "b": ("P1", -0.03, 0.0),
    "c": ("P1", 0.02, 0.0),
    "d": ("P2", 0.0, 0.04),
    "e": ("P3", 0.0, 0.01),
    "f": ("P3", 0.02, -0.03),
}
"""Each photograph in the order taken: the plant it is taken at, and how many arcseconds north and
east of it. Each reports a positioning error of 1 m, the radius it is matched within."""
UNDOCUMENTED = "e"
"""The photograph the delivered bucket holds no document of, so the delivery does not read it."""

NORTH_M = 30.860176
EAST_M = 22.576666
"""The meters one arcsecond spans northward and eastward at :data:`LATITUDE`, worked by hand.

Two constants define the WGS84 ellipsoid: a = 6378137 m and f = 1 / 298.257223563. With
e2 = f (2 - f) = 0.00669438 and w = 1 - e2 sin(43.2)^2 = 0.99686296, it curves northward at the
radius a (1 - e2) / w^1.5 = 6365368.24 m and eastward at a / w^0.5 = 6388164.77 m, whose parallel
has the radius 6388164.77 cos(43.2) = 4656771.70 m. One arcsecond is pi / 648000 of the first and
the last."""

WANT = {
    "P1": ("mixed", 0.03 * NORTH_M),
    "P2": ("sequence", 0.04 * EAST_M),
    "P3": ("nearest_neighbor", math.hypot(0.02 * NORTH_M, 0.03 * EAST_M)),
}
"""Each plant's delivered source and largest distance in meters, worked by hand from :data:`TAKEN`.

P1: a finds it unclaimed (``sequence``), b and c find it claimed (``nearest_neighbor``), so its
photographs disagree; b is the farthest, 0.03 arcseconds, 0.926 m. P2: d alone, 0.04 arcseconds,
0.903 m. P3: e claims it and is not read; f, the one read, finds it claimed, and lies 0.617 m north
and 0.677 m west of it, 0.916 m away."""


def test_each_plants_delivered_distance_and_source_are_those_worked_by_hand(
    tmp_path: Path,
) -> None:
    captures = {
        door.DATE: {
            stem: (
                PLANTS[plant][0] + north * ARCSECOND,
                PLANTS[plant][1] + east * ARCSECOND,
            )
            for stem, (plant, north, east) in TAKEN.items()
        }
    }
    dataset_root, _ = door._mapped(tmp_path, PLANTS, captures)
    read = [stem for stem in TAKEN if stem != UNDOCUMENTED]
    bucket = door._bucket(
        tmp_path, dataset_root, door.DATE, {stem: 1 for stem in read}
    )

    arguments = door._arguments_over(
        tmp_path,
        dataset_root,
        [bucket],
        [{"date": door.DATE, "stem": stem, "value": 1} for stem in read],
        tuple(PLANTS),
    )
    answer = door._delivered(tmp_path, arguments)

    assert isinstance(answer, dict), answer
    assert "error" not in answer, answer
    rows = {row["plant_id"]: row for row in csv_rows(arguments["output_path"])}
    assert {plant: row["plant_id_source"] for plant, row in rows.items()} == {
        plant: source for plant, (source, _) in WANT.items()
    }
    assert {
        plant: float(row["plant_id_distance_m_max"])
        for plant, row in rows.items()
    } == pytest.approx(
        {plant: distance for plant, (_, distance) in WANT.items()}, abs=1e-5
    )
