"""A backup of the institution's folder, read back whole and put back; the store written out.

A backup is one folder in the outputs' folder: the database, as one file at one moment, every
file Files shows under ``files/``, and a manifest of each file's size and sha256 and of the code's
commit. It is written under a name that says it is not done, read back, and then named.
A folder still named not done, which a stop left behind, stays as it is.
"""

from __future__ import annotations

import hashlib
import os
import shutil
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from pydantic import BaseModel, ConfigDict, ValidationError

import traitform_store as ts
from traitform_mcp import source
from traitform_mcp.institution.doors import door
from traitform_mcp.institution.files import shown, shown_files, store_size

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path

BACKUP_MADE = "backup made"
"""The event of History that says a backup was made and read back whole."""

BACKUP_PUT_BACK = "backup put back"
"""The event of History that says a backup was put back into an empty folder."""

MANIFEST = "manifest.json"
DATABASE = "institution.db"
FILES = "files"
NOT_DONE = ".not-done"
"""What a backup's folder's name ends in until it is read back whole."""

_CHUNK = 1024 * 1024

_NOT_IN_A_NAME = str.maketrans("", "", "-:.")
"""What a backup's folder's name leaves out of the time it was made."""


class BackupRefusedError(Exception):
    """A backup could not be made, read back or put back, for the reason its message gives."""


class BackedUpFile(BaseModel):
    """A file of a backup: its path in it, its size and its sha256."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    path: ts.FilePath
    size: int
    sha256: ts.Sha256


class Manifest(BaseModel):
    """What a backup holds: its id, its institution, when it was made, the code and every file.

    ``files`` are those of the institution's folder, each by its path there.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    backup: ts.Id
    institution: ts.Id
    made: str
    repository: str | None
    commit: str
    changes: ts.Sha256 | None
    database: BackedUpFile
    files: tuple[BackedUpFile, ...]


def _copied(origin: Path, copy: Path, path: str) -> BackedUpFile:
    """Copy ``origin`` to the new file ``copy``, flushed, and return it as ``path`` with its sum."""
    copy.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    size = 0
    with origin.open("rb") as read, copy.open("xb") as written:
        while chunk := read.read(_CHUNK):
            digest.update(chunk)
            size += len(chunk)
            written.write(chunk)
        written.flush()
        os.fsync(written.fileno())
    return BackedUpFile(path=path, size=size, sha256=digest.hexdigest())


def _summed(file: Path, path: str) -> BackedUpFile:
    """Return the file ``file`` as ``path``, with its size and its sha256."""
    with file.open("rb") as read:
        digest = hashlib.file_digest(read, "sha256")
    return BackedUpFile(
        path=path, size=file.stat().st_size, sha256=digest.hexdigest()
    )


def _folders_under(folder: Path) -> Iterator[Path]:
    """Yield ``folder`` and every folder under it, the deepest first."""
    for current, _, _ in os.walk(folder, topdown=False):
        yield folder / os.path.relpath(current, folder)


def _flush_folders(folder: Path) -> None:
    for each in _folders_under(folder):
        ts.fsync_directory(each)


def next_backup_size(folder: Path) -> int:
    """Return about how many bytes a backup of the institution's folder ``folder`` would copy."""
    return store_size(folder) + sum(
        (folder / path).stat().st_size for path in shown_files(folder)
    )


def _files_on_disk(backup: Path) -> set[str]:
    """Return the path of every file under ``backup``, relative to it."""
    return {
        (path.relative_to(backup)).as_posix()
        for path in backup.rglob("*")
        if not path.is_dir()
    }


def read_back(backup: Path) -> Manifest:
    """Read the backup in the folder ``backup`` back whole, and return its manifest.

    The files there are the manifest's and no others, each with its size and sum; the database
    opens, writing nothing, with its tables, its references and its own check whole; and each file
    an item names in the institution's folder is in the manifest with the sum its record holds.
    Refuses (``BackupRefusedError``) a backup that fails any of it, naming what failed.
    """
    try:
        manifest = Manifest.model_validate_json(
            (backup / MANIFEST).read_bytes()
        )
    except (OSError, ValidationError) as exc:
        raise BackupRefusedError(
            f"the manifest of {backup} does not read: {exc}"
        ) from exc
    listed = {f"{FILES}/{file.path}": file for file in manifest.files}
    listed[DATABASE] = manifest.database
    on_disk = _files_on_disk(backup) - {MANIFEST}
    for path in sorted(on_disk - set(listed)):
        raise BackupRefusedError(
            f"{backup} holds {path}, which its manifest does not list"
        )
    for path in sorted(set(listed) - on_disk):
        raise BackupRefusedError(
            f"{backup} lacks {path}, which its manifest lists"
        )
    for path, file in sorted(listed.items()):
        if _summed(backup / path, file.path) != file:
            raise BackupRefusedError(
                f"{path} in {backup} is not the file its manifest lists"
            )
    copies = backup / FILES
    by_file = {
        (copies / file.path).resolve(): file.sha256 for file in manifest.files
    }
    in_backup = ts.folders_of(copies, {})
    try:
        with ts.checked_copy(backup / DATABASE) as reading:
            if reading.institution().id != manifest.institution:
                raise BackupRefusedError(
                    f"the database of {backup} is of another institution than its manifest"
                )
            datasets = {
                dataset.id: dataset.place
                for dataset in reading.every(ts.Dataset)
                if dataset.place.root == ts.INSTITUTION_ROOT
            }
            for item in reading.every(ts.Item):
                if item.dataset not in datasets:
                    continue
                place = datasets[item.dataset]
                for named in item.files:
                    try:
                        found = by_file.get(
                            ts.located(in_backup, place, named.path)
                        )
                    except ts.PlaceRefusedError:
                        found = None
                    if found != named.sha256:
                        raise BackupRefusedError(
                            f"the file {named.path} of {place} an item names is not in the "
                            "backup with the sum its record holds: it went or changed"
                        )
    except ts.DatabaseRefusedError as exc:
        raise BackupRefusedError(
            f"the database of {backup} is not whole: {exc}"
        ) from exc
    return manifest


@door(tier_lists=False)
def note_backup(write: ts.Writing, manifest: Manifest, folder: str) -> None:
    """Say in History that the backup ``manifest`` states was made, in the folder ``folder``."""
    write.event(
        BACKUP_MADE,
        carries={
            "backup": manifest.backup,
            "folder": folder,
            "made": manifest.made,
        },
    )


def _refuse_maker(store: ts.InstitutionStore, maker: ts.Maker) -> None:
    """Refuse what the store refuses of ``maker`` writing a backup's line, changing nothing."""
    with store.write(maker, note_backup.__name__):
        pass


def make_backup(
    store: ts.InstitutionStore, maker: ts.Maker, folders: ts.ComputerFolders
) -> Path:
    """Make a backup of the institution's folder in the outputs' folder, and return its folder.

    People may work meanwhile. Its line of History is ``maker``'s, and no tier is asked. Refuses,
    before anything is copied, a maker the store refuses (``NotAllowedError``, ``NotFoundError``),
    where no outputs' folder is set up or there (``BackupRefusedError``), and code whose commit
    cannot be stated (``SourceUnknownError``); and (``BackupRefusedError``) a backup that does not
    read back whole, which is left under its name that says it is not done.
    """
    outputs = folders.outputs
    if outputs is None:
        raise BackupRefusedError(
            f"no folder for backups is set up: name one in {ts.OUTPUTS_VARIABLE}"
        )
    if not outputs.is_dir():
        raise BackupRefusedError(
            f"the folder for backups, {outputs}, is not there"
        )
    _refuse_maker(store, maker)
    loaded = source.loaded_source()
    with store.read() as reading:
        institution = reading.institution().id
    made = ts.time_text(datetime.now(UTC))
    name = f"backup-{made.translate(_NOT_IN_A_NAME)}-{institution}"
    building = outputs / f"{name}{NOT_DONE}"
    building.mkdir()
    store.copy_to(building / DATABASE)
    folder = folders.institution.resolve()
    copied = tuple(
        _copied(folder / path, building / FILES / path, path)
        for path in shown_files(folder)
    )
    manifest = Manifest(
        backup=ts.new_id(),
        institution=institution,
        made=made,
        repository=loaded.repository,
        commit=loaded.commit,
        changes=loaded.changes,
        database=_summed(building / DATABASE, DATABASE),
        files=copied,
    )
    written = building / MANIFEST
    with written.open("x", encoding="utf-8", newline="\n") as handle:
        handle.write(manifest.model_dump_json(indent=2) + "\n")
        handle.flush()
        os.fsync(handle.fileno())
    read_back(building)
    _flush_folders(building)
    final = outputs / name
    ts.retry_while_denied(
        lambda: building.rename(final), ts.DEFAULT_LOCK_TIMEOUT_S
    )
    ts.fsync_directory(outputs)
    note_backup(store, maker, manifest, name)
    return final


def note_backups_with_no_line(
    store: ts.InstitutionStore, folders: ts.ComputerFolders
) -> list[str]:
    """Say in History, as the application, each backup of the outputs' folder no line names.

    Return the names of the folders it said so of. A backup takes its folder's name once it has
    read back whole, so each such is whole; a folder of such a name whose manifest does not read
    is passed over.
    """
    outputs = folders.outputs
    if outputs is None or not outputs.is_dir():
        return []
    with store.read() as reading:
        institution = reading.institution().id
        noted = {
            line.carries["backup"]
            for line in every_line(reading, [BACKUP_MADE])
            if isinstance(line, ts.Event)
        }
    said = []
    for backup in sorted(outputs.glob(f"backup-*-{institution}")):
        try:
            manifest = Manifest.model_validate_json(
                (backup / MANIFEST).read_bytes()
            )
        except (OSError, ValidationError):
            continue
        if manifest.backup not in noted:
            note_backup(store, ts.APPLICATION, manifest, backup.name)
            said.append(backup.name)
    return said


def last_backup(store: ts.InstitutionStore) -> ts.Event | None:
    """Return the line of History of the backup made latest, or nothing where none was.

    The latest is by the time its manifest states, whatever order the lines were written in.
    """
    with store.read() as reading:
        lines = [
            line
            for line in every_line(reading, [BACKUP_MADE])
            if isinstance(line, ts.Event)
        ]
    return max(lines, key=lambda line: str(line.carries["made"]), default=None)


def _there(folder: Path) -> list[Path]:
    """Return what lies in ``folder`` that Files would list, the database's files, and any link."""
    database = ts.institution_database(folder).name
    own = {
        file
        for file in ts.store_files(folder)
        if file.name.startswith(database)
    }
    return sorted(
        path
        for path in folder.iterdir()
        if path in own
        or path.is_symlink()
        or path.is_junction()
        or shown(folder, path.name)
    )


def _cleared(path: Path) -> None:
    """Take away ``path``, a link as itself and never what it leads to."""
    if path.is_junction():
        os.rmdir(path)
    elif path.is_dir() and not path.is_symlink():
        shutil.rmtree(path)
    else:
        path.unlink()


def put_backup_back(backup: Path, folder: Path) -> Manifest:
    """Put the backup in the folder ``backup`` back into the institution's folder ``folder``.

    The application is not running over ``folder``, which holds no database, no link and nothing
    Files would list, or holds the mark of a putting back that stopped too, whose leavings of those
    are all cleared first. The backup is read back whole before anything is written; then
    the mark is written, the files copied, none through a link, and their sums read back from
    ``folder``, the database put back with the line of History that says so, and the mark taken
    away. Refuses (``AlreadyRunningError``) a folder held, and (``BackupRefusedError``) one that is
    not there or holds anything else, and a backup that does not read back whole, writing nothing.
    """
    if not folder.is_dir():
        raise BackupRefusedError(f"the folder {folder} is not there")
    folder = folder.resolve()
    with ts.application_lock(folder):
        mark = ts.putting_back_mark(folder)
        there = _there(folder)
        if mark.exists():
            for path in there:
                _cleared(path)
        elif there:
            raise BackupRefusedError(
                f"{folder} is not empty: it holds "
                + ", ".join(path.name for path in there)
            )
        manifest = read_back(backup)
        with mark.open("w") as handle:
            handle.flush()
            os.fsync(handle.fileno())
        ts.fsync_directory(folder)
        into = ts.folders_of(folder, {})
        whole = ts.Place(root=ts.INSTITUTION_ROOT, path=".")
        for file in manifest.files:
            copy = ts.located(into, whole, file.path)
            _copied(backup / FILES / file.path, copy, file.path)
            if _summed(copy, file.path) != file:
                raise BackupRefusedError(
                    f"{file.path} was not copied whole from {backup}; put the backup back again"
                )
        _flush_folders(folder)
        ts.put_copy_back(
            backup / DATABASE,
            folder,
            event=BACKUP_PUT_BACK,
            carries={"backup": manifest.backup},
        )
        mark.unlink()
        ts.fsync_directory(folder)
    return manifest


def every_line(
    reading: ts.Reading, events: list[str] | None
) -> Iterator[ts.Change | ts.Event]:
    """Yield every line of History, or those of ``events``, oldest first."""
    after = 0
    while True:
        page = reading.history(limit=1000, events=events, after=after)
        if not page.lines:
            return
        yield from page.lines
        after = page.lines[-1].id


def write_out(store: ts.InstitutionStore, out: Path) -> list[Path]:
    """Write every record of the store, by kind, and History as files of JSON lines in ``out``.

    ``out`` is a new folder, and nothing reads the files back. Each record, removed or not, is a
    line of ``<kind>.jsonl``, and each line of History one of ``history.jsonl``, at one moment of
    the store. Returns the files written. Refuses (``FileExistsError``) an ``out`` that is there.
    """
    out.mkdir(parents=True)
    written = []
    with store.read() as reading:
        for kind, model in ts.RECORDS.items():
            file = out / f"{kind}.jsonl"
            with file.open("w", encoding="utf-8", newline="\n") as handle:
                for record in reading.every(model):
                    handle.write(record.model_dump_json() + "\n")
            written.append(file)
        file = out / "history.jsonl"
        with file.open("w", encoding="utf-8", newline="\n") as handle:
            for line in every_line(reading, None):
                handle.write(line.model_dump_json() + "\n")
        written.append(file)
    return written
