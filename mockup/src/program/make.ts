import { SIZES } from "../design";
import { type Day, later, SEASON, TODAY } from "./dates";
import { cropOf, farmsOf, plantField } from "./field";
import { cameraOf, captureOf, datasetOf } from "./images";
import { methodOf, subjectsOf, traitsOf } from "./meaning";
import type { Names } from "./names";
import type { Capture, Labeling, Person, Program, ProgramId, Subject } from "./types";
import { NO_VIEW, ref } from "./types";

/** The program with nothing in it yet, and the small one. */

export const people = (named: [string, string][]): Person[] =>
  named.map(([name, team], i) => ({ id: `p${i + 1}`, name, team, maySend: true }));

/** A program with nothing in it yet; `first` has no institution named and no person either. */
export function emptyProgram(id: ProgramId, names: Names): Program {
  const first = id === "first";
  return {
    id, today: TODAY, me: first ? null : "p1",
    people: first ? [] : people([names.soleUser]), databases: [], app: null,
    institution: first ? null : { name: names.institution, place: "This computer" }, farms: [], views: [],
    crops: [], orchards: [], families: [], accessions: [], plants: [],
    cameras: [], datasets: [], captures: [], flights: [], rasters: [], samples: [], notes: new Map(), photos: new Map(),
    subjects: [], traits: [], methods: [], labelings: [], proposals: [], flags: [],
    runs: [], sweeps: [], models: [], inferences: [], evaluations: [], references: [], exports: [], selections: [],
    capturePlans: [], agentPlans: [], instructions: [], chats: [], files: [], reports: [], events: [], fixed: [], excluded: new Map(), edited: new Map(), heights: new Map(), done: [], removed: [], queue: null, drafts: new Map(), made: new Map(),
    rules: ["Training skips all holdout images.", "Only a person confirms a definition.", "A value that is not validated is marked so."],
    system: { gpu: "8 GB", memory: 8, used: 0.6, disk: 512, diskLeft: 214 }, agentReady: true,
  };
}

/** A person labels a subject on some images of a capture, spread over all of it, the photographs among them. */
export function labeled(p: Program, c: Capture, s: Subject, k: number, by: string, on: Day, more: Partial<Labeling> = {}): Labeling {
  const stride = Math.max(1, Math.floor(c.count / k));
  const own = [...p.photos.keys()].filter((id) => id.startsWith(`${c.id}-`)).map((id) => Number(id.split("-")[1]) - 1);
  const images = [...new Set([...own, ...Array.from({ length: Math.min(k, c.count) }, (_, i) => i * stride)])];
  return {
    id: `l-${s.id}-${c.id}`, subject: s.id, capture: c.id, shape: s.lies, images, completed: images.length, by, on, byAgent: [],
    versions: [{ n: 1, by, on, changed: 0 }], seconds: s.lies === "whole image" ? 6 : 95, strange: 0, ...more,
  };
}

/** The small program: one orchard, one crop, one person, and no system connected. */
export function smallProgram(names: Names): Program {
  const size = SIZES.small;
  const base = emptyProgram("small", names);
  const on = "2026-07-21";
  // Made up for the mockup: how many leaf images are completed so far.
  const leavesDone = 560;
  // Made up for the mockup: how many accessions the small program's one saved view picks.
  const keep = 12;
  const named = names.crops.find((c) => c.id === names.smallTraits[0].crop);
  if (!named) throw new Error("The small program's traits are of a crop that has no name");
  const field = plantField(names, [cropOf(named, null, false)], [{
    name: names.orchards.small[0], farm: "farm1", rows: 8, perRow: size.plots / 8, apart: [1.2, 3], blocks: 1, planted: 2021,
    crops: [{ crop: named.id, rows: 8, accessions: size.accessions }], trials: 0, empty: 0, dead: 0,
  }], {});
  const subjects = subjectsOf(names.smallSubjects);
  const traits = traitsOf(names.smallTraits, subjects, "p1", "2026-07-14", false)
    .map((t) => ({ ...t, examples: t.kind !== "percent" }));
  const c = captureOf({
    dataset: "d1", orchard: "o1", day: on, scene: "leaf", camera: "k1", by: "p1", match: "file name",
    plants: field.plants, sides: size.images / size.plots,
  }, 0);
  const p: Program = {
    ...base, ...field, farms: farmsOf(names.farms.small), subjects, traits, captures: [c],
    institution: { name: names.institution, place: "This computer", yearStarts: SEASON, units: "metric" },
    views: [{ id: "view1", name: names.smallView, selected: { ...NO_VIEW, accessions: field.accessions.slice(0, keep).map((a) => a.id) }, by: "p1", on: "2026-08-04" }],
    cameras: [cameraOf("k1", names.cameras.phone, [3200, 2400])],
    datasets: [datasetOf("d1", names.datasets.small[0], "This computer", [named.id], later(on, 1))],
    methods: traits.map((t, i) => methodOf(t, names.smallTraits[i], [], subjects, null, 1, { by: "p1", on: "2026-07-14" })),
    instructions: [{ id: "i1", text: "Label the top of the leaf.", by: "p1", on: "2026-07-22" }],
    chats: [{
      id: "h1", name: "Match images to plots", on: "2026-07-22",
      messages: [
        { from: "person", text: ["Match these images to the plots."] },
        { from: "agent", text: ["All images of ", ref("capture", c.id), " are matched by file name."] },
      ],
    }],
    files: [{ id: "f1", name: "plots.csv", folder: "Tables", kind: "table", size: 9, on: "2026-07-14", here: true, by: "p1" }],
    events: [{ id: "e1", on: "2026-08-03", text: [`${leavesDone} images completed. `, ref("result", traits[0].id), " updated."], isNew: true }],
  };
  const [leaf, blade] = subjects;
  p.labelings = [labeled(p, c, leaf, leavesDone, "p1", "2026-08-03"), labeled(p, c, blade, 24, "p1", "2026-08-10", { completed: 17 })];
  return p;
}
