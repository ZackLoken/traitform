"""tools/cold_walkthrough.py's scripted person: how it reads a row, makes a program and rules.

The walk's browser is not started here; each test reads a piece the walk is made of, and its
moves inside one window are made in a frame that answers as the browser server does
(:class:`_Frame`). The test of kept windows runs on Windows alone, where the walk can stop the
servers it starts.
"""

from __future__ import annotations

import asyncio
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pytest
from mcp.types import CallToolResult, TextContent
from traitform_mcp.workspace import WORKSPACE_VARIABLE

from tests._scratch_server_fixtures import ON_WINDOWS
from tools import cold_walkthrough, serve_capture_app
from tools.cold_walkthrough import (
    FILES,
    NOTIFICATIONS,
    OVERVIEW,
    Design,
    Row,
    Seat,
    Verdict,
    Window,
)

OVERVIEW_IN_ROW = '.thin nav button:text-is("Overview")'
INSTITUTION = '.top [aria-label="Institution"]'
FILES_IN_MENU = '[role=menu] [role=menuitem]:has-text("Files")'
FIRST_STEP = "nav.steps .chip >> nth=0"
PANES_BUTTON = '[data-command="Notifications"]'
"""What the walk presses to move inside a window, as the window's own page holds them."""

FILE_NAMES = ".file-list button.row span.grow"
STEPS = "nav.steps .chip"
"""What the walk reads the names Files shows by: each row's name, and each step of its folder."""


@dataclass
class _Frame:
    """The window's frame with no browser, answering as the pinned browser server answers.

    It holds the page in view, the folder and the file Files is at, and whether a menu, a
    dialog and the Notifications pane stand open. ``home`` is the institution's folder, whose
    folders and files Files lists, and ``stuck`` says Escape leaves the dialog open. ``did``
    keeps each address, key and press the walk gave it, in order. ``shown`` holds, by view, what
    the page's script answers of the texts in sight.
    """

    home: Path
    page: str = OVERVIEW
    folder: str = "."
    file: str | None = None
    menu: bool = False
    dialog: bool = False
    pane: bool = False
    stuck: bool = False
    did: list[str] = field(default_factory=list)
    shown: dict[str, list[list[object]]] = field(default_factory=dict)

    async def call_tool(
        self, tool: str, args: dict[str, Any]
    ) -> CallToolResult:
        """Answer one call of the browser server's ``tool``, a press of nothing as its error."""
        said: object = None
        there = True
        if tool == "browser_navigate":
            self.did.append(f"go {args['url']}")
        elif tool == "browser_press_key":
            self.did.append(args["key"])
            self.menu, self.dialog = False, self.dialog and self.stuck
        elif tool == "browser_click":
            pressed = args["target"].removesuffix(" >> visible=true >> nth=0")
            self.did.append(pressed)
            there = self._press(pressed)
        else:
            said = self._read(args["function"])
        text = (
            f"### Result\n{json.dumps(said)}\n### Ran Playwright code"
            if there
            else "### Error\nno element is there to press"
        )
        return CallToolResult(
            content=[TextContent(type="text", text=text)], is_error=not there
        )

    def _press(self, pressed: str) -> bool:
        """Do what a press of ``pressed`` does, and answer whether the frame holds it."""
        rows = (
            {
                cold_walkthrough.file_row(x.name): x
                for x in Path(self.home, self.folder).iterdir()
            }
            if self.page == FILES
            else {}
        )
        if pressed == OVERVIEW_IN_ROW:
            self.page = OVERVIEW
        elif pressed == INSTITUTION:
            self.menu = True
        elif pressed == FILES_IN_MENU and self.menu:
            self.page, self.menu = FILES, False
        elif pressed == FIRST_STEP and self.page == FILES:
            self.folder, self.file = ".", None
        elif pressed == PANES_BUTTON:
            self.pane = not self.pane
        elif pressed in rows:
            path = rows[pressed].relative_to(self.home).as_posix()
            if rows[pressed].is_dir():
                self.folder, self.file = path, None
            else:
                self.file = path
        else:
            return False
        return True

    def _read(self, function: str) -> object:
        """Answer the walk's script ``function`` from what the frame holds."""
        opened = {
            "[role=menu]": self.menu,
            "[role=dialog]": self.dialog,
            "[data-pane=notifications]": self.pane,
        }
        answers = {
            cold_walkthrough._BOXES: lambda found: (
                [[0, 0, 1, 1]] if opened[found] else []
            ),
            cold_walkthrough._READY: lambda _: True,
            cold_walkthrough._PAGE_HERE: lambda: self.page,
            cold_walkthrough._INSIDE_FILES: lambda: (
                self.folder != "." or self.file is not None
            ),
            cold_walkthrough._SHOWN: lambda: self.shown.get(
                NOTIFICATIONS if self.pane else self.page, []
            ),
            cold_walkthrough._TEXTS: self._listed,
        }
        for script, answer in answers.items():
            head = f"() => ({script})("
            if function.startswith(head):
                return answer(*json.loads(f"[{function[len(head) : -1]}]"))
        raise AssertionError(f"the frame has no answer to {function}")

    def _listed(self, found: str) -> list[str]:
        """Answer the names ``found`` finds: Files' rows or the steps of its folder."""
        if self.page != FILES:
            return []
        if found == FILE_NAMES:
            return sorted(
                x.name for x in Path(self.home, self.folder).iterdir()
            )
        if found == STEPS:
            return [self.home.name, *Path(self.folder).parts]
        raise AssertionError(f"the frame holds nothing {found} finds")


def _seat(
    frame: _Frame,
    program: str,
    folder: Path,
    settings: dict[str, str] | None = None,
) -> Seat:
    """Return the seat of ``program`` at a window over ``frame``.

    The program was made in ``folder``, with ``settings`` where the console printed some.
    """
    return Seat(
        Window(frame, "framed"),
        program,
        1600,
        "http://127.0.0.1:1/",
        folder,
        _design({}),
        settings or {},
    )


def _row(part: str, state: str, program: str, says: str) -> Row:
    """Return a row of program.yaml on Files, saying ``says`` in ``program``."""
    return Row(
        part, state, program, "home/files", says, None, None, None, None
    )


def _design(
    tasks: dict[int, int],
    rows: tuple[Row, ...] = (),
    *,
    shows_for: dict[str, str] | None = None,
    not_offered: dict[int, tuple[frozenset[str], str]] | None = None,
    seen: dict[str, frozenset[str]] | None = None,
    links: tuple[tuple[str, str, str], ...] = (),
    kinds: frozenset[str] = frozenset(),
) -> Design:
    """Return a design of build B1 with ``tasks``, ``rows`` and what is given, and no lines."""
    return Design(
        build="B1",
        pages=("home/overview", "home/files", "notifications"),
        tasks=tasks,
        waiting=frozenset(),
        rows=rows,
        lines={},
        built_in={
            "home/overview": "B1",
            "home/files": "B1",
            "notifications": "B1",
            "home/images": "B2",
            "agent": "B3",
        },
        named={
            "Overview": "home/overview",
            "Files": "home/files",
            "Images": "home/images",
            "Notifications": "notifications",
        },
        places={"Home": ("Overview", "Images"), "Labeling": ("Canvas",)},
        folder=Path("design"),
        shows_for=shows_for or {},
        not_offered=not_offered or {},
        seen=seen or {},
        links=links,
        kinds=kinds,
    )


def _verdict(
    kind: str, program: str, name: str, wrong: str | None = None, **more: str
) -> Verdict:
    """Return one window's verdict at 1600 pixels."""
    return Verdict(kind, program, 1600, name, wrong, **more)


def _said(verdicts: list[Verdict]) -> dict[str, str | None]:
    """Return each line's verdict by its name."""
    return {x.name: x.wrong for x in verdicts}


def test_a_count_and_a_day_written_as_the_window_writes_them_match_a_rows_words() -> (
    None
):
    assert re.fullmatch(
        cold_walkthrough.pattern("{n} problems"), "1,204 problems"
    )
    assert re.fullmatch(
        cold_walkthrough.pattern("Resolved {date}"),
        "Resolved 18 December 2026",
    )
    assert not re.fullmatch(
        cold_walkthrough.pattern("Resolved {date}"), "Resolved today"
    )
    assert not re.fullmatch(cold_walkthrough.pattern("{n} new"), "new")


def test_a_rows_words_match_as_whole_words_so_one_problem_is_not_found_in_two() -> (
    None
):
    one = cold_walkthrough.pattern("{n} problem")

    assert re.search(one, "Notifications 1 problem")
    assert not re.search(one, "Notifications 2 problems")
    assert not re.search(cold_walkthrough.pattern("{n} new"), "3 newer")


def test_a_parts_name_is_found_alone_and_in_the_plural_and_not_inside_a_word() -> (
    None
):
    assert cold_walkthrough.named("Year").search("3 years")
    assert cold_walkthrough.named("Family").search("58 families")
    assert not cold_walkthrough.named("Year").search("yearly")


def test_the_first_run_is_an_empty_folder_and_a_made_program_names_its_institution(
    tmp_path: Path,
) -> None:
    assert cold_walkthrough.make_program("first", tmp_path / "first") == {}
    assert list((tmp_path / "first").iterdir()) == []

    settings = cold_walkthrough.make_program("empty", tmp_path / "empty")

    assert (
        Path(settings[WORKSPACE_VARIABLE]).resolve()
        == (tmp_path / "empty" / "institution").resolve()
    )


def test_a_task_done_in_one_program_holds_and_one_done_in_none_fails() -> None:
    design = _design({27: 1, 45: 2})
    found = [
        _verdict("task", "small", "task 27", how="done in 1 of 1"),
        _verdict("task", "empty", "task 45", how="stopped: no orchard yet"),
        _verdict("task", "large", "task 45", "Files did not open"),
    ]

    said = _said(cold_walkthrough.over_all(design, found))

    assert said["R65"] == "not done in any program: task 45"


def test_none_and_not_found_saying_alike_fail_and_saying_apart_hold() -> None:
    alike = (
        _row("File", "none", "empty", "No files yet"),
        _row("File", "not_found", "trouble", "No files yet"),
    )
    apart = (
        _row("File", "none", "empty", "No files yet"),
        _row("File", "not_found", "trouble", "File not found"),
    )
    found = [
        _verdict("row", "empty", "File/none"),
        _verdict("row", "trouble", "File/not_found"),
    ]

    said_alike = _said(cold_walkthrough.over_all(_design({}, alike), found))
    said_apart = _said(cold_walkthrough.over_all(_design({}, apart), found))

    assert said_alike["R83"] == "none and not found are not told apart: File"
    assert said_apart["R83"] is None
    assert said_apart["R81"] is None


def test_a_row_walked_in_no_program_fails_its_line() -> None:
    rows = (_row("File", "many", "large", "{n} files"),)

    said = _said(cold_walkthrough.over_all(_design({}, rows), []))

    assert said["R81"] == "walked in no program: File/many"


def test_a_row_the_made_program_cannot_show_fails_its_line_as_not_reached() -> (
    None
):
    rows = (_row("File", "many", "large", "{n} files"),)
    found = [
        _verdict(
            "row",
            "large",
            "File/many",
            unreached="the made program holds no folder with more than one file",
        )
    ]

    said = _said(cold_walkthrough.over_all(_design({}, rows), found))

    assert said["R81"] == "not reached: File/many"


def _keep(
    out: Path,
    build: str,
    found: list[Verdict],
    more: tuple[str, ...] = (),
    names: tuple[str, ...] = (),
) -> None:
    """Keep one window's walk of ``build`` under ``out``, as the walk keeps it.

    Files holds its own link and a control named by each of ``more``, and the program's own
    names are ``names``.
    """
    kept = out / "seats" / "small-1600.json"
    kept.parent.mkdir(parents=True)
    kept.write_text(
        json.dumps(
            {
                "build": build,
                "found": [x.__dict__ for x in found],
                "views": {
                    "home/files": [
                        {"name": "Files", "did": "led to home/files"},
                        *({"name": x, "did": "acted"} for x in more),
                    ]
                },
                "names": list(names),
            }
        ),
        encoding="utf-8",
    )


def _keep_mockup(
    out: Path, more: tuple[str, ...], names: tuple[str, ...] = ()
) -> list[dict[str, str]]:
    """Keep one count of the mockup's Files under ``out``, and return its controls.

    Files holds its own link and a control named by each of ``more``, and the mockup's
    program's own names are ``names``.
    """
    controls = [
        {"name": "Files", "did": "led to home/files", "to": ""},
        *({"name": x, "did": "acted", "to": ""} for x in more),
    ]
    kept = out / "seats" / "small-1600.json"
    kept.parent.mkdir(parents=True)
    kept.write_text(
        json.dumps({"names": list(names), "views": {"home/files": controls}}),
        encoding="utf-8",
    )
    return controls


@ON_WINDOWS
def test_a_kept_window_of_the_build_is_read_again_and_one_of_another_build_is_refused(
    tmp_path: Path,
) -> None:
    same, other = tmp_path / "same", tmp_path / "other"
    _keep(same, "B1", [_verdict("row", "small", "File/one")])
    _keep(other, "B2", [_verdict("row", "small", "File/one")])

    assert (
        cold_walkthrough.walk_build(_design({}), same, (), (1600,), 18800) == 0
    )
    walked = json.loads((same / "walk.json").read_text(encoding="utf-8"))
    with pytest.raises(SystemExit, match="is a walk of B2"):
        cold_walkthrough.walk_build(_design({}), other, (), (1600,), 18800)

    assert walked["views"] == {
        "small/1600/home/files": [
            {"name": "Files", "did": "led to home/files"}
        ]
    }
    by_name = {x["name"]: x for x in walked["found"]}
    assert by_name["File/one"]["wrong"] is None
    assert by_name["R81"]["unreached"] == "4 windows are not walked yet"


def _compared(walked: Path, counted: Path) -> int:
    """Compare the mockup's count kept under ``counted`` with the walk kept under ``walked``."""
    cold_walkthrough.walk_build(_design({}), walked, (), (1600,), 18800)
    return cold_walkthrough.count_mockup(
        "http://127.0.0.1:1/",
        walked / "walk.json",
        counted,
        ("small",),
        (1600,),
    )


@ON_WINDOWS
def test_a_kept_mockup_count_is_compared_with_the_walk_without_a_browser(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    walked, counted = tmp_path / "walked", tmp_path / "counted"
    _keep(walked, "B1", [_verdict("row", "small", "File/one")])
    controls = _keep_mockup(counted, ("Import",))

    assert _compared(walked, counted) == 0
    printed = capsys.readouterr().out

    assert "differs: 1 controls in the window, 2 in the mockup" in printed
    assert "only in the mockup: Import" in printed
    assert "differs: 1 links" not in printed
    assert json.loads(
        (counted / "mockup.json").read_text(encoding="utf-8")
    ) == {"small/1600/home/files": controls}


@ON_WINDOWS
def test_what_two_programs_name_date_and_count_is_no_difference_and_one_more_control_is(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    walked, counted = tmp_path / "walked", tmp_path / "counted"
    _keep(
        walked,
        "B1",
        [],
        ("North Farm 1,204", "run-1 Edited 30 December 2026"),
        ("North Farm", "run-1"),
    )
    _keep_mockup(
        counted,
        ("Hill Farm 87", "Low Farm 3", "trial-7 Edited 2 March 2025"),
        ("Hill Farm", "Low Farm", "trial-7"),
    )

    assert _compared(walked, counted) == 0
    printed = capsys.readouterr().out

    assert "differs: 3 controls in the window, 4 in the mockup" in printed
    assert "only in the mockup: {name} {n}\n" in printed
    assert "only in the window" not in printed
    assert "Farm" not in printed


def test_a_controls_name_is_written_without_its_programs_names_days_and_counts() -> (
    None
):
    names = {"North Farm", "run-1"}

    def written(name: str) -> str:
        return cold_walkthrough.without_its_own(name, names)

    assert written("North Farm 1,204") == "{name} {n}"
    assert written("Collapse North Farm") == "Collapse {name}"
    assert written("run-1 Edited 30 December 2026 24 B") == (
        "{name} Edited {date} {n} B"
    )
    assert written("2024") == "{n}"
    assert written("Overview") == "Overview"
    assert written("Northern Farm, B1") == "Northern Farm, B1"


@pytest.fixture(scope="module")
def large(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Return the folder the console made the large program in, once for these tests."""
    folder = tmp_path_factory.mktemp("large")
    cold_walkthrough.make_program("large", folder)
    return folder


def test_the_large_program_holds_many_files_two_of_one_name_and_one_not_shown_and_the_small_none(
    large: Path, tmp_path: Path
) -> None:
    small = tmp_path / "small"
    cold_walkthrough.make_program("small", small)

    assert cold_walkthrough.file_place(large, "many") == ("runs/run-1", None)
    assert cold_walkthrough.file_place(large, "same_name") == (
        "runs/run-1",
        None,
    )
    assert cold_walkthrough.file_place(large, "cannot be shown here") == (
        "runs/run-1",
        "runs/run-1/model.pt",
    )
    for state, why in (
        ("many", "no folder with more than one file"),
        ("same_name", "no name two folders share"),
        ("cannot be shown here", "no file the window cannot show"),
    ):
        with pytest.raises(cold_walkthrough.UnreachedError, match=why):
            cold_walkthrough.file_place(small, state)


def test_the_walk_opens_the_folder_two_logs_share_a_name_in_and_the_file_no_window_shows(
    large: Path,
) -> None:
    frame = _Frame(serve_capture_app.served_workspace(large))
    seat = _seat(frame, "large", large)

    async def led_to(state: str) -> tuple[str, str | None]:
        row = _row("File", state, "large", "")
        await seat.open(row.at)
        await cold_walkthrough._lead_to(seat, row)
        return frame.folder, frame.file

    assert asyncio.run(led_to("same_name")) == ("runs/run-1", None)
    assert {x.parent.name for x in frame.home.glob("runs/*/log.txt")} == {
        "run-1",
        "run-2",
    }
    assert asyncio.run(led_to("cannot be shown here")) == (
        "runs/run-1",
        "runs/run-1/model.pt",
    )
    assert frame.did[-4:] == [
        FIRST_STEP,
        cold_walkthrough.file_row("runs"),
        cold_walkthrough.file_row("run-1"),
        cold_walkthrough.file_row("model.pt"),
    ]


def test_a_named_program_moves_inside_its_window_by_the_row_the_menu_and_the_panes_button(
    tmp_path: Path,
) -> None:
    (tmp_path / "runs").mkdir()
    frame = _Frame(tmp_path, page=FILES, folder="runs")
    seat = _seat(frame, "large", tmp_path)

    scope = asyncio.run(seat.open("notifications"))

    assert scope == "[data-pane=notifications]"
    assert frame.did == [OVERVIEW_IN_ROW, PANES_BUTTON]
    assert (frame.page, frame.pane) == (OVERVIEW, True)

    frame.did.clear()
    asyncio.run(seat.open(FILES))

    assert frame.did == [INSTITUTION, FILES_IN_MENU, FIRST_STEP, PANES_BUTTON]
    assert (frame.page, frame.folder, frame.pane) == (FILES, ".", False)


def test_the_first_run_opens_overview_by_its_address_and_presses_nothing(
    tmp_path: Path,
) -> None:
    frame = _Frame(tmp_path, dialog=True)

    scope = asyncio.run(_seat(frame, "first", tmp_path).open(OVERVIEW))

    assert frame.did == ["go http://127.0.0.1:1/"]
    assert "[role=dialog]" in scope


def test_an_open_menu_is_left_by_escape_and_a_dialog_escape_leaves_open_is_refused(
    tmp_path: Path,
) -> None:
    menu = _Frame(tmp_path, menu=True)
    stuck = _Frame(tmp_path, dialog=True, stuck=True)

    asyncio.run(_seat(menu, "small", tmp_path).open(OVERVIEW))

    assert menu.did == ["Escape"]
    assert not menu.menu
    with pytest.raises(
        cold_walkthrough.WalkError, match=r"Escape leaves \[role=dialog\] open"
    ):
        asyncio.run(_seat(stuck, "small", tmp_path).open(OVERVIEW))


def test_the_windows_not_built_yet_passes_wherever_it_stands_and_other_lacking_words_fail() -> (
    None
):
    not_built = cold_walkthrough.own_words("notBuilt")
    reasons = [
        ["Import", not_built],
        ["Help", not_built],
        ["Search", "Search is not built yet in the window"],
        ["Retry", "Retry when the drive is back."],
    ]

    found = cold_walkthrough.says_it_lacks(
        "home/overview",
        f"Overview\n{not_built}\nThis is not built yet in the window",
        reasons,
    )

    assert found == [
        "home/overview: This is not built yet in the window",
        "Search: Search is not built yet in the window",
    ]


def test_a_date_a_year_a_tally_and_a_names_digits_pass_and_any_other_number_fails() -> (
    None
):
    kinds = frozenset(
        {"Image", "File", "Orchard", "Problem", "Year", "Capture date"}
    )
    names = {"Orchard A", "run-1"}

    def numbers(text: str, counted: bool = False) -> list[str]:
        return cold_walkthrough.unvalidated_numbers(
            text, names, kinds, counted
        )

    assert numbers("Backup made 19 December 2026") == []
    assert numbers("2023 to 2024, 4 years") == []
    assert (
        numbers("5150 images wait on it. 1 problem, 2 problems, 1,204 files")
        == []
    )
    assert numbers("Orchard A, in run-1, holds 3 capture dates") == []
    assert numbers("Validated for Hazelnut, 0.82") == []
    assert numbers("Not validated: 41 nuts counted") == []
    assert numbers("Nut count 41") == ["41"]
    assert numbers("1,252", counted=True) == []
    assert numbers("Notifications, with problems, 1 new") == []
    assert numbers("Orchard A 1,252") == ["1,252"]
    assert numbers("Score 0.82, 12 flowers") == ["0.82", "12"]


KINDS = frozenset({"Image", "File", "Problem", "Plant"})
"""Some of the design's parts, whose names a count of the institution's own stands before."""

OWN_NAMES = {"Orchard A", "run-1"}
"""A made-up program's own names with digits in them."""


def _numbers(text: str) -> list[str]:
    """Return the numbers of ``text`` the walk finds with neither a validation nor its lack."""
    return cold_walkthrough.unvalidated_numbers(text, OWN_NAMES, KINDS, False)


def _beside(
    said: str,
    line: str | None = None,
    *,
    header: str = "",
    control: str = "",
    counted: bool = False,
) -> list[str]:
    """Return the numbers the walk fails of ``said``, a text the page's script returned.

    ``line`` is the line the text sits in, itself where none is given, ``header`` its column's
    header and ``control`` the accessible name of the control that holds it.
    """
    return cold_walkthrough.unvalidated_shown(
        cold_walkthrough.Shown(
            said,
            OVERVIEW,
            counted,
            said if line is None else line,
            header,
            control,
        ),
        OWN_NAMES,
        KINDS,
    )


def test_a_files_size_in_its_unit_and_a_count_of_folders_or_plants_pass_and_a_height_fails() -> (
    None
):
    assert _numbers("1.6 MB") == []
    assert _numbers("53 MB") == []
    assert _numbers("1 byte, 640 bytes, 12 KB, 2.5 GB, 1.1 TB") == []
    assert _numbers("1 folder") == []
    assert _numbers("1,204 files, 2 folders") == []
    assert _numbers("320 plants") == []
    assert _numbers("Height 3.2 m") == ["3.2"]
    assert _numbers("41 nuts in 12 MB") == ["41"]


def test_a_number_alone_in_its_text_is_read_in_the_line_of_words_it_sits_in() -> (
    None
):
    assert _beside("640") == ["640"]
    assert _beside("640", "640 images") == []
    assert _beside("images", "640 images") == []
    assert _beside("2,504", "2,504 images") == []
    assert _beside("41", "41 nuts") == ["41"]
    assert _beside("nuts", "41 nuts") == []
    assert _beside("41", "41 nuts, not validated") == []
    assert _beside("640", "640 images, 640 nuts") == ["640"]
    assert _beside("Orchard A", "Orchard A 1,252") == []
    assert _beside("1,252", "Orchard A 1,252", counted=True) == []
    assert _beside("1,252", "Orchard A 1,252") == ["1,252"]


def test_a_number_alone_in_its_line_is_read_with_its_columns_header_or_its_controls_name() -> (
    None
):
    assert _beside("1", control="Notifications, 1 new") == []
    assert _beside("3", control="Notifications, with problems, 3 new") == []
    assert _beside("1", control="Notifications, with problems, 3 new") == ["1"]
    assert _beside("7", control="Nut count 7") == ["7"]
    assert _beside("7", control="Nut count 7, not validated") == []
    assert _beside("7", control="Not validated") == ["7"]
    assert _beside("640", header="Images") == []
    assert _beside("41", header="Nuts") == ["41"]
    assert _beside("41", header="Nuts, not validated") == []
    assert _beside("12 nuts", header="Images") == ["12"]
    assert _beside("12 nuts", control="Images, 12 new") == ["12"]


BUTTON_NAMED = "Notifications, 1 new"
CELL_NAMED = "Orchard A, 2023: 640 images"
EDITED = "Edited 30 December 2026"
RESOLVED = "Resolved 30 December 2026"
IN_EVERY_VIEW: list[list[object]] = [
    ["1", False, "1", "", BUTTON_NAMED],
    ["320", True, "Orchard A 320", "", ""],
    ["320", True, "Apple 320", "", ""],
    ["2023", False, "2023 640", "", ""],
    ["640", True, "2023 640", "", ""],
    [BUTTON_NAMED, False, BUTTON_NAMED, "", ""],
]
ON_OVERVIEW: list[list[object]] = [
    ["2023", False, "2023", "", ""],
    ["640", False, "640 images", "", ""],
    ["1 new", False, "1 new", "", ""],
    [CELL_NAMED, False, CELL_NAMED, "", ""],
]
SMALL_SHOWN: dict[str, list[list[object]]] = {
    OVERVIEW: IN_EVERY_VIEW + ON_OVERVIEW,
    FILES: [
        *IN_EVERY_VIEW,
        [EDITED, False, EDITED, "", ""],
        ["1.6 MB", False, "1.6 MB", "", ""],
        ["1 folder", False, "1 folder", "", ""],
    ],
    NOTIFICATIONS: [
        *IN_EVERY_VIEW,
        *ON_OVERVIEW,
        [RESOLVED, False, RESOLVED, "", ""],
    ],
}
"""Each text with a digit that the page's script returned of the small program's views, in a
browser 1600 pixels wide: the text, whether it is a ladder's count, its line, its column's
header and the accessible name of the control that holds it. In every view stand the
Notifications button's count and the panel's ladders; Overview adds its orchards by year, which
stay in sight under the Notifications pane, and Files its rows' days and sizes and its count
of folders."""


NOT_FOUND = "Dataset not found: its folder was moved or deleted. 5150 images wait on it."
LARGE_SHOWN: list[tuple[str, bool, str, str, str]] = [
    ("3", False, "3", "", "Notifications, with problems, 3 new"),
    ("2,504", True, "North Farm 2,504", "", ""),
    ("2026", False, "2026 2,504", "", ""),
    ("2,504", True, "2026 2,504", "", ""),
    ("2,504", False, "2,504 images", "", ""),
    ("1,396", False, "1,396 images", "", ""),
    ("1 problem", False, "1 problem", "", ""),
    ("3 new", False, "3 new", "", ""),
    ("53 MB", False, "53 MB", "", ""),
    ("2 folders", False, "2 folders", "", ""),
    (NOT_FOUND, False, NOT_FOUND, "", ""),
    (f"Relink {NOT_FOUND}", False, f"Relink {NOT_FOUND}", "", ""),
]
"""Texts with a digit that the page's script returned of the large program's views, in a
browser 1600 pixels wide, one of each form: the text, whether it is a ladder's count, its line,
its column's header and the accessible name of the control that holds it."""


def test_the_numbers_the_large_programs_views_draw_pass_as_the_pages_script_returns_them() -> (
    None
):
    failed = [
        (said, line)
        for said, counted, line, header, control in LARGE_SHOWN
        if cold_walkthrough.unvalidated_shown(
            cold_walkthrough.Shown(
                said, OVERVIEW, counted, line, header, control
            ),
            OWN_NAMES,
            KINDS,
        )
    ]

    assert failed == []


@pytest.fixture(scope="module")
def small(
    tmp_path_factory: pytest.TempPathFactory,
) -> tuple[Path, dict[str, str]]:
    """Return the folder the console made the small program in and the settings it printed."""
    folder = tmp_path_factory.mktemp("small")
    return folder, cold_walkthrough.make_program("small", folder)


def test_the_numbers_the_small_programs_views_draw_hold_as_the_pages_script_returns_them(
    small: tuple[Path, dict[str, str]],
) -> None:
    folder, settings = small
    frame = _Frame(
        serve_capture_app.served_workspace(folder), shown=SMALL_SHOWN
    )
    seat = _seat(frame, "small", folder, settings)

    asyncio.run(cold_walkthrough.meet_numbers(seat, _design({}, kinds=KINDS)))

    assert _said(seat.found) == {"every number": None}
    assert (frame.page, frame.pane) == (OVERVIEW, True)


def test_the_folders_name_joins_the_names_the_controls_are_compared_without_and_no_others(
    small: tuple[Path, dict[str, str]],
) -> None:
    folder, settings = small
    home = serve_capture_app.served_workspace(folder)
    design = _design({})

    async def named() -> tuple[set[str], set[str]]:
        seat = _seat(_Frame(home), "small", folder, settings)
        compared = await cold_walkthrough.compared_names(seat, design)
        own = (await cold_walkthrough.shown_and_named(seat, design))[1]
        return compared, own

    compared, own = asyncio.run(named())

    assert home.name == "institution"
    assert compared - own == {"institution"}
    assert {"Orchard A", "Made-up Breeding Program", "institution.db"} <= own
    assert cold_walkthrough.without_its_own("institution", compared) == (
        "{name}"
    )
    assert (
        cold_walkthrough.as_words_takes("The institution's folder", own)
        == "The institution's folder"
    )


def test_the_first_run_which_opens_no_files_is_compared_without_its_own_names_alone(
    tmp_path: Path,
) -> None:
    design = _design({})

    async def named() -> tuple[set[str], set[str]]:
        seat = _seat(_Frame(tmp_path), "first", tmp_path)
        compared = await cold_walkthrough.compared_names(seat, design)
        return compared, cold_walkthrough.own_names(seat)

    compared, own = asyncio.run(named())

    assert compared == own
    assert cold_walkthrough.without_its_own("Name institution", compared) == (
        "Name institution"
    )


def test_the_walk_reads_the_window_s_own_words_from_words_ts_and_refuses_a_key_it_lacks() -> (
    None
):
    assert cold_walkthrough.own_words("whoIsWorking").endswith("?")

    with pytest.raises(
        cold_walkthrough.WalkError, match="holds no whoIsResting"
    ):
        cold_walkthrough.own_words("whoIsResting")


def test_an_opening_of_a_page_a_later_build_makes_waits_for_that_build() -> (
    None
):
    def row(opens: str) -> Row:
        return Row(
            "Problem",
            "many",
            "trouble",
            "notifications",
            "{n} problems",
            None,
            None,
            opens,
            None,
        )

    design = _design({})

    assert cold_walkthrough.later_opening(row("the worst one"), design) == (
        "later, B2: build-map.yaml places home/images in B2"
    )
    assert cold_walkthrough.later_opening(row("Notifications"), design) is None
    with pytest.raises(cold_walkthrough.WalkError, match="names no page"):
        cold_walkthrough.later_opening(row("the moon"), design)


def test_the_institution_listed_with_its_places_pages_and_counts_holds_and_each_lack_fails() -> (
    None
):
    design = _design({})
    ladders = [
        ["place", [["Orchard Lab", ""], ["North Farm", "3"]]],
        ["time", [["2024", "1,200"]]],
    ]
    places, pages = ["Home", "Labeling"], ["Overview", "Images"]

    assert (
        cold_walkthrough.lists_all(design, places, pages, ["Files"], ladders)
        == []
    )
    uncounted = [ladders[0], ["time", [["2024", ""]]]]
    assert cold_walkthrough.lists_all(
        design, places, pages, ["Files"], uncounted
    ) == ["the panel gives no count for 2024"]
    assert cold_walkthrough.lists_all(
        design, ["Home"], ["Overview"], [], []
    ) == [
        "the top bar's places are Home",
        "the row's pages are Overview",
        "the institution's name holds no Files",
        "the panel lists nothing",
    ]


def test_a_control_not_pressed_or_refused_fails_its_view_and_one_that_acted_holds() -> (
    None
):
    controls = [
        {"name": "Import", "did": "acted", "why": ""},
        {"name": "Overview", "did": "here", "why": ""},
        {
            "name": "Name institution",
            "did": "not pressed: the view opened again after Clear view lacks it",
            "why": "",
        },
        {"name": "Help", "did": "refused: Timeout 5000ms exceeded", "why": ""},
    ]

    assert cold_walkthrough.view_wrong(controls[:2]) == []
    assert cold_walkthrough.view_wrong(controls) == [
        "not pressed: Name institution (the view opened again after Clear view lacks it)",
        "refused by the browser: Help (Timeout 5000ms exceeded)",
    ]


def test_a_command_shows_where_the_sheets_shows_for_says_and_is_unread_elsewhere() -> (
    None
):
    retry = Row(
        "Drive",
        "not_found",
        "trouble",
        "notifications",
        "x",
        None,
        "Retry",
        None,
        None,
    )
    design = _design(
        {},
        (retry,),
        shows_for={
            "Import": "always; one dialog, which says what it found",
            "Name institution": "while no institution is named",
            "Add orchard": "a crop with no plant database",
            "Save view": "Save view while something is selected, and always on Saved views",
            "Clear view": "Save view while something is selected; Clear view while anything is",
            "Retry": "while it is",
            "Rename": "while one is in hand",
            "Undo": "when there is something to undo",
        },
        not_offered={75: (frozenset({"large"}), "Add orchard")},
    )

    def shown(command: str, program: str, picked: bool = False) -> bool | None:
        return cold_walkthrough.shown_for(
            design,
            command,
            program,
            "home/overview",
            "?pick=o1" if picked else "",
        )

    assert shown("Import", "large")
    assert shown("Name institution", "first")
    assert not shown("Name institution", "small")
    assert shown("Add orchard", "small")
    assert not shown("Add orchard", "large")
    assert not shown("Save view", "small")
    assert shown("Save view", "small", picked=True)
    assert not shown("Clear view", "small")
    assert shown("Retry", "trouble")
    assert not shown("Retry", "large")
    assert not shown("Undo", "small")
    assert shown("Rename", "small") is None


def test_a_link_to_a_part_a_later_build_shows_waits_and_one_inside_the_build_is_named() -> (
    None
):
    design = _design(
        {},
        seen={
            "Year": frozenset({"home/overview"}),
            "Capture date": frozenset({"home/images"}),
            "File": frozenset({"home/files"}),
            "Notification": frozenset({"notifications"}),
            "Chat": frozenset({"agent"}),
        },
        links=(
            ("Year", "Capture date", "along"),
            ("Notification", "any", "stays"),
            ("File", "Chat", "stays"),
            ("File", "Year", "stays"),
            ("Chat", "File", "stays"),
        ),
    )

    later, here = cold_walkthrough.links_of_the_build(design)

    assert later == [
        "Year to Capture date (along), first shown in B2",
        "File to Chat (stays), first shown in B3",
    ]
    assert here == ["File to Year (stays)"]


def test_a_programs_own_name_is_written_as_words_py_takes_it_and_a_longer_word_is_left() -> (
    None
):
    names = {"Ada", "North Farm", "North"}

    assert (
        cold_walkthrough.as_words_takes("Ada saw North Farm", names)
        == "{name} saw {name}"
    )
    assert (
        cold_walkthrough.as_words_takes("Northern Farmhouse", names)
        == "Northern Farmhouse"
    )


def test_a_command_program_yaml_does_not_offer_a_program_is_taken_from_it_by_name() -> (
    None
):
    design = _design(
        {},
        shows_for={"Add trait": "x", "Add crop": "x", "Import": "always"},
        not_offered={
            43: (frozenset({"large"}), "plants among what Import takes"),
            77: (frozenset({"large"}), "Add trait, Add crop"),
        },
    )

    assert cold_walkthrough.not_offered_to(design, "large") == {
        "Add trait",
        "Add crop",
    }
    assert cold_walkthrough.not_offered_to(design, "small") == frozenset()
