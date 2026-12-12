import { bounds } from "./content/outline";
import type {
  Act,
  Check,
  Content,
  Decision,
  FileRow,
  Kind,
  Model,
  Photo,
  Plant,
  Ref,
  Result,
  Run,
  Scale,
  Shape,
  ShapeSet,
  Subject,
  Trait,
  Value,
  Words,
} from "./content/types";
import { datesOf, isLabel, many, ref, settled, shortDate } from "./content/types";

/** The table of things: for each kind, what it is called, what it rests on, what is told of it
 *  and what leaves it out of date. Every link between two things is stated here and nowhere
 *  else, on the side of the one that rests on the other. */

export interface Named {
  id: string;
}

export type Link<T> =
  | { to: Kind; ids: (c: Content, x: T) => (string | null | undefined)[] }
  | { refs: (c: Content, x: T) => Ref[] };

/** What is wrong with a thing, or why it no longer holds what it was made from, and the command
 *  that mends it. */
export interface Need {
  why: Words;
  mend: "newRun" | "runModel" | "check" | "exportData" | "confirm";
  /** Whether something failed, rather than waits or fell behind. */
  bad: boolean;
}

export interface Thing<T> {
  /** The word for one and for several. */
  words: [string, string] | ((c: Content, x?: T) => [string, string]);
  all: (c: Content) => T[];
  name: (c: Content, x: T) => string;
  about?: (c: Content, x: T) => string;
  facts?: (c: Content, x: T) => [string, string | Words | undefined][];
  rests?: Link<T>[];
  /** The last argument answers the same question of another thing. */
  need?: (c: Content, x: T, needOf: (r: Ref) => Need | null) => Need | null;
}

const by = <T extends Named>(all: T[], id: string | null): T | undefined =>
  all.find((x) => x.id === id);
export const acted = (a: Act | null) => (a ? `${a.by}, ${shortDate(a.on)}` : undefined);
const capital = (word: string) => word[0].toUpperCase() + word.slice(1);

/** Whose a set is: the model that found it, or who proposed it. */
export const setBy = (c: Content, x: ShapeSet) => by(c.models, x.model)?.name ?? x.made.by;

/** Who made a shape: who drew it, or whose set it came in. */
export function makerOf(c: Content, x: Shape): string {
  const set = by(c.sets, x.set);
  return set ? setBy(c, set) : (x.drawn?.by ?? "");
}

export const valueName = (c: Content, id: string | null): string | null =>
  by(
    c.subjects.flatMap((s) => s.values),
    id,
  )?.name ?? null;

export function runState(x: Run): string {
  if (!x.ended) return "Running";
  return { finished: "Finished", failed: "Failed", stopped: "Stopped" }[x.ended.how];
}

const need = (mend: Need["mend"], why: Words, bad = false): Need => ({ why, mend, bad });

/** Whether a label came to be or was changed after a moment. */
const changedAfter = (x: Shape, on: string) =>
  isLabel(x) && [x.changed?.on, x.drawn?.on, x.set && x.ruled?.on].some((t) => !!t && t > on);

/** How many of the labels a thing took have since been changed, rejected or deleted. */
function lostSince(c: Content, labels: string[], on: string): number {
  const now = new Map(c.photos.flatMap((p) => p.shapes).map((x) => [x.id, x]));
  return labels.filter((id) => {
    const x = now.get(id);
    return !x || !isLabel(x) || (x.changed !== null && x.changed.on > on);
  }).length;
}

const value: Thing<Value> = {
  words: ["Value", "Values"],
  all: (c) => c.subjects.flatMap((s) => s.values),
  name: (_, x) => x.name,
  rests: [{ to: "subject", ids: (c, x) => [c.subjects.find((s) => s.values.includes(x))?.id] }],
};

const subject: Thing<Subject> = {
  words: ["Subject", "Subjects"],
  all: (c) => c.subjects,
  name: (_, x) => x.name,
  facts: (_, x) => [["Drawn as", x.shapes.join(" or ")]],
};

const trait: Thing<Trait> = {
  words: ["Trait", "Traits"],
  all: (c) => c.traits,
  name: (_, x) => x.name,
  about: (_, x) => (x.confirmed ? "Confirmed" : "Not confirmed"),
  facts: (_, x) => [
    ["Means", x.means],
    ["Confirmed", acted(x.confirmed)],
  ],
  rests: [
    { to: "value", ids: (_, x) => [x.value] },
    { to: "subject", ids: (_, x) => [x.subject] },
  ],
  need: (_, x) => (x.confirmed ? null : need("confirm", ["Nobody has confirmed what it means."])),
};

const date: Thing<Named> = {
  words: ["Date", "Dates"],
  all: (c) => datesOf(c).map((id) => ({ id })),
  name: (_, x) => shortDate(x.id, true),
};

const plant: Thing<Plant> = {
  words: (c) => [capital(c.about.plant), capital(c.about.plants)],
  all: (c) => c.plants,
  name: (_, x) => x.name,
};

const photo: Thing<Photo> = {
  words: ["Photo", "Photos"],
  all: (c) => c.photos,
  name: (_, x) => x.name,
  about: (_, x) => shortDate(x.date),
  facts: (c, x) => {
    const labels = x.shapes.filter(isLabel);
    const open = labels.filter((s) => !settled(s, c.person)).length;
    return [
      ["Labels", `${labels.length}${open ? `, ${open} not ruled on` : ""}`],
      ["Size", `${x.width} by ${x.height} px`],
    ];
  },
  rests: [
    { to: "date", ids: (_, x) => [x.date] },
    { to: "plant", ids: (_, x) => [x.plant] },
    { to: "scale", ids: (c, x) => c.scales.filter((s) => s.photo === x.id).map((s) => s.id) },
  ],
};

const scale: Thing<Scale> = {
  words: ["Scale", "Scales"],
  all: (c) => c.scales,
  name: (_, x) => `Scale, ${x.millimeters} mm`,
  facts: (_, x) => [["Drawn", acted(x.drawn)]],
};

const shape: Thing<{ id: string; shape: Shape; photo: Photo }> = {
  words: (c, x) => {
    if (!x || isLabel(x.shape)) return ["Label", "Labels"];
    return by(c.sets, x.shape.set)?.kind === "proposals"
      ? ["Proposal", "Proposals"]
      : ["Prediction", "Predictions"];
  },
  all: (c) => c.photos.flatMap((p) => p.shapes.map((s) => ({ id: s.id, shape: s, photo: p }))),
  name: (c, { shape: x }) => {
    const of = by(c.subjects, x.subject)?.name ?? "";
    const is = valueName(c, x.value);
    return is ? `${is} ${of.toLowerCase()}` : of;
  },
  about: (_, x) => x.photo.name,
  facts: (c, { shape: x }) => {
    const set = by(c.sets, x.set);
    const sure = x.confidence ? `, at ${x.confidence}` : "";
    const own = x.drawn?.by === c.person && !x.ruled;
    const [, , w, h] = bounds(x).map(Math.round);
    return [
      set
        ? [
            set.kind === "proposals" ? "Proposed" : "Found",
            [set.model ? ref("model", set.model) : set.made.by, sure],
          ]
        : ["Drawn", acted(x.drawn)],
      [
        x.ruled ? capital(x.ruled.decision) : "Ruling",
        own ? undefined : (acted(x.ruled) ?? "Not ruled on"),
      ],
      ["Size", `${w} by ${h} px`],
      ["Flag", x.flag === "" ? "No note" : (x.flag ?? undefined)],
    ];
  },
  rests: [
    { to: "photo", ids: (_, x) => [x.photo.id] },
    { to: "value", ids: (_, x) => [x.shape.value] },
    { to: "subject", ids: (_, x) => [x.shape.subject] },
    { to: "set", ids: (_, x) => [x.shape.set] },
  ],
};

const set: Thing<ShapeSet> = {
  words: (_, x) =>
    x?.kind === "proposals"
      ? ["Proposal set", "Proposal sets"]
      : ["Prediction set", "Prediction sets"],
  all: (c) => c.sets,
  name: (c, x) => `${setBy(c, x)}, ${shortDate(x.made.on)}`,
  about: (_, x) => (x.confidence ? `at ${x.confidence}` : ""),
  facts: (_, x) => [
    [x.model ? "Run by" : "Made by", acted(x.made)],
    ["Confidence", x.confidence ? `${x.confidence} or more` : undefined],
  ],
  rests: [
    { to: "model", ids: (_, x) => [x.model] },
    { to: "photo", ids: (_, x) => x.photos },
  ],
  need: (c, x) => {
    if (!x.model) return null;
    if (x.unread.length) return need("runModel", [`Would not open: ${x.unread.join(", ")}.`], true);
    const days = new Set(c.photos.filter((p) => x.photos.includes(p.id)).map((p) => p.date));
    const left = c.photos.filter((p) => days.has(p.date) && !x.photos.includes(p.id)).length;
    return left ? need("runModel", [`${many(left, "photo")} of its days not yet read.`]) : null;
  },
};

const run: Thing<Run> = {
  words: ["Run", "Runs"],
  all: (c) => c.runs,
  name: (_, x) => x.name,
  about: (_, x) => runState(x),
  facts: (_, x) => {
    const best = x.rounds.reduce((a, b) => (b[1] > a[1] ? b : a), x.rounds[0]);
    return [
      ["Started", acted(x.started)],
      ["State", runState(x)],
      ["Best", best && `${best[1]} at round ${best[0]}`],
    ];
  },
  rests: [
    {
      to: "decision",
      ids: (c, x) =>
        c.decisions.filter((d) => d.of.kind === "run" && d.of.id === x.id).map((d) => d.id),
    },
    { to: "photo", ids: (_, x) => Object.keys(x.sides) },
    { to: "shape", ids: (_, x) => x.labels },
  ],
  need: (c, x) => {
    if (x.cleared) return null;
    if (x.ended?.how === "failed") return need("newRun", [x.why ?? ""], true);
    const n = lostSince(c, x.labels, x.started.on);
    return n ? need("newRun", [`${many(n, "label")} it learned from changed since.`]) : null;
  },
};

const decision: Thing<Decision> = {
  words: ["Decision", "Decisions"],
  all: (c) => c.decisions,
  name: (_, x) => x.name,
  about: (_, x) => x.value,
  facts: (_, x) => [
    ["Value", x.value],
    ["Measured", x.measured],
    ["Decided", acted(x.made)],
  ],
  rests: [{ refs: (_, x) => x.measured.filter((w) => typeof w !== "string") }],
};

const model: Thing<Model> = {
  words: ["Model", "Models"],
  all: (c) => c.models,
  name: (_, x) => x.name,
  about: (_, x) => (x.run ? "" : "for looking only"),
  facts: (_, x) => [
    [x.run ? "Made" : "Added", acted(x.added)],
    ["For", x.run ? undefined : "Looking only"],
  ],
  rests: [{ to: "run", ids: (_, x) => [x.run] }],
};

const check: Thing<Check> = {
  words: ["Check", "Checks"],
  all: (c) => c.checks,
  name: (_, x) => `Check of ${shortDate(x.made.on)}`,
  about: (_, x) => (x.passed ? "Passed" : "Not passed"),
  facts: (_, x) => [
    ["Made", acted(x.made)],
    ["Outcome", x.passed ? "Passed" : "Not passed"],
  ],
  rests: [
    { to: "model", ids: (_, x) => [x.model] },
    { to: "trait", ids: (_, x) => [x.trait] },
    { to: "photo", ids: (_, x) => x.photos },
    { to: "shape", ids: (_, x) => x.labels },
  ],
  need: (c, x, needOf) => {
    if (needOf(ref("trait", x.trait)))
      return need("check", [ref("trait", x.trait), " is not confirmed."]);
    const added = c.photos
      .filter((p) => x.photos.includes(p.id))
      .flatMap((p) => p.shapes)
      .filter((s) => isLabel(s) && !x.labels.includes(s.id)).length;
    const n = added + lostSince(c, x.labels, x.made.on);
    return n ? need("check", [`${many(n, "label")} it compared with changed since.`]) : null;
  },
};

const result: Thing<Result> = {
  words: ["Result", "Results"],
  all: (c) => c.results,
  name: (c, x) => `${by(c.traits, x.trait)?.name}, ${shortDate(x.made.on)}`,
  about: (_, x) => (x.sent ? "Sent" : "Not sent"),
  facts: (_, x) => [[x.sent ? "Sent" : "Made", acted(x.made)]],
  rests: [
    { to: "trait", ids: (_, x) => [x.trait] },
    { to: "set", ids: (_, x) => [x.set] },
    { to: "check", ids: (_, x) => [x.check] },
    { to: "plant", ids: (c, x) => x.photos.map((p) => by(c.photos, p)?.plant) },
    {
      to: "scale",
      ids: (c, x) => c.scales.filter((s) => x.photos.includes(s.photo)).map((s) => s.id),
    },
  ],
  need: (c, x, needOf) => {
    if (needOf(ref("check", x.check)))
      return need("exportData", [ref("check", x.check), " is out of date."]);
    const on = c.photos.filter((p) => x.photos.includes(p.id));
    const tied = on.filter((p) => (p.tied?.on ?? "") > x.made.on).length;
    if (tied)
      return need("exportData", [`${many(tied, "photo")} tied to another ${c.about.plant} since.`]);
    const n = on.flatMap((p) => p.shapes).filter((s) => changedAfter(s, x.made.on)).length;
    return n ? need("exportData", [`${many(n, "label")} on its photos changed since.`]) : null;
  },
};

const file: Thing<FileRow> = {
  words: ["File", "Files"],
  all: (c) => c.files,
  name: (_, x) => x.name,
  about: (_, x) => x.size,
  facts: (_, x) => [
    ["Made", acted(x.made)],
    ["Size", x.size],
  ],
  rests: [{ to: "result", ids: (_, x) => [x.result] }],
};

export const THINGS = {
  value,
  subject,
  trait,
  date,
  plant,
  scale,
  photo,
  shape,
  set,
  run,
  decision,
  model,
  check,
  result,
  file,
} satisfies Record<Kind, unknown>;
