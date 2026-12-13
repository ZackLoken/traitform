import type { Point, Shape, Drawn } from "../program";

/** What the canvas remembers, and what a hand is in the middle of on it. */

export type Tool = "Select" | "Pan" | "Box" | "Polygon" | "Point" | "Freehand" | "Cut" | "Add vertex" | "Remove vertex" | "Set scale" | "Move top" | "Move ground" | "Classify points";
/** What a hand is in the middle of, before it is a change. */
export type Draft =
  | { kind: "box"; a: Point; b: Point } | { kind: "line"; a: Point; b: Point; done?: boolean } | { kind: "free"; points: Point[] }
  | { kind: "polygon"; points: Point[]; to: Point } | { kind: "shape"; id: string; at: Shape["at"] } | { kind: "areas"; cuts: number[] };
/** What the canvas remembers from one image to the next. */
export interface Canvas {
  tool: Tool; snap: boolean;
  /** A shape other than its method's that a subject is being labeled in. */
  as: { subject: string; shape: Drawn } | null;
  /** Labels picked beside the item in hand. */
  also: string[];
  /** Layers and values that are not drawn, layers added to an image's own, and layers taken out of them. */
  off: string[]; added: string[]; out: string[];
  /** The least confidence a prediction is drawn with. */
  /** The lowest confidence of a prediction shown, where a person moved it from the method's threshold. */
  sure: number | null;
  /** What the strip steps through: one named filter, or everything. */
  only: string | null;
  /** The proposal or prediction that is being changed before it is accepted. */
  editing: string | null;
  /** The value the next shape of a subject gets. */
  next: Record<string, string>;
  /** Whether one person's answer is taken for every image two people still differ on. */
  all: boolean;
  /** What the points in the next box of a cloud are. */
  kind: number;
  /** Whether the next keypoint marked is occluded. */
  occluded?: boolean;
}
export const FRESH: Canvas = { tool: "Select", snap: true, as: null, also: [], off: [], added: [], out: [], sure: null, only: null, editing: null, next: {}, all: false, kind: 1 };
