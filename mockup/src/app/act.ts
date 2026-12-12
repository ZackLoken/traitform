import { changed, type Deed, type Program, type Ref } from "../program";
import { settled } from "./places";
import { keep, useApp } from "./store";

/** Every change a person makes to the program: made once, shown everywhere, taken back and put on again. */

/** One change, as the parts of the program it wrote over and what it wrote. */
export interface Step { name: string; of: Ref | null; before: Partial<Program>; after: Partial<Program>; from: Program; to: Program }

/** Show a program in the place of the one on the screen. */
function show(program: Program, more: { past: Step[]; ahead: Step[] }): void {
  useApp.setState(({ here }) => ({ program, here: settled(here, program), ...more }));
  keep();
}
const partsOf = (p: Program, like: Partial<Program>): Partial<Program> => Object.fromEntries(Object.keys(like).map((key) => [key, p[key as keyof Program]]));

/** Change the program and write it in History. Changes that share `joins` and come one after another are one line of History, with how many they were. */
export function act(what: string | ((n: number) => string), of: Ref | null, make: (p: Program) => Partial<Program>, joins?: string): void {
  const { program: from, past } = useApp.getState();
  const more = make(from);
  const [last, ...rest] = from.done;
  const goes = !!joins && last?.joins === joins && last.by === from.me;
  const n = goes ? (last.n ?? 1) + 1 : 1;
  const line: Deed = { id: goes ? last.id : `d${from.done.length + 1}`, on: from.today, by: from.me ?? "", what: typeof what === "string" ? what : what(n), of, joins, n };
  const after = { ...more, done: [line, ...(goes ? rest : from.done)] };
  const to = changed(from, after);
  show(to, { past: [...past, { name: typeof what === "string" ? what : what(1), of, before: partsOf(from, after), after, from, to }], ahead: [] });
}
/** Take the last change back. What else has happened since stays. */
export function undo(): void {
  const { program, past, ahead } = useApp.getState();
  const step = past[past.length - 1];
  if (step) show(program === step.to ? step.from : changed(program, step.before), { past: past.slice(0, -1), ahead: [step, ...ahead] });
}
/** Put on again the change that was last taken back. */
export function redo(): void {
  const { program, past, ahead } = useApp.getState();
  const [step, ...rest] = ahead;
  if (step) show(program === step.from ? step.to : changed(program, step.after), { past: [...past, step], ahead: rest });
}
/** Write over one thing of a list by its id. */
export const withOne = <T extends { id: string }>(all: T[], id: string, more: Partial<T>): T[] => all.map((x) => (x.id === id ? { ...x, ...more } : x));
