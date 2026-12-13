import { changed, type Deed, keyOf, nameOf, type Program, type Ref, isHere } from "../program";
import { problemsOf, wordsOf } from "../states";
import { settled } from "./places";
import type { To } from "./here";
import { go, keep, useApp } from "./store";

/** Every change a person makes to the program: made once, shown everywhere, taken back and put on again. */

/** One change, as the parts of the program it wrote over and what it wrote. */
export interface Step { name: string; of: Ref | null; before: Partial<Program>; after: Partial<Program>; from: Program; to: Program; /** Where it was made. */ at: To }

/** Show a program in the place of the one on the screen, where a change of it was made. */
function show(program: Program, more: { past: Step[]; ahead: Step[] }, at?: To): void {
  useApp.setState(({ here }) => ({ program, here: settled(here, program), draft: null, ...more }));
  const { here } = useApp.getState();
  if (at && (at.page !== here.page || (at.of !== undefined && at.of !== here.of))) go(at);
  keep();
}
/** The parts of a program that a change touches, as they stand in that program. */
const partsOf = (p: Program, like: Partial<Program>): Partial<Program> => Object.fromEntries(Object.keys(like).map((key) => [key, p[key as keyof Program]]));

/** The problems a change made go away, as they were said. One cause stands for all it held up. */
function mended(from: Program, to: Program): Program["fixed"] {
  const still = new Set(problemsOf(to).map((s) => `${s.key} ${s.on ? keyOf(s.on) : ""}`));
  const gone = problemsOf(from).filter((s) => !still.has(`${s.key} ${s.on ? keyOf(s.on) : ""}`));
  const cause = gone.filter((s) => s.key === "Problem/one cause that holds up many things");
  return (cause.length ? cause : gone).slice(0, 4).map((s) => ({ text: `${s.on ? `${nameOf(from, s.on)}: ` : ""}${wordsOf(s)}`, on: from.today, of: s.on ?? { kind: "page", id: s.go?.page ?? "project/overview" } }));
}

/** Change the program and write it in History. Changes that share `joins` and come one after another are one line of History, with how many they were. */
export function act(what: string | ((n: number) => string), of: Ref | null, make: (p: Program) => Partial<Program>, joins?: string): void {
  const { program: from, past, here } = useApp.getState();
  const more = make(from);
  const [last, ...rest] = from.done;
  const goes = !!joins && last?.joins === joins && last.by === from.me;
  const n = goes ? (last.n ?? 1) + 1 : 1;
  const line: Deed = { id: goes ? last.id : `d${from.done.length + 1}`, on: from.today, by: from.me ?? "", what: typeof what === "string" ? what : what(n), of, joins, n };
  const after: Partial<Program> = { ...more, done: [line, ...(goes ? rest : from.done)] };
  const first = changed(from, after);
  const fixed = mended(from, first);
  const to = fixed.length ? changed(first, { fixed: [...fixed, ...from.fixed] }) : first;
  if (fixed.length) after.fixed = to.fixed;
  show(to, { past: [...past, { name: typeof what === "string" ? what : what(1), of, before: partsOf(from, after), after, from, to, at: { page: here.page, of: here.of, subject: here.subject } }], ahead: [] });
}
/** Put the parts a change wrote back as they were before it, or as it made them, and leave what went on in them since: by the clock, or by someone else. */
function over(p: Program, from: Partial<Program>, to: Partial<Program>): Partial<Program> {
  const rows = (x: unknown): [string, unknown][] | null => (x instanceof Map ? [...x] : Array.isArray(x) && x.every((y) => typeof y?.id === "string") ? x.map((y: { id: string }) => [y.id, y]) : null);
  return Object.fromEntries(Object.entries(to).map(([key, target]) => {
    const [now, was, next] = [p[key as keyof Program], from[key as keyof Program], target].map(rows);
    if (!now || !was || !next || p[key as keyof Program] === from[key as keyof Program]) return [key, target];
    const [had, then] = [new Map(was), new Map(now)];
    const kept = next.flatMap(([id, x]): [string, unknown][] => (had.get(id) !== x ? [[id, x]] : then.has(id) ? [[id, then.get(id)]] : []));
    const ids = new Set([...next.map(([id]) => id), ...had.keys()]);
    const since = now.filter(([id]) => !ids.has(id));
    const all = now[0] && since[0] === now[0] ? [...since, ...kept] : [...kept, ...since];
    return [key, target instanceof Map ? new Map(all) : all.map(([, x]) => x)];
  }));
}
/** A program with nothing left of the runs that were just taken back: no model of theirs, nothing it read, and no method that waits on it. */
function whole(p: Program, started: Program["runs"] = []): Program {
  const runs = new Set(p.runs.map((r) => r.id));
  const back = new Set(started.flatMap((r) => (runs.has(r.id) ? [] : [r.id])));
  const gone = new Set(p.models.filter((m) => m.run && back.has(m.run) && !p.evaluations.some((e) => p.methods.find((x) => x.id === e.method)?.model === m.id)).map((m) => m.id));
  if (!gone.size) return p;
  return changed(p, { models: p.models.filter((m) => !gone.has(m.id)), inferences: p.inferences.filter((x) => !gone.has(x.model)), methods: p.methods.map((m) => (m.model && gone.has(m.model) ? { ...m, model: null } : m)) });
}
/** A program without the messages about things that were there before and are no longer. */
function quiet(was: Program, p: Program): Program {
  const events = p.events.filter((e) => e.text.every((x) => typeof x === "string" || isHere(p, x) || !isHere(was, x)));
  return events.length === p.events.length ? p : changed(p, { events });
}
/** Take the last change back. What else has happened since stays. */
export function undo(): void {
  const { program, past, ahead } = useApp.getState();
  const step = past[past.length - 1];
  if (step) show(program === step.to ? step.from : quiet(program, whole(changed(program, over(program, step.after, step.before)), step.after.runs)), { past: past.slice(0, -1), ahead: [step, ...ahead] }, step.at);
}
/** Put on again the change that was last taken back. */
export function redo(): void {
  const { program, past, ahead } = useApp.getState();
  const [step, ...rest] = ahead;
  if (step) show(program === step.from ? step.to : changed(program, over(program, step.before, step.after)), { past: [...past, step], ahead: rest }, step.at);
}
/** Write over one thing of a list by its id. */
export const withOne = <T extends { id: string }>(all: T[], id: string, more: Partial<T>): T[] => all.map((x) => (x.id === id ? { ...x, ...more } : x));
