import { cropOf, farmsOf, plantField } from "./field";
import { imageId, whereOf } from "./images";
import { index } from "./look-up";
import type { Names } from "./names";
import { once } from "./memo";
import { noise, seedOf } from "./rand";
import type { Accession, Capture, Family, Orchard, Plant, Program, Ref, Removed } from "./types";

/** What people add to a program, and what they take out of it and put back. */

const free = (all: { id: string }[], letters: string): string => { let n = all.length + 1; while (all.some((x) => x.id === `${letters}${n}`)) n += 1; return `${letters}${n}`; };

/** The plants of an orchard or, where it has no list yet, the crowns that stand on what was flown over it. */
export function plantsSeen(p: Program, o: Orchard): Plant[] {
  const own = p.plants.filter((x) => x.orchard === o.id);
  return own.length || o.listed ? own : Array.from({ length: o.rows * o.perRow }, (_, i): Plant => ({ id: `${o.id}-${i + 1}`, orchard: o.id, plot: i + 1, row: Math.floor(i / o.perRow), col: i % o.perRow, block: 1, crop: o.crops[0] ?? "", accession: null, nth: 1, of: 1, state: "alive", found: { on: p.today, reviewed: true } }));
}
/** An orchard laid out as rows of plants, with as many accessions as are known. */
export function newOrchard(p: Program, x: { name: string; rows: number; perRow: number; crop: string; accessions?: number; found?: boolean }): { orchards: Orchard[]; plants: Plant[]; accessions: Accession[]; families: Family[] } {
  const id = free(p.orchards, "o");
  const o: Orchard = { id, name: x.name, farm: p.farms[0]?.id ?? "", crops: x.crop ? [x.crop] : [], rows: x.rows, perRow: x.perRow, apart: [2, 4], blocks: 1, planted: Number(p.today.slice(0, 4)), trials: [], placed: true, listed: true, found: true, map: p.orchards[0]?.map ?? "" };
  const plants = Array.from({ length: x.rows * x.perRow }, (_, i): Plant => ({ id: `${id}-${i + 1}`, orchard: id, plot: i + 1, row: Math.floor(i / x.perRow), col: i % x.perRow, block: 1, crop: x.crop, accession: null, nth: 1, of: 1, state: "alive" }));
  const more = { orchards: [...p.orchards, o], plants: [...p.plants, ...plants], accessions: p.accessions, families: p.families };
  return x.accessions ? { ...more, ...newAccessions({ ...p, ...more }, o, x.accessions) } : more;
}

/** The images that came in before the orchard they were taken in, named by its plots. */
export const waiting = (p: Program): Capture[] => p.captures.filter((c) => c.taken && !c.orchard);
/** Captures whose files are named by their plots, tied to the plants of an orchard. An image of a plot where no plant stands stays not matched. */
export function byPlot(p: Program, some: Capture[], o: Orchard, match: Capture["match"] = "file name"): Pick<Program, "captures" | "notes"> {
  const at = new Map(p.plants.filter((x) => x.orchard === o.id && x.nth === 1 && x.state === "alive").map((x) => [x.plot, x.id]));
  const notes = new Map(p.notes);
  const placed = new Map(some.map((c) => [c.id, (c.taken ?? []).map((x) => at.get(x.plot) ?? "")]));
  for (const [id, plants] of placed) plants.forEach((x, i) => { const key = imageId(id, i); if (!notes.get(key)?.plant) notes.set(key, { ...notes.get(key), unmatched: x ? undefined : "never" }); });
  return { captures: p.captures.map((c) => (placed.has(c.id) ? { ...c, orchard: o.id, plants: placed.get(c.id) as string[], match } : c)), notes };
}

/** Accessions for the plants of an orchard that have none, in turn along the rows. */
export function newAccessions(p: Program, o: Orchard, n: number): { accessions: Accession[]; plants: Plant[] } {
  const crop = o.crops[0] ?? "";
  const from = p.accessions.length;
  const fresh = Array.from({ length: n }, (_, i): Accession => ({ id: `${o.id}-a${from + i + 1}`, name: `${o.name[0]}${201 + i * 4 + Math.floor(noise(seedOf(o.id), i) * 4)}`, crop, family: null }));
  return { accessions: [...p.accessions, ...fresh], plants: p.plants.map((x) => (x.orchard === o.id && !x.accession ? { ...x, accession: fresh[(x.col + x.row * 5) % n].id } : x)) };
}

/** A project of the list as it opens, made of its crops, its orchards and its images. */
export function grownProject(names: Names, base: Program, x: { name: string; crops: string[]; orchards: number; images: number }): Program {
  const crops = names.crops.filter((c) => x.crops.includes(c.name)).map((c) => cropOf(c, null, false));
  if (!crops.length || !x.orchards) return base;
  const places = [...names.orchards.large].sort((a, b) => noise(seedOf(x.name), seedOf(a)) - noise(seedOf(x.name), seedOf(b)));
  const field = plantField(names, crops, Array.from({ length: x.orchards }, (_, i) => ({ name: places[i], farm: "farm1", rows: 10, perRow: 24, apart: [2, 4] as [number, number], blocks: 2, planted: 2020 + i, crops: [{ crop: crops[i % crops.length].id, rows: 10, accessions: 30 }], trials: 0, empty: 0.02, dead: 0.02 })), {});
  const each = Math.floor(x.images / x.orchards);
  return {
    ...base, ...field, farms: farmsOf(names.farms.large.slice(0, 1)), cameras: [{ id: "k1", name: names.cameras.phone, size: [2400, 3200], known: true }],
    datasets: [{ id: "d1", name: x.name, folder: `This computer/${x.name}`, place: "This computer", crops: crops.map((c) => c.id), read: base.today, state: "here" }],
    captures: field.orchards.map((o, i) => { const plants = field.plants.filter((y) => y.orchard === o.id && y.nth === 1).map((y) => y.id); const count = i ? each : x.images - each * (x.orchards - 1); return { id: `c${i + 1}`, dataset: "d1", orchard: o.id, day: "2025-09-12", camera: "k1", from: "hand", scene: names.subjects.some((s) => s.crop === crops[i % crops.length].id && s.scene === "tree") ? "tree" : "leaf", plants, each: 1, sides: Math.ceil(count / plants.length), count, by: base.me ?? "", match: "field app" }; }),
  };
}

type Part = Removed["parts"][number];
const LISTS = ["orchards", "plants", "captures", "labelings", "proposals", "flights", "rasters", "samples", "capturePlans", "selections", "flags", "datasets", "subjects", "traits", "methods", "runs", "sweeps", "models", "inferences", "evaluations", "references", "exports", "files", "instructions", "databases"] as const;
type List = (typeof LISTS)[number];
/** Everything that goes when a thing is taken out: the thing, and what cannot stand without it. */
function goesWith(p: Program, { kind, id }: Ref): Partial<Record<List, (x: never) => boolean>> {
  /** The models that go with a trait are those no other trait is measured with. */
  const own = new Set(kind === "trait" ? p.models.filter((m) => m.trait === id && !p.methods.some((x) => x.trait !== id && x.model === m.id && x.state !== "earlier")).map((m) => m.id) : []);
  const ofTrait = (t: Set<string>) => ({
    traits: (x: { id: string }) => t.has(x.id), methods: (x: { trait: string }) => t.has(x.trait), references: (x: { trait: string }) => t.has(x.trait), evaluations: (x: { trait: string }) => t.has(x.trait), selections: (x: { trait: string }) => t.has(x.trait),
    runs: (x: { trait: string }) => t.has(x.trait), sweeps: (x: { trait: string }) => t.has(x.trait), models: (x: { id: string }) => own.has(x.id), inferences: (x: { model: string }) => own.has(x.model), exports: (x: { of: Ref }) => x.of.kind === "result" && t.has(x.of.id),
  });
  const ofCaptures = (c: Set<string>) => ({
    captures: (x: { id: string }) => c.has(x.id), labelings: (x: { capture: string }) => c.has(x.capture), proposals: (x: { capture: string }) => c.has(x.capture), samples: (x: { capture: string }) => c.has(x.capture), flags: (x: { image: string }) => c.has(whereOf(x.image)[0]),
    inferences: (x: { captures: string[] }) => x.captures.every((y) => c.has(y)),
  });
  const one = (x: { id: string }) => x.id === id;
  switch (kind) {
    case "dataset": { const flights = new Set(p.flights.filter((f) => f.dataset === id).map((f) => f.id)); return { datasets: one, flights: (x: { id: string }) => flights.has(x.id), rasters: (x: { flight: string }) => flights.has(x.flight), ...ofCaptures(new Set(p.captures.filter((c) => c.dataset === id).map((c) => c.id))) }; }
    case "capture": return ofCaptures(new Set([id]));
    case "orchard": { const plants = new Set((index(p).plantsIn.get(id) ?? []).map((x) => x.id)); return { orchards: one, plants: (x: { orchard: string }) => x.orchard === id, rasters: (x: { orchard: string }) => x.orchard === id, capturePlans: (x: { orchard: string }) => x.orchard === id, selections: (x: { plant: string }) => plants.has(x.plant), ...ofCaptures(new Set(p.captures.filter((c) => c.orchard === id).map((c) => c.id))) }; }
    case "trait": return ofTrait(new Set([id]));
    case "subject": return { subjects: one, labelings: (x: { subject: string }) => x.subject === id, proposals: (x: { subject: string }) => x.subject === id };
    case "labeling": return { labelings: one };
    case "model": return { models: one, inferences: (x: { model: string }) => x.model === id };
    case "run": return { runs: one };
    case "reference": return { references: one };
    case "raster": return { rasters: one };
    case "plan": return { capturePlans: one };
    case "export": return { exports: one };
    case "file": return { files: one };
    case "evaluation": return { evaluations: one };
    case "instruction": return { instructions: one };
    default: return {};
  }
}
/** What taking a thing out takes along, by the list each stands in. */
export function partsWith(p: Program, of: Ref): Part[] {
  const rules = goesWith(p, of);
  const parts: Part[] = (Object.keys(rules) as List[]).flatMap((list) => (p[list] as { id: string }[]).flatMap((item, at) => ((rules[list] as (x: unknown) => boolean)(item) ? [{ list, at, item }] : [])));
  if (of.kind === "labeling") { const l = p.labelings.find((x) => x.id === of.id); if (l) for (const i of l.images) { const key = `${imageId(l.capture, i)}/${l.subject}`; const e = p.edited.get(key); if (e) parts.push({ list: "edited", at: 0, item: [key, e] }); } }
  return parts;
}
/** The program's lists without some parts. */
export function without(p: Program, parts: Part[]): Partial<Program> {
  const more: Record<string, unknown> = {};
  for (const list of new Set(parts.map((x) => x.list))) {
    const own = parts.filter((x) => x.list === list);
    if (list === "edited") { const m = new Map(p.edited); for (const x of own) m.delete((x.item as [string, unknown])[0]); more.edited = m; continue; }
    const gone = new Set(own.map((x) => x.item));
    more[list] = (p[list as List] as unknown[]).filter((x) => !gone.has(x));
  }
  return more as Partial<Program>;
}
/** The program's lists with the parts of something that was taken out in their places again. */
export function putBack(p: Program, r: Removed): Partial<Program> {
  const more: Record<string, unknown> = { removed: p.removed.filter((x) => x.id !== r.id) };
  for (const list of new Set(r.parts.map((x) => x.list))) {
    const own = r.parts.filter((x) => x.list === list);
    if (list === "edited") { more.edited = new Map([...p.edited, ...own.map((x) => x.item as [string, never])]); continue; }
    const all = [...(p[list as List] as { id: string }[])];
    for (const x of own.sort((a, b) => a.at - b.at)) if (!all.some((y) => y.id === (x.item as { id: string }).id)) all.splice(Math.min(x.at, all.length), 0, x.item as { id: string });
    more[list] = all;
  }
  return more as Partial<Program>;
}
/** The program with everything that was taken out in its place again, for the names of what is gone. */
export const asItWas = (p: Program): Program => once(p, "as it was", () => p.removed.reduceRight<Program>((q, r) => ({ ...q, ...putBack(q, r) }), p));
