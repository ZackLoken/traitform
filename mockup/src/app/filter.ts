/** The one filter: the fields each kind of list offers, the chips a page holds in its address, and what they keep. A field of a ladder is a pick on the view; any other field narrows the list on its page. */
import { day, imageAt, imageId, index, nameOf, orchardName, personName, type ImageNote, type Plant, type Program, ref, whereOf } from "../program";
import { lost, unshot, type View } from "../states";
import type { Here, Level } from "./here";

/** A value of a field, with how many of the rows have it. */
export interface Choice { id: string; name: string; n: number }
/** A field a list can be filtered by: its id in the address, its name, the level of the view it picks on where it is a field of a ladder, the values a row has, and the name of a value. */
export interface Field<T> {
  id: string; name: string; level?: Level;
  of(p: Program, x: T, c: Context): string[];
  say(p: Program, value: string): string;
}
/** What a kind works its fields out from once for all its rows. */
export interface Context { v: View; shot: Set<string>; gapped: Set<string>; scaled: Set<string>; marks: Map<string, string[]>; plantDates: Map<string, string[]>; done: Set<string>; labeledBy: Map<string, string[]>; flagged: Set<string>; proposed: Set<string>; lostCaptures: Set<string> }
/** A kind of list: what one and several of its rows are called, its rows in a view, its fields, the plants a row is of, whether a filter on plants carried from another page narrows it, and whether its own filter is carried onward as one, its rows being plants. */
export interface Kind<T> { id: string; one: string; many: string; rows(p: Program, v: View): T[]; fields: Field<T>[]; plantsOf?(p: Program, x: T, c: Context): string[]; carried?: boolean; carries?: boolean }

/** A chip of the address: a field and one of its values. */
export interface Chip { field: string; value: string }
/** The chips a page holds, read from the address. */
export const chipsOf = (here: Pick<Here, "filter">): Chip[] => here.filter.map((x) => { const at = x.indexOf(":"); return { field: x.slice(0, at), value: x.slice(at + 1) }; });
/** A chip as the address writes it. */
export const chipKey = (c: Chip): string => `${c.field}:${c.value}`;

/** What a kind works its fields out from, once for the view. */
export function contextOf(p: Program, v: View): Context {
  const shot = new Set(v.captures.flatMap((c) => c.plants));
  const gapped = new Set(p.rasters.filter((r) => r.kind === "Orthomosaic").flatMap((r) => r.gaps));
  const scaled = new Set(v.captures.filter((k) => p.traits.some((t) => t.kind === "size" && index(p).subject.get(t.subject ?? "")?.scene === k.scene)).map((k) => k.id));
  const marks = new Map<string, string[]>();
  for (const z of p.selections) marks.set(z.plant, [...(marks.get(z.plant) ?? []), z.mark]);
  const plantDates = new Map<string, string[]>();
  for (const c of v.captures) for (const x of c.plants) plantDates.set(x, [...(plantDates.get(x) ?? []), c.id]);
  const done = new Set<string>();
  const labeledBy = new Map<string, string[]>();
  for (const l of p.labelings) for (const i of l.images.slice(0, l.completed)) { const id = imageId(l.capture, i); done.add(id); labeledBy.set(id, [...new Set([...(labeledBy.get(id) ?? []), l.by])]); }
  const flagged = new Set(p.flags.filter((f) => !f.resolved).map((f) => f.image));
  const proposed = new Set(p.proposals.filter((x) => !x.removed).flatMap((x) => x.images.map((i) => imageId(x.capture, i))));
  const lostSet = new Set(lost(p, v.captures).map((c) => c.id));
  return { v, shot, gapped, scaled, marks, plantDates, done, labeledBy, flagged, proposed, lostCaptures: lostSet };
}

/** The rows that meet every chip of the kind's fields that narrow, the chips of one field joined by or. Chips of a field of a ladder are left to the view. */
export function kept<T>(p: Program, kind: Kind<T>, rows: T[], chips: Chip[], c: Context, but?: string): T[] {
  const by = new Map<string, Set<string>>();
  for (const x of chips) { const f = kind.fields.find((y) => y.id === x.field); if (f && !f.level && f.id !== but) by.set(f.id, new Set([...(by.get(f.id) ?? []), x.value])); }
  if (!by.size) return rows;
  const tests = [...by].map(([id, values]) => { const f = kind.fields.find((y) => y.id === id) as Field<T>; return (x: T) => f.of(p, x, c).some((v) => values.has(v)); });
  return rows.filter((x) => tests.every((t) => t(x)));
}

/** Every value a field has among some rows, each with how many of them have it, in the order first met. */
export function choicesOf<T>(p: Program, f: Field<T>, rows: T[], c: Context): Choice[] {
  const n = new Map<string, number>();
  for (const x of rows) for (const v of new Set(f.of(p, x, c))) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].map(([id, k]) => ({ id, name: f.say(p, id), n: k }));
}

/** The words a ladder value is named by on the screen. */
const named = (kind: Parameters<typeof ref>[0]) => (p: Program, id: string): string => nameOf(p, ref(kind, id));

/** The fields of plants, as the design's table of fields lists them. */
export const PLANTS: Kind<Plant> = {
  id: "plants", one: "plant", many: "plants", carries: true,
  rows: (p, v) => p.plants.filter((x) => x.state !== "replaced" && v.plantIn(x)),
  plantsOf: (_, x) => [x.id],
  fields: [
    { id: "orchard", name: "Orchard", level: "orchards", of: (_, x) => [x.orchard], say: orchardName },
    { id: "block", name: "Block", level: "blocks", of: (p, x) => ((index(p).orchard.get(x.orchard)?.blocks ?? 1) > 1 ? [`${x.orchard}/${x.block}`] : []), say: named("block") },
    { id: "row", name: "Row", of: (_, x) => [String(x.row + 1)], say: (_, id) => `Row ${id}` },
    { id: "crop", name: "Crop", level: "crops", of: (_, x) => [x.crop], say: named("crop") },
    { id: "accession", name: "Accession", level: "accessions", of: (_, x) => (x.accession ? [x.accession] : []), say: named("accession") },
    { id: "family", name: "Family", level: "families", of: (p, x) => { const f = x.accession ? index(p).accession.get(x.accession)?.family : null; return f ? [f] : []; }, say: named("family") },
    { id: "status", name: "Status", of: (_, x) => [x.state === "dead" ? "dead" : "alive", ...(x.accession ? [] : ["no accession"]), ...(x.gone ? ["not in the database"] : [])], say: (_, id) => STATUS[id] ?? id },
    { id: "images", name: "Images", of: (p, x, c) => [c.shot.has(x.id) ? "some" : unshot(x, c.shot) ? "no image" : "", ...(c.gapped.has(x.id) ? ["in a gap"] : []), ...(p.flights.some((y) => y.outside.includes(x.id)) ? ["outside the flight"] : [])].filter(Boolean), say: (_, id) => IMAGES[id] ?? id },
    { id: "date", name: "Capture date", level: "dates", of: (_, x, c) => c.plantDates.get(x.id) ?? [], say: (p, id) => { const k = index(p).capture.get(id); return k ? `${day(k.day)}, ${orchardName(p, k.orchard)}` : id; } },
    { id: "selection", name: "Selection", of: (_, x, c) => c.marks.get(x.id) ?? [], say: (_, id) => id },
  ],
};
const STATUS: Record<string, string> = { alive: "Alive", dead: "Dead", "no accession": "No accession", "not in the database": "Not in the plant database" };
const IMAGES: Record<string, string> = { some: "With images", "no image": "No image", "in a gap": "In a gap of an orthomosaic", "outside the flight": "Outside the flight" };

/** What a note says of an image: its value in the address, the test, its words, and the field it is a value of. */
const NOTES: [string, (n: ImageNote) => unknown, string, "problem" | "match" | "scale"][] = [
  ["unreadable", (n) => n.unreadable, "Unreadable", "problem"], ["no date", (n) => n.undated, "No capture date", "problem"], ["never", (n) => n.unmatched === "never", "Not matched", "match"], ["none near", (n) => n.unmatched === "none near", "Match no plant", "match"],
  ["none", (n) => n.scale === "none", "No scale", "scale"], ["by agent", (n) => n.scale === "by agent", "Scale not reviewed", "scale"], ["one along", (n) => n.plant?.better, "Match is better one plant along", "match"], ["blurred", (n) => n.blurred, "Blurred or dark", "problem"], ["removed", (n) => n.removed, "Removed", "problem"],
];
/** What is wrong with an image, in words, as its row says it. */
export const problemsOf = (n: ImageNote): string => NOTES.filter(([, test]) => test(n)).map(([, , words]) => words).join(", ");
/** The values a note gives an image in one field. */
const notesIn = (field: string, n: ImageNote | undefined): string[] => (n ? NOTES.filter(([, test, , f]) => f === field && test(n)).map(([key]) => key) : []);
/** The words of a value a note gives. */
const noteWords = (key: string): string | undefined => NOTES.find(([k]) => k === key)?.[2];

/** The fields of images, as the design's table of fields lists them, with what is wrong with one among them. */
export const IMAGES_KIND: Kind<string> = {
  id: "images", one: "image", many: "images", carried: true,
  rows: (_, v) => v.captures.flatMap((c) => Array.from({ length: c.count }, (__, i) => imageId(c.id, i))),
  plantsOf: (p, id) => { const [c, i] = whereOf(id); const k = index(p).capture.get(c); return k ? imageAt(p, k, i).plants : []; },
  fields: [
    { id: "date", name: "Capture date", level: "dates", of: (_, id) => [whereOf(id)[0]], say: (p, id) => { const k = index(p).capture.get(id); return k ? `${day(k.day)}, ${orchardName(p, k.orchard)}` : id; } },
    { id: "orchard", name: "Orchard", level: "orchards", of: (p, id) => { const k = index(p).capture.get(whereOf(id)[0]); return k?.orchard ? [k.orchard] : []; }, say: orchardName },
    { id: "camera", name: "Camera", of: (p, id) => { const k = index(p).capture.get(whereOf(id)[0]); return k ? [k.camera] : []; }, say: named("camera") },
    { id: "dataset", name: "Dataset", of: (p, id) => { const k = index(p).capture.get(whereOf(id)[0]); return k ? [k.dataset] : []; }, say: named("dataset") },
    { id: "completed", name: "Completed", of: (_, id, c) => [c.done.has(id) ? "yes" : "no"], say: (_, id) => (id === "yes" ? "Completed" : "Not completed") },
    { id: "labeled", name: "Labeled by", of: (_, id, c) => c.labeledBy.get(id) ?? [], say: personName },
    { id: "proposals", name: "Proposals", of: (_, id, c) => (c.proposed.has(id) ? ["yes"] : []), say: () => "With proposals" },
    { id: "flagged", name: "Flagged", of: (_, id, c) => (c.flagged.has(id) ? ["yes"] : []), say: () => "Flagged" },
    { id: "match", name: "Plant match", of: (p, id) => { const n = p.notes.get(id); return [...(n?.unmatched ? [] : ["matched"]), ...notesIn("match", n)]; }, say: (_, id) => noteWords(id) ?? "Matched" },
    { id: "scale", name: "Scale", of: (p, id, c) => { const n = p.notes.get(id); return c.scaled.has(whereOf(id)[0]) ? [...(n?.scale === "none" ? [] : ["with"]), ...notesIn("scale", n)] : []; }, say: (_, id) => noteWords(id) ?? "With a scale" },
    { id: "problem", name: "Problem", of: (p, id, c) => [...notesIn("problem", p.notes.get(id)), ...(c.lostCaptures.has(whereOf(id)[0]) ? ["not found"] : [])], say: (_, id) => noteWords(id) ?? "Not found" },
  ],
};

/** The kind of list each page's filter is of. */
export const KIND_OF: Record<string, Kind<unknown>> = {
  "home/orchards": PLANTS , "home/orchard": PLANTS , "home/images": IMAGES_KIND , "annotate/image": IMAGES_KIND ,
};

/** What a page's filter keeps of some rows: its chips of the kind's fields that narrow, the plants it carries where the kind takes a carried filter, and the rows that meet both. */
export function filtered<T>(p: Program, here: Pick<Here, "filter" | "carry" | "page">, kind: Kind<T>, rows: T[], v: View, c: Context): { chips: Chip[]; carry: ReturnType<typeof carriedPlants>; shown: T[] } {
  const chips = chipsOf(here).filter((x) => kind.fields.some((f) => f.id === x.field && !f.level));
  const carry = kind.carried ? carriedPlants(p, here, v, c) : null;
  const kept_ = kept(p, kind, rows, chips, c);
  return { chips, carry, shown: carry ? kept_.filter((x) => (kind.plantsOf?.(p, x, c) ?? []).some((y) => carry.plants.has(y))) : kept_ };
}
/** The images of a capture a page's filter keeps, in order, which the image strip shows and steps through. */
export const imagesKept = (p: Program, here: Here, v: View, capture: string): string[] => {
  const c = index(p).capture.get(capture);
  return c ? filtered(p, here, IMAGES_KIND, Array.from({ length: c.count }, (_, i) => imageId(c.id, i)), v, contextOf(p, v)).shown : [];
};

/** The plants a carried filter holds, worked out again on the page it came from under the view as it is now, and the name of that page; none where nothing is carried. */
export function carriedPlants(p: Program, here: Pick<Here, "carry" | "page">, v: View, c: Context): { from: string; plants: Set<string> } | null {
  if (!here.carry) return null;
  const [from, chips] = [here.carry.slice(0, here.carry.indexOf("|")), here.carry.slice(here.carry.indexOf("|") + 1)];
  const kind: Kind<unknown> | undefined = KIND_OF[from];
  if (!kind?.carries || from === here.page) return null;
  const rows = kept(p, kind, kind.rows(p, v), chipsOf({ filter: chips.split(";").filter(Boolean) }), c);
  return { from, plants: new Set(rows.flatMap((x) => kind.plantsOf?.(p, x, c) ?? [])) };
}
