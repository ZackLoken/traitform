"""A phenology delivery's milestone dates equal dates worked by hand from the published calls.

Two plants are photographed on four dates, each photograph's buds published as open or closed, and
the crossing trait's 5, 50 and 95 percent dates are delivered as the milestones CSV. Each date and
the bound beside it are compared with those worked here from the buds counted.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import TYPE_CHECKING

import pytest

pytest.importorskip("torch")

from tests import csv_rows  # noqa: E402
from tests._mapping_fixtures import (  # noqa: E402
    CROP,
    PHOTO_POSITION_ERROR_M,
    PLOTS,
    register_plant_registry_for,
    write_photos,
    write_plots_csv,
)
from traitform_mcp.dataset_layout import image_dir  # noqa: E402

if TYPE_CHECKING:
    from pathlib import Path

BUDS_SEEN = {
    "2026-04-20": {"P1": [(0, 10)], "P2": [(1, 10)]},
    "2026-04-30": {"P1": [(3, 10)], "P2": [(1, 4), (4, 6)]},
    "2026-05-08": {"P1": [(8, 10)], "P2": [(6, 10)]},
    "2026-05-20": {"P1": [(10, 10)], "P2": [(9, 10)]},
}
"""Each date's photographs of each plant, as ``(open, buds)`` on each one."""

WANT = {
    "P1": {
        "05per": ("2026-04-22", "interpolated"),
        "50per": ("2026-05-03", "interpolated"),
        "95per": ("2026-05-17", "interpolated"),
    },
    "P2": {
        "05per": ("2026-04-20", "left_censored"),
        "50per": ("2026-04-30", "exact"),
        "95per": ("2026-05-20", "right_censored"),
    },
}
"""Each plant's delivered dates, worked by hand from :data:`BUDS_SEEN`.

P1's open fraction is 0, 0.3, 0.8 and 1 on the four dates, which lie 10, 8 and 12 days apart, and
each crossing is read on the straight line between two of them, to the nearest whole day. 5 percent:
(0.05 - 0) / (0.3 - 0) = 1/6 of 10 days is 1.7, 2 days after April 20. 50 percent:
(0.5 - 0.3) / (0.8 - 0.3) = 0.4 of 8 days is 3.2, 3 days after April 30. 95 percent:
(0.95 - 0.8) / (1 - 0.8) = 0.75 of 12 days is 9 days after May 8.

P2's open fraction is 0.1, then (1 + 4) of (4 + 6) buds = 0.5, then 0.6 and 0.9. It is past 5
percent at the first date, which bounds that crossing from above; it is at 50 percent on April 30
itself; and it never reaches 95 percent, so the last date bounds that one from below.

Two other readings of the April 30 photographs put the 50 percent date in May. The larger open
count alone is 4 of 10 = 0.4, and (0.5 - 0.4) / (0.6 - 0.4) = 0.5 of 8 days is 4 days after April
30. The mean of their own fractions, 1/4 and 4/6, is 0.458, and (0.5 - 0.458) / (0.6 - 0.458) = 0.29
of 8 days is 2.4, 2 days after."""


def _scene(project: Path) -> tuple[Path, list[str]]:
    """Photograph, map and publish :data:`BUDS_SEEN`; return the dataset and the buckets."""
    from tests._chain_fixtures import (
        ATTRIBUTE,
        SUBJECT,
        VALUES,
        detected,
        detection_pass,
        published,
    )
    from tests._producer_fixtures import (
        register_dataset_at,
        registry_of,
        registry_over,
    )
    from traitform_mcp.subject_registry import Attribute
    from traitform_mcp.tools.phenology_tools import build_plant_mapping

    dataset_root = project / "ds"
    dataset_root.mkdir()
    buds = registry_of(SUBJECT, Attribute(ATTRIBUTE, "categorical", VALUES))
    register_dataset_at(project, dataset_root, crop=CROP)
    for declared in (project, dataset_root):
        registry_over(declared, buds)
    seen = {
        date: {
            f"{plant}_{i}": (plant, counted)
            for plant, photographs in plants.items()
            for i, counted in enumerate(photographs)
        }
        for date, plants in BUDS_SEEN.items()
    }
    for date, photographs in seen.items():
        write_photos(
            image_dir(dataset_root, date),
            {
                f"{stem}.jpg": (*PLOTS[plant], PHOTO_POSITION_ERROR_M)
                for stem, (plant, _) in photographs.items()
            },
            datetime.fromisoformat(date).replace(hour=9),
            timedelta(minutes=1),
        )
    built = build_plant_mapping(
        project,
        name="valley",
        dataset_root=str(dataset_root),
        plant_registry=register_plant_registry_for(
            project, [write_plots_csv(project / "plants.csv")], crop=CROP
        ),
        actor=None,
    )
    assert "error" not in built, built
    buckets = [
        published(
            project,
            f"run/{date}",
            [
                detection_pass(
                    image_dir(dataset_root, date) / f"{stem}.jpg",
                    (8, 8),
                    [
                        detected(
                            (1.0, 1.0, 3.0, 3.0),
                            0.9,
                            attributes=[
                                VALUES.index(
                                    "open" if k < opened else "closed"
                                )
                            ],
                        )
                        for k in range(total)
                    ],
                    cap=total + 1,
                )
                for stem, (_, (opened, total)) in photographs.items()
            ],
            scope={"subject": SUBJECT},
            registry=buds,
        ).name
        for date, photographs in seen.items()
    ]
    return dataset_root, buckets


def test_each_plants_delivered_dates_are_those_worked_by_hand(
    tmp_path: Path,
) -> None:
    from tests._chain_fixtures import acknowledged, confirm_crossing_trait
    from traitform_mcp.pipelines.postprocessing.phenology import (
        deliver_phenology,
        measure_phenology,
    )

    dataset_root, buckets = _scene(tmp_path)
    trait = confirm_crossing_trait(tmp_path).entry.name
    out = tmp_path / "milestones.csv"

    measurement = measure_phenology(
        tmp_path,
        trait=trait,
        mapping_name="valley",
        dataset_root=dataset_root,
        buckets=buckets,
        plants=list(WANT),
    )
    acknowledged(
        tmp_path,
        lambda ack: deliver_phenology(
            tmp_path,
            measurement,
            projection="milestones",
            output_path=out,
            acknowledgment_id=ack,
            door="test_milestones",
            actor=None,
        ),
    )

    assert {
        row["plant_id"]: {
            key: (row[f"bud_{key}_date"], row[f"bud_{key}_date_bound"])
            for key in ("05per", "50per", "95per")
        }
        for row in csv_rows(out)
    } == WANT
