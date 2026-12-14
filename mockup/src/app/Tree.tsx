/** Layout B: the tree at the left, the view's three ladders over the pages, and the pages as tabs, one or two side by side. */
import { ChevronDown, ChevronRight, Columns2, X } from "lucide-react";
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";

import { pageRow } from "../design";
import { nameOf, type Program, type Ref, ref } from "../program";
import { Page } from "../pages";
import { asksFor, ofThing, type State, statesOn, viewOf, wordsOf, viewKey } from "../states";
import { Asked } from "../ui/said";
import { count } from "../words";
import { Acts } from "./Acts";
import { HereBeside, type Tab, useTabs } from "./beside";
import { type Here, HOME, type To } from "./here";
import { pagesOf, PLACES, placeOf, rowOf } from "./places";
import { go, useApp } from "./store";
import { countOf, noneInView, thingsOf, type Thing } from "./listed";
import { Ladders, useViewMenu, ViewHead } from "./View";

/** A group of more things than this opens on a search and its first rows, from the design sheet. */
const MANY = 40;
/** How many rows a searched group shows; provisional. */
const FIRST = 8;
/** The pages that draw a whole image, which only the tab in front can show. */
const ALONE = ["annotate/image", "annotate/cloud"];
/** The kind of thing a page that is opened from a name is of. */
const KIND_OF: Record<string, Ref["kind"]> = {
  "home/orchard": "orchard", "home/plant": "plant", "home/trait": "trait", "annotate/image": "image", "annotate/cloud": "raster", "training/run": "run", "training/model": "model", "results/trait": "trait", "results/evaluation": "evaluation",
};

/** Open a page in a tab: the passing one, or a kept one on a double click. A page already open in a tab is brought to the front. */
export function openTab(to: To, keep: boolean): void {
  const { tabs } = useTabs.getState();
  const same = tabs.find((t) => t.to.page === to.page && (t.to.of ?? "") === (to.of ?? ""));
  const id = Math.max(0, ...tabs.map((t) => t.id)) + 1;
  const passing = tabs.find((t) => !t.kept);
  if (same) useTabs.setState({ at: same.id, tabs: tabs.map((t) => (t.id === same.id ? { ...t, to, kept: t.kept || keep } : t)) });
  else if (passing && !keep) useTabs.setState({ at: passing.id, tabs: tabs.map((t) => (t.id === passing.id ? { ...t, to } : t)) });
  else useTabs.setState({ at: id, tabs: [...tabs, { id, to, kept: keep }] });
  go(to);
}

/** The address a tab keeps of where the window is. */
const toOf = ({ page, of, at, subject, by, find }: Here): To => ({ page, of, at, subject, by, find });
/** The name of a tab or an open page: the thing it is of, or its page. */
export function tabName(p: Program, to: To): string {
  const kind = KIND_OF[to.page];
  const of = kind && to.of ? (kind === "run" && p.sweeps.some((w) => w.id === to.of) ? ref("sweep", to.of) : ref(kind, to.of)) : null;
  return (of && nameOf(p, of)) || pageRow(to.page).name;
}

/** One thing of the tree, with its count, the mark of a state that waits on a person, and what stands under it. */
function ThingRow({ x, states, depth }: { x: Thing; states: State[]; depth: number }) {
  const here = useApp((s) => s.here);
  const [open, setOpen] = useState(false);
  const told = x.of ? ofThing(states, x.of).filter((s) => !s.title && asksFor(s)) : [];
  const on = here.page === x.to.page && here.of === x.to.of && (x.to.at === undefined || here.at === x.to.at);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { if (on) row.current?.scrollIntoView({ block: "nearest" }); }, [on]);
  return (
    <>
      <div ref={row} className={`tree-row thing ${on ? "on" : ""}`} style={{ paddingLeft: 8 + depth * 14 }} data-tree-thing={x.key} data-depth={depth} onClick={() => openTab(x.to, false)} onDoubleClick={() => openTab(x.to, true)}>
        <Fold has={!!x.kids} open={open} onFold={() => setOpen(!open)} />
        <span className="tree-name">{x.name}</span>
        {told[0] && <span className="tree-state" data-tip={told.map(wordsOf).join(". ")}><Asked /></span>}
        {x.n !== undefined && <span className="n">{count(x.n)}</span>}
      </div>
      {open && x.kids && <Things all={x.kids()} states={states} depth={depth + 1} />}
    </>
  );
}

/** A button that folds what stands under a row, or room where nothing does. */
function Fold({ has, open, onFold }: { has: boolean; open: boolean; onFold: () => void }) {
  if (!has) return <span className="tree-fold" />;
  return <button type="button" className="tree-fold" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} onClick={(e: MouseEvent) => { e.stopPropagation(); onFold(); }}>{open ? <ChevronDown className="i" /> : <ChevronRight className="i" />}</button>;
}

/** The things under a row; a group of hundreds opens on a search and its first rows. */
function Things({ all, states, depth }: { all: Thing[]; states: State[]; depth: number }) {
  const [find, setFind] = useState("");
  const many = all.length > MANY;
  const found = many && find ? all.filter((x) => x.name.toLowerCase().includes(find.toLowerCase())) : all;
  return (
    <>
      {many && <div className="tree-find" style={{ paddingLeft: 8 + depth * 14 }}><input className="typed" aria-label="Search" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /><span className="n">{`${Math.min(FIRST, found.length)} of ${count(found.length)}`}</span></div>}
      {(many ? found.slice(0, FIRST) : found).map((x) => <ThingRow key={x.key} x={x} states={states} depth={depth} />)}
    </>
  );
}

/** A row of the tree for a page, with its count and state, the state left out where the view holds none of its kind, and its things under it. */
function PageRow({ page, open, onFold }: { page: string; open: boolean; onFold: () => void }) {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const v = useMemo(() => viewOf(p, here), [p, viewKey(here)]);
  const things = useMemo(() => thingsOf(p, v, page), [p, v, page]);
  const states = statesOn(p, { ...here, page, of: undefined, at: undefined, subject: undefined, by: undefined, find: undefined, ask: undefined, about: undefined });
  const none = useMemo(() => noneInView(p, here, page), [p, v, page]);
  const asked = none ? [] : states.filter((s) => !s.on && !s.title && asksFor(s));
  const on = rowOf(here.page) === page && !things.some((x) => x.to.page === here.page && x.to.of === here.of);
  return (
    <div data-tree-group={page}>
      <div className={`tree-row page ${on ? "on" : ""}`} data-tree={page} onClick={() => openTab({ page }, false)} onDoubleClick={() => openTab({ page }, true)}>
        <Fold has={things.length > 0} open={open} onFold={onFold} />
        <span className="tree-name">{pageRow(page).name}</span>
        {asked.length > 0 && <span className="tree-state" data-tip={asked.map(wordsOf).join(". ")}><Asked /></span>}
        {things.length > 0 && <span className="n">{count(countOf(p, v, page, things))}</span>}
      </div>
      {open && <Things all={things} states={states} depth={1} />}
    </div>
  );
}

/** The pages part of the tree: the five places, each with its pages, and under each page its things by name. */
function Pages() {
  const p = useApp((s) => s.program);
  const page = useApp((s) => s.here.page);
  const [flipped, setFlipped] = useState<string[]>([]);
  const isOpen = (id: string) => (id !== page && id === rowOf(page)) !== flipped.includes(id);
  if (!p.institution) return <nav className="tree-pages" aria-label="Pages"><div className="tree-place"><h3>{placeOf(HOME)}</h3><div className={`tree-row page ${page === HOME ? "on" : ""}`} onClick={() => openTab({ page: HOME }, true)}><span className="tree-fold" /><span className="tree-name">{pageRow(HOME).name}</span></div></div></nav>;
  return (
    <nav className="tree-pages" aria-label="Pages">
      {PLACES.map((place) => (
        <div key={place} className="tree-place">
          <h3>{place}</h3>
          {pagesOf(place).filter((id) => id !== "annotate/image").map((id) => <PageRow key={id} page={id} open={isOpen(id)} onFold={() => setFlipped(flipped.includes(id) ? flipped.filter((x) => x !== id) : [...flipped, id])} />)}
        </div>
      ))}
    </nav>
  );
}

/** The ladders part of the tree, which is B's view menu: a ladder asked for elsewhere, such as the image strip's date, is brought into sight here. */
function InView() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const at = useViewMenu((s) => s.open);
  useEffect(() => { if (at) useViewMenu.setState({ open: null }); }, [at]);
  if (!p.institution) return null;
  return <section className="tree-ladders" aria-label="View"><Ladders p={p} here={here} home={p.institution.name} at={at} /></section>;
}

/** The left column of layout B: what is in view and the saved views at its head, then one tree of the three ladders, whose ticks put things in view, and the pages, which open as tabs. */
export function TreeSide() {
  return (
    <div className="tree-side">
      <div className="tree-view"><ViewHead /></div>
      <div className="tree"><InView /><Pages /></div>
    </div>
  );
}

/** The row of tabs, with the page's commands at its right end. A tab that passes is drawn in italics until it is kept. */
function TabRow() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const { tabs, at, beside } = useTabs();
  const where = JSON.stringify(toOf(here));
  useEffect(() => {
    const to = toOf(here);
    useTabs.setState((s) => (s.tabs.length ? { tabs: s.tabs.map((t) => (t.id === s.at ? { ...t, to } : t)) } : { tabs: [{ id: 1, to, kept: true }], at: 1 }));
  }, [where]);
  const front = (t: Tab) => { useTabs.setState({ at: t.id, beside: beside === t.id ? null : beside }); go(t.to); };
  const shut = (t: Tab) => {
    const left = tabs.filter((x) => x.id !== t.id);
    const next = t.id === at ? (left[Math.max(0, tabs.indexOf(t) - 1)] ?? null) : null;
    useTabs.setState({ tabs: left, beside: beside === t.id || next?.id === beside ? null : beside, ...(next ? { at: next.id } : {}) });
    if (next) go(next.to);
  };
  return (
    <div className="thin tab-row">
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <div key={t.id} role="tab" aria-selected={t.id === at} className={`tab ${t.id === at ? "on" : ""} ${t.kept ? "" : "passing"} ${t.id === beside ? "second" : ""}`} data-tab={t.to.page} onClick={() => front(t)} onDoubleClick={() => useTabs.setState({ tabs: tabs.map((x) => (x.id === t.id ? { ...x, kept: true } : x)) })}>
            <span className="tab-name">{tabName(p, t.to)}</span>
            {t.id !== at && !ALONE.includes(t.to.page) && <button type="button" className="cmd icon" aria-label="Beside" data-tip="Beside" aria-pressed={t.id === beside} onClick={(e) => { e.stopPropagation(); useTabs.setState({ beside: beside === t.id ? null : t.id }); }}><Columns2 className="i" /></button>}
            {tabs.length > 1 && <button type="button" className="cmd icon" aria-label="Close" data-tip="Close" onClick={(e) => { e.stopPropagation(); shut(t); }}><X className="i" /></button>}
          </div>
        ))}
      </div>
      <Acts />
    </div>
  );
}

/** The middle of layout B: the tab row, the page in front, and the tab beside it where one is. */
export function Tabbed() {
  const here = useApp((s) => s.here);
  const { tabs, beside } = useTabs();
  const other = tabs.find((t) => t.id === beside && t.id !== useTabs.getState().at);
  const there: Here | null = other ? { ...here, of: undefined, at: undefined, subject: undefined, by: undefined, find: undefined, ask: undefined, about: undefined, ...other.to } : null;
  return (
    <div className="work">
      <TabRow />
      <div className={`tabbed ${there ? "split" : ""}`}>
        <main className="page" data-page={here.page} key={here.page}><Page /></main>
        {there && <HereBeside.Provider value={there}><main className="page second" data-beside={there.page} key={`beside ${there.page}`}><Page at={there.page} /></main></HereBeside.Provider>}
      </div>
    </div>
  );
}
