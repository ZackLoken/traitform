/** What is in view: the view's menu, a column for each ladder, each a tree of check boxes with the count of each value within the rest of the view. */
import { ChevronDown, ChevronRight } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { create } from "zustand";

import { captureYear, day, index, nameOf, type Program, ref, yearsOf } from "../program";
import { viewOf } from "../states";
import { count } from "../words";
import { type Here, LADDERS, type Level } from "./here";
import { turn, useApp } from "./store";

/** The ladders of the view. */
export type Ladder = keyof typeof LADDERS;
/** Which ladder the view's menu is open at, or null where it is shut. */
export const useViewMenu = create<{ open: Ladder | null }>(() => ({ open: null }));
/** Open the view's menu, at a ladder. */
export const openView = (at: Ladder = "place"): void => useViewMenu.setState({ open: at });
/** A level of hundreds opens on a search, from the design sheet. */
const MANY = 40;

/** Put what is selected on some levels in view, the rest as it is. */
const select = (more: Partial<Pick<Here, Level>>): void => turn(more);
/** A list with a value in it or not, as it toggles. */
const toggled = <T,>(all: T[], x: T): T[] => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x]);

/** One row of a tree: its check box, ticked, not ticked or partly ticked, its name and its count, and what stands under it. */
function Node({ name, ticked, n, onTick, children, depth }: { name: string; ticked: boolean | "mixed"; n?: number; onTick: () => void; children?: ReactNode; depth: number }) {
  const [open, setOpen] = useState(depth === 0);
  return (
    <>
      <div className="view-node" style={{ paddingLeft: depth * 16 }}>
        {children ? <button type="button" className="tree-fold" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} onClick={() => setOpen(!open)}>{open ? <ChevronDown className="i" /> : <ChevronRight className="i" />}</button> : <span className="tree-fold" />}
        <button type="button" role="checkbox" aria-checked={ticked} className="tick" onClick={onTick}><i className="box" /><span>{name}</span>{n !== undefined && <em>{count(n)}</em>}</button>
      </div>
      {open && children}
    </>
  );
}

/** The place ladder: the institution, its farms and their orchards, each with its plants within the rest of the view. */
function Place({ p, here }: { p: Program; here: Here }) {
  const counts = useMemo(() => {
    const v = viewOf(p, { ...here, farms: [], orchards: [] });
    const by = new Map<string, number>();
    for (const x of p.plants) if (x.state !== "replaced" && v.plantIn(x)) by.set(x.orchard, (by.get(x.orchard) ?? 0) + 1);
    return by;
  }, [p, here]);
  const own = (farm: string) => p.orchards.filter((o) => o.farm === farm);
  const tickFarm = (farm: string) => select({ farms: toggled(here.farms, farm), orchards: here.orchards.filter((o) => !own(farm).some((x) => x.id === o)) });
  const tickOrchard = (farm: string, id: string) => {
    if (here.farms.includes(farm)) { select({ farms: here.farms.filter((f) => f !== farm), orchards: [...here.orchards, ...own(farm).filter((o) => o.id !== id).map((o) => o.id)] }); return; }
    const next = toggled(here.orchards, id);
    const whole = own(farm).every((o) => next.includes(o.id));
    select(whole ? { farms: [...here.farms, farm], orchards: next.filter((o) => !own(farm).some((x) => x.id === o)) } : { orchards: next });
  };
  const all = !here.farms.length && !here.orchards.length;
  return (
    <Node name={p.institution} ticked={all ? true : "mixed"} depth={0} onTick={() => select({ farms: [], orchards: [] })}>
      {p.farms.map((f) => {
        const mine = own(f.id);
        const ticked = here.farms.includes(f.id) ? true : mine.some((o) => here.orchards.includes(o.id)) ? "mixed" : false;
        return (
          <Node key={f.id} name={f.name} ticked={ticked} depth={1} n={mine.reduce((k, o) => k + (counts.get(o.id) ?? 0), 0)} onTick={() => tickFarm(f.id)}>
            {mine.map((o) => <Node key={o.id} name={nameOf(p, ref("orchard", o.id))} ticked={here.farms.includes(f.id) || here.orchards.includes(o.id)} depth={2} n={counts.get(o.id) ?? 0} onTick={() => tickOrchard(f.id, o.id)} />)}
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
      if (x.state === "replaced" || !v.ids.has(x.orchard)) continue;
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

/** The time ladder: the years and their capture dates, each with its images within the rest of the view. */
function Time({ p, here }: { p: Program; here: Here }) {
  const v = useMemo(() => viewOf(p, { ...here, years: [], dates: [] }), [p, here]);
  const byYear = (y: number) => v.captures.filter((c) => captureYear(p, c) === y);
  return (
    <>
      {yearsOf(p).map((y) => {
        const own = byYear(y);
        const ticked = here.years.includes(y) ? true : own.some((c) => here.dates.includes(c.id)) ? "mixed" : false;
        return (
          <Node key={y} name={String(y)} ticked={ticked} depth={0} n={own.reduce((k, c) => k + c.count, 0)} onTick={() => select({ years: toggled(here.years, y), dates: here.dates.filter((d) => !own.some((c) => c.id === d)) })}>
            {own.length > 0 && [...own].sort((a, b) => (a.day < b.day ? -1 : 1)).map((c) => <Node key={c.id} name={`${day(c.day)}, ${nameOf(p, ref("orchard", c.orchard))}`} ticked={here.years.includes(y) || here.dates.includes(c.id)} depth={1} n={c.count} onTick={() => select({ dates: toggled(here.dates, c.id) })} />)}
          </Node>
        );
      })}
    </>
  );
}

/** The view's menu: a column for each ladder. It opens only on a click and shuts on a click outside it. */
export function ViewMenu() {
  const open = useViewMenu((s) => s.open);
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  if (!open) return null;
  const shut = () => useViewMenu.setState({ open: null });
  return (
    <>
      <div className="view-shade" onClick={shut} />
      <div className="view-menu" role="dialog" aria-label="View" data-view-menu onKeyDown={(e) => { if (e.key === "Escape") shut(); }}>
        <div className="view-cols">
          {(["place", "plants", "time"] as Ladder[]).map((l) => (
            <section key={l} className={`view-col ${open === l ? "at" : ""}`} data-ladder={l} ref={(el) => { if (el && open === l) el.scrollIntoView({ block: "nearest" }); }}>
              <h3>{{ place: "Farms and orchards", plants: "Crops and accessions", time: "Years and dates" }[l]}</h3>
              <div className="view-tree">{l === "place" ? <Place p={p} here={here} /> : l === "plants" ? <Plants p={p} here={here} /> : <Time p={p} here={here} />}</div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
