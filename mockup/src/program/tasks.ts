import { index } from "./look-up";
import { once } from "./memo";
import type { Drawn, Labeling, Method, Program, Subject, Task, Trait } from "./types";

/** What shape labels have, and what a model can be taught from them. */

export const SHAPES: { id: Drawn; one: string; many: string }[] = [
  { id: "box", one: "box", many: "boxes" }, { id: "polygon", one: "polygon", many: "polygons" }, { id: "point", one: "point", many: "points" }, { id: "whole image", one: "whole image", many: "whole images" },
];
/** The plural of a shape's name. */
export const manyOf = (x: Drawn): string => SHAPES.find((y) => y.id === x)?.many ?? "";
const WHOLE = { from: ["whole image"] as Drawn[], needs: "a value for the whole image", teaches: "a value for the whole image", models: ["ResNet-50", "EfficientNet-B2"] };
/** What a run's score is of, for each task. */
export const MEASURE: Record<Task, string> = { detection: "mAP at IoU 0.5", segmentation: "mask mAP at IoU 0.5", keypoints: "OKS", classification: "accuracy", ordinal: "accuracy within one level", regression: "R²" };
/** What each task learns from, what its labels have to show, what it gives, and the models it is done with, the usual one first. */
export const TASKS: Record<Task, { from: Drawn[]; needs: string; teaches: string; gives: string; models: string[] }> = {
  detection: { from: ["box", "polygon"], needs: "boxes or polygons", teaches: "boxes", gives: "A box and a class for each item", models: ["Faster R-CNN, ResNet-50", "RetinaNet, ResNet-50"] },
  segmentation: { from: ["polygon"], needs: "polygons", teaches: "polygons", gives: "A mask and a class for each item, as a polygon", models: ["Mask R-CNN, ResNet-50", "Mask R-CNN, ResNet-101"] },
  keypoints: { from: ["point"], needs: "keypoints", teaches: "keypoints", gives: "Keypoints on each item", models: ["Keypoint R-CNN, ResNet-50", "HRNet-W32"] },
  classification: { ...WHOLE, gives: "One class for the whole image" },
  ordinal: { ...WHOLE, gives: "One level for the whole image" },
  regression: { ...WHOLE, gives: "One measurement for the whole image" },
};
export const EVERY_TASK = Object.keys(TASKS) as Task[];
/** Whether a task finds shapes on an image, which can be tiled and have a confidence. */
export const finds = (x: Task): boolean => !TASKS[x].from.includes("whole image");
/** The task that teaches a trait best from labels of one shape. */
export const taskOf = (shape: Drawn, kind?: Trait["kind"]): Task =>
  shape === "polygon" ? "segmentation" : shape === "point" ? "keypoints" : shape === "box" ? "detection" : kind === "rating" ? "ordinal" : kind === "category" || kind === "presence" || !kind ? "classification" : "regression";

/** The shape a subject is labeled in: what the method in use asks for, or else what its labels have. */
export const shapeOf = (p: Program, s: Subject): Drawn => once(p, `shape/${s.id}`, () => {
  const own = p.methods.filter((m: Method) => m.shape && index(p).trait.get(m.trait)?.subject === s.id);
  return (own.find((m) => m.state === "in use") ?? own.find((m) => m.state === "proposed"))?.shape ?? p.labelings.find((l: Labeling) => l.subject === s.id)?.shape ?? "box";
});
/** Whether a subject is labeled on the whole image. */
export const isWhole = (p: Program, s: Subject): boolean => shapeOf(p, s) === "whole image";
