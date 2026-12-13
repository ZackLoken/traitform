import { index } from "./look-up";
import { noise } from "./rand";
import { seed, truthOf } from "./seen";
import type { Orchard, Plant, Program } from "./types";

/** How a plant stands among its neighbors, which the field, the cloud and what is said of them all read. */

/** How far a plant's crown reaches from its trunk, in meters. */
export function crownOf(p: Program, x: Plant, o: Orchard): number {
  const t = p.traits.find((y) => y.kind === "height or volume" && y.crop === x.crop);
  const big = t ? Math.min(1.3, truthOf(p, t, x, Number(p.today.slice(0, 4))) / t.mean) : 1;
  return Math.min(...o.apart) * (0.34 + noise(seed(x.id), 2) * 0.2) * big;
}

/** The plant of the same row whose crown a plant's own meets, where there is one. */
export function touching(p: Program, x: Plant): Plant | undefined {
  const o = index(p).orchard.get(x.orchard);
  return o && index(p).plantsIn.get(o.id)?.find((y) => y.row === x.row && Math.abs(y.col - x.col) === 1 && y.nth === 1 && y.state === "alive" && crownOf(p, x, o) + crownOf(p, y, o) >= o.apart[0]);
}

/** How many points of a cloud lie on a plant. */
export const pointsOn = (id: string): number => 8400 + (seed(id) % 6200);
