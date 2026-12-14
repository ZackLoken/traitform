import { learnsOf, sideOf } from "./split";
import { readOf } from "./going";
import { between, day, later, yearOf } from "./dates";
import { slug } from "./meaning";
import { seedOf } from "./rand";
import { imageAt, imageId, scaleOf } from "./images";
import { captureYear, imagesOfPlant, index, methodNow, sayLevel } from "./look-up";
import { once } from "./memo";
import { foundOn, seed, sizeError, toldOn, truthOf } from "./seen";
import { noise, spread } from "./rand";
import { ref } from "./types";
import type { Capture, Evaluation, Export, Image, Inference, Labeling, Raster, Method, InstitutionFile, Model, Plant, Program, Trait } from "./types";

/** What each plant has for a trait in a year, worked out from its images by the trait's method. */

export interface PlantValue {
  plant: Plant;
  /** The number behind the value, or null when there is none. A date is its day of the year, a name its place in its list. */
  n: number | null;
  /** The day itself, for a trait that is a date, and whether the visits miss it. */
  day?: string; beyond?: "before" | "after";
  images: number;
  /** Why there is none. */
  blank?: string;
}
export interface Result { trait: Trait; year: number; method: Method | null; values: PlantValue[]; measured: number; blanks: [string, PlantValue[]][] }

/** The median of some numbers. */
const middle = (all: number[]): number => {
  const sorted = [...all].sort((a, b) => a - b);
  const at = sorted.length >> 1;
  return sorted.length % 2 ? sorted[at] : (sorted[at - 1] + sorted[at]) / 2;
};
export { middle };
/** The mean of some numbers. */
const mean = (all: number[]): number => all.reduce((s, x) => s + x, 0) / all.length;

/** How many images of each capture people have completed for a trait. */
const labeledBy = (p: Program, t: Trait): Map<string, number> => new Map(p.labelings.filter((l) => l.subject === t.subject).map((l) => [l.capture, l.completed]));
/** The images of each capture a method can be worked out on: what its model has read, or every one where its own steps need no model. */
export function readFor(p: Program, t: Trait, m: Method | null): Map<string, number> {
  if (m?.model) return readOf(p, m.model);
  const scene = m?.how === "custom" ? index(p).subject.get(t.subject ?? "")?.scene : undefined;
  return new Map(scene ? p.captures.filter((c) => c.scene === scene).map((c) => [c.id, c.count]) : []);
}
/** What the results of some traits that a model or steps of their own measure would be worked out from now. */
export function madeOf(p: Program, only?: string[]): Program["made"] {
  const made = new Map(p.made);
  for (const t of p.traits) { const m = methodNow(p, t.id); if (m && (!only || only.includes(t.id))) { const read = readFor(p, t, m); if (read.size) made.set(t.id, { method: m.id, read }); } }
  return made;
}
/** The version of a trait's method its numbers rest on: the one in use, or the one in use when a model's numbers were last worked out. */
export const methodMade = (p: Program, id: string): Method | null => { const m = methodNow(p, id); return (m?.model || m?.how === "custom" ? index(p).method.get(p.made.get(id)?.method ?? "") : null) ?? m; };
/** Why the numbers of a trait are behind what they were made from, or null when they are not. */
export function staleOf(p: Program, id: string): string | null {
  return once(p, `stale/${id}`, () => {
    const t = index(p).trait.get(id);
    const m = methodNow(p, id);
    if (!t || !m) return null;
    if (m.how === "traits") { const of = t.of.find((x) => staleOf(p, x)); return of ? `${index(p).trait.get(of)?.name} is out of date` : null; }
    const pin = m.model || m.how === "custom" ? p.made.get(id) : undefined;
    if (!pin) return null;
    if (pin.method !== m.id) return !m.model || index(p).method.get(pin.method)?.model === m.model ? "the method was edited" : `Model ${index(p).model.get(m.model)?.n} is in use now`;
    const more = [...readFor(p, t, m)].reduce((n, [c, k]) => n + Math.max(0, k - (pin.read.get(c) ?? 0)), 0);
    return more ? `${more.toLocaleString("en-US")} new images since` : null;
  });
}

/** One number from one image. Null when the image holds nothing the trait is measured on. */
export function measure(p: Program, t: Trait, c: Capture, image: Image, model: Model | null, m: Method | null = methodNow(p, t.id)): number | null {
  const s = t.subject ? index(p).subject.get(t.subject) : undefined;
  if (!s) return null;
  const got = model ? foundOn(p, c, image, s, model, m?.threshold) : toldOn(p, c, image, s, m?.shape ?? undefined);
  if (t.kind === "count") return got.n;
  if (t.kind === "presence") return got.n > 0 ? 1 : 0;
  if (t.kind === "rating") return got.n ? got.by.findIndex((n) => n > 0) + 1 : null;
  if (t.kind === "category") return got.n ? got.by.indexOf(Math.max(...got.by)) : null;
  const plant = index(p).plant.get(image.plants[0] ?? "");
  if (!plant) return null;
  const on = s.values.findIndex((v) => v.id === t.value);
  if (t.kind === "date" || t.kind === "percent") return s.scene === "leaf" ? truthOf(p, t, plant, captureYear(p, c)) : got.n ? (got.by[on] / got.n) * 100 : null;
  if (t.kind === "number" && !t.allowed) return truthOf(p, t, plant, captureYear(p, c));
  return got.n ? truthOf(p, t, plant, captureYear(p, c)) * (1 + sizeError(image.id, model)) * (image.note.perMm ? scaleOf({ ...image, note: {} }, c) / image.note.perMm : 1) : null;
}

const NO_IMAGE = "No image";
/** The blank of a plant whose trait comes from the field and whose row the table of its year lacks. */
export const NO_FIELD_VALUE = "No value";
/** Why a plant has no value from the field, in words. */
export const NOT_IN_TABLE = "Not in the table of its year";
/** The blank of a plant some of whose images are being labeled and not completed yet. */
export const NOT_COMPLETED = "Images not completed";
/** Why an image cannot be used, or null when it can. */
function unfit(p: Program, t: Trait, image: Image): string | null {
  if (image.note.removed) return NO_IMAGE;
  if (image.note.unreadable) return "Unreadable";
  if (t.kind === "size" && image.note.scale === "none") return "No scale";
  return p.excluded.get(`image/${image.id}`) ? "Excluded" : null;
}

/** A plant's value of a trait in a year, read from the images a method measured, with how many it rests on and any reason it is blank. */
function fromImages(p: Program, t: Trait, m: Method, plant: Plant, year: number, read: Map<string, number>): Omit<PlantValue, "plant"> {
  const model = m.model ? (index(p).model.get(m.model) ?? null) : null;
  const scene = t.subject ? index(p).subject.get(t.subject)?.scene : undefined;
  const reasons: string[] = [];
  const shares: [string, number][] = [];
  const all: number[] = [];
  for (const { capture, at } of imagesOfPlant(p, plant, scene, year)) {
    for (const i of at) {
      const image = imageAt(p, capture, i);
      const bad = unfit(p, t, image);
      if (bad) { reasons.push(bad); continue; }
      if (image.plants.length && !image.plants.includes(plant.id)) { reasons.push(NO_IMAGE); continue; }
      const done = m.how === "people" ? isLabeled(p, t, imageId(capture.id, i)) : i < (read.get(capture.id) ?? 0);
      if (!done && m.how === "people" && openOf(p, t.subject).has(imageId(capture.id, i))) return { n: null, images: 0, blank: NOT_COMPLETED };
      if (!done) { reasons.push("No inference yet"); continue; }
      const n = measure(p, t, capture, { ...image, plants: [plant.id] }, model, m);
      if (n === null) { reasons.push(model ? "None predicted" : "Nothing to measure"); continue; }
      all.push(n);
      shares.push([capture.day, n]);
    }
  }
  if (!all.length) return { n: null, images: 0, blank: reasons.find((r) => r !== NO_IMAGE) ?? NO_IMAGE };
  if (t.kind !== "date") return { n: t.kind === "rating" ? Math.max(...all) : t.kind === "category" || t.kind === "count" ? Math.round(middle(all)) : t.kind === "presence" ? Math.max(...all) : t.kind === "percent" ? middle(all) : mean(all), images: all.length };
  const i = shares.findIndex(([, v]) => v >= t.level);
  const first = shares[0][0];
  const last = shares[shares.length - 1][0];
  const on = i === 0 ? first : i < 0 ? last : later(shares[i - 1][0], Math.ceil(((t.level - shares[i - 1][1]) / (shares[i][1] - shares[i - 1][1])) * between(shares[i - 1][0], shares[i][0])));
  return { n: between(`${year}-01-01`, on), day: on, beyond: i === 0 ? "before" : i < 0 ? "after" : undefined, images: all.length };
}

/** What people see on a plant's images, which is what a model's value is held against when nothing was measured by hand. */
export function seenValue(p: Program, t: Trait, m: Method, plant: Plant, year: number): number | null {
  const every = new Map(p.captures.map((c) => [c.id, c.count]));
  return fromImages(p, t, { ...m, how: "model", model: null }, plant, year, every).n;
}

/** The images a labeling is for: every image of its capture where its subject is labeled on the whole image, else those it holds. */
export function heldBy(p: Program, l: Labeling): number[] {
  const c = index(p).capture.get(l.capture);
  if (index(p).subject.get(l.subject)?.lies !== "whole image" || !c || c.within) return l.images;
  const held = new Set(l.images);
  return [...l.images, ...Array.from({ length: c.count }, (_, i) => i).filter((i) => !held.has(i))];
}
/** The images of a labeling not completed yet, in the order a person comes to them. */
export const owedBy = (p: Program, l: Labeling): number[] => heldBy(p, l).slice(l.completed);
/** The images in a labeling of a subject that are not completed yet. */
export const openOf = (p: Program, subject: string | null): Set<string> =>
  once(p, `open/${subject}`, () => new Set(p.labelings.filter((l) => l.subject === subject).flatMap((l) => owedBy(p, l).map((i) => imageId(l.capture, i)))));
/** Images counted once each, however many labelings hold one: how many are completed in all that hold it, of how many are held. */
export function completedOnce(p: Program, all: Labeling[]): [number, number] {
  const open = new Set(all.flatMap((l) => owedBy(p, l).map((i) => imageId(l.capture, i))));
  const held = new Set(all.flatMap((l) => heldBy(p, l).map((i) => imageId(l.capture, i))));
  return [held.size - open.size, held.size];
}
/** Whether a person, or the agent, has completed an image for the trait's subject. */
const isLabeled = (p: Program, t: Trait, image: string): boolean =>
  once(p, `labeled/${t.subject}`, () => new Set(p.labelings.filter((l) => l.subject === t.subject).flatMap((l) => l.images.slice(0, l.completed).map((i) => imageId(l.capture, i))))).has(image);

/** The height a cloud gives for a plant before anyone has looked at it. */
export const readHeight = (p: Program, t: Trait, plant: Plant, year: number): number => truthOf(p, t, plant, year) + t.allowed * 1.05 * spread(seed(plant.id), 13);

/** How high a plant stands in a year, in meters, whether its crop has a height trait or not. */
export const plantHigh = (p: Program, x: Plant, year: number): number => { const t = p.traits.find((y) => y.kind === "height or volume" && y.unit === "m" && y.crop === x.crop); return Math.max(0.6, t ? readHeight(p, t, x, year) : 2.6 * (0.8 + noise(seed(x.id), 6) * 0.5)); };

/** Every plant of a trait's crop with its value by a method, which has read so many images of each capture. A method that waits for a model, or whose numbers nobody has worked out yet, measures none. */
function valuesBy(p: Program, t: Trait, m: Method | null, year: number, read: Map<string, number> | null): PlantValue[] {
    const { id } = t;
    const none = (plant: Plant, blank: string): PlantValue => ({ plant, n: null, images: 0, blank });
    const own = p.plants.filter((x) => x.crop === t.crop && p.orchards.some((o) => o.id === x.orchard && o.listed));
    const rows = new Map(p.references.filter((r) => r.trait === id && yearOf(r.on) === year).flatMap((r) => r.rows).map((r) => [r.plant, r.value]));
    const parts = m?.how === "traits" ? t.of.map((of) => new Map(resultOf(p, of, year).values.map((v) => [v.plant.id, v]))) : [];
    const waits = new Set(p.rasters.filter((r) => r.waits && yearOf(r.day) === year).map((r) => r.orchard));
    const clouds = new Set(p.rasters.filter((r) => (r.kind === "Point cloud" || r.kind === "Canopy height model") && yearOf(r.day) === year).map((r) => r.orchard));
    return own.flatMap((plant): PlantValue[] => {
      const out = p.excluded.get(`${id}/${plant.id}`);
      if (out) return [none(plant, "Excluded")];
      if (!m || !read) return [none(plant, "No value yet")];
      if (m.how === "field") { const n = rows.get(plant.id); return n === undefined ? [none(plant, NO_FIELD_VALUE)] : [{ plant, n, images: 0 }]; }
      if (m.how === "traits") {
        const [a, b] = parts.map((x) => x.get(plant.id));
        if (!a || !b) return [];
        return a.n === null || b.n === null ? [none(plant, a.blank ?? b.blank ?? NO_IMAGE)] : [{ plant, n: a.n / b.n, images: a.images + b.images }];
      }
      if (m.how === "points") {
        if (!clouds.has(plant.orchard)) return [];
        if (plant.state === "dead") return [none(plant, "Dead")];
        const set = t.unit === "m" ? p.heights.get(`${plant.id}/${year}`) : undefined;
        if (set) return [set.rejected ? none(plant, "Rejected") : { plant, n: set.top - set.ground, images: 1 }];
        if (waits.has(plant.orchard)) return [none(plant, "No value yet")];
        return noise(seed(plant.id), 77) < 0.006 ? [none(plant, "Too few points in the cloud to measure")] : [{ plant, n: readHeight(p, t, plant, year), images: 1 }];
      }
      const visited = p.captures.some((c) => c.orchard === plant.orchard && captureYear(p, c) === year && c.scene === index(p).subject.get(t.subject ?? "")?.scene);
      if (!visited) return [];
      if (plant.state === "dead") return [none(plant, "Dead")];
      return [{ plant, ...fromImages(p, t, m, plant, year, read) }];
    });
}
/** A trait's values for every plant in a year, made once. */
export function resultOf(p: Program, id: string, year: number): Result {
  return once(p, `result/${id}/${year}`, () => {
    const t = index(p).trait.get(id) as Trait;
    const m = methodMade(p, id);
    const values = valuesBy(p, t, m, year, m?.how === "model" || m?.how === "custom" ? (p.made.get(id)?.read ?? null) : labeledBy(p, t));
    const blanks = new Map<string, PlantValue[]>();
    for (const v of values) if (v.blank) blanks.set(v.blank, [...(blanks.get(v.blank) ?? []), v]);
    if (blanks.size > 12) throw new Error("A blank has a reason of its own kind");
    return { trait: t, year, method: m, values, measured: values.filter((v) => v.n !== null).length, blanks: [...blanks].sort((a, b) => b[1].length - a[1].length) };
  });
}

/** The years a trait has a value in, the last first. */
export const yearsMeasured = (p: Program, id: string, years: number[]): number[] => years.filter((y) => resultOf(p, id, y).measured > 0).sort((a, b) => b - a);

/** The latest point cloud of an orchard that grows a trait and holds its values of that cloud's year. */
export const cloudOf = (p: Program, t: Trait): Raster | undefined => p.rasters.filter((r) => r.kind === "Point cloud" && (index(p).plantsIn.get(r.orchard) ?? []).some((x) => x.crop === t.crop) && resultOf(p, t.id, yearOf(r.day)).measured > 0).slice(-1)[0];
/** The latest inference run of the model in use for a trait over images of a year. */
export function readOfYear(p: Program, trait: string, year: number): Inference | undefined {
  const model = methodNow(p, trait)?.model;
  return p.inferences.filter((x) => x.model === model && x.captures.some((c) => { const k = index(p).capture.get(c); return !!k && captureYear(p, k) === year; })).slice(-1)[0];
}
/** The file an export makes, in the folder of exports: its name in lower case words, numbered after the first export of the same name. */
export function fileOf(p: Program, x: Export): InstitutionFile {
  const n = p.exports.filter((y) => y !== x && y.name === x.name && (y.on < x.on || (y.on === x.on && y.id < x.id))).length;
  return { id: `f-${x.id}`, name: `${slug(x.name)}${n ? `-${n + 1}` : ""}.csv`, folder: "Exports", kind: "table", size: 4 + (seedOf(x.id) % 180), on: x.on, here: true, by: x.by, of: ref("export", x.id) };
}
/** A value as a person reads it, a level of a rating with its name. */
export function sayRated(p: Program, t: Trait, v: Pick<PlantValue, "n" | "day" | "beyond">): string {
  const level = t.kind === "rating" && v.n !== null ? index(p).subject.get(t.subject ?? "")?.values.find((x) => x.key === String(v.n)) : undefined;
  return level ? sayLevel(level) : sayValue(p, t, v);
}
/** A value as a person reads it, with its unit. */
export function sayValue(p: Program, t: Trait, v: Pick<PlantValue, "n" | "day" | "beyond">, bare = false): string {
  if (v.n === null) return "";
  if (t.kind === "date") return v.day ? `${v.beyond === "before" ? "Before " : v.beyond === "after" ? "After " : ""}${day(v.day)}` : `${v.n.toFixed(0)} d`;
  if (t.kind === "category") return index(p).subject.get(t.subject ?? "")?.values[Math.round(v.n)]?.name ?? "";
  if (t.kind === "presence") return v.n >= 0.5 ? "Yes" : "No";
  if (t.kind === "rating") return v.n % 1 ? v.n.toFixed(1) : String(v.n);
  const digits = t.kind === "count" || t.kind === "percent" || v.n >= 100 ? 0 : 1;
  return `${v.n.toFixed(digits)}${bare || !t.unit ? "" : t.unit === "%" ? "%" : ` ${t.unit}`}`;
}
/** A difference in the trait's unit. */
export const sayGap = (t: Trait, n: number): string =>
  t.kind === "date" ? `${n.toFixed(0)} d` : t.kind === "percent" ? `${n.toFixed(0)}%` : t.kind === "rating" ? `${n} ${n === 1 ? "level" : "levels"}` : `${n.toFixed(1)}${t.unit ? ` ${t.unit}` : ""}`;
/** A difference from a reference with its sign, as a person reads it. */
export const sayOff = (t: Trait, n: number): string => { const size = sayGap(t, Math.abs(n)); return `${parseFloat(size) === 0 ? "" : n > 0 ? "+" : "-"}${size}`; };
/** An evaluation's mean error either way, and its mean with its sign, with the way the method lies from the reference. */
export function meanOff(t: Trait, plants: { value: number; truth: number }[]): { size: string; signed: string; way: string } {
  const k = Math.max(1, plants.length);
  const signed = sayOff(t, plants.reduce((n, x) => n + x.value - x.truth, 0) / k);
  return { size: sayGap(t, plants.reduce((n, x) => n + Math.abs(x.value - x.truth), 0) / k), signed, way: signed.startsWith("+") ? "over the reference" : signed.startsWith("-") ? "under the reference" : "on the reference" };
}
/** A trait's tolerance as a person reads it: its allowed error, the same level or class where a level or class must agree, or not set. */
export const sayTolerance = (t: Trait): string => (t.allowed ? sayGap(t, t.allowed) : t.kind === "rating" ? "The same level" : t.kind === "category" || t.kind === "presence" ? "The same class" : "Not set");

/** How many plants of an evaluation lie within the allowed error, or agree where the answer is a level or a name. */
export const isClose = (t: Trait, x: { value: number; truth: number }): boolean =>
  t.allowed ? Math.abs(x.value - x.truth) <= t.allowed : Math.round(x.value) === Math.round(x.truth);
/** The share of an evaluation's plants that must lie within the tolerance for its method to be validated. */
export const shareNeeded = (t: Trait): number => (t.kind === "rating" || t.kind === "category" ? 0.75 : 0.8);
/** A method judged on a year: its values beside a table of references, or beside what people labeled on the plants its model never learned from. It reads every image of them for that. */
export function judge(p: Program, x: Pick<Evaluation, "trait" | "method" | "year" | "orchards" | "against">): Omit<Evaluation, "id" | "on" | "by"> {
  const t = index(p).trait.get(x.trait) as Trait;
  const m = index(p).method.get(x.method) as Method;
  const rows = new Map(p.references.find((r) => r.id === x.against)?.rows.map((r) => [r.plant, r.value]));
  const run = index(p).run.get(index(p).model.get(m.model ?? "")?.run ?? "");
  const every = new Map(p.captures.map((c) => [c.id, c.count]));
  const plants = valuesBy(p, t, m, x.year, every).filter((v) => v.n !== null && (!x.orchards.length || x.orchards.includes(v.plant.orchard)) && (x.against !== "labels" ? rows.has(v.plant.id) : sideOf(p, t.subject ?? "", v.plant, run ? learnsOf(run).by : undefined) === "Holdout")).slice(0, 48)
    .flatMap((v) => { const truth = rows.get(v.plant.id) ?? seenValue(p, t, m, v.plant, x.year); return truth === null || v.n === null ? [] : [{ plant: v.plant.id, value: v.n, truth }]; });
  return { ...x, orchards: x.orchards.length ? x.orchards : [...new Set(plants.map((y) => index(p).plant.get(y.plant)?.orchard ?? ""))], plants, need: Math.ceil(plants.length * shareNeeded(t)), needPlants: 20 };
}
/** Why an evaluation is behind: it judged a version of the method that is no longer in use, and the one in use has not been judged on that year. */
export function oldOf(p: Program, e: Evaluation): string | null {
  const m = methodNow(p, e.trait);
  if (!m || m.id === e.method || p.evaluations.some((x) => x.trait === e.trait && x.year === e.year && (x.method === m.id || (x.on > e.on && x !== e)))) return null;
  return index(p).method.get(e.method)?.model === m.model ? "the method was edited" : `Model ${index(p).model.get(m.model ?? "")?.n} is in use now`;
}
/** Whether a method with this model has been judged, after which what it does on the holdout may be seen. */
export const isJudged = (p: Program, model: string): boolean => p.evaluations.some((e) => index(p).method.get(e.method)?.model === model);
/** How many plants of an evaluation agree within the tolerance, of how many, and whether that validates the method, with why. */
export function judged(p: Program, e: Evaluation): { within: number; of: number; validated: boolean; why: string } {
  const t = index(p).trait.get(e.trait) as Trait;
  const within = e.plants.filter((x) => isClose(t, x)).length;
  const of = e.plants.length;
  const enough = of >= e.needPlants;
  return { within, of, validated: enough && within >= e.need, why: !enough ? `${of} plants, needs ${e.needPlants}` : `${within} of ${of} plants ${t.allowed ? `within ${sayGap(t, t.allowed)}` : `at ${sayTolerance(t).toLowerCase()}`}, needed: ${e.need} of ${of}, ${shareNeeded(t) * 100}%` };
}

interface Standing { state: "validated" | "not validated" | "not evaluated" | "by people" | "reference" | "none"; evaluation: Evaluation | null; why: string }
/** Whether a trait's numbers can be trusted in an orchard and a year, and what would mend it. */
export function standingOf(p: Program, id: string, orchard?: string, year?: number): Standing {
  const m = methodNow(p, id);
  if (!m) return { state: "none", evaluation: null, why: "No method measures this yet" };
  if (m.how === "people") return { state: "by people", evaluation: null, why: "" };
  if (m.how === "field") return { state: "reference", evaluation: null, why: "" };
  if (m.how === "traits") {
    const t = index(p).trait.get(id) as Trait;
    const weak = t.of.find((of) => standingOf(p, of, orchard, year).state === "not validated" || standingOf(p, of, orchard, year).state === "not evaluated");
    return weak ? { state: "not validated", evaluation: null, why: `${index(p).trait.get(weak)?.name} is not validated` } : { state: "validated", evaluation: null, why: "" };
  }
  const all = p.evaluations.filter((e) => e.trait === id).sort((a, b) => (a.on < b.on ? 1 : -1));
  if (!all.length) return { state: "not evaluated", evaluation: null, why: "" };
  const now = methodMade(p, id);
  const own = all.filter((e) => e.method === now?.id);
  if (!own.length) return { state: "not validated", evaluation: null, why: `version ${now?.version} of its method is not evaluated` };
  const here = own.find((e) => (!orchard || e.orchards.includes(orchard)) && (!year || e.year === year));
  if (!here) return { state: "not evaluated", evaluation: null, why: "" };
  const j = judged(p, here);
  return { state: j.validated ? "validated" : "not validated", evaluation: here, why: j.why };
}
