import type { Program } from "./types";

const kept = new WeakMap<Program, Map<string, unknown>>();

/** Work a thing out once for each state of the program. */
export function once<T>(p: Program, key: string, make: () => T): T {
  let own = kept.get(p);
  if (!own) kept.set(p, (own = new Map()));
  if (!own.has(key)) own.set(key, make());
  return own.get(key) as T;
}

/** A function of the program that is worked out once for each state of it. */
export const worked = <T>(key: string, make: (p: Program) => T) => (p: Program): T => once(p, key, () => make(p));
