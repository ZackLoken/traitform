import { spansOf } from "./going";
import { choicesFor } from "./params";
import { SHAPES } from "./tasks";
import { type Day, TODAY, between } from "./dates";
import { imageAt, whereOf } from "./images";
import { imagesOfPlant, index, methodNow, cropOn, imageOf } from "./look-up";
import { once, worked } from "./memo";
import { noise } from "./rand";
import { foundOn, seed, toldOn, seenOn } from "./seen";
import { labelingOn, shapesOn, drawnAs } from "./shapes";
import type { Capture, Deed, Image, Labeling, Orchard, Plant, Program, Subject, Drawn } from "./types";
import { ref } from "./types";

/** Counts and lists worked out from the program's things. */

/** The plots of an orchard where nothing stands. */
export function empties(p: Program, o: Orchard): { plot: number; row: number; col: number }[] {
  return once(p, `empties/${o.id}`, () => {
    const held = new Set(index(p).plantsIn.get(o.id)?.map((x) => x.plot));
    return Array.from({ length: o.rows * o.perRow }, (_, i) => ({ plot: i + 1, row: Math.floor(i / o.perRow), col: i % o.perRow })).filter((x) => !held.has(x.plot));
  });
}

/** The images of a plant, made once. */
export const plantImages = (p: Program, x: Plant): Image[] =>
  once(p, `images/${x.id}`, () => imagesOfPlant(p, x).flatMap(({ capture, at }) => at.map((i) => imageAt(p, capture, i))));

/** The subject of an id. */
const subjectOf = (p: Program, id: string) => index(p).subject.get(id) as Subject;
/** The capture of a labeling. */
const captureOfLabeling = (p: Program, l: Labeling) => index(p).capture.get(l.capture) as Capture;

/** How many labels a labeling holds, and how many have each value. */
export function labelsIn(p: Program, l: Labeling): { n: number; by: number[] } {
  return once(p, `labels/${l.id}`, () => {
    void p.labelings;
    const s = subjectOf(p, l.subject);
    const c = captureOfLabeling(p, l);
    const by = s.values.map(() => 0);
    let n = 0;
    for (const i of l.images) {
      const image = imageAt(p, c, i);
      if (l.shape === "whole image") { const got = toldOn(p, c, image, s, l.shape); got.by.forEach((k, v) => { by[v] += k; }); n += got.n; }
      const { labels } = shapesOn(p, c, image, s);
      n += labels.length;
      for (const x of labels) { const v = s.values.findIndex((y) => y.id === x.value); if (v >= 0) by[v] += 1; }
    }
    return { n, by };
  });
}
/** How many labels of a subject have each shape. */
export const shapesIn = (p: Program, s: Subject): [Drawn, number][] => once(p, `shapes in/${s.id}`, () => {
  void p.labelings;
  const n = new Map<Drawn, number>();
  const add = (shape: Drawn, k: number) => n.set(shape, (n.get(shape) ?? 0) + k);
  for (const l of p.labelings.filter((x) => x.subject === s.id)) {
    const c = captureOfLabeling(p, l);
    let drawn = 0;
    for (const i of l.images) for (const x of shapesOn(p, c, imageAt(p, c, i), s).labels) { add(drawnAs(x.at), 1); drawn += 1; }
    if (l.shape === "whole image") add(l.shape, labelsIn(p, l).n - drawn);
  }
  return SHAPES.flatMap(({ id }): [Drawn, number][] => { const k = n.get(id) ?? 0; return k ? [[id, k]] : []; });
});
/** How many labels some labelings hold. */
export const labelCount = (p: Program, all: Labeling[]): number => all.reduce((n, l) => n + labelsIn(p, l).n, 0);
/** The labels the agent wrote that nobody has looked at. */
export const unreviewed = (p: Program, l: Labeling): number =>
  once(p, `unreviewed/${l.id}`, () => { void p.labelings; return l.byAgent.reduce((n, i) => n + shapesOn(p, captureOfLabeling(p, l), imageAt(p, captureOfLabeling(p, l), i), subjectOf(p, l.subject)).labels.filter((x) => x.by === "agent" && !x.review).length, 0); });

/** The proposals of a set that nobody has ruled on, and those that were. */
export function offeredIn(p: Program, id: string): { open: number; ruled: number; images: string[] } {
  return once(p, `offered/${id}`, () => {
    const q = p.proposals.find((x) => x.id === id);
    const c = q && index(p).capture.get(q.capture);
    if (!q || !c || q.removed) return { open: 0, ruled: 0, images: [] };
    const each = q.images.map((i) => { const image = imageAt(p, c, i); return { image, shapes: shapesOn(p, c, image, subjectOf(p, q.subject)).proposals.find((x) => x.id === id)?.shapes ?? [] }; });
    const all = each.flatMap((x) => x.shapes);
    return { open: all.filter((x) => !x.review).length, ruled: all.filter((x) => x.review).length, images: each.map((x) => x.image.id) };
  });
}

/** The subject an image is labeled for, or the first of its scene. */
const subjectHere = (p: Program, image: string): string => { const [of] = whereOf(image); const c = index(p).capture.get(of); return (p.labelings.find((l) => l.capture === of)?.subject ?? p.subjects.find((s) => s.scene === c?.scene)?.id) as string; };
export interface Waiting { image: string; subject: string; why: string; sure: number; /** Where its kind stands in the queue, the first kind 0. */ rank: number }
/** The images a person should look at next: flags, then what two people differ on, what was asked of you and proposals, and then what the model is least certain of, each kind in its own order. */
export const queueOf = worked("queue", (p): Waiting[] => {
  const all: Waiting[] = [];
  let rank = 0;
  const add = (image: string, subject: string, why: string, sure: number) => { if (!all.some((x) => x.image === image)) all.push({ image, subject, why, sure, rank }); };
  for (const f of p.flags) if (!f.resolved) add(f.image, p.subjects.find((s) => f.shape?.includes(`-${s.id}-`))?.id ?? subjectHere(p, f.image), "Flagged", 0.1);
  rank = 1;
  for (const l of p.labelings) if (l.second?.open) l.images.slice(0, l.second.open).forEach((i, k) => add(`${l.capture}-${i + 1}`, l.subject, "Disagreements", k / 1000));
  for (const l of p.labelings) if (l.asked?.by === p.me) l.images.slice(0, l.asked.images).forEach((i, k) => { if (!l.asked?.said?.[i] && !l.asked?.done?.includes(i)) add(`${l.capture}-${i + 1}`, l.subject, "Asked of you", k / 1000); });
  rank = 2;
  for (const q of p.proposals) if (!q.removed) for (const i of q.images) add(`${q.capture}-${i + 1}`, q.subject, "Proposals", 0.2);
  rank = 3;
  if (p.queue) {
    const s = subjectOf(p, p.queue.subject);
    const captures = p.captures.filter((c) => c.scene === s.scene && c.day.startsWith("2026"));
    if (p.queue.like) for (const id of alike(p, s, p.queue.like)) add(id, s.id, "Similar", 0.3);
    else for (const c of captures)
      for (let i = 3; i < c.count; i += 17) {
        const sure = 0.5 + noise(seed(`${c.id}-${i}`), seed(p.queue.model)) * 0.5;
        if (sure < 0.62 && !labelingOn(p, `${c.id}-${i + 1}`, s.id)) add(`${c.id}-${i + 1}`, s.id, "Lowest confidence", sure);
      }
  }
  return all.sort((a, b) => a.rank - b.rank || a.sure - b.sure);
});

/** The images nobody labeled that are most like one: of its orchard, taken near its day, with about as much on them. */
function alike(p: Program, s: Subject, id: string): string[] {
  const image = imageOf(p, id);
  const c = image && index(p).capture.get(image.capture);
  if (!image || !c) return [];
  const own = seenOn(p, c, image, s).n;
  return p.captures.filter((x) => x.scene === s.scene && cropOn(p, x) === s.crop).flatMap((x) => Array.from({ length: Math.floor(x.count / 7) }, (_, k) => { const y = imageAt(p, x, k * 7 + 2); return { id: y.id, off: (x.orchard === c.orchard ? 0 : 3) + Math.abs(between(x.day, c.day)) / 10 + Math.abs(seenOn(p, x, y, s).n - own) }; }))
    .filter((x) => x.id !== id && !labelingOn(p, x.id, s.id)).sort((a, b) => a.off - b.off).slice(0, 24).map((x) => x.id);
}
/** How many of a model's images it read, what it found on them, and what it could not read. */
export function foundIn(p: Program, inference: string): { images: number; shapes: number; left: string[] } {
  return once(p, `found in/${inference}`, () => {
    const x = index(p).inference.get(inference);
    const m = x && index(p).model.get(x.model);
    const s = m && index(p).subject.get(m.subject);
    if (!x || !m || !s) return { images: 0, shapes: 0, left: [] };
    let shapes = 0;
    const out: string[] = [];
    for (const span of spansOf(p, x)) {
      const c = index(p).capture.get(span.capture);
      for (let i = span.from; c && i < span.to; i += 1) {
        const image = imageAt(p, c, i);
        if (image.note.unreadable || image.note.removed) { if (image.note.unreadable) out.push(image.id); continue; }
        shapes += foundOn(p, c, image, s, m).n;
      }
    }
    return { images: x.done - out.length, shapes, left: out };
  });
}

/** What was done in a program before it was opened here, the last first. */
export function historyOf(p: Program): Deed[] {
  const all: Omit<Deed, "id">[] = [];
  const add = (on: Day, by: string, what: string, of: Deed["of"]) => all.push({ on, by, what, of });
  if (p.open && !p.plants.length) add(TODAY, p.me ?? "", "Project created", null);
  else if (p.open) add(p.labelings[0] ? "2025-11-17" : TODAY, p.people[0].id, "Created the project", ref("project", p.open));
  for (const d of p.datasets) add(d.read, p.people[0].id, "Imported", ref("dataset", d.id));
  for (const t of p.traits) if (t.confirmed) add(t.confirmed.on, t.confirmed.by, "Confirmed", ref("trait", t.id));
  for (const m of p.methods) add(m.made.on, m.made.by, m.version > 1 ? "Edited the method of" : "Set the method of", ref("trait", m.trait));
  for (const l of p.labelings) for (const v of l.versions) add(v.on, v.by, v.n > 1 ? `Changed ${v.changed} labels of` : `Labeled ${l.images.length} images of`, ref("labeling", l.id));
  for (const r of p.runs) add(r.on, r.by, "Started training:", ref("run", r.id));
  for (const r of p.runs) for (const c of Object.keys(r.chose).length ? choicesFor(p, r.subject, r) : []) if (c.set && c.id in r.chose) add(c.set.on, c.set.by, `Changed ${c.name} from ${c.was} to ${c.value}, of`, ref("run", r.id));
  for (const x of p.inferences) add(x.on, x.by, "Started inference:", ref("inference", x.id));
  for (const e of p.evaluations) add(e.on, e.by, "Evaluated", ref("evaluation", e.id));
  for (const x of p.exports) add(x.on, x.by, "Exported", ref("export", x.id));
  for (const z of p.selections) add(z.on, z.by, ({ Keep: "Kept", Cross: "Crossed", Drop: "Dropped" } as const)[z.mark], ref("plant", z.plant));
  for (const q of p.proposals) { add(q.on, q.by, "Auto-labeled", ref("capture", q.capture)); if (q.removed) add(q.removed.on, q.removed.by, "Removed", ref("proposals", q.id)); }
  for (const a of p.accessions) if (a.renamed) add(a.renamed.on, p.people[1].id, `Renamed from ${a.renamed.from}:`, ref("accession", a.id));
  for (const f of p.families) if (f.changed) add(f.changed.on, p.people[1].id, `Changed a parent, before ${f.changed.from}:`, ref("family", f.id));
  return all.sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0)).map((x, i) => ({ ...x, id: `h${i + 1}` }));
}

/** The subjects a model can be trained on: those of a trait measured by a model, or labeled for one with no method yet. */
export const trainable = (p: Program): Subject[] => p.subjects.filter((s) => p.traits.some((t) => { const how = methodNow(p, t.id)?.how; return t.subject === s.id && (how ? how === "model" || how === "custom" : p.labelings.some((l) => l.subject === s.id && l.completed > 0)); }));
/** The images of the review queue whose captures are in the orchards and years in view. */
export const queueIn = (p: Program, captures: Capture[]): Waiting[] => { const ids = new Set(captures.map((c) => c.id)); return queueOf(p).filter((w) => ids.has(whereOf(w.image)[0])); };
