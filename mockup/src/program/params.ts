/** The parameters of training and inference runs, each with its reason and the data it comes from. */
import { type Day, day } from "./dates";
import { imageAt, imageId } from "./images";
import { cropOn, index } from "./look-up";
import { once } from "./memo";
import { boxedIn, shapeNow } from "./mixed";
import { thingsOn } from "./shapes";
import { ALSO, type Also, countSides, type Learns, learnsOf, SIDES, sidesOf, type SplitBy } from "./split";
import { EVERY_TASK, finds, manyOf, shapeOf, SHAPES, taskOf, TASKS } from "./tasks";
import { nameOf, orchardName, subjectName } from "./things";
import type { Drawn, Labeling, Model, Program, Ref, Run, Side, Subject, Task, Trait } from "./types";
import { ref } from "./types";

/** The most epochs a run takes, and how many it goes on for without a gain. */
export const USUAL = { epochs: 30, patience: 5 };
/** How many labeled images a model can first be taught from: the twenty the design's path of a connected program starts its first run with. */
export const NEEDED = 20;
/** The GPU memory a run takes with tiles of 1536 px and the batch that fits, in GB. */
const MEMORY = 2.2;
const TILE = 1536;

/** One way a choice can go. */
interface Way { id: string; name: string; note?: string; why?: string | null }
/** What a run is started with: what is suggested, what it stands at, and why. */
export interface Choice {
  id: string; name: string; why: string; main: boolean; given: string; now: string; value: string; /** What is suggested, in words. */ was: string;
  ways: Way[]; /** Several ways can be taken at once. */ many?: boolean; /** A number can be typed, in this unit. */ unit?: string;
  /** Why it cannot be taken. */ bad: string | null;
  /** The data its value comes from, where it comes from data: a thing of the project, or words for one outside it such as this computer. */ from?: Ref | string;
  /** Who set it otherwise than suggested, and when. */ set?: { by: string; on: Day };
}
/** What a person chose otherwise than was suggested, by the choice's id. */
export type Chosen = Record<string, string>;

/** How many pixels across the things of a subject are, the middle one of the first images that hold some. */
const across = (p: Program, s: Subject): number => once(p, `across/${s.id}`, () => {
  const sizes: number[] = [];
  for (const c of p.captures) {
    if (c.scene !== s.scene || cropOn(p, c) !== s.crop) continue;
    for (let i = 0; i < Math.min(8, c.count); i += 1) sizes.push(...thingsOn(p, c, imageAt(p, c, i), s).map((t) => Math.max(t.w, t.h) * 2));
    if (sizes.length > 20) break;
  }
  sizes.sort((a, b) => a - b);
  return Math.round(sizes[sizes.length >> 1] ?? 0);
});

/** The trait a subject's model is for first: the one whose method reads images with a model, or the first there is. */
export const leadTrait = (p: Program, subject: string): Trait | undefined => { const own = p.traits.filter((t) => t.subject === subject); return own.find((t) => p.methods.some((m) => m.trait === t.id && m.how === "model" && m.state === "in use")) ?? own[0]; };
/** How many completed images of a subject have labels of each shape. */
const imagesWith = (p: Program, subject: string): Record<Drawn, number> => {
  const n: Record<Drawn, number> = { box: 0, polygon: 0, point: 0, "whole image": 0 };
  for (const l of p.labelings) if (l.subject === subject) n[shapeNow(p, l)] += l.completed;
  return n;
};
/** How many completed images of a subject's labels train a task. */
const teaching = (p: Program, subject: string, task: Task): number => p.labelings.filter((l) => l.subject === subject && trains(p, l, task)).reduce((k, l) => k + l.completed, 0);
/** Why the labels of a subject cannot teach a task, with what is missing. Nothing where they can. */
export function cannotTeach(p: Program, s: Subject, task: Task): string | null {
  const t = leadTrait(p, s.id);
  if (task === "ordinal" && t && ["category", "presence"].includes(t.kind)) return "A class is not a level";
  if (task === "regression" && t && ["category", "presence"].includes(t.kind)) return "A class is not a measurement";
  const n = teaching(p, s.id, task);
  if (n >= NEEDED) return null;
  const has = imagesWith(p, s.id);
  const other = SHAPES.find((x) => has[x.id] && !TASKS[task].from.includes(x.id));
  return `${other ? `${other.id === "whole image" ? "A value for the whole image is" : `${other.many.replace(/^./, (x) => x.toUpperCase())} are`} not used. ` : ""}Label ${NEEDED - n} more images with ${TASKS[task].needs}`;
}
/** The task a new run is best given, and why. */
export function suggestTask(p: Program, s: Subject): { task: Task; why: string } {
  const t = leadTrait(p, s.id);
  const wished = s.points?.length ? "keypoints" : taskOf(shapeOf(p, s), t?.kind);
  const order: Task[] = [wished, "segmentation", "detection", "keypoints", taskOf("whole image", t?.kind)];
  const task = order.find((x) => !cannotTeach(p, s, x)) ?? wished;
  const n = teaching(p, s.id, task).toLocaleString("en-US");
  const gives = t ? `${t.name} is ${{ date: "a date, from the class of each item on each date", percent: "a percent, from the class of each item", size: "a size, measured on each item", count: "a count of items", rating: "a level of the whole image", category: "a class of the whole image", presence: "yes or no", "height or volume": "a height or volume", number: "a number", "from other traits": "a number", "from the field": "a number" }[t.kind]}. ` : "";
  return { task, why: `${gives}${n} labeled images` };
}

/** A number of pixels, in words. */
const px = (n: string): string => `${n} px`;
/** Scenes whose things hang, so that a turned image shows what no image will. */
const HANGS = ["branch", "cluster", "row"];
/** The ids of a comma-separated list. */
const listed = (ids: string): string[] => ids.split(",").filter(Boolean);

/** Whether a labeling's labels train a task: by their shape, or by their keypoints for a keypoints run. */
export const trains = (p: Program, l: Labeling, task: Task): boolean => TASKS[task].from.includes(shapeNow(p, l)) || (task === "keypoints" && !!index(p).subject.get(l.subject)?.points) || (task === "segmentation" && l.shape === "box" && boxedIn(p, l).length < l.completed);
/** The images a segmentation run skips, since they still hold boxes. */
export const skippedBy = (p: Program, labelings: string[], task: Task): string[] => (task === "segmentation" ? labelings.flatMap((id) => { const l = p.labelings.find((x) => x.id === id); return l ? boxedIn(p, l).map((i) => imageId(l.capture, i)) : []; }) : []);
/** The labelings a run of a task can learn from. */
export const labelingsFor = (p: Program, subject: string, task: Task): Labeling[] => p.labelings.filter((l) => l.subject === subject && l.completed > 0 && trains(p, l, task));

/** Words for this computer, the source of a value that rests on its memory. */
const COMPUTER = "this computer";
/** The draft key of an inference run's choices on a model. */
export const readKey = (model: string): string => `read:${model}`;
/** The choices of an inference run on a model: its confidence threshold, the tile size it was trained on, the tile overlap and the batch size, each with its reason and the data it comes from. */
export function readChoicesFor(p: Program, m: Model): Choice[] {
  const chosen: Chosen = p.drafts.get(readKey(m.id)) ?? {};
  const run = index(p).run.get(m.run ?? "");
  const method = p.methods.find((x) => x.model === m.id && x.state === "in use") ?? p.methods.find((x) => x.model === m.id);
  const whole = !finds(m.task);
  const one = (id: string, name: string, given: string, ways: string[], why: string, more: Partial<Choice>, words: (x: string) => string = (x) => x): Choice => {
    const now = chosen[id] ?? given;
    return { id, name, why, main: false, given, now, value: words(now), was: words(given), ways: ways.map((x) => ({ id: x, name: words(x) })), bad: null, set: now === given ? undefined : { by: p.me ?? "", on: p.today }, ...more };
  };
  const sure = (method?.threshold ?? m.threshold ?? 0.5).toFixed(2);
  const tile = run?.chose.tile ?? String(TILE);
  return [
    ...(whole ? [] : [one("threshold", "Confidence threshold", sure, [...new Set([sure, "0.30", "0.40", "0.50", "0.60", "0.70"])].sort(), "The best on the validation images", { main: true, unit: "", from: method ? ref("method", method.id) : ref("model", m.id) })]),
    one("tile", whole ? "Image size" : "Tile size", tile, [...new Set([tile, "512", "768", "1024", "1536"])], "The size the model was trained on", { main: true, unit: "px", from: run ? ref("run", run.id) : ref("model", m.id) }, px),
    ...(whole ? [] : [one("overlap", "Tile overlap", "128", ["0", "64", "128", "256"], "An item at the edge of one tile is whole in the next", { unit: "px" }, px)]),
    one("batch", "Batch size", whole ? "32" : "4", whole ? ["8", "16", "32", "64"] : ["1", "2", "4", "8"], `The highest that ${p.system.memory || 8} GB of memory allows`, { unit: "images", from: COMPUTER }),
  ];
}
/** The parameters of a run of a subject, each with its reason: those it was started with, or for a new one what is suggested, changed where a person chose otherwise. */
export function choicesFor(p: Program, subject: string, run?: Run): Choice[] {
  const s = index(p).subject.get(subject) as Subject;
  const chosen: Chosen = run ? { ...run.chose, task: run.task, epochs: String(run.epochs) } : (p.drafts.get(subject) ?? {});
  const best = suggestTask(p, s);
  const task = (chosen.task as Task) ?? best.task;
  const whole = !finds(task);
  const before = p.runs.filter((r) => r.subject === subject && r.model && r.task === task && (!run || r.n < run.n)).slice(-1)[0];
  const wide = across(p, s);
  const things = subjectName(p, subject).toLowerCase();
  const mosaic = s.scene === "mosaic";
  const own = run ? run.labelings.flatMap((id) => p.labelings.find((l) => l.id === id) ?? []) : labelingsFor(p, subject, task);
  const all = run ? own : p.labelings.filter((l) => l.subject === subject);
  const one = (id: string, name: string, given: string, ways: (string | Way)[], why: string, more: Partial<Choice> = {}, words: (x: string) => string = (x) => x): Choice => {
    const list = ways.map((x): Way => (typeof x === "string" ? { id: x, name: words(x) } : x));
    const now = chosen[id] ?? given;
    const say = (x: string) => (more.many ? listed(x).map((y) => list.find((z) => z.id === y)?.name ?? y).join(", ") || "None" : (list.find((z) => z.id === x)?.name ?? words(x)));
    const set = now === given ? undefined : run ? { by: run.by, on: run.on } : { by: p.me ?? "", on: p.today };
    return { id, name, why, main: false, given, now, value: say(now), was: say(given), ways: list, bad: null, set, ...more };
  };
  const agents = own.reduce((n, l) => n + l.byAgent.length, 0);
  const open = own.reduce((n, l) => n + l.images.length - l.completed, 0);
  const also: Record<Also, Way> = {
    agent: { id: "agent", name: "Agent labels, not reviewed", note: `${agents}, not in the holdout`, why: agents ? null : "None" },
    open: { id: "open", name: "Images not completed", note: `${open}, empty outside the labels`, why: open ? null : "None" },
    found: { id: "found", name: "Predictions of the model in use", note: "Not reviewed, errors included", why: p.models.some((m) => m.subject === subject && m.inUse) ? null : "No model is in use" },
  };
  const like = !run && chosen.like ? p.runs.find((r) => r.id === chosen.like && r.subject === subject) : undefined;
  const data = one("data", "Training data", like ? like.labelings.join() : own.map((l) => l.id).join(), [
    ...all.map((l): Way => { const c = index(p).capture.get(l.capture); return { id: l.id, name: `${c ? day(c.day) : ""}${p.orchards.length > 1 && c ? `, ${orchardName(p, c.orchard)}` : ""}`, note: `${l.completed} with ${manyOf(shapeNow(p, l))}`, why: TASKS[task].from.includes(shapeNow(p, l)) ? (l.completed ? null : "None is completed") : `${manyOf(shapeNow(p, l))} are not used`.replace(/^./, (x) => x.toUpperCase()) }; }), ...ALSO.map((x) => also[x]),
  ], "All completed and reviewed images", { main: true, many: true });
  const held = listed(data.now);
  const visits = held.filter((x) => !ALSO.includes(x as Also)).length;
  const wordsFor = (ids: string[]) => { const n = p.labelings.filter((l) => ids.includes(l.id)).reduce((k, l) => k + (run ? (run.took[run.labelings.indexOf(l.id)] ?? 0) : l.completed), 0); return `${n.toLocaleString("en-US")} images, ${ids.filter((x) => !ALSO.includes(x as Also)).length} ${visits === 1 ? "capture" : "captures"}${ids.some((x) => ALSO.includes(x as Also)) ? " and more" : ""}`; };
  data.value = wordsFor(held);
  data.was = wordsFor(listed(data.given));
  if (!visits && (run || !cannotTeach(p, s, task))) data.bad = "Select one capture or more";
  const tile = one("tile", whole ? "Image size" : "Tile size", String(TILE), ["512", "768", "1024", "1280", "1536", "2048"], whole ? "The whole image, as labeled" : wide ? `One ${things} is ${wide} px wide` : "Keeps small items in view", { main: true, unit: "px", from: wide && own[0] ? ref("labeling", own[0].id) : undefined }, px);
  const batch = one("batch", "Batch size", whole ? "32" : "4", whole ? ["8", "16", "32", "64"] : ["1", "2", "4", "8"], `The highest that ${p.system.memory || 8} GB of memory allows`, { unit: "images", from: COMPUTER });
  const need = memoryFor(task, Number(tile.now), Number(batch.now));
  if (!(Number(tile.now) >= 128)) tile.bad = "128 px is the lowest";
  else if (!whole && wide && Number(tile.now) < wide) tile.bad = `One ${things} is ${wide} px wide, more than a tile`;
  else if (need > p.system.memory && p.system.gpu) (batch.now === batch.given ? tile : batch).bad = `It needs ${need.toFixed(1)} GB, and this computer has ${p.system.memory}`;
  const turn = one("augmentation", "Augmentation", "flip,brightness", [{ id: "flip", name: "Horizontal flip" }, { id: "brightness", name: "Brightness" }, { id: "rotate", name: "Rotation" }, { id: "blur", name: "Blur" }], "Light changes while images are taken", { main: true, many: true });
  turn.value = turn.value.replace(/, (.)/g, (_, x: string) => `, ${x.toLowerCase()}`);
  if (HANGS.includes(s.scene) && listed(turn.now).includes("rotate")) turn.bad = `Rotation shows a ${things} as no image does`;
  const epochs = one("epochs", "Epochs", String(USUAL.epochs), ["10", "20", "30", "50", "100"], before ? `Model ${index(p).model.get(before.model ?? "")?.n ?? before.n} was best at epoch ${before.best}` : "Stops early when the score does not improve", { main: true, unit: "epochs", from: before ? ref("run", before.id) : undefined });
  if (!(Number(epochs.now) >= 1)) epochs.bad = "One epoch is the lowest";
  const { models } = TASKS[task];
  const ready = p.models.filter((m) => m.subject === subject && m.task === task && m.state === "here" && m.record);
  return [
    one("task", "Task", best.task, EVERY_TASK.map((x) => ({ id: x, name: x[0].toUpperCase() + x.slice(1), note: TASKS[x].gives })), !run && task === best.task ? best.why : TASKS[task].gives, { main: true, bad: run ? null : cannotTeach(p, s, task), from: ref("subject", subject) }),
    data,
    ...(run ? [] : [one("like", "Same images and split as", "none", [{ id: "none", name: "No other run" }, ...p.runs.filter((r) => r.subject === subject && r.labelings.length).map((r) => ({ id: r.id, name: nameOf(p, ref("run", r.id)), note: r.task }))], "To compare two runs on the same images and split", { main: true })]),
    one("split", "Data split", like ? (like.chose.split ?? "accession") : mosaic ? "area" : s.crop && p.accessions.some((a) => a.crop === s.crop) ? "accession" : "plant", mosaic ? [{ id: "area", name: "By plot, all dates" }] : [
      { id: "accession", name: "Random, grouped by accession", why: p.accessions.some((a) => a.crop === s.crop) ? null : "No accession is known" }, { id: "plant", name: "Random, grouped by plant" }, { id: "orchard", name: "One orchard as the holdout", why: new Set(own.map((l) => index(p).capture.get(l.capture)?.orchard)).size > 1 ? null : "Only one orchard is labeled" },
    ], mosaic ? "Plants next to one another look similar" : { accession: "Its plants are similar, so they stay in one part", plant: "All its dates stay in one part", orchard: "The last one is the holdout" }[chosen.split ?? "accession"] ?? "", { main: true }),
    tile,
    one("architecture", "Model architecture", models[0], models, "The standard one for this task", { main: true }),
    epochs, turn, batch,
    one("rate", "Learning rate", whole ? "0.0003" : "0.005", ["0.0001", "0.0003", "0.001", "0.003", "0.005", "0.01"], "The standard one for this model", { unit: "" }),
    one("decay", "Weight decay", "0.0001", ["0", "0.0001", "0.0005", "0.001"], "The standard one for this model", { unit: "" }),
    one("patience", "Patience", String(USUAL.patience), ["3", "5", "10"], "The score goes up and down between epochs", { unit: "epochs" }, (x) => `${x} epochs`),
    one("start", "Starting weights", before ? (before.model as string) : "none", [{ id: "none", name: "ImageNet weights" }, ...ready.map((m) => ({ id: m.id, name: `Model ${m.n}` }))], before ? "It is trained on these labels" : "No model of this task yet", { from: before?.model ? ref("model", before.model) : undefined }),
    one("frozen", "Frozen layers", "2", ["0", "1", "2", "3", "4"], "Few images", { from: own[0] ? ref("labeling", own[0].id) : undefined }),
    ...(whole ? [] : [one("overlap", "Tile overlap", "128", ["0", "64", "128", "256"], "An item at the edge of one tile is whole in the next", { unit: "px" }, px)]),
    one("seed", "Random seed", "0", ["0", "1", "2"], "Keeps results the same each time", { unit: "" }),
    ...(whole ? [] : [one("threshold", "Confidence threshold", "end", [{ id: "end", name: "Set after training" }], "Set on the validation images")]),
  ];
}
/** What a person changed, or what cannot be taken. */
export const isChanged = (c: Choice): boolean => c.now !== c.given;
/** The value of a choice, by its id. */
export const nowOf = (all: Choice[], id: string): string => all.find((c) => c.id === id)?.now ?? "";

/** What a run with these choices learns from. */
export function learnsBy(all: Choice[], p?: Program): Learns {
  const ids = listed(nowOf(all, "data"));
  const labelings = ids.filter((x) => !ALSO.includes(x as Also));
  return { labelings, by: nowOf(all, "split") as SplitBy, also: ALSO.filter((x) => ids.includes(x)), skip: p ? skippedBy(p, labelings, nowOf(all, "task") as Task) : undefined };
}

/** What a filter says that holds the images to one side of the split of a run, or of the next run of a subject. */
export const sideFilter = (p: Program, side: Side, of: Ref): string => `${side}, ${nameOf(p, of)}`;
/** The images such a filter holds, or nothing where a filter is of something else. */
export function onSide(p: Program, find: string | undefined): Set<string> | null {
  const side = SIDES.find((x) => find?.startsWith(`${x}, `));
  if (!side) return null;
  const r = p.runs.find((x) => sideFilter(p, side, ref("run", x.id)) === find);
  const s = p.subjects.find((x) => sideFilter(p, side, ref("subject", x.id)) === find);
  const learns = r ? learnsOf(r) : s ? learnsBy(choicesFor(p, s.id), p) : null;
  return learns && new Set([...sidesOf(p, learns)].filter(([, x]) => x === side).map(([id]) => id));
}

/** The GPU memory a run takes, in GB. */
const memoryFor = (task: Task, tile: number, batch: number): number => MEMORY * (tile / TILE) ** 2 * (batch / (finds(task) ? 4 : 32));
/** How much GPU memory a run with these choices needs, in GB. */
export const memoryOf = (all: Choice[]): number => memoryFor(nowOf(all, "task") as Task, Number(nowOf(all, "tile")), Number(nowOf(all, "batch")));
/** The GPU memory no run has taken, in GB. */
export const freeMemory = (p: Program): number => Math.max(0, p.system.memory - p.system.used - p.runs.filter((r) => r.state === "running" || r.state === "stopping").reduce((n, r) => n + memoryOf(choicesFor(p, r.subject, r)), 0));
/** How long a run takes, in minutes. A computer with no GPU takes twelve times as long. */
export const minutesFor = (p: Program, all: Choice[]): number => Math.max(8, Math.round(countSides(sidesOf(p, learnsBy(all))).Training * Number(nowOf(all, "epochs")) * 0.012 * (p.system.gpu ? 1 : 12)));
