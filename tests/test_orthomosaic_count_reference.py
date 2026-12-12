"""An orthomosaic delivery's per-plant counts equal counts worked by hand, under both regimes.

One georeferenced mosaic holds three plants and six detections. The plants' positions come from
rasterio, which reads the mosaic's own georeferencing and projects it apart from the platform's
reader, so a plant and a detection meet only where the two agree on what place a pixel is. The same
detections are delivered by nearest plant and by canopy outline, which give every plant a different
count.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import pytest

pytest.importorskip("torch")
pytest.importorskip("torchvision")

from tests import test_orthomosaic_tools as ortho  # noqa: E402
from tests._mapping_fixtures import (  # noqa: E402
    POSITION_ERROR_M,
    write_plant_csv,
)

if TYPE_CHECKING:
    from pathlib import Path

pytestmark = pytest.mark.usefixtures("confirmed_orthomosaic_count")

PLANTS = {"A": (12.0, 20.0), "B": (36.0, 20.0), "C": (12.0, 50.0)}
"""Each plant's place on the mosaic as ``(column, row)`` in pixels of half a meter."""
DETECTIONS = {
    "d1": (14.0, 22.0),
    "d2": (23.0, 20.0),
    "d3": (38.0, 18.0),
    "d4": (36.0, 33.0),
    "d5": (12.0, 41.0),
    "d6": (48.0, 10.0),
}
"""Each detection's center, the box published around it four pixels on a side."""
OUTLINES = [
    [(4.0, 12.0), (20.0, 12.0), (20.0, 28.0), (4.0, 28.0)],
    [(22.0, 8.0), (40.0, 8.0), (50.0, 18.0), (50.0, 36.0), (22.0, 36.0)],
    [(6.0, 44.0), (18.0, 44.0), (18.0, 56.0), (6.0, 56.0)],
]
"""The canopy outlines of A, B and C, B's with its upper right corner cut from (40, 8) to
(50, 18)."""

NEAREST = {"A": 2, "B": 1, "C": 1}
"""The counts by nearest plant, worked by hand.

A and B are 24 pixels apart and C is 30 from A, so the plants' nearest neighbors lie 24, 24 and 30
pixels off, the middle one is 24, and a detection is matched within half of it, 12 pixels.

d1 is (2, 2) from A, so A's. d2 is 11 from A and 13 from B, so A's. d3 is (2, 2) from B, so B's.
d4 is 13 from B, its nearest, so no plant's. d5 is 9 from C, so C's. d6 is (12, 10) from B, its
nearest, which is sqrt(244) = 15.6, so no plant's."""
INSIDE = {"A": 1, "B": 3, "C": 0}
"""The counts by canopy outline, worked by hand.

d1 is inside A's. d2, d3 and d4 are inside B's, which spans columns 22 to 50 and rows 8 to 36. d5,
at row 41, is above C's, which starts at row 44, and below A's, which ends at row 28. d6 is inside
B's span and outside its cut corner: the cut is the line column - row = 32, and d6 is at 38."""


def _scene(project: Path) -> tuple:
    """Publish the detections on a mosaic, outline the canopies and register the plants.

    Returns the bucket and the registry's name.
    """
    import rasterio
    from rasterio.warp import transform

    from tcip_annotation.state import Annotation, Polygon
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
    registry = ortho._plant_registry(
        project,
        write_plant_csv(
            project / "plants.csv",
            [
                {"plot": p, "accession": f"acc-{p}", "lat": lat, "lon": lon}
                for p, lat, lon in zip(PLANTS, lats, lons, strict=True)
            ],
        ),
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
            plant: int(row["value"])
            for plant, row in ortho._rows(tmp_path).items()
        }

    assert delivered == {"nearest": NEAREST, "inside": INSIDE}
