/** The application's window: the mockup's switches, the top bar, the place's row, the page and the panes. */
import { ChevronDown, Files, Library, Settings, UserRound } from "lucide-react";
import { useLayoutEffect } from "react";

import { atNow, type Command as Act, type CommandName, COMMANDS, isHidden, whyNot } from "../commands/registry";
import { pageRow } from "../design";
import { day, nameOf, personName, type Program, ref, shared } from "../program";
import { Page } from "../pages";
import { problemsOf, viewOf, queueInView } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Command, keysOf } from "../ui/said";
import { Tip } from "../ui/Tip";
import { MEANS } from "../words";
import { LAYOUTS, PROGRAM_NAMES, DRAWN, type Here, VERSIONS } from "./here";
import { Panes } from "./Panes";
import { pagesOf, PLACES, placeOf, rowOf } from "./places";
import { Search } from "./Search";
import { Acts } from "./Acts";
import { Tabbed, TreeSide } from "./Tree";
import { FieldFirst } from "./FieldFirst";
import { addPerson, change, go, setMe, turn, useApp } from "./store";
import { agentLeft, agentNext } from "./agent";
import { later, nextDay } from "./work";
import { Asked } from "../forms";
import { sayView, ViewMenu, ViewLine, viewShown } from "./View";

/** What the mockup pushes on by hand: the agent's side of the conversation, and the day. */
function Pushes() {
  const p = useApp((s) => s.program);
  const left = agentLeft(p, useApp((s) => s.stepped));
  const why = !p.institution ? "Name the institution first" : !p.agentReady ? "Agent is not set up on this computer" : !left ? "Completed" : undefined;
  return (
    <>
      <button type="button" className="strip-pick" data-push="agent" aria-disabled={why ? true : undefined} data-tip={why ? "Next step of Agent" : undefined} data-why={why} onClick={() => { if (!why) agentNext(); }}>Next step of Agent</button>
      <button type="button" className="strip-pick" data-push="time" onClick={() => later(10)}>10 minutes later</button>
      <button type="button" className="strip-pick" data-push="day" data-tip="Next day" onClick={nextDay}>{day(p.today, true)}</button>
    </>
  );
}
/** The switches of the mockup itself, above the window and plainly no part of it. */
function Strip() {
  const here = useApp((s) => s.here);
  const pick = <K extends "version" | "layout" | "program" | "theme">(key: K, name: string, all: [Here[K], string][], built: (x: Here[K]) => boolean = () => true) => (
    <Menu label={name} className="strip-pick" face={<>{all.find(([x]) => x === here[key])?.[1]}<ChevronDown className="i" /></>}>
      {(close) => all.map(([x, word]) => <MenuItem key={String(x)} name={word} checked={x === here[key]} why={built(x) ? null : "Not built yet"} onPick={() => { close(); change({ [key]: x }); }} />)}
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

/** The institution's menu: its saved views, each of which puts its picks in view, Save view, and the institution's files and settings. */
function InstitutionMenu({ p, here, name }: { p: Program; here: Here; name: string }) {
  const shown = viewShown(p, here);
  const at = atNow();
  const Keep = COMMANDS["Save view"].icon;
  return (
    <Menu label="Institution" className="name institution" face={<>{name}<ChevronDown className="i" /></>}>
      {(close) => (
        <>
          <MenuItem name={pageRow("views").name} icon={<Library className="i" />} onPick={() => { close(); go({ page: "views" }); }} />
          {p.views.map((x) => <MenuItem key={x.id} name={x.name} note={sayView(p, x.selected)} checked={x === shown} onPick={() => { close(); turn(x.selected); }} />)}
          {!isHidden("Save view", at) && <MenuItem name="Save view" icon={<Keep className="i" />} keys={keysOf("Save view")} why={whyNot("Save view", at)} onPick={() => { close(); (COMMANDS["Save view"] as Act).run?.(at); }} />}
          <MenuItem name="Files" icon={<Files className="i" />} onPick={() => { close(); go({ page: "home/files" }); }} />
          <MenuItem name="Settings" icon={<Settings className="i" />} onPick={() => { close(); go({ page: "home/settings" }); }} />
        </>
      )}
    </Menu>
  );
}

/** The top bar: the institution, the view, the places, what is going on, undo and redo, search and the panes. */
function TopBar() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const last = useApp((s) => s.last);
  const named = p.institution?.name;
  const place = here.page === "compare" ? "" : placeOf(here.page);
  const news = p.events.filter((e) => e.isNew).length;
  const wrong = problemsOf(p).length;
  const waits = p.chats.some((c) => c.waits);
  return (
    <div className="top">
      <div className="side">
        <button type="button" className="logo" aria-label={pageRow("views").name} aria-disabled={named ? undefined : true} data-why={named ? undefined : "Name the institution first"} data-tip={pageRow("views").name} data-to={named ? "views" : undefined} onClick={() => { if (named) go({ page: "views" }); }}><img src="/assets/WHITE_SI_logo_CIRCLEONLY.png" alt="" /></button>
        {named && <InstitutionMenu p={p} here={here} name={named} />}
        {here.layout === "A" && <ViewLine />}
      </div>
      {here.layout === "A" && <nav className="places" aria-label="Places">
        {!named && PLACES.map((x) => <button type="button" key={x} className="place" aria-disabled data-why="Name the institution first" data-tip={x}>{x}</button>)}
        {named && PLACES.map((x) => <button type="button" key={x} aria-current={x === place ? "page" : undefined} className={`place ${x === place ? "on" : ""}`} onClick={() => go(last[x] ?? { page: pagesOf(x)[0] })}>{x}</button>)}
      </nav>}
      {here.layout !== "A" && <span className="grow" />}
      <div className="side end">
        {named && <Running />}
        {named && <span className="undo-redo"><Command name="Undo" look="icon" /><Command name="Redo" look="icon" /></span>}
        {named && <button type="button" className="search" aria-label="Search" data-command="Search" data-tip={`Search  ${keysOf("Search")}`} onClick={() => turn({ search: "" }, true)}><COMMANDS.Search.icon className="i" /><span>Search</span></button>}
        {named && <PaneButton id="agent" name="Agent" mark={waits ? "waits" : ""} />}
        {named && <PaneButton id="notifications" name="Notifications" mark={wrong ? "wrong" : ""} n={news} />}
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

/** The thin row: the place's pages at the left, the page's commands at the right, its main one last. */
function ThinRow() {
  const here = useApp((s) => s.here);
  const p = useApp((s) => s.program);
  const depth = useApp((s) => s.depth);
  const place = placeOf(here.page);
  const view = viewOf(p, here);
  const pages = place === "none" ? [] : pagesOf(place);
  return (
    <div className="thin">
      {depth > 0 && <Command name="Back" look="icon" />}
      <nav className="chips" aria-label={place === "none" ? "Page" : place}>
        {pages.map((id) => <button type="button" key={id} aria-current={id === here.page ? "page" : undefined} className={`chip ${id === here.page ? "on" : id === rowOf(here.page) ? "near" : ""}`} data-tip={MEANS[pageRow(id).name]} onClick={() => go({ page: id })}>{pageRow(id).name}{id === "annotate/queue" && queueInView(p, view).length > 0 && <i className="count">{queueInView(p, view).length}</i>}</button>)}
        {place === "none" && <span className="chip on">{pageRow(here.page).name}</span>}
      </nav>
      <Acts />
    </div>
  );
}

/** The whole window: the bars, the page in front, the panes and any dialog, in the theme asked for. */
export function App() {
  const theme = useApp((s) => s.here.theme);
  const page = useApp((s) => s.here.page);
  const layout = useApp((s) => s.here.layout);
  const searching = useApp((s) => s.here.search !== undefined);
  useLayoutEffect(() => { document.documentElement.className = theme; }, [theme]);
  return (
    <div className={`mock layout-${layout}`}>
      <Strip />
      <div className="win" data-window>
        <TopBar />
        <div className="main">
          {layout === "B" ? <><TreeSide /><Tabbed /></> : layout === "C" ? <FieldFirst /> : <div className="work"><ThinRow /><main className="page" data-page={page} key={page}><Page /></main></div>}
          <Panes />
        </div>
      </div>
      {searching && <Search />}
      <Asked />
      <ViewMenu />
      <Tip />
    </div>
  );
}
