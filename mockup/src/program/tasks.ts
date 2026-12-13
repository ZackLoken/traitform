import { index } from "./look-up";
import { once } from "./memo";
import type { Drawn, Labeling, Method, Program, Subject, Task, Trait } from "./types";

/** What shape labels have, and what a model can be taught from them. */

export const SHAPES: { id: Drawn; one: string; many: string }[] = [
  { id: "box", one: "box", many: "boxes" }, { id: "polygon", one: "outline", many: "outlines" }, { id: "point", one: "point", many: "points" }, { id: "whole image", one: "whole image", many: "whole images" },
];
export const manyOf = (x: Drawn): string => SHAPES.find((y) => y.id === x)?.many ?? "";
/** What each task learns from, what it gives, and the model it is done with first. */
export const TASKS: Record<Task, { from: Drawn[]; gives: string; model: string }> = {
  detection: { from: ["box", "polygon", "point"], gives: "Finds each one and boxes it", model: "Faster R-CNN, ResNet-50" },
  segmentation: { from: ["polygon"], gives: "Finds each one and outlines it", model: "Mask R-CNN, ResNet-50" },
  classification: { from: ["whole image"], gives: "Gives an image one of its names", model: "ResNet-50" },
  ordinal: { from: ["whole image"], gives: "Gives an image one of its levels, which have an order", model: "ResNet-50" },
  regression: { from: ["whole image"], gives: "Gives an image a number", model: "ResNet-50" },
};
export const EVERY_TASK = Object.keys(TASKS) as Task[];
/** Whether a task finds shapes on an image, which can be tiled and have a confidence. */
export const finds = (x: Task): boolean => x === "detection" || x === "segmentation";
/** The task that teaches a trait best from labels of one shape. */
export const taskOf = (shape: Drawn, kind?: Trait["kind"]): Task =>
  shape === "polygon" ? "segmentation" : shape !== "whole image" ? "detection" : kind === "rating" ? "ordinal" : kind === "category" || kind === "presence" || !kind ? "classification" : "regression";

/** The shape a subject is labeled in: what the method in use asks for, or else what its labels have. */
export const shapeOf = (p: Program, s: Subject): Drawn => once(p, `shape/${s.id}`, () => {
  const own = p.methods.filter((m: Method) => m.shape && index(p).trait.get(m.trait)?.subject === s.id);
  return (own.find((m) => m.state === "in use") ?? own.find((m) => m.state === "proposed"))?.shape ?? p.labelings.find((l: Labeling) => l.subject === s.id)?.shape ?? "box";
});
export const isWhole = (p: Program, s: Subject): boolean => shapeOf(p, s) === "whole image";
