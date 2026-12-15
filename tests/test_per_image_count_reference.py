"""A per-image counts delivery's count and mean confidence equal numbers worked by hand.

One capture's detections are published as a bucket through the platform's own publication and
delivered as the per-image counts CSV, and each image's two delivered numbers are compared with
the count and the mean of the scores stated here.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import pytest

pytest.importorskip("torch")

from tests import _trait_fixtures as fx, csv_rows  # noqa: E402
from traitform_mcp.dataset_layout import image_dir  # noqa: E402

if TYPE_CHECKING:
    from pathlib import Path

DATE = "2026-01-01"
SCORES = {
    "a": [0.9, 0.4, 0.8],
    "b": [],
    "c": [0.95, 0.35, 0.5, 0.3],
    "d": [0.61],
}
"""Each image's detection scores, in the order its pass returned them."""
WANT = {
    "a.png": (3, 0.7),
    "b.png": (0, None),
    "c.png": (4, 0.525),
    "d.png": (1, 0.61),
}
"""Each image's count and mean confidence, worked by hand from :data:`SCORES`.

Image a: 0.9 + 0.4 + 0.8 = 2.1 over 3 is 0.7. Image b has no detection, so it counts 0 and has no
mean. Image c: 0.95 + 0.35 + 0.5 + 0.3 = 2.1 over 4 is 0.525. Image d's one score is its mean. The
two sums are equal, so a mean taken over another image's count differs, and neither mean is its
image's middle, largest or first score."""


def test_each_image_delivers_the_count_and_mean_confidence_worked_by_hand(
    tmp_path: Path,
) -> None:
    from tests._chain_fixtures import (
        acknowledged,
        detected,
        detection_pass,
        published,
    )
    from tests._mapping_fixtures import COUNT_CROP
    from traitform_mcp.pipelines.postprocessing.export import (
        deliver_per_image_counts_csv,
    )

    fx.seed_confirmed_count(tmp_path, measured_subject=fx.COUNT_SUBJECT)
    bucket = published(
        tmp_path,
        f"m/{DATE}",
        [
            detection_pass(
                image_dir(tmp_path / "ds", DATE) / f"{stem}.png",
                (64, 64),
                [
                    detected((10.0 * k, 5.0, 10.0 * k + 8.0, 13.0), score)
                    for k, score in enumerate(scores)
                ],
                cap=len(scores) + 1,
            )
            for stem, scores in SCORES.items()
        ],
        scope={"subject": fx.COUNT_SUBJECT},
        crop=COUNT_CROP,
    )
    out = tmp_path / "counts.csv"

    acknowledged(
        tmp_path,
        lambda ack: deliver_per_image_counts_csv(
            tmp_path,
            bucket.root,
            bucket.name,
            str(out),
            trait=fx.COUNT_TRAIT,
            acknowledgment_id=ack,
            door="test_door",
            actor=None,
        ),
    )

    assert {
        row["image"]: (
            int(row["detection_count"]),
            float(row["avg_confidence"]) if row["avg_confidence"] else None,
        )
        for row in csv_rows(out)
    } == WANT
