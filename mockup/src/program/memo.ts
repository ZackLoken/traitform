/** What is worked out from a program is kept beside it, with the parts of the program it was read from, so that a change lets go only of what rests on what changed. */
import type { Edited, Program } from "./types";

/** A value worked out from a program, with the parts of the program it read. */
interface Kept { value: unknown; read: Set<string> }
const kept = new WeakMap<Program, Map<string, Kept>>();
const reading: Set<string>[] = [];

/** A program whose parts say when they are read. */
export function watched(from: Program): Program {
  const p = {} as Program;
  for (const key of Object.keys(from) as (keyof Program)[]) Object.defineProperty(p, key, { enumerable: true, get: () => { reading[reading.length - 1]?.add(key); return from[key]; } });
  plain.set(p, from);
  kept.set(p, new Map());
  return p;
}
const plain = new WeakMap<Program, Program>();

/** What people changed of a subject on one image. Only what rests on this image is let go of when it changes. */
export function editedOn(p: Program, image: string, subject: string): Edited | undefined {
  const key = `${image}/${subject}`;
  reading[reading.length - 1]?.add(`edited ${key}`);
  return (plain.get(p) ?? p).edited.get(key);
}

/** The program after a change, keeping what was worked out from the parts that stayed as they were. */
export function changed(p: Program, more: Partial<Program>): Program {
  const was = plain.get(p) ?? p;
  const next = watched({ ...was, ...more });
  const parts = new Set<string>((Object.keys(more) as (keyof Program)[]).filter((key) => more[key] !== was[key]));
  if (more.edited) for (const key of new Set([...was.edited.keys(), ...more.edited.keys()])) if (was.edited.get(key) !== more.edited.get(key)) parts.add(`edited ${key}`);
  const own = kept.get(next) as Map<string, Kept>;
  for (const [key, x] of kept.get(p) ?? []) if (![...parts].some((part) => x.read.has(part))) own.set(key, x);
  return next;
}

/** The same program with nothing worked out from it yet. */
export const afresh = (p: Program): Program => watched(plain.get(p) ?? p);

/** Work a thing out once for each state of the program. */
export function once<T>(p: Program, key: string, make: () => T): T {
  let own = kept.get(p);
  if (!own) kept.set(p, (own = new Map()));
  let x = own.get(key);
  if (!x) {
    const read = new Set<string>();
    reading.push(read);
    try { x = { value: make(), read }; } finally { reading.pop(); }
    own.set(key, x);
  }
  const outer = reading[reading.length - 1];
  if (outer) for (const part of x.read) outer.add(part);
  return x.value as T;
}

/** A function of the program that is worked out once for each state of it. */
export const worked = <T>(key: string, make: (p: Program) => T) => (p: Program): T => once(p, key, () => make(p));
