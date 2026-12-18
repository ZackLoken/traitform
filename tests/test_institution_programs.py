"""The made-up programs, made through the doors by the console command, and the command's doors."""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
from pathlib import Path

import pytest

import traitform_store as ts
from traitform_mcp import source, workspace
from traitform_mcp.institution import backup, doors, problems, programs
from traitform_web.cli import main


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


def _holds_its_size_with_nothing_wrong(
    program: programs.Program, folder: Path
) -> None:
    store, folders = _opened(program, folder)
    try:
        with store.read() as reading:
            _holds_its_size(reading, program)
            first = reading.first_change(ts.thing_of(reading.institution()))
        assert first.act == "name_institution"
        assert problems.look(store, folders, problems.KINDS).problems == ()
        made = backup.make_backup(store, first.maker, folders)
        assert backup.read_back(made).institution == first.record.id
    finally:
        store.close()


@pytest.mark.parametrize("program", ["empty", "small"])
def test_each_made_up_program_holds_its_size_with_nothing_wrong(
    tmp_path: Path, program: programs.Program
) -> None:
    _holds_its_size_with_nothing_wrong(program, _made(tmp_path, program))


def test_the_large_program_holds_its_size_with_nothing_wrong(
    large: Path,
) -> None:
    _holds_its_size_with_nothing_wrong("large", large)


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


def test_the_program_in_trouble_holds_a_fault_of_each_kind_its_records_can_have(
    trouble: Path,
) -> None:
    folder = trouble
    store, folders = _opened("trouble", folder)
    photographs = folders.outside[programs.PHOTOGRAPHS]
    try:
        found = problems.look(store, folders, problems.KINDS)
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

    assert no_kind.startswith("error: ") and "record_kind" in no_kind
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
