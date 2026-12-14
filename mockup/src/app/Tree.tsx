/** Layout B: the project's tree at the left with properties under it, and the pages as tabs, one or two side by side. */
import { ChevronDown, ChevronRight, Columns2, X } from "lucide-react";
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";

import { pageRow } from "../design";
import { day, imageId, index, nameOf, orchardName, plotName, type Program, type Ref, ref } from "../program";
import { Page } from "../pages";
import { asksFor, labelingsIn, ofThing, passesIn, type State, statesOn, type View, viewOf, wordsOf, viewKey, queueInView, inView } from "../states";
import { Asked } from "../ui/said";
import { count } from "../words";
import { Acts } from "./Acts";
import { HereBeside, type Tab, useTabs } from "./beside";
import type { Here, To } from "./here";
import { pagesOf, PLACES, rowOf } from "./places";
import { go, useApp } from "./store";
import { ViewLine } from "./View";

/** A thing that stands under a row of the tree: its name, where it opens, what it is, how many it holds, and what stands under it. */
interface Thing { key: string; name: string; to: To; of?: Ref; n?: number; kids?: () => Thing[] }

/** A group of more things than this opens on a search and its first rows, from the design sheet. */
const MANY = 40;
/** How many rows a searched group shows; provisional. */
const FIRST = 8;
/** The pages that draw a whole image, which only the tab in front can show. */
const ALONE = ["annotate/image", "annotate/cloud"];
/** The kind of thing a page that is opened from a name is of. */
const KIND_OF: Record<string, Ref["kind"]> = {
  "project/orchard": "orchard", "project/plant": "plant", "project/trait": "trait", "annotate/image": "image", "annotate/cloud": "raster", "training/run": "run", "training/model": "model", "results/trait": "trait", "results/evaluation": "evaluation",
};

/** The images of a capture, each opening on the canvas. */
const imagesOf = (p: Program, capture: string, subject?: string): Thing[] => {
  const c = index(p).capture.get(capture);
  return c ? Array.from({ length: c.count }, (_, i) => { const id = imageId(c.id, i); return { key: id, name: nameOf(p, ref("image", id)), to: { page: "annotate/image", of: id, subject }, of: ref("image", id) }; }) : [];
};

/** The things in view that stand under each row of the tree. */
function thingsOf(p: Program, v: View, page: string): Thing[] {
  return held(p, v, everyThingOf(p, v, page));
}
/** The things in view among these, each with only its own things in view when it unfolds. */
function held(p: Program, v: View, all: Thing[]): Thing[] {
  return all.filter((x) => !x.of || inView(p, v, x.of)).map((x) => { const kids = x.kids; return kids ? { ...x, kids: () => held(p, v, kids()) } : x; });
}
/** Every thing that stands under a row of the tree, before the view. */
function everyThingOf(p: Program, v: View, page: string): Thing[] {
  const at = index(p);
  switch (page) {
    case "project/orchards": return v.orchards.map((o) => { const plants = (at.plantsIn.get(o.id) ?? []).filter((x) => x.state !== "replaced" && v.plantIn(x)); return { key: o.id, name: orchardName(p, o.id), to: { page: "project/orchard", of: o.id }, of: ref("orchard", o.id), n: plants.length, kids: () => plants.map((x) => ({ key: x.id, name: plotName(x), to: { page: "project/plant", of: x.id }, of: ref("plant", x.id) })) }; });
    case "project/images": return [
      ...p.datasets.filter((d) => inView(p, v, ref("dataset", d.id))).map((d) => { const own = v.captures.filter((c) => c.dataset === d.id); return { key: d.id, name: nameOf(p, ref("dataset", d.id)), to: { page: "project/images", of: d.id }, of: ref("dataset", d.id), n: own.length, kids: () => own.map((c) => ({ key: c.id, name: nameOf(p, ref("capture", c.id)), to: { page: "project/images", of: d.id, at: c.id }, of: ref("capture", c.id), n: c.count, kids: () => imagesOf(p, c.id) })) }; }),
      ...p.rasters.filter((r) => r.kind !== "Orthomosaic" && v.ids.has(r.orchard)).map((r) => ({ key: r.id, name: nameOf(p, ref("raster", r.id)), to: { page: "annotate/cloud", of: r.id }, of: ref("raster", r.id) })),
    ];
    case "project/traits": return p.traits.map((t) => ({ key: t.id, name: nameOf(p, ref("trait", t.id)), to: { page: "project/trait", of: t.id }, of: ref("trait", t.id) }));
    case "project/reference": return p.references.map((r) => ({ key: r.id, name: nameOf(p, ref("reference", r.id)), to: { page: "project/reference", of: r.id }, of: ref("reference", r.id), n: r.rows.length }));
    case "project/capture": return p.capturePlans.filter((x) => inView(p, v, ref("plan", x.id))).map((x) => ({ key: x.id, name: nameOf(p, ref("plan", x.id)), to: { page: "project/capture", of: x.id }, of: ref("plan", x.id) }));
    case "project/plan": return p.agentPlans.map((a) => ({ key: a.id, name: a.name, to: { page: "project/plan", of: a.id }, of: ref("agentplan", a.id), n: a.steps.length }));
    case "annotate/queue": return queueInView(p, v).map((w) => ({ key: `${w.image}/${w.subject}`, name: nameOf(p, ref("image", w.image)), to: { page: "annotate/image", of: w.image, subject: w.subject }, of: ref("image", w.image) }));
    case "annotate/subjects": return p.subjects.map((s) => ({ key: s.id, name: s.name, to: { page: "annotate/subjects", of: s.id }, of: ref("subject", s.id) }));
    case "annotate/labels": return labelingsIn(p, v).map((l) => ({ key: l.id, name: nameOf(p, ref("labeling", l.id)), to: { page: "annotate/labels", of: l.id }, of: ref("labeling", l.id), n: l.images.length, kids: () => l.images.map((i) => { const id = imageId(l.capture, i); return { key: id, name: nameOf(p, ref("image", id)), to: { page: "annotate/image", of: id, subject: l.subject }, of: ref("image", id) }; }) }));
    case "training/runs": return [...p.runs.map((r) => ({ key: r.id, name: nameOf(p, ref("run", r.id)), to: { page: "training/run", of: r.id }, of: ref("run", r.id) })), ...p.sweeps.map((w) => ({ key: w.id, name: nameOf(p, ref("sweep", w.id)), to: { page: "training/run", of: w.id }, of: ref("sweep", w.id) }))];
    case "training/models": return p.models.map((m) => ({ key: m.id, name: nameOf(p, ref("model", m.id)), to: { page: "training/model", of: m.id }, of: ref("model", m.id) }));
    case "inference/runs": return passesIn(p, v).map((x) => ({ key: x.id, name: nameOf(p, ref("inference", x.id)), to: { page: "inference/runs", of: x.id }, of: ref("inference", x.id) }));
    case "inference/predictions": return passesIn(p, v).map((x) => ({ key: x.id, name: nameOf(p, ref("inference", x.id)), to: { page: "inference/predictions", of: x.id }, of: ref("inference", x.id) }));
    case "results/traits": return p.traits.filter((t) => v.orchards.some((o) => o.crops.includes(t.crop))).map((t) => { const own = p.evaluations.filter((e) => e.trait === t.id && inView(p, v, ref("evaluation", e.id))); return { key: t.id, name: nameOf(p, ref("trait", t.id)), to: { page: "results/trait", of: t.id }, of: ref("result", t.id), n: own.length || undefined, kids: own.length ? () => own.map((e) => ({ key: e.id, name: `${e.year}, ${day(e.on)}`, to: { page: "results/evaluation", of: e.id }, of: ref("evaluation", e.id) })) : undefined }; });
    case "results/selections": return p.selections.filter((z) => v.ids.has(at.plant.get(z.plant)?.orchard ?? "")).map((z) => ({ key: z.id, name: nameOf(p, ref("plant", z.plant)), to: { page: "results/selections", of: z.id }, of: ref("selection", z.id) }));
    case "results/exports": return p.exports.map((x) => ({ key: x.id, name: nameOf(p, ref("export", x.id)), to: { page: "results/exports", of: x.id }, of: ref("export", x.id) }));
    default: return [];
  }
}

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

/** A row of the tree for a page, with its count and state, and its things under it. */
function PageRow({ page, open, onFold }: { page: string; open: boolean; onFold: () => void }) {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const v = useMemo(() => viewOf(p, here), [p, viewKey(here)]);
  const things = useMemo(() => thingsOf(p, v, page), [p, v, page]);
  const states = statesOn(p, { ...here, page, of: undefined, at: undefined, subject: undefined, by: undefined, find: undefined, ask: undefined, about: undefined });
  const asked = states.filter((s) => !s.on && !s.title && asksFor(s));
  const on = rowOf(here.page) === page && !things.some((x) => x.to.page === here.page && x.to.of === here.of);
  return (
    <div data-tree-group={page}>
      <div className={`tree-row page ${on ? "on" : ""}`} data-tree={page} onClick={() => openTab({ page }, false)} onDoubleClick={() => openTab({ page }, true)}>
        <Fold has={things.length > 0} open={open} onFold={onFold} />
        <span className="tree-name">{pageRow(page).name}</span>
        {asked.length > 0 && <span className="tree-state" data-tip={asked.map(wordsOf).join(". ")}><Asked /></span>}
        {things.length > 0 && <span className="n">{count(things.length)}</span>}
      </div>
      {open && <Things all={things} states={states} depth={1} />}
    </div>
  );
}

/** The tree: the five places, each with its pages, and under each page its things by name. */
function Tree() {
  const p = useApp((s) => s.program);
  const page = useApp((s) => s.here.page);
  const [flipped, setFlipped] = useState<string[]>([]);
  const isOpen = (id: string) => (id !== page && id === rowOf(page)) !== flipped.includes(id);
  if (!p.open) return <nav className="tree" aria-label="Project"><div className={`tree-row page ${page === "projects" ? "on" : ""}`} onClick={() => openTab({ page: "projects" }, true)}><span className="tree-fold" /><span className="tree-name">{pageRow("projects").name}</span></div></nav>;
  return (
    <nav className="tree" aria-label="Project">
      {PLACES.map((place) => (
        <div key={place} className="tree-place">
          <h3>{place}</h3>
          {pagesOf(place).filter((id) => id !== "annotate/image").map((id) => <PageRow key={id} page={id} open={isOpen(id)} onFold={() => setFlipped(flipped.includes(id) ? flipped.filter((x) => x !== id) : [...flipped, id])} />)}
        </div>
      ))}
    </nav>
  );
}

/** The left column of layout B: the view line at its head, the tree that follows it, and under it the properties of what is in hand, or the layers while an image is in front. */
export function TreeSide() {
  return (
    <div className="tree-side">
      <div className="tree-view"><ViewLine /></div>
      <Tree />
      <div className="tree-props" ref={(el) => { if (useTabs.getState().props !== el) useTabs.setState({ props: el }); }} />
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
