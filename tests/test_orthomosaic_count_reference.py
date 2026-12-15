"""An orthomosaic delivery's per-plant counts equal counts worked by hand, under both regimes.

One georeferenced mosaic holds three plants and eight detections. The plants' positions come from
rasterio, which reads the mosaic's own georeferencing and projects it apart from the platform's
reader. The same detections are delivered by nearest plant and by canopy outline, which give every
plant a different count.

The scene catches a shift of 0.8 of a pixel, 0.4 m, up to the 20 pixels tried, north, south, east
or west, in either of the platform's conversions between a pixel and a place. Detections lie half a
pixel from where their nearest plant changes or is too far, so a shift of the detections' places
changes a count. Two plants lie 0.75 of a pixel inside their outlines, so a shift of the plants'
pixels leaves one outside and its delivery refused.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import pytest

pytest.importorskip("torch")
pytest.importorskip("torchvision")

from tests import csv_rows, test_orthomosaic_tools as ortho  # noqa: E402
from tests._mapping_fixtures import (  # noqa: E402
    COUNT_CROP,
    register_plant_registry_for,
    write_plant_csv,
)

if TYPE_CHECKING:
    from pathlib import Path

pytestmark = pytest.mark.usefixtures("confirmed_orthomosaic_count")

PLANTS = {"A": (12.0, 20.0), "B": (36.0, 20.0), "C": (12.0, 50.0)}
"""Each plant's place on the mosaic as ``(column, row)`` in pixels of half a meter."""
DETECTIONS = {
    "d1": (14.0, 22.0),
    "d2": (23.5, 20.0),
    "d3": (24.5, 20.0),
    "d4": (36.0, 32.5),
    "d5": (12.0, 38.5),
    "d6": (12.0, 61.5),
    "d7": (48.0, 10.0),
    "d8": (14.0, 52.0),
}
"""Each detection's center, the box published around it four pixels on a side."""
OUTLINES = [
    [(11.25, 19.25), (20.0, 19.25), (20.0, 28.0), (11.25, 28.0)],
    [(22.0, 8.0), (40.0, 8.0), (50.0, 18.0), (50.0, 36.0), (22.0, 36.0)],
    [(6.0, 44.0), (12.75, 44.0), (12.75, 50.75), (6.0, 50.75)],
]
"""The canopy outlines of A, B and C, B's with its upper right corner cut from (40, 8) to
(50, 18). A stands 0.75 of a pixel inside its outline's left and upper edges, and C as far inside
its outline's right and lower ones."""
POSITION_ERROR_M = 0.25
"""A sample error bound in meters a project states for its registry positions: half a pixel, so
that A and C, 0.75 of a pixel from an edge, are still tied to their outlines."""

NEAREST = {"A": 2, "B": 1, "C": 3}
"""The counts by nearest plant, worked by hand.

A and B are 24 pixels apart and C is 30 from A, so the plants' nearest neighbors lie 24, 24 and 30
pixels off, the middle one is 24, and a detection is matched within half of it, 12 pixels.

d1 is (2, 2) from A, so A's. d2 and d3 lie half a pixel either side of column 24, the line between
A and B: d2 is 11.5 from A and 12.5 from B, so A's, and d3 is 12.5 from A and 11.5 from B, so B's.
d4 is 12.5 from B, its nearest, so no plant's. d5 is 11.5 above C and d6 is 11.5 below it, so both
are C's. d7 is (12, 10) from B, its nearest, which is sqrt(244) = 15.6, so no plant's. d8 is (2, 2)
from C, so C's."""
INSIDE = {"A": 1, "B": 3, "C": 0}
"""The counts by canopy outline, worked by hand.

d1 is inside A's. d2, d3 and d4 are inside B's, which spans columns 22 to 50 and rows 8 to 36. d5,
at row 38.5, is above C's, which starts at row 44, and below A's, which ends at row 28. d6, at row
61.5, is below C's, which ends at row 50.75. d7 is inside B's span and outside its cut corner: the
cut is the line column - row = 32, and d7 is at 38. d8, at column 14 and row 52, is right of and
below C's, which ends at column 12.75 and row 50.75, so C's outline holds no detection and C is
delivered a count of 0."""


def _scene(project: Path) -> tuple:
    """Publish the detections on a mosaic, outline the canopies and register the plants.

    Returns the bucket and the registry's name.
    """
    import rasterio
    from rasterio.warp import transform

    from traitform_annotation.state import Annotation, Polygon
    from tests._producer_fixtures import label_image

    _root, raster_path, bucket = ortho._canopy_setup(
        project,
        [(x - 2, y - 2, x + 2, y + 2) for x, y in DETECTIONS.values()],
    )
    label_image(
        raster_path,
        [
            Annotation(subject="canopy", geometry=Polygon(rings=[outline]))
            for outline in OUTLINES
        ],
        64,
        64,
    )
    with rasterio.open(raster_path) as mosaic:
        places = [
            mosaic.xy(row, column, offset="ul")
            for column, row in PLANTS.values()
        ]
        lons, lats = transform(
            mosaic.crs,
            "EPSG:4326",
            [x for x, _ in places],
            [y for _, y in places],
        )
    registry = register_plant_registry_for(
        project,
        [
            write_plant_csv(
                project / "plants.csv",
                [
                    {
                        "plot": p,
                        "accession": f"acc-{p}",
                        "lat": lat,
                        "lon": lon,
                    }
                    for p, lat, lon in zip(PLANTS, lats, lons, strict=True)
                ],
            )
        ],
        crop=COUNT_CROP,
    )
    return bucket, registry


def test_each_regime_delivers_the_plant_counts_worked_by_hand(
    tmp_path: Path,
) -> None:
    bucket, registry = _scene(tmp_path)

    delivered = {}
    for regime, stated in {
        "nearest": {},
        "inside": {
            "canopy_subject": "canopy",
            "position_error_m": POSITION_ERROR_M,
        },
    }.items():
        answer = ortho._deliver(
            tmp_path, bucket, registry, list(PLANTS), **stated
        )
        assert "error" not in answer, answer
        delivered[regime] = {
            row["plant_id"]: int(row["value"])
            for row in csv_rows(answer["output_path"])
        }

    assert delivered == {"nearest": NEAREST, "inside": INSIDE}
