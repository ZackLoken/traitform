import { index } from "./look-up";
import type { Plant, Program, Ref } from "./types";
import { ref } from "./types";

/** Some plants of an orchard as a person picked them. */

/** Plot numbers as words that stay short: "3-40,55". */
export function runsOf(plots: number[]): string {
  const all = [...new Set(plots)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const n of all) { const last = runs[runs.length - 1]; if (last && last[1] === n - 1) last[1] = n; else runs.push([n, n]); }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(",");
}
/** The plots such words name, and nothing where they name none. */
export const plotsOf = (words: string): number[] => words.split(",").flatMap((x) => { const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(x); if (!m) return []; const [a, b] = [Number(m[1]), Number(m[2] ?? m[1])]; return Array.from({ length: Math.max(0, Math.min(b - a, 20000) + 1) }, (_, i) => a + i); });

/** The plants in hand on an orchard, as one thing. */
export const someOf = (orchard: string, plots: number[]): Ref => ref("picked", `${orchard}/${runsOf(plots)}`);
/** The plants a thing stands for: itself, or those of an accession, a family or an orchard, or those that were picked. */
export function plantsFor(p: Program, on: Ref | null): Plant[] {
  if (!on) return [];
  const at = index(p);
  if (on.kind === "plant") { const x = at.plant.get(on.id); return x ? [x] : []; }
  if (on.kind === "accession") return at.plantsOf.get(on.id) ?? [];
  if (on.kind === "family") return p.accessions.filter((a) => a.family === on.id).flatMap((a) => at.plantsOf.get(a.id) ?? []);
  if (on.kind === "orchard") return at.plantsIn.get(on.id) ?? [];
  if (on.kind !== "picked") return [];
  const [o, words] = on.id.split("/");
  const plots = new Set(plotsOf(words));
  return (at.plantsIn.get(o) ?? []).filter((x) => plots.has(x.plot) && x.state !== "replaced");
}
