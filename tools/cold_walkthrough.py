"""Walk the served web app over made-up programs: a scripted person, or one cold reader.

    python -m tools.cold_walkthrough person --design <folder> --build <build> --out <folder>
        --port <first port> [--program <name> ...] [--width <pixels> ...]
    python -m tools.cold_walkthrough mockup --address <url> --walked <walk.json> --out <folder>
        [--program <name> ...] [--width <pixels> ...]
    python -m tools.cold_walkthrough reader --goal <file> --root <harness root> --out <folder>
        [--settings <file>]

``person`` is the scripted walk of one build. ``--design`` is the folder of the application's
design (``build-map.yaml``, ``build-map.md``, ``program.yaml``, ``refusals.md``,
``design-sheet.md``, ``screens.yaml`` and ``questions/``), which names the build's pages and
panes, the tasks it finishes with the most actions each may take, the commands of its pages that
wait for a later build, the rows of program.yaml on its pages, the lines of refusals.md and the
build of each page. A row's opening of a page a later build makes waits for that build, and its
words are still read. For each program, at :data:`WIDTH` unless ``--width`` names others, it
makes the program with the console, ``traitform institution make-program``, in a new folder under
``<out>``, serves it with ``tools/serve_capture_app.py`` on the next port from ``--port``, enters
by the start key's way in, chooses the first person where the window asks who is working, and
drives a headless browser through the Playwright MCP server ``tools/cold_reader.py`` pins.
The program ``first`` is a folder with nothing in it: the empty program before its institution
is named. In each window, in this order, the walk reads each row of program.yaml that program
is to show on the build's pages and meets the lines of refusals.md :data:`LINES` holds, on the
program as made, those it meets by a press last, moving between views inside the one window it
entered as a person does (:meth:`Seat.open`); holds the views to program.yaml's ``not_offered``
(:func:`meet_offers`); reads every number the views show and fails one shown with neither a
validation nor the words that it has none (:func:`meet_numbers`); does the build's tasks by
their commands, counting each action against its most; and last, on the program made afresh in
a new window, on each of the build's views, counts the controls in sight and presses each one
that can act, from the view as it opened, saying which led to another page, which did something
else, which was already chosen and which did nothing.
It deletes each program's folder once its server stops, writes ``walk.json`` under ``<out>``
with every verdict, every view's controls and each program's own names, a picture of each view
and of each failure under ``<out>/shots``, prints a line for each verdict, and exits 1 when any
fails.

``mockup`` counts the same views of the mockup the window was drawn from, served by the caller
at ``--address``, with the same count and the same presses, keeps each program and width under
``<out>/seats`` so that a count already kept is not made again, and prints for each view and
width its counts beside the window's from ``--walked``, with each difference and the controls
one of the two holds and the other does not. The two are made over different made-up programs,
so a control's name is compared with its program's own names, its days and its counts written
as a row of program.yaml writes them.

``reader`` serves ``<root>``, a harness root holding a program the console made there with the
settings it printed in ``--settings`` (or nothing, a first run), through
``tools/serve_capture_app.py``, and runs one cold reader through ``tools/cold_reader.py``'s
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
import functools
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

import traitform_store
import yaml
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from traitform_mcp.institution import files, programs
from traitform_mcp.web_client import LOOPBACK_HOST, backend_url
from traitform_web.cli import tool_listing
from traitform_web.trust_boundary import SOCKET_PROTOCOL
from websockets.sync.client import connect
from websockets.typing import Subprotocol

from tools import cold_reader, serve_capture_app

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Awaitable, Callable, Mapping

CONDITION = "browser-only"
"""The ``cold_reader`` condition the reader runs under."""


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
            way_in = server.way_in(cold_reader.DEFAULT_TIMEOUT_S)
            meta = cold_reader.run_one(
                walk_id,
                CONDITION,
                f"{goal_bytes.decode('utf-8').rstrip()}\n\n{way_in}\n",
                reader_cwd,
                out,
                cold_reader.DEFAULT_TIMEOUT_S,
                cold_reader.resolve_launch("claude", None, None),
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
"""The widths a window may be opened at, the three design-sheet.md's section "The window" names."""

WIDTH = 1280
"""The width a walk opens its windows at when none is named: the narrowest of :data:`WIDTHS`,
where a row of commands is likeliest to wrap."""

TALL = 9 / 16
"""A window's height for its width: the shape the mockup's own walk opens, in its
``walk/serve.ts``."""

FIRST = "first"
"""program.yaml's name for the empty program before its institution is named."""

PROGRAMS = (FIRST, *get_args(programs.Program))
"""The programs walked: the first run, then the four the console makes."""

OVERVIEW, FILES, NOTIFICATIONS = "home/overview", "home/files", "notifications"
"""The ids screens.yaml gives the pages and the pane the window has."""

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


def _words_ts_months() -> list[str]:
    """Return the months as words.ts writes them in a day, January first."""
    found = re.search(
        r'^const MONTHS =\s*"([^"]+)"\.split\(',
        WORDS_TS.read_text(encoding="utf-8"),
        re.M,
    )
    if found is None:
        raise WalkError("words.ts holds no MONTHS")
    return found.group(1).split()


def date_pattern() -> str:
    """Return what matches a day as words.ts's ``day`` writes one.

    Each of the template's pieces is read from words.ts: the day of the month, the month by
    its word, the year. Refuses a template with any other piece.
    """
    found = re.search(
        r"export function day\(.*?return `([^`]*)`;",
        WORDS_TS.read_text(encoding="utf-8"),
        re.S,
    )
    if found is None:
        raise WalkError("words.ts holds no day")
    pieces = {
        "${date}": r"\d{1,2}",
        "${MONTHS[month]}": f"(?:{'|'.join(_words_ts_months())})",
        "${year}": r"\d{4}",
    }
    said = ""
    for literal, piece in re.findall(
        r"([^$]*)(\$\{[^}]*\}|$)", found.group(1)
    ):
        said += re.escape(literal)
        if piece:
            if piece not in pieces:
                raise WalkError(
                    f"words.ts's day writes {piece}, which the walk does not read"
                )
            said += pieces[piece]
    return said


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
    command: el.getAttribute('data-command'),
    inPage: !!el.closest('[data-page]'),
    inPane: !!el.closest('[data-pane]'),
    under: !!el.closest('[aria-hidden="true"], [inert]'),
    toggle: ['aria-expanded', 'aria-pressed', 'aria-checked'].some((a) => el.hasAttribute(a)),
    off: el.getAttribute('aria-disabled') === 'true' || el.disabled === true,
    field: el.matches('input, select, textarea, [role=combobox]'),
    here: el.hasAttribute('aria-current'),
    chosen: el.matches(chosen),
    why: el.getAttribute('data-why') || '',
    to: el.getAttribute('data-to'),
  }));
}"""
"""Number every control in the window without scrolling, and say each one's name, its command,
whether it stands on the page or in a pane, whether an open dialog hides it, whether it is a
toggle, whether it is disabled, why, and the page the mockup's ``data-to`` says it leads to."""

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

_PAGE_HERE = "() => new URLSearchParams(location.search).get('page') ?? ''"
"""The id of the page the window's address names, empty where it names none."""

_INSIDE_FILES = (
    "() => { const q = new URLSearchParams(location.search);"
    " return (q.get('folder') ?? '.') !== '.' || q.has('file'); }"
)
"""Whether the address holds a folder inside the institution's own, or a file."""

QUIET_MS = 900
"""How long a page's words stay the same before it counts as settled: provisional, twice the
longest pause between two changes of its words, 438 ms, measured on Overview and Files of the
large program and the program in trouble at 1280 pixels on this laptop."""

SETTLED_MS = 10_000
"""The longest a page is given to settle before it is refused: provisional, twenty times the
slowest page in the same measurement, whose words last changed 515 ms after its address was
opened."""

_READY = """async ([quiet, most]) => {
  let last = -1;
  for (let waited = 0; waited <= most; waited += quiet) {
    const there = document.querySelector('[data-page], [role=dialog]');
    const n = document.body.innerText.length;
    if (there && n === last) return true;
    last = n;
    await new Promise((r) => setTimeout(r, quiet));
  }
  return false;
}"""
"""Wait until the window shows a page or a dialog and its words stop changing for
:data:`QUIET_MS`, for at most :data:`SETTLED_MS`."""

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
  for (let p = best; step && p && !control; p = p.parentElement) {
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
"""Find the words a row says, the step in the nearest of their ancestors that holds one, and
whether the words are themselves a link; mark the step and the link for the walk to press."""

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
        await self.settle()

    async def settle(self) -> None:
        """Wait for the window to settle, :data:`_READY`; refuse one that does not."""
        if not await self.read(bool, _READY, [QUIET_MS, SETTLED_MS]):
            raise WalkError("the window shows no page that settles")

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
    places: dict[str, tuple[str, ...]]
    folder: Path
    shows_for: dict[str, str]
    not_offered: dict[int, tuple[frozenset[str], str]]
    seen: dict[str, frozenset[str]]
    links: tuple[tuple[str, str, str], ...]
    kinds: frozenset[str]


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
    the id of every page and pane by its name in screens.yaml; each place of screens.yaml
    with the names of the pages its row holds, those whose ``row`` is yes; ``folder``
    itself; each command of the design sheet's table of commands with its "Shows for";
    program.yaml's ``not_offered``, each task's programs and what they are without; the pages
    program.yaml shows each part on; and each link of questions/parts.yaml, a part, the part it
    rests on and what happens to it; and the name of every part of questions/parts.yaml.
    Refuses a build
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
    sheet = (folder / "design-sheet.md").read_text(encoding="utf-8")
    commands = sheet[sheet.index("## The commands") :]
    commands = commands[: commands.index("\n## ", 1)]
    table = [
        [cell.strip() for cell in line.strip().strip("|").split("|")]
        for line in commands.splitlines()
        if line.startswith("|")
    ]
    shows_for = {
        name: cells[4] for cells in table[2:] for name in cells[0].split(", ")
    }
    seen: dict[str, set[str]] = {}
    for part in program["parts"]:
        cells = list(part["cells"].values()) + part.get("also", [])
        seen.setdefault(part["part"], set()).update(
            c["at"] for c in cells if "at" in c
        )
    parts = yaml.safe_load(
        (folder / "questions" / "parts.yaml").read_text(encoding="utf-8")
    )["parts"]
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
        {
            place: tuple(
                x["name"]
                for x in screens["pages"]
                if x["place"] == place and x["row"] is True
            )
            for place in dict.fromkeys(
                x["place"] for x in screens["pages"] if x["place"] != "none"
            )
        },
        folder,
        shows_for,
        {
            n: (frozenset(x["in"]), x["without"])
            for n, x in program["not_offered"].items()
        },
        {part: frozenset(pages) for part, pages in seen.items()},
        tuple(
            (part["name"], link["to"], link["when"])
            for part in parts
            for link in part.get("rests_on", [])
        ),
        frozenset(part["name"] for part in parts),
    )


_FILLS = {
    "{n}": r"\d[\d,.]*",
    "{name}": r"\S.*?",
    "{why}": r"\S.*?",
}
"""What fills a count's, a name's and a reason's brace of a row's words; a day's is
:func:`date_pattern`."""


def pattern(says: str) -> str:
    """Return the regular expression of ``says`` with its braces filled, as whole words.

    It matches only where no letter, digit or underscore stands right before or after it.
    """
    fills = {**_FILLS, "{date}": date_pattern()}
    parts = re.split(r"(\{n\}|\{name\}|\{date\}|\{why\})", says)
    said = "".join(fills.get(part, re.escape(part)) for part in parts)
    return rf"(?<!\w){said}(?!\w)"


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
    """A window over one program at one width, and what the walk found in it.

    ``names`` are those its views' controls are compared without (:func:`compared_names`).
    """

    window: Window
    program: str
    width: int
    base: str
    folder: Path
    design: Design
    settings: dict[str, str]
    found: list[Verdict] = field(default_factory=list)
    views: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    names: set[str] = field(default_factory=set)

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

        The first run, which shows no pane, opens Overview by its address, so that each row meets
        its dialog afresh. A named program is moved inside the one window it was entered in, as
        a person moves, so that the window starts once: an open menu or dialog is left by
        Escape, Overview opens by its name in the row, Files by its item in the institution's
        menu from Overview, then at the institution's own folder by the first of its steps where
        it opens inside one, and the Notifications pane by its button, which closes it over a
        page. Refuses a menu or a dialog Escape leaves open.
        """
        page = OVERVIEW if view == NOTIFICATIONS else view
        scope = (
            "[data-pane=notifications]"
            if view == NOTIFICATIONS
            else ".top, .thin, .ladder-panel, [data-page], [role=dialog]"
        )
        if self.program == FIRST:
            await self.window.go(self.base)
            return scope
        for over in ("[role=menu]", "[role=dialog]"):
            if await self.window.count(over):
                await self.window.key("Escape")
            if await self.window.count(over):
                raise WalkError(f"Escape leaves {over} open")
        here = await self.window.read(str, _PAGE_HERE)
        if here not in ("", OVERVIEW):
            overview_named = name_of(self.design, OVERVIEW)
            await self.window.press(
                f'.thin nav button:text-is("{overview_named}")'
            )
        if page == FILES:
            await self.window.press('.top [aria-label="Institution"]')
            files_named = name_of(self.design, FILES)
            await self.window.press(
                f'[role=menu] [role=menuitem]:has-text("{files_named}")'
            )
            await self.window.settle()
            if await self.window.read(bool, _INSIDE_FILES):
                await self.window.press("nav.steps .chip >> nth=0")
        await self.window.settle()
        shown = bool(await self.window.count("[data-pane=notifications]"))
        if shown != (view == NOTIFICATIONS):
            await self.window.press('[data-command="Notifications"]')
            await self.window.settle()
        return scope


def name_of(design: Design, page: str) -> str:
    """Return the name screens.yaml gives ``page``."""
    (name,) = [n for n, at in design.named.items() if at == page]
    return name


def page_of(view: str) -> str:
    """Return where the words of ``view`` are read for a part it is not to name."""
    return (
        "[data-pane=notifications]" if view == NOTIFICATIONS else "[data-page]"
    )


class TaskStoppedError(Exception):
    """The task cannot be done in this program, and the page says why with its step."""


async def task_27(seat: Seat) -> int:
    """See what went wrong: Notifications, with the step on each problem."""
    await seat.open(OVERVIEW)
    await seat.window.press('[data-command="Notifications"]')
    if not await seat.window.count("[data-pane=notifications]"):
        raise WalkError("Notifications did not open its pane")
    stepless = await seat.window.read(list, _STEPLESS)
    if stepless:
        raise WalkError(f"no step beside: {'; '.join(stepless)}")
    return 1


async def task_45(seat: Seat) -> int:
    """See the institution's folder: Files, in the institution's menu."""
    await seat.open(OVERVIEW)
    await seat.window.press('.top [aria-label="Institution"]')
    await seat.window.press(
        f'[role=menu] [role=menuitem]:has-text("{name_of(seat.design, FILES)}")'
    )
    if not await seat.window.count(f'[data-page="{FILES}"]'):
        raise WalkError("Files did not open")
    return 2


async def task_80(seat: Seat) -> int:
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
        if "Add orchard" in seat.design.waiting:
            raise TaskStoppedError(
                f"no orchard yet, and Add orchard waits for a later build: {why[0]}"
            )
        raise WalkError(
            f"no orchard yet, and Add orchard cannot act: {why[0]}"
        )
    said = await seat.window.words("[data-view-line] .view-words")
    await seat.window.press(f"{orchards} >> nth=-1")
    actions += 1
    years = "[data-ladder=time] .tick"
    if await seat.window.count(years):
        await seat.window.press(years)
        actions += 1
    if await seat.window.words("[data-view-line] .view-words") == said:
        raise WalkError("the view line did not change with the view")
    if "pick=" not in await seat.window.read(str, "() => location.search"):
        raise WalkError("the address does not hold what is in view")
    return actions


async def task_85(seat: Seat) -> int:
    """Change who is working: the initials, Switch person, the name."""
    await seat.open(OVERVIEW)
    (switch,) = {r.step for r in seat.design.rows if r.key == "Person/changed"}
    initials = f'.top [aria-label="{switch}"]'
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


TASKS: dict[int, Callable[[Seat], Awaitable[int]]] = {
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
            actions = await TASKS[n](seat)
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


def file_place(folder: Path, state: str) -> tuple[str, str | None]:
    """Return the folder Files opens where the program in ``folder`` shows ``state``, and its file.

    The folder is relative to the institution's folder, ``.`` its own, and the file is a path in
    it or ``None``. ``many`` is the first folder with more than one file, ``same_name`` the first
    folder holding a name another folder holds too, and ``cannot be shown here`` the first file
    Files neither draws nor reads as text, each as the backend's own ``files`` module finds them.
    Refuses (:class:`UnreachedError`) where the made program holds none.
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
    if state == "many":
        by_folder = Counter(path.rpartition("/")[0] or "." for path in shown)
        many = [x for x, n in by_folder.items() if n > 1]
        if many:
            return many[0], None
        raise UnreachedError(
            "the made program holds no folder with more than one file"
        )
    if state == "same_name":
        shared = [where for where in folders.values() if len(where) > 1]
        if shared:
            return shared[0][0], None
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
            return path.rpartition("/")[0] or ".", path
    raise UnreachedError(
        "the made program holds no file the window cannot show"
    )


THING_PAGES = {"the worst one": "home/images", "what was wrong": "home/images"}
"""The page a row's ``opens`` leads to where it names a thing and not a page. program.yaml's
Problem/many opens "the worst one" and Problem/changed "what was wrong", each the thing of a
problem. ``problems.py`` finds a dataset not found and a drive nearly full, and a made program
holds no full drive (:data:`UNREACHED_ROWS`), so the thing is a dataset, and screens.yaml's
Images holds "datasets, each with its folder, crops, cameras, dates and whether it is found"."""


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
    folders share and a file the window cannot show are opened, row by row from the
    institution's folder, where the made program holds them (:func:`file_place`).
    """
    if seat.program == FIRST and row.step is not None:
        await seat.window.key("Escape")
    if seat.program == FIRST and row.part == "Person":
        await seat.window.press("[role=dialog] [role=radio]")
    if row.part == "File" and row.state in FILE_PLACES:
        inside, file = file_place(seat.folder, row.state)
        for name in [] if inside == "." else inside.split("/"):
            await seat.window.press(file_row(name))
            await seat.window.settle()
        if file is not None:
            await seat.window.press(file_row(file.rpartition("/")[2]))
            await seat.window.settle()
    if row.part == "File" and row.state == "not_found":
        (serve_capture_app.served_workspace(seat.folder) / MOVED).unlink()
        await seat.window.press(file_row(MOVED))
        await seat.window.settle()


def file_row(name: str) -> str:
    """Return the selector of the row Files lists for the file or folder named ``name``."""
    return f'.file-list button.row:has(span.grow:text-is("{name}"))'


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

    Each control gets what it did: ``under the open dialog`` for one an open dialog hides,
    which a person cannot press until the dialog is left, ``disabled``, ``field`` for a field,
    which takes what is
    typed, ``here`` for the link to the page the window is on, ``led to <page>`` where the page
    changed, ``acted`` where anything else did, ``chosen`` for a press that changed nothing on
    what is already chosen (:data:`CHOSEN`, or a link to a pane already open, which opens a pane
    once the panes are closed), ``nothing``, ``not pressed`` where the view as it is again holds
    no control of its command, or else its name, in its place among those alike, with the
    control whose press it was opened again after, or ``refused: <why>`` where the browser could
    not press it. After each press that changed what the window shows, the window is brought
    back to the view as it opened (:func:`_back_to`), so that each control is pressed from that
    view, and where it was opened again, that is the view the next press is from. An open
    pane's controls are pressed first, then the page's own, then those of the window around
    them, whose commands, such as the view and who is working, can change what every page
    shows; the controls are returned in the order the window holds them.
    """
    kept = await window.read(str, "() => JSON.stringify(localStorage)")
    opened = await _view_as_it_is(window)
    controls: list[dict[str, Any]] = await window.read(
        list, _CONTROLS, CONTROL, CHOSEN
    )
    seen: Counter[str] = Counter()
    for control in controls:
        key = control["command"] or control["name"]
        control["nth"] = seen[key]
        seen[key] += 1
    again_after: str | None = None
    for control in sorted(
        controls, key=lambda c: (not c["inPane"], not c["inPage"])
    ):
        key, nth = control["command"] or control["name"], control.pop("nth")
        if control["under"]:
            control["did"] = "under the open dialog"
            continue
        if control["off"]:
            control["did"] = "disabled"
            continue
        if control["field"] or control["here"]:
            control["did"] = "field" if control["field"] else "here"
            continue
        again = await window.read(list, _CONTROLS, CONTROL, CHOSEN)
        same = [c["i"] for c in again if (c["command"] or c["name"]) == key]
        if nth >= len(same):
            control["did"] = (
                f"not pressed: the view opened again after {again_after} lacks it"
            )
            continue
        before = await window.read(dict, _SIGHT)
        steps = await window.read(int, "() => history.length")
        try:
            await window.press(f'[data-walk-i="{same[nth]}"]')
        except WalkError as refused:
            control["did"] = f"refused: {refused}"
            if not await _back_to(
                window, opened, address, kept, key, nth, steps
            ):
                again_after = control["name"]
                opened = await _view_as_it_is(window)
            continue
        after = await window.read(dict, _SIGHT)
        if after != before:
            control["did"] = (
                f"led to {after['page']}"
                if after["page"] != before["page"]
                else "acted"
            )
        elif control["chosen"]:
            control["did"] = "chosen"
        elif await window.count(OPEN_PANE):
            opens = await _opens_with_the_panes_closed(window, key, nth)
            control["did"] = "chosen" if opens else "nothing"
        else:
            control["did"] = "nothing"
        if not await _back_to(window, opened, address, kept, key, nth, steps):
            again_after = control["name"]
            opened = await _view_as_it_is(window)
    return controls


OPEN_PANE = ".top [data-command][aria-pressed=true]"
"""The button of a pane that is open, in the top bar."""


async def _view_as_it_is(window: Window) -> dict[str, Any]:
    """Return what :func:`_back_to` brings the window back to: its sight and its open panes."""
    return {
        "sight": await window.read(dict, _SIGHT),
        "panes": await window.read(list, _PRESSED, OPEN_PANE),
    }


_PRESSED = """(sel) => [...document.querySelectorAll(sel)].map((x) => x.dataset.command)"""
"""The commands of the elements a selector finds."""


async def _back_to(
    window: Window,
    opened: dict[str, Any],
    address: str,
    kept: str,
    key: str,
    nth: int,
    steps: int,
) -> bool:
    """Bring the window back to the view ``opened`` holds, as a person goes back.

    Each open menu or dialog is left by Escape, for as long as each Escape closes one, each page the
    press added to the browser's history past ``steps``, its length before the press, by the
    browser's Back, a pane opened or closed by its button, and else the control just pressed,
    the ``nth`` of command or name ``key``, is pressed again where it is a toggle. Only where
    the window still shows something else is the view at ``address`` opened again, with what the
    browser kept, ``kept``, put back; answers whether the window came back without that.
    """
    if await window.read(dict, _SIGHT) == opened["sight"]:
        return True
    over = "[role=menu], [role=dialog], [role=listbox]"
    while shown := await window.count(over):
        await window.key("Escape")
        if await window.count(over) >= shown:
            break
    added = await window.read(int, "() => history.length") - steps
    if added > 0 and await window.read(str, "() => location.href") != address:
        await window.read(
            bool, "(n) => { history.go(-n); return true; }", added
        )
        await window.settle()
    panes = await window.read(list, _PRESSED, OPEN_PANE)
    for command in {*panes} ^ {*opened["panes"]}:
        await window.press(f'.top [data-command="{command}"]')
    if await window.read(dict, _SIGHT) == opened["sight"]:
        return True
    again = await window.read(list, _CONTROLS, CONTROL, CHOSEN)
    same = [c for c in again if (c["command"] or c["name"]) == key]
    if nth < len(same) and same[nth]["toggle"]:
        with contextlib.suppress(WalkError):
            await window.press(f'[data-walk-i="{same[nth]["i"]}"]')
        if await window.read(dict, _SIGHT) == opened["sight"]:
            return True
    await window.read(bool, _RESTORE, kept)
    await window.go(address)
    return False


async def _opens_with_the_panes_closed(
    window: Window, key: str, nth: int
) -> bool:
    """Close the open panes and press the ``nth`` control of ``key``; say if a pane opens."""
    while await window.count(OPEN_PANE):
        await window.press(OPEN_PANE)
    again = await window.read(list, _CONTROLS, CONTROL, CHOSEN)
    same = [c["i"] for c in again if (c["command"] or c["name"]) == key]
    if nth >= len(same):
        return False
    await window.press(f'[data-walk-i="{same[nth]}"]')
    return bool(await window.count(OPEN_PANE))


def counted(controls: list[dict[str, Any]]) -> dict[str, int]:
    """Return a view's counts: its controls, and its links, the controls that led to a page."""
    return {
        "controls": len(controls),
        "links": sum(
            str(c.get("did", "")).startswith("led to") for c in controls
        ),
    }


def view_wrong(controls: list[dict[str, Any]]) -> list[str]:
    """Say what of a view's pressed ``controls`` fails it.

    A control fails where it does nothing, is disabled with no reason, was not pressed since the
    view opened again lacks it, with why, or was refused by the browser, with the browser's
    words.
    """
    dead = [c["name"] for c in controls if c["did"] == "nothing"]
    unsaid = [
        c["name"] for c in controls if c["did"] == "disabled" and not c["why"]
    ]
    unpressed = [
        f"{c['name']} ({c['did'].removeprefix('not pressed: ')})"
        for c in controls
        if c["did"].startswith("not pressed")
    ]
    refused = [
        f"{c['name']} ({c['did'].removeprefix('refused: ')[:80]})"
        for c in controls
        if c["did"].startswith("refused")
    ]
    return (
        [f"does nothing: {', '.join(dead)}"] * bool(dead)
        + [f"disabled with no reason: {', '.join(unsaid)}"] * bool(unsaid)
        + [f"not pressed: {'; '.join(unpressed)}"] * bool(unpressed)
        + [f"refused by the browser: {'; '.join(refused)}"] * bool(refused)
    )


async def look_at_views(seat: Seat, design: Design) -> None:
    """Open each of the build's views, take its picture, and count and press its controls.

    The names its controls are compared without are read first (:func:`compared_names`), before
    any press, and kept in :attr:`Seat.names`.
    """
    seat.names.update(await compared_names(seat, design))
    for view in views_of(design, seat.program):
        await seat.open(view)
        shot = await seat.window.shot(view)
        address = await seat.window.read(str, "() => location.href")
        controls = await press_all(seat.window, address)
        if view == NOTIFICATIONS:
            await seat.open(view)
        seat.views[view] = controls
        wrong = view_wrong(controls)
        under = [
            c["name"] for c in controls if c["did"] == "under the open dialog"
        ]
        counts = counted(controls)
        await seat.note(
            "view",
            view,
            "; ".join(wrong) or None,
            how=f"under the open dialog, not pressed: {', '.join(under)}"
            if under
            else None,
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


async def r68(seat: Seat) -> str | None:
    """Fail where a page says the platform lacks a thing, in words other than "Not built yet".

    The owner's decision in build-map.yaml's ``decisions``, "A command that a later build makes
    stands disabled with the words "Not built yet" until that build, and R68 holds for every
    other word on a page", exempts the window's own words for it, words.ts's ``notBuilt``,
    wherever they stand. Every other word a view shows at rest, and every other reason and tip,
    is read against R68 (:func:`says_it_lacks`).
    """
    wrong: set[str] = set()
    for view in views_of(seat.design, seat.program):
        words = await seat.window.words(await seat.open(view))
        reasons = await seat.window.read(list, _REASONS)
        wrong.update(says_it_lacks(view, words, reasons))
    return (
        f"it says the platform lacks it: {'; '.join(sorted(wrong))}"
        if wrong
        else None
    )


def says_it_lacks(
    view: str, words: str, reasons: list[list[str]]
) -> list[str]:
    """Return what on ``view`` says the platform lacks a thing, against R68.

    ``words`` is what the view shows at rest and ``reasons`` each control's name with its reason
    or tip. The window's own "Not built yet", words.ts's ``notBuilt``, passes wherever it stands.
    """
    unbuilt = own_words("notBuilt").rstrip(".")
    return [
        f"{view}: {x.strip()}"
        for x in re.findall(LACKS, words, re.I)
        if x.strip() != unbuilt
    ] + [
        f"{name}: {reason}"
        for name, reason in reasons
        if reason.rstrip(".") != unbuilt
        if re.search(LACKS, reason, re.I)
    ]


async def r1(seat: Seat) -> str | None:
    """Fail where no one line across the top bar, or the row, crosses all its controls."""
    wrong = []
    for view in views_of(seat.design, seat.program):
        await seat.open(view)
        for bar in (".top", ".thin"):
            boxes = await _boxes(seat, f"{bar} :is({CONTROL})")
            if not boxes:
                continue
            if max(b[1] for b in boxes) >= min(b[3] for b in boxes):
                wrong.append(f"{bar} wraps on {view}")
    return "; ".join(wrong) or None


async def r2(seat: Seat) -> str | None:
    """Fail where the pane's box cuts its words at its first size."""
    if seat.program == FIRST:
        raise UnreachedError("the first run shows no pane")
    await seat.open(NOTIFICATIONS)
    cut = await seat.window.read(list, _CUT)
    return f"cut: {'; '.join(cut)}" if cut else None


async def r3(seat: Seat) -> str | None:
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


async def r4(seat: Seat) -> str | None:
    """Fail where the pane does not fill the height the page has."""
    if seat.program == FIRST:
        raise UnreachedError("the first run shows no pane")
    await seat.open(NOTIFICATIONS)
    pane = await _boxes(seat, "[data-pane=notifications]")
    page = await _boxes(seat, "[data-page]")
    if not pane or not page:
        return "there is no pane or no page to set it against"
    high, room = round(pane[0][3] - pane[0][1]), round(page[0][3] - page[0][1])
    if high < room:
        return f"the pane is {high} px tall, the page {room}"
    raise UnreachedError(
        "Notifications fills the page's height; the agent's and Help's panes are a later "
        "build's"
    )


async def r6(seat: Seat) -> str | None:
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


_LADDERED = """() => [...document.querySelectorAll('[data-ladder]')].map((ladder) => [
  ladder.dataset.ladder,
  [...ladder.querySelectorAll('.view-node .tick')].map((x) => [
    x.querySelector('span')?.innerText.trim() ?? '',
    x.querySelector('em')?.innerText.trim() ?? '',
  ]),
])"""
"""Each ladder of the panel by its name, with each thing it lists and that thing's count."""


def lists_all(
    design: Design,
    places: list[str],
    pages: list[str],
    menu: list[str],
    ladders: list[list[Any]],
) -> list[str]:
    """Say what of the institution's holdings the window does not list in one place.

    ``places`` are the top bar's, ``pages`` the row's on Overview, ``menu`` the items of the
    institution's name, and ``ladders`` the panel's, each with what it lists and its count. The
    top bar is to hold screens.yaml's places in order, the row Overview's place's pages in
    order, the menu Files, and the panel every farm, orchard, crop and year with a count, which
    are all its ladders list but the institution itself, the place ladder's first.
    """
    wrong = []
    if places != list(design.places):
        wrong.append(f"the top bar's places are {', '.join(places)}")
    (home,) = [
        x
        for x, held in design.places.items()
        if name_of(design, OVERVIEW) in held
    ]
    if pages != list(design.places[home]):
        wrong.append(f"the row's pages are {', '.join(pages)}")
    files_named = name_of(design, FILES)
    if not any(item.startswith(files_named) for item in menu):
        wrong.append(f"the institution's name holds no {files_named}")
    if not ladders:
        wrong.append("the panel lists nothing")
    uncounted = [
        name
        for ladder, things in ladders
        for k, (name, n) in enumerate(things)
        if not (ladder == "place" and k == 0)
        and not re.fullmatch(r"\d[\d,]*", n)
    ]
    if uncounted:
        wrong.append(f"the panel gives no count for {', '.join(uncounted)}")
    return wrong


async def r8(seat: Seat) -> str | None:
    """Fail where the window does not list all the institution holds in one place, with counts.

    refusals.md's R8 reads "the layout lists all the institution holds in one place, with
    counts: the five places and their pages; Files is one step from the institution's name".
    What is read is held by :func:`lists_all`; the panel is opened by the view line where it is
    closed.
    """
    if seat.program == FIRST:
        raise UnreachedError("the first run shows no row of pages")
    await seat.open(OVERVIEW)
    places = await seat.window.read(list, _TEXTS, ".top nav.places button")
    pages = await seat.window.read(list, _TEXTS, ".thin nav :is(button, span)")
    if not await seat.window.count("[data-ladder-panel]"):
        await seat.window.press("[data-view-line] .view-words")
    ladders = await seat.window.read(list, _LADDERED)
    await seat.window.press('.top [aria-label="Institution"]')
    menu = await seat.window.read(list, _TEXTS, "[role=menu] [role=menuitem]")
    return (
        "; ".join(lists_all(seat.design, places, pages, menu, ladders)) or None
    )


async def r9(seat: Seat) -> str | None:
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


async def r10(seat: Seat) -> str | None:
    """Fail where the pane's messages do not stay, or Overview and the pane count problems apart."""
    if seat.program == FIRST:
        raise UnreachedError("the first run shows no pane")
    scope = await seat.open(NOTIFICATIONS)
    said = await seat.window.words(scope)
    await asyncio.sleep(KEPT_S)
    if await seat.window.words(scope) != said:
        return f"the pane's words changed within {KEPT_S} s with nothing done"
    overview = await seat.window.words("[data-page] aside")
    counts = [re.search(r"(\d+) problems?", x) for x in (overview, said)]
    if len({x and x.group(1) for x in counts}) != 1:
        return f"Overview and the pane do not give one count: {[x and x.group() for x in counts]}"
    return None


async def r13(seat: Seat) -> str | None:
    """Fail where a view has a Layout button."""
    for view in views_of(seat.design, seat.program):
        await seat.open(view)
        if await seat.window.count(
            '[aria-label="Layout"], [data-command="Layout"]'
        ):
            return f"{view} has a Layout button"
    return None


def _never_said(
    words: str, what: str
) -> Callable[[Seat], Awaitable[str | None]]:
    """Return a check that fails where the build's views show what ``words`` matches."""

    async def check(seat: Seat) -> str | None:
        """Fail where the build's views show what the line forbids."""
        found = re.findall(words, await _all_words(seat, seat.design), re.I)
        return f"{what}: {', '.join(sorted(set(found)))}" if found else None

    return check


_SEEN = """(el) => {
  if (!el.getClientRects().length || el.closest('[aria-hidden="true"], [inert]')) return false;
  const s = getComputedStyle(el);
  if (s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
}"""
"""Whether a person sees an element: drawn, not hidden from them, and in the window's bounds."""

_SHOWN = (
    """() => {
  const seen = """
    + _SEEN
    + """;
  const row = (el) => [...el.childNodes].map((c) =>
    c.nodeType === Node.TEXT_NODE ? c.textContent
      : c.nodeType === Node.ELEMENT_NODE && !c.children.length && seen(c) ? c.textContent : ' '
  ).join(' ').replace(/\\s+/g, ' ').trim();
  const line = (said, at) => {
    if (/[^\\d.,]/.test(said)) return said;
    if (at.childNodes.length > 1) return row(at);
    return at.matches('td, th') || !at.parentElement ? said : row(at.parentElement);
  };
  const header = (el) => {
    const cell = el.closest('td');
    const head = cell?.closest('table')?.rows[0]?.cells[cell.cellIndex];
    return head?.tagName === 'TH' ? head.innerText.trim() : '';
  };
  const control = (el) =>
    (el.closest('button, a, [role]')?.getAttribute('aria-label') ?? '').trim();
  const texts = [];
  const count = '[data-ladder] .view-node .tick em';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const said = n.textContent.trim();
    const at = n.parentElement;
    if (said && at && seen(at))
      texts.push([said, at.matches(count), line(said, at), header(at), control(at)]);
  }
  const named = '[aria-label], [data-tip], [data-why], [placeholder], [title]';
  for (const el of document.querySelectorAll(named)) {
    if (!seen(el)) continue;
    for (const a of ['aria-label', 'data-tip', 'data-why', 'placeholder', 'title']) {
      const said = (el.getAttribute(a) ?? '').trim();
      if (said) texts.push([said, false, said, '', '']);
    }
  }
  return texts;
}"""
)
"""Every text the window shows a person, the words in sight and each name, tip and reason a
control in sight carries. Each comes with whether it is a count of a ladder of the panel, and
with the words a person reads beside it. The first of those is its line: the text itself, or for
a number drawn alone the words of the element it sits in, which are that element's own texts
and its childless elements in sight, where the number's own element holds nothing else and is no
cell of a table. Then the header of its column, where it sits in a table's cell, and the
accessible name of the control that holds it, each empty where there is none."""


@dataclass(frozen=True)
class Shown:
    """One text a view shows a person, as :data:`_SHOWN` reads it, and the view it is on.

    ``counted`` says it is a count of a ladder of the panel. ``line`` is the text itself or, for
    a number drawn alone, the words of the element it sits in. ``header`` is its column's header
    and ``control`` the accessible name of the control that holds it, each empty where there is
    none.
    """

    said: str
    view: str
    counted: bool
    line: str
    header: str
    control: str


def own_names(seat: Seat) -> set[str]:
    """Return the program's own names: its folders' paths and each record's name.

    The paths are the program's folder and the institution's, each as written on this computer
    and with forward slashes. The records are those the console's ``write-out`` writes of the
    made program, each ``name`` of them; the first run holds none.
    """
    home = serve_capture_app.served_workspace(seat.folder)
    names = {
        written
        for folder in (
            seat.folder,
            home,
            seat.folder.resolve(),
            home.resolve(),
        )
        for written in (str(folder), folder.as_posix())
    }
    if seat.program == FIRST:
        return names
    with tempfile.TemporaryDirectory() as scratch:
        out = Path(scratch) / "records"
        written = subprocess.run(
            [
                sys.executable,
                "-m",
                "traitform_web.cli",
                "institution",
                "write-out",
                str(out),
            ],
            env=serve_capture_app.build_environ(
                seat.folder, None, seat.settings
            ),
            capture_output=True,
            text=True,
            check=False,
        )
        if written.returncode != 0:
            raise WalkError(
                f"the console did not write the records out: {written.stderr}"
            )
        for file in out.glob("*.jsonl"):
            for line in file.read_text(encoding="utf-8").splitlines():
                name = json.loads(line).get("name")
                if isinstance(name, str) and name.strip():
                    names.add(name.strip())
    return names


def as_words_takes(text: str, names: set[str]) -> str:
    """Return ``text`` with each of ``names`` in it written ``{name}``, as words.py takes it.

    A longer name is written first, so a name inside it is not.
    """
    for name in sorted(names, key=len, reverse=True):
        text = re.sub(rf"(?<![\w-]){re.escape(name)}(?![\w-])", "{name}", text)
    return text


def without_its_own(name: str, names: set[str]) -> str:
    """Return a control's ``name`` with what is its program's own written as a row's braces.

    Each of ``names``, the program's own names, is written ``{name}``
    (:func:`as_words_takes`), then each day as words.ts writes one ``{date}`` and each count
    ``{n}``, so that what is left is the window's own words.
    """
    said = re.sub(date_pattern(), "{date}", as_words_takes(name, names))
    return re.sub(rf"(?<!\w){_FILLS['{n}']}(?!\w)", "{n}", said)


async def held_to_names(seat: Seat, design: Design) -> list[str]:
    """Return what questions/words.py says of every text the build's views show here.

    Each text :func:`shown_and_named` reads is given to words.py with the program's own names
    written ``{name}``. words.py holds it to questions/names.yaml.
    Returns each line words.py prints of a text or a word, with its reading of the text.
    """
    texts, names = await shown_and_named(seat, design)
    shown = [[as_words_takes(x.said, names), x.view] for x in texts]
    questions = design.folder / "questions"
    with tempfile.TemporaryDirectory() as scratch:
        held = Path(scratch) / "shown.json"
        held.write_text(json.dumps(shown), encoding="utf-8")
        said = subprocess.run(
            [
                sys.executable,
                str(questions / "words.py"),
                str(questions / "names.yaml"),
                str(held),
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=False,
        )
    if said.returncode not in (0, 1):
        raise WalkError(
            f"words.py did not finish: {said.stderr.strip()[-300:]}"
        )
    return [
        x
        for x in said.stdout.splitlines()
        if re.match(r"(old name|meaning|refused|no list) ", x)
    ]


async def shown_and_named(
    seat: Seat, design: Design
) -> tuple[list[Shown], set[str]]:
    """Return every text the build's views show here, each with its view, and the own names.

    Each view of the build this program has is opened and each text it shows read, with the
    words beside it (:data:`_SHOWN`). The names are :func:`own_names` and each file's and
    folder's name Files lists.
    """
    names = own_names(seat)
    texts: list[Shown] = []
    for view in views_of(design, seat.program):
        await seat.open(view)
        texts += [
            Shown(said, view, counted, line, header, control)
            for said, counted, line, header, control in await seat.window.read(
                list, _SHOWN
            )
        ]
        names.update(
            await seat.window.read(
                list, _TEXTS, ".file-list button.row span.grow"
            )
        )
    return texts, names


async def compared_names(seat: Seat, design: Design) -> set[str]:
    """Return the names this program's controls are compared without.

    They are its own names (:func:`shown_and_named`) and, where the build has Files for this
    program, the name of the institution's folder, which Files shows as the first step of its
    folder. That name is given to no other check: it is a word of the window's own sentences
    too, which words.py reads.
    """
    names = (await shown_and_named(seat, design))[1]
    if FILES in views_of(design, seat.program):
        await seat.open(FILES)
        names.update(await seat.window.read(list, _TEXTS, "nav.steps .chip"))
    return names


@functools.cache
def _new_word() -> str:
    """Return the word words.ts's Notification/one writes after its count, its "new"."""
    found = re.search(
        r'"Notification/one": \{ says: "\{n\} ([^"]+)" \}',
        WORDS_TS.read_text(encoding="utf-8"),
    )
    if found is None:
        raise WalkError('words.ts holds no Notification/one saying "{n} ..."')
    return found.group(1)


@functools.cache
def _size_units() -> tuple[str, ...]:
    """Return each unit words.ts's ``size`` writes a file's size in, and its word for one byte."""
    found = re.search(
        r"export function size\(.*?const units = \[([^\]]*)\];"
        r'.*?several\(bytes, "([^"]+)"\)',
        WORDS_TS.read_text(encoding="utf-8"),
        re.S,
    )
    if found is None:
        raise WalkError(
            "words.ts's size holds no units and no word for a byte"
        )
    return (*json.loads(f"[{found.group(1)}]"), found.group(2))


_NUMBER = r"(?<![\w.,-])\d[\d,]*(?:\.\d+)?(?![\w-])"
"""A number a text shows, with its thousands and its decimals: digits that stand neither inside
a word nor inside a name written with a hyphen."""


def _numbers(text: str) -> list[str]:
    """Return each number ``text`` shows, as written."""
    return [x.rstrip(",") for x in re.findall(_NUMBER, text)]


def unvalidated_numbers(
    text: str, names: set[str], kinds: frozenset[str], counted: bool
) -> list[str]:
    """Return each number ``text`` shows that carries neither a validation nor its lack.

    A number that measures something in an image or on a plant, a count of nuts or a height,
    fails unless ``text`` says "validated", which a validation shown with it and the words that
    it has none both do.

    Passing with no validation are a day as words.ts writes one, a year, the digits inside each
    of ``names`` or inside a word, and a count or a size of the institution's own records and
    files. Those are a ladder's count, ``counted``; a number followed by the name of one of
    ``kinds``, the parts of questions/parts.yaml, one or several, which covers images, plants,
    problems and files; one followed by words.ts's word for a folder, or by the word its
    Notification/one counts new ones with; and one followed by a unit words.ts's ``size`` writes
    a file's size in.
    """
    if counted:
        return []
    if re.search(r"\bvalidated\b", text, re.I):
        return []
    said = re.sub(date_pattern(), " ", as_words_takes(text, names))
    nouns = "|".join(
        [
            named(kind).pattern.removeprefix(r"\b")
            for kind in (*kinds, own_words("folder"))
        ]
        + [rf"{re.escape(x)}\b" for x in (_new_word(), *_size_units())]
    )
    said = re.sub(rf"{_NUMBER}\s+(?:{nouns})", " ", said, flags=re.I)
    said = re.sub(r"(?<![\w.,-])(?:19|20)\d\d(?![\w-]|[.,]\d)", " ", said)
    return _numbers(said)


def unvalidated_shown(
    shown: Shown, names: set[str], kinds: frozenset[str]
) -> list[str]:
    """Return each number of ``shown``'s own text that fails :func:`unvalidated_numbers`.

    A number is judged with the words a person reads beside it, never in its own text alone.
    It is read in its line, the words of the element it sits in, so the count of "640 images"
    passes though it is drawn apart from its word. One drawn alone that its line does not pass
    is read once more with its column's header after it, where it sits in a table, and then in
    the accessible name of the control that holds it, where that name states the number: the
    "1" on the Notifications button is its name's "1 new". Words beside a number pass it only
    as its own would, so a name that does not hold the number passes nothing.
    """
    own = _numbers(shown.said)
    left = [
        n
        for n in unvalidated_numbers(shown.line, names, kinds, shown.counted)
        if n in own
    ]
    if left != [shown.said.strip()]:
        return left
    (alone,) = left
    for beside in (
        f"{alone} {shown.header}" if shown.header else "",
        shown.control,
    ):
        if alone in _numbers(beside) and alone not in unvalidated_numbers(
            beside, names, kinds, False
        ):
            return []
    return left


async def meet_numbers(seat: Seat, design: Design) -> None:
    """Hold every number the build's views show here to :func:`unvalidated_shown`.

    build-map.yaml's check of the goal: "the walk reads every number a page shows and fails on
    one that carries neither a validation nor the words that it has none".
    """
    texts, names = await shown_and_named(seat, design)
    wrong = dict.fromkeys(
        f"{n} in {' '.join(x.line.split())[:80]!r} on {x.view}"
        for x in texts
        for n in unvalidated_shown(x, names, design.kinds)
    )
    await seat.note("goal", "every number", "; ".join(wrong) or None)


def _first_of(lines: list[str]) -> str | None:
    """Return how many of words.py's ``lines`` there are and the first five, or ``None``."""
    if not lines:
        return None
    return f"{len(lines)} from words.py: " + "; ".join(
        " ".join(x.split())[:160] for x in lines[:5]
    )


async def r49(seat: Seat) -> str | None:
    """Fail where questions/words.py finds an old name, a refused word or a meaning out of place.

    The texts are those the views show (:func:`held_to_names`).
    """
    lines = await held_to_names(seat, seat.design)
    return _first_of([x for x in lines if not x.startswith("no list")])


async def r91(seat: Seat) -> str | None:
    """Fail where questions/words.py finds anything, a word no list of names.yaml holds among it.

    The texts are those the views show (:func:`held_to_names`).
    """
    return _first_of(await held_to_names(seat, seat.design))


_COMMANDS = (
    """(unbuilt) => [...document.querySelectorAll('[data-command]')].filter("""
    + _SEEN
    + """).filter((el) => !(el.getAttribute('aria-disabled') === 'true'
      && (el.dataset.why ?? el.dataset.tip ?? '') === unbuilt))
    .map((el) => el.dataset.command)"""
)
"""The commands in sight, by the name each one's ``data-command`` gives, but those disabled with
the window's words for what is not built yet, which R68 holds."""


def not_offered_to(design: Design, program: str) -> frozenset[str]:
    """Return the commands program.yaml's ``not_offered`` takes from ``program`` by name."""
    return frozenset(
        name
        for programs, without in design.not_offered.values()
        if program in programs
        for name in without.split(", ")
        if name in design.shows_for
    )


def shown_for(
    design: Design, command: str, program: str, view: str, search: str
) -> bool | None:
    """Answer whether the sheet's "Shows for" shows ``command`` on ``view`` of ``program``.

    ``search`` is the window's address's query, whose ``pick`` says what is in view and whose
    ``filter`` what a list is filtered by. "always" shows it; "while no
    institution is named" shows it in the first run alone; "a crop with no plant database"
    shows it where ``not_offered`` takes it from no program by name; Save view's "while something
    is selected, and always on Saved views" and Clear view's "while anything is" by the pick and
    the page; "while it is" where a row of the program gives the command as its step; and
    "when there is something to undo" nowhere, since it is asked before the window has done
    anything; and Clear filter's "while there are any" by the filter. ``None`` for a "Shows
    for" none of these is.
    """
    said = design.shows_for[command]
    query = urllib.parse.parse_qs(search.removeprefix("?"))
    picked = "pick" in query
    if said.startswith("always"):
        return True
    if said == "while no institution is named":
        return program == FIRST
    if said == "a crop with no plant database":
        return command not in not_offered_to(design, program)
    if command == "Save view":
        return picked or view == "views"
    if command == "Clear view":
        return picked
    if said.startswith("while it is"):
        return any(
            r.step == command for r in design.rows if r.program == program
        )
    if said == "when there is something to undo":
        return False
    if command == "Clear filter":
        return "filter" in query
    return None


async def r57(seat: Seat) -> str | None:
    """Fail where a command shows on a view of the build that its "Shows for" does not show it on.

    Each command in sight on each view (:data:`_COMMANDS`) is held to :func:`shown_for`, and one
    whose "Shows for" it does not read fails as unread. A command in sight shows, disabled or
    not. The sheet's tables of kinds and methods hold a page drawn for a trait, a subject or an
    image, and screens.yaml draws none of the build's pages so; a part the program need not have
    is a row of program.yaml with ``nothing``, met as that row.
    """
    wrong = []
    for view in views_of(seat.design, seat.program):
        await seat.open(view)
        search = await seat.window.read(str, "() => location.search")
        for command in dict.fromkeys(
            await seat.window.read(list, _COMMANDS, own_words("notBuilt"))
        ):
            if command not in seat.design.shows_for:
                continue
            shows = shown_for(seat.design, command, seat.program, view, search)
            if shows is None:
                wrong.append(
                    f"{command} on {view}: the walk reads no {seat.design.shows_for[command]!r}"
                )
            elif not shows:
                wrong.append(
                    f"{command} shows on {view}, and shows for "
                    f"{seat.design.shows_for[command]!r}"
                )
    return "; ".join(wrong) or None


def links_of_the_build(design: Design) -> tuple[list[str], list[str]]:
    """Return the links of questions/parts.yaml from a part the build's pages show.

    The first list holds each link whose other part no page of the build shows, with the
    earliest build whose pages show it; the second each link both of whose parts the build's
    pages show. A link to ``any`` part is a row's ``opens`` in program.yaml, met as that row, and
    is in neither.
    """
    later, here = [], []
    shown = set(design.pages)
    for part, to, when in design.links:
        if not design.seen.get(part, frozenset()) & shown or to == "any":
            continue
        pages = design.seen.get(to, frozenset())
        if pages & shown:
            here.append(f"{part} to {to} ({when})")
            continue
        builds = sorted(
            design.built_in[x] for x in pages if x in design.built_in
        )
        first = min(builds, key=lambda b: int(b[1:])) if builds else "no build"
        later.append(f"{part} to {to} ({when}), first shown in {first}")
    return later, here


async def r66(seat: Seat) -> str | None:
    """Fail where a link of questions/parts.yaml joins two parts the build's pages both show.

    Every link from a part on the build's pages rests on a part a later build's pages show, or
    on ``any`` part, whose following is a row's opening (:func:`links_of_the_build`); a link
    the build's pages show both ends of has no click the walk follows, and fails.
    """
    later, here = links_of_the_build(seat.design)
    if here:
        return f"the walk follows no link between two parts of the build: {'; '.join(here)}"
    raise UnreachedError(
        f"each link waits for its other part: {'; '.join(later)}"
    )


def _cannot(why: str) -> Callable[[Seat], Awaitable[str | None]]:
    """Return a check the walk cannot make, which says ``why``."""

    async def check(*_args: object) -> str | None:
        """Say why the walk cannot make the check; no argument is read."""
        raise UnreachedError(why)

    return check


async def r48(seat: Seat) -> str | None:
    """Fail where the views show a bucket, a staging id, a digest, a stem or a tool name."""
    said = await _all_words(seat, seat.design)
    listed = await asyncio.to_thread(tool_listing)
    tools = "|".join(re.escape(t.name) for t in listed)
    found = re.findall(
        r"\b(?:bucket|staging|digest|stem)s?\b|\b[0-9a-f]{32,}\b", said, re.I
    ) + re.findall(rf"\b(?:{tools})\b", said)
    return f"it shows {', '.join(sorted(set(found)))}" if found else None


async def r69(seat: Seat) -> str | None:
    """Fail where no place is named Inference or the window says run a model."""
    said = await _all_words(seat, seat.design)
    if not re.search(r"\bInference\b", said):
        return "no place is named Inference"
    if re.search(r"run a model", said, re.I):
        return "it says run a model"
    raise UnreachedError(
        "the place is named Inference; Run inference is on a later build's page"
    )


async def r71(seat: Seat) -> str | None:
    """Fail where the first view of a page is not dark."""
    wrong = []
    for view in views_of(seat.design, seat.program):
        await seat.open(view)
        light = float(await seat.window.read(str, _GROUND))
        if light > DARK:
            wrong.append(f"{view} is {light:.2f} light")
    return "; ".join(wrong) or None


async def r72(seat: Seat) -> str | None:
    """Fail where a bar above the content is empty for over a third of the window's width."""
    wrong = []
    for view in views_of(seat.design, seat.program):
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


async def r73(seat: Seat) -> str | None:
    """Fail where the institution's name does not stand beside the logo on the places' row.

    Beside is the name after the logo with no control between them, reaching across the
    middle of the places' row.
    """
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
    between = [
        b
        for b in await _boxes(seat, f".top :is({CONTROL})")
        if logo[0][2] <= b[0]
        and b[2] <= name[0][0]
        and b[1] < name[0][3]
        and name[0][1] < b[3]
    ]
    middle = (places[0][1] + places[0][3]) / 2
    if (
        logo[0][2] <= name[0][0]
        and not between
        and name[0][1] <= middle <= name[0][3]
    ):
        return None
    return "the name does not stand beside the logo, on the places' row"


async def r74(seat: Seat) -> str | None:
    """Fail on a command over three words, a heading over four, or a sentence over 20."""
    wrong = []
    for view in views_of(seat.design, seat.program):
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


async def r87(seat: Seat) -> str | None:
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


async def r89(seat: Seat) -> str | None:
    """Fail where the views name the plant database's or the field app's own system."""
    said = await _all_words(seat, seat.design)
    found = sorted(set(re.findall(r"BreedBase|TreeScribe", said)))
    if found:
        return f"it names {', '.join(found)}"
    raise UnreachedError(
        "no system is named; the small program's way from a folder of images to an "
        "exported value is not reachable, since import and export are later builds'"
    )


LINES: dict[str, Callable[[Seat], Awaitable[str | None]]] = {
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
    "R49": r49,
    "R57": r57,
    "R66": r66,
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
    "R91": r91,
}
"""The lines of refusals.md marked walk or text that concern the window, its first run, its
Overview, its Files and its Notifications pane, each met in one window. :data:`OVER_ALL` names
those met over every window at once; any other line marked walk or text is left to the build
that makes what it concerns."""

OVER_ALL = ("R65", "R67", "R81", "R83", "R86")
"""The lines met over every window at once, by :func:`over_all`."""


PRESSING_LINES = frozenset({"R3", "R8", "R9", "R87"})
"""The lines of :data:`LINES` whose check presses a control."""


async def meet_lines(seat: Seat, pressing: bool) -> None:
    """Meet each line of :data:`LINES` in this window that is of :data:`PRESSING_LINES` or not."""
    for line, check in LINES.items():
        if (line in PRESSING_LINES) != pressing:
            continue
        try:
            wrong = await check(seat)
        except UnreachedError as why:
            await seat.note("line", line, None, unreached=str(why))
            continue
        except WalkError as failed:
            wrong = f"the walk could not go on: {failed}"
        await seat.note("line", line, wrong)


async def meet_offers(seat: Seat, design: Design) -> None:
    """Meet each task of program.yaml's ``not_offered`` that takes something from this program.

    Its ``without`` is commands by name, which fail where any is in sight on a view of the
    build, or what a command's dialog holds, which holds where the command is on no view, and
    waits for a later build where the command waits for one.
    """
    if not any(seat.program in x for x, _ in design.not_offered.values()):
        return
    shown: dict[str, list[str]] = {}
    for view in views_of(design, seat.program):
        await seat.open(view)
        for command in await seat.window.read(
            list, _COMMANDS, own_words("notBuilt")
        ):
            shown.setdefault(command, []).append(view)
    for n, (taken_from, without) in design.not_offered.items():
        if seat.program not in taken_from:
            continue
        name = f"not offered {n}"
        listed = without.split(", ")
        if all(x in design.shows_for for x in listed):
            there = [
                f"{x} on {', '.join(dict.fromkeys(shown[x]))}"
                for x in listed
                if x in shown
            ]
            await seat.note(
                "offer", name, "; ".join(there) or None, how=without
            )
            continue
        named = [
            x
            for x in design.shows_for
            if re.search(rf"\b{re.escape(x)}\b", without)
        ]
        if len(named) != 1:
            raise WalkError(f"not_offered {n} names no one command: {without}")
        (command,) = named
        if command not in shown:
            await seat.note(
                "offer", name, None, how=f"no {command} on the build's views"
            )
        elif command in design.waiting:
            await seat.note(
                "offer",
                name,
                None,
                later=f"later: {command} waits for a later build",
                how=without,
            )
        else:
            await seat.note(
                "offer", name, f"the walk does not open {command}", how=without
            )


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
    server = cold_reader.BROWSER_SERVER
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
        await window.read(bool, _READY, [QUIET_MS, SETTLED_MS])


@contextlib.asynccontextmanager
async def _seated(
    design: Design,
    program: str,
    width: int,
    port: int,
    out: Path,
    kept: Seat | None,
) -> AsyncIterator[Seat]:
    """Make ``program``, serve it on ``port``, and enter it in a new window ``width`` wide.

    The seat adds what it finds to ``kept``'s verdicts, views and names where one is given.
    The program's folder is deleted once its server stops.
    """
    folder = out / "programs" / f"{program}-{width}"
    shots = out / "shots"
    shots.mkdir(parents=True, exist_ok=True)
    settings = make_program(program, folder)
    served = serve_capture_app.start(folder, settings, port)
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
                design,
                settings,
            )
            if kept is not None:
                seat.found, seat.views = kept.found, kept.views
                seat.names = kept.names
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
    async with _seated(design, program, width, port, out, None) as seat:
        for pressing in (False, True):
            await meet_rows(seat, design, pressing)
            await meet_lines(seat, pressing)
        await meet_offers(seat, design)
        await meet_numbers(seat, design)
        if program != FIRST:
            await do_tasks(seat, design)
    async with _seated(design, program, width, port, out, seat) as fresh:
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
    under ``out`` over every window kept, with each window's own names by its program and
    width, prints each verdict, and returns 1 when any fails, else 0. The lines met over every
    window are met once every program is kept at each of ``widths``, and otherwise are said
    not to be reached. Refuses a host the server cannot be stopped on, and a kept window of another
    build.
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
                        "names": sorted(seat.names),
                    },
                    indent=2,
                ),
                encoding="utf-8",
            )
    found: list[Verdict] = []
    views: dict[str, list[dict[str, Any]]] = {}
    names: dict[str, list[str]] = {}
    walked = set()
    for kept in sorted((out / "seats").glob("*.json")):
        seat_record = json.loads(kept.read_text(encoding="utf-8"))
        if seat_record["build"] != design.build:
            raise SystemExit(f"{kept} is a walk of {seat_record['build']}")
        walked_program, walked_width = kept.stem.rsplit("-", 1)
        walked.add((walked_program, int(walked_width)))
        found += [Verdict(**x) for x in seat_record["found"]]
        names[f"{walked_program}/{walked_width}"] = seat_record["names"]
        for view, controls in seat_record["views"].items():
            views[f"{walked_program}/{walked_width}/{view}"] = controls
    every = {(p, w) for p in PROGRAMS for w in widths}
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
        "names": names,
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


_MOCKUP_NAMES = """() => {
  const names = new Set();
  const read = new Set();
  const walk = (x) => {
    if (!x || typeof x !== 'object' || read.has(x)) return;
    read.add(x);
    for (const [k, v] of Object.entries(x)) {
      if (k === 'name' && typeof v === 'string' && v.trim()) names.add(v.trim());
      else walk(v);
    }
  };
  walk(window.mockup.app.getState().program);
  return [...names].sort();
}"""
"""Each ``name`` of the program the mockup holds in memory, which its ``src/main.tsx`` gives a
walk as ``window.mockup``."""


async def _count_mockup(
    address: str, program: str, width: int, views: tuple[str, ...], shots: Path
) -> dict[str, Any]:
    """Count and press each of ``views`` of the mockup over ``program`` at ``width``.

    Returns the controls of each view under ``views`` and the program's own names
    (:data:`_MOCKUP_NAMES`) under ``names``.
    """
    async with (
        stdio_client(_browser(shots, width)) as (reading, writing),
        ClientSession(reading, writing) as session,
    ):
        await session.initialize()
        window = Window(session, f"mockup-{program}-{width}")
        await window.go(mockup_address(address, program, views[0]))
        names = await window.read(list, _MOCKUP_NAMES)
        views_counted = {}
        for view in views:
            at = mockup_address(address, program, view)
            await window.go(at)
            await window.shot(view)
            views_counted[view] = await press_all(window, at)
        return {"names": names, "views": views_counted}


def count_mockup(
    address: str,
    walked: Path,
    out: Path,
    chosen: tuple[str, ...],
    widths: tuple[int, ...],
) -> int:
    """Count the mockup's views as the walk in ``walked`` counted the window's; compare them.

    Each program and width is kept under ``out/seats``, its views' controls with its program's
    own names, and not counted again. Writes ``mockup.json`` under ``out``, prints each view's
    counts in both, each difference by view and width and the names of the controls only one of
    them holds, and returns 0: a difference is reported, never a failure. A control's name is
    compared as :func:`without_its_own` writes it, each side's by its own program's names, so
    two controls that differ by what the two programs hold are one control.
    """
    record = json.loads(walked.read_text(encoding="utf-8"))
    shots = out / "shots"
    shots.mkdir(parents=True, exist_ok=True)
    pages = tuple(record["pages"])
    mockup: dict[str, list[dict[str, Any]]] = {}
    own: dict[str, set[str]] = {}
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
            seat_record = json.loads(kept.read_text(encoding="utf-8"))
            own[f"{program}/{width}"] = set(seat_record["names"])
            for view, controls in seat_record["views"].items():
                mockup[f"{program}/{width}/{view}"] = controls
    (out / "mockup.json").write_text(
        json.dumps(mockup, indent=2), encoding="utf-8"
    )
    print(f"{'view':<34}{'window':>16}{'mockup':>16}  data-to")
    for key, controls in mockup.items():
        window = record["views"].get(key, [])
        seat = "/".join(key.split("/")[:2])
        ours, others = set(record["names"].get(seat, [])), own[seat]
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
        names = Counter(without_its_own(c["name"], ours) for c in window)
        names.subtract(without_its_own(c["name"], others) for c in controls)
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
    widths = tuple(args.width or (WIDTH,))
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
