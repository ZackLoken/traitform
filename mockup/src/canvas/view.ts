import type { Here, To } from "../app/here";
import { go, turn, useApp } from "../app/store";
import { type Capture, type Image, imageOf, index, lowestShown, isOpen, type Item, itemAt, itemsIn, type Layer, layersOn, openFlag, personName, type Program, type Subject, type Waiting, type Drawn, shapeOf } from "../program";
import { firstImage, subjectOn, viewOf } from "../states";
import type { Canvas, Draft, Tool } from "./state";

/** What the canvas has in front of it: the image, its subject, its layers and its items. */

export interface Front { p: Program; image: Image; c: Capture; s: Subject; /** The shape it is being labeled in. */ shape: Drawn; whole: boolean; layers: Layer[]; items: Item[]; item: Item | undefined }
/** The image in hand with its subject and every layer drawn on it, or nothing where there is no image. */
export function frontOf(p: Program, here: Here, canvas: Pick<Canvas, "added" | "out" | "sure" | "as">): Front | null {
  const image = imageOf(p, here.of ?? firstImage(p, viewOf(p, here)) ?? "");
  const c = image && index(p).capture.get(image.capture);
  const s = image && subjectOn(p, image, here.subject);
  if (!image || !c || !s) return null;
  const floor = canvas.sure ?? lowestShown(p, s.id);
  const layers = layersOn(p, c, image, s, canvas.added, canvas.out).map((l) => (l.kind === "predictions" && floor > 0 ? { ...l, shapes: l.shapes.filter((x) => (x.sure ?? 1) >= floor) } : l));
  const items = itemsIn(layers);
  const shape = canvas.as?.subject === s.id ? canvas.as.shape : shapeOf(p, s);
  return { p, image, c, s, shape, whole: shape === "whole image", layers, items, item: itemAt(items, here.at) };
}
let last: { of: unknown[]; is: Front | null } = { of: [], is: null };
/** The same for what is on the screen now, worked out once until that changes. */
export function front(): Front | null {
  const { program, here, canvas } = useApp.getState();
  const of = [program, here, canvas.added, canvas.out, canvas.sure, canvas.as];
  if (of.some((x, i) => x !== last.of[i])) last = { of, is: here.page === "annotate/image" ? frontOf(program, here, canvas) : null };
  return last.is;
}

/** The filters of the strip, each with the items it holds it to. */
export function filtersOf({ p, s, items }: Front): { id: string; name: string; has: (y: Item) => boolean }[] {
  const maker = (y: Item) => (p.people.some((x) => x.id === y.x.by) || y.x.by === "agent" ? y.x.by : "model");
  const makers = [...new Set(items.map(maker))];
  return [
    { id: "open", name: "Not reviewed", has: isOpen }, { id: "flagged", name: "Flagged", has: (y: Item) => !!openFlag(p, y.x.id) },
    ...s.values.map((v) => ({ id: v.id, name: v.name, has: (y: Item) => y.x.value === v.id })),
    ...(makers.length > 1 ? makers : []).map((by) => ({ id: `by ${by}`, name: by === "model" ? "By a model" : `By ${personName(p, by)}`, has: (y: Item) => maker(y) === by })),
  ];
}
/** The items of the image in hand that a filter holds, or all of them. */
export const heldTo = (f: Front, only: string | null): Item[] => { const one = filtersOf(f).find((x) => x.id === only); return one ? f.items.filter(one.has) : f.items; };
/** Whether a layer is not drawn. Its group turns it on and off whole. */
export const isOff = (l: Layer, off: string[]): boolean => off.includes(l.id) || (l.kind === "proposals" && off.includes("proposals")) || (l.kind === "predictions" && off.includes("predictions"));

const TINTS = ["#dd8fae", "#7f9ae0", "#9fc24d", "#e6976b", "#58c2a0"];
/** The color of each layer of one kind, where two or more of that kind are drawn. */
export function tintsOf(f: Front, off: string[]): Map<string, string> {
  const shown = f.layers.filter((l) => (l.kind === "predictions" || l.kind === "earlier") && l.shapes.length && !isOff(l, off));
  return new Map(shown.length > 1 || shown.some((l) => l.kind === "earlier") ? shown.map((l, i) => [l.id, TINTS[i % TINTS.length]]) : []);
}

/** Open an image with the thing asked for in hand, or else the first on it that waits for a person. */
export function goToItem(to: To): void {
  go(to);
  const f = front();
  const open = f?.items.find((y) => y.x.id === to.at) ?? f?.items.find(isOpen) ?? f?.items.find((y) => openFlag(f.p, y.x.id));
  if (open && useApp.getState().here.page === "annotate/image") turn({ at: open.x.id }, true);
}
/** Open an image that waits for review. Completing it goes on to the next that waits. */
export const openWaiting = (w: Waiting, kinds: string[]): void => goToItem({ page: "annotate/image", of: w.image, subject: w.subject, by: "queue", filter: kinds.map((x) => `kind:${x}`) });
/** Keep a shape being drawn. */
export const hold = (draft: Draft | null): void => useApp.setState({ draft });
/** Take a tool in hand, leaving what was being drawn. */
export const pickTool = (tool: Tool): void => useApp.setState(({ canvas }) => ({ draft: null, canvas: { ...canvas, tool } }));
/** Change how the canvas is drawn. */
export const paint = (more: Partial<Canvas>): void => useApp.setState(({ canvas }) => ({ canvas: { ...canvas, ...more } }));
/** Step out of the innermost thing in hand: what is being drawn, what is being changed, the tool, then the item. */
export function stepOut(): boolean {
  const { canvas, here, draft } = useApp.getState();
  if (draft) hold(null);
  else if (canvas.editing) paint({ editing: null });
  else if (canvas.tool !== "Select") paint({ tool: "Select" });
  else if (canvas.also.length) paint({ also: [] });
  else if (here.at && here.page.startsWith("annotate/image")) turn({ at: undefined }, true);
  else return false;
  return true;
}
