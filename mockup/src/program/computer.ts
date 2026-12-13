import { isWhole, taskOf, shapeOf, TASKS } from "./tasks";
import type { To } from "../app/here";
import { type Day, day, later } from "./dates";
import { cameraOf, datasetOf, imageAt, imageId } from "./images";
import { shapesOn } from "./shapes";
import { cropOn, grows, index, methodNow } from "./look-up";
import { methodOf, subjectsOf, traitsOf } from "./meaning";
import type { Names } from "./names";
import { seedOf, spread } from "./rand";
import { byPlot, newAccessions, newOrchard, waiting } from "./grow";
import { nameOf, orchardName, withCrop } from "./things";
import type { Capture, Orchard, Plant, Program, Raster, Ref, Scene, Trait } from "./types";
import { ref } from "./types";

/** What a made-up computer, a field app and other projects hold, what is found in each, and what taking it in adds to the program. */

/** Something the files do not say. One with no answer yet has to be answered. One with nothing to choose from is typed. */
export interface Question { id: string; name: string; all?: { id: string; name: string }[]; given?: string; note?: string; when?: (a: Answers) => boolean }
export interface FoundLine { words: string; n?: number; wrong?: boolean }
export type Answers = Record<string, string>;
export interface Offer {
  id: string; name: string; folder: boolean; about: string; from: "computer" | "app" | "project";
  /** The pages it is looked for on first. */
  on: string[];
  finds: FoundLine[]; asks: Question[];
  /** Why it cannot be taken in. */
  why?: string;
  take: (a: Answers) => { more: Partial<Program>; of: Ref; to: To };
}

/** The living plants of an orchard, the first of each plot. */
const alive = (p: Program, o: Orchard): Plant[] => (index(p).plantsIn.get(o.id) ?? []).filter((x) => x.state === "alive" && x.nth === 1);
/** The first free id with these letters. */
const next = (all: { id: string }[], letters: string): string => { let n = all.length + 1; while (all.some((x) => x.id === `${letters}${n}`)) n += 1; return `${letters}${n}`; };
/** What a handheld camera shows of a crop: what is measured of it from images, or else the whole plant where plants stand 3 m apart or more, and the row where they stand closer. */
const sceneOf = (p: Program, o: Orchard): Scene => p.subjects.find((s) => grows(o, s.crop) && !["nuts", "fruit", "aerial"].includes(s.scene))?.scene ?? (o.apart[0] >= 3 ? "tree" : "row");
/** The question of which orchard, where there are several. */
const whichOrchard = (p: Program, first?: Orchard): Question[] => (p.orchards.length > 1 ? [{ id: "orchard", name: "Orchard", all: p.orchards.map((o) => ({ id: o.id, name: orchardName(p, o.id) })), given: (first ?? p.orchards[0]).id }] : []);
/** Whether images are matched by the plots their files name, which they are unless a person says otherwise. */
const MATCH: Question = { id: "match", name: "Plot numbers in the file names", all: [{ id: "yes", name: "Match to the plants" }, { id: "no", name: "Do not match" }], given: "yes" };
/** The first images of a program with none: one leaf of each of the first plots. */
const FIRST_LEAVES = 48;

/** The photographs on the computer to import. */
function photographs(p: Program): Offer {
  const o = p.orchards[0];
  const n = p.captures.length && o ? Math.min(480, Math.max(...p.orchards.map((x) => alive(p, x).length))) : FIRST_LEAVES;
  const loose = p.captures.length > 4 ? 3 : 0;
  const scene = p.captures.length && o ? sceneOf(p, o) : "leaf";
  const on: Day = scene === "leaf" ? "2026-07-14" : "2026-11-14";
  const name = `Phone, ${scene === "leaf" ? "Jul" : "Nov"} 14`;
  return {
    id: "phone", name, folder: true, about: `${n} images`, from: "computer", on: ["project/overview", "project/images", "annotate/image", "project/orchard", "project/orchards"],
    finds: [{ words: "images", n }, { words: `Images taken ${day(on)}` }, { words: "Camera: phone, 12 MP" }, ...(loose ? [{ words: "images with no capture date", n: loose, wrong: true }] : []), ...(o ? [] : [{ words: `Plots 1 to ${n} in the file names. They match when an orchard is added` }])],
    asks: [...whichOrchard(p), ...(o ? [MATCH] : []), ...(loose ? [{ id: "dates", name: `${loose} images with no capture date`, all: [{ id: "same", name: `Use ${day(on)}` }, { id: "none", name: "No capture date" }], given: "none" }] : [])],
    take: (a) => {
      const at = index(p).orchard.get(a.orchard ?? "") ?? o;
      const own = at ? alive(p, at).slice(0, n) : [];
      const taken = [...own, ...Array.from({ length: n }, (_, i): Plant => ({ id: `x-${i + 1}`, orchard: "", plot: i + 1, row: 0, col: i, block: 1, crop: "", accession: null, nth: 1, of: 1, state: "alive" })).slice(own.length)];
      const camera = p.cameras.find((k) => k.size[0] < k.size[1] && k.known) ?? cameraOf("k1", "Phone, 12 MP", [2400, 3200]);
      const set = datasetOf(next(p.datasets, "d"), name, "This computer", at?.crops ?? [], p.today);
      const c: Capture = { id: next(p.captures, "c"), dataset: set.id, orchard: at?.id ?? "", day: on, camera: camera.id, from: "hand", scene, plants: [], each: 1, sides: 1, count: n, by: p.me ?? "", match: null, taken };
      const notes = new Map(p.notes);
      for (let i = 0; i < c.count; i += 1) notes.set(imageId(c.id, i), { unmatched: "never", undated: (a.dates === "none" && i % 4 === 3 && i > 10 && i < 11 + loose * 4) || undefined });
      const more = { datasets: [...p.datasets, set], captures: [...p.captures, c], cameras: p.cameras.includes(camera) ? p.cameras : [...p.cameras, camera], notes };
      return { more: at && a.match === "yes" ? { ...more, ...byPlot({ ...p, ...more }, [c], at) } : more, of: ref("dataset", set.id), to: { page: "project/images", by: "image", of: c.id } };
    },
  };
}

/** What the field app holds to import. */
function fromApp(p: Program): Offer[] {
  const n = p.app?.waiting ?? 0;
  const o = p.orchards.find((x) => x.crops.some((c) => index(p).crop.get(c)?.inApp)) ?? p.orchards[0];
  if (!p.app || !n || !o) return [];
  return [{
    id: "app", name: "New images in the field app", folder: true, about: `${n} images`, from: "app", on: ["project/images"],
    finds: [{ words: "images", n }, { words: `In ${orchardName(p, o.id)}, taken ${day(later(p.today, -1))}` }, { words: "All matched to plants in the field app" }], asks: [],
    take: () => {
      const camera = p.cameras.find((k) => k.known) ?? cameraOf("k1", "Phone, 12 MP", [2400, 3200]);
      const set = datasetOf(next(p.datasets, "d"), "From the field app", "This computer", o.crops, p.today);
      const plants = alive(p, o).slice(0, n);
      const c: Capture = { id: next(p.captures, "c"), dataset: set.id, orchard: o.id, day: later(p.today, -1), camera: camera.id, from: "hand", scene: sceneOf(p, o), plants: plants.map((x) => x.id), each: 1, sides: 1, count: plants.length, by: p.me ?? "", match: "field app" };
      return { more: { datasets: [...p.datasets, set], captures: [...p.captures, c], cameras: p.cameras.includes(camera) ? p.cameras : [...p.cameras, camera], app: p.app && { ...p.app, waiting: 0 } }, of: ref("dataset", set.id), to: { page: "project/images", by: "image", of: c.id } };
    },
  }];
}

const UTM = "WGS 84, UTM 15N";
/** An orchard known from the air alone, whose plants are still to be found. */
function unlisted(p: Program, name: string): Orchard {
  const { orchards } = newOrchard(p, { name: name.trim(), rows: 6, perRow: 20, crop: p.crops[0]?.id ?? "" });
  return { ...orchards[orchards.length - 1], listed: false };
}
/** A drone flight on the computer to import. */
function flight(p: Program): Offer {
  const o = p.orchards.find((x) => p.traits.some((t) => t.kind === "height or volume" && grows(x, t.crop))) ?? p.orchards[0];
  const on: Day = "2026-11-13";
  return {
    id: "flight", name: "Flight, Nov 13", folder: true, about: "Drone images and layers", from: "computer", on: ["project/orchard", "project/images"],
    finds: [{ words: "images from a drone", n: 640 }, { words: "orthomosaic, 2.5 cm", n: 1 }, { words: "surface model", n: 1 }, { words: "point cloud", n: 1 }, { words: `Flight, ${day(on)}` }, { words: `Coordinate system ${o?.map || UTM}` }],
    asks: [
      { id: "orchard", name: "Orchard", all: [...p.orchards.map((x) => ({ id: x.id, name: orchardName(p, x.id) })), { id: "new", name: "Another orchard" }], given: o?.id ?? "new" },
      { id: "name", name: "Name", when: (a) => a.orchard === "new" }, { id: "above", name: "Heights above", all: [{ id: "sea level", name: "Sea level" }, { id: "ground", name: "Ground" }], note: "Not stated in the file" }],
    take: (a) => {
      const fresh = a.orchard === "new" ? unlisted(p, a.name) : null;
      const at = fresh ?? (index(p).orchard.get(a.orchard) as Orchard);
      const camera = p.cameras.find((k) => /drone/i.test(k.name)) ?? cameraOf(next(p.cameras, "k"), "Drone, 45 MP", [3200, 2400]);
      const set = datasetOf(next(p.datasets, "d"), "Flight, Nov 13", "This computer", at.crops, p.today);
      const f = { id: next(p.flights, "fl"), dataset: set.id, day: on, n: 1, orchards: [at.id], camera: camera.id, outside: [] };
      const plants = alive(p, at).map((x) => x.id);
      const c: Capture = { id: next(p.captures, "c"), dataset: set.id, orchard: at.id, day: on, camera: camera.id, from: "drone", scene: "aerial", plants, each: 12, sides: 1, count: 640, flight: f.id, by: p.me ?? "", match: "position" };
      const one = (kind: Raster["kind"], cm: number, above: Raster["above"]): Raster => ({ id: `${kind.toLowerCase().replace(/ /g, "-")}-${f.id}-${at.id}`, kind, flight: f.id, orchard: at.id, day: on, cm, map: at.map || UTM, above, off: 0.04, here: true, gaps: [], waits: above !== null });
      const rasters = [one("Orthomosaic", 2.5, null), one("Surface model", 5, a.above as Raster["above"]), one("Point cloud", 1, "ground")];
      return { more: { orchards: [...p.orchards.map((x) => (x === at && !x.map ? { ...x, map: UTM } : x)), ...(fresh ? [{ ...fresh, map: UTM }] : [])], datasets: [...p.datasets, set], flights: [...p.flights, f], captures: [...p.captures, c], cameras: p.cameras.includes(camera) ? p.cameras : [...p.cameras, camera], rasters: [...p.rasters, ...rasters] }, of: ref("flight", f.id), to: { page: "project/orchard", of: at.id } };
    },
  };
}

const COLUMNS = ["Plot", "Row", "Position", "Accession", "Nothing"].map((name) => ({ id: name, name }));
/** A table of plants: accessions for an orchard that was typed in, or an orchard of its own. */
function plantsTable(p: Program): Offer[] {
  if (p.databases.length) return [];
  const bare = p.orchards.find((o) => alive(p, o).every((x) => !x.accession) && alive(p, o).length);
  const n = bare ? alive(p, bare).length : 120;
  const crop = p.crops[0]?.id ?? "";
  return [{
    id: "plants", name: "plants.csv", folder: false, about: `${n} plants`, from: "computer", on: ["project/orchards", "project/orchard"],
    finds: [{ words: "plants", n }, { words: "accessions", n: 12 }, bare ? { words: `${bare.name}: plants with no accession` } : { words: "New orchard: East Slope" }],
    asks: [{ id: "acc_no", name: "Column acc_no", all: COLUMNS, note: "The other columns are matched by name" }, ...(waiting(p).length && !bare ? [{ ...MATCH, name: `${waiting(p).reduce((k, c) => k + c.count, 0)} images with plot numbers in the file names` }] : [])],
    why: undefined,
    take: (a) => {
      const named = a.acc_no === "Accession";
      if (bare) return { more: named ? newAccessions(p, bare, 12) : {}, of: ref("orchard", bare.id), to: { page: "project/orchard", of: bare.id, by: named ? "accession" : undefined } };
      const more = newOrchard(p, { name: "East Slope", rows: 6, perRow: 20, crop, accessions: named ? 12 : 0 });
      const o = more.orchards[more.orchards.length - 1];
      return { more: a.match === "yes" ? { ...more, ...byPlot({ ...p, ...more }, waiting(p), o) } : more, of: ref("orchard", o.id), to: { page: "project/orchard", of: o.id } };
    },
  }];
}

/** A file of plant positions on the computer to import. */
function positions(p: Program): Offer[] {
  const o = p.orchards.find((x) => !x.placed) ?? p.orchards[0];
  if (!o) return [];
  const n = alive(p, o).length;
  return [{
    id: "positions", name: "positions.gpkg", folder: false, about: `${n.toLocaleString("en-US")} positions`, from: "computer", on: ["project/orchard"],
    finds: [{ words: "positions", n }, { words: `For ${orchardName(p, o.id)}` }, { words: o.placed ? "Median 0.1 m from the positions here" : "No positions yet" }, { words: "positions match no plant", n: 2, wrong: true }], asks: [],
    take: () => ({ more: { orchards: p.orchards.map((x) => (x === o ? { ...x, placed: true, changed: undefined } : x)) }, of: ref("orchard", o.id), to: { page: "project/orchard", of: o.id } }),
  }];
}

/** Labels brought in over labels already there: each item paired with the one where it lies. A pair is kept as one label with the polygon; what only the file has, and a pair that is not sure, waits for a person among proposals. */
function labelsOver(p: Program): Offer[] {
  const l = p.labelings.find((x) => x.shape !== "whole image" && x.completed > 8 && index(p).capture.has(x.capture));
  const c = l && index(p).capture.get(l.capture);
  const s = l && index(p).subject.get(l.subject);
  if (!l || !c || !s) return [];
  const images = l.images.slice(0, Math.min(20, l.completed));
  const inProject = images.reduce((n, i) => n + shapesOn(p, c, imageAt(p, c, i), s).labels.length, 0);
  const unsure = Math.round(inProject * 0.04);
  const projectOnly = Math.round(inProject * 0.05);
  const same = inProject - unsure - projectOnly;
  const fileOnly = Math.round(inProject * 0.07);
  return [{
    id: "labels-over", name: "labels-reviewed.json", folder: false, about: "COCO, over labels already here", from: "computer", on: ["annotate/labels"],
    finds: [{ words: `images of ${nameOf(p, ref("labeling", l.id))}`, n: images.length }, { words: "items in the file", n: same + unsure + fileOnly }, { words: "items in the project", n: inProject }, { words: "items the same in both, kept as one label with the polygon", n: same }, { words: "items only in the file, to review", n: fileOnly, wrong: true }, { words: "items only in the project, kept", n: projectOnly }, { words: "pairs not sure, to review", n: unsure, wrong: true }], asks: [],
    take: () => ({
      more: { labelings: p.labelings.map((x) => (x.id === l.id ? { ...x, versions: [...x.versions, { n: x.versions.length + 1, by: p.me ?? "", on: p.today, changed: same }] } : x)), proposals: [...p.proposals, { id: `q${p.proposals.length + 1}`, subject: s.id, capture: c.id, images, by: p.me ?? "", on: p.today, fresh: true }] },
      of: ref("labeling", l.id), to: { page: "annotate/queue", find: "Proposals" },
    }),
  }];
}

/** A file of labels on the computer to import. */
function labelsFile(p: Program): Offer[] {
  const s = p.subjects.find((x) => !isWhole(p, x) && p.captures.some((c) => c.scene === x.scene));
  const c = s && (p.captures.find((x) => x.scene === s.scene && cropOn(p, x) === s.crop && !p.labelings.some((l) => l.capture === x.id && l.subject === s.id)) ?? p.captures.find((x) => x.scene === s.scene));
  if (!s || !c) return [{ id: "labels", name: "labels.json", folder: false, about: "COCO", from: "computer", on: ["annotate/labels"], finds: [{ words: "labels", n: 412 }], asks: [], why: "None of its images is here", take: () => ({ more: {}, of: ref("page", "labels"), to: { page: "annotate/labels" } }) }];
  const images = Array.from({ length: Math.min(30, c.count) }, (_, i) => Math.floor((i * c.count) / Math.min(30, c.count)));
  return [{
    id: "labels", name: "labels.json", folder: false, about: "COCO", from: "computer", on: ["annotate/labels", "annotate/image"],
    finds: [{ words: "images with labels", n: images.length }, { words: `Subject ${withCrop(p, s).toLowerCase()}` }, { words: `On ${day(c.day)}, ${orchardName(p, c.orchard)}` }, { words: "table rows match no image", n: 2, wrong: true }], asks: [],
    take: () => {
      const had = p.labelings.find((l) => l.capture === c.id && l.subject === s.id);
      const of = had?.id ?? `l-${s.id}-${c.id}`;
      const more = [...new Set([...(had?.images ?? []), ...images])];
      const labelings = had ? p.labelings.map((l) => (l === had ? { ...l, images: more, strange: 2, versions: [...l.versions, { n: l.versions.length + 1, by: p.me ?? "", on: p.today, changed: more.length - l.images.length }] } : l))
        : [...p.labelings, { id: of, subject: s.id, capture: c.id, shape: shapeOf(p, s), images, completed: images.length, by: p.me ?? "", on: p.today, byAgent: [], versions: [{ n: 1, by: p.me ?? "", on: p.today, changed: 0 }], seconds: 0, strange: 2 }];
      return { more: { labelings }, of: ref("labeling", of), to: { page: "annotate/labels", of } };
    },
  }];
}

const UNITS = ["mm", "cm", "m", "%", "g", "None"].map((id) => ({ id, name: id === "None" ? "No unit" : id }));
/** A table of reference measurements on the computer to import. */
function measurements(p: Program): Offer {
  const open = (t: Trait) => !methodNow(p, t.id) || methodNow(p, t.id)?.how === "field";
  const all = [...p.traits].sort((a, b) => +open(b) - +open(a) || +p.references.some((r) => r.trait === a.id) - +p.references.some((r) => r.trait === b.id));
  const first = all.find((t) => t.unit) ?? all[0];
  const rows = first ? p.plants.filter((x) => x.crop === first.crop && x.state === "alive" && x.nth === 1).slice(0, 60) : [];
  return {
    id: "measurements", name: "calipers.csv", folder: false, about: "63 measurements", from: "computer", on: ["project/reference", "project/trait"], why: first ? undefined : "Add a trait first",
    finds: [{ words: "plants with a value", n: rows.length }, { words: `Taken ${day("2026-10-30")}` }, { words: "Decimal comma, as 12,4" }, { words: "table rows match no plant", n: 3, wrong: true }],
    asks: first ? [{ id: "trait", name: "Column value", all: all.slice(0, 6).map((t) => ({ id: t.id, name: withCrop(p, t) })), given: first.id }, { id: "unit", name: "Unit", all: UNITS, note: "Not stated in the file" }] : [],
    take: (a) => {
      const t = index(p).trait.get(a.trait) ?? first;
      const own = p.plants.filter((x) => x.crop === t.crop && x.state === "alive" && x.nth === 1).slice(0, 60);
      const id = next(p.references, "t");
      const unit = a.unit === "None" ? "" : a.unit;
      const r = { id, name: t.name, trait: t.id, on: "2026-10-30", by: p.me ?? "", unit: unit || null, source: "table" as const, rows: own.map((x, i) => ({ plant: x.id, value: Number(((t.mean || 12) + spread(seedOf(x.accession ?? x.id), 3) * (t.between || 2) + spread(seedOf(x.id), i) * (t.within || 1)).toFixed(1)) })), unmatched: ["77-B", "1204", "blank"] };
      const needs = !methodNow(p, t.id);
      const methods = needs ? [...p.methods, { ...methodOf(t, { ...t, how: "field", subject: null, of: [] } as never, [], p.subjects, null, 1, { by: p.me ?? "", on: p.today }), steps: ["Import from a table"] }] : p.methods;
      return { more: { references: [...p.references, r], methods }, of: ref("reference", id), to: { page: "project/reference", of: id } };
    },
  };
}

/** Models on the computer to import, with and without their training record. */
function models(p: Program): Offer[] {
  return [true, false].map((record): Offer => {
    const t = p.traits.find((x) => x.subject && ["model", "custom"].includes(methodNow(p, x.id)?.how ?? "")) ?? p.traits.find((x) => x.subject);
    const s = t?.subject ? index(p).subject.get(t.subject) : undefined;
    return {
      id: record ? "model" : "model bare", name: record ? "model-2025" : "weights.pt", folder: record, about: record ? "A model with its record" : "A model with no record", from: "computer", on: ["training/models", "annotate/image"], why: t && s ? undefined : "Add a subject first",
      finds: record ? [{ words: "model, 168 MB", n: 1 }, { words: s ? `Trained on ${withCrop(p, s).toLowerCase()}` : "" }, { words: "Training data and score included" }] : [{ words: "model, 168 MB", n: 1 }, { words: "No record of its training data", wrong: true }, { words: "View only, imported with no record" }],
      asks: record || p.subjects.length < 2 ? [] : [{ id: "subject", name: "Subject it predicts", all: p.subjects.slice(0, 6).map((x) => ({ id: x.id, name: withCrop(p, x) })), given: s?.id }],
      take: (a) => {
        const of = index(p).subject.get(a.subject ?? "") ?? s;
        const own = p.traits.find((x) => x.subject === of?.id) ?? t;
        const n = Math.max(0, ...p.models.filter((m) => m.subject === of?.id).map((m) => m.n)) + 1;
        const id = `m-${of?.id}-${n}`;
        return { more: { models: [...p.models, { id, n, trait: own?.id ?? "", subject: of?.id ?? "", task: of ? taskOf(shapeOf(p, of), own?.kind) : "detection", run: null, architecture: TASKS[of ? taskOf(shapeOf(p, of), own?.kind) : "detection"].models[0], threshold: 0.5, on: p.today, by: p.me ?? "", from: record ? "model-2025" : "outside", record, inUse: false, state: "here", score: 0.81, size: 168 }] }, of: ref("model", id), to: { page: "training/models", of: id } };
      },
    };
  });
}

/** What other projects on this computer can lend: their traits, with what is labeled for them. */
function fromProjects(p: Program, names: Names): Offer[] {
  const subjects = subjectsOf(names.smallSubjects);
  const lent = traitsOf(names.smallTraits, subjects, p.me ?? "", p.today, false);
  const crop = names.crops.find((c) => c.id === lent[0]?.crop);
  return p.projects.filter((x) => x.id !== p.open && x.state === "here" && crop && x.crops.includes(crop.name)).map((x): Offer => {
    const fresh = lent.map((t) => ({ ...t, id: `${t.id}-from`, subject: t.subject && `${t.subject}-from`, value: t.value && `${t.value}-from`, confirmed: null }));
    const own = p.subjects.some((s) => s.id === `${subjects[0].id}-from`);
    return {
      id: x.id, name: x.name, folder: true, about: `${lent.length} traits, ${subjects.length} subjects`, from: "project", on: ["project/traits", "annotate/subjects"], why: own ? "Its traits are imported" : undefined,
      finds: [{ words: "traits", n: lent.length }, { words: fresh.map((t) => t.name).join(", ") }, { words: "subjects with classes and keys", n: subjects.length }, { words: "Traits not confirmed here yet" }], asks: [],
      take: () => ({
        more: {
          crops: p.crops.some((c) => c.id === crop?.id) || !crop ? p.crops : [...p.crops, { ...crop, database: null, inApp: false, found: true }],
          subjects: [...p.subjects, ...subjects.map((s) => ({ ...s, id: `${s.id}-from`, values: s.values.map((v) => ({ ...v, id: `${v.id}-from` })) }))], traits: [...p.traits, ...fresh],
          methods: [...p.methods, ...fresh.map((t, i) => methodOf(t, names.smallTraits[i], [], subjects, null, 1, { by: p.me ?? "", on: p.today }))],
        }, of: ref("trait", fresh[0].id), to: { page: "project/traits", of: fresh[0].id },
      }),
    };
  });
}

/** A text file of field notes on the computer to import. */
const notesFile = (p: Program): Offer => ({
  id: "notes", name: "Field notes, October.txt", folder: false, about: "6 KB", from: "computer", on: ["project/files"], finds: [{ words: "text file", n: 1 }], asks: [],
  take: () => { const id = next(p.files, "f"); return { more: { files: [...p.files, { id, name: "Field notes, October.txt", folder: "Tables", kind: "text", size: 6, on: p.today, here: true, by: p.me ?? "" }] }, of: ref("file", id), to: { page: "project/files", of: id } }; },
});

/** Everything there is to take in, what a page's own comes first. */
export function offersFor(p: Program, names: Names, page: string): Offer[] {
  const all = [photographs(p), flight(p), ...plantsTable(p), ...positions(p), ...labelsFile(p), ...labelsOver(p), measurements(p), ...models(p), notesFile(p), ...fromApp(p), ...fromProjects(p, names)];
  return all.map((x, i) => ({ x, i })).sort((a, b) => +b.x.on.includes(page) - +a.x.on.includes(page) || a.i - b.i).map(({ x }) => x);
}
