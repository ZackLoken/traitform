"""Act on the institution's store through its doors, from a console.

The institution's folder is the one ``TRAITFORM_WORKSPACE`` names, and the outside folders and the
outputs' folder those their settings name. A command that changes a record is told who makes it
by ``--person``, a name or an id, and refuses a name two people share. Records go in as a JSON
file: a list of objects, each with its ``kind``, for ``add`` and ``set-tiers``, and one object for
``edit``. What a command answers is printed as JSON.

    traitform institution make-program <empty|small|large|trouble> <folder>
    traitform institution name <name> --lengths <unit> --areas <unit> --positions <authority:code>
        --person <name>
    traitform institution people
    traitform institution add|edit|set-tiers <file> --person <person>
    traitform institution remove <kind> <id> --person <person> [--reason <why>]
    traitform institution put-back <removal id> --person <person>
    traitform institution counts [<file of picks>]
    traitform institution problems
    traitform institution files [<path>]
    traitform institution write-out <folder>
    traitform institution backup --person <person>
    traitform institution put-backup-back <backup folder>
    traitform institution size
    traitform institution source
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import TYPE_CHECKING, get_args

from pydantic import TypeAdapter, ValidationError
from pydantic_core import to_json

import traitform_store as ts
from traitform_mcp import source
from traitform_mcp.institution import backup, doors, files, problems, programs
from traitform_mcp.workspace import workspace_from_environment

if TYPE_CHECKING:
    from collections.abc import Callable

_PICKS: TypeAdapter[list[ts.Pick]] = TypeAdapter(list[ts.Pick])


class _RefusedError(Exception):
    """What the console was told cannot be done, in words."""


def _records(file: str) -> list[ts.Record]:
    """Return the records the JSON list in ``file`` holds, each object naming its ``kind``."""
    listed = json.loads(Path(file).read_text(encoding="utf-8"))
    if isinstance(listed, dict):
        listed = [listed]
    return [ts.RECORDS[one.pop("kind")].model_validate(one) for one in listed]


def _maker(store: ts.InstitutionStore, said: str) -> ts.Maker:
    """Return the person ``said`` names, by id or by a name no one else has, as a maker."""
    with store.read() as reading:
        people = reading.every(ts.Person)
    found = [person for person in people if said in (person.id, person.name)]
    if not found:
        raise _RefusedError(f"no person is named or has the id {said!r}")
    if len(found) > 1:
        raise _RefusedError(
            f"{len(found)} people are named {said!r}; give one's id: "
            + ", ".join(person.id for person in found)
        )
    return ts.Maker.a_person(found[0].id)


def _run(args: argparse.Namespace) -> object:
    """Do what ``args`` asks, and return its answer."""
    command = args.command
    if command == "make-program":
        programs.make_program(
            args.program, Path(args.folder).resolve()
        ).close()
        return programs.environment(args.program, Path(args.folder).resolve())
    folder = workspace_from_environment()
    folders = ts.folders_of(folder, os.environ)
    if command == "name":
        authority, _, code = args.positions.partition(":")
        doors.name_institution(
            folder,
            ts.Institution(
                name=args.name,
                shows_lengths_in=args.lengths,
                shows_areas_in=args.areas,
                shows_positions_in=ts.CoordinateSystem(
                    authority=authority, code=code
                ),
            ),
            ts.Person(name=args.person, active=True),
        ).close()
        return ts.institution_database(folder)
    if command == "put-backup-back":
        return backup.put_backup_back(Path(args.backup).resolve(), folder)
    if command == "files":
        return files.list_folder(folders, args.path)
    store = ts.InstitutionStore(folder)
    try:
        reads: dict[str, Callable[[], object]] = {
            "people": lambda: doors.active_people(store),
            "counts": lambda: _counts(store, args),
            "problems": lambda: problems.look(store, folders, problems.KINDS),
            "write-out": lambda: backup.write_out(
                store, Path(args.out).resolve()
            ),
            "size": lambda: {
                "store": files.store_size(folder),
                "last backup": backup.last_backup(store),
            },
            "source": lambda: source.loaded_source(),
        }
        if command in reads:
            return reads[command]()
        maker = _maker(store, args.person)
        if command == "add":
            return doors.add(store, maker, folders, _records(args.file))
        if command == "edit":
            (record,) = _records(args.file)
            return doors.edit(store, maker, folders, record)
        if command == "set-tiers":
            records = _records(args.file)
            rights = [
                r
                for r in records
                if isinstance(r, ts.Person | ts.Tier | ts.Assignment)
            ]
            if len(rights) < len(records):
                raise _RefusedError(
                    "set-tiers takes people, tiers and assignments alone"
                )
            return doors.set_tiers(store, maker, rights)
        if command == "remove":
            with store.read() as reading:
                listed = reading.removal_list(
                    ts.Thing(kind=args.kind, id=args.id)
                )
            return doors.remove(store, maker, listed, args.reason)
        if command == "put-back":
            return doors.put_back(store, maker, args.removal)
        return backup.make_backup(store, maker, folders)
    finally:
        store.close()


def _counts(
    store: ts.InstitutionStore, args: argparse.Namespace
) -> list[ts.ViewCount]:
    picks = (
        []
        if args.picks is None
        else _PICKS.validate_json(Path(args.picks).read_bytes())
    )
    with store.read() as reading:
        return reading.counts_in_view(picks)


def _parser(prog: str | None) -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog=prog,
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    commands = parser.add_subparsers(dest="command", required=True)

    def command(name: str, *, person: bool = False) -> argparse.ArgumentParser:
        one = commands.add_parser(name)
        if person:
            one.add_argument(
                "--person", required=True, help="who makes it: a name or an id"
            )
        return one

    made = command("make-program")
    made.add_argument("program", choices=get_args(programs.Program))
    made.add_argument("folder", help="a new folder for the program")
    named = command("name", person=True)
    named.add_argument("name")
    named.add_argument(
        "--lengths", required=True, help="the unit lengths are shown in"
    )
    named.add_argument(
        "--areas", required=True, help="the unit areas are shown in"
    )
    named.add_argument(
        "--positions",
        required=True,
        help="the coordinate system, authority:code",
    )
    for name in ("add", "edit", "set-tiers"):
        command(name, person=True).add_argument(
            "file", help="a JSON file of records"
        )
    removed = command("remove", person=True)
    removed.add_argument("kind", choices=ts.REMOVABLE)
    removed.add_argument("id")
    removed.add_argument("--reason")
    command("put-back", person=True).add_argument("removal")
    command("people")
    command("counts").add_argument(
        "picks", nargs="?", help="a JSON file of picks"
    )
    command("problems")
    command("files").add_argument("path", nargs="?", default=".")
    command("write-out").add_argument("out", help="a new folder for the files")
    command("backup", person=True)
    command("put-backup-back").add_argument(
        "backup", help="the backup's folder"
    )
    command("size")
    command("source")
    return parser


def main(argv: list[str] | None = None, *, prog: str | None = None) -> int:
    """Run the command ``argv`` names, print its answer, and return 0, or 1 when it is refused."""
    args = _parser(prog).parse_args(argv)
    try:
        answer = _run(args)
    except (
        _RefusedError,
        ts.StoreError,
        backup.BackupRefusedError,
        source.SourceUnknownError,
        ValidationError,
        OSError,
        ValueError,
    ) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    print(to_json(answer, indent=2).decode())
    return 0


if __name__ == "__main__":
    sys.exit(main())
