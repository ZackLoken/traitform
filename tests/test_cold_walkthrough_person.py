"""tools/cold_walkthrough.py's scripted person: how it reads a row, makes a program and rules.

The walk's browser is not started here; each test reads a piece the walk is made of. The test of
kept windows runs on Windows alone, where the walk can stop the servers it starts.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from traitform_mcp.workspace import WORKSPACE_VARIABLE

from tests._scratch_server_fixtures import ON_WINDOWS
from tools import cold_walkthrough
from tools.cold_walkthrough import Design, Row, Verdict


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


def _keep(out: Path, build: str, found: list[Verdict]) -> None:
    """Keep one window's walk of ``build`` under ``out``, as the walk keeps it."""
    kept = out / "seats" / "small-1600.json"
    kept.parent.mkdir(parents=True)
    kept.write_text(
        json.dumps(
            {
                "build": build,
                "found": [x.__dict__ for x in found],
                "views": {
                    "home/files": [
                        {"name": "Files", "did": "led to home/files"}
                    ]
                },
            }
        ),
        encoding="utf-8",
    )


@ON_WINDOWS
def test_a_kept_window_of_the_build_is_read_again_and_one_of_another_build_is_refused(
    tmp_path: Path,
) -> None:
    same, other = tmp_path / "same", tmp_path / "other"
    _keep(same, "B1", [_verdict("row", "small", "File/one")])
    _keep(other, "B2", [_verdict("row", "small", "File/one")])

    assert cold_walkthrough.walk_build(_design({}), same, (), (), 18800) == 0
    walked = json.loads((same / "walk.json").read_text(encoding="utf-8"))
    with pytest.raises(SystemExit, match="is a walk of B2"):
        cold_walkthrough.walk_build(_design({}), other, (), (), 18800)

    assert walked["views"] == {
        "small/1600/home/files": [
            {"name": "Files", "did": "led to home/files"}
        ]
    }
    by_name = {x["name"]: x for x in walked["found"]}
    assert by_name["File/one"]["wrong"] is None
    assert by_name["R81"]["unreached"] == "14 windows are not walked yet"


@ON_WINDOWS
def test_a_kept_mockup_count_is_compared_with_the_walk_without_a_browser(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    walked, counted = tmp_path / "walked", tmp_path / "counted"
    _keep(walked, "B1", [_verdict("row", "small", "File/one")])
    cold_walkthrough.walk_build(_design({}), walked, (), (), 18800)
    kept = counted / "seats" / "small-1600.json"
    kept.parent.mkdir(parents=True)
    kept.write_text(
        json.dumps(
            {
                "home/files": [
                    {"name": "Files", "did": "led to home/files", "to": ""},
                    {"name": "Import", "did": "acted", "to": "import"},
                ]
            }
        ),
        encoding="utf-8",
    )
    capsys.readouterr()

    assert (
        cold_walkthrough.count_mockup(
            "http://127.0.0.1:1/",
            walked / "walk.json",
            counted,
            ("small",),
            (1600,),
        )
        == 0
    )
    printed = capsys.readouterr().out

    assert "differs: 1 controls in the window, 2 in the mockup" in printed
    assert "only in the mockup: Import" in printed
    assert "differs: 1 links" not in printed
    assert json.loads(
        (counted / "mockup.json").read_text(encoding="utf-8")
    ) == {
        "small/1600/home/files": json.loads(kept.read_text(encoding="utf-8"))[
            "home/files"
        ]
    }


def test_the_large_program_holds_many_files_two_of_one_name_and_one_not_shown_and_the_small_none(
    tmp_path: Path,
) -> None:
    large, small = tmp_path / "large", tmp_path / "small"
    cold_walkthrough.make_program("large", large)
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
