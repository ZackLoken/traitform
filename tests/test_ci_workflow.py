"""CI runs each job on the input set it names, and the closing ``python`` job reads every result.

A job of an input set runs when ``inputs`` found no marker for that set's hash; its condition names
the set's ``<set>-passed`` output of ``inputs``. The marker job of a set, ``mark-<set>``, needs
exactly the jobs of that set, so a marker is written only when each of them passed. A job with no
condition that needs only jobs of a set follows them, and no job needs it. A job with no condition
and no need runs on every push.
"""

from __future__ import annotations

import re
from typing import Any

import yaml

from tools import gate_baseline

_GATED = re.compile(
    r"^needs\.inputs\.outputs\.(?P<set>[\w-]+)-passed != 'true'$"
)
_MARKER = re.compile(r"^mark-(?P<set>[\w-]+)$")


def _jobs() -> dict[str, Any]:
    """Return the jobs of ci.yml by name."""
    workflow = yaml.safe_load(
        gate_baseline.CI_WORKFLOW.read_text(encoding="utf-8")
    )
    jobs: dict[str, Any] = workflow["jobs"]
    return jobs


def _needs(job: dict[str, Any]) -> set[str]:
    """Return the names of the jobs ``job`` needs."""
    needs = job.get("needs", [])
    return {needs} if isinstance(needs, str) else set(needs)


def _input_sets() -> set[str]:
    """Return the sets ``inputs`` answers ``<set>-passed`` for."""
    return {
        name.removesuffix("-passed")
        for name in _jobs()["inputs"]["outputs"]
        if name.endswith("-passed")
    }


def _gated_on(set_name: str) -> set[str]:
    """Return the jobs whose condition names ``set_name``'s marker."""
    return {
        name
        for name, job in _jobs().items()
        if (m := _GATED.match(str(job.get("if", "")))) and m["set"] == set_name
    }


def test_every_job_runs_on_one_input_set_marks_one_follows_one_or_runs_on_every_push() -> (
    None
):
    jobs = _jobs()
    sets = _input_sets()
    for name, job in jobs.items():
        gated = _GATED.match(str(job.get("if", "")))
        marker = _MARKER.match(name)
        if gated:
            assert gated["set"] in sets, name
            assert "inputs" in _needs(job), name
        elif marker:
            assert marker["set"] in sets, name
            assert "if" not in job, name
        elif "if" not in job and _needs(job):
            assert all(
                _GATED.match(str(jobs[need].get("if", "")))
                for need in _needs(job)
            ), name
            needed_by = [
                n for n, other in jobs.items() if name in _needs(other)
            ]
            assert needed_by == [], name
        else:
            assert job.get("if", "always()") == "always()", name
            assert "if" in job or not _needs(job), name


def test_each_input_sets_marker_needs_exactly_the_jobs_of_that_set() -> None:
    jobs = _jobs()
    for set_name in _input_sets():
        gated = _gated_on(set_name)
        assert gated, set_name
        assert _needs(jobs[f"mark-{set_name}"]) == {"inputs", *gated}, set_name


def test_the_closing_python_job_always_runs_and_needs_inputs_the_shards_and_repository() -> (
    None
):
    job = _jobs()["python"]

    assert job["if"] == "always()"
    assert _needs(job) == {"inputs", "python-tests", "repository"}
    assert "python-tests" in _gated_on("python")


def test_the_shards_and_typescript_check_out_only_the_set_inputs_checks_out_and_hashes() -> (
    None
):
    jobs = _jobs()
    outputs = jobs["inputs"]["outputs"]
    inputs_checkouts = {
        step["with"]["sparse-checkout"]
        for step in jobs["inputs"]["steps"]
        if step.get("uses", "").startswith("actions/checkout@")
    }

    for job_name, set_name in (
        ("python-tests", "python"),
        ("typescript", "frontend"),
    ):
        (checkout,) = [
            step
            for step in jobs[job_name]["steps"]
            if step.get("uses", "").startswith("actions/checkout@")
        ]
        assert checkout["with"]["sparse-checkout-cone-mode"] is False
        assert (
            checkout["with"]["sparse-checkout"]
            == f"${{{{ needs.inputs.outputs.{set_name}-files }}}}"
        )
        assert outputs[f"{set_name}-files"] in inputs_checkouts, set_name
