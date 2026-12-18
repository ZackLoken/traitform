"""Problems: looked for afresh, worst first, one cause one line, begun and ended in History once."""

from __future__ import annotations

import json
import time
from typing import TYPE_CHECKING

import pytest

import traitform_store as ts
from tests._institution_doors_fixtures import Named, linked
from tests._institution_fixtures import spawn
from tests._store_worker import wait_for
from traitform_mcp.institution import backup, problems

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path

    from traitform_mcp.institution.problems import Problem


@pytest.fixture
def named(tmp_path: Path) -> Iterator[Named]:
    drive = tmp_path / "drive"
    drive.mkdir()
    made = Named(
        tmp_path / "institution",
        {ts.OUTSIDE_FOLDERS_VARIABLE: json.dumps({"drive": str(drive)})},
    )
    yield made
    made.store.close()


def _dataset_with_photos(
    named: Named, root: str, path: str, count: int
) -> ts.Dataset:
    """Add a dataset at ``root``:``path`` with ``count`` photographs, their files written there."""
    folder = ts.located(named.folders, ts.Place(root=root, path=path))
    folder.mkdir(parents=True, exist_ok=True)
    (dataset,) = named.add(
        ts.Dataset(name=path, place=ts.Place(root=root, path=path))
    )
    for n in range(count):
        (folder / f"{n}.jpg").write_bytes(b"photo")
    named.add(
        *(
            ts.Item(
                dataset=dataset.id,
                kind="photograph",
                files=(ts.ItemFile(path=f"{n}.jpg", sha256="0" * 64),),
            )
            for n in range(count)
        )
    )
    assert isinstance(dataset, ts.Dataset)
    return dataset


def _says(found: problems.Look) -> list[str]:
    return [problem.says for problem in found.problems]


def _events(named: Named) -> list[tuple[str, dict]]:
    return [
        (line.name, line.carries)
        for line in reversed(
            named.lines(
                events=[problems.PROBLEM_BEGUN, problems.PROBLEM_ENDED]
            )
        )
        if isinstance(line, ts.Event)
    ]


def test_an_institution_with_nothing_wrong_has_no_problem(
    named: Named,
) -> None:
    found = problems.look(named.store, named.folders, problems.KINDS)

    assert found == problems.Look(problems=(), not_recorded=None)
    assert _events(named) == []


def test_a_dataset_whose_folder_went_is_one_line_begun_once_and_ended_when_it_is_back(
    named: Named,
) -> None:
    dataset = _dataset_with_photos(named, "institution", "photos", 2)
    folder = named.folders.institution / "photos"
    folder.rename(named.folders.institution / "moved")

    first = problems.look(named.store, named.folders, problems.KINDS)
    again = problems.look(named.store, named.folders, problems.KINDS)

    assert (
        _says(first)
        == _says(again)
        == [
            "Dataset not found: its folder was moved or deleted. 2 images wait on it."
        ]
    )
    (problem,) = first.problems
    assert (problem.cause.thing, problem.holds_up, problem.step) == (
        ts.thing_of(dataset),
        {"images": 2},
        "Relink",
    )
    assert [name for name, _ in _events(named)] == [problems.PROBLEM_BEGUN]

    (named.folders.institution / "moved").rename(folder)
    mended = problems.look(named.store, named.folders, problems.KINDS)

    assert mended.problems == ()
    assert _events(named) == [
        (problems.PROBLEM_BEGUN, problem.cause.model_dump(mode="json")),
        (problems.PROBLEM_ENDED, problem.cause.model_dump(mode="json")),
    ]


def test_a_dataset_whose_folder_holds_none_of_its_files_is_not_found(
    named: Named,
) -> None:
    _dataset_with_photos(named, "institution", "photos", 2)
    for photo in (named.folders.institution / "photos").iterdir():
        photo.unlink()

    assert _says(
        problems.look(named.store, named.folders, problems.KINDS)
    ) == [
        "Dataset not found: its folder was moved or deleted. 2 images wait on it."
    ]


def test_an_outside_folder_none_of_whose_datasets_is_found_is_one_line(
    named: Named, tmp_path: Path
) -> None:
    _dataset_with_photos(named, "drive", "day1", 1)
    _dataset_with_photos(named, "drive", "day2", 3)
    drive = tmp_path / "drive"

    drive.rename(tmp_path / "unplugged")
    unplugged = problems.look(named.store, named.folders, problems.KINDS)
    (tmp_path / "unplugged").rename(drive)
    for photo in drive.rglob("*.jpg"):
        photo.unlink()
    emptied = problems.look(named.store, named.folders, problems.KINDS)

    for found in (unplugged, emptied):
        (problem,) = found.problems
        assert problem.says == "Drive not connected. 2 datasets wait on it."
        assert (problem.cause.folder, problem.step) == ("drive", "Retry")
    assert [name for name, _ in _events(named)] == [problems.PROBLEM_BEGUN]


def test_an_outside_folder_with_one_dataset_found_names_each_one_that_is_not(
    named: Named, tmp_path: Path
) -> None:
    _dataset_with_photos(named, "drive", "day1", 1)
    lost = _dataset_with_photos(named, "drive", "day2", 1)
    (tmp_path / "drive" / "day2").rename(tmp_path / "drive" / "elsewhere")

    (problem,) = problems.look(
        named.store, named.folders, problems.KINDS
    ).problems

    assert problem.cause.thing == ts.thing_of(lost)
    assert problem.says.endswith("1 image waits on it.")


def test_an_outside_folder_this_computer_is_not_set_up_with_is_not_connected(
    named: Named, tmp_path: Path
) -> None:
    _dataset_with_photos(named, "drive", "day1", 1)
    elsewhere = ts.folders_of(named.folders.institution, {})

    (problem,) = problems.look(named.store, elsewhere, problems.KINDS).problems

    assert (problem.cause.folder, problem.says) == (
        "drive",
        "Drive not connected. 1 dataset waits on it.",
    )


def _out_of_date(
    store: ts.InstitutionStore, folders: ts.ComputerFolders
) -> list[Problem]:
    return [
        problems.Problem(
            cause=problems.Cause(kind="old page", thing=None, folder="pages"),
            holds_up={},
            says="Out of date.",
            step="Rebuild",
            order=problems.WORST_FIRST.index("is out of date"),
        )
    ]


def test_problems_are_answered_worst_first(named: Named) -> None:
    _dataset_with_photos(named, "drive", "day1", 1)
    (named.folders.outside["drive"] / "day1").rename(
        named.folders.outside["drive"] / "x"
    )

    found = problems.look(
        named.store,
        named.folders,
        {"old page": _out_of_date, **problems.KINDS},
    )

    assert [problem.cause.kind for problem in found.problems] == [
        problems.DATASET_NOT_FOUND,
        "old page",
    ]


def test_a_kind_that_could_not_be_looked_at_neither_begins_nor_ends(
    named: Named,
) -> None:
    kinds = {"old page": _out_of_date}
    problems.look(named.store, named.folders, kinds)

    def refusing(
        store: ts.InstitutionStore, folders: ts.ComputerFolders
    ) -> list[Problem]:
        raise OSError("the page's source could not be read")

    found = problems.look(named.store, named.folders, {"old page": refusing})

    assert found.problems == ()
    assert [name for name, _ in _events(named)] == [problems.PROBLEM_BEGUN]


def test_the_list_is_answered_when_history_cannot_take_it(
    named: Named, tmp_path: Path
) -> None:
    _dataset_with_photos(named, "institution", "photos", 1)
    (named.folders.institution / "photos").rename(
        named.folders.institution / "moved"
    )
    ready = tmp_path / "ready"
    holding = spawn(
        "hold-write", named.folders.institution, named.person.id, ready
    )
    try:
        wait_for(ready)
        impatient = ts.InstitutionStore(
            named.folders.institution, lock_timeout_s=0.2
        )
        started = time.monotonic()
        found = problems.look(impatient, named.folders, problems.KINDS)
    finally:
        holding.kill()
        holding.wait()

    assert time.monotonic() - started < 10
    assert len(found.problems) == 1
    assert (
        found.not_recorded
        == "Something else is saving. Nothing was changed. Try again."
    )


@pytest.mark.parametrize(
    ("institution_free", "outputs_free", "full"),
    [
        (0, 10**15, ["institution"]),
        (10**15, 0, ["outputs"]),
        (0, 0, ["institution", "outputs"]),
        (10**15, 10**15, []),
    ],
)
def test_a_drive_with_less_free_than_the_next_backup_needs_is_one_line_each(
    tmp_path: Path, institution_free: int, outputs_free: int, full: list[str]
) -> None:
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    named = Named(
        tmp_path / "institution", {ts.OUTPUTS_VARIABLE: str(outputs)}
    )
    drives = {
        named.folders.institution: problems.Drive(
            device=1, free=institution_free
        ),
        outputs: problems.Drive(device=2, free=outputs_free),
    }
    try:
        found = problems.drives_nearly_full(
            named.store, named.folders, measure=lambda folder: drives[folder]
        )
        needed = backup.next_backup_size(named.folders.institution)
    finally:
        named.store.close()

    assert [problem.cause.folder for problem in found] == full
    assert all(
        problem.says
        == f"0.0 GB free on the drive. The next backup needs {needed / 1e9:.1f} GB."
        and problem.step == "Open folder"
        for problem in found
    )


def test_the_outputs_on_the_institutions_drive_are_not_a_second_line(
    tmp_path: Path,
) -> None:
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    named = Named(
        tmp_path / "institution", {ts.OUTPUTS_VARIABLE: str(outputs)}
    )
    try:
        found = problems.drives_nearly_full(
            named.store,
            named.folders,
            measure=lambda folder: problems.Drive(device=1, free=0),
        )
    finally:
        named.store.close()

    assert [problem.cause.folder for problem in found] == ["institution"]


def test_the_drive_kind_the_look_asks_measures_this_computers_drives(
    named: Named,
) -> None:
    measured = problems.drive_of(named.folders.institution)

    assert measured.device == named.folders.institution.stat().st_dev
    assert measured.free > backup.next_backup_size(named.folders.institution)
    assert (
        problems.KINDS[problems.DRIVE_NEARLY_FULL](named.store, named.folders)
        == []
    )


def test_a_dataset_behind_a_link_out_of_its_drive_is_its_own_problem_and_the_drive_is_there(
    named: Named, tmp_path: Path
) -> None:
    _dataset_with_photos(named, "drive", "day1", 2)
    behind = _dataset_with_photos(named, "drive", "day2", 3)
    (tmp_path / "drive" / "day2").rename(tmp_path / "elsewhere")
    linked(tmp_path / "drive" / "day2", tmp_path / "elsewhere")

    (problem,) = problems.look(
        named.store, named.folders, problems.KINDS
    ).problems

    assert problem.cause.thing == ts.thing_of(behind)
    assert (problem.says, problem.step) == (
        "Dataset not found: its folder was moved or deleted. 3 images wait on it.",
        "Relink",
    )
