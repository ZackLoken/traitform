"""The local gate plans every job the CI workflow declares but those named out of scope.

Each stage runs with ``RUNNER_TEMP`` naming a folder of its own under ``--out``.
"""

from __future__ import annotations

import subprocess
import sys
from typing import TYPE_CHECKING

import yaml

from tools import gate_baseline

if TYPE_CHECKING:
    from pathlib import Path


def test_a_job_added_to_the_workflow_and_named_nowhere_is_planned(
    tmp_path: Path,
) -> None:
    """Every job of a copy of ci.yml carrying one added job is planned or named out of scope."""
    workflow = yaml.safe_load(
        gate_baseline.CI_WORKFLOW.read_text(encoding="utf-8")
    )
    workflow["jobs"]["added"] = {
        "runs-on": "ubuntu-latest",
        "steps": [{"name": "Echo", "run": "echo added"}],
    }
    copy = tmp_path / "ci.yml"
    copy.write_text(yaml.safe_dump(workflow), encoding="utf-8")

    planned = {stage.job for stage in gate_baseline.build_plan(copy)}

    assert (
        set(workflow["jobs"]) - planned - set(gate_baseline.OUT_OF_SCOPE_JOBS)
        == set()
    )
    assert "added" in planned


def test_no_two_stages_of_the_ci_plan_share_a_key() -> None:
    """Each stage key of the plan over ci.yml names one stage, so --only selects one."""
    keys = [stage.key for stage in gate_baseline.build_plan()]

    assert sorted(k for k in set(keys) if keys.count(k) > 1) == []


def test_the_shard_legs_split_into_as_many_groups_as_the_matrix_lists_on_four_workers() -> (
    None
):
    """Each shard leg's tests step names its own group of as many as the shard matrix lists."""
    workflow = yaml.safe_load(
        gate_baseline.CI_WORKFLOW.read_text(encoding="utf-8")
    )
    shards = workflow["jobs"]["python-tests"]["strategy"]["matrix"]["shard"]

    runs = [
        stage.run or ""
        for stage in gate_baseline.build_plan()
        if stage.job == "python-tests" and stage.name == "Run tests"
    ]

    assert len(runs) == len(shards)
    for shard, run in zip(shards, runs, strict=True):
        assert f"--splits {len(shards)} --group {shard}" in run, run
        assert "-n 4" in run and "-n logical" not in run, run


def test_a_stage_writes_its_runner_temp_into_a_folder_of_its_own_under_out(
    tmp_path: Path,
) -> None:
    (key,) = [
        stage.key
        for stage in gate_baseline.build_plan()
        if stage.job == "mark-python" and stage.skip_reason is None
    ]
    out = tmp_path / "out"

    proc = subprocess.run(
        [
            sys.executable,
            str(gate_baseline.REPO_ROOT / "tools" / "gate_baseline.py"),
            "--out",
            str(out),
            "--only",
            key,
        ],
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )

    assert proc.returncode == 0, proc.stdout + proc.stderr
    (written,) = (out / "runner-temp").rglob("passed")
    assert written.parent.parent == out / "runner-temp"
