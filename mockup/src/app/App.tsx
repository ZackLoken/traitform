/** The application's window: the mockup's switches, the top bar, the place's row, the page and the panes. */
import { ChevronDown, Ellipsis, Files, FolderKanban, Settings, UserRound } from "lucide-react";
import { useLayoutEffect, useMemo } from "react";

import { type Command as Act, type CommandName, COMMANDS, isCommand, isHidden, whyNot } from "../commands/registry";
import { pageRow } from "../design";
import { completedNow } from "../canvas/edit";
import { day, index, nameOf, personName, type Program, queueIn, ref, shared, standingOf, yearsOf } from "../program";
import { Page } from "../pages";
import { problemsOf, viewOf, yearOfResult } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Command, keysOf } from "../ui/said";
import { Sized } from "../ui/parts";
import { Tip } from "../ui/Tip";
import { MEANS, say } from "../words";
import { LAYOUTS, PROGRAM_NAMES, DRAWN, type Here, VERSIONS } from "./here";
import { Panes } from "./Panes";
import { BESIDE, MAIN, ON_PAGE, ON_TOP, pagesOf, PLACES, placeOf, rowOf } from "./places";
import { Search } from "./Search";
import { addPerson, change, go, setMe, turn, useApp } from "./store";
import { agentLeft, agentNext } from "./agent";
import { later, nextDay } from "./work";
import { Asked } from "../forms";

/** What the mockup pushes on by hand: the agent's side of the conversation, and the day. */
function Pushes() {
  const p = useApp((s) => s.program);
  const left = agentLeft(p, useApp((s) => s.stepped));
  const why = !p.open ? "No project is open" : !p.agentReady ? "Agent is not set up on this computer" : !left ? "Completed" : undefined;
  return (
    <>
      <button type="button" className="strip-pick" data-push="agent" aria-disabled={why ? true : undefined} data-tip={why ? "Next step of Agent" : undefined} data-why={why} onClick={() => { if (!why) agentNext(); }}>Next step of Agent</button>
      <button type="button" className="strip-pick" data-push="time" onClick={() => later(10)}>10 minutes later</button>
      <button type="button" className="strip-pick" data-push="day" data-tip="Next day" onClick={nextDay}>{day(p.today, true)}</button>
    </>
  );
}
/** The main command of the page in hand: on a result whose year no evaluation covers, Evaluate where it can act. */
function mainOf(p: Program, here: Here): string | undefined {
  const t = here.page === "results/trait" ? index(p).trait.get(here.of ?? "") : undefined;
  const at = { p, here, on: null };
  return t && standingOf(p, t.id, undefined, yearOfResult(p, t, viewOf(p, here))).state === "not evaluated" && !isHidden("Evaluate", at) && !whyNot("Evaluate", at) ? "Evaluate" : MAIN[here.page];
}
/** The switches of the mockup itself, above the window and plainly no part of it. */
function Strip() {
  const here = useApp((s) => s.here);
  const pick = <K extends "version" | "layout" | "program" | "theme">(key: K, name: string, all: [Here[K], string][], built: (x: Here[K]) => boolean = () => true) => (
    <Menu label={name} className="strip-pick" face={<>{all.find(([x]) => x === here[key])?.[1]}<ChevronDown className="i" /></>}>
      {(close) => all.map(([x, word]) => <MenuItem key={String(x)} name={word} checked={x === here[key]} why={built(x) ? null : "Not in this version"} onPick={() => { close(); change({ [key]: x }); }} />)}
    </Menu>
  );
  return (
    <div className="strip" data-strip>
      <span>Mockup</span>
      {pick("version", "Version", Object.entries(VERSIONS).map(([n, word]) => [Number(n), `${n}. ${word}`]), (x) => DRAWN.versions.includes(x))}
      {pick("layout", "Layout", (Object.keys(LAYOUTS) as Here["layout"][]).map((x) => [x, `${x}. ${LAYOUTS[x]}`]), (x) => DRAWN.layouts.includes(x))}
      {pick("program", "Program", Object.entries(PROGRAM_NAMES) as [Here["program"], string][])}
      {pick("theme", "Theme", [["dark", "Dark"], ["light", "Light"]])}
      <Pushes />
      <span className="strip-end">{here.photos === "drawn" ? "No image is real" : "No data here is real, 12 images are"}</span>
    </div>
  );
}

/** A ring that fills to a share of a whole, from 0 to 1. */
const Ring = ({ share }: { share: number }) => <svg viewBox="0 0 20 20" className="ring" role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100}><circle cx={10} cy={10} r={7.5} fill="none" stroke="var(--lift)" strokeWidth={3} /><circle cx={10} cy={10} r={7.5} fill="none" stroke="var(--green)" strokeWidth={3} strokeDasharray={`${share * 47.1} 47.1`} transform="rotate(-90 10 10)" /></svg>;
/** What is running now, each a way to it. */
function Running() {
  const p = useApp((s) => s.program);
  const runs = p.runs.filter((r) => r.state === "running").map((r) => ({ id: r.id, name: nameOf(p, ref("run", r.id)), share: r.epoch / r.epochs, to: { page: "training/run", of: r.id } }));
  const reads = p.inferences.filter((x) => x.state === "running").map((x) => ({ id: x.id, name: nameOf(p, ref("inference", x.id)), share: x.done / x.of, to: { page: "inference/runs", of: x.id } }));
  const all = [...runs, ...reads];
  return <>{all.slice(0, 2).map((x) => <button type="button" key={x.id} className="act wide running" data-to={x.to.page} aria-label={x.name} data-tip={x.name} onClick={() => go(x.to)}><Ring share={x.share} /><span className="running-name">{x.name}</span></button>)}</>;
}

/** The orchards and years the pages show, each a menu, where the project has an orchard. */
function Scope() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  if (!p.orchards.length) return null;
  const years = yearsOf(p);
  const on = pageRow(here.page).scope;
  const names = p.orchards.map((o) => ({ id: o.id, name: shared(p.orchards.map((x) => x.name), o.name) ? `${o.name}, ${o.sits}` : o.name }));
  const toggle = <T,>(all: T[], x: T): T[] => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x]);
  const pick = <T extends string | number>(label: string, every: string, all: { id: T; name: string }[], chosen: T[], set: (x: T[]) => void) => (
    <Menu label={label} className={`name scope ${on ? "" : "idle"}`} tip={on ? undefined : "Not used on this page"} face={<>{chosen.length === 0 ? (all.length === 1 ? all[0].name : every) : chosen.length === 1 ? all.find((x) => x.id === chosen[0])?.name : `${chosen.length} ${label.toLowerCase()}`}<ChevronDown className="i" /></>}>
      {() => (
        <>
          {all.length > 1 && <MenuItem name={every} checked={!chosen.length} onPick={() => set([])} />}
          {all.map((x) => { const held = chosen.includes(x.id); return <MenuItem key={x.id} name={x.name} checked={held} onPick={() => { const next = toggle(chosen, x.id); set(next.length === all.length ? [] : next); }} />; })}
        </>
      )}
    </Menu>
  );
  return (
    <>
      {pick("Orchards", `All ${p.orchards.length} orchards`, names, here.orchards, (orchards) => turn({ orchards }))}
      {years.length > 0 && pick("Years", `All ${years.length} years`, years.map((y) => ({ id: y, name: String(y) })), here.years, (next) => turn({ years: next }))}
    </>
  );
}

/** The person at work, by initials, with a menu to change who is at work. */
function Person() {
  const p = useApp((s) => s.program);
  if (p.me === null) return null;
  const me = p.me;
  const initials = personName(p, me).split(" ").map((x) => x[0]).join("").slice(0, 2);
  return (
    <span id="person-at">
      <Menu label="Switch person" className="initials" tip={personName(p, me)} right face={<span id="person" onClick={(e) => { if (!e.isTrusted) { e.stopPropagation(); e.currentTarget.closest("button")?.click(); } }}>{initials}</span>}>
        {(close) => (
          <>
            <div className="menu-head"><UserRound className="i" />Switch person</div>
            {p.people.map((x) => <MenuItem key={x.id} name={shared(p.people.map((y) => y.name), x.name) ? `${x.name}, ${x.team}` : x.name} checked={x.id === me} onPick={() => { close(); setMe(x.id); }} />)}
            <input className="menu-field" aria-label="Another person" placeholder="Another person" onKeyDown={(e) => { const name = e.currentTarget.value.trim(); if (e.key === "Enter" && name) { close(); addPerson(name); } }} />
          </>
        )}
      </Menu>
    </span>
  );
}

/** The top bar: the project, the scope, the places, what is going on, undo and redo, search and the panes. */
function TopBar() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const last = useApp((s) => s.last);
  const project = p.projects.find((x) => x.id === p.open);
  const place = here.page === "compare" ? "" : placeOf(here.page);
  const news = p.events.filter((e) => e.isNew).length;
  const wrong = problemsOf(p).length;
  const waits = p.chats.some((c) => c.waits);
  return (
    <div className="top">
      <div className="side">
        <button type="button" className="logo" aria-label="Projects" data-tip="Projects" data-to="projects" onClick={() => go({ page: "projects" })}><img src="/assets/WHITE_SI_logo_CIRCLEONLY.png" alt="" /></button>
        <Menu label="Project" className="name" face={<>{project?.name ?? "No project"}<ChevronDown className="i" /></>}>
          {(close) => (
            <>
              <MenuItem name="Projects" icon={<FolderKanban className="i" />} onPick={() => { close(); go({ page: "projects" }); }} />
              {project && <MenuItem name="Files" icon={<Files className="i" />} onPick={() => { close(); go({ page: "project/files" }); }} />}
              {project && <MenuItem name="Settings" icon={<Settings className="i" />} onPick={() => { close(); go({ page: "project/settings" }); }} />}
            </>
          )}
        </Menu>
        <Scope />
      </div>
      <nav className="places" aria-label="Places">
        {!project && PLACES.map((x) => <button type="button" key={x} className="place" aria-disabled data-why="Open a project first" data-tip={x}>{x}</button>)}
        {project && PLACES.map((x) => <button type="button" key={x} aria-current={x === place ? "page" : undefined} className={`place ${x === place ? "on" : ""}`} onClick={() => go(last[x] ?? { page: pagesOf(x)[0] })}>{x}</button>)}
      </nav>
      <div className="side end">
        {project && <Running />}
        {project && <span className="undo-redo"><Command name="Undo" look="icon" /><Command name="Redo" look="icon" /></span>}
        {project && <button type="button" className="search" aria-label="Search" data-command="Search" data-tip={`Search  ${keysOf("Search")}`} onClick={() => turn({ search: "" }, true)}><COMMANDS.Search.icon className="i" /><span>Search</span></button>}
        {project && <PaneButton id="agent" name="Agent" mark={waits ? "waits" : ""} />}
        {project && <PaneButton id="notifications" name="Notifications" mark={wrong ? "wrong" : ""} n={news} />}
        <PaneButton id="help" name="Help" mark="" />
        <Person />
      </div>
    </div>
  );
}
/** A button that opens or shuts a pane, with a mark for what it holds. */
function PaneButton({ id, name, mark, n = 0 }: { id: string; name: CommandName; mark: string; n?: number }) {
  const open = useApp((s) => s.here.panes.includes(id));
  const { icon: Icon } = COMMANDS[name];
  return (
    <button type="button" aria-label={`${name}${mark === "waits" ? ", awaiting your answer" : mark === "wrong" ? ", with problems" : ""}${n ? `, ${n} new` : ""}`} aria-pressed={open} data-command={name} data-tip={`${name}${keysOf(name) ? `  ${keysOf(name)}` : ""}`} className={`act ${open ? "on" : ""}`} onClick={() => (COMMANDS[name] as Act).run?.({ p: useApp.getState().program, here: useApp.getState().here, on: null })}>
      <Icon className="i" />
      {mark && <i className={`dot ${mark}`} />}{n > 0 && <b className="badge">{n}</b>}
    </button>
  );
}

const pen = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
/** How wide a command's button is drawn, from its name. */
const wide = (name: string, main: boolean): number => { pen.font = "500 13px Archivo"; return Math.ceil(pen.measureText(name).width) + (main ? 44 : 43); };

/** The thin row: the place's pages at the left, the page's commands at the right, its main one last. */
function ThinRow() {
  const here = useApp((s) => s.here);
  const p = useApp((s) => s.program);
  const hand = useApp((s) => s.hand);
  const depth = useApp((s) => s.depth);
  const place = placeOf(here.page);
  const at = { p, here, on: hand };
  const view = viewOf(p, here);
  const main = mainOf(p, here);
  const all = useMemo(() => pageRow(here.page).acts.filter((x): x is CommandName => isCommand(x) && x !== main && !ON_TOP.includes(x) && !(ON_PAGE[here.page] ?? []).includes(x) && !isHidden(x, at)), [p, here, hand]);
  const pages = place === "none" ? [] : pagesOf(place);
  const main_ = main && isCommand(main) && pageRow(here.page).acts.includes(main) && !isHidden(main, at) ? main : null;
  return (
    <div className="thin">
      {depth > 0 && <Command name="Back" look="icon" />}
      <nav className="chips" aria-label={place === "none" ? "Page" : place}>
        {pages.map((id) => <button type="button" key={id} aria-current={id === here.page ? "page" : undefined} className={`chip ${id === here.page ? "on" : id === rowOf(here.page) ? "near" : ""}`} data-tip={MEANS[pageRow(id).name]} onClick={() => go({ page: id })}>{pageRow(id).name}{id === "annotate/queue" && queueIn(p, [...view.captures, ...view.maps]).length > 0 && <i className="count">{queueIn(p, [...view.captures, ...view.maps]).length}</i>}</button>)}
        {place === "none" && <span className="chip on">{pageRow(here.page).name}</span>}
      </nav>
      <Sized className="acts-at">
        {(w) => {
          let left = w - (main_ ? wide(main_, true) + 8 : 0);
          const total = all.reduce((n, x) => n + wide(x, false), 0);
          if (total > left) left -= 36;
          const fits = new Set<CommandName>();
          for (const x of [...all.filter((y) => !BESIDE.includes(y)), ...all.filter((y) => BESIDE.includes(y))]) { left -= wide(x, false); if (left < 0) break; fits.add(x); }
          const shown = all.filter((x) => fits.has(x));
          const rest = all.filter((x) => !fits.has(x));
          return (
            <div className="acts" data-commands>
              {shown.map((x) => <Command key={x} name={x} />)}
              {rest.length > 0 && (
                <Menu label="More actions" className="cmd icon" tip="More actions" right face={<Ellipsis className="i" />}>
                  {(close) => rest.map((x) => { const Icon = COMMANDS[x].icon; const why = whyNot(x, at); return <MenuItem key={x} name={x} icon={<Icon className="i" />} keys={keysOf(x)} why={why} onPick={() => { close(); (COMMANDS[x] as { run?: (a: typeof at) => void }).run?.(at); }} />; })}
                </Menu>
              )}
              {main_ && (main_ === "Complete" && completedNow() ? <Command name={main_}>{say("Completed/one")}</Command> : <Command name={main_} look="main" />)}
            </div>
          );
        }}
      </Sized>
    </div>
  );
}

/** The whole window: the bars, the page in front, the panes and any dialog, in the theme asked for. */
export function App() {
  const theme = useApp((s) => s.here.theme);
  const page = useApp((s) => s.here.page);
  const searching = useApp((s) => s.here.search !== undefined);
  useLayoutEffect(() => { document.documentElement.className = theme; }, [theme]);
  return (
    <div className="mock">
      <Strip />
      <div className="win" data-window>
        <TopBar />
        <div className="main">
          <div className="work"><ThinRow /><main className="page" data-page={page} key={page}><Page /></main></div>
          <Panes />
        </div>
      </div>
      {searching && <Search />}
      <Asked />
      <Tip />
    </div>
  );
}
