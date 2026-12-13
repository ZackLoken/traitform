/** What a model got wrong on the images people labeled. */
import { imageAt, imageId, whereOf } from "./images";
import { index } from "./look-up";
import { once } from "./memo";
import { isJudged } from "./results";
import { foundOn, toldOn } from "./seen";
import { learnsOf, sidesOf } from "./split";
import type { Model, Program, Side, Subject } from "./types";

/** An image people labeled, with what a model got wrong on it. `seen` says whether that may be shown: never of the holdout before the model has been evaluated, and an image it learned from says nothing. */
export interface Wrong { id: string; missed: number; turned: number; n: number; side: Side; seen: boolean }
/** The images people labeled with what a model got wrong on each, the worst first. */
export function wrongOf(p: Program, m: Model): Wrong[] {
  return once(p, `wrong/${m.id}`, () => {
    const s = index(p).subject.get(m.subject) as Subject;
    const r = index(p).run.get(m.run ?? "");
    const judged = isJudged(p, m.id);
    return [...sidesOf(p, r ? learnsOf(r) : { labelings: p.labelings.filter((l) => l.subject === m.subject).map((l) => l.id), by: "accession", also: [] })].flatMap(([id, side]): Wrong[] => {
      const [of, i] = whereOf(id);
      const c = index(p).capture.get(of);
      if (!c || id !== imageId(of, i)) return [];
      const image = imageAt(p, c, i);
      const got = foundOn(p, c, image, s, m);
      return [{ id, side, n: toldOn(p, c, image, s).n, missed: got.missed, turned: got.turned, seen: side === "Validation" || (side === "Holdout" && judged) }];
    }).sort((a, b) => b.missed + b.turned - a.missed - a.turned || a.n - b.n);
  });
}
/** The share of what is on some images that a model got right. */
export const rightOn = (all: Wrong[]): number => { const n = all.reduce((k, x) => k + x.n, 0); return n ? 1 - all.reduce((k, x) => k + x.missed + x.turned, 0) / n : 0; };
