"""``TRAITFORM_MIN_TESTS`` counts the whole collection in every shard of a split run.

The suite's conftest, loaded into a child session over four tests split into four shards across
two workers the way CI splits the suite, refuses a floor above the four and passes one between a
shard's one test and the four.
"""

from __future__ import annotations

import os
from typing import TYPE_CHECKING

from tests import child_pytest

if TYPE_CHECKING:
    import subprocess
    from pathlib import Path

FOUR_TESTS = "".join(f"def test_{n}():\n    pass\n\n\n" for n in "abcd")


def _first_shard(tmp_path: Path, floor: int) -> subprocess.CompletedProcess:
    """Run the first of four shards of four tests on two workers under ``floor``."""
    test_file = tmp_path / "test_four.py"
    test_file.write_text(FOUR_TESTS, encoding="utf-8")
    return child_pytest(
        tmp_path,
        test_file,
        "-p",
        "tests.conftest",
        "-n",
        "2",
        "--splits",
        "4",
        "--group",
        "1",
        timeout=120,
        env={**os.environ, "TRAITFORM_MIN_TESTS": str(floor)},
    )


def test_a_floor_between_one_shards_count_and_the_whole_collection_passes(
    tmp_path: Path,
) -> None:
    proc = _first_shard(tmp_path, floor=4)

    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "1 passed" in proc.stdout, proc.stdout


def test_a_floor_above_the_whole_collection_is_refused_in_a_shard(
    tmp_path: Path,
) -> None:
    proc = _first_shard(tmp_path, floor=5)

    assert proc.returncode != 0, proc.stdout
    assert "Collected only 4 tests (< TRAITFORM_MIN_TESTS=5)" in (
        proc.stdout + proc.stderr
    )
