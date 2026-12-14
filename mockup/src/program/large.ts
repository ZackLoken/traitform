/** The field of the large program: its orchards, images, traits and labels, with the runs, models and inference runs that rest on them. */
import { madeOf } from "./results";
import { reached, VARIED } from "./going";
import { trains } from "./params";
import { TASKS, taskOf, finds } from "./tasks";
import { SIZES } from "../design";
import { type Day, later, SEASON, TODAY } from "./dates";
import { cropOf, farmsOf, plantField, type Planting } from "./field";
import { cameraOf, captureOf, datasetOf, layPhotos, traysOf, type Visit } from "./images";
import { captureYear, index, showing } from "./look-up";
import { emptyProgram, labeled, people } from "./make";
import { methodOf, slug, subjectsOf, traitsOf } from "./meaning";
import type { Names } from "./names";
import { USUAL } from "./params";
import { noise, seedOf } from "./rand";
import { type Capture, type Method, type Model, NO_VIEW, type Photo, type Plant, type Program, type Raster, type Run, type SavedView, type Subject, type Sweep, type Trait, type Task } from "./types";

/** The large program as far as its models: the orchards, the images, what is measured, the labels, the runs and what they read. */

const plantings = (o: string[]): Planting[] => [
  { name: o[0], farm: "farm1", rows: 40, perRow: 60, apart: [1.8, 4.5], blocks: 6, planted: 2018, crops: [{ crop: "nutbush", rows: 40, accessions: 50 }], trials: 3, empty: 0.012, dead: 0.014 },
  { name: o[1], farm: "farm2", rows: 30, perRow: 40, apart: [3, 6], blocks: 4, planted: 2019, crops: [{ crop: "nutbush", rows: 15, accessions: 40, shared: 20 }, { crop: "posttree", rows: 15, accessions: 18 }], trials: 1, empty: 0.015, dead: 0.012 },
  { name: o[2], farm: "farm2", rows: 35, perRow: 46, apart: [4.5, 7.5], blocks: 5, planted: 2016, crops: [{ crop: "nuttree", rows: 35, accessions: 42 }], trials: 2, empty: 0.018, dead: 0.02, doubled: 0.012 },
  { name: o[3], farm: "farm1", rows: 20, perRow: 25, apart: [4, 6], blocks: 4, planted: 2015, crops: [{ crop: "fruittree", rows: 20, accessions: 25 }], trials: 1, empty: 0.01, dead: 0.016 },
  { name: o[4], farm: "farm3", rows: 28, perRow: 60, apart: [1.2, 3.2], blocks: 6, planted: 2020, crops: [{ crop: "berry", rows: 28, accessions: 35 }], trials: 2, empty: 0.01, dead: 0.01 },
  { name: o[5], farm: "farm3", rows: 8, perRow: 15, apart: [1.2, 3.2], blocks: 1, planted: 2023, crops: [{ crop: "berry", rows: 8, accessions: 120 }], trials: 1, empty: 0, dead: 0.02 },
];

const BUILT = {
  canopy: ["Canopy height model", 10, "ground"], surface: ["Surface model", 10, "sea level"], ground: ["Ground model", 10, "sea level"], points: ["Point cloud", 5, "ground"],
} as const;
/** Each flight: its dataset, day and number that day, the orchards it covers, its images, and what was built of it beside the
 *  orthomosaic. The last one takes what images are left. Nobody has looked at the heights of the plants in `waits`. */
const FLIGHTS: { in: string; on: Day; n: number; over: number[]; images: number; built: (keyof typeof BUILT)[]; waits?: number }[] = [
  { in: "d5", on: "2025-08-12", n: 1, over: [2, 1], images: 2100, built: ["canopy", "points"] },
  { in: "d5", on: "2025-08-12", n: 2, over: [0], images: 2050, built: ["canopy"] },
  { in: "d4", on: "2026-04-02", n: 1, over: [2, 1], images: 2400, built: ["ground"] },
  { in: "d4", on: "2026-08-19", n: 1, over: [2, 1], images: 3300, built: ["canopy", "surface", "points"], waits: 1 },
  { in: "d4", on: "2026-08-19", n: 2, over: [0], images: 2600, built: ["surface"] },
  { in: "d4", on: "2026-08-27", n: 1, over: [3], images: 0, built: ["canopy"] },
];
const PICKED: Day = "2025-09-24";

/** Every visit to photograph from the ground or at the bench. */
function visitsOf(at: Record<"north" | "creek" | "maple" | "south" | "quarry" | "river", Plant[]>): Visit[] {
  const early = at.north.filter((x) => x.block <= 3);
  const third = (all: Plant[]) => all.filter((_, i) => i % 3 === 0);
  const visit = (dataset: string, scene: Visit["scene"], camera: string, by: string, match: Visit["match"], days: Day[], groups: Plant[][], more: Partial<Visit> = {}) =>
    days.flatMap((on) => groups.map((plants): Visit => ({ dataset, scene, camera, by, match, day: on, plants, orchard: plants[0].orchard, ...more })));
  return [
    ...visit("d1", "branch", "k1", "p2", "field app", ["2025-12-16", "2026-02-03", "2026-02-24", "2026-03-10", "2026-03-27"], [early, at.creek.filter((x) => x.crop === "nutbush")]),
    ...visit("d1", "stems", "k1", "p4", "field app", ["2026-09-08"], [at.north]),
    ...visit("d2", "branch", "k1", "p2", "field app", ["2025-02-06", "2025-02-27", "2025-03-13", "2025-04-01"], [early]),
    ...visit("d3", "row", "k3", "p4", "table", ["2026-04-28", "2026-05-09", "2026-05-19"], [at.quarry], { each: 3, sides: 2 }),
    ...visit("d3", "leaf", "k2", "p3", "field app", ["2026-07-21"], [at.quarry, at.river.slice(0, -9)]),
    ...visit("d3", "cluster", "k2", "p3", "field app", ["2026-07-07"], [at.quarry, at.river.slice(0, -9)]),
    ...visit("d6", "fruit", "k5", "p3", "table", ["2026-10-13", "2026-10-27"], [at.south]),
    ...visit("d7", "nuts", "k5", "p3", "table", ["2026-01-20"], [third(early), third(at.maple)]),
    ...visit("d8", "tree", "k1", "p2", "field app", ["2024-09-17"], [at.maple]),
    ...visit("d8", "tree", "k2", "p3", "field app", ["2026-09-15"], [at.maple]),
  ];
}

/** A run with the curve that leads to its best epoch. */
function runOf(p: Program, run: Omit<Run, "curve" | "id" | "best" | "score" | "labelings" | "took" | "chose" | "model" | "sweep">): Run {
  const from = p.labelings.filter((l) => l.subject === run.subject && trains(p, l, run.task)).slice(0, run.n + 1);
  return { ...run, ...reached(run, run.epoch), id: `r-${run.subject}-${run.n}`, model: null, sweep: null, chose: run.n === 1 ? { tile: "1024" } : {}, labelings: from.map((l) => l.id), took: from.map((l) => l.completed) };
}

/** A day at most some days before today, where it would lie after today. */
const atMost = (on: Day, days: number): Day => (on > TODAY ? later(TODAY, -days) : on);
/** How many images some captures hold. */
const total = (all: Capture[]): number => all.reduce((n, c) => n + c.count, 0);

/** The saved views of the names file, each pick found by its name among the program's crops, farms and orchards; it throws for a name the program has not. */
function viewsOf(p: Program, names: Names): SavedView[] {
  const idOf = (all: { id: string; name: string }[], name: string, what: string): string => {
    const found = all.find((x) => x.name === name);
    if (!found) throw new Error(`A saved view picks the ${what} ${name}, which the large program has not`);
    return found.id;
  };
  return names.views.map((x, i) => ({
    id: `view${i + 1}`, name: x.name, by: p.people[x.by].id, on: x.on,
    selected: { ...NO_VIEW, crops: (x.crops ?? []).map((n) => idOf(p.crops, n, "crop")), farms: (x.farms ?? []).map((n) => idOf(p.farms, n, "farm")), orchards: (x.orchards ?? []).map((n) => idOf(p.orchards, n, "orchard")), years: x.years ?? [] },
  }));
}

/** The orchards, images, traits and labels, with the runs, models and inference runs that rest on them. */
export function largeField(names: Names, photos: Photo[]): Program {
  const size = SIZES.large;
  const base = emptyProgram("large", names);
  const crops = names.crops.map((c) => cropOf(c, c.id.startsWith("nut") ? "db1" : "db2", !["fruittree", "posttree"].includes(c.id)));
  const field = plantField(names, crops, plantings(names.orchards.large), { nutbush: 16, nuttree: 10, posttree: 4, fruittree: 8, berry: 20 });
  const first = field.orchards.map((o) => field.plants.filter((x) => x.orchard === o.id && x.nth === 1));
  const [north, creek, maple, south, quarry, river] = first;
  const flights = FLIGHTS.map((f, i) => ({ id: `fl${i + 1}`, dataset: f.in, day: f.on, n: f.n, orchards: f.over.map((o) => field.orchards[o].id), camera: "k4", outside: [] as string[] }));
  const visits = [
    ...visitsOf({ north, creek, maple, south, quarry, river }),
    ...FLIGHTS.flatMap((f, i) => f.over.map((o): Visit => ({
      dataset: f.in, orchard: field.orchards[o].id, day: f.on, scene: "aerial", camera: "k4", by: "p5", match: "position",
      plants: first[o], each: 12, count: Math.round(f.images / f.over.length), flight: flights[i].id,
    }))),
  ];
  const captures = visits.map(captureOf);
  captures[captures.length - 1].count = size.images - total(captures.slice(0, -1));
  for (const x of field.plants.filter((y) => y.crop === "fruittree" && y.state === "alive").slice(40, 43)) base.excluded.set(`fruit-size/${x.id}`, "Its tag was on the wrong plant");
  captures[4].added = { images: 40, on: captures[4].day };
  const subjects = subjectsOf(names.subjects);
  const traits = traitsOf(names.traits, subjects, "p1", "2025-11-18", true)
    .map((t) => ({ ...t, confirmed: t.id === "habit" ? null : t.confirmed }));
  const plants = new Map(field.plants.map((x) => [x.id, x]));
  const p: Program = {
    ...base, ...field, farms: farmsOf(names.farms.large), column: 344, subjects, traits, captures, flights, people: people(names.people),
    samples: captures.filter((c) => c.from === "lab").flatMap((c, i) => traysOf(c, plants, c.scene === "nuts" ? PICKED : later(c.day, -2), i === 0 ? 4 : 0)),
    databases: names.systems.databases.map(([name, system, address], i) => ({
      id: `db${i + 1}`, name, system, address, crops: crops.filter((c) => c.database === `db${i + 1}`).map((c) => c.id), read: "2026-11-15", answers: true,
      unused: crops.filter((c) => c.database === `db${i + 1}`).flatMap((c) => (names.systems.unused[c.id] ?? []).map((name2) => ({ name: name2, crop: c.id }))),
      changes: i ? [] : field.plants.filter((x) => x.state === "dead" && x.orchard === "o1").slice(0, 7).map((x) => ({ plant: x.id, what: "Recorded dead" })),
    })),
    app: { name: names.systems.app[0], system: names.systems.app[1], address: names.systems.app[2], signedIn: true, read: TODAY, waiting: 212 },
    cameras: [
      cameraOf("k1", names.cameras.phone, [2400, 3200]), cameraOf("k2", names.cameras.phone2, [3200, 2400]), cameraOf("k3", names.cameras.cart, [3600, 2400]),
      cameraOf("k4", names.cameras.drone, [3200, 2400]), cameraOf("k5", names.cameras.bench, [2400, 3200]),
    ],
    datasets: names.datasets.large.map(([name, of], i) => datasetOf(`d${i + 1}`, name, i % 2 ? "Field drive" : "Lab drive", of, "2026-11-10")),
    photos: layPhotos(photos, captures, { branch: [2, 0, 1, 0, 1, 0, 2, 0, 2, 0], fruit: [2, 2] }),
    institution: { name: names.institution, place: "Lab drive", yearStarts: SEASON, units: "metric", copied: "2026-11-09" },
  };
  p.views = viewsOf(p, names);
  p.rasters = flights.flatMap((f, i) => f.orchards.flatMap((orchard): Raster[] => {
    const one = (kind: Raster["kind"], cm: number, above: Raster["above"]): Raster => ({
      id: `${slug(kind)}-${f.id}-${orchard}`, kind, flight: f.id, orchard, day: f.day, cm, map: names.maps[0], above, off: 0.04, here: true, gaps: [], waits: !!above && `o${(FLIGHTS[i].waits ?? -1) + 1}` === orchard,
    });
    return [one("Orthomosaic", 2.5, null), ...FLIGHTS[i].built.map((b) => { const [kind, cm, above] = BUILT[b]; return one(kind, cm, above); })];
  }));
  learn(p, names);
  return { ...p };
}

/** Draw a polygon round every crown on an orthomosaic a year old, and on half the areas of the last one, with the agent's proposals on the next two. */
function crowns(p: Program, s: Subject): void {
  const all = showing(p, s);
  const [first, last] = [all[0], all[all.length - 1]];
  const areas = (c: Capture) => (c.within ?? []).flatMap((x, i) => (index(p).plant.get(x[0] ?? "")?.crop === s.crop ? [i] : []));
  const own = areas(last);
  const of = (c: Capture, images: number[], by: string, on: Day) => ({ ...labeled(p, c, s, 1, by, on), images, completed: images.length });
  p.labelings.push(of(first, areas(first), "p3", "2025-09-02"), of(last, own.slice(0, own.length / 2), "p5", "2026-09-04"));
}

/** The subject that is measured by boxes in the first method of its trait and by polygons in the next, and has labels of both. */
const BOTH = "fruit";
/** Label the subjects, train on the labels and read the images with what was trained. */
function learn(p: Program, names: Names): void {
  p.subjects.forEach((s, at) => (s.scene === "mosaic" ? crowns(p, s) : showing(p, s).forEach((c, i) => {
    if (i > 5 || (["berry", "burr", "trunk"].includes(s.id) && i > 0)) return;
    const whole = s.lies === "whole image";
    const k = s.id === "cap" ? c.count : Math.round((whole ? 150 : 44) + noise(at, i) * (whole ? 90 : 40));
    const by = `p${1 + ((at + i) % 3)}`;
    const made = labeled(p, c, s, k, by, s.id === BOTH ? `2026-10-2${3 + i}` : atMost(later(c.day, 9 + i * 3 + (at % 5)), 3));
    if (whole && i === 0) made.second = { by: by === "p1" ? "p5" : "p1", images: Math.min(60, made.images.length), differ: 7, open: 0 };
    if (!whole) made.completed = made.images.length - 4;
    if (s.id === BOTH && i === 1) made.shape = "box";
    if (!whole && i === 1) made.byAgent = made.images.slice(0, 14);
    if (i === 0) made.versions.push({ n: 2, by: "p1", on: atMost(later(made.on, 6), 2), changed: 9 });
    if (i === 0 && at % 3 === 0) made.versions.push({ n: 3, by: "p3", on: atMost(later(made.on, 21), 1), changed: 4 });
    p.labelings.push(made);
    if (s.points && i === 0) {
      const held = new Set(made.images);
      const images = Array.from({ length: c.count }, (_, n) => n).filter((n) => !held.has(n)).slice(0, made.images.length * 2);
      p.labelings.push({ ...made, id: `${made.id}-boxes`, shape: "box", images, completed: images.length, byAgent: [], second: undefined, versions: [{ n: 1, by, on: made.on, changed: 0 }] });
    }
  })));

  const taught = (s: Subject): Trait[] => p.traits.filter((t, i) => t.subject === s.id && names.traits[i].how === "model");
  const learned = p.subjects.filter((s) => taught(s).length || s.scene === "mosaic");
  const taskIn = (s: Subject, n: number): Task => (s.id === BOTH && n === 1 ? "detection" : s.points ? "keypoints" : taskOf(s.lies, taught(s)[0]?.kind));
  const given = (s: Subject): string => taught(s)[0]?.id ?? "";
  const subject = (id: string) => learned.find((s) => s.id === id) as Subject;
  for (const s of learned) {
    const tries = s.id === "tassel" ? 4 : ["fruit", "berry", "leaf", "burr"].includes(s.id) ? 2 : 1;
    const last = p.labelings.filter((l) => l.subject === s.id).slice(-1)[0];
    for (let n = 1; n <= tries; n += 1) {
      const early = n === tries;
      p.runs.push(runOf(p, {
        n, subject: s.id, trait: given(s), task: taskIn(s, n), by: n % 2 ? "p3" : "p1", on: s.id === BOTH ? `2026-10-${26 + n * 2}` : atMost(later(last.on, 4 + n * 5), 2), minutes: 34 + n * 11, state: early ? "stopped early" : "completed",
        epoch: early ? 18 + (n % 4) + USUAL.patience : USUAL.epochs, epochs: USUAL.epochs, to: { best: early ? 18 + (n % 4) : USUAL.epochs - 3, score: Math.min(0.95, 0.83 + n * 0.025 + noise(seedOf(s.id), 8) * 0.06) },
      }));
    }
  }
  for (const r of p.runs) {
    r.model = `m-${r.subject}-${r.n}`;
    p.models.push({
      id: r.model, n: r.n, trait: r.trait, subject: r.subject, task: r.task, run: r.id, architecture: TASKS[r.task].models[0], on: r.on, by: r.by, from: null, record: true,
      inUse: !p.runs.some((x) => x.subject === r.subject && x.n > r.n), state: "here", score: r.score, size: 160 + (seedOf(r.id) % 30), threshold: null,
    });
  }
  const under = (id: string, state: Run["state"], epoch: number, more: Partial<Run> = {}) => {
    const n = p.runs.filter((r) => r.subject === id).length + 1;
    p.runs.push({ ...runOf(p, { n, subject: id, trait: taught(subject(id))[0].id, task: taskIn(subject(id), n), by: "p1", on: TODAY, minutes: 60, state, epoch, epochs: USUAL.epochs, to: { best: 21, score: 0.9 } }), ...more });
  };
  under("leaf", "running", 22);
  under("burr", "stopping", 12);
  under("flower", "canceled", 6, { stopped: "p3", on: "2026-06-11" });
  const sweep = (id: string, over: string, unit: string, of: number, trials: [number, number][]): Sweep =>
    ({ id: `w-${id}-1`, n: 1, subject: id, trait: taught(subject(id))[0].id, over, unit, by: "p3", on: trials.length < of ? TODAY : "2026-04-09", of, left: VARIED.rate.from.filter((x) => !trials.some(([y]) => y === x)).slice(0, of - trials.length), trials: trials.map(([value, score]) => ({ value, score })) });
  p.sweeps = [
    sweep("tassel", "Learning rate", "", 5, [[0.0001, 0.71], [0.0003, 0.82], [0.001, 0.86], [0.003, 0.84], [0.01, 0.62]]),
    sweep("fruit", "Tile size", "px", 4, [[512, 0.78], [768, 0.85], [1024, 0.88], [1280, 0.87]]),
    sweep("leaf", "Learning rate", "", 6, [[0.0003, 0.8], [0.001, 0.86], [0.003, 0.83]]),
  ];
  const brought = (id: string, n: number, from: string, record: boolean): Model => ({
    id: `m-${id}-${n}`, n, trait: taught(subject(id))[0].id, subject: id, task: taskIn(subject(id), n), run: null, architecture: TASKS[taskIn(subject(id), n)].models[0], on: "2026-05-04", by: "p1",
    from, record, inUse: false, state: "here", score: 0.81, size: 168, threshold: 0.5,
  });
  p.models.push(brought("burr", 3, names.partner, true), brought("tassel", 5, "outside", false));

  const inUse = (t: Trait) => p.models.find((m) => m.subject === t.subject && m.inUse)?.id ?? null;
  p.methods = p.traits.flatMap((t, i): Method[] => {
    const of = t.of.map((id) => index(p).trait.get(id)?.name ?? "");
    const oldest = p.models.find((m) => m.subject === t.subject)?.id ?? null;
    return t.kind === "date" || t.kind === "size"
      ? [methodOf(t, names.traits[i], of, p.subjects, oldest, 1, { by: "p1", on: "2025-11-18" }, false, t.subject === BOTH ? "box" : undefined), methodOf(t, names.traits[i], of, p.subjects, inUse(t), 2, { by: "p5", on: "2026-06-02" }, true, t.subject === BOTH ? "polygon" : undefined)]
      : [methodOf(t, names.traits[i], of, p.subjects, inUse(t), 1, { by: "p1", on: "2025-11-18" })];
  });
  const boxed = p.labelings.find((l) => l.subject === BOTH && l.shape === "box");
  const cut = p.runs.filter((r) => r.subject === BOTH && r.task === "segmentation").pop();
  if (boxed && cut) cut.skipped = boxed.images.slice(0, 12).map((i) => `${boxed.capture}-${i + 1}`);
  for (const m of p.models) if (finds(m.task)) m.threshold = p.methods.filter((x) => x.model === m.id).slice(-1)[0]?.threshold ?? m.threshold ?? 0.44;
  readAll(p, learned);
  p.made = madeOf(p);
}

/** Run each model in use over every image that shows its subject, one inference run a year, with one still under way. */
function readAll(p: Program, learned: Subject[]): void {
  for (const s of learned) {
    const model = p.models.find((m) => m.subject === s.id && m.inUse) as Model;
    const all = showing(p, s);
    const years = new Set(all.map((c) => captureYear(p, c)));
    for (const year of years) {
      const own = all.filter((c) => captureYear(p, c) === year);
      const running = s.id === "bush";
      p.inferences.push({
        id: `x-${s.id}-${year}`, model: model.id, trait: model.trait, captures: own.map((c) => c.id), by: "p3", added: 0, of: total(own),
        on: running ? TODAY : atMost([later(model.on, 3 + Math.max(...years) - year), later(own.map((c) => c.day).sort().slice(-1)[0], 9)].sort()[1], 1), done: running ? Math.round(total(own) * 0.62) : total(own), state: running ? "running" : "completed",
      });
    }
  }
  const late = p.captures.filter((c) => c.scene === "branch" && c.dataset === "d1").slice(6, 9);
  p.inferences.push({
    id: "x-tassel-before", model: "m-tassel-3", trait: "tassel-first", captures: late.map((c) => c.id), by: "p3", on: "2026-04-21",
    done: total(late), of: total(late), state: "completed", added: 0,
  });
  const both = showing(p, learned.find((s) => s.id === BOTH) as Subject);
  p.inferences.push({ id: `x-${BOTH}-before`, model: `m-${BOTH}-1`, trait: "fruit-size", captures: both.map((c) => c.id), by: "p3", on: "2026-10-29", done: total(both), of: total(both), state: "completed", added: 0 });
}

