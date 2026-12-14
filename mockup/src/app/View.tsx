/** What is in view: the three ladders, each a tree of check boxes with the count of each value within the rest of the view, as the view's menu in A and C and as the head of B's tree. */
import { ChevronDown, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { create } from "zustand";

import { captureYear, day, index, nameOf, NO_VIEW, type Orchard, type Program, ref, type SavedView, type Selected, yearsOf } from "../program";
import { shownIn, viewOf } from "../states";
import { Command } from "../ui/said";
import { count } from "../words";
import { type Here, LADDERS, type Level } from "./here";
import { turn, useApp } from "./store";

/** The ladders of the view. */
export type Ladder = keyof typeof LADDERS;
/** Which ladder the view's menu is open at, or in B the ladder of the tree asked for, or null. */
export const useViewMenu = create<{ open: Ladder | null }>(() => ({ open: null }));
/** Open the view's menu at a ladder, or in B bring that ladder of the tree into sight. */
export const openView = (at: Ladder = "place"): void => useViewMenu.setState({ open: at });
/** A level of hundreds opens on a search, from the design sheet. */
const MANY = 40;

/** Put what is selected on some levels in view, the rest as it is. */
export const select = (more: Partial<Pick<Here, Level>>): void => turn(more);
/** A list with a value in it or not, as it toggles. */
export const toggled = <T,>(all: T[], x: T): T[] => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x]);

/** One row of a tree: its check box, ticked, not ticked or partly ticked, its name and its count, gray where nothing in the rest of the view matches it, and what stands under it, shown where `opened` or once unfolded. */
function Node({ name, ticked, n, onTick, children, depth, opened = false }: { name: string; ticked: boolean | "mixed"; n?: number; onTick: () => void; children?: ReactNode; depth: number; opened?: boolean }) {
  const [open, setOpen] = useState(opened);
  return (
    <>
      <div className={`view-node ${n === 0 ? "none" : ""}`} style={{ paddingLeft: depth * 16 }}>
        {children ? <button type="button" className="tree-fold" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} onClick={() => setOpen(!open)}>{open ? <ChevronDown className="i" /> : <ChevronRight className="i" />}</button> : <span className="tree-fold" />}
        <button type="button" role="checkbox" aria-checked={ticked} className="tick" onClick={onTick}><i className="box" /><span>{name}</span>{n !== undefined && <em>{count(n)}</em>}</button>
      </div>
      {open && children}
    </>
  );
}

/** The blocks of an orchard as `orchard/n`, where it has more than one; a block is shown only then. */
const blocksOf = (o: Orchard): string[] => (o.blocks > 1 ? Array.from({ length: o.blocks }, (_, i) => `${o.id}/${i + 1}`) : []);
/** The orchard a block is of. */
const orchardOf = (block: string): string => block.slice(0, block.indexOf("/"));
type Placed = Pick<Selected, "farms" | "orchards" | "blocks">;
/** The place picks after a tick on a farm, an orchard or a block, each of which covers what stands under it. A tick on something covered takes it out and keeps the rest of what covered it; a group that becomes whole is picked as the one above it. */
export function placeTicked(p: Program, here: Placed, kind: "farm" | "orchard" | "block", id: string): Placed {
  let { farms, orchards, blocks } = here;
  const ofFarm = (f: string) => p.orchards.filter((o) => o.farm === f).map((o) => o.id);
  const o = kind === "farm" ? undefined : index(p).orchard.get(kind === "orchard" ? id : orchardOf(id));
  const farm = o?.farm ?? id;
  const covered = farms.includes(farm) || (!!o && orchards.includes(o.id)) || blocks.includes(id);
  if (covered) {
    if (kind !== "farm" && farms.includes(farm)) { farms = farms.filter((f) => f !== farm); orchards = [...orchards, ...ofFarm(farm)]; }
    if (kind === "block" && o && orchards.includes(o.id)) { orchards = orchards.filter((x) => x !== o.id); blocks = [...blocks, ...blocksOf(o)]; }
    if (kind === "farm") farms = farms.filter((f) => f !== id);
    else if (kind === "orchard") orchards = orchards.filter((x) => x !== id);
    else blocks = blocks.filter((x) => x !== id);
  } else if (kind === "farm") { farms = [...farms, id]; orchards = orchards.filter((x) => !ofFarm(id).includes(x)); blocks = blocks.filter((x) => !ofFarm(id).includes(orchardOf(x))); }
  else if (kind === "orchard") { orchards = [...orchards, id]; blocks = blocks.filter((x) => orchardOf(x) !== id); }
  else blocks = [...blocks, id];
  for (const x of p.orchards) { const all = blocksOf(x); if (all.length && all.every((y) => blocks.includes(y))) { blocks = blocks.filter((y) => !all.includes(y)); orchards = [...orchards, x.id]; } }
  for (const f of p.farms) { const all = ofFarm(f.id); if (all.length && all.every((y) => orchards.includes(y))) { orchards = orchards.filter((y) => !all.includes(y)); farms = [...farms, f.id]; } }
  return { farms: [...new Set(farms)], orchards: [...new Set(orchards)], blocks: [...new Set(blocks)] };
}

/** The place ladder: the institution, its farms, their orchards and an orchard's blocks, each with its plants within the rest of the view. */
function Place({ p, here, home }: { p: Program; here: Here; home: string }) {
  const counts = useMemo(() => {
    const v = viewOf(p, { ...here, farms: [], orchards: [], blocks: [] });
    const by = new Map<string, number>();
    const add = (key: string) => by.set(key, (by.get(key) ?? 0) + 1);
    for (const x of p.plants) if (x.state !== "replaced" && v.plantIn(x)) { add(x.orchard); add(`${x.orchard}/${x.block}`); }
    return by;
  }, [p, here]);
  const own = (farm: string) => p.orchards.filter((o) => o.farm === farm);
  const tick = (kind: "farm" | "orchard" | "block", id: string) => select(placeTicked(p, here, kind, id));
  const all = !here.farms.length && !here.orchards.length && !here.blocks.length;
  return (
    <Node name={home} ticked={all ? true : "mixed"} depth={0} opened onTick={() => select({ farms: [], orchards: [], blocks: [] })}>
      {p.farms.map((f) => {
        const mine = own(f.id);
        const ticked = here.farms.includes(f.id) ? true : mine.some((o) => here.orchards.includes(o.id) || here.blocks.some((x) => orchardOf(x) === o.id)) ? "mixed" : false;
        return (
          <Node key={f.id} name={f.name} ticked={ticked} depth={1} n={mine.reduce((k, o) => k + (counts.get(o.id) ?? 0), 0)} onTick={() => tick("farm", f.id)}>
            {mine.map((o) => {
              const whole = here.farms.includes(f.id) || here.orchards.includes(o.id);
              const parts = blocksOf(o);
              return (
                <Node key={o.id} name={nameOf(p, ref("orchard", o.id))} ticked={whole ? true : parts.some((x) => here.blocks.includes(x)) ? "mixed" : false} depth={2} n={counts.get(o.id) ?? 0} onTick={() => tick("orchard", o.id)}>
                  {parts.length > 0 && parts.map((x) => <Node key={x} name={`Block ${x.slice(x.indexOf("/") + 1)}`} ticked={whole || here.blocks.includes(x)} depth={3} n={counts.get(x) ?? 0} onTick={() => tick("block", x)} />)}
                </Node>
              );
            })}
          </Node>
        );
      })}
    </Node>
  );
}

/** The plants ladder: the crops, their families and their accessions, each with its plants within the rest of the view, and a search on the accessions. */
function Plants({ p, here }: { p: Program; here: Here }) {
  const [find, setFind] = useState("");
  const at = index(p);
  const counts = useMemo(() => {
    const v = viewOf(p, { ...here, crops: [], families: [], accessions: [], plants: [] });
    const by = new Map<string, number>();
    const add = (key: string) => by.set(key, (by.get(key) ?? 0) + 1);
    for (const x of p.plants) {
      if (x.state === "replaced" || !v.plantIn(x)) continue;
      add(`crop:${x.crop}`);
      if (x.accession) { add(`accession:${x.accession}`); const f = at.accession.get(x.accession)?.family; if (f) add(`family:${f}`); }
    }
    return by;
  }, [p, here]);
  const familiesOf = (crop: string) => [...new Set(p.accessions.filter((a) => a.crop === crop && a.family).map((a) => a.family as string))];
  const found = find.trim().toLowerCase();
  const hits = found ? p.accessions.filter((a) => a.name.toLowerCase().includes(found)).slice(0, 12) : [];
  return (
    <>
      <input className="typed view-find" aria-label="Search accessions" placeholder="Search accessions" value={find} onChange={(e) => setFind(e.target.value)} />
      {hits.map((a) => <Node key={a.id} name={`${a.name}, ${at.crop.get(a.crop)?.name ?? ""}`} ticked={here.accessions.includes(a.id)} depth={0} n={counts.get(`accession:${a.id}`) ?? 0} onTick={() => select({ accessions: toggled(here.accessions, a.id) })} />)}
      {!found && p.crops.map((c) => {
        const fams = familiesOf(c.id);
        const inner = fams.some((f) => here.families.includes(f)) || p.accessions.some((a) => a.crop === c.id && here.accessions.includes(a.id));
        return (
          <Node key={c.id} name={c.name} ticked={here.crops.includes(c.id) ? true : inner ? "mixed" : false} depth={0} n={counts.get(`crop:${c.id}`) ?? 0} onTick={() => select({ crops: toggled(here.crops, c.id) })}>
            {fams.length > 0 && fams.length <= MANY && fams.map((f) => <Node key={f} name={nameOf(p, ref("family", f))} ticked={here.crops.includes(c.id) || here.families.includes(f)} depth={1} n={counts.get(`family:${f}`) ?? 0} onTick={() => select({ families: toggled(here.families, f) })} />)}
          </Node>
        );
      })}
    </>
  );
}

/** The time ladder: the years and their capture dates, each with its images within the rest of the view: those of a capture that show a plant in view. */
function Time({ p, here }: { p: Program; here: Here }) {
  const v = useMemo(() => viewOf(p, { ...here, years: [], dates: [] }), [p, here]);
  const shown = useMemo(() => new Map(v.captures.map((c) => [c.id, shownIn(p, v, c, here.blocks)])), [p, v, here.blocks]);
  const byYear = (y: number) => v.captures.filter((c) => captureYear(p, c) === y && (shown.get(c.id) ?? 0) > 0);
  return (
    <>
      {yearsOf(p).map((y) => {
        const own = byYear(y);
        const ticked = here.years.includes(y) ? true : own.some((c) => here.dates.includes(c.id)) ? "mixed" : false;
        return (
          <Node key={y} name={String(y)} ticked={ticked} depth={0} n={own.reduce((k, c) => k + (shown.get(c.id) ?? 0), 0)} onTick={() => select({ years: toggled(here.years, y), dates: here.dates.filter((d) => !own.some((c) => c.id === d)) })}>
            {own.length > 0 && [...own].sort((a, b) => (a.day < b.day ? -1 : 1)).map((c) => <Node key={c.id} name={`${day(c.day)}, ${nameOf(p, ref("orchard", c.orchard))}`} ticked={here.years.includes(y) || here.dates.includes(c.id)} depth={1} n={shown.get(c.id) ?? 0} onTick={() => select({ dates: toggled(here.dates, c.id) })} />)}
          </Node>
        );
      })}
    </>
  );
}

/** Names in their shortest form: one or two by name, more by a count of each level they are of. */
const named = (levels: [string[], string, string][]): string => {
  const all = levels.flatMap(([names]) => names);
  return all.length <= 2 ? all.join(" and ") : levels.filter(([names]) => names.length).map(([names, one, many]) => `${count(names.length)} ${names.length === 1 ? one : many}`).join(" and ");
};
/** What is in view, as one sentence: "Everything", or what is selected on each ladder, the rest as all of it. */
export function sayView(p: Program, here: Selected): string {
  const { plants, place, time } = viewParts(p, here);
  if (!plants && !place && !time) return "Everything";
  const said = [plants ?? "all crops", place ?? "all farms", time ?? "all years"].join(", ");
  return `${said[0].toUpperCase()}${said.slice(1)}`;
}
/** What is selected on each ladder in its shortest form, or null where nothing is. */
export function viewParts(p: Program, here: Selected): Record<Ladder, string | null> {
  const at = index(p);
  const plants: [string[], string, string][] = [[here.crops.map((id) => at.crop.get(id)?.name ?? ""), "crop", "crops"], [here.families.map((id) => nameOf(p, ref("family", id))), "family", "families"], [here.accessions.map((id) => at.accession.get(id)?.name ?? ""), "accession", "accessions"], [here.plants.map((id) => nameOf(p, ref("plant", id))), "plant", "plants"]];
  const place: [string[], string, string][] = [[here.farms.map((id) => nameOf(p, ref("farm", id))), "farm", "farms"], [here.orchards.map((id) => nameOf(p, ref("orchard", id))), "orchard", "orchards"], [here.blocks.map((id) => nameOf(p, ref("block", id))), "block", "blocks"]];
  const time: [string[], string, string][] = [[here.years.map(String), "year", "years"], [here.dates.map((id) => { const c = at.capture.get(id); return c ? day(c.day) : ""; }), "date", "dates"]];
  const part = (levels: [string[], string, string][]) => (levels.some(([names]) => names.length) ? named(levels) : null);
  return { plants: part(plants), place: part(place), time: part(time) };
}
/** What the window has selected on every level, as it stands. */
export const selectedOf = (here: Selected): Selected => ({ farms: here.farms, orchards: here.orchards, blocks: here.blocks, crops: here.crops, families: here.families, accessions: here.accessions, plants: here.plants, years: here.years, dates: here.dates });
/** Whether two selections pick the same on every level, whatever order each was picked in. */
export const sameView = (a: Selected, b: Selected): boolean => (Object.keys(NO_VIEW) as (keyof Selected)[]).every((level) => { const x = new Set<string | number>(a[level]); const y: (string | number)[] = b[level]; return x.size === new Set(y).size && y.every((z) => x.has(z)); });
/** The saved view whose picks are exactly what is in view, if one is. */
export const viewShown = (p: Program, here: Selected): SavedView | undefined => p.views.find((x) => sameView(x.selected, here));

/** The view line: what is in view, as one sentence, which opens the view's menu, and Clear view at its end while anything is selected. */
export function ViewLine() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  if (!p.institution) return null;
  const said = sayView(p, here);
  return (
    <span className="view-line" data-view-line>
      <button type="button" className="name view-words" aria-label="View" data-tip={said} aria-expanded={useViewMenu.getState().open !== null} onClick={() => openView("place")}><span className="words">{said}</span><ChevronDown className="i" /></button>
      <Command name="Clear view" look="icon" />
    </span>
  );
}

/** The saved views, each put in view in one click, and Save view. */
function Saved({ p, here }: { p: Program; here: Here }) {
  const shown = viewShown(p, here);
  return (
    <div className="view-saved">
      {p.views.map((x) => <button type="button" key={x.id} className={`chip ${x === shown ? "on" : ""}`} aria-pressed={x === shown} onClick={() => { select(x.selected); useViewMenu.setState({ open: null }); }}>{x.name}</button>)}
      <span className="grow" />
      <Command name="Save view" look="small" />
    </div>
  );
}

/** The head of B's tree: what is in view as one sentence, Clear view while anything is selected, and the saved views with Save view. The tree under it is the view's menu. */
export function ViewHead() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  if (!p.institution) return null;
  return (
    <div className="view-head" data-view-line>
      <div className="view-said"><span className="words">{sayView(p, here)}</span><Command name="Clear view" look="icon" /></div>
      <Saved p={p} here={here} />
    </div>
  );
}

/** The heading of each ladder, and what its counts count. */
const HEADS: Record<Ladder, [string, string]> = { place: ["Farms and orchards", ", plants"], plants: ["Crops and accessions", ", plants"], time: ["Years and dates", ", images"] };
/** The three ladders, each a tree of check boxes under its heading; the one a person asked for is marked and brought into sight. */
export function Ladders({ p, here, home, at }: { p: Program; here: Here; home: string; at: Ladder | null }) {
  return (
    <>
      {(["place", "plants", "time"] as Ladder[]).map((l) => (
        <section key={l} className={`view-col ${at === l ? "at" : ""}`} data-ladder={l} ref={(el) => { if (el && at === l) el.scrollIntoView({ block: "nearest" }); }}>
          <h3>{HEADS[l][0]}<span className="unit">{HEADS[l][1]}</span></h3>
          <div className="view-tree">{l === "place" ? <Place p={p} here={here} home={home} /> : l === "plants" ? <Plants p={p} here={here} /> : <Time p={p} here={here} />}</div>
        </section>
      ))}
    </>
  );
}

/** The view's menu: a column for each ladder. It opens only on a click and shuts on a click outside it, which goes on to what it was on. */
export function ViewMenu() {
  const open = useViewMenu((s) => s.open);
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: MouseEvent) => { if (!(e.target instanceof Element) || !e.target.closest("[data-view-menu], [data-view-line] .view-words, [role=dialog]")) useViewMenu.setState({ open: null }); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); useViewMenu.setState({ open: null }); } };
    document.addEventListener("mousedown", away, true);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("mousedown", away, true); document.removeEventListener("keydown", key, true); };
  }, [open]);
  useEffect(() => { useViewMenu.setState({ open: null }); }, [here.page, here.program]);
  if (!open || !p.institution || here.layout === "B") return null;
  return (
    <div className="view-menu" role="dialog" aria-label="View" data-view-menu>
      <Saved p={p} here={here} />
      <div className="view-cols"><Ladders p={p} here={here} home={p.institution.name} at={open} /></div>
    </div>
  );
}
