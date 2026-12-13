/** How a run's images split into training, validation and holdout. */
import { imageId, plantsOn } from "./images";
import { cropOn, index, showing } from "./look-up";
import { once } from "./memo";
import { noise, seedOf } from "./rand";
import type { Plant, Program, Run, Side } from "./types";

export const SIDES: Side[] = ["Training", "Validation", "Holdout"];
/** What stays together on one side of a split. */
export type SplitBy = "accession" | "plant" | "orchard" | "area";
/** The images a run may learn from beside those that people completed: the agent's that nobody reviewed, those not completed, and those a model read. */
export const ALSO = ["agent", "open", "found"] as const;
export type Also = (typeof ALSO)[number];
/** What a run learns from: labelings, how many images of each were completed then, what stays together, and what else it takes in. */
export interface Learns { labelings: string[]; took?: number[]; by: SplitBy; also: Also[]; skip?: string[] }
/** What a run learns from, as it was started. */
export const learnsOf = (r: Run): Learns => ({ labelings: r.labelings, took: r.took, skip: r.skipped, by: (r.chose.split as SplitBy) ?? "accession", also: ALSO.filter((x) => r.chose.data?.split(",").includes(x)) });

/** The side of a split a plant is on. Every plant of an accession, on all its dates, stands on one side, unless plants or orchards are what is kept together. */
export function sideOf(p: Program, subject: string, plant: Plant, by: SplitBy = "accession"): Side {
  if (by === "orchard" && lastOrchard(p, subject) === plant.orchard) return "Holdout";
  const at = noise(seedOf(by === "accession" || by === "area" ? (plant.accession ?? plant.id) : plant.id), seedOf(subject), 21);
  return by === "orchard" ? (at < 0.8 ? "Training" : "Validation") : at < 0.68 ? "Training" : at < 0.84 ? "Validation" : "Holdout";
}
/** The orchard that is held out whole, where a subject is labeled in several. */
const lastOrchard = (p: Program, subject: string): string | undefined => once(p, `last orchard/${subject}`, () => { const all = [...new Set(p.labelings.filter((l) => l.subject === subject).flatMap((l) => index(p).capture.get(l.capture)?.orchard ?? []))].sort(); return all.length > 1 ? all[all.length - 1] : undefined; });

/** The side of each area of an orthomosaic, in turn, so that neighbors in one area stay together and the same ground is on one side on every date. */
const AREAS: Side[] = ["Training", "Training", "Validation", "Training", "Training", "Holdout"];
/** How many of every ten images a model read are taken in where its findings are learned from. */
const FOUND = 10;
/** The side of each image a run learns from or is judged on. An image nobody reviewed or completed only ever teaches, and one whose plant is held out is left out. */
export function sidesOf(p: Program, { labelings, took, by, also, skip }: Learns): Map<string, Side> {
  return once(p, `sides/${labelings.join()}/${took?.join() ?? ""}/${by}/${also.join()}/${skip?.length ?? 0}`, () => {
    const { capture, plant } = index(p);
    const sides = new Map<string, Side>();
    const put = (of: string, subject: string, i: number, sure: boolean) => {
      const c = capture.get(of);
      const on = c && plant.get(plantsOn(c, i)[0]);
      if (!c || !on || skip?.includes(imageId(c.id, i))) return;
      const side = c.within ? AREAS[i % AREAS.length] : sideOf(p, subject, on, by);
      if (sure || side === "Training") sides.set(imageId(c.id, i), side);
    };
    labelings.forEach((id, k) => {
      const l = p.labelings.find((x) => x.id === id);
      l?.images.forEach((i, at) => {
        const [agents, open] = [l.byAgent.includes(i), at >= (took?.[k] ?? l.completed)];
        if ((!agents || also.includes("agent")) && (!open || also.includes("open"))) put(l.capture, l.subject, i, !agents && !open);
      });
    });
    const s = also.includes("found") && index(p).subject.get(p.labelings.find((l) => l.id === labelings[0])?.subject ?? "");
    if (s) for (const c of showing(p, s).filter((x) => cropOn(p, x) === s.crop)) for (let i = 4; i < c.count; i += FOUND * 5) if (!sides.has(imageId(c.id, i))) put(c.id, s.id, i, false);
    return sides;
  });
}

/** How many images go to each side. */
export function countSides(sides: Map<string, Side>): Record<Side, number> {
  const n: Record<Side, number> = { Training: 0, Validation: 0, Holdout: 0 };
  for (const side of sides.values()) n[side] += 1;
  return n;
}
