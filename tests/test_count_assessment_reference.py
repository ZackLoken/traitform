"""A count assessment's figures and verdict equal those worked by hand from its holdout's miscounts.

A tiny detector that finds every bright square is assessed over reference frames where a stated
number of squares carry no label and a stated number of labels have no square, so how far each
frame's count is off is known before the assessment runs. The bias, the error, the spread, the
precision and the recall the assessment records, and whether it passes under each of three
tolerances, are compared with those worked here.
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING

import pytest

pytest.importorskip("torch")

from tests._chain_fixtures import (  # noqa: E402
    BLOB_BUILDER,
    IMG,
    SUBJECT,
    confirm_count_trait,
    run_config,
    synthetic_capture,
)
from tests._training_values import (  # noqa: E402
    EQUIVALENCE_Z,
    RATIONALE,
    collection_pass,
    drawn_split,
)

if TYPE_CHECKING:
    from pathlib import Path

CALIBRATION = {"c0": (8, 0, 0), "c1": (8, 0, 0), "c2": (8, 0, 0)}
HOLDOUT = {
    "h0": (5, 1, 0),
    "h1": (4, 0, 3),
    "h2": (5, 2, 1),
    "h3": (5, 0, 3),
    "h4": (2, 1, 2),
    "h5": (0, 0, 0),
}
"""Each holdout frame's squares labeled, squares left unlabeled, and labels over no square.

The detector finds the first two and misses the third, so the frames' labels count 5, 7, 6, 8, 4
and 0, the detector finds 6, 4, 7, 5, 3 and 0, and the count is off by +1, -3, +1, -3, -1 and 0."""

QUANTILE = 0.7
"""A sample dispersion quantile the assessment states: the seventieth percentile."""

WANT = {
    "n_images": 6,
    "n_present": 5,
    "tp": 21,
    "fp": 4,
    "fn": 9,
    "precision": 21 / 25,
    "recall": 21 / 30,
    "count_bias_mean": -5 / 6,
    "count_bias_mean_present": -1.0,
    "count_bias_std": math.sqrt(101 / 30),
    "count_bias_std_present": 2.0,
    "abs_count_error_mean": 9 / 6,
    "count_error_at_quantile": 2.0,
}
"""The holdout's figures, worked by hand from :data:`HOLDOUT`.

Over the five frames that hold a label or a find the biases +1, -3, +1, -3, -1 sum to -5, a mean of
-1. They lie 2, -2, 2, -2 and 0 from it, squares summing to 16, over 5 - 1 is 4, a standard
deviation of 2. Over all six frames the mean is -5/6, and the squares of the biases sum to 21, less
6 (5/6)^2 = 25/6 is 101/6, over 6 - 1 is 101/30, whose root is 1.835. The sizes of the errors sum
to 9, a mean of 1.5; in order they are 0, 1, 1, 1, 3, 3, and the 0.7 quantile lies at
0.7 x (6 - 1) = 3.5, halfway from the fourth to the fifth, 2."""

TYPICAL_COUNT = 6.0
"""The labels of the five frames holding any, 5 + 7 + 6 + 8 + 4 = 30, over 5."""

VERDICTS = [
    ((0.5, 2.5), []),
    (
        (0.4, 2.5),
        [
            "count_bias_exceeds_tolerance",
            "count_bias_exceeds_tolerance_per_class",
        ],
    ),
    ((0.5, 1.5), ["count_error_dispersion_too_high"]),
]
"""The failures recorded under each ``(bias tolerance, error tolerance)``, worked by hand.

The bias passes when its size and 1.645 standard errors beside it, 1 + 1.645 x 2 / sqrt(5) = 2.471,
fit the tolerance's share of the typical count: 0.5 x 6 = 3 holds it and 0.4 x 6 = 2.4 does not,
though it holds the bias alone. One class is counted, so the class fails with the whole. The error
passes when the 0.7 quantile, 2, is within its tolerance: 2.5 holds it and 1.5 does not."""


def _square(index: int) -> tuple[int, int, int, int]:
    """Return the box of the ``index``-th place of a frame's grid, 8 pixels on a side."""
    x, y = 4 + 16 * (index % 4), 4 + 16 * (index // 4)
    return x, y, x + 8, y + 8


def _reference_frames(project: Path, images_dir: Path) -> None:
    """Paint and label each frame of :data:`CALIBRATION` and :data:`HOLDOUT` in ``images_dir``.

    A frame's labeled squares take the first places of its grid, its unlabeled ones the next and
    its labels over nothing the ones after; a frame with no label is marked complete for the
    subject, as a person confirms a frame holds none.
    """
    from traitform_annotation.state import Annotation, BBox
    from tests._producer_fixtures import (
        BRIGHT,
        label_image,
        mark_complete,
        painted_frame,
    )

    for i, (stem, (both, unlabeled, unpainted)) in enumerate(
        {**CALIBRATION, **HOLDOUT}.items()
    ):
        image = images_dir / f"{stem}.png"
        squares = [_square(k) for k in range(both + unlabeled + unpainted)]
        painted_frame(
            IMG,
            IMG,
            (40 + i, 20, 20),
            [(square, BRIGHT) for square in squares[: both + unlabeled]],
        ).save(image)
        label_image(
            image,
            [
                Annotation(subject=SUBJECT, geometry=BBox(*square))
                for square in squares[:both] + squares[both + unlabeled :]
            ],
            IMG,
            IMG,
        )
        if not both + unpainted:
            mark_complete(image, SUBJECT, project=project)


def _trained(project: Path) -> tuple[str, Path]:
    """Train the detector on a drawn capture and write the reference selection of the two sides.

    Returns the checkpoint's path and the selection's. No reference frame is in the draw the
    detector was trained on.
    """
    from traitform_mcp.experiments import observe
    from traitform_mcp.pipelines.data.selection import read_selection
    from traitform_mcp.tools.data_tools import draw_splits
    from tests._verified_checkpoint_fixtures import worker_run
    from tests.test_assessment_guards import _resided

    root = project / "ds"
    images_dir = synthetic_capture(project, root)
    drawn = project / "selection"
    answer = draw_splits(
        project,
        str(root),
        output_path=str(drawn),
        subject=SUBJECT,
        **drawn_split(),
        actor=None,
    )
    assert "error" not in answer, answer
    checkpoint = observe(
        worker_run(
            project,
            run_config(project, drawn, BLOB_BUILDER),
            experiment_id="exp-count-reference",
        )
    ).checkpoint
    assert checkpoint is not None
    _reference_frames(project, images_dir)
    reference = _resided(
        project,
        images_dir,
        read_selection(drawn, project=project),
        {
            **dict.fromkeys(CALIBRATION, "calibration"),
            **dict.fromkeys(HOLDOUT, "holdout"),
        },
        project / "reference",
    )
    return checkpoint.path, reference


def test_a_count_assessment_records_the_figures_and_verdict_worked_by_hand(
    tmp_path: Path,
) -> None:
    from traitform_mcp.tools.calibration_tools import assess_checkpoint
    from tests import _trait_fixtures as fx

    checkpoint, reference = _trained(tmp_path)

    for (bias_tolerance, error_tolerance), failures in VERDICTS:
        confirm_count_trait(
            tmp_path,
            count_bias_tolerance_frac=bias_tolerance,
            count_error_tolerance=error_tolerance,
        )
        answer = assess_checkpoint(
            tmp_path,
            checkpoint_path=checkpoint,
            trait=fx.COUNT_TRAIT,
            delivery_kind="per_image_count",
            selection_dir=str(reference),
            equivalence_z=EQUIVALENCE_Z,
            dispersion_quantile=QUANTILE,
            rationale=RATIONALE,
            stated=collection_pass(),
            actor=None,
        )
        assert "error" not in answer, answer
        count = answer["criterion"]["count"]
        assert {
            name: count["holdout_at_conf"][name] for name in WANT
        } == pytest.approx(WANT)
        assert count["typical_count"] == pytest.approx(TYPICAL_COUNT)
        assert answer["failures"] == failures
