"""The made-up programs, made through the doors by the console command, and the command's doors."""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import TYPE_CHECKING, Any

import pytest
import traitform_store as ts
from fastapi.testclient import TestClient
from traitform_mcp import source, workspace
from traitform_mcp.institution import backup, doors, problems, programs
from traitform_web.app import app
from traitform_web.cli import main
from traitform_web.routes.window import PERSON_HEADER
from traitform_web.window import opened

from tests._web_fixtures import entered

if TYPE_CHECKING:
    from collections.abc import Iterator

ORIGIN = {"Origin": "http://127.0.0.1"}
"""The Origin a browser on the backend's own page sends with a change."""


def _made_by_the_console(folder: Path, program: programs.Program) -> Path:
    """Make ``program`` in ``folder`` by the console command, which prints its settings."""
    printed = io.StringIO()
    with contextlib.redirect_stdout(printed):
        assert main(["institution", "make-program", program, str(folder)]) == 0
    assert json.loads(printed.getvalue()) == programs.environment(
        program, folder
    )
    return folder


def _made(tmp_path: Path, program: programs.Program) -> Path:
    return _made_by_the_console(tmp_path / program, program)


@pytest.fixture(scope="module")
def large(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Make the large program once for this file, and return its folder."""
    return _made_by_the_console(
        tmp_path_factory.mktemp("made") / "large", "large"
    )


@pytest.fixture(scope="module")
def trouble(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Make the program in trouble once for this file, and return its folder."""
    return _made_by_the_console(
        tmp_path_factory.mktemp("made") / "trouble", "trouble"
    )


def _opened(
    program: programs.Program, folder: Path
) -> tuple[ts.InstitutionStore, ts.ComputerFolders]:
    institution = folder / programs.INSTITUTION
    return ts.InstitutionStore(institution), ts.folders_of(
        institution, programs.environment(program, folder)
    )


def _holds_its_size(reading: ts.Reading, program: programs.Program) -> None:
    size = programs.SIZES[program]
    assert len(reading.every(ts.Plant)) == size.plants
    assert reading.count(ts.Farm) == size.farms
    assert reading.count(ts.Orchard) == size.orchards
    assert reading.count(ts.Crop) == size.crops
    assert reading.count(ts.Accession) == size.accessions
    assert reading.count(ts.Family) == size.families
    assert reading.count(ts.Dataset) == size.datasets
    assert reading.count(ts.Item, kind="photograph") == size.photographs
    assert len(reading.every(ts.Person)) == size.people
    years = {count.year for count in reading.counts_in_view([]) if count.year}
    assert len(years) == size.years


def _holds_its_size_and_backs_up(
    program: programs.Program, folder: Path
) -> tuple[problems.Problem, ...]:
    """Check ``program`` holds its size and a backup of it reads back; return what a look found."""
    store, folders = _opened(program, folder)
    try:
        with store.read() as reading:
            _holds_its_size(reading, program)
            first = reading.first_change(ts.thing_of(reading.institution()))
        assert first.act == "name_institution"
        found = problems.look(store, folders, programs.LOOKED_FOR).problems
        made = backup.make_backup(store, first.maker, folders)
        assert backup.read_back(made).institution == first.record.id
    finally:
        store.close()
    return found


@pytest.mark.parametrize("program", ["empty", "small"])
def test_each_made_up_program_holds_its_size_with_nothing_wrong(
    tmp_path: Path, program: programs.Program
) -> None:
    assert (
        _holds_its_size_and_backs_up(program, _made(tmp_path, program)) == ()
    )


def test_the_large_program_holds_its_size_and_backs_up_with_its_dataset_not_found(
    large: Path,
) -> None:
    found = _holds_its_size_and_backs_up("large", large)

    assert [problem.cause.kind for problem in found] == [
        problems.DATASET_NOT_FOUND
    ]


@contextlib.contextmanager
def _served(
    program: programs.Program, folder: Path
) -> Iterator[tuple[TestClient, dict[str, str]]]:
    """Serve ``program`` made in ``folder`` as the backend does; yield a client and its headers.

    The headers are those a page of the program's first person sends with a change.
    """
    app.state.window = opened(
        folder / programs.INSTITUTION,
        programs.environment(program, folder),
        None,
    )
    try:
        client = entered(TestClient(app, base_url="http://127.0.0.1"))
        first = client.get("/api/window").json()["people"][0]
        yield client, {**ORIGIN, PERSON_HEADER: first["id"]}
    finally:
        window = app.state.window
        app.state.window = None
        window.store.close()


def _notified(
    program: programs.Program, folder: Path
) -> tuple[str | None, list[dict[str, Any]]]:
    """Start the first person's page over ``program`` and read Notifications as the page does.

    Return when the page last started before, and the lines of Notifications.
    """
    with _served(program, folder) as (client, headers):
        since = client.post("/api/window/opened", json={}, headers=headers)
        lines = client.get("/api/notifications").json()["lines"]
    return since.json()["last_opened"], lines


def _new(line: dict[str, Any], since: str | None) -> bool:
    """Whether the window counts ``line`` new to a page that last started at ``since``."""
    return since is None or line["at"] > since


def test_the_small_program_holds_one_notification_new_to_its_first_person(
    tmp_path: Path,
) -> None:
    since, lines = _notified("small", _made(tmp_path, "small"))

    assert [line["name"] for line in lines if _new(line, since)] == [
        problems.PROBLEM_ENDED
    ]


def test_the_large_program_holds_several_notifications_new_and_one_earlier(
    large: Path,
) -> None:
    since, lines = _notified("large", large)
    ended = [line for line in lines if line["name"] == problems.PROBLEM_ENDED]

    assert since is not None
    assert len([line for line in ended if _new(line, since)]) == 3
    assert len([line for line in ended if not _new(line, since)]) == 1


def _console(
    program: programs.Program,
    folder: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    *args: str,
) -> str:
    """Run the console's ``institution`` command ``args`` over ``program``; return its output."""
    for name, value in programs.environment(program, folder).items():
        monkeypatch.setenv(name, value)
    capsys.readouterr()
    code = main(["institution", *args])
    out, err = capsys.readouterr()
    assert code == 0, err
    return out


def _lost_years(program: programs.Program, folder: Path) -> set[int]:
    """Return the years of the items of each dataset whose problem History says began and stays."""
    store, _ = _opened(program, folder)
    try:
        with store.read() as reading:
            return {
                int(capture.date[:4])
                for cause in problems.begun_and_not_ended(reading)
                if cause.thing is not None
                for item in reading.find(ts.Item, dataset=cause.thing.id)
                if item.capture is not None
                and (capture := reading.read(ts.Capture, item.capture)).date
            }
    finally:
        store.close()


def test_the_large_program_holds_one_problem_of_a_dataset_not_found(
    large: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    found = json.loads(
        _console("large", large, monkeypatch, capsys, "problems")
    )

    assert [
        (problem["says"], problem["step"])
        for problem in found["problems"]
        if problem["cause"]["kind"] == problems.DATASET_NOT_FOUND
    ] == [
        (
            "Dataset not found: its folder was moved or deleted. 5150 images wait on it.",
            "Relink",
        )
    ]


def _uncaptured(
    folder: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    tmp_path: Path,
) -> tuple[set[int], set[str], set[tuple[str, int]]]:
    """Count the large program's first person's home view through the console.

    Return its years, its orchards, and the orchard and year of each count of items.
    """
    store, _ = _opened("large", folder)
    try:
        with store.read() as reading:
            (ada,) = reading.find(ts.Person, name="Ada")
            home = reading.read(ts.Window, ada.id).home_view
    finally:
        store.close()
    picked = tmp_path / "picks.json"
    picked.write_text(
        json.dumps([pick.model_dump(mode="json") for pick in home]),
        encoding="utf-8",
    )
    counted = json.loads(
        _console("large", folder, monkeypatch, capsys, "counts", str(picked))
    )
    years = {count["year"] for count in counted if count["year"] is not None}
    orchards = {count["orchard"] for count in counted if count["orchard"]}
    imaged = {
        (count["orchard"], count["year"])
        for count in counted
        if count["kind"] == "item"
    }
    return years, orchards, imaged


def test_the_large_program_s_dataset_not_found_lies_in_another_year_than_its_missing_capture(
    large: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    tmp_path: Path,
) -> None:
    lost = _lost_years("large", large)
    years, orchards, imaged = _uncaptured(large, monkeypatch, capsys, tmp_path)
    missing = {
        year
        for year in years
        for orchard in orchards
        if (orchard, year) not in imaged
    }

    assert lost
    assert missing
    assert not lost & missing


def test_the_large_program_leaves_an_orchard_of_its_home_view_uncaptured_one_year(
    large: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    tmp_path: Path,
) -> None:
    years, orchards, imaged = _uncaptured(large, monkeypatch, capsys, tmp_path)

    assert len(years) == programs.SIZES["large"].years
    assert len(orchards) > 1
    assert len(imaged) == len(orchards) * len(years) - 1


def test_the_large_program_holds_a_file_name_two_folders_share_and_a_file_not_shown(
    large: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    def names(path: str) -> set[str]:
        printed = _console("large", large, monkeypatch, capsys, "files", path)
        return {entry["name"] for entry in json.loads(printed)}

    listed = {run: names(f"runs/{run}") for run in names("runs")}
    with _served("large", large) as (client, _):
        sent = {
            f"runs/{run}/{name}": client.get(
                "/api/files/read", params={"path": f"runs/{run}/{name}"}
            )
            for run, names in listed.items()
            for name in names
        }
    not_shown = [
        path
        for path, answer in sent.items()
        if answer.status_code == 200 and "content-type" not in answer.headers
    ]

    assert len(listed) == 2
    assert set.intersection(*listed.values())
    assert not_shown


def test_the_large_program_holds_each_state_its_doors_make(
    large: Path,
) -> None:
    store, _ = _opened("large", large)
    try:
        with store.read() as reading:
            people = reading.every(ts.Person)
            active = reading.find(ts.Person, active=True)
            kinds = {item.kind for item in reading.every(ts.Item)}
            removed_views = reading.removed(ts.SavedView)
            home = reading.read(ts.Window, people[0].id).home_view
            plants = reading.every(ts.Plant)
            replanted = [
                reading.find(
                    ts.Plant,
                    orchard=plant.orchard,
                    row=plant.row,
                    column=plant.column,
                    generation=2,
                )
                for plant in plants
                if plant.retired
            ]
    finally:
        store.close()

    assert [person.name for person in active] == ["Ada", "Bo", "Cyd", "Eli"]
    assert kinds == {
        "photograph",
        "orthomosaic",
        "height model",
        "point cloud",
    }
    assert removed_views
    assert home
    assert replanted
    assert all(replanted)
    assert any(plant.accession is None for plant in plants)
    assert all(plant.position for plant in plants)


def _cause_named(reading: ts.Reading, line: ts.Event) -> str:
    """Name the cause ``line`` carries: its dataset's name, or its folder's."""
    cause = problems.Cause.model_validate(line.carries)
    if cause.thing is None:
        assert cause.folder is not None
        return cause.folder
    return reading.read(ts.Dataset, cause.thing.id).name


def _noted(folder: Path) -> list[tuple[str, str]]:
    """Return each line of History of the program in trouble that a problem began or ended.

    Each is the event's name and its cause's name, oldest first.
    """
    store, _ = _opened("trouble", folder)
    try:
        with store.read() as reading:
            return [
                (line.name, _cause_named(reading, line))
                for line in reading.history(
                    limit=100,
                    events=(problems.PROBLEM_BEGUN, problems.PROBLEM_ENDED),
                    after=0,
                ).lines
                if isinstance(line, ts.Event)
            ]
    finally:
        store.close()


TROUBLE_NOTED = [
    (problems.PROBLEM_BEGUN, "Photographs 2026-4"),
    (problems.PROBLEM_ENDED, "Photographs 2026-4"),
    (problems.PROBLEM_BEGUN, "Photographs 2025-3"),
    (problems.PROBLEM_BEGUN, programs.FIELD_DRIVE),
]
"""What the program in trouble's History says began and ended: the two problems its last look
finds begin in the order the look lists them, the dataset whose images wait first."""


def test_the_program_in_trouble_notes_the_problems_of_its_folders_in_the_order_a_look_lists_them(
    trouble: Path,
) -> None:
    assert _noted(trouble) == TROUBLE_NOTED


def test_the_program_in_trouble_is_noted_the_same_whatever_a_process_s_hash_seed(
    tmp_path: Path,
) -> None:
    folders = [tmp_path / f"seed-{seed}" for seed in (1, 2, 3)]
    making = [
        subprocess.Popen(
            [
                sys.executable,
                "-m",
                "traitform_web.cli",
                "institution",
                "make-program",
                "trouble",
                str(folder),
            ],
            env={**os.environ, "PYTHONHASHSEED": folder.name.split("-")[1]},
            stdout=subprocess.DEVNULL,
        )
        for folder in folders
    ]
    assert [made.wait(timeout=240) for made in making] == [0, 0, 0]

    assert [_noted(folder) for folder in folders] == [TROUBLE_NOTED] * 3


def test_the_program_in_trouble_holds_a_fault_of_each_kind_its_records_can_have(
    trouble: Path,
) -> None:
    folder = trouble
    store, folders = _opened("trouble", folder)
    photographs = folders.outside[programs.PHOTOGRAPHS]
    try:
        found = problems.look(store, folders, programs.LOOKED_FOR)
        with store.read() as reading:
            orchards = reading.find(ts.Orchard)
            datasets = reading.find(ts.Dataset)
            people = reading.every(ts.Person)
            views = reading.find(ts.SavedView)
            view_makers = [
                reading.first_change(ts.thing_of(view)).maker.person
                for view in views
                if view.name == "North orchards"
            ]
            south_rows = next(
                view for view in views if view.name == "South rows"
            )
            picked_farm = reading.removed(ts.Farm)
            plants = reading.every(ts.Plant)
            accessions = reading.find(ts.Accession)
            renamed = [
                accession
                for accession in accessions
                if reading.last_change(ts.thing_of(accession)).act == "edit"
            ]
            samples = reading.find(ts.Sample, plant=None)
            undated = [
                item
                for item in reading.every(ts.Item)
                if item.capture is not None
                and reading.read(ts.Capture, item.capture).date is None
            ]
            rasters = [
                (dataset.place.path, item.files[0])
                for dataset in datasets
                for item in reading.find(ts.Item, dataset=dataset.id)
                if item.kind != "photograph"
            ]
            ended = reading.history(
                limit=20, events=(problems.PROBLEM_ENDED,)
            ).lines
    finally:
        store.close()

    assert [(problem.says, problem.step) for problem in found.problems] == [
        (
            "Dataset not found: its folder was moved or deleted. 5150 images wait on it.",
            "Relink",
        ),
        ("Drive not connected. 2 datasets wait on it.", "Retry"),
    ]
    assert len(ended) == 1
    assert len({orchard.name for orchard in orchards}) == len(orchards) - 1
    assert len({dataset.name for dataset in datasets}) == len(datasets) - 1
    assert len({person.name for person in people}) == len(people) - 1
    assert len(set(view_makers)) == len(view_makers) == 2
    assert [ts.Thing(kind="farm", id=farm) for farm in picked_farm] == list(
        south_rows.picks
    )
    planted = {plant.orchard for plant in plants}
    assert any(orchard.id not in planted for orchard in orchards)
    assert {plant.orchard for plant in plants if plant.position is None} == {
        orchards[5].id
    }
    assert any(plant.accession is None for plant in plants)
    assert [accession.name for accession in renamed] == ["ACC-0002R"]
    assert "ACC 0003" in {accession.name for accession in accessions}
    assert len(samples) == 3
    assert len(undated) == 20
    assert (photographs / "moved").is_dir()
    assert not (folder / programs.FIELD_DRIVE).exists()
    assert (folder / programs.UNPLUGGED).is_dir()
    missing = [
        path
        for path, file in rasters
        if not (photographs / path / file.path).exists()
    ]
    changed = [
        path
        for path, file in rasters
        if (photographs / path / file.path).exists()
        and hashlib.sha256(
            (photographs / path / file.path).read_bytes()
        ).hexdigest()
        != file.sha256
    ]
    assert (len(missing), len(changed)) == (3, 3)


def test_a_program_is_not_made_over_another(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _made(tmp_path, "empty")

    assert (
        main(["institution", "make-program", "small", str(tmp_path / "empty")])
        == 1
    )
    assert "error" in capsys.readouterr().err


def test_the_console_names_an_institution_and_changes_it_through_the_doors(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    folder = tmp_path / "institution"
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    monkeypatch.setenv(workspace.WORKSPACE_VARIABLE, str(folder))
    monkeypatch.setenv(ts.OUTPUTS_VARIABLE, str(outputs))
    monkeypatch.delenv(ts.OUTSIDE_FOLDERS_VARIABLE, raising=False)

    def run(*args: str) -> str:
        code = main(["institution", *args])
        out, err = capsys.readouterr()
        assert code == 0, err
        return out

    run(
        "name",
        "Made-up Institute",
        "--lengths",
        "m",
        "--areas",
        "ha",
        "--positions",
        "EPSG:4326",
        "--person",
        "Ada",
    )
    records = tmp_path / "records.json"
    records.write_text(
        json.dumps([{"record_kind": "farm", "name": "North"}]),
        encoding="utf-8",
    )
    (farm,) = json.loads(run("add", str(records), "--person", "Ada"))
    (ada,) = json.loads(run("people"))
    shown = run("remove", "farm", farm["id"], "--person", ada["id"])
    still = json.loads(run("counts"))
    listed = tmp_path / "listed.json"
    listed.write_text(shown, encoding="utf-8")
    removal = json.loads(
        run(
            "remove",
            "farm",
            farm["id"],
            "--person",
            ada["id"],
            "--reason",
            "sold",
            "--confirmed",
            str(listed),
        )
    )
    run("put-back", removal["id"], "--person", "Ada")
    made = json.loads(run("backup", "--person", "Ada"))
    size = json.loads(run("size"))

    assert farm["name"] == "North"
    assert json.loads(shown) == {
        "thing": {"kind": "farm", "id": farm["id"]},
        "with_it": [],
        "used_by": [],
    }
    assert still == []
    assert (removal["thing"], removal["reason"]) == (
        {"kind": "farm", "id": farm["id"]},
        "sold",
    )
    assert size["last backup"]["carries"]["folder"] == Path(made).name
    assert size["store"] > 0
    assert json.loads(run("problems")) == {
        "problems": [],
        "not_recorded": None,
    }
    store = ts.InstitutionStore(folder)
    try:
        with store.read() as reading:
            lines = reading.history(
                limit=100, about=ts.Thing(kind="farm", id=farm["id"])
            ).lines
        assert [line.act for line in lines if isinstance(line, ts.Change)] == [
            "add"
        ]
    finally:
        store.close()


def test_the_console_refuses_a_person_two_share_naming_their_ids(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    folder = tmp_path / "institution"
    monkeypatch.setenv(workspace.WORKSPACE_VARIABLE, str(folder))
    monkeypatch.delenv(ts.OUTSIDE_FOLDERS_VARIABLE, raising=False)
    monkeypatch.delenv(ts.OUTPUTS_VARIABLE, raising=False)
    assert (
        main(
            [
                "institution",
                "name",
                "I",
                "--lengths",
                "m",
                "--areas",
                "ha",
                "--positions",
                "EPSG:4326",
                "--person",
                "Ada",
            ]
        )
        == 0
    )
    store = ts.InstitutionStore(folder)
    try:
        with store.read() as reading:
            (first,) = reading.every(ts.Person)
        doors.set_tiers(
            store,
            ts.Maker.a_person(first.id),
            [ts.Person(name="Ada", active=True)],
        )
        with store.read() as reading:
            ids = [person.id for person in reading.every(ts.Person)]
    finally:
        store.close()
    capsys.readouterr()
    records = tmp_path / "records.json"
    records.write_text(
        json.dumps([{"record_kind": "farm", "name": "North"}]),
        encoding="utf-8",
    )

    assert main(["institution", "add", str(records), "--person", "Ada"]) == 1
    err = capsys.readouterr().err
    assert all(one in err for one in ids)
    assert main(["institution", "add", str(records), "--person", ids[0]]) == 0


def test_the_console_reads_edits_sets_tiers_writes_out_and_puts_a_backup_back(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    folder = _made(tmp_path, "small")
    for name, value in programs.environment("small", folder).items():
        monkeypatch.setenv(name, value)

    def run(*args: str) -> str:
        code = main(["institution", *args])
        out, err = capsys.readouterr()
        assert code == 0, err
        return out

    counted = json.loads(run("counts"))
    listed = json.loads(run("files"))
    records = tmp_path / "records.json"
    store, _ = _opened("small", folder)
    try:
        with store.read() as reading:
            (farmless,) = reading.find(ts.Orchard)
    finally:
        store.close()
    renamed = farmless.model_copy(update={"name": "Orchard Z"})
    records.write_text(
        json.dumps(
            {**renamed.model_dump(mode="json"), "record_kind": "orchard"}
        ),
        encoding="utf-8",
    )
    edited = json.loads(run("edit", str(records), "--person", "Ada"))
    records.write_text(
        json.dumps([{"record_kind": "person", "name": "Bo", "active": True}]),
        encoding="utf-8",
    )
    (bo,) = json.loads(run("set-tiers", str(records), "--person", "Ada"))
    records.write_text(
        json.dumps([{"record_kind": "farm", "name": "North"}]),
        encoding="utf-8",
    )
    assert (
        main(["institution", "set-tiers", str(records), "--person", "Ada"])
        == 1
    )
    refused = capsys.readouterr().err
    out = tmp_path / "written"
    run("write-out", str(out))
    made = json.loads(run("backup", "--person", "Ada"))
    answered = json.loads(run("source"))
    monkeypatch.setenv(
        workspace.WORKSPACE_VARIABLE, str(tmp_path / "put back")
    )
    put = json.loads(run("put-backup-back", made))

    assert {
        "kind": "plant",
        "orchard": farmless.id,
        "year": None,
        "count": 320,
    } in counted
    assert [entry["name"] for entry in listed] == ["exports", "institution.db"]
    assert edited["name"] == "Orchard Z"
    assert bo["name"] == "Bo"
    assert "'farm'" in refused
    assert (out / "orchard.jsonl").read_text(encoding="utf-8").count(
        "Orchard Z"
    ) == 1
    assert answered["commit"] == source.loaded_source().commit
    assert put["backup"] == backup.read_back(Path(made)).backup
    store = ts.InstitutionStore(tmp_path / "put back")
    try:
        with store.read() as reading:
            assert [p.name for p in reading.find(ts.Person, active=True)] == [
                "Ada",
                "Bo",
            ]
    finally:
        store.close()


def test_the_console_refuses_a_record_that_names_no_kind_and_takes_a_family_s_own_kind(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    folder = _made(tmp_path, "empty")
    for name, value in programs.environment("empty", folder).items():
        monkeypatch.setenv(name, value)
    records = tmp_path / "records.json"

    records.write_text(json.dumps([{"name": "North"}]), encoding="utf-8")
    assert main(["institution", "add", str(records), "--person", "Ada"]) == 1
    no_kind = capsys.readouterr().err
    records.write_text(
        json.dumps([{"record_kind": "family", "name": "F1", "kind": "cross"}]),
        encoding="utf-8",
    )
    assert main(["institution", "add", str(records), "--person", "Ada"]) == 0
    (family,) = json.loads(capsys.readouterr().out)

    assert no_kind.startswith("error: ")
    assert "record_kind" in no_kind
    assert (family["name"], family["kind"]) == ("F1", "cross")


def test_the_console_refuses_a_person_not_active_before_it_does_anything(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    folder = _made(tmp_path, "empty")
    for name, value in programs.environment("empty", folder).items():
        monkeypatch.setenv(name, value)
    store, _ = _opened("empty", folder)
    try:
        with store.read() as reading:
            (ada,) = reading.every(ts.Person)
        bo = ts.Person(name="Bo", active=False)
        doors.set_tiers(store, ts.Maker.a_person(ada.id), [bo])
    finally:
        store.close()

    assert main(["institution", "backup", "--person", "Bo"]) == 1
    refused = capsys.readouterr().err
    assert main(["institution", "backup", "--person", "Ada"]) == 0

    assert "'Bo' is not active" in refused
    assert len(list((folder / programs.OUTPUTS).iterdir())) == 1
