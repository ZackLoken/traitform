import { changed, type Deed, keyOf, nameOf, type Program, type Ref } from "../program";
import { problemsOf, wordsOf } from "../states";
import { settled } from "./places";
import type { To } from "./here";
import { go, keep, useApp } from "./store";

/** Every change a person makes to the program: made once, shown everywhere, taken back and put on again. */

/** One change, as the parts of the program it wrote over and what it wrote. */
export interface Step { name: string; of: Ref | null; before: Partial<Program>; after: Partial<Program>; from: Program; to: Program; /** The image it was made on. */ image?: To }

/** Show a program in the place of the one on the screen, at the image a change of it was made on. */
function show(program: Program, more: { past: Step[]; ahead: Step[] }, image?: To): void {
  useApp.setState(({ here }) => ({ program, here: settled(here, program), draft: null, ...more }));
  const { here } = useApp.getState();
  if (image && image.page === here.page && image.of !== here.of) go(image);
  keep();
}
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
  show(to, { past: [...past, { name: typeof what === "string" ? what : what(1), of, before: partsOf(from, after), after, from, to, image: here.page === "annotate/image" ? { page: here.page, of: here.of, subject: here.subject } : undefined }], ahead: [] });
}
/** Take the last change back. What else has happened since stays. */
export function undo(): void {
  const { program, past, ahead } = useApp.getState();
  const step = past[past.length - 1];
  if (step) show(program === step.to ? step.from : changed(program, step.before), { past: past.slice(0, -1), ahead: [step, ...ahead] }, step.image);
}
/** Put on again the change that was last taken back. */
export function redo(): void {
  const { program, past, ahead } = useApp.getState();
  const [step, ...rest] = ahead;
  if (step) show(program === step.from ? step.to : changed(program, step.after), { past: [...past, step], ahead: rest }, step.image);
}
/** Write over one thing of a list by its id. */
export const withOne = <T extends { id: string }>(all: T[], id: string, more: Partial<T>): T[] => all.map((x) => (x.id === id ? { ...x, ...more } : x));
