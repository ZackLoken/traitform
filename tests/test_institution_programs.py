"""The made-up programs, made through the doors by the console command, and the command's doors."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

import traitform_store as ts
from traitform_mcp import source, workspace
from traitform_mcp.institution import backup, doors, problems, programs
from traitform_web.cli import main


def _made(
    tmp_path: Path, program: str, capsys: pytest.CaptureFixture[str]
) -> Path:
    folder = tmp_path / program
    assert main(["institution", "make-program", program, str(folder)]) == 0
    assert json.loads(capsys.readouterr().out) == programs.environment(folder)
    return folder


def _opened(folder: Path) -> tuple[ts.InstitutionStore, ts.ComputerFolders]:
    environ = programs.environment(folder)
    institution = folder / programs.INSTITUTION
    return ts.InstitutionStore(institution), ts.folders_of(
        institution, environ
    )


@pytest.mark.parametrize("program", ["empty", "small", "several"])
def test_each_made_up_program_holds_its_size_with_nothing_wrong(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    program: programs.Program,
) -> None:
    folder = _made(tmp_path, program, capsys)
    size = programs.SIZES[program]

    store, folders = _opened(folder)
    try:
        with store.read() as reading:
            assert len(reading.every(ts.Plant)) == size.plants
            assert reading.count(ts.Farm) == size.farms
            assert reading.count(ts.Orchard) == size.orchards
            assert reading.count(ts.Crop) == size.crops
            assert reading.count(ts.Accession) == size.accessions
            assert reading.count(ts.Family) == size.families
            assert reading.count(ts.Dataset) == size.datasets
            photographs = reading.count(ts.Item, kind="photograph")
            assert photographs == size.photographs
            assert len(reading.every(ts.Person)) == size.people
            years = {
                count.year
                for count in reading.counts_in_view([])
                if count.year
            }
            assert len(years) == size.years
            first = reading.first_change(ts.thing_of(reading.institution()))
        assert first.act == "name_institution"
        assert problems.look(store, folders, problems.KINDS).problems == ()
        made = backup.make_backup(store, first.maker, folders)
        assert backup.read_back(made).institution == first.record.id
    finally:
        store.close()


def test_the_program_with_several_farms_holds_each_state_its_doors_make(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    store, _ = _opened(_made(tmp_path, "several", capsys))
    try:
        with store.read() as reading:
            people = reading.every(ts.Person)
            assert [
                person.name for person in reading.find(ts.Person, active=True)
            ] == [
                "Ada",
                "Bo",
                "Cyd",
                "Eli",
            ]
            assert {item.kind for item in reading.every(ts.Item)} == {
                "photograph",
                "orthomosaic",
                "height model",
                "point cloud",
            }
            assert reading.removed(ts.SavedView)
            assert reading.read(ts.Window, people[0].id).home_view
            retired = [
                plant for plant in reading.every(ts.Plant) if plant.retired
            ]
            assert retired
            assert all(
                reading.find(
                    ts.Plant,
                    orchard=plant.orchard,
                    row=plant.row,
                    column=plant.column,
                    generation=2,
                )
                for plant in retired
            )
            assert reading.find(ts.Plant, accession=None)
    finally:
        store.close()


def test_the_program_with_thousands_of_plants_holds_the_measured_size(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    store, _ = _opened(_made(tmp_path, "thousands", capsys))
    try:
        with store.read() as reading:
            assert len(reading.every(ts.Plant)) == 7510
            assert reading.count(ts.Item, kind="photograph") == 41200
    finally:
        store.close()


def test_a_program_is_not_made_over_another(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _made(tmp_path, "empty", capsys)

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
        json.dumps([{"kind": "farm", "name": "North"}]), encoding="utf-8"
    )
    (farm,) = json.loads(run("add", str(records), "--person", "Ada"))
    (ada,) = json.loads(run("people"))
    removal = json.loads(
        run(
            "remove",
            "farm",
            farm["id"],
            "--person",
            ada["id"],
            "--reason",
            "sold",
        )
    )
    run("put-back", removal["id"], "--person", "Ada")
    made = json.loads(run("backup", "--person", "Ada"))
    size = json.loads(run("size"))

    assert farm["name"] == "North"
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
        json.dumps([{"kind": "farm", "name": "North"}]), encoding="utf-8"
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
    folder = _made(tmp_path, "small", capsys)
    for name, value in programs.environment(folder).items():
        monkeypatch.setenv(name, value)

    def run(*args: str) -> str:
        code = main(["institution", *args])
        out, err = capsys.readouterr()
        assert code == 0, err
        return out

    counted = json.loads(run("counts"))
    listed = json.loads(run("files"))
    records = tmp_path / "records.json"
    store, _ = _opened(folder)
    try:
        with store.read() as reading:
            (farmless,) = reading.find(ts.Orchard)
    finally:
        store.close()
    renamed = farmless.model_copy(update={"name": "Orchard Z"})
    records.write_text(
        json.dumps({**renamed.model_dump(mode="json"), "kind": "orchard"}),
        encoding="utf-8",
    )
    edited = json.loads(run("edit", str(records), "--person", "Ada"))
    records.write_text(
        json.dumps([{"kind": "person", "name": "Bo", "active": True}]),
        encoding="utf-8",
    )
    (bo,) = json.loads(run("set-tiers", str(records), "--person", "Ada"))
    records.write_text(
        json.dumps([{"kind": "farm", "name": "North"}]), encoding="utf-8"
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
    assert "set-tiers takes people, tiers and assignments alone" in refused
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
