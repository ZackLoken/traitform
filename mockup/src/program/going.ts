import { methodOf } from "./meaning";
import { once } from "./memo";
import { later } from "./dates";
import { index } from "./look-up";
import { choicesFor, isChanged, learnsBy, leadTrait, memoryOf, minutesFor, nowOf, USUAL } from "./params";
import { noise, seedOf, spread } from "./rand";
import { methodNow } from "./look-up";
import { countSides, sidesOf, learnsOf } from "./split";
import { finds } from "./tasks";
import type { Event, Method, Model, Peak, Program, Run, Sweep, Task, Trait } from "./types";
import { ref } from "./types";

/** What goes on by the clock: training runs, sweeps and inference runs. */

/** Images a model reads in a minute, and minutes a run of a sweep takes. */
export const PACE = 40;
const TRIAL = 12;

/** The score a run has on the validation images after each of its epochs, on its way to the peak it reaches. */
export function curveTo(seed: number, to: Peak, epochs: number): number[] {
  const rise = to.best * 0.34;
  return Array.from({ length: epochs }, (_, i) => {
    const n = i + 1;
    return n === to.best ? to.score : Math.max(0.05, to.score * (1 - 0.72 * Math.exp(-n / rise)) - 0.012 - Math.max(0, n - to.best) * 0.004 + Math.min(0.01, spread(seed, i) * 0.012));
  });
}
/** A run after some of its epochs, with its best one so far. */
export function reached(r: Pick<Run, "subject" | "n" | "to">, epoch: number): Pick<Run, "epoch" | "curve" | "best" | "score"> {
  const curve = curveTo(seedOf(`${r.subject}${r.n}`), r.to, epoch);
  const score = Math.max(0, ...curve);
  return { epoch, curve, score, best: curve.indexOf(score) + 1 };
}

/** The number the next run of a subject has, which its model takes too. */
const nextNumber = (p: Program, subject: string): number => Math.max(0, ...[...p.runs, ...p.models].filter((x) => x.subject === subject).map((x) => x.n)) + 1;
/** Where a run with these choices will come to: labels completed since the last one and an earlier model raise it, a choice far from the usual lowers it. */
function peakFor(p: Program, subject: string, n: number): Peak {
  const all = choicesFor(p, subject);
  const task = nowOf(all, "task") as Task;
  const before = Math.max(0, ...p.models.filter((m) => m.subject === subject && m.task === task && m.record).map((m) => m.score));
  const images = countSides(sidesOf(p, learnsBy(all))).Training;
  const dice = noise(seedOf(subject), n, 31);
  const off = (id: string, usual: number) => Math.abs(Math.log2(Number(nowOf(all, id)) / usual));
  const last = p.runs.filter((r) => r.subject === subject && r.model).slice(-1)[0];
  const more = last ? Math.max(0, images - countSides(sidesOf(p, learnsOf(last))).Training) : 0;
  const score = Math.max(before ? before + 0.008 + dice * 0.018 + Math.min(0.06, more * 0.015) : 0, 0.78 + Math.min(1, images / 320) * 0.09 + dice * 0.02) - Math.max(0, off("tile", 1536) - 0.6) * 0.04 - Math.max(0, off("rate", finds(task) ? 0.005 : 0.0003) - 1) * 0.03;
  return { best: Math.round(14 + dice * 8), score: Math.min(0.96, Math.max(0.3, score)) };
}
/** A run of a subject as it is started: with what it learns from as that is now, and what was chosen otherwise than suggested. */
export function startedRun(p: Program, subject: string): Run {
  const all = choicesFor(p, subject);
  const n = nextNumber(p, subject);
  const { labelings, skip } = learnsBy(all, p);
  const own = { subject, n, to: peakFor(p, subject, n) };
  return {
    id: `r-${subject}-${n}`, ...own, ...reached(own, 0), trait: leadTrait(p, subject)?.id ?? "", task: nowOf(all, "task") as Task, by: p.me ?? "", on: p.today, minutes: minutesFor(p, all), state: "running", epochs: Number(nowOf(all, "epochs")),
    labelings, took: labelings.map((id) => p.labelings.find((l) => l.id === id)?.completed ?? 0), ...(skip?.length ? { skipped: skip } : {}), chose: Object.fromEntries(all.filter((c) => isChanged(c) && !["task", "epochs"].includes(c.id)).map((c) => [c.id, c.now])), model: null, sweep: null,
  };
}
/** Why a new run cannot be started now. The choice that stops it says so itself. */
export function cannotStart(p: Program, subject: string): string | null {
  const all = choicesFor(p, subject);
  const bad = all.find((c) => c.bad);
  if (bad) return `${bad.name}: ${bad.bad}`;
  const free = p.system.gpu ? p.system.memory - p.system.used - p.runs.filter((r) => r.state === "running" || r.state === "stopping").reduce((k, r) => k + memoryOf(choicesFor(p, r.subject, r)), 0) : Infinity;
  return memoryOf(all) > free ? "Not enough GPU memory is free" : null;
}

/** What sweeps vary, with the values they try, the likely ones first. */
export const VARIED: Record<string, { name: string; unit: string; best: number; from: number[] }> = {
  rate: { name: "Learning rate", unit: "", best: 0.004, from: [0.001, 0.003, 0.01, 0.0003, 0.03, 0.0001, 0.1] },
  tile: { name: "Tile size", unit: "px", best: 1400, from: [1024, 1536, 2048, 768, 512, 1280, 1792] },
  batch: { name: "Batch size", unit: "images", best: 5, from: [2, 4, 8, 1, 16, 6, 12] },
};
/** The score a value of a sweep comes to. */
const tried = (w: Sweep, value: number): number => { const v = Object.values(VARIED).find((x) => x.name === w.over) ?? VARIED.rate; return Math.max(0.2, 0.87 - Math.abs(Math.log10(value / v.best)) * 0.17 + spread(seedOf(w.id), Math.round(value * 1e5)) * 0.006); };
/** Whether a sweep has trials still to run. */
export const isSweeping = (w: Sweep): boolean => w.trials.length < w.of;

/** The images of each capture an inference run reads, from the first it had not read before, and how far it is. */
export interface Span { capture: string; from: number; to: number; count: number }
/** The images of each capture an inference run reads, from the first it had not read before, and how far it is. */
export function spansOf(p: Program, x: { captures: string[]; done: number; skip?: Record<string, number> }): Span[] {
  let left = x.done;
  return x.captures.map((capture) => {
    const count = index(p).capture.get(capture)?.count ?? 0;
    const from = Math.min(count, x.skip?.[capture] ?? 0);
    const n = Math.min(left, count - from);
    left -= n;
    return { capture, from, to: from + n, count };
  });
}
/** How many images of each capture a model has read. */
export const readOf = (p: Program, model: string): Map<string, number> => once(p, `read by/${model}`, () => {
  const all = new Map<string, number>();
  for (const x of p.inferences) if (x.model === model) for (const s of spansOf(p, x)) if (s.to > s.from) all.set(s.capture, Math.max(all.get(s.capture) ?? 0, s.to));
  return all;
});

/** The model a run leaves when it ends. The first one of a subject is in use at once. */
function modelOf(p: Program, r: Run): Model {
  return { id: `m-${r.subject}-${r.n}`, n: r.n, trait: r.trait, subject: r.subject, task: r.task, run: r.id, architecture: nowOf(choicesFor(p, r.subject, r), "architecture"), on: p.today, by: r.by, from: null, record: true, inUse: !p.models.some((m) => m.subject === r.subject && m.inUse), state: "here", score: r.score, size: 160 + (seedOf(r.id) % 30), threshold: finds(r.task) ? Number((0.3 + noise(seedOf(r.id), 4) * 0.2).toFixed(2)) : null };
}
/** The first method of a trait that had none, once a model has learned what it is seen on. */
const firstMethod = (p: Program, t: Trait, m: Model): Method => methodOf(t, { ...t, value: t.value ?? undefined, how: "model" }, [], p.subjects, m.id, 1, { by: m.by ?? "", on: p.today });
/** The methods of a subject's traits with a model in the place of none, and a first one for a trait that has no method. */
const filled = (p: Program, m: Model): Method[] => [
  ...p.methods.map((x) => (x.how === "model" && !x.model && index(p).trait.get(x.trait)?.subject === m.subject ? { ...x, model: m.id, threshold: m.threshold } : x)),
  ...p.traits.filter((t) => t.subject === m.subject && !p.methods.some((x) => x.trait === t.id)).map((t) => ({ ...firstMethod(p, t, m), threshold: m.threshold })),
];

/** The program some minutes later, where nobody did anything. */
export function tick(p: Program, minutes: number): Partial<Program> {
  const said: Event["text"][] = [];
  let { models, methods, agentPlans, chats } = p;
  const ended = (text: Event["text"], of: string) => {
    said.push(text);
    agentPlans = agentPlans.map((a) => ({ ...a, steps: a.steps.map((s) => (s.state === "now" && s.on?.id === of ? { ...s, state: "done" as const, needs: "" } : s)) }));
    chats = chats.map((c) => (agentPlans.find((a) => a.chat === c.id)?.steps.some((s) => s.state === "now") ? c : { ...c, working: undefined }));
  };
  const runs = p.runs.map((r): Run => {
    if (r.state === "stopping") return { ...r, state: "canceled" };
    if (r.state !== "running") return r;
    const patience = Number(nowOf(choicesFor(p, r.subject, r), "patience")) || USUAL.patience;
    const end = Math.min(r.epochs, r.to.best + patience);
    const epoch = Math.min(end, r.epoch + Math.max(1, Math.round((minutes * r.epochs) / r.minutes)));
    const next = { ...r, ...reached(r, epoch) };
    if (epoch < end) return next;
    const m = modelOf({ ...p, models }, next);
    models = [...models, m];
    if (m.inUse) methods = filled({ ...p, methods }, m);
    ended([ref("run", r.id), " completed. ", ref("model", m.id), " created."], r.id);
    return { ...next, state: end < r.epochs ? "stopped early" : "completed", model: m.id };
  });
  const sweeps = p.sweeps.map((w): Sweep => {
    if (!isSweeping(w)) return w;
    const more = (w.left ?? []).slice(0, Math.max(1, Math.round(minutes / TRIAL)));
    const next = { ...w, trials: [...w.trials, ...more.map((value) => ({ value, score: tried(w, value) }))], left: (w.left ?? []).slice(more.length) };
    if (!isSweeping(next)) ended([ref("sweep", w.id), " finished."], w.id);
    return next;
  });
  const inferences = p.inferences.map((x) => {
    if (x.state !== "running") return x;
    const done = Math.min(x.of, x.done + Math.round(minutes * PACE));
    if (done < x.of) return { ...x, done };
    ended([ref("inference", x.id), " finished."], x.id);
    return { ...x, done, state: "completed" as const };
  });
  const events = [...said.map((text, i): Event => ({ id: `e${p.events.length + 1 + i}-${p.today}`, on: p.today, text, isNew: true })), ...p.events];
  const more: Partial<Program> = { runs, sweeps, inferences, models, methods, agentPlans, chats, events };
  return Object.fromEntries(Object.entries(more).filter(([key, x]) => { const was = p[key as keyof Program] as unknown[]; const now = x as unknown[]; return now.length !== was.length || now.some((y, i) => y !== was[i]); }));
}
/** The next morning: what went on overnight is done, and what was new yesterday no longer is. */
export function overnight(p: Program): Partial<Program> {
  const today = later(p.today, 1);
  const more = tick({ ...p, today, events: p.events.map((e) => ({ ...e, isNew: false })) }, 24 * 60);
  return { events: p.events.map((e) => ({ ...e, isNew: false })), ...more, today };
}

/** The versions of the methods once a model takes the place of the one in use: a new one for each trait of its subject that is measured with a model, or by nothing yet. */
export function withModel(p: Program, m: Model): { models: Model[]; methods: Method[] } {
  const own = p.traits.filter((t) => t.subject === m.subject && (methodNow(p, t.id)?.how ?? "model") === "model" && methodNow(p, t.id)?.model !== m.id);
  const made = own.map((t): Method => { const now = methodNow(p, t.id) ?? firstMethod(p, t, m); const version = Math.max(0, ...p.methods.filter((x) => x.trait === t.id).map((x) => x.version)) + 1; return { ...now, id: `${t.id}-m${version}`, version, model: m.id, threshold: m.threshold, shape: m.task === "segmentation" ? "polygon" : m.task === "detection" ? "box" : m.task === "keypoints" ? (now.shape ?? "polygon") : "whole image", made: { by: p.me ?? "", on: p.today }, state: "in use", why: version === 1 ? "The first model of it" : `Model ${m.n} in use, the one before it is kept` }; });
  const ids = new Set(own.map((t) => t.id));
  return { models: p.models.map((x) => (x.subject === m.subject ? { ...x, inUse: x.id === m.id } : x)), methods: [...p.methods.map((x) => (ids.has(x.trait) && x.state === "in use" ? { ...x, state: "earlier" as const } : x)), ...made] };
}
