"""A delivered size and its unit equal those worked by hand from the reference bars' lengths.

Eight bars of a stated length in millimeters, each 100 pixels long in its image, calibrate a scale.
Two objects are published with their masks as a bucket, the masks the bucket holds are measured at
that scale, and their plant's size is delivered over that bucket as an area and as a length. The
scale, the figures it was checked by, and each delivered value and unit are compared with those
worked here from the bars and the masks' pixels.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import pytest

pytest.importorskip("torch")

from tcip_mcp.dataset_layout import image_dir  # noqa: E402
from tests import _trait_fixtures as fx, csv_rows  # noqa: E402
from tests.test_physical_scale_assessment import (  # noqa: E402
    DATE,
    SUBJECT,
    _reference,
)

if TYPE_CHECKING:
    from pathlib import Path

    from tcip_mcp.buckets import Bucket
    from tcip_mcp.pipelines.inference.passes import DetectionPass

BARS_MM = [18.0, 19.0, 21.0, 26.0, 18.0, 20.0, 22.0, 20.0]
"""The length of the bar in each of the images ``r0`` to ``r7``."""
SIDES = {f"r{i}": "calibration" if i < 4 else "holdout" for i in range(8)}

SCALE = {
    "calibration_mean": 0.21,
    "holdout_mean": 0.20,
    "relative_deviation": 0.05,
    "holdout_relative_dispersion": 0.0816497,
}
"""The scale in millimeters per pixel and the figures it passed by, worked by hand.

Each bar implies its length over 100 pixels. The calibration bars imply 0.18, 0.19, 0.21 and 0.26,
0.84 over 4 is 0.21, the scale. The holdout bars imply 0.18, 0.20, 0.22 and 0.20, a mean of 0.20,
which the scale is 0.01 from, 0.05 of it; they lie -0.02, 0, 0.02 and 0 from that mean, squares
summing to 0.0008, over 4 - 1 and rooted 0.01632993, which is 0.0816497 of 0.20. Both are within
the trait's tolerance of 0.1."""

MASKS = {"r0": (30, 10), "r1": (50, 20)}
"""The width and height in pixels of the object masked in each of the plant's two images, its mask
covering that many pixels from column 15 and row 25."""

SIZES = [
    ("plant_surface_area", "area_mm2", 28.665, "mm2"),
    ("fruit_diameter", "principal_axis_extent_mm", 8.4, "mm"),
]
"""Each delivered phenotype, the quantity it is measured as, and its value and unit by hand.

Area: the masks cover 30 x 10 = 300 and 50 x 20 = 1000 pixels, each 0.21 x 0.21 = 0.0441 square
millimeters, so 13.23 and 44.1. Length: the masks are 30 and 50 pixels along their longer side,
each 0.21 millimeters, so 6.3 and 10.5. The trait states the median, and the median of two values
is their mean: 57.33 / 2 = 28.665 and 16.8 / 2 = 8.4."""


def _calibrated(project: Path, trait: str) -> dict:
    """Calibrate the scale ``trait`` is measured at over :data:`BARS_MM`; return the assessment."""
    from tcip_mcp.pipelines.data.selection import read_selection
    from tcip_mcp.tools.calibration_tools import calibrate_physical_scale
    from tests.test_assessment_guards import _resided

    drawn, bars = _reference(project, extents_mm=BARS_MM)
    reference = _resided(
        project,
        image_dir(project / "ds", DATE),
        read_selection(drawn, project=project),
        SIDES,
        project / "reference",
    )
    answer = calibrate_physical_scale(
        project,
        trait=trait,
        selection_dir=str(reference),
        reference_csv=str(bars),
        unit="mm",
        reference_subject=SUBJECT,
        actor=None,
    )
    assert "error" not in answer, answer
    assert answer["failures"] == [], answer
    return answer


def _masked(image: Path, width: int, height: int) -> DetectionPass:
    """Return a pass over ``image`` holding one object masked ``width`` by ``height`` pixels.

    The mask is the rectangle whose corners are the first and last pixel it covers from column 15
    and row 25, since a polygon's fill covers its edges
    (:func:`~tcip_mcp.pipelines.data.datasets.instance_masks`).
    """
    from PIL import Image

    from tests._chain_fixtures import detected, detection_pass

    x0, y0 = 15, 25
    x1, y1 = x0 + width - 1, y0 + height - 1
    with Image.open(image) as frame:
        size = frame.size
    return detection_pass(
        image,
        size,
        [
            detected(
                (x0, y0, x1 + 1, y1 + 1),
                0.9,
                mask=[[x0, y0, x1, y0, x1, y1, x0, y1]],
            )
        ],
        cap=2,
    )


def _measured(bucket: Bucket, assessment: dict, value_key: str) -> list[float]:
    """Return each mask ``bucket`` holds for :data:`MASKS`, measured as ``value_key``.

    Each document's one detection is filled on its frame and measured at the assessment's scale.
    """
    from tcip_annotation.json_io import (
        detection_annotations,
        read_label_document,
    )
    from tcip_mcp.pipelines.data.datasets import instance_masks
    from tcip_mcp.pipelines.measurement import mask_geometry
    from tests._training_values import MASK_BINARIZE

    measured = []
    for stem in MASKS:
        key = bucket.document_key(stem)
        assert key is not None, stem
        document = read_label_document(key)
        assert document.width is not None and document.height is not None
        (detection,) = detection_annotations(document.annotations)
        (mask,) = instance_masks(
            [detection.geometry], (document.width, document.height)
        )
        measured.append(
            mask_geometry(
                mask,
                scale=assessment["scale"]["value"],
                unit=assessment["scale"]["unit"],
                threshold=MASK_BINARIZE,
            )[value_key]
        )
    return measured


@pytest.mark.parametrize(("phenotype", "value_key", "value", "unit"), SIZES)
def test_a_size_measured_at_the_calibrated_scale_delivers_the_value_worked_by_hand(
    tmp_path: Path, phenotype: str, value_key: str, value: float, unit: str
) -> None:
    from tcip_mcp.traits import PER_PLANT_COUNT_AGGREGATE, phenotype_crops
    from tests._chain_fixtures import deliver_acknowledged, published
    from tests._mapping_fixtures import map_plants

    fx.seed_delivery_traits(tmp_path)
    revision = fx.seed_confirmed_aggregate(
        tmp_path, phenotype, value_keys=[value_key], measured_subject=SUBJECT
    )
    assessment = _calibrated(tmp_path, revision.entry.name)
    root = tmp_path / "ds"
    bucket = published(
        tmp_path,
        f"m/{DATE}",
        [
            _masked(image_dir(root, DATE) / f"{stem}.png", w, h)
            for stem, (w, h) in MASKS.items()
        ],
        scope={"subject": SUBJECT},
    )
    map_plants(tmp_path, root, ["p1"], crop=phenotype_crops(phenotype)[0])
    out = tmp_path / "sizes.csv"

    deliver_acknowledged(
        tmp_path,
        {"p1": _measured(bucket, assessment, value_key)},
        out,
        phenotype,
        value_key=value_key,
        delivery_kind=PER_PLANT_COUNT_AGGREGATE,
        buckets=[bucket],
        scale_assessment_id=assessment["assessment_id"],
    )

    checked = assessment["criterion"]["scale"]
    assert {name: checked[name] for name in SCALE} == pytest.approx(
        SCALE, abs=1e-6
    )
    (row,) = csv_rows(out)
    assert float(row["value"]) == pytest.approx(value)
    assert row["units"] == unit
