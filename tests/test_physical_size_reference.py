"""A delivered size and its unit equal those worked by hand from the reference bars' lengths.

Eight bars of a stated length in millimeters, each 100 pixels long in its image, calibrate a scale.
Two objects' masks are measured at that scale, and their plant's size is delivered as an area and
as a length. The scale, the figures it was checked by, and each delivered value and unit are
compared with those worked here from the bars and the masks' pixels.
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
"""The width and height in pixels of the object masked in each of the plant's two images."""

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


def _measured(assessment: dict, value_key: str) -> list[float]:
    """Return each of :data:`MASKS` measured as ``value_key`` at the assessment's scale."""
    from tcip_mcp.pipelines.measurement import mask_geometry
    from tests._producer_fixtures import painted_array
    from tests._training_values import MASK_BINARIZE

    return [
        mask_geometry(
            painted_array(120, 120, [((15, 25, 15 + w, 25 + h), 1)]),
            scale=assessment["scale"]["value"],
            unit=assessment["scale"]["unit"],
            threshold=MASK_BINARIZE,
        )[value_key]
        for w, h in MASKS.values()
    ]


@pytest.mark.parametrize(("phenotype", "value_key", "value", "unit"), SIZES)
def test_a_size_measured_at_the_calibrated_scale_delivers_the_value_worked_by_hand(
    tmp_path: Path, phenotype: str, value_key: str, value: float, unit: str
) -> None:
    from tcip_mcp.traits import PER_PLANT_COUNT_AGGREGATE, phenotype_crops
    from tests._chain_fixtures import (
        deliver_acknowledged,
        predicted,
        published,
    )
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
            predicted(image_dir(root, DATE) / f"{stem}.png", [SUBJECT])
            for stem in MASKS
        ],
        scope={"subject": SUBJECT},
    )
    map_plants(tmp_path, root, ["p1"], crop=phenotype_crops(phenotype)[0])
    out = tmp_path / "sizes.csv"

    deliver_acknowledged(
        tmp_path,
        {"p1": _measured(assessment, value_key)},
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
