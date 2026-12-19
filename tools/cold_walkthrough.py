"""Walk the served web app over made-up programs: a scripted person, or one cold reader.

    python -m tools.cold_walkthrough person --design <folder> --build <build> --out <folder>
        --port <first port> [--program <name> ...] [--width <pixels> ...]
    python -m tools.cold_walkthrough mockup --address <url> --walked <walk.json> --out <folder>
        [--program <name> ...] [--width <pixels> ...]
    python -m tools.cold_walkthrough reader --goal <file> --root <harness root> --out <folder>
        [--settings <file>]

``person`` is the scripted walk of one build. ``--design`` is the folder of the application's
design (``build-map.yaml``, ``build-map.md``, ``program.yaml``, ``refusals.md``,
``design-sheet.md`` and ``screens.yaml``), which names the build's pages and panes, the tasks it
finishes with the most actions each may take, the commands of its pages that wait for a later
build, the rows of program.yaml on its pages, the lines of refusals.md and the build of each page.
A row's opening of a page a later build makes waits for that build, and its words are still
read. For each program and width it makes the
program with the console, ``traitform institution make-program``, in a new folder under
``<out>``, serves it with ``tools/serve_capture_app.py`` on the next port from ``--port``, enters
by the start key's way in, chooses the first person where the window asks who is working, and
drives a headless browser through the Playwright MCP server ``tools/cross_family_ask.py`` pins.
The program ``first`` is a folder with nothing in it: the empty program before its institution
is named. In each window, in this order, the walk reads each row of program.yaml that program
is to show on the build's pages and meets the lines of refusals.md :data:`LINES` holds, on the
program as made, those it meets by a press last; does the build's tasks by their commands,
counting each action against its most; and last, on the program made afresh in a new window, on
each of the build's views, counts the controls in sight and presses each one that can act, from
the view as it opened, saying which led to another page, which did something else, which was
already chosen and which did nothing.
It deletes each program's folder once its server stops, writes ``walk.json`` under ``<out>``
with every verdict and every view's controls, a picture of each view and of each failure under
``<out>/shots``, prints a line for each verdict, and exits 1 when any fails.

``mockup`` counts the same views of the mockup the window was drawn from, served by the caller
at ``--address``, with the same count and the same presses, keeps each program and width under
``<out>/seats`` so that a count already kept is not made again, and prints for each view and
width its counts beside the window's from ``--walked``, with each difference and the controls
one of the two holds and the other does not.

``reader`` serves ``<root>``, a harness root holding a program the console made there with the
settings it printed in ``--settings`` (or nothing, a first run), through
``tools/serve_capture_app.py``, and runs one cold reader through ``tools/cross_family_ask.py``'s
``browser-only`` condition, whose module docstring states what its launch withholds and what
still reaches the reader. It runs once from a new empty folder made under the system's temporary
directory, apart from ``<out>``, prompted with the goal file's text followed by a way in to the
page, an address that opens it once and lasts as long as the reader's run may. Each walk writes
its own folder under ``<out>``, holding the reader's run and ``walkthrough.json``: the goal
file's path and hash, the port, the institution's folder served, the stale-bundle sentence the
server sent, the reader run's fault and the stop's refusal, null when the server stopped. The
command exits non-zero when the reader's run has a fault or the stop failed.

Each walk refuses a host other than Windows, the one the server can be stopped on, before its
server starts, and a root as ``serve_capture_app.start`` refuses it. ``reader`` refuses an app
with no built page, which the frontend's build makes and the repository does not track, after
its server stops. Its reader's harness is not looked for first: a ``claude`` that cannot be
launched is the reader run's fault, found after the server has started.
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import dataclasses
import datetime
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any, get_args

import yaml
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from websockets.sync.client import connect
from websockets.typing import Subprotocol

import traitform_store
from tools import cross_family_ask, serve_capture_app
from traitform_mcp.institution import files, programs
from traitform_mcp.web_client import LOOPBACK_HOST, backend_url
from traitform_web.cli import tool_listing
from traitform_web.trust_boundary import SOCKET_PROTOCOL

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Awaitable, Callable, Mapping

CONDITION = "browser-only"
"""The runner's condition the reader runs under."""


def _page_status(address: str) -> int:
    """Return the HTTP status the served page at ``address`` answers with."""
    try:
        with urllib.request.urlopen(
            address, timeout=serve_capture_app.PROBE_TIMEOUT_S
        ) as resp:
            return int(resp.status)
    except urllib.error.HTTPError as exc:
        return exc.code


def _stale_bundle(server: serve_capture_app.Served) -> str | None:
    """Return the stale-bundle sentence of the first state snapshot ``server`` sends.

    The socket is opened as a page opens it, under a window key taken for it.
    """
    wait_s = serve_capture_app.PROBE_TIMEOUT_S
    key = serve_capture_app.window_key(server.port, server.start_key)
    with connect(
        f"ws://{LOOPBACK_HOST}:{server.port}/ws/state",
        subprotocols=[Subprotocol(SOCKET_PROTOCOL), Subprotocol(key)],
        open_timeout=wait_s,
    ) as ws:
        snapshot = json.loads(ws.recv(timeout=wait_s))
    return snapshot["bundle"]


def _stop(root: Path) -> str | None:
    """Stop the server under ``root``; return why the stop refused, or ``None`` when it did."""
    try:
        serve_capture_app.stop(root)
    except SystemExit as exc:
        return str(exc)
    return None


def walk(
    goal: Path, root: Path, settings: Mapping[str, str], out: Path
) -> int:
    """Serve ``root``'s institution, run one cold reader toward ``goal``, and record the walk.

    ``settings`` are those the console printed for the program made in ``root``. The walk's
    folder is a new child of ``out``; the reader's working directory is a new empty directory
    under the system's temporary directory. Returns 1 when the reader's run has a fault or the
    stop failed, else 0. Refuses what ``serve_capture_app.start`` refuses, and a root whose app
    answers its page with anything but 200, after stopping its server. When the walk raises, a
    stop that refuses raises its refusal chained onto that failure.
    """
    serve_capture_app.refuse_unstoppable_host()
    goal_bytes = goal.read_bytes()
    walk_id = datetime.datetime.now().strftime("walk-%Y%m%dT%H%M%S%f")
    folder = out / walk_id
    folder.mkdir(parents=True)
    reader_cwd = Path(tempfile.mkdtemp(prefix="cold-reader-"))
    server = serve_capture_app.start(root, settings)
    workspace = serve_capture_app.served_workspace(root)
    try:
        address = backend_url(workspace, "/")
        traitform_store.release_root(workspace)
        status = _page_status(address)
        if status == 200:
            bundle = _stale_bundle(server)
            way_in = server.way_in(cross_family_ask.DEFAULT_TIMEOUT_S)
            meta = cross_family_ask.run_one(
                walk_id,
                CONDITION,
                f"{goal_bytes.decode('utf-8').rstrip()}\n\n{way_in}\n",
                reader_cwd,
                out,
                cross_family_ask.DEFAULT_TIMEOUT_S,
                cross_family_ask.resolve_launch("claude", None, None),
                prompt_source=str(goal),
            )
    except BaseException as failure:
        refusal = _stop(root)
        if refusal:
            raise SystemExit(refusal) from failure
        raise
    refusal = _stop(root)
    if status != 200:
        raise SystemExit(
            f"{address} answered {status}, not the built page; a 503 there is a frontend "
            "with no built page, made by its build"
            + (f" (and the stop refused: {refusal})" if refusal else "")
        )
    record = {
        "goal": str(goal),
        "goal_sha256": hashlib.sha256(goal_bytes).hexdigest(),
        "port": server.port,
        "workspace": str(workspace),
        "bundle": bundle,
        "reader_fault": meta["fault"],
        "stop_refusal": refusal,
    }
    (folder / "walkthrough.json").write_text(
        json.dumps(record, indent=2), encoding="utf-8"
    )
    print(json.dumps(record, indent=2))
    return 1 if meta["fault"] or refusal else 0


WIDTHS = (1280, 1600, 1920)
"""The widths each window is opened at, the three design-sheet.md's section "The walk" names."""

TALL = 9 / 16
"""A window's height for its width: the shape the mockup's own walk opens, in its
``walk/serve.ts``."""

FIRST = "first"
"""program.yaml's name for the empty program before its institution is named."""

PROGRAMS = (FIRST, *get_args(programs.Program))
"""The programs walked: the first run, then the four the console makes."""

OVERVIEW, FILES, NOTIFICATIONS = "home/overview", "home/files", "notifications"

WORDS_TS = (
    Path(__file__).resolve().parents[1]
    / "packages"
    / "traitform-web"
    / "frontend"
    / "src"
    / "words.ts"
)
"""The window's words, which this checkout's frontend shows."""


def own_words(key: str) -> str:
    """Return the window's own words that ``OWN`` in :data:`WORDS_TS` holds under ``key``.

    Refuses a key words.ts does not hold.
    """
    found = re.search(
        rf'^\s+{re.escape(key)}: "([^"]*)",$',
        WORDS_TS.read_text(encoding="utf-8"),
        re.M,
    )
    if found is None:
        raise WalkError(f"words.ts holds no {key}")
    return found.group(1)


"""The ids screens.yaml gives the pages and the pane the window has."""

SETTLE_S = 0.4
"""How long a press is given to show what it did before the window is read again:
provisional, longer than a menu, a dialog or a page took to show in the window on this
laptop."""

KEPT_S = 6
"""How long the walk waits before it reads what the pane says again, to see it stay:
provisional."""

WAY_IN_S = 120
"""How long a window's way in lasts: provisional, longer than the browser server's start took
on this laptop, and the browser opens the way in as soon as it has started."""

DARK = 0.25
"""The most light a dark ground has, as the relative luminance of its color: provisional,
above the window's ground at 0.02 and below any light theme's."""

PERSON = "Ana Reyes"
"""The name typed for a new person: made up."""

BROWSER_ARGS = ("--snapshot-mode", "none", "--image-responses", "omit")
"""What the walk adds to the pinned browser server's options: no snapshot of the page and no
picture in its answers, since the walk reads the page with its own scripts."""

CONTROL = (
    "button, a[href], input:not([type=hidden]), select, textarea, [role=button], "
    "[role=link], [role=checkbox], [role=radio], [role=menuitem], "
    "[role=menuitemcheckbox], [role=menuitemradio], [role=tab], [role=option], "
    "[role=slider], [role=switch], [role=combobox]"
)
"""What a control is: a rendered button, link, field, or element with a control's role, as
the design's ``readers/counts.md`` counts them."""

CHOSEN = (
    "[aria-selected=true], [data-ladder] .view-node:first-child [aria-checked=true], "
    "nav.steps .chip:last-child"
)
"""What marks a control as what is already chosen: the selected tab, the ladder's root when it
is the whole view, and the chip of the folder open in Files."""

_CONTROLS = """(sel, chosen) => {
  const strip = document.querySelector('[data-strip]');
  const inSight = (el) => {
    if (strip && strip.contains(el)) return false;
    const r = el.getBoundingClientRect();
    if (!el.getClientRects().length || r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    let l = 0, t = 0, ri = innerWidth, b = innerHeight;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (!/hidden|auto|scroll|clip/.test(o.overflowX + o.overflowY)) continue;
      const q = p.getBoundingClientRect();
      l = Math.max(l, q.left); t = Math.max(t, q.top);
      ri = Math.min(ri, q.right); b = Math.min(b, q.bottom);
    }
    return r.right > l && r.left < ri && r.bottom > t && r.top < b;
  };
  const all = [...document.querySelectorAll(sel)]
    .filter((el) => !el.parentElement?.closest(sel) && inSight(el));
  for (const el of document.querySelectorAll('[data-walk-i]')) {
    el.removeAttribute('data-walk-i');
  }
  all.forEach((el, i) => el.setAttribute('data-walk-i', String(i)));
  const named = (el) => el.getAttribute('aria-label') || el.innerText
    || el.getAttribute('placeholder') || el.getAttribute('data-tip') || el.tagName;
  return all.map((el, i) => ({
    i,
    name: named(el).trim().replace(/\\s+/g, ' ').slice(0, 80),
    off: el.getAttribute('aria-disabled') === 'true' || el.disabled === true,
    field: el.matches('input, select, textarea, [role=combobox]'),
    here: el.hasAttribute('aria-current'),
    chosen: el.matches(chosen),
    why: el.getAttribute('data-why') || '',
    to: el.getAttribute('data-to'),
  }));
}"""
"""Number every control in the window without scrolling, and say each one's name, whether it
is disabled, why, and the page the mockup's ``data-to`` says it leads to."""

_SIGHT = """() => {
  let t = document.body.innerText;
  const tip = document.querySelector('[role=tooltip]')?.innerText;
  if (tip) t = t.replace(tip, '');
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
  const n = (sel) => document.querySelectorAll(sel).length;
  return {
    page: document.querySelector('[data-page]')?.getAttribute('data-page') ?? '',
    at: location.search,
    text: h,
    open: n('[role=menu], [role=dialog], [role=listbox], [data-pane]'),
    on: n('[aria-pressed=true], [aria-checked=true], [aria-expanded=true], [aria-current]'),
  };
}"""
"""What the window shows, as much as tells one press from none: its page, its address, a hash
of its words but a tip's, how much stands open and how much is on."""

_READY = """async () => {
  let last = -1;
  for (let i = 0; i < 100; i++) {
    const there = document.querySelector('[data-page], [role=dialog]');
    const n = document.body.innerText.length;
    if (there && n === last) return true;
    last = n;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}"""
"""Wait until the window shows a page or a dialog and its words stop changing."""

_WORDS = """(scope) => [...document.querySelectorAll(scope)]
  .map((x) => x.innerText).join('\\n').replace(/[ \\t]+/g, ' ')"""
"""The words of what ``scope`` selects, spaces made one."""

_BARE = """(scope) => [...document.querySelectorAll(scope)].map((root) => {
  const skip = [...root.querySelectorAll('[data-command], nav, .pane-head')];
  const was = skip.map((x) => x.style.display);
  for (const x of skip) x.style.display = 'none';
  const text = root.innerText;
  skip.forEach((x, i) => { x.style.display = was[i]; });
  return text;
}).join('\\n')"""
"""The words of what ``scope`` selects but its commands and its rows of links, as the
mockup's walk reads a page for a part it is not to name."""

_BESIDE = """([scope, said, step, opens]) => {
  const re = new RegExp(said, 's');
  const has = (el) => el.getClientRects().length && re.test(el.innerText ?? '');
  let best = null;
  for (const root of document.querySelectorAll(scope)) {
    for (const el of root.querySelectorAll('*')) {
      if (has(el) && ![...el.children].some(has)) { best = el; break; }
    }
    if (best) break;
  }
  if (!best) return {};
  const named = (c) =>
    (c.getAttribute('data-command') ?? c.getAttribute('aria-label') ?? c.innerText ?? '').trim();
  const steps = (p) => [
    ...p.querySelectorAll('[data-command], [role=menuitem], button[aria-label]'),
  ]
    .filter((c) => c.getClientRects().length && named(c).startsWith(step));
  let control = null;
  for (let p = best, k = 0; step && p && k < 5 && !control; p = p.parentElement, k++) {
    control = steps(p)[0] ?? null;
  }
  if (step && !control) control = steps(document.body)[0] ?? null;
  const link = opens ? best.closest('button, a[href], [role=link], [role=menuitem]') : null;
  for (const x of document.querySelectorAll('[data-walk-step], [data-walk-link]')) {
    x.removeAttribute('data-walk-step');
    x.removeAttribute('data-walk-link');
  }
  if (control) control.setAttribute('data-walk-step', '');
  if (link) link.setAttribute('data-walk-link', '');
  return {
    words: best.innerText.trim().replace(/\\s+/g, ' ').slice(0, 120),
    step: control && {
      off: control.getAttribute('aria-disabled') === 'true',
      why: control.getAttribute('data-why') ?? '',
    },
    link: !!link,
  };
}"""
"""Find the words a row says, the step beside them or else anywhere in sight, and whether the
words are themselves a link; mark the step and the link for the walk to press."""

_BOXES = """(sel) => [...document.querySelectorAll(sel)]
  .filter((x) => x.getClientRects().length)
  .map((x) => x.getBoundingClientRect())
  .filter((r) => r.width > 0 && r.height > 0)
  .map((r) => [r.left, r.top, r.right, r.bottom])"""
"""The boxes of the visible elements a selector finds: left, top, right, bottom."""

_TEXTS = """(sel) => [...document.querySelectorAll(sel)]
  .filter((x) => x.getClientRects().length)
  .map((x) => x.innerText.trim() || x.getAttribute('data-command') || '')"""
"""The words of each visible element a selector finds."""

_TIPS = """() => [...document.querySelectorAll('[data-why], [data-tip]')]
  .flatMap((x) => [x.getAttribute('data-why'), x.getAttribute('data-tip')])
  .filter(Boolean)"""
"""Every reason and tip the window holds."""

_GROUND = """() => {
  const c = getComputedStyle(document.body).backgroundColor.match(/[\\d.]+/g).map(Number);
  return ((0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255).toFixed(4);
}"""
"""The relative luminance of the window's ground, as its digits."""

_CUT = """() => [...document.querySelectorAll('[data-pane=notifications] *')]
  .filter((x) => !x.children.length && x.innerText)
  .filter((x) => x.scrollWidth > x.clientWidth + 1)
  .filter((x) => getComputedStyle(x).overflowX !== 'visible')
  .map((x) => x.innerText.slice(0, 60))"""
"""The words of the pane that its box cuts."""

_STEPLESS = """() => [...document.querySelectorAll('[data-pane=notifications] .problem')]
  .filter((x) => !x.querySelector('[data-command]:not([data-command=Dismiss])'))
  .map((x) => x.innerText.split('\\n')[0])"""
"""The problems of the pane with no step beside them but Dismiss."""


class WalkError(Exception):
    """The browser could not do what the walk asked of it."""


class Window:
    """One browser window, driven through the pinned Playwright MCP server."""

    def __init__(self, session: ClientSession, name: str) -> None:
        """Drive the browser of ``session``, naming its pictures for ``name``."""
        self.session = session
        self.name = name

    async def call(self, tool: str, **args: object) -> str:
        """Call ``tool`` with ``args`` and return its text; raise ``WalkError`` when it errs."""
        answer = await self.session.call_tool(tool, args)
        text = "\n".join(getattr(part, "text", "") for part in answer.content)
        if answer.is_error:
            raise WalkError(text.replace("### Error\n", "").strip()[:300])
        return text

    async def read[T](self, kind: type[T], script: str, *args: object) -> T:
        """Return what ``script``, a function run in the page with ``args``, answers.

        Raises ``WalkError`` where the answer is not a ``kind``.
        """
        given = ", ".join(json.dumps(arg) for arg in args)
        text = await self.call(
            "browser_evaluate", function=f"() => ({script})({given})"
        )
        said = json.loads(
            text.split("### Result\n", 1)[1].split("\n### ", 1)[0]
        )
        if not isinstance(said, kind):
            raise WalkError(
                f"the page answered {said!r}, not a {kind.__name__}"
            )
        return said

    async def go(self, address: str) -> None:
        """Open ``address`` and wait for the window to settle; refuse one that does not."""
        await self.call("browser_navigate", url=address)
        if not await self.read(bool, _READY):
            raise WalkError(f"{address} shows no page that settles")

    async def press(self, selector: str) -> None:
        """Click the first element in sight that ``selector`` finds."""
        await self.call(
            "browser_click",
            element=selector,
            target=f"{selector} >> visible=true >> nth=0",
        )
        await asyncio.sleep(SETTLE_S)

    async def type(self, selector: str, text: str) -> None:
        """Type ``text`` into the field ``selector`` finds, and press Enter."""
        await self.call(
            "browser_type",
            element=selector,
            target=f"{selector} >> visible=true >> nth=0",
            text=text,
            submit=True,
        )
        await asyncio.sleep(SETTLE_S)

    async def key(self, name: str) -> None:
        """Press the key ``name`` names, as Playwright names keys."""
        await self.call("browser_press_key", key=name)
        await asyncio.sleep(SETTLE_S)

    async def count(self, selector: str) -> int:
        """Return how many visible elements ``selector`` finds."""
        return len(await self.read(list, _BOXES, selector))

    async def words(self, scope: str) -> str:
        """Return the words of what ``scope`` selects."""
        return await self.read(str, _WORDS, scope)

    async def shot(self, what: str) -> str:
        """Save a picture of the window named for ``what`` and return its file's name."""
        stem = re.sub(r"[^A-Za-z0-9.-]+", "-", f"{self.name}-{what}")[:120]
        await self.call(
            "browser_take_screenshot", filename=f"{stem}.png", type="png"
        )
        return f"{stem}.png"


@dataclass(frozen=True)
class Row:
    """One state of program.yaml a program is to show on one of the build's pages."""

    part: str
    state: str
    program: str
    at: str
    says: str | None
    nothing: str | None
    step: str | None
    opens: str | None
    end: str | None

    @property
    def key(self) -> str:
        """The row's name: its part and its state."""
        return f"{self.part}/{self.state}"


@dataclass(frozen=True)
class Design:
    """What the walk holds one build to, read from the design's files."""

    build: str
    pages: tuple[str, ...]
    tasks: dict[int, int]
    waiting: frozenset[str]
    rows: tuple[Row, ...]
    lines: dict[str, str]
    built_in: dict[str, str]
    named: dict[str, str]


def _section(text: str, build: str) -> str:
    """Return the section of build-map.md that holds ``build``."""
    found = re.search(
        rf"^## {re.escape(build)}\. .*?(?=^## )", text, re.M | re.S
    )
    if found is None:
        raise SystemExit(f"build-map.md has no section for {build}")
    return found.group()


def _listed(section: str, heading: str) -> list[str]:
    """Return the items listed under the line of ``section`` that starts with ``heading``."""
    found = re.search(
        rf"^{re.escape(heading)}.*?\n\n((?:- .*\n(?:  .*\n)*)+)", section, re.M
    )
    if found is None:
        return []
    return [
        " ".join(item.split())
        for item in re.split(r"^- ", found.group(1), flags=re.M)
        if item.strip()
    ]


def _rows(program: dict[str, Any], pages: tuple[str, ...]) -> tuple[Row, ...]:
    """Return the rows of ``program``, program.yaml as read, that stand on ``pages``."""
    rows = []
    for part in program["parts"]:
        states = list(part["cells"].items()) + [
            (also["state"], also) for also in part.get("also", [])
        ]
        for state, cell in states:
            if "never" in cell or cell["at"] not in pages:
                continue
            rows.append(
                Row(
                    part=part["part"],
                    state=state,
                    program=cell["in"],
                    at=cell["at"],
                    says=cell.get("says"),
                    nothing=cell.get("nothing"),
                    step=cell.get("step"),
                    opens=cell.get("opens"),
                    end=cell.get("end"),
                )
            )
    return tuple(rows)


def read_design(folder: Path, build: str) -> Design:
    """Read what ``build`` is held to from the design in ``folder``.

    Its pages and panes are those build-map.yaml places in it; its tasks those build-map.md
    says it finishes, each with the most actions the first table of design-sheet.md that
    lists it gives; its waiting commands those its section says wait for a later build; its
    rows the rows of program.yaml on its pages; its lines every line of refusals.md with
    how the line is checked; the build of every page and pane, as build-map.yaml places it;
    and the id of every page and pane by its name in screens.yaml. Refuses a build
    build-map.yaml places nothing in, and a task no table of the design sheet gives a most.
    """
    placed = yaml.safe_load(
        (folder / "build-map.yaml").read_text(encoding="utf-8")
    )
    pages = tuple(
        page
        for kind in ("pages", "panes")
        for page, at in placed[kind].items()
        if at == build
    )
    if not pages:
        raise SystemExit(f"build-map.yaml places no page or pane in {build}")
    section = _section(
        (folder / "build-map.md").read_text(encoding="utf-8"), build
    )
    most: dict[int, int] = {}
    for n, m in re.findall(
        r"^\| (\d+) \| .*? \| ([\d, ]+) \|$",
        (folder / "design-sheet.md").read_text(encoding="utf-8"),
        re.M,
    ):
        most.setdefault(int(n), int(m.split(",")[0]))
    tasks: dict[int, int] = {}
    for item in _listed(section, "Tasks finished here"):
        n = int(item.split(".")[0])
        if n not in most:
            raise SystemExit(
                f"no table of design-sheet.md gives task {n} its most"
            )
        tasks[n] = most[n]
    waiting = frozenset(
        item.split(":")[0]
        for item in _listed(
            section, "Commands on its pages that wait for a later build"
        )
    )
    program = yaml.safe_load(
        (folder / "program.yaml").read_text(encoding="utf-8")
    )
    lines = {
        line: checked.strip()
        for line, _, checked in re.findall(
            r"^\| (R\d+) \| (.*) \| (.*) \|$",
            (folder / "refusals.md").read_text(encoding="utf-8"),
            re.M,
        )
    }
    screens = yaml.safe_load(
        (folder / "screens.yaml").read_text(encoding="utf-8")
    )
    return Design(
        build,
        pages,
        tasks,
        waiting,
        _rows(program, pages),
        lines,
        {**placed["pages"], **placed["panes"]},
        {
            x["name"]: x["id"]
            for kind in ("pages", "panes")
            for x in screens[kind]
        },
    )


MONTHS = (
    "January|February|March|April|May|June|July|August|September|October"
    "|November|December"
)
"""The months as the window writes a day."""

_FILLS = {
    "{n}": r"\d[\d,.]*",
    "{name}": r"\S.*?",
    "{date}": rf"\d{{1,2}} (?:{MONTHS}) \d{{4}}",
    "{why}": r"\S.*?",
}
"""What fills each brace of a row's words, as the window writes a count, a name and a day."""


def pattern(says: str) -> str:
    """Return the regular expression of ``says`` with its braces filled."""
    parts = re.split(r"(\{n\}|\{name\}|\{date\}|\{why\})", says)
    return "".join(_FILLS.get(part, re.escape(part)) for part in parts)


def named(part: str) -> re.Pattern[str]:
    """Return what matches ``part``'s name, one or several, in any case."""
    stem = re.escape(part.lower())
    if stem.endswith("y"):
        stem = f"{stem[:-1]}(?:y|ie)"
    return re.compile(rf"\b{stem}s?\b", re.I)


@dataclass
class Verdict:
    """One thing the walk held the window to, and how it came out."""

    kind: str
    program: str
    width: int
    name: str
    wrong: str | None
    how: str | None = None
    unreached: str | None = None
    shot: str | None = None
    at: str | None = None
    controls: int | None = None
    links: int | None = None
    later: str | None = None

    def said(self) -> str:
        """Return the verdict as a line of the walk's output."""
        verdict = (
            "fails"
            if self.wrong
            else "not reached"
            if self.unreached
            else "later"
            if self.later
            else "holds"
        )
        where = f"{self.program} {self.width or ''}".strip()
        counts = (
            ""
            if self.controls is None
            else f" ({self.controls} controls, {self.links} links)"
        )
        tail = self.wrong or self.unreached or self.later or self.how
        return f"{verdict:<12}{self.kind:<6}{where:<14}{self.name}{counts}" + (
            f": {tail}" if tail else ""
        )


@dataclass
class Seat:
    """A window over one program at one width, and what the walk found in it."""

    window: Window
    program: str
    width: int
    base: str
    folder: Path
    found: list[Verdict] = field(default_factory=list)
    views: dict[str, list[dict[str, Any]]] = field(default_factory=dict)

    async def note(
        self,
        kind: str,
        name: str,
        wrong: str | None,
        *,
        how: str | None = None,
        unreached: str | None = None,
        shot: str | None = None,
        at: str | None = None,
        controls: int | None = None,
        links: int | None = None,
        later: str | None = None,
    ) -> None:
        """Keep one verdict, ``wrong`` saying why it fails, with a picture where it does."""
        if wrong and shot is None:
            shot = await self.window.shot(f"{kind}-{name}")
        verdict = Verdict(
            kind,
            self.program,
            self.width,
            name,
            wrong,
            how=how,
            unreached=unreached,
            shot=shot,
            at=at,
            controls=controls,
            links=links,
            later=later,
        )
        print(verdict.said(), flush=True)
        self.found.append(verdict)

    async def open(self, view: str) -> str:
        """Open ``view`` as a person finds it, and return where its words are read.

        Overview and Files open by their address, and the Notifications pane over Overview by
        its button; the pane is closed over a page, where the window shows one.
        """
        page = OVERVIEW if view == NOTIFICATIONS else view
        await self.window.go(
            self.base if page == OVERVIEW else f"{self.base}?page={page}"
        )
        if self.program != FIRST:
            shown = bool(await self.window.count("[data-pane=notifications]"))
            if shown != (view == NOTIFICATIONS):
                await self.window.press('[data-command="Notifications"]')
        return (
            "[data-pane=notifications]"
            if view == NOTIFICATIONS
            else ".top, .thin, .ladder-panel, [data-page], [role=dialog]"
        )


def page_of(view: str) -> str:
    """Return where the words of ``view`` are read for a part it is not to name."""
    return (
        "[data-pane=notifications]" if view == NOTIFICATIONS else "[data-page]"
    )


class TaskStoppedError(Exception):
    """The task cannot be done in this program, and the page says why with its step."""


async def task_27(seat: Seat, design: Design) -> int:
    """See what went wrong: Notifications, with the step on each problem."""
    await seat.open(OVERVIEW)
    await seat.window.press('[data-command="Notifications"]')
    if not await seat.window.count("[data-pane=notifications]"):
        raise WalkError("Notifications did not open its pane")
    stepless = await seat.window.read(list, _STEPLESS)
    if stepless:
        raise WalkError(f"no step beside: {'; '.join(stepless)}")
    return 1


async def task_45(seat: Seat, design: Design) -> int:
    """See the institution's folder: Files, in the institution's menu."""
    await seat.open(OVERVIEW)
    await seat.window.press('.top [aria-label="Institution"]')
    await seat.window.press('[role=menu] [role=menuitem]:has-text("Files")')
    if not await seat.window.count(f'[data-page="{FILES}"]'):
        raise WalkError("Files did not open")
    return 2


async def task_80(seat: Seat, design: Design) -> int:
    """Select what is in view from the view line and its panel: an orchard, then a year."""
    await seat.open(OVERVIEW)
    if not await seat.window.count("[data-view-line]"):
        raise WalkError("there is no view line")
    actions = 0
    if not await seat.window.count("[data-ladder-panel]"):
        await seat.window.press("[data-view-line] .view-words")
        actions += 1
    orchards = "[data-ladder=place] .view-node:not(:first-child) .tick"
    if not await seat.window.count(orchards):
        why = await seat.window.read(
            list,
            "(s) => [...document.querySelectorAll(s)].map((x) => x.dataset.why ?? '')",
            '[data-command="Add orchard"]',
        )
        if not why:
            raise WalkError("no orchard to select and no Add orchard")
        if "Add orchard" in design.waiting:
            raise TaskStoppedError(
                f"no orchard yet, and Add orchard waits for a later build: {why[0]}"
            )
        raise WalkError(
            f"no orchard yet, and Add orchard cannot act: {why[0]}"
        )
    heading = await seat.window.words("[data-page] h1")
    await seat.window.press(f"{orchards} >> nth=-1")
    actions += 1
    years = "[data-ladder=time] .tick"
    if await seat.window.count(years):
        await seat.window.press(years)
        actions += 1
    if await seat.window.words("[data-page] h1") == heading:
        raise WalkError("the page's heading did not change with the view")
    if "pick=" not in await seat.window.read(str, "() => location.search"):
        raise WalkError("the address does not hold what is in view")
    return actions


async def task_85(seat: Seat, design: Design) -> int:
    """Change who is working: the initials, Switch person, the name."""
    await seat.open(OVERVIEW)
    initials = '.top [aria-label="Switch person"]'
    was = await seat.window.words(initials)
    await seat.window.press(initials)
    others = (
        "[role=menu] .menu-item"
        ':not(:has([aria-label="Chosen"])):not([aria-disabled])'
    )
    if await seat.window.count(others):
        await seat.window.press(others)
    else:
        await seat.window.type(
            f'[role=menu] input[aria-label="{own_words("anotherPerson")}"]',
            PERSON,
        )
    if await seat.window.words(initials) == was:
        raise WalkError(f"the initials still say {was.strip()}")
    return 2


TASKS: dict[int, Callable[[Seat, Design], Awaitable[int]]] = {
    27: task_27,
    45: task_45,
    80: task_80,
    85: task_85,
}
"""The tasks the walk can do, by their number in feature-list.md; each answers its actions."""


async def do_tasks(seat: Seat, design: Design) -> None:
    """Do each of the build's tasks from Overview, counting its actions against its most."""
    for n, most in design.tasks.items():
        name = f"task {n}"
        if n not in TASKS:
            await seat.note(
                "task", name, "the walk has no steps for this task"
            )
            continue
        try:
            actions = await TASKS[n](seat, design)
        except TaskStoppedError as stopped:
            await seat.note("task", name, None, how=f"stopped: {stopped}")
            continue
        except WalkError as failed:
            await seat.note("task", name, str(failed))
            continue
        await seat.note(
            "task",
            name,
            f"{actions} actions, and it may take {most}"
            if actions > most
            else None,
            how=f"done in {actions} of {most}",
        )


async def _changes(seat: Seat, selector: str) -> bool:
    """Press ``selector`` and answer whether the window shows something else after."""
    before = await seat.window.read(dict, _SIGHT)
    await seat.window.press(selector)
    return await seat.window.read(dict, _SIGHT) != before


def _files_on_disk(seat: Seat) -> str:
    """Return what matches the name of anything in the institution's own folder."""
    folder = serve_capture_app.served_workspace(seat.folder)
    return "|".join(
        re.escape(p.name)
        for p in sorted(folder.iterdir())
        if not p.name.startswith(".")
    )


UNREACHED_ROWS = {
    "This computer/drive nearly full": (
        "the free space of a drive is the computer's own, and the made program cannot "
        "make it less than a backup needs"
    ),
}
"""The rows a made program cannot show, and why: from what make-program lays out."""

MOVED = "moved-before-it-opened.txt"
"""The file the walk lists and removes before opening it, so the window finds it gone."""


def file_place(folder: Path, base: str, state: str) -> str:
    """Return the address of Files, from ``base``, where the program in ``folder`` shows ``state``.

    ``many`` is the first folder with more than one file, ``same_name`` the first folder holding
    a name another folder holds too, and ``cannot be shown here`` the first file Files neither
    draws nor reads as text, each as the backend's own ``files`` module finds them. Refuses
    (:class:`UnreachedError`) where the made program holds none.
    """
    home = serve_capture_app.served_workspace(folder)
    shown = files.shown_files(home)
    folders: dict[str, list[str]] = {}
    for path in shown:
        parts = path.split("/")
        for depth, name in enumerate(parts):
            inside = "/".join(parts[:depth]) or "."
            folders.setdefault(name, [])
            if inside not in folders[name]:
                folders[name].append(inside)
    query = f"{base}?page={FILES}"
    if state == "many":
        by_folder = Counter(path.rpartition("/")[0] or "." for path in shown)
        many = [x for x, n in by_folder.items() if n > 1]
        if many:
            return f"{query}&folder={urllib.parse.quote(many[0])}"
        raise UnreachedError(
            "the made program holds no folder with more than one file"
        )
    if state == "same_name":
        shared = [where for where in folders.values() if len(where) > 1]
        if shared:
            return f"{query}&folder={urllib.parse.quote(shared[0][0])}"
        raise UnreachedError(
            "the made program holds no name two folders share"
        )
    computer = traitform_store.folders_of(home, {})
    for path in shown:
        try:
            unshown = files.file_to_read(computer, path).shown_as is None
        except traitform_store.PlaceRefusedError:
            continue
        if unshown:
            inside = path.rpartition("/")[0] or "."
            return (
                f"{query}&folder={urllib.parse.quote(inside)}"
                f"&file={urllib.parse.quote(path)}"
            )
    raise UnreachedError(
        "the made program holds no file the window cannot show"
    )


THING_PAGES = {"the worst one": "home/images", "what was wrong": "home/images"}
"""The page a row's ``opens`` leads to where it names a thing and not a page: the made programs'
problems are their datasets', and a dataset's page is Images (the lead's rule for B1's rows;
screens.yaml's Images holds the datasets)."""


def later_opening(row: Row, design: Design) -> str | None:
    """Return the verdict of ``row``'s opening where a later build makes the page it opens.

    The page is the one screens.yaml names by ``row.opens``, or the thing's page of
    :data:`THING_PAGES`; ``None`` where the build itself makes it. Refuses an ``opens`` that
    names neither.
    """
    if row.opens is None:
        return None
    page = design.named.get(row.opens) or THING_PAGES.get(row.opens)
    if page is None:
        raise WalkError(
            f"{row.key} opens {row.opens}, which names no page the walk knows"
        )
    built = design.built_in[page]
    if int(built[1:]) <= int(design.build[1:]):
        return None
    return f"later, {built}: build-map.yaml places {page} in {built}"


FILE_PLACES = ("many", "same_name", "cannot be shown here")
"""The states of File that the walk opens a folder or a file of the made program to see."""


async def _lead_to(seat: Seat, row: Row) -> None:
    """Do what a person does on the opened page before ``row``'s words show.

    The first run's dialog opens as its page starts, so the page's own step lies under it until
    Escape leaves it, and the name is asked once the first question has an answer. A file is
    found gone when it is moved after Files listed it. A folder with many files, a name two
    folders share and a file the window cannot show are opened where the made program holds
    them (:func:`file_place`).
    """
    if seat.program == FIRST and row.step is not None:
        await seat.window.key("Escape")
    if seat.program == FIRST and row.part == "Person":
        await seat.window.press("[role=dialog] [role=radio]")
    if row.part == "File" and row.state in FILE_PLACES:
        await seat.window.go(file_place(seat.folder, seat.base, row.state))
    if row.part == "File" and row.state == "not_found":
        (serve_capture_app.served_workspace(seat.folder) / MOVED).unlink()
        await seat.window.press(f'.file-list button.row:has-text("{MOVED}")')


async def meet_row(seat: Seat, row: Row, design: Design) -> str | None:
    """Read ``row`` in the window and return why it fails, or ``None`` where it holds."""
    if row.key in UNREACHED_ROWS:
        raise UnreachedError(UNREACHED_ROWS[row.key])
    if row.part == "File" and row.state == "not_found":
        (serve_capture_app.served_workspace(seat.folder) / MOVED).write_text(
            "The walk removes this file before it opens.", encoding="utf-8"
        )
    scope = await seat.open(row.at)
    await _lead_to(seat, row)
    if row.nothing is not None:
        bare = await seat.window.read(str, _BARE, page_of(row.at))
        there = named(row.part).search(bare)
        return f"{row.at} names it: {there.group()}" if there else None
    if row.says is None:
        raise WalkError(f"program.yaml gives {row.key} no words")
    said = pattern(row.says)
    if row.part == "File" and row.says == "{name}":
        said = _files_on_disk(seat) or "(?!)"
    later = later_opening(row, design)
    opens = None if later else row.opens
    asked = [scope, said, row.step, opens]
    found = await seat.window.read(dict, _BESIDE, asked)
    if not found:
        words = (await seat.window.words(scope)).strip().replace("\n", " | ")
        return f'"{row.says}" is not in view on {row.at}, which says: {words[:200]}'
    wrong = []
    if row.step is not None:
        step = found["step"]
        if step is None:
            wrong.append(f"no {row.step} beside it")
        elif step["off"] and row.step not in design.waiting:
            wrong.append(
                f"{row.step} cannot act: {step['why'] or 'and says no why'}"
            )
        elif not step["off"] and not await _changes(seat, "[data-walk-step]"):
            wrong.append(f"{row.step} does nothing")
    if row.end is not None:
        everything = await seat.window.words(scope) + "\n".join(
            await seat.window.read(list, _TIPS)
        )
        if row.end.lower() not in everything.lower():
            wrong.append(f"it does not say: {row.end}")
    if later:
        await seat.note(
            "row", f"{row.key}, its opening", None, later=later, at=row.at
        )
    elif opens is not None:
        if not found["link"]:
            wrong.append(f"its words are no link, and should open {row.opens}")
        else:
            await seat.open(row.at)
            await seat.window.read(dict, _BESIDE, asked)
            if not await _changes(seat, "[data-walk-link]"):
                wrong.append(
                    f"its words open nothing, and should open {row.opens}"
                )
    return "; ".join(wrong) or None


def presses(row: Row) -> bool:
    """Answer whether meeting ``row`` presses a control or changes the program's folder."""
    return (
        row.step is not None
        or row.opens is not None
        or (row.part == "Person" and row.program == FIRST)
        or (row.part == "File" and row.state == "not_found")
    )


async def meet_rows(seat: Seat, design: Design, pressing: bool) -> None:
    """Read each row of program.yaml this program is to show that :func:`presses` or not."""
    for row in design.rows:
        if row.program != seat.program or presses(row) != pressing:
            continue
        try:
            wrong = await meet_row(seat, row, design)
        except UnreachedError as why:
            await seat.note(
                "row", row.key, None, unreached=str(why), at=row.at
            )
            continue
        except WalkError as failed:
            wrong = f"the walk could not go on: {failed}"
        await seat.note("row", row.key, wrong, at=row.at)


def views_of(design: Design, program: str) -> tuple[str, ...]:
    """Return the build's views a program opens: the first run opens Overview alone."""
    return (OVERVIEW,) if program == FIRST else design.pages


_RESTORE = """(kept) => {
  localStorage.clear();
  for (const [k, v] of Object.entries(JSON.parse(kept))) localStorage.setItem(k, v);
  return true;
}"""
"""Put back what the browser kept, as ``JSON.stringify(localStorage)`` answered it."""


async def press_all(window: Window, address: str) -> list[dict[str, Any]]:
    """Count the controls of the view at ``address`` and press each that can act, from the view.

    Each control gets what it did: ``disabled``, ``field`` for a field, which takes what is
    typed, ``here`` for the link to the page the window is on, ``led to <page>`` where the page
    changed,
    ``acted`` where anything else did, ``chosen`` for a press that changed nothing on what is
    already chosen (:data:`CHOSEN`, or a link to a pane already open, which acts once the panes
    are closed), ``nothing``, ``moved`` where the view opened again holds another control in its
    place, or ``refused: <why>`` where the browser could not press it. The view is opened again,
    with what the browser kept as it was, before each press that follows one that changed what
    the window shows.
    """
    kept = await window.read(str, "() => JSON.stringify(localStorage)")
    controls: list[dict[str, Any]] = await window.read(
        list, _CONTROLS, CONTROL, CHOSEN
    )
    changed = False
    for control in controls:
        if control["off"]:
            control["did"] = "disabled"
            continue
        if control["field"] or control["here"]:
            control["did"] = "field" if control["field"] else "here"
            continue
        if changed:
            await window.read(bool, _RESTORE, kept)
            await window.go(address)
        again = await window.read(list, _CONTROLS, CONTROL, CHOSEN)
        i = control["i"]
        if i >= len(again) or again[i]["name"] != control["name"]:
            control["did"] = "moved"
            changed = True
            continue
        before = await window.read(dict, _SIGHT)
        try:
            await window.press(f'[data-walk-i="{i}"]')
        except WalkError as refused:
            control["did"] = f"refused: {refused}"
            changed = True
            continue
        after = await window.read(dict, _SIGHT)
        changed = after != before
        control["did"] = (
            f"led to {after['page']}"
            if after["page"] != before["page"]
            else "acted"
            if changed
            else "chosen"
            if control["chosen"] or await _opens_a_pane_open(window, control)
            else "nothing"
        )
        changed = changed or control["did"] == "chosen"
    await window.read(bool, _RESTORE, kept)
    await window.go(address)
    return controls


OPEN_PANE = ".top [data-command][aria-pressed=true]"
"""The button of a pane that is open, in the top bar."""


async def _opens_a_pane_open(window: Window, control: dict[str, Any]) -> bool:
    """Close the open panes and press ``control`` again; answer whether it opens a pane then."""
    if not await window.count(OPEN_PANE):
        return False
    while await window.count(OPEN_PANE):
        await window.press(OPEN_PANE)
    again = await window.read(list, _CONTROLS, CONTROL, CHOSEN)
    same = [c["i"] for c in again if c["name"] == control["name"]]
    if not same:
        return False
    await window.press(f'[data-walk-i="{same[0]}"]')
    return bool(await window.count(OPEN_PANE))


def counted(controls: list[dict[str, Any]]) -> dict[str, int]:
    """Return a view's counts: its controls, and its links, the controls that led to a page."""
    return {
        "controls": len(controls),
        "links": sum(
            str(c.get("did", "")).startswith("led to") for c in controls
        ),
    }


async def look_at_views(seat: Seat, design: Design) -> None:
    """Open each of the build's views, take its picture, and count and press its controls."""
    for view in views_of(design, seat.program):
        await seat.open(view)
        shot = await seat.window.shot(view)
        address = await seat.window.read(str, "() => location.href")
        controls = await press_all(seat.window, address)
        if view == NOTIFICATIONS:
            await seat.open(view)
        seat.views[view] = controls
        dead = [c["name"] for c in controls if c["did"] == "nothing"]
        unsaid = [
            c["name"]
            for c in controls
            if c["did"] == "disabled" and not c["why"]
        ]
        wrong = [f"does nothing: {', '.join(dead)}"] * bool(dead) + [
            f"disabled with no reason: {', '.join(unsaid)}"
        ] * bool(unsaid)
        counts = counted(controls)
        await seat.note(
            "view",
            view,
            "; ".join(wrong) or None,
            shot=shot,
            controls=counts["controls"],
            links=counts["links"],
        )


class UnreachedError(Exception):
    """A line, or a part of one, the walk cannot reach on the build's pages, and why."""


async def _boxes(seat: Seat, selector: str) -> list[list[float]]:
    """Return the boxes of the visible elements ``selector`` finds."""
    return await seat.window.read(list, _BOXES, selector)


async def _all_words(seat: Seat, design: Design) -> str:
    """Return every word the build's views show at rest, with every reason and tip."""
    said = []
    for view in views_of(design, seat.program):
        said.append(await seat.window.words(await seat.open(view)))
        said.extend(await seat.window.read(list, _TIPS))
    return "\n".join(said)


LACKS = r"[^.\n]*\b(?:not built|not yet built|not available yet)\b[^.\n]*"
"""Words that say the platform lacks a thing, which R68 forbids on a page."""

_REASONS = """() => [...document.querySelectorAll('[data-why], [data-tip]')]
  .filter((x) => x.getClientRects().length)
  .map((x) => [
    x.getAttribute('data-command') || x.getAttribute('aria-label') || x.innerText.trim(),
    x.getAttribute('data-why') || x.getAttribute('data-tip'),
  ])"""
"""Each reason and tip in sight, with the name of the control that holds it."""


async def r68(seat: Seat, design: Design) -> str | None:
    """Fail where a page says the platform lacks a thing, but the build's waiting commands.

    The owner's decision in build-map.yaml's ``decisions``, "A command that a later build makes
    stands disabled with the words "Not built yet" until that build, and R68 holds for every
    other word on a page", exempts each command of :attr:`Design.waiting` from R68. Every other
    word a view shows at rest, and every other reason and tip, is read against it.
    """
    wrong: set[str] = set()
    for view in views_of(design, seat.program):
        words = await seat.window.words(await seat.open(view))
        reasons = await seat.window.read(list, _REASONS)
        wrong.update(says_it_lacks(view, words, reasons, design.waiting))
    return (
        f"it says the platform lacks it: {'; '.join(sorted(wrong))}"
        if wrong
        else None
    )


def says_it_lacks(
    view: str,
    words: str,
    reasons: list[list[str]],
    waiting: frozenset[str],
) -> list[str]:
    """Return what on ``view`` says the platform lacks a thing, against R68.

    ``words`` is what the view shows at rest and ``reasons`` each control's name with its reason
    or tip. A reason of a command in ``waiting`` is the build's own "Not built yet" and passes.
    """
    return [f"{view}: {x.strip()}" for x in re.findall(LACKS, words, re.I)] + [
        f"{name}: {reason}"
        for name, reason in reasons
        if name not in waiting and re.search(LACKS, reason, re.I)
    ]


async def r1(seat: Seat, design: Design) -> str | None:
    """Fail where the top bar's or the row's controls stand on more than one line."""
    wrong = []
    for view in views_of(design, seat.program):
        await seat.open(view)
        for bar in (".top", ".thin"):
            boxes = await _boxes(seat, f"{bar} :is({CONTROL})")
            if not boxes:
                continue
            middles = [(b[1] + b[3]) / 2 for b in boxes]
            least = min(b[3] - b[1] for b in boxes)
            if max(middles) - min(middles) > least / 2:
                wrong.append(f"{bar} wraps on {view}")
    return "; ".join(wrong) or None


async def r2(seat: Seat, design: Design) -> str | None:
    """Fail where the pane's box cuts its words at its first size."""
    if seat.program == FIRST:
        raise UnreachedError("the first run shows no pane")
    await seat.open(NOTIFICATIONS)
    cut = await seat.window.read(list, _CUT)
    return f"cut: {'; '.join(cut)}" if cut else None


async def r3(seat: Seat, design: Design) -> str | None:
    """Fail where the pane does not dock, close and open again by its button."""
    if seat.program == FIRST:
        raise UnreachedError("the first run shows no pane")
    await seat.open(NOTIFICATIONS)
    if not await seat.window.count(
        ".flexlayout__layout [data-pane=notifications]"
    ):
        return "the pane is not docked"
    await seat.window.press('[data-command="Notifications"]')
    if await seat.window.count("[data-pane=notifications]"):
        return "its button does not close it"
    await seat.window.press('[data-command="Notifications"]')
    if not await seat.window.count("[data-pane=notifications]"):
        return "its button does not open it again"
    return None


async def r4(seat: Seat, design: Design) -> str | None:
    """Fail where the pane does not fill the height the page has."""
    if seat.program == FIRST:
        raise UnreachedError("the first run shows no pane")
    await seat.open(NOTIFICATIONS)
    pane = await _boxes(seat, "[data-pane=notifications]")
    page = await _boxes(seat, "[data-page]")
    if not pane or not page:
        return "there is no pane or no page to set it against"
    high, room = pane[0][3] - pane[0][1], page[0][3] - page[0][1]
    if high < room - 2:
        return f"the pane is {high:.0f} px tall, the page {room:.0f}"
    raise UnreachedError(
        "Notifications fills the page's height; the agent's and Help's panes are a later "
        "build's"
    )


async def r6(seat: Seat, design: Design) -> str | None:
    """Fail where the panes' buttons do not stand in the order Agent, Notifications, Help."""
    if seat.program == FIRST:
        raise UnreachedError(
            "the first run shows no button of a pane but Help"
        )
    await seat.open(OVERVIEW)
    lefts = []
    for name in ("Agent", "Notifications", "Help"):
        box = await _boxes(seat, f'.top [data-command="{name}"]')
        if not box:
            return f"the top bar has no {name}"
        lefts.append(box[0][0])
    if lefts != sorted(lefts):
        return (
            "the buttons do not stand in the order Agent, Notifications, Help"
        )
    raise UnreachedError(
        "the order holds; several panes in one column are not reachable, since "
        "Notifications is the one pane the build makes"
    )


async def r8(seat: Seat, design: Design) -> str | None:
    """Fail where the five places, their pages with counts, or Files by the name are missing."""
    if seat.program == FIRST:
        raise UnreachedError("the first run shows no row of pages")
    await seat.open(OVERVIEW)
    places = await seat.window.read(list, _TEXTS, ".top nav.places button")
    pages = await seat.window.read(list, _TEXTS, ".thin nav :is(button, span)")
    wrong = []
    if len(places) != 5:
        wrong.append(
            f"the top bar holds {len(places)} places: {', '.join(places)}"
        )
    if not any(re.search(r"\d", page) for page in pages):
        wrong.append(f"the row's pages carry no count: {', '.join(pages)}")
    await seat.window.press('.top [aria-label="Institution"]')
    items = await seat.window.read(list, _TEXTS, "[role=menu] [role=menuitem]")
    if not any(item.startswith("Files") for item in items):
        wrong.append("the institution's name holds no Files")
    return "; ".join(wrong) or None


async def r9(seat: Seat, design: Design) -> str | None:
    """Fail where a file listed in Files does not open in the window."""
    if seat.program in (FIRST, "empty"):
        raise UnreachedError(f"the {seat.program} program has no file to open")
    await seat.open(FILES)
    row = ".file-list button.row:not([aria-disabled])"
    file = f"{row}:has(svg.lucide-file)"
    if not await seat.window.count(file) and await seat.window.count(row):
        await seat.window.press(row)
    if not await seat.window.count(file):
        return "Files lists no file in its folder or the folder first listed"
    await seat.window.press(file)
    if not await seat.window.count("section.reader"):
        return "the file did not open in the window"
    raise UnreachedError(
        "a file opens in the window; a path in the agent's pane is not reachable, since that "
        "pane is a later build's"
    )


async def r10(seat: Seat, design: Design) -> str | None:
    """Fail where what is wrong does not stay, or Overview and the pane count it apart."""
    if seat.program != "trouble":
        raise UnreachedError(
            "only the program in trouble has what is wrong at its start"
        )
    scope = await seat.open(NOTIFICATIONS)
    said = await seat.window.words(scope)
    await asyncio.sleep(KEPT_S)
    if await seat.window.words(scope) != said:
        return f"the pane's words changed within {KEPT_S} s with nothing done"
    overview = await seat.window.words("[data-page] aside")
    counts = [re.search(r"(\d+) problems?", x) for x in (overview, said)]
    if None in counts or len({x.group(1) for x in counts if x}) != 1:
        return f"Overview and the pane do not give one count: {[x and x.group() for x in counts]}"
    return None


async def r13(seat: Seat, design: Design) -> str | None:
    """Fail where a view has a Layout button."""
    for view in views_of(design, seat.program):
        await seat.open(view)
        if await seat.window.count(
            '[aria-label="Layout"], [data-command="Layout"]'
        ):
            return f"{view} has a Layout button"
    return None


def _never_said(
    words: str, what: str
) -> Callable[[Seat, Design], Awaitable[str | None]]:
    """Return a check that fails where the build's views show what ``words`` matches."""

    async def check(seat: Seat, design: Design) -> str | None:
        """Fail where the build's views show what the line forbids."""
        found = re.findall(words, await _all_words(seat, design), re.I)
        return f"{what}: {', '.join(sorted(set(found)))}" if found else None

    return check


def _cannot(why: str) -> Callable[[Seat, Design], Awaitable[str | None]]:
    """Return a check the walk cannot make, which says ``why``."""

    async def check(seat: Seat, design: Design) -> str | None:
        """Say why the walk cannot make the check."""
        raise UnreachedError(why)

    return check


async def r48(seat: Seat, design: Design) -> str | None:
    """Fail where the views show a bucket, a staging id, a digest, a stem or a tool name."""
    said = await _all_words(seat, design)
    listed = await asyncio.to_thread(tool_listing)
    tools = "|".join(re.escape(t.name) for t in listed)
    found = re.findall(
        r"\b(?:bucket|staging|digest|stem)s?\b|\b[0-9a-f]{32,}\b", said, re.I
    ) + re.findall(rf"\b(?:{tools})\b", said)
    return f"it shows {', '.join(sorted(set(found)))}" if found else None


async def r69(seat: Seat, design: Design) -> str | None:
    """Fail where no place is named Inference or the window says run a model."""
    said = await _all_words(seat, design)
    if not re.search(r"\bInference\b", said):
        return "no place is named Inference"
    if re.search(r"run a model", said, re.I):
        return "it says run a model"
    raise UnreachedError(
        "the place is named Inference; Run inference is on a later build's page"
    )


async def r71(seat: Seat, design: Design) -> str | None:
    """Fail where the first view of a page is not dark."""
    wrong = []
    for view in views_of(design, seat.program):
        await seat.open(view)
        light = float(await seat.window.read(str, _GROUND))
        if light > DARK:
            wrong.append(f"{view} is {light:.2f} light")
    return "; ".join(wrong) or None


async def r72(seat: Seat, design: Design) -> str | None:
    """Fail where a bar above the content is empty for over a third of the window's width."""
    wrong = []
    for view in views_of(design, seat.program):
        await seat.open(view)
        for bar in (".top", ".thin"):
            boxes = sorted(await _boxes(seat, f"{bar} > *, {bar} > * > *"))
            if not boxes:
                continue
            edge, widest = 0.0, 0.0
            for left, _, right, _ in boxes:
                widest = max(widest, left - edge)
                edge = max(edge, right)
            widest = max(widest, seat.width - edge)
            if widest > seat.width / 3:
                wrong.append(f"{bar} on {view} is empty for {widest:.0f} px")
    return "; ".join(wrong) or None


async def r73(seat: Seat, design: Design) -> str | None:
    """Fail where the institution's name does not stand beside the logo on the places' row."""
    if seat.program == FIRST:
        raise UnreachedError("the first run has no institution named yet")
    await seat.open(OVERVIEW)
    logo = await _boxes(seat, ".top .logo")
    name = await _boxes(seat, '.top [aria-label="Institution"]')
    places = await _boxes(seat, ".top nav.places")
    if not (logo and name and places):
        return (
            "the top bar lacks the logo, the institution's name or the places"
        )
    beside = name[0][0] - logo[0][2] < 24
    middle = (name[0][1] + name[0][3]) / 2 - (places[0][1] + places[0][3]) / 2
    if beside and abs(middle) < 8:
        return None
    return "the name does not stand beside the logo, on the places' row"


async def r74(seat: Seat, design: Design) -> str | None:
    """Fail on a command over three words, a heading over four, or a sentence over 20."""
    wrong = []
    for view in views_of(design, seat.program):
        scope = await seat.open(view)
        commands = await seat.window.read(list, _TEXTS, "[data-command]")
        heads = await seat.window.read(list, _TEXTS, "h1, h2, h3")
        words = await seat.window.words(scope)
        wrong += [
            f"{view}: command {c}" for c in commands if len(c.split()) > 3
        ]
        wrong += [f"{view}: heading {h}" for h in heads if len(h.split()) > 4]
        wrong += [
            f"{view}: sentence {s[:80]}"
            for s in re.split(r"(?<=[.!?])\s+|\n", words)
            if len(s.split()) > 20
        ]
    return "; ".join(wrong) or None


async def r87(seat: Seat, design: Design) -> str | None:
    """Fail where all orchards, then one, then all again are not shown by the view.

    The person's view may open on part of the place, so Clear view comes first.
    """
    if seat.program != "large":
        raise UnreachedError(
            "the large program holds the several orchards this line asks for"
        )
    await seat.open(OVERVIEW)
    if not await seat.window.count("[data-ladder-panel]"):
        await seat.window.press("[data-view-line] .view-words")
    rows = "[data-page] .matrix .orchard"
    await seat.window.press('[data-command="Clear view"]')
    every = await seat.window.count(rows)
    await seat.window.press(
        "[data-ladder=place] .view-node:not(:first-child) .tick >> nth=-1"
    )
    one = await seat.window.count(rows)
    await seat.window.press('[data-command="Clear view"]')
    again = await seat.window.count(rows)
    if not (one == 1 and again == every > 1):
        return f"all show {every} orchards, one {one}, and all again {again}"
    raise UnreachedError(
        "one orchard and then all hold; two orchards with one plot number are not "
        "reachable, since no page of the build shows plots"
    )


async def r89(seat: Seat, design: Design) -> str | None:
    """Fail where the views name the plant database's or the field app's own system."""
    said = await _all_words(seat, design)
    found = sorted(set(re.findall(r"BreedBase|TreeScribe", said)))
    if found:
        return f"it names {', '.join(found)}"
    raise UnreachedError(
        "no system is named; the small program's way from a folder of images to an "
        "exported value is not reachable, since import and export are later builds'"
    )


LINES: dict[str, Callable[[Seat, Design], Awaitable[str | None]]] = {
    "R1": r1,
    "R2": r2,
    "R3": r3,
    "R4": r4,
    "R6": r6,
    "R8": r8,
    "R9": r9,
    "R10": r10,
    "R13": r13,
    "R46": _never_said(r"\b(?:user|person):\s*\S+", "a name has a prefix"),
    "R48": r48,
    "R49": _cannot(
        "one word for each thing is held by questions/words.py, as R91 is"
    ),
    "R57": _cannot(
        "the design sheet's Shows for is written in words this walk does not read"
    ),
    "R66": _cannot(
        "parts.yaml's links join things the build's pages do not show, and the walk does not "
        "read parts.yaml"
    ),
    "R68": r68,
    "R69": r69,
    "R70": _never_said(r"\brests on\b", "it says rests on"),
    "R71": r71,
    "R72": r72,
    "R73": r73,
    "R74": r74,
    "R87": r87,
    "R88": _cannot(
        "the names, counts and dates of the real projects are not the walk's to read"
    ),
    "R89": r89,
    "R91": _cannot(
        "questions/words.py takes each text with the program's own names written "
        "{name}, and the walk does not write them so"
    ),
}
"""The lines of refusals.md marked walk or text that concern the window, its first run, its
Overview, its Files and its Notifications pane, each met in one window. :data:`OVER_ALL` names
those met over every window at once; any other line marked walk or text is left to the build
that makes what it concerns."""

OVER_ALL = ("R65", "R67", "R81", "R83", "R86")
"""The lines met over every window at once, by :func:`over_all`."""


PRESSING_LINES = frozenset({"R3", "R8", "R9", "R87"})
"""The lines of :data:`LINES` whose check presses a control."""


async def meet_lines(seat: Seat, design: Design, pressing: bool) -> None:
    """Meet each line of :data:`LINES` in this window that is of :data:`PRESSING_LINES` or not."""
    for line, check in LINES.items():
        if (line in PRESSING_LINES) != pressing:
            continue
        try:
            wrong = await check(seat, design)
        except UnreachedError as why:
            await seat.note("line", line, None, unreached=str(why))
            continue
        except WalkError as failed:
            wrong = f"the walk could not go on: {failed}"
        await seat.note("line", line, wrong)


def over_all(design: Design, found: list[Verdict]) -> list[Verdict]:
    """Return the verdicts of the lines met over every window: those of :data:`OVER_ALL`."""
    done = {
        x.name
        for x in found
        if x.kind == "task"
        and not x.wrong
        and x.how
        and x.how.startswith("done")
    }
    undone = sorted({f"task {n}" for n in design.tasks} - done)
    rows = [x for x in found if x.kind == "row"]
    failed = sorted({x.name for x in rows if x.wrong})
    unreached = sorted({x.name for x in rows if x.unreached})
    walked = {(x.program, x.name) for x in rows}
    missed = sorted(
        {r.key for r in design.rows if (r.program, r.key) not in walked}
    )
    dead = sorted(
        {
            f"{x.name} in {x.program} at {x.width}"
            for x in found
            if x.kind == "view" and x.wrong and "does nothing" in x.wrong
        }
    )
    pairs: dict[str, dict[str, Row]] = {}
    for row in design.rows:
        if row.state in ("none", "not_found"):
            pairs.setdefault(row.part, {})[row.state] = row
    alike = sorted(
        part
        for part, pair in pairs.items()
        if len(pair) == 2
        and (
            pair["none"].says == pair["not_found"].says
            or pair["none"].key in failed
            or pair["not_found"].key in failed
        )
    )
    wrong = {
        "R65": f"not done in any program: {', '.join(undone)}"
        if undone
        else None,
        "R67": f"a control does nothing: {'; '.join(dead)}" if dead else None,
        "R81": "; ".join(
            [f"failed: {', '.join(failed)}"] * bool(failed)
            + [f"not reached: {', '.join(unreached)}"] * bool(unreached)
            + [f"walked in no program: {', '.join(missed)}"] * bool(missed)
        )
        or None,
        "R83": f"none and not found are not told apart: {', '.join(alike)}"
        if alike
        else None,
        "R86": f"a command does nothing: {'; '.join(dead)}" if dead else None,
    }
    return [
        Verdict("line", "all", 0, line, said) for line, said in wrong.items()
    ]


def left_to_later(design: Design) -> list[Verdict]:
    """Return the lines marked walk or text that neither :data:`LINES` nor :data:`OVER_ALL` meet."""
    return [
        Verdict(
            "line",
            "all",
            0,
            line,
            None,
            unreached=f"left to the build that makes what it concerns: {checked}",
        )
        for line, checked in design.lines.items()
        if re.match(r"(walk|text)\b|look, and walk", checked)
        and line not in LINES
        and line not in OVER_ALL
    ]


def _browser(shots: Path, width: int) -> StdioServerParameters:
    """Return how the pinned browser server starts for a window ``width`` pixels wide."""
    server = cross_family_ask.BROWSER_SERVER
    return StdioServerParameters(
        command=str(server["command"]),
        args=[
            *server["args"],
            *BROWSER_ARGS,
            "--viewport-size",
            f"{width}x{round(width * TALL)}",
            "--output-dir",
            str(shots),
        ],
        cwd=str(shots),
    )


def make_program(program: str, folder: Path) -> dict[str, str]:
    """Make ``program`` in ``folder`` with the console, and return the settings it printed.

    ``folder`` is made where it is not there. The first run is ``folder`` with nothing in it,
    and no settings. Refuses (``SystemExit``) what the console refuses, with what it said.
    """
    folder.mkdir(parents=True, exist_ok=True)
    if program == FIRST:
        return {}
    made = subprocess.run(
        [
            sys.executable,
            "-m",
            "traitform_web.cli",
            "institution",
            "make-program",
            program,
            str(folder),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if made.returncode != 0:
        raise SystemExit(
            f"the console did not make {program}: {made.stderr.strip()}"
        )
    return dict(json.loads(made.stdout))


async def enter(window: Window, way_in: str) -> None:
    """Open ``way_in``, and choose the first person where the window asks who is working."""
    await window.go(way_in)
    asked = f'[data-form="{own_words("whoIsWorking")}"]'
    people = f"{asked} [role=radio]"
    if await window.count(people):
        await window.press(people)
        await window.press(f"{asked} .cmd.main")
        await window.read(bool, _READY)


@contextlib.asynccontextmanager
async def _seated(
    program: str, width: int, port: int, out: Path, kept: Seat | None
) -> AsyncIterator[Seat]:
    """Make ``program``, serve it on ``port``, and enter it in a new window ``width`` wide.

    The seat adds what it finds to ``kept``'s verdicts and views where one is given. The
    program's folder is deleted once its server stops.
    """
    folder = out / "programs" / f"{program}-{width}"
    shots = out / "shots"
    shots.mkdir(parents=True, exist_ok=True)
    served = serve_capture_app.start(
        folder, make_program(program, folder), port
    )
    try:
        async with (
            stdio_client(_browser(shots, width)) as (reading, writing),
            ClientSession(reading, writing) as session,
        ):
            await session.initialize()
            window = Window(session, f"{program}-{width}")
            seat = Seat(
                window,
                program,
                width,
                f"http://{LOOPBACK_HOST}:{served.port}/",
                folder,
            )
            if kept is not None:
                seat.found, seat.views = kept.found, kept.views
            await enter(window, served.way_in(WAY_IN_S))
            yield seat
    finally:
        serve_capture_app.stop(folder)
        shutil.rmtree(folder)


async def walk_seat(
    design: Design, program: str, width: int, port: int, out: Path
) -> Seat:
    """Walk ``program`` in a window ``width`` pixels wide, served on ``port``.

    The rows, lines and tasks are met on one program as made, and the views are pressed on
    another made afresh, so that what the tasks changed is not what the views show.
    """
    async with _seated(program, width, port, out, None) as seat:
        for pressing in (False, True):
            await meet_rows(seat, design, pressing)
            await meet_lines(seat, design, pressing)
        if program != FIRST:
            await do_tasks(seat, design)
    async with _seated(program, width, port, out, seat) as fresh:
        await look_at_views(fresh, design)
    return seat


def _seat_file(out: Path, program: str, width: int) -> Path:
    """Return where the walk of ``program`` at ``width`` is kept under ``out``."""
    return out / "seats" / f"{program}-{width}.json"


def walk_build(
    design: Design,
    out: Path,
    chosen: tuple[str, ...],
    widths: tuple[int, ...],
    port: int,
) -> int:
    """Walk ``design``'s build over each program of ``chosen`` at each of ``widths``.

    Each window is served on its own port, counting up from ``port``, and kept as a file under
    ``out/seats``; a window already kept there is not walked again. Then writes ``walk.json``
    under ``out`` over every window kept, prints each verdict, and returns 1 when any fails,
    else 0. The lines met over every window are met once every program is kept at every
    width, and otherwise are said not to be reached. Refuses a host the server cannot be
    stopped on, and a kept window of another build.
    """
    serve_capture_app.refuse_unstoppable_host()
    for program in chosen:
        for width in widths:
            kept = _seat_file(out, program, width)
            if kept.exists():
                continue
            seat = asyncio.run(walk_seat(design, program, width, port, out))
            port += 1
            kept.parent.mkdir(parents=True, exist_ok=True)
            kept.write_text(
                json.dumps(
                    {
                        "build": design.build,
                        "found": [dataclasses.asdict(x) for x in seat.found],
                        "views": seat.views,
                    },
                    indent=2,
                ),
                encoding="utf-8",
            )
    found: list[Verdict] = []
    views: dict[str, list[dict[str, Any]]] = {}
    walked = set()
    for kept in sorted((out / "seats").glob("*.json")):
        seat_record = json.loads(kept.read_text(encoding="utf-8"))
        if seat_record["build"] != design.build:
            raise SystemExit(f"{kept} is a walk of {seat_record['build']}")
        walked_program, walked_width = kept.stem.rsplit("-", 1)
        walked.add((walked_program, int(walked_width)))
        found += [Verdict(**x) for x in seat_record["found"]]
        for view, controls in seat_record["views"].items():
            views[f"{walked_program}/{walked_width}/{view}"] = controls
    every = {(p, w) for p in PROGRAMS for w in WIDTHS}
    if walked >= every:
        found += over_all(design, found)
    else:
        found += [
            Verdict(
                "line",
                "all",
                0,
                line,
                None,
                unreached=f"{len(every - walked)} windows are not walked yet",
            )
            for line in OVER_ALL
        ]
    found += left_to_later(design)
    record = {
        "build": design.build,
        "pages": design.pages,
        "found": [dataclasses.asdict(x) for x in found],
        "views": views,
    }
    (out / "walk.json").write_text(
        json.dumps(record, indent=2), encoding="utf-8"
    )
    print()
    for verdict in found:
        print(verdict.said())
    failed = sum(bool(x.wrong) for x in found)
    print(
        f"\n{len(found) - failed} of {len(found)} hold, are not reached or wait for a later build"
    )
    return 1 if failed else 0


def mockup_address(address: str, program: str, view: str) -> str:
    """Return the mockup's address of ``view`` over ``program``, in its dark theme."""
    page = OVERVIEW if view == NOTIFICATIONS else view
    panes = "&panes=notifications" if view == NOTIFICATIONS else ""
    return f"{address}?theme=dark&program={program}&page={page}{panes}"


async def _count_mockup(
    address: str, program: str, width: int, views: tuple[str, ...], shots: Path
) -> dict[str, list[dict[str, Any]]]:
    """Count and press each of ``views`` of the mockup over ``program`` at ``width``."""
    async with (
        stdio_client(_browser(shots, width)) as (reading, writing),
        ClientSession(reading, writing) as session,
    ):
        await session.initialize()
        window = Window(session, f"mockup-{program}-{width}")
        views_counted = {}
        for view in views:
            at = mockup_address(address, program, view)
            await window.go(at)
            await window.shot(view)
            views_counted[view] = await press_all(window, at)
        return views_counted


def count_mockup(
    address: str,
    walked: Path,
    out: Path,
    chosen: tuple[str, ...],
    widths: tuple[int, ...],
) -> int:
    """Count the mockup's views as the walk in ``walked`` counted the window's; compare them.

    Each program and width is kept under ``out/seats`` and not counted again. Writes
    ``mockup.json`` under ``out``, prints each view's counts in both, each difference by view
    and width and the names of the controls only one of them holds, and returns 0: a difference
    is reported, never a failure.
    """
    record = json.loads(walked.read_text(encoding="utf-8"))
    shots = out / "shots"
    shots.mkdir(parents=True, exist_ok=True)
    pages = tuple(record["pages"])
    mockup: dict[str, list[dict[str, Any]]] = {}
    for program in chosen:
        views = (OVERVIEW,) if program == FIRST else pages
        for width in widths:
            kept = _seat_file(out, program, width)
            if not kept.exists():
                counts = asyncio.run(
                    _count_mockup(address, program, width, views, shots)
                )
                kept.parent.mkdir(parents=True, exist_ok=True)
                kept.write_text(json.dumps(counts, indent=2), encoding="utf-8")
            for view, controls in json.loads(
                kept.read_text(encoding="utf-8")
            ).items():
                mockup[f"{program}/{width}/{view}"] = controls
    (out / "mockup.json").write_text(
        json.dumps(mockup, indent=2), encoding="utf-8"
    )
    print(f"{'view':<34}{'window':>16}{'mockup':>16}  data-to")
    for key, controls in mockup.items():
        window = record["views"].get(key, [])
        theirs = counted(controls)
        mine = counted(window)
        to = sum(bool(c["to"]) for c in controls)
        print(
            f"{key:<34}{mine['controls']:>6} c {mine['links']:>4} l"
            f"{theirs['controls']:>8} c {theirs['links']:>4} l  {to}"
        )
        for kind in ("controls", "links"):
            if mine[kind] != theirs[kind]:
                print(
                    f"  differs: {mine[kind]} {kind} in the window, "
                    f"{theirs[kind]} in the mockup"
                )
        names = Counter(c["name"] for c in window)
        names.subtract(c["name"] for c in controls)
        for side, sign in (("the window", 1), ("the mockup", -1)):
            only = sorted(n for n, k in names.items() if k * sign > 0)
            if only:
                print(f"  only in {side}: {' | '.join(only)}")
    return 0


def main() -> int:
    """Run the command line's subcommand and return its exit code."""
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    commands = parser.add_subparsers(dest="command", required=True)
    person = commands.add_parser(
        "person", help="the scripted walk of one build"
    )
    person.add_argument("--design", type=Path, required=True)
    person.add_argument("--build", required=True)
    person.add_argument("--out", type=Path, required=True)
    person.add_argument(
        "--port",
        type=int,
        required=True,
        help="the first window's port; each next window takes the next one",
    )
    mockup = commands.add_parser(
        "mockup", help="the mockup's views, counted as the window's"
    )
    mockup.add_argument("--address", required=True)
    mockup.add_argument("--walked", type=Path, required=True)
    mockup.add_argument("--out", type=Path, required=True)
    for each in (person, mockup):
        each.add_argument("--program", action="append", choices=PROGRAMS)
        each.add_argument("--width", action="append", type=int, choices=WIDTHS)
    reader = commands.add_parser(
        "reader", help="one cold reader toward a goal"
    )
    reader.add_argument("--goal", type=Path, required=True)
    reader.add_argument("--root", type=Path, required=True)
    reader.add_argument("--out", type=Path, required=True)
    reader.add_argument("--settings", type=Path)
    args = parser.parse_args()
    traitform_store.bind()
    if args.command == "reader":
        settings = (
            {}
            if args.settings is None
            else json.loads(args.settings.read_text(encoding="utf-8"))
        )
        return walk(args.goal, args.root, settings, args.out)
    chosen = tuple(args.program or PROGRAMS)
    widths = tuple(args.width or WIDTHS)
    if args.command == "mockup":
        return count_mockup(
            args.address, args.walked, args.out, chosen, widths
        )
    return walk_build(
        read_design(args.design, args.build),
        args.out,
        chosen,
        widths,
        args.port,
    )


if __name__ == "__main__":
    sys.exit(main())
