import { imageId, plantsOn } from "./images";
import { index } from "./look-up";
import { once } from "./memo";
import { noise, seedOf } from "./rand";
import type { Labeling, Plant, Program, Side } from "./types";

export const SIDES: Side[] = ["Train", "Val", "Holdout"];

/** The side of a split a plant is on. Every plant of an accession, on all its dates, stands on one side. */
export function sideOf(subject: string, plant: Plant): Side {
  const at = noise(seedOf(plant.accession ?? plant.id), seedOf(subject), 21);
  return at < 0.68 ? "Train" : at < 0.84 ? "Val" : "Holdout";
}

/** The side of each area of an orthomosaic, in turn, so that neighbors in one area stay together and the same ground is on one side on every date. */
const AREAS: Side[] = ["Train", "Train", "Val", "Train", "Train", "Holdout"];
/** The side of each image some labelings would teach from. An image with a label nobody reviewed is left out,
 *  and so is one that is not completed. */
export function sidesOf(p: Program, labelings: Labeling[]): Map<string, Side> {
  return once(p, `sides/${labelings.map((l) => l.id).join()}`, () => {
    void p.labelings;
    const { capture, plant } = index(p);
    const sides = new Map<string, Side>();
    for (const l of labelings) {
      const c = capture.get(l.capture);
      if (!c) continue;
      for (const i of l.images.slice(0, l.completed)) {
        if (l.byAgent.includes(i)) continue;
        const on = plant.get(plantsOn(c, i)[0]);
        if (on) sides.set(imageId(c.id, i), c.within ? AREAS[i % AREAS.length] : sideOf(l.subject, on));
      }
    }
    return sides;
  });
}

export function countSides(sides: Map<string, Side>): Record<Side, number> {
  const n: Record<Side, number> = { Train: 0, Val: 0, Holdout: 0 };
  for (const side of sides.values()) n[side] += 1;
  return n;
}
