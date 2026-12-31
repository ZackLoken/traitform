"""The recorded answers the frontend's tests read.

They are what the window's routes give over the made-up programs now.
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import pytest

from tools.record_window_answers import RECORDED_PATH, record

if TYPE_CHECKING:
    from pathlib import Path

pytestmark = pytest.mark.full_checkout


def test_the_recorded_answers_are_what_the_routes_give_now(
    tmp_path: Path,
) -> None:
    recorded = json.loads(RECORDED_PATH.read_text(encoding="utf-8"))

    assert record(tmp_path) == recorded, (
        f"{RECORDED_PATH} is out of date; run python -m tools.record_window_answers"
    )


def test_a_request_with_no_person_is_recorded_refused_where_its_route_acts_for_one() -> (
    None
):
    recorded = json.loads(RECORDED_PATH.read_text(encoding="utf-8"))

    refused = {
        (answer["method"], answer["path"], answer["status"])
        for answers in recorded.values()
        for answer in answers
        if not answer["person"]
    }

    assert refused == {
        ("POST", "/api/window/opened", 422),
        ("GET", "/api/saved-views", 422),
        ("POST", "/api/saved-views", 422),
        ("POST", "/api/people", 422),
    }
