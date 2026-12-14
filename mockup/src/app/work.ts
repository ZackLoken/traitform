import { create } from "zustand";

import { act, withOne } from "./act";
import { pass } from "./agent";
import type { To } from "./here";
import { go, turn, useApp } from "./store";
import { type Chosen, choicesFor, readChoicesFor, readKey, type Evaluation, index, isSweeping, judge, leadTrait, madeOf, methodMade, methodNow, overnight, type Program, readOf, ref, type Run, spansOf, staleOf, startedRun, type Sweep, tick, VARIED, withModel, standingOf, readFor } from "../program";

/** What people do with training runs, models, inference runs and evaluations, and the clock those go by. */

/** Push the clock on by some minutes, or to the next morning. */
export const later = (minutes: number): void => pass((p) => tick(p, minutes));
/** Go on to the next day. */
export const nextDay = (): void => pass(overnight);

/** The first free id with these letters. */
const free = (all: { id: string }[], letters: string): string => { let n = all.length + 1; while (all.some((x) => x.id === `${letters}${n}`)) n += 1; return `${letters}${n}`; };

/** Choose a parameter of an inference run on a model, or take what is suggested again. */
/** What a person answered of a parameter the agent proposed, in version 5, by the page, what it is of and the parameter: approved, or returned with a note. */
export const useAnswered = create<Record<string, { approved?: boolean; note?: string }>>(() => ({}));
/** The key a proposed parameter is answered under. */
export const answerKey = (page: string, of: string | undefined, id: string): string => `${page}/${of ?? ""}/${id}`;

export function chooseRead(model: string, id: string, value: string | null): void {
  const p0 = useApp.getState().program;
  const m = index(p0).model.get(model);
  const c = m && readChoicesFor(p0, m).find((x) => x.id === id);
  if (!m || !c) return;
  const key = readKey(model);
  act(`Changed ${c.name} from ${c.value} to ${value === null ? c.was : (c.ways.find((x) => x.id === value)?.name ?? `${value}${c.unit ? ` ${c.unit}` : ""}`)}, of`, ref("model", model), (p) => {
    const own: Chosen = { ...p.drafts.get(key), [id]: value ?? "" };
    if (value === null || value === c.given) delete own[id];
    const drafts = new Map(p.drafts).set(key, own);
    if (!Object.keys(own).length) drafts.delete(key);
    return { drafts };
  }, `draft ${key}`);
}
/** Take what is suggested again for every choice of an inference run on a model. */
export const chooseAllRead = (model: string): void => act("Reset the inference parameters of", ref("model", model), (p) => { const drafts = new Map(p.drafts); drafts.delete(readKey(model)); return { drafts }; });
/** Choose a parameter of the next run of a subject, or take what is suggested again. */
export function choose(subject: string, id: string, value: string | null): void {
  const c = choicesFor(useApp.getState().program, subject).find((x) => x.id === id);
  const said = c ? `${c.name} from ${c.value} to ${value === null ? c.was : (c.ways.find((x) => x.id === value)?.name ?? `${value}${c.unit ? ` ${c.unit}` : ""}`)}` : "a training parameter";
  act((n) => (n > 1 ? `Changed ${n} training parameters, the last ${said}, of` : `Changed ${said}, of`), ref("subject", subject), (p) => {
    const given = choicesFor(p, subject).find((c) => c.id === id)?.given;
    const own: Chosen = { ...p.drafts.get(subject), [id]: value ?? "" };
    if (value === null || value === given) delete own[id];
    if (id === "task") { delete own.architecture; delete own.data; delete own.start; }
    if (id === "like") { delete own.data; delete own.split; }
    const drafts = new Map(p.drafts).set(subject, own);
    if (!Object.keys(own).length) drafts.delete(subject);
    return { drafts };
  }, `draft ${subject}`);
}
/** Take what is suggested again for every choice of the next training run of a subject. */
export const chooseAll = (subject: string): void => act("Reset the training parameters of", ref("subject", subject), (p) => { const drafts = new Map(p.drafts); drafts.delete(subject); return { drafts }; });

/** Start a training run of a subject on its choices, and open it. */
export function startTraining(p: Program, subject: string): void {
  const run = startedRun(p, subject);
  act("Started training:", ref("run", run.id), (q) => { const drafts = new Map(q.drafts); drafts.delete(subject); return { runs: [...q.runs, run], drafts }; });
  go({ page: "training/run", of: run.id });
}
/** Whether a run is running. */
const isOn = (r: Run): boolean => r.state === "running";
/** What goes on that Stop would stop: the thing in hand, the one the page is of, or the one there is. */
export function goingOn(p: Program, ids: (string | undefined)[], page: string) {
  const all = page.startsWith("inference") ? p.inferences.filter((x) => x.state === "running") : [...p.runs.filter(isOn), ...p.sweeps.filter(isSweeping)];
  return ids.flatMap((id) => all.find((x) => x.id === id) ?? [])[0] ?? (page === "training/new" || all.length === 1 ? all[0] : undefined);
}
/** Stop an inference run, a training run or a sweep. */
export function stopIt(p: Program, id: string): void {
  if (index(p).inference.get(id)) act("Stopped", ref("inference", id), (q) => ({ inferences: withOne(q.inferences, id, { state: "interrupted" }) }));
  else if (index(p).run.get(id)) act("Stopped", ref("run", id), (q) => ({ runs: withOne(q.runs, id, { state: "stopping", stopped: q.me ?? "" }) }));
  else act("Stopped", ref("sweep", id), (q) => ({ sweeps: q.sweeps.map((w): Sweep => (w.id === id ? { ...w, of: w.trials.length, left: [] } : w)) }));
}
/** What Resume would go on with: a run or an inference run that was interrupted. */
export const heldUp = (p: Program, ids: (string | undefined)[], page: string) => { const all = page.startsWith("inference") ? p.inferences.filter((x) => x.state === "interrupted") : p.runs.filter((x) => x.state === "interrupted"); return ids.flatMap((id) => all.find((x) => x.id === id) ?? [])[0] ?? (all.length === 1 ? all[0] : undefined); };
/** Resume a training run or an inference run. */
export function resume(p: Program, id: string): void {
  if (index(p).run.get(id)) act("Resumed", ref("run", id), (q) => ({ runs: withOne(q.runs, id, { state: "running", why: undefined }) }));
  else act("Resumed", ref("inference", id), (q) => ({ inferences: withOne(q.inferences, id, { state: "running" }) }));
}
/** The runs that failed or left nothing. */
export const empties = (p: Program): Run[] => p.runs.filter((r) => ["failed", "canceled"].includes(r.state) && !r.model);
/** Delete the run in hand where it left nothing, or every one that did. */
export function clearRuns(p: Program, ids: (string | undefined)[]): void {
  const all = empties(p);
  const own = all.filter((r) => ids.includes(r.id));
  const gone = new Set((own.length ? own : all).map((r) => r.id));
  act(gone.size > 1 ? `Deleted ${gone.size} empty runs, one of them` : "Deleted", ref("run", [...gone][0]), (q) => ({ runs: q.runs.filter((r) => !gone.has(r.id)) }));
}

/** Start a sweep of one parameter of a subject over a number of values. */
export function startSweep(subject: string, over: string, of: number): void {
  const { best: _, name, unit, from } = VARIED[over];
  let id = "";
  act("Started a sweep of", ref("subject", subject), (p) => {
    const n = Math.max(0, ...p.sweeps.filter((w) => w.subject === subject).map((w) => w.n)) + 1;
    id = `w-${subject}-${n}`;
    const tried = p.sweeps.filter((w) => w.subject === subject && w.over === name).flatMap((w) => w.trials.map((t) => t.value));
    return { sweeps: [...p.sweeps, { id, n, subject, trait: leadTrait(p, subject)?.id ?? "", over: name, unit, by: p.me ?? "", on: p.today, of, trials: [], left: [...from.filter((x) => !tried.includes(x)), ...from.filter((x) => tried.includes(x))].slice(0, of) }] };
  });
  go({ page: "training/run", of: id });
}

/** Measure with a model from here on: a new version of the method of every trait it is for. */
export function putToUse(id: string): void {
  act("Now in use:", ref("model", id), (p) => { const m = index(p).model.get(id); return m ? withModel(p, m) : {}; });
}

/** Read some captures with a model, from the first image of each it has not read. */
export function startReading(p: Program, model: string, captures: string[]): void {
  const m = index(p).model.get(model);
  const had = readOf(p, model);
  const left = captures.filter((id) => (index(p).capture.get(id)?.count ?? 0) > (had.get(id) ?? 0));
  if (!m || !left.length) return;
  const skip = Object.fromEntries(left.flatMap((c) => (had.get(c) ? [[c, had.get(c) as number]] : [])));
  const of = spansOf(p, { captures: left, done: Infinity, skip }).reduce((n, s) => n + s.to - s.from, 0);
  const id = free(p.inferences, "x");
  act("Started inference:", ref("model", model), (q) => ({ inferences: [...q.inferences.map((x) => (x.model === model ? { ...x, added: 0 } : x)), { id, model, trait: m.trait, captures: left, skip, by: q.me ?? "", on: q.today, done: 0, of, state: "running", added: 0 }] }));
  go({ page: "inference/runs", of: id });
}

/** The traits whose results are behind what they were made from, or were never worked out of what was read: the one asked for, or every one. */
export const waitsFor = (p: Program, id: string): boolean => { const t = index(p).trait.get(id); return !!staleOf(p, id) || (!!t && !p.made.has(id) && readFor(p, t, methodNow(p, id)).size > 0); };
/** Why the numbers of a trait cannot be worked out again yet: the model in use has read none of its images. */
export const unread = (p: Program, id: string) => { const t = index(p).trait.get(id); const own = [id, ...(t?.of ?? [])].flatMap((x) => { const m = methodNow(p, x)?.model; return m && !readOf(p, m).size ? (index(p).model.get(m) ?? []) : []; }); return own[0]; };
/** The results of these traits, and of the traits they are made of, worked out again. */
export const remade = (p: Program, ids: string[]): Partial<Program> => ({ made: madeOf(p, ids.flatMap((id) => [id, ...(index(p).trait.get(id)?.of ?? [])])) });

/** Judge the method of a trait that is in use, on a year, against a table or the labels of people. */
export function startEvaluation(p: Program, x: { trait: string; year: number; against: string; allowed?: number }): void {
  const m = methodNow(p, x.trait);
  if (!m) return;
  const id = free(p.evaluations, "v");
  act("Evaluated", ref("trait", x.trait), (q) => {
    const traits = x.allowed ? withOne(q.traits, x.trait, { allowed: x.allowed }) : q.traits;
    const made: Evaluation = { id, on: q.today, by: q.me ?? "", ...judge({ ...q, traits }, { trait: x.trait, method: m.id, year: x.year, orchards: [], against: x.against }) };
    return { evaluations: [...q.evaluations, made], traits };
  });
  go({ page: "results/evaluation", of: id });
}
/** The trait an evaluation would be of, from the thing in hand or the page. One worked out from others is judged by the first of them that is not validated. */
export function judgedTrait(p: Program, ids: (string | undefined)[]): string | undefined {
  for (const id of ids) {
    const e = p.evaluations.find((x) => x.id === id);
    const m = index(p).model.get(id ?? "") ?? index(p).model.get(index(p).method.get(id ?? "")?.model ?? "");
    const t = e?.trait ?? (index(p).trait.has(id ?? "") ? id : undefined) ?? (m && (p.traits.find((x) => methodNow(p, x.id)?.model === m.id)?.id ?? m.trait)) ?? p.exports.find((x) => x.id === id)?.of.id;
    if (t) return methodNow(p, t)?.how === "traits" ? (index(p).trait.get(t)?.of.find((x) => standingOf(p, x).state !== "validated") ?? t) : t;
  }
  return p.traits.find((t) => methodNow(p, t.id)?.model && staleOf(p, t.id) === null)?.id;
}

/** Line up the images most like one, so that more of what it shows gets labeled. */
export function findSimilar(p: Program, model: string, image: string): void {
  const m = index(p).model.get(model);
  if (!m) return;
  act("Similar images to", ref("image", image), () => ({ queue: { subject: m.subject, model: m.id, on: p.today, like: image } }));
  go({ page: "annotate/queue", filter: ["kind:Similar"] });
}
/** Open the errors of the model a run, a model, an evaluation or a trait in hand rests on. */
export const analyze = (p: Program, ids: (string | undefined)[], here: To): void => {
  const id = ids.flatMap((x) => index(p).model.get(x ?? "")?.id ?? index(p).method.get(p.evaluations.find((e) => e.id === x)?.method ?? "")?.model ?? [])[0] ?? methodMade(p, judgedTrait(p, ids) ?? "")?.model;
  if (!id) return;
  if (here.page === "training/model" && here.of === id) turn({ at: here.at === "errors" ? undefined : "errors", by: undefined }); else go({ page: "training/model", of: id, at: "errors" });
};

