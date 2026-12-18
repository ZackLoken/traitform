"""What is in view, counted on each ladder: each value with what it holds within the rest of it.

A value of the place and of the plant ladder counts plants, and one of the time ladder counts
images. A count of a ladder's values leaves that ladder's own picks out, so a value not picked
still says what picking it would add. A plant is of no year, so the time ladder's picks never
narrow a count of plants.
"""

from __future__ import annotations

from collections import Counter
from typing import TYPE_CHECKING

from pydantic import BaseModel, ConfigDict

import traitform_store as ts

if TYPE_CHECKING:
    from collections.abc import Collection, Sequence

PLACE = ("farm", "orchard")
"""The kinds of the place ladder a window picks on."""

PLANTS = ("crop", "family", "accession")
"""The kinds of the plant ladder a window picks on."""


class LadderCount(BaseModel):
    """A value of a ladder and how many plants or images it holds within the rest of the view."""

    model_config = ConfigDict(frozen=True)

    pick: ts.Pick
    count: int


def _of(picks: Collection[ts.Pick], kinds: Sequence[str]) -> list[ts.Pick]:
    return [pick for pick in picks if pick.kind in kinds]


def _total(counts: list[ts.ViewCount], kind: str) -> int:
    return sum(count.count for count in counts if count.kind == kind)


def ladder_counts(
    reading: ts.Reading,
    picks: Collection[ts.Pick],
    also: Collection[ts.Thing],
) -> list[LadderCount]:
    """Return each farm, orchard, crop and year in use, counted within the rest of ``picks``.

    A farm counts the plants of its orchards. Each thing of ``also``, a family or an accession,
    is counted too, one query each. Refuses what ``counts_in_view`` refuses.
    """
    place, plants = _of(picks, PLACE), _of(picks, PLANTS)
    by_orchard = Counter[str | None]()
    for count in reading.counts_in_view(plants):
        if count.kind == "plant":
            by_orchard[count.orchard] += count.count
    orchards = reading.find(ts.Orchard)
    by_farm = Counter[str]()
    for orchard in orchards:
        if orchard.farm is not None:
            by_farm[orchard.farm] += by_orchard[orchard.id]
    counted = [
        LadderCount(pick=ts.thing_of(farm), count=by_farm[farm.id])
        for farm in reading.find(ts.Farm)
    ]
    counted += [
        LadderCount(pick=ts.thing_of(orchard), count=by_orchard[orchard.id])
        for orchard in orchards
    ]
    things = [ts.thing_of(crop) for crop in reading.find(ts.Crop)]
    counted += [
        LadderCount(
            pick=thing,
            count=_total(reading.counts_in_view([*place, thing]), "plant"),
        )
        for thing in [*things, *also]
    ]
    by_year = Counter[int]()
    for count in reading.counts_in_view([*place, *plants]):
        if count.kind == "item" and count.year is not None:
            by_year[count.year] += count.count
    years = {
        count.year
        for count in reading.counts_in_view([])
        if count.year is not None
    }
    counted += [
        LadderCount(pick=ts.YearPick(number=year), count=by_year[year])
        for year in sorted(years)
    ]
    return counted
