import { imageAt, imageId } from "./images";
import { index, methodNow } from "./look-up";
import { once } from "./memo";
import { drawnAs, shapesOn } from "./shapes";
import { labelsIn } from "./tally";
import type { Drawn, Labeling, Program, Trait } from "./types";

/** Labels of one subject that are partly boxes and partly polygons, and the two ways to train on them. */

/** The images of a labeling that still hold a box, among those completed. */
export const boxedIn = (p: Program, l: Labeling): number[] => once(p, `boxed/${l.id}`, () => {
  if (l.shape !== "box") return [];
  const c = index(p).capture.get(l.capture);
  const s = index(p).subject.get(l.subject);
  if (!c || !s) return [];
  return l.images.slice(0, l.completed).filter((i) => shapesOn(p, c, imageAt(p, c, i), s).labels.some((x) => drawnAs(x.at) === "box"));
});

/** The shape a labeling's labels have now: a labeling drawn as boxes is polygons once every box has become one. */
export const shapeNow = (p: Program, l: Labeling): Drawn => (l.shape === "box" && l.completed > 0 && !boxedIn(p, l).length ? "polygon" : l.shape);

/** How many items of a subject are boxes and how many polygons, on completed images. */
export function boxesAndPolygons(p: Program, subject: string): { boxes: number; polygons: number } {
  return once(p, `boxes and polygons/${subject}`, () => {
    let [boxes, polygons] = [0, 0];
    for (const l of p.labelings.filter((x) => x.subject === subject)) {
      if (l.shape === "polygon") { polygons += labelsIn(p, l).n; continue; }
      if (l.shape !== "box") continue;
      const c = index(p).capture.get(l.capture);
      const s = index(p).subject.get(subject);
      if (!c || !s) continue;
      for (const i of l.images.slice(0, l.completed)) for (const x of shapesOn(p, c, imageAt(p, c, i), s).labels) { if (drawnAs(x.at) === "box") boxes += 1; else if (drawnAs(x.at) === "polygon") polygons += 1; }
    }
    return { boxes, polygons };
  });
}

/** Whether a step of the trait's method, after the one that finds the items, measures from their polygons. */
export const measuresFromPolygon = (p: Program, t: Trait): boolean => { const m = methodNow(p, t.id); return !!m && m.shape === "polygon" && m.steps.slice(1).some((x) => /polygon/i.test(x)); };

/** The way offered first for a trait whose subject has both: Make polygons where its method measures from them, otherwise the one that changes fewer labels. */
export const wayFor = (p: Program, t: Trait): "Make polygons" | "Use boxes" => {
  if (measuresFromPolygon(p, t)) return "Make polygons";
  const { boxes, polygons } = boxesAndPolygons(p, t.subject ?? "");
  return boxes <= polygons ? "Make polygons" : "Use boxes";
};

/** The images of a subject that still hold a box, by capture. */
export const boxedImages = (p: Program, subject: string): { capture: string; images: number[] }[] =>
  p.labelings.filter((l) => l.subject === subject).map((l) => ({ capture: l.capture, images: boxedIn(p, l) })).filter((x) => x.images.length);

/** The ids of the images a proposal made inside boxes covers. */
export const imagesOfProposal = (p: Program, id: string): string[] => { const q = p.proposals.find((x) => x.id === id); return q ? q.images.map((i) => imageId(q.capture, i)) : []; };
