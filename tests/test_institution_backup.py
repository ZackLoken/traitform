"""A backup of the institution: made while people work, read back, put back, and written out."""

from __future__ import annotations

import hashlib
import json
import os
import threading
from typing import TYPE_CHECKING

import pytest

import traitform_store as ts
from tests._institution_doors_fixtures import Named, linked
from tests._institution_fixtures import spawn
from tests._store_worker import wait_for
from tests._web_fixtures import backend_process
from traitform_mcp import source
from traitform_mcp.institution import backup, doors

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path


@pytest.fixture
def named(tmp_path: Path) -> Iterator[Named]:
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    made = Named(tmp_path / "institution", {ts.OUTPUTS_VARIABLE: str(outputs)})
    yield made
    made.store.close()


def _photos(named: Named) -> tuple[ts.Dataset, ts.Item]:
    """Add a dataset in the institution's folder with one photograph, its file there."""
    folder = named.folders.institution / "photos"
    folder.mkdir()
    (folder / "a.jpg").write_bytes(b"a photograph")
    (dataset,) = named.add(
        ts.Dataset(
            name="Photos", place=ts.Place(root="institution", path="photos")
        )
    )
    (item,) = named.add(
        ts.Item(
            dataset=dataset.id,
            kind="photograph",
            files=(
                ts.ItemFile(
                    path="a.jpg",
                    sha256=hashlib.sha256(b"a photograph").hexdigest(),
                ),
            ),
        )
    )
    assert isinstance(dataset, ts.Dataset)
    assert isinstance(item, ts.Item)
    return dataset, item


@pytest.fixture
def filled(named: Named) -> Named:
    """Fill the institution with records, a photograph and a file of its own folder."""
    _photos(named)
    named.add(ts.Farm(name="North"))
    (named.folders.institution / "runs").mkdir()
    (named.folders.institution / "runs" / "notes.txt").write_text(
        "a run\n", encoding="utf-8"
    )
    (named.folders.institution / ".partial").write_text(
        "being written\n", encoding="utf-8"
    )
    return named


def test_a_backup_is_refused_where_no_folder_for_backups_is_set_up(
    tmp_path: Path,
) -> None:
    named = Named(tmp_path / "institution")
    try:
        with pytest.raises(
            backup.BackupRefusedError, match=ts.OUTPUTS_VARIABLE
        ):
            backup.make_backup(named.store, named.maker, named.folders)
    finally:
        named.store.close()


def test_a_backup_holds_the_database_every_file_files_shows_and_a_manifest(
    filled: Named,
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)

    with filled.store.read() as read:
        institution = read.institution().id
    assert made.parent == filled.folders.outputs
    assert made.name.startswith("backup-") and made.name.endswith(
        f"-{institution}"
    )
    manifest = backup.read_back(made)
    assert [file.path for file in manifest.files] == [
        "photos/a.jpg",
        "runs/notes.txt",
    ]
    assert sorted(
        path.relative_to(made).as_posix()
        for path in made.rglob("*")
        if path.is_file()
    ) == [
        "files/photos/a.jpg",
        "files/runs/notes.txt",
        "institution.db",
        "manifest.json",
    ]
    loaded = source.loaded_source()
    assert (manifest.commit, manifest.changes) == (
        loaded.commit,
        loaded.changes,
    )
    line = backup.last_backup(filled.store)
    assert line is not None
    assert (line.maker, line.carries["folder"], line.carries["backup"]) == (
        filled.maker,
        made.name,
        manifest.backup,
    )


def test_a_backup_whose_photograph_changed_since_its_record_fails_by_name(
    named: Named,
) -> None:
    _photos(named)
    (named.folders.institution / "photos" / "a.jpg").write_bytes(
        b"another photograph"
    )

    with pytest.raises(
        backup.BackupRefusedError, match="a.jpg of institution:photos"
    ):
        backup.make_backup(named.store, named.maker, named.folders)

    assert backup.last_backup(named.store) is None
    assert [
        path.name.endswith(backup.NOT_DONE)
        for path in named.folders.outputs.iterdir()
    ] == [True]


@pytest.mark.parametrize(
    ("change", "named_in_refusal"),
    [
        (
            lambda made: (made / "files" / "extra.txt").write_text("x"),
            "extra.txt",
        ),
        (
            lambda made: (made / "files" / "runs" / "notes.txt").unlink(),
            "notes.txt",
        ),
        (
            lambda made: (made / "files" / "runs" / "notes.txt").write_text(
                "y"
            ),
            "notes.txt",
        ),
        (
            lambda made: (made / "institution.db").write_bytes(
                b"not a database"
            ),
            "institution.db",
        ),
    ],
)
def test_a_backup_that_does_not_read_back_whole_is_refused_by_name(
    filled: Named, change: object, named_in_refusal: str
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    assert callable(change)
    change(made)

    with pytest.raises(backup.BackupRefusedError, match=named_in_refusal):
        backup.read_back(made)


def test_a_backup_is_put_back_into_an_empty_folder_whole(
    filled: Named, tmp_path: Path
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    empty = tmp_path / "again"
    empty.mkdir()

    manifest = backup.put_backup_back(made, empty)

    again = ts.InstitutionStore(empty)
    try:
        with filled.store.read() as before, again.read() as after:
            for model in ts.RECORDS.values():
                assert after.every(model) == before.every(model)
            (last,) = after.history(limit=1).lines
        assert isinstance(last, ts.Event)
        assert (last.name, last.maker, last.carries) == (
            backup.BACKUP_PUT_BACK,
            ts.APPLICATION,
            {"backup": manifest.backup},
        )
        assert (empty / "runs" / "notes.txt").read_text(
            encoding="utf-8"
        ) == "a run\n"
        assert not ts.putting_back_mark(empty).exists()
    finally:
        again.close()


def test_a_backup_is_not_put_back_over_anything(
    filled: Named, tmp_path: Path
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    holding = tmp_path / "holding"
    holding.mkdir()
    (holding / "kept.txt").write_text("kept\n", encoding="utf-8")

    for folder, refusal in (
        (holding, "kept.txt"),
        (filled.folders.institution, "institution.db"),
        (tmp_path / "absent", "not there"),
    ):
        with pytest.raises(
            (backup.BackupRefusedError, ts.AlreadyRunningError), match=refusal
        ):
            backup.put_backup_back(made, folder)
    assert (holding / "kept.txt").read_text(encoding="utf-8") == "kept\n"
    assert not ts.institution_database(holding).exists()


def test_a_backup_is_not_put_back_while_the_application_runs_there(
    filled: Named, tmp_path: Path
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    empty = tmp_path / "again"
    empty.mkdir()
    ready = tmp_path / "ready"
    running = spawn("run-application", empty, ready)
    try:
        wait_for(ready)
        with pytest.raises(ts.AlreadyRunningError):
            backup.put_backup_back(made, empty)
    finally:
        running.kill()
        running.wait()
    assert not ts.institution_database(empty).exists()


def test_a_putting_back_stopped_part_way_is_refused_at_the_open_and_done_whole_at_the_next_try(
    named: Named, tmp_path: Path
) -> None:
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    (elsewhere / "kept.txt").write_text("someone else's\n", encoding="utf-8")
    runs = named.folders.institution / "runs"
    runs.mkdir()
    for n in range(1500):
        (runs / f"{n:04d}.txt").write_text(f"run {n}\n", encoding="utf-8")
    made = backup.make_backup(named.store, named.maker, named.folders)
    stopped = tmp_path / "stopped"
    stopped.mkdir()
    putting = spawn("put-backup-back", made, stopped)
    try:
        wait_for(ts.putting_back_mark(stopped))
    finally:
        putting.kill()
        putting.wait()
    copied_before = (
        len(list((stopped / "runs").iterdir()))
        if (stopped / "runs").exists()
        else 0
    )
    linked(stopped / "left", elsewhere)

    with pytest.raises(ts.BackupNotPutBackError):
        ts.InstitutionStore(stopped)

    backup.put_backup_back(made, stopped)

    again = ts.InstitutionStore(stopped)
    again.close()
    assert copied_before < 1500
    assert sorted(
        (path.name, path.read_text(encoding="utf-8"))
        for path in (stopped / "runs").iterdir()
    ) == sorted(
        (path.name, path.read_text(encoding="utf-8"))
        for path in runs.iterdir()
    )
    assert not ts.putting_back_mark(stopped).exists()
    assert not os.path.lexists(stopped / "left")
    assert [path.name for path in elsewhere.iterdir()] == ["kept.txt"]


def test_a_backup_is_put_back_into_a_folder_a_backend_started_over_and_stopped(
    filled: Named, tmp_path: Path
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    started = tmp_path / "started"
    with backend_process(started):
        pass
    left = sorted(path.name for path in started.iterdir())

    manifest = backup.put_backup_back(made, started)

    again = ts.InstitutionStore(started)
    again.close()
    assert ".traitform" in left
    assert manifest.backup
    assert (started / "runs" / "notes.txt").read_text(
        encoding="utf-8"
    ) == "a run\n"


def test_a_backup_is_not_put_back_over_a_database_or_a_file_files_lists(
    filled: Named, tmp_path: Path
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    database = tmp_path / "database"
    Named(database).store.close()
    listing = tmp_path / "listing"
    (listing / ".hidden").mkdir(parents=True)
    (listing / "kept.txt").write_text("kept\n", encoding="utf-8")

    for folder, refusal in (
        (database, "institution.db"),
        (listing, "kept.txt"),
    ):
        with pytest.raises(backup.BackupRefusedError, match=refusal):
            backup.put_backup_back(made, folder)
    assert (listing / "kept.txt").read_text(encoding="utf-8") == "kept\n"
    assert not ts.institution_database(listing).exists()


def test_a_backup_is_not_put_back_into_a_folder_holding_a_link(
    filled: Named, tmp_path: Path
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    for behind in ((), ("notes.txt",)):
        target = tmp_path / f"target{len(behind)}"
        target.mkdir()
        elsewhere = tmp_path / f"elsewhere{len(behind)}"
        elsewhere.mkdir()
        for name in behind:
            (elsewhere / name).write_text("someone else's\n", encoding="utf-8")
        linked(target / "runs", elsewhere)

        with pytest.raises(backup.BackupRefusedError, match="runs"):
            backup.put_backup_back(made, target)

        assert sorted(path.name for path in elsewhere.iterdir()) == list(
            behind
        )
        assert not ts.putting_back_mark(target).exists()
        assert not ts.institution_database(target).exists()


def test_a_backup_by_a_person_not_active_is_refused_before_anything_is_copied(
    named: Named,
) -> None:
    bo = named.someone("Bo")
    assert bo.person is not None
    with named.store.read() as read:
        person = read.read(ts.Person, bo.person)
    doors.set_tiers(
        named.store, named.maker, [person.model_copy(update={"active": False})]
    )
    assert named.folders.outputs is not None

    with pytest.raises(ts.NotAllowedError):
        backup.make_backup(named.store, bo, named.folders)

    assert list(named.folders.outputs.iterdir()) == []


def test_the_last_backup_is_the_one_made_latest_whatever_order_its_line_was_written_in(
    filled: Named, tmp_path: Path
) -> None:
    first = backup.make_backup(filled.store, filled.maker, filled.folders)
    second = backup.make_backup(filled.store, filled.maker, filled.folders)
    again = tmp_path / "again"
    again.mkdir()
    backup.put_backup_back(first, again)
    folders = ts.folders_of(
        again, {ts.OUTPUTS_VARIABLE: str(filled.folders.outputs)}
    )
    store = ts.InstitutionStore(again)
    try:
        latest = backup.make_backup(store, filled.maker, folders)

        assert backup.note_backups_with_no_line(store, folders) == [
            first.name,
            second.name,
        ]
        line = backup.last_backup(store)
        assert line is not None
        assert line.carries["folder"] == latest.name
    finally:
        store.close()


def test_a_folder_named_like_a_backup_whose_manifest_does_not_read_is_passed_over(
    named: Named,
) -> None:
    with named.store.read() as read:
        institution = read.institution().id
    assert named.folders.outputs is not None
    odd = named.folders.outputs / f"backup-unfinished-{institution}"
    odd.mkdir()
    (odd / backup.MANIFEST).write_text("not a manifest", encoding="utf-8")

    assert backup.note_backups_with_no_line(named.store, named.folders) == []
    assert backup.last_backup(named.store) is None


def test_a_whole_backup_with_no_line_gets_its_line_from_the_application(
    filled: Named, tmp_path: Path
) -> None:
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    empty = tmp_path / "again"
    empty.mkdir()
    manifest = backup.put_backup_back(made, empty)
    folders = ts.folders_of(
        empty, {ts.OUTPUTS_VARIABLE: str(filled.folders.outputs)}
    )
    again = ts.InstitutionStore(empty)
    try:
        assert backup.last_backup(again) is None

        assert backup.note_backups_with_no_line(again, folders) == [made.name]
        assert backup.note_backups_with_no_line(again, folders) == []

        line = backup.last_backup(again)
        assert line is not None
        assert (line.maker, line.carries["backup"]) == (
            ts.APPLICATION,
            manifest.backup,
        )
    finally:
        again.close()


def test_saves_made_while_a_backup_is_made_are_kept_and_the_backup_holds_one_moment(
    filled: Named,
) -> None:
    saved: list[str] = []

    def saving() -> None:
        for n in range(40):
            doors.add(
                filled.store,
                filled.maker,
                filled.folders,
                [ts.Farm(name=f"F{n}")],
            )
            saved.append(f"F{n}")

    saver = threading.Thread(target=saving)
    saver.start()
    made = backup.make_backup(filled.store, filled.maker, filled.folders)
    saver.join()

    with (
        ts.checked_copy(made / backup.DATABASE) as copied,
        filled.store.read() as now,
    ):
        held = [farm.name for farm in copied.every(ts.Farm)]
        assert [farm.name for farm in now.every(ts.Farm)] == ["North", *saved]
    assert held == ["North", *saved[: len(held) - 1]]
    assert len(saved) == 40


def test_the_store_is_written_out_as_a_file_of_json_lines_for_each_kind_and_history(
    filled: Named, tmp_path: Path
) -> None:
    (farm,) = [r for r in filled.add(ts.Farm(name="Gone"))]
    with filled.store.read() as read:
        listed = read.removal_list(ts.thing_of(farm))
    doors.remove(filled.store, filled.maker, listed, None)
    out = tmp_path / "out"

    written = backup.write_out(filled.store, out)

    assert {path.name for path in written} == {
        *(f"{kind}.jsonl" for kind in ts.RECORDS),
        "history.jsonl",
    }
    farms = [
        json.loads(line)
        for line in (out / "farm.jsonl").read_text().splitlines()
    ]
    assert [one["name"] for one in farms] == ["North", "Gone"]
    lines = (out / "history.jsonl").read_text().splitlines()
    assert len(lines) == len(filled.lines())
    with pytest.raises(FileExistsError):
        backup.write_out(filled.store, out)
