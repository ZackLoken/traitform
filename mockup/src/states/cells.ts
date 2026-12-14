/** Where each state of `program.yaml` is carried in a program, and what fills its words. */
import type { Here, To } from "../app/here";
import { HOME, NO_VIEW } from "../app/here";
import { cellOf, PARTS } from "../design";
import { index, type Program, shownFirst, trainable, whereOf, yearsOf, grows, showing } from "../program";
import { queueOf, resultOf } from "../program";
import type { Fills } from "../words";
import { type State, statesOn, wordsOf } from ".";

/** Where each state of `program.yaml` is to be seen: the address that carries it and what fills its words. */
export interface Carrier { to: To; fills: Fills; on?: State["on"]; go?: To; words: string }

/** Every address of a page worth asking, the nearest to hand first. */
function* addresses(p: Program, page: string): Generator<To> {
  const each = function* (all: { id: string }[]) { for (const x of all) yield { page, of: x.id }; };
  const { capture } = index(p);
  switch (page) {
    case "views": yield { page }; return;
    case "home/overview": yield { page }; if (!p.institution) yield { page, ask: "Name institution" }; return;
    case "home/orchards": for (const by of ["orchard", "accession", "family", "plant"]) yield { page, by }; return;
    case "home/orchard": yield* each(p.orchards); return;
    case "home/plant":
      for (const id of [...p.selections.map((z) => z.plant), ...p.samples.filter((s) => s.plant).slice(0, 5).map((s) => s.plant as string), ...p.samples.filter((s) => s.plant && s.capture !== p.samples[0].capture).slice(-5).map((s) => s.plant as string)]) yield { page, of: id };
      for (const [id, note] of p.notes) { const c = capture.get(whereOf(id)[0]); const x = note.plant?.id ?? note.unseen; if (x && c) yield { page, of: x }; }
      yield* each(p.plants.filter((x) => x.state !== "alive" || x.of > 1)); yield* each(p.plants.filter((_, i) => i % 97 === 0)); return;
    case "home/images": yield { page }; for (const by of ["capture", "flight", "orthomosaic", "height", "cloud", "sample"]) yield { page, by }; return;
    case "home/trait": case "results/trait": yield* each(p.traits); return;
    case "home/plan": yield { page }; return;
    case "annotate/subjects": yield* each(p.subjects); yield { page }; return;
    case "home/history": yield { page }; yield { page, filter: ["month:1900-01"] }; return;
    case "annotate/image": {
      yield { page };
      const ids = [...shownFirst(p), ...queueOf(p).slice(0, 80).map((w) => w.image), ...[...p.notes.keys()].filter((id) => Object.keys(p.notes.get(id) ?? {}).some((k) => ["labels", "changed"].includes(k))), ...p.flags.map((f) => f.image), ...p.labelings.flatMap((l) => l.images.filter((_, i) => i % 9 === 0 || i > l.completed - 2).slice(0, 12).map((i) => `${l.capture}-${i + 1}`)),
        ...p.captures.flatMap((c) => [2, 41, c.count - 2].map((i) => `${c.id}-${i + 1}`))];
      for (const of of ids) for (const at of [undefined, "2", "3", "5", "28", "29", "30", "31", "32", "33"]) yield { page, of, at };
      for (const s of p.subjects) for (const c of showing(p, s)) yield { page, of: `${c.id}-${c.count - 1}`, subject: s.id };
      for (const s of p.subjects) for (const l of p.labelings.filter((x) => x.subject === s.id)) yield { page, of: `${l.capture}-${l.images[0] + 1}`, subject: s.id };
      yield* each(p.rasters.filter((r) => r.kind === "Orthomosaic")); return;
    }
    case "annotate/cloud":
      for (const r of p.rasters.filter((x) => x.kind !== "Orthomosaic")) { yield { page, of: r.id }; for (const at of r.gaps.slice(0, 2)) yield { page, of: r.id, at }; }
      for (const r of p.rasters.filter((x) => x.kind === "Point cloud" || x.kind === "Canopy height model")) {
        for (const at of p.rasters.filter((g) => g.orchard === r.orchard).flatMap((g) => g.gaps)) yield { page, of: r.id, at };
        for (const t of p.traits) for (const y of yearsOf(p)) for (const v of resultOf(p, t.id, y).values) if (v.blank === "Too few points in the cloud to measure" && v.plant.orchard === r.orchard) yield { page, of: r.id, at: v.plant.id };
        for (const x of index(p).plantsIn.get(r.orchard)?.slice(0, 40) ?? []) yield { page, of: r.id, at: x.id };
      }
      return;
    case "training/run": yield* each(p.runs); yield* each(p.sweeps); return;
    case "training/new": yield { page }; for (const s of trainable(p)) yield { page, of: p.traits.find((t) => t.subject === s.id)?.id }; return;
    case "training/model": yield* each(p.models); return;
    case "results/evaluation": yield* each(p.evaluations); return;
    case "results/exports": yield { page }; for (const t of p.traits) yield { page, ask: "Export", about: `to:database,result:${t.id}` }; return;
    case "compare": {
      const l = p.labelings.find((x) => x.versions.length > 1);
      if (l) yield { page, of: `labeling:${l.id}/1`, at: `labeling:${l.id}/${l.versions.length}` };
      if (p.runs.length > 1) yield { page, of: `run:${p.runs[0].id}`, at: `run:${p.runs[1].id}` };
      for (const t of p.traits) { const ys = yearsOf(p).filter((y) => resultOf(p, t.id, y).measured); if (ys.length > 1) yield { page, of: `result:${t.id}/${ys[0]}`, at: `result:${t.id}/${ys[1]}` }; }
      for (const t of p.traits) for (const a of p.orchards) for (const b of p.orchards) { const y = yearsOf(p).slice(-1)[0]; if (a.id < b.id && grows(a, t.crop) && grows(b, t.crop)) yield { page, of: `result:${t.id}/${y}@${a.id}`, at: `result:${t.id}/${y}@${b.id}` }; }
      return;
    }
    default: yield { page };
  }
}

const PANES = ["agent", "notifications", "help", "search"];
/** For each state this program is to show, where it stands; null where nothing carries it. */
export function carriers(p: Program): Record<string, Carrier | null> {
  const found: Record<string, Carrier | null> = {};
  const wanted = new Map<string, string[]>();
  for (const part of PARTS)
    for (const [state, c] of [...Object.entries(part.cells), ...(part.also ?? []).map((x) => [x.state, x] as const)])
      if (c.says && c.in === p.id) { const page = c.at; wanted.set(page, [...(wanted.get(page) ?? []), `${part.part}/${state}`]); }
  for (const [page, keys] of wanted) {
    const left = new Set(keys);
    for (const key of keys) found[key] = null;
    const pane = PANES.includes(page);
    for (const to of pane ? [{ page: HOME, panes: [page] }] : addresses(p, page)) {
      if (!left.size) break;
      const here: Here = { version: 3, layout: "A", program: p.id, theme: "dark", photos: "all", ...NO_VIEW, panes: [], filter: [], ...to };
      for (const s of statesOn(p, here, pane ? page : to.page))
        if (left.has(s.key) && !(to.page === "annotate/subjects" && s.on?.kind === "subject" && here.of !== s.on.id)) { if (s.go || !cellOf(s.key).opens) left.delete(s.key); if (s.go || !found[s.key]) found[s.key] = { to, fills: s.fills, on: s.on, go: s.go, words: wordsOf(s) }; }
    }
  }
  return found;
}
