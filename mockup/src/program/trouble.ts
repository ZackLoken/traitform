import { day, later, TODAY } from "./dates";
import { cropOf } from "./field";
import { imageId, plantsOn } from "./images";
import { index } from "./look-up";
import { methodOf, traitsOf } from "./meaning";
import type { Names } from "./names";
import { madeOf, resultOf } from "./results";
import type { Capture, Dataset, Export, ImageNote, Photo, Program, Raster } from "./types";
import { ref } from "./types";
import { largeProgram, seasonVisits } from "./work";

/** The large program with a fault put in for every state that is in trouble. */

const changed = <T extends { id: string }>(all: T[], id: string, more: Partial<T>): void => {
  const at = all.findIndex((x) => x.id === id);
  if (at < 0) throw new Error(`There is no ${id} to put a fault in`);
  all[at] = { ...all[at], ...more };
};

/** The large program with something wrong in each part, for the walk to find. */
export function troubledProgram(names: Names, photos: Photo[]): Program {
  const large = largeProgram(names, photos);
  const p: Program = { ...large, id: "trouble", notes: new Map(large.notes), excluded: new Map(large.excluded) };
  for (const key of ["projects", "people", "databases", "crops", "orchards", "families", "accessions", "plants", "cameras", "datasets", "captures", "flights", "rasters", "samples", "subjects", "traits", "methods", "labelings", "proposals", "flags", "runs", "sweeps", "models", "inferences", "evaluations", "references", "exports", "selections", "capturePlans", "agentPlans", "instructions", "chats", "files"] as const)
    Object.assign(p, { [key]: [...large[key]] });
  p.projects[0] = { ...p.projects[0], name: names.sites.trouble };
  inTheSystems(p, names);
  onTheGround(p, names);
  inTheImages(p);
  inTheMeaning(p, names);
  inTheWork(p);
  return { ...p };
}

/** The other projects, the plant databases, the field app, the people and this computer. */
function inTheSystems(p: Program, names: Names): void {
  p.projects[1] = { ...p.projects[1], state: "no drive", place: "Field drive" };
  p.projects[2] = { ...p.projects[2], state: "gone" };
  p.projects[3] = { ...p.projects[3], state: "elsewhere", by: names.people[4][0] };
  p.projects.push({ ...p.projects[0], id: "other6", place: "Field drive", images: 640, opened: later(TODAY, -201) });
  changed(p.databases, "db2", { answers: false, read: "2026-11-09" });
  if (p.app) p.app = { ...p.app, signedIn: false };
  p.people[0] = { ...p.people[0], maySend: false };
  p.people.push({ id: "p6", name: names.namesake[0], team: names.namesake[1], maySend: true });
  p.crops.push(cropOf(names.lostCrop, "db2", true));
  changed(p.crops, names.lostCrop.id, { found: false });
  p.agentReady = false;
  p.system = { gpu: null, memory: 8, used: 7.6, disk: 512, diskLeft: 3 };
  p.fixed = [{ text: "Lab drive not connected", on: "2026-11-11", of: ref("dataset", (p.datasets.find((d) => d.state === "here") as Dataset).id) }];
  p.files = p.files.map((f) => (f.id === "f20" ? { ...f, here: false } : f));
}

/** The orchards, their plants, and the maps laid over them. */
function onTheGround(p: Program, names: Names): void {
  const [lower, upper] = names.orchards.namesakeAt;
  changed(p.orchards, "o1", { changed: "2026-11-02" });
  changed(p.orchards, "o4", { sits: lower });
  changed(p.orchards, "o6", { placed: false });
  const twin = { ...p.orchards[3], id: "o7", sits: upper, rows: 6, perRow: 20, blocks: 1, trials: [], planted: 2026, found: false };
  p.orchards.push(twin, { ...twin, id: "o8", name: names.orchards.unlisted, sits: "", crops: ["nuttree"], rows: 12, perRow: 18, found: true, listed: false });
  for (let i = 0; i < 120; i += 1)
    p.plants.push({ id: `o7-${i + 1}`, orchard: "o7", plot: i + 1, row: Math.floor(i / 20), col: i % 20, block: 1, crop: "fruittree", accession: `fruittree-a${(i % 25) + 1}`, nth: 1, of: 1, state: "alive" });
  let left = { gone: 5, none: 14, found: 12 };
  p.plants = p.plants.map((x) => {
    if (x.orchard === "o1" && x.row === 7 && left.gone && x.col > 20) { left = { ...left, gone: left.gone - 1 }; return { ...x, gone: true }; }
    if (x.orchard === "o2" && x.row === 4 && left.none) { left = { ...left, none: left.none - 1 }; return { ...x, accession: null }; }
    if (x.orchard === "o4" && x.row === 19 && left.found) { left = { ...left, found: left.found - 1 }; return { ...x, accession: null, found: { on: "2026-08-27", reviewed: false } }; }
    return x;
  });
  const old = p.plants.find((x) => x.orchard === "o1" && x.row === 3 && x.col === 11);
  if (old) {
    changed(p.plants, old.id, { state: "replaced", since: "2026-04-14", next: `${old.id}-r` });
    p.plants.push({ ...old, id: `${old.id}-r`, nth: 2, of: 2, state: "alive" });
  }
  const [a, b, c, d] = p.accessions;
  changed(p.accessions, a.id, { renamed: { from: `${a.name}x`, on: "2026-10-30" } });
  changed(p.accessions, b.id, { like: c.id });
  changed(p.accessions, c.id, { name: `${b.name.slice(0, 1)}-${b.name.slice(1)}`, like: b.id });
  if (d.family) changed(p.families, d.family, { changed: { from: names.parents[0], on: "2026-10-30" } });

  const raster = (id: string, more: Partial<Raster>) => changed(p.rasters, id, more);
  const some = (orchard: string, from: number, n: number) => p.plants.filter((x) => x.orchard === orchard && x.nth === 1).slice(from, from + n).map((x) => x.id);
  raster("orthomosaic-fl2-o1", { here: false });
  raster("orthomosaic-fl5-o1", { off: 1.3 });
  raster("orthomosaic-fl4-o3", { redone: "2026-11-04" });
  raster("orthomosaic-fl6-o4", { gaps: some("o4", 180, 9) });
  raster("orthomosaic-fl4-o2", { map: null });
  raster("orthomosaic-fl3-o2", { map: names.maps[1] });
  raster("surface-model-fl5-o1", { here: false });
  raster("surface-model-fl4-o3", { redone: "2026-11-04", off: 0.9 });
  raster("surface-model-fl4-o2", { map: null });
  raster("canopy-height-model-fl6-o4", { above: null });
  raster("ground-model-fl3-o3", { gaps: some("o3", 300, 11) });
  raster("point-cloud-fl1-o3", { here: false, map: null });
  raster("point-cloud-fl4-o3", { redone: "2026-11-04", off: 0.8 });
  raster("point-cloud-fl4-o2", { map: null });
  p.rasters.push({ ...p.rasters[0], id: "orthomosaic-fl6-o8", flight: "fl6", orchard: "o8", day: "2026-08-27", here: true, gaps: [], off: 0.04 });
  changed(p.flights, "fl6", { orchards: ["o4", "o8"], outside: some("o4", 0, 25) });
}

/** The datasets, their images, and how each image is tied to a plant. */
function inTheImages(p: Program): void {
  changed(p.datasets, "d2", { state: "no drive", place: "Field drive" });
  changed(p.datasets, "d5", { state: "gone" });
  changed(p.datasets, "d6", { changed: { files: 18, on: "2026-11-10" } });
  changed(p.datasets, "d7", { state: "moved", moved: "Office drive" });
  changed(p.datasets, "d8", { state: "another" });
  p.datasets.push({ ...p.datasets[0], id: "d9", place: "Field drive", folder: `Field drive/${p.datasets[0].name}`, state: "unreadable", why: "its list of files is not complete" });
  p.datasets.push({ ...p.datasets[2], id: "d10", place: "Field drive", folder: `Field drive/${p.datasets[2].name}`, state: "no drive" });
  p.cameras.push({ id: "k6", name: "", size: [2400, 3200], known: false });
  const visits = seasonVisits(p);
  changed(p.captures, visits[9].id, { camera: "k6" });
  const note = (c: Capture, from: number, n: number, every: number, more: (i: number) => ImageNote) => {
    for (let k = 0; k < n; k += 1) {
      const i = from + k * every;
      const id = imageId(c.id, i);
      p.notes.set(id, { ...p.notes.get(id), ...more(i) });
    }
  };
  const at = (scene: string, nth = 0) => p.captures.filter((c) => c.scene === scene)[nth];
  const leaf = at("leaf");
  const stems = at("stems");
  const fruit = at("fruit");
  note(visits[8], 300, 27, 3, () => ({ unmatched: "never" }));
  note(at("row"), 40, 16, 1, () => ({ unmatched: "none near" }));
  note(at("row"), 200, 60, 1, (i) => ({ plant: { id: plantsOn(at("row"), i)[0], better: plantsOn(at("row"), i + 2)[0] } }));
  note(visits[6], 40, 1, 1, (i) => ({ plant: { id: visits[6].plants[i + 1], by: "p1", app: index(p).plant.get(visits[6].plants[i])?.plot } }));
  note(visits[5], 20, 31, 2, () => ({ undated: true }));
  note(leaf, 500, 46, 3, () => ({ blurred: true }));
  note(fruit, 30, 23, 1, () => ({ scale: "none" }));
  note(fruit, 120, 12, 1, () => ({ scale: "by agent" }));
  note(fruit, 200, 18, 1, () => ({ scale: "changed" }));
  note(stems, 60, 1, 1, () => ({ labels: "not loaded" }));
  note(stems, 72, 1, 1, () => ({ labels: "not saved" }));
  note(stems, 84, 1, 1, () => ({ changed: "2026-10-21" }));
  note(stems, 96, 1, 1, (i) => ({ unseen: stems.plants[i] }));
  p.samples = p.samples.map((s, i) => (i > 900 && i < 920 ? { ...s, plant: null, accession: null } : s));
}

/** The traits, their methods, the subjects, the instructions and the plans. */
function inTheMeaning(p: Program, names: Names): void {
  const swap = names.troubleTraits;
  for (const [was, now] of Object.entries(swap)) {
    const at = p.traits.findIndex((t) => t.id === was);
    const [trait] = traitsOf([now], p.subjects, "p1", "2026-11-12", false);
    p.traits[at] = { ...trait, confirmed: now.how ? null : trait.confirmed, missing: undefined };
    p.methods = p.methods.filter((m) => m.trait !== was);
    if (now.how) p.methods.push({ ...methodOf(trait, now, [], p.subjects, null, 1, { by: "agent", on: "2026-11-13" }), state: "proposed" });
    for (const kind of ["evaluations", "references"] as const) Object.assign(p, { [kind]: (p[kind] as { trait: string }[]).filter((x) => x.trait !== was) });
    p.exports = p.exports.filter((x) => x.of.id !== was);
    p.selections = p.selections.filter((x) => x.id !== was);
    const heir = (x: { trait: string; id: string }) => (x.trait === was ? { ...x, trait: p.methods.find((m) => p.models.some((y) => y.id === m.model && y.trait === was))?.trait ?? "" } : x);
    p.runs = p.runs.map((x) => heir(x) as typeof x); p.sweeps = p.sweeps.map((x) => heir(x) as typeof x); p.inferences = p.inferences.map((x) => heir(x) as typeof x); p.models = p.models.map((x) => heir(x) as typeof x);
  }
  changed(p.traits, "nut-size", { redefined: { from: "The width of the nut at its base.", on: "2026-11-06" } });
  changed(p.traits, "branching", { missing: "where a branch starts" });
  changed(p.traits, "cap", { confirmed: null, revoked: "2026-11-08", imageVersion: false });
  changed(p.traits, "per-cluster", { small: true });
  changed(p.traits, "tassel-share", { repeats: false });
  const last = p.methods.find((m) => m.trait === "fruit-size" && m.state === "in use");
  if (last) {
    changed(p.methods, last.id, { state: "earlier" });
    p.methods.push({ ...last, id: "fruit-size-m3", version: 3, made: { by: "p5", on: "2026-11-12" }, why: "Fruit at the edge of an image is excluded" });
  }
  const tassel = index(p).subject.get("tassel");
  if (tassel) p.lately = { name: "Renamed a class of", of: ref("subject", "tassel"), before: { subjects: [...p.subjects] } };
  if (tassel) changed(p.subjects, tassel.id, { values: tassel.values.map((v, i) => (i === 1 ? { ...v, renamed: { from: "Opening", on: "2026-11-10" } } : v)) });
  p.instructions.push({ id: "i5", text: "Never measure fruit at its widest part.", by: "p4", on: "2026-11-09", against: "i3" });
  p.instructions = p.instructions.map((x) => (x.id === "i3" ? { ...x, against: "i5" } : x));
  changed(p.capturePlans, "y3", { stale: true });
}

/** The labels, the runs, what they made, and what was sent. */
function inTheWork(p: Program): void {
  const on = (subject: string, nth = 0) => p.labelings.filter((l) => l.subject === subject)[nth];
  const bush = on("bush");
  changed(p.labelings, bush.id, { changedSince: bush.images.slice(0, 6), second: bush.second && { ...bush.second, differ: 12, open: 12 } });
  const plan = p.agentPlans[0];
  const differ = p.labelings.reduce((n, l) => n + (l.second?.open ?? 0), 0);
  const judged = p.evaluations.find((e) => e.trait === "blight");
  changed(p.agentPlans, plan.id, { steps: plan.steps.map((s) => (s.id === "s2" && differ ? { ...s, state: "paused", why: `${differ} disagreements between two people` } : s.id === "s3" ? { ...s, state: "paused", why: "the inference run was interrupted" } : s.id === "s4" && judged ? { ...s, state: "skipped", why: `evaluated already, ${day(judged.on)}`, on: ref("evaluation", judged.id) } : s)) });
  changed(p.labelings, on("leaf").id, { strange: 14 });
  changed(p.proposals, "q1", { images: p.proposals[0].images.slice(0, 5) });
  p.queue = p.queue && { ...p.queue, model: "m-tassel-3", on: "2026-05-02" };

  p.drafts = new Map([["tassel", { augmentation: "flip,brightness,rotate" }]]);
  p.labelings = p.labelings.filter((l) => l.subject !== "tassel" || index(p).capture.get(l.capture)?.orchard === "o1");
  const left = p.labelings.filter((l) => l.subject === "tassel").flatMap((l) => l.images.slice(-2).map((i) => ({ image: imageId(l.capture, i), shape: `${l.id}-${i}-1` })));
  p.flags = p.flags.flatMap((f, i) => (left[i] ? [{ ...f, ...left[i] }] : []));

  const run = (id: string, more: Partial<Program["runs"][number]>) => changed(p.runs, id, more);
  run("r-tassel-4", { changed: 41, moved: p.plants.slice(30, 33).map((x) => x.id) });
  run("r-flower-2", { state: "failed", why: "the drive was not connected", stopped: undefined });
  run(p.runs.find((r) => r.state === "stopping")?.id ?? "", { state: "canceled", stopped: "p1" });
  run("r-leaf-3", { state: "interrupted", epoch: 22, why: "the computer was off" });
  changed(p.sweeps, "w-tassel-1", { trials: p.sweeps[0].trials.map((t, i) => ({ ...t, score: [0.61, 0.7, 0.78, 0.83, 0.86][i] })) });
  changed(p.models, "m-stem-1", { state: "gone" });
  changed(p.models, "m-tassel-2", { state: "changed" });

  const inference = (id: string, more: Partial<Program["inferences"][number]>) => changed(p.inferences, id, more);
  const burrs = p.inferences.find((x) => x.id === "x-burr-2026") ?? p.inferences[0];
  inference(burrs.id, { state: "paused", done: Math.round(burrs.of * 0.4) });
  inference("x-bush-2026", { state: "interrupted" });
  p.chats = p.chats.map((c) => ({ ...c, working: c.messages.some((m) => m.text.includes(" is running.")) ? undefined : c.working, messages: c.messages.map((m) => (m.text.includes(" is running.") ? { ...m, text: m.text.map((x) => (x === " is running." ? " was interrupted." : x)) } : m)) }));
  inference("x-tassel-2026", { added: 40 });
  const before = p.made.get("fruit-size");
  p.made = madeOf({ ...p, made: new Map() });
  if (before) p.made.set("fruit-size", before);

  const evaluation = (id: string, more: Partial<Program["evaluations"][number]>) => changed(p.evaluations, id, more);
  const few = p.evaluations.find((e) => e.id === "v12");
  if (few) evaluation("v12", { plants: few.plants.slice(0, 11), need: 9 });
  evaluation("v10", { gone: true });

  const reference = (id: string, more: Partial<Program["references"][number]>) => changed(p.references, id, more);
  reference("t8", { unmatched: ["88-A", "88-B", "91-A", "1204", "o3/77", "blank", "214b"] });
  reference("t3", { changed: { rows: 12, on: "2026-10-30" } });
  reference("t9", { unit: null });

  const row = (x: Partial<Export> & Pick<Export, "id" | "of" | "name">): Export => ({ on: "2026-11-10", by: "p1", to: "field app", state: "returned", rows: resultOf(p, x.of.id, 2026).measured, years: [2026], orchards: p.orchards.map((o) => o.id), ...x });
  const named = (id: string) => `${index(p).trait.get(id)?.name} 2026`;
  changed(p.exports, "x5", { state: "gone" });
  changed(p.exports, "x3", { changed: resultOf(p, "fruit-size", 2026).values.slice(0, 18).map((v) => v.plant.id) });
  p.exports.push(row({ id: "x9", of: ref("result", "blight"), name: named("blight"), why: "14 values have no date" }));
  changed(p.selections, p.selections[2].id, { moved: true });
  changed(p.selections, p.selections[6].id, { moved: true });
  const dying = p.selections[9].plant;
  changed(p.plants, dying, { state: "dead", since: "2026-10-12" });
}
