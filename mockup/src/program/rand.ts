/** A number from 0 to 1 that is always the same for the same numbers. */
export function noise(a: number, b = 0, c = 0): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The same, spread about 0 as measurements are, mostly within 1. */
export const spread = (a: number, b = 0, c = 0): number =>
  (noise(a, b, c) + noise(b + 7, a, c + 1) + noise(c + 3, b, a + 5) - 1.5) * 1.35;

export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A run of such numbers, one after the other. */
export function seeded(seed: number): () => number {
  let i = 0;
  return () => noise(seed, (i += 1), 11);
}
