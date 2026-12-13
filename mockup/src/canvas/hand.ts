import { turn, useApp } from "../app/store";
import { type Item, type Point, type Shape, sizeOfImage, placeOn, plantsOf, type Plant } from "../program";
import { cut, draw, markKeypoint, reshape, setAreas } from "./edit";
import { apart, areaOf, type At, boundsOf, boxOf, type Hold, holdOf, holds, inside, nearestSide, plainer, pulled } from "./geometry";
import { type Front, front, hold, isOff, paint } from "./view";

/** What a pointer on the image takes hold of, pulls and lets go of, in the image's own pixels. `k` is how large one of them is on the screen. */

interface Grip { from: Point; moved: boolean; shift: boolean; what: "shape" | "box" | "line" | "free" | "areas" | "nothing"; id?: string; at?: At; by?: Hold; border?: number; cuts?: number[]; fresh?: boolean }
let grip: Grip | null = null;

const REACH = 6;
/** The items that are drawn: those of the layers and values that are on, and the one in hand. */
export const drawnItems = (f: Front, off: string[]): Item[] => f.items.filter((y) => y.x.id === f.item?.x.id || (!isOff(y.layer, off) && !off.includes(y.x.value ?? "") && y.x.review?.what !== "Rejected"));
/** Whether a hand can change an item where it lies: anything in front but what an earlier version or another person drew. */
export const canMove = (f: Front, y: Item | undefined): y is Item => !!y && !f.whole && f.image.note.labels !== "not loaded" && y.layer.kind !== "earlier";
/** The items under a point, the smallest first. */
function under(f: Front, q: Point, k: number): Item[] {
  return drawnItems(f, useApp.getState().canvas.off).filter((y) => holds(y.x.at, q, REACH / k / 2)).map((y) => ({ y, n: areaOf(y.x.at) })).sort((a, b) => a.n - b.n).map(({ y }) => y);
}
/** The one a click takes: the smallest, or, where several as small lie on each other, the one after the one in hand. */
function picks(all: Item[], now: Item | undefined): Item | undefined {
  const alike = all.filter((y) => areaOf(y.x.at) <= areaOf(all[0].x.at) * 1.02);
  return alike[(alike.findIndex((y) => y.x.id === now?.x.id) + 1) % Math.max(1, alike.length)];
}
/** A point drawn onto the edge of a shape beside it, where Snap is on. */
function snapped(f: Front, q: Point, k: number): Point {
  const { canvas } = useApp.getState();
  if (!canvas.snap) return q;
  const near = drawnItems(f, canvas.off).flatMap((y) => (y.x.at.polygon ? [y.x.at.polygon.reduce((m, p) => (apart(p, q) < apart(m, q) ? p : m)), nearestSide(y.x.at.polygon, q).at] : [])).filter((p) => apart(p, q) < 8 / k);
  return near.length ? near.reduce((m, p) => (apart(p, q) < apart(m, q) - 2 / k ? p : m)) : q;
}
/** Where the ground of each plant on an image of several ends, as shares of its width. */
export const cutsOf = (f: Front): number[] => f.c.within ? [] : f.image.note.cuts ?? f.image.plants.slice(1).map((_, i) => (i + 1) / f.image.plants.length);

/** Put a drawn shape on the image, or onto the shape being changed. */
const commit = (at: At) => { const { editing } = useApp.getState().canvas; if (editing) reshape(editing, { at }); else draw(at); };
/** Close the polygon being drawn, where it has three points or more. */
export function closePolygon(): void {
  const { draft } = useApp.getState();
  if (draft?.kind !== "polygon" || draft.points.length < 3) return;
  hold(null);
  commit({ polygon: draft.points });
}

/** Put a finger down. Returns false where there is nothing to take hold of and the image itself moves. */
export function press(at: Point, k: number, shift: boolean): boolean {
  const f = front();
  if (!f) return false;
  const { canvas, draft, here } = useApp.getState();
  const size = sizeOfImage(f.p, f.image);
  const q = inside(at, size);
  const start = (what: Grip["what"], more: Partial<Grip> = {}) => { grip = { from: q, moved: false, shift, what, ...more }; return true; };
  const shut = f.image.note.labels === "not loaded";
  const held = canMove(f, f.item) ? f.item : undefined;
  if (draft?.kind === "line" && draft.done) hold(null);
  switch (canvas.tool) {
    case "Pan": return false;
    case "Set scale": hold({ kind: "line", a: q, b: q }); return start("line");
    case "Cut": if (held?.x.at.polygon) { hold({ kind: "line", a: q, b: q }); return start("line"); } return start("nothing");
    case "Freehand": if (shut) return start("nothing"); hold({ kind: "free", points: [q] }); return start("free");
    case "Point": if (f.s.points || !under(f, q, k).some((y) => y.x.at.point)) return start("box"); break;
    case "Polygon": {
      if (shut) return start("nothing");
      const points = draft?.kind === "polygon" ? draft.points : [];
      if (points.length > 2 && (apart(points[0], q) < 9 / k || apart(points[points.length - 1], q) < 4 / k)) closePolygon();
      else { const to = snapped(f, q, k); hold({ kind: "polygon", points: [...points, to], to }); }
      return start("nothing");
    }
    case "Add vertex": {
      const all = held?.x.at.polygon;
      const near = all && nearestSide(all, q);
      if (!held || !all || !near || near.off > 12 / k) break;
      const next = [...all.slice(0, near.after + 1), near.at, ...all.slice(near.after + 1)];
      hold({ kind: "shape", id: held.x.id, at: { polygon: next } });
      return start("shape", { id: held.x.id, at: { polygon: next }, by: { kind: "point", i: near.after + 1 }, fresh: true });
    }
    case "Remove vertex": {
      const all = held?.x.at.polygon;
      const i = all ? all.reduce((m, p, j) => (apart(p, q) < apart(all[m], q) ? j : m), 0) : -1;
      if (!held || !all || all.length < 4 || apart(all[i], q) > 12 / k) break;
      reshape(held.x.id, { at: { polygon: all.filter((_, j) => j !== i) } });
      return start("nothing");
    }
  }
  if (here.at === "plants") {
    const cuts = cutsOf(f);
    const border = cuts.findIndex((x) => Math.abs(x * size[0] - q[0]) < (REACH + 2) / k);
    if (border >= 0) return start("areas", { border, cuts });
  }
  const by = held && !shift ? holdOf(held.x.at, q, REACH / k) : null;
  if (held && by && !(canvas.tool === "Box" && by.kind === "whole")) return start("shape", { id: held.x.id, at: held.x.at, by });
  const first = picks(under(f, q, k), undefined);
  if (first && !shift && canvas.tool !== "Box" && first.layer.kind === "labels" && canMove(f, first)) return start("shape", { id: first.x.id, at: first.x.at, by: { kind: "whole" } });
  if (f.shape === "box" && !shut && ["Select", "Box"].includes(canvas.tool)) return start("box");
  return false;
}

/** Pull what is in hand to a point. */
export function pull(to: Point, k: number): void {
  const f = front();
  const { canvas, draft } = useApp.getState();
  if (!f) return;
  const size = sizeOfImage(f.p, f.image);
  const q = inside(to, size);
  if (!grip) { if (draft?.kind === "polygon") hold({ ...draft, to: snapped(f, q, k) }); return; }
  if (!grip.moved && apart(grip.from, to) < 4 / k) return;
  if (!grip.moved) {
    grip.moved = true;
    if (grip.what === "shape" && grip.id !== f.item?.x.id) turn({ at: grip.id }, true);
  } else if (!draft) { grip = { ...grip, what: "nothing" }; return; }
  if (grip.what === "shape" && grip.at && grip.by) hold({ kind: "shape", id: grip.id as string, at: pulled(grip.at, grip.by, grip.from, canvas.snap && grip.by.kind === "point" ? snapped({ ...f, items: f.items.filter((y) => y.x.id !== grip?.id) }, q, k) : to, size) });
  else if (grip.what === "box" && canvas.tool !== "Point") hold({ kind: "box", a: grip.from, b: q });
  else if (grip.what === "line") hold({ kind: "line", a: grip.from, b: q });
  else if (grip.what === "free" && draft?.kind === "free") { if (apart(draft.points[draft.points.length - 1], q) > 2 / k) hold({ kind: "free", points: [...draft.points, q] }); }
  else if (grip.what === "areas" && grip.cuts) { const i = grip.border ?? 0; const all = grip.cuts; hold({ kind: "areas", cuts: all.map((x, j) => (j === i ? Math.max((all[j - 1] ?? 0) + 0.03, Math.min((all[j + 1] ?? 1) - 0.03, q[0] / size[0])) : x)) }); }
}

/** Let go: a pull is one change, and a press that went nowhere is a click. */
export function letGo(to: Point, k: number): void {
  const f = front();
  const { draft, canvas } = useApp.getState();
  const was = grip;
  grip = null;
  if (!f || !was || was.what === "nothing") return;
  if (was.moved || was.fresh) {
    if (!draft) return;
    if (draft.kind === "line") {
      if (apart(draft.a, draft.b) < 8 / k) hold(null);
      else if (canvas.tool === "Set scale") hold({ ...draft, done: true });
      else { hold(null); if (cut(draft.a, draft.b)) paint({ tool: "Select" }); }
      return;
    }
    hold(null);
    if (draft.kind === "shape") { const [, , w, h] = boundsOf(draft.at); if (draft.at.point || (w * k > 3 && h * k > 3)) reshape(draft.id, { at: draft.at }); }
    else if (draft.kind === "box") { const box = boxOf(draft.a, draft.b); if (box[2] * k > 4 && box[3] * k > 4) commit({ box }); }
    else if (draft.kind === "free") { const all = plainer(draft.points, 1.6 / k); if (all.length > 2 && areaOf({ polygon: all }) * k * k > 30) commit({ polygon: all }); }
    else if (draft.kind === "areas") setAreas(f.image.id, draft.cuts);
    return;
  }
  if (draft?.kind === "line" || draft?.kind === "free") { hold(null); return; }
  if (canvas.tool === "Point" && was.what === "box") { if (front()?.s.points) markKeypoint(was.from); else commit({ point: was.from }); return; }
  clickAt(to, k, was.shift);
}
/** Take what is under a point in hand, or let go of what is. */
export function clickAt(q: Point, k: number, shift: boolean): void {
  const f = front();
  if (!f) return;
  const { at } = useApp.getState().here;
  const one = picks(under(f, q, k), f.item);
  const { also } = useApp.getState().canvas;
  if (shift) {
    if (one && one.layer.kind === "labels" && one.x.id !== f.item?.x.id) { if (f.item) paint({ also: also.includes(one.x.id) ? also.filter((x) => x !== one.x.id) : [...also, one.x.id] }); else turn({ at: one.x.id }, true); }
    return;
  }
  if (also.length) paint({ also: [] });
  if (one?.x.id !== f.item?.x.id) paint({ editing: null });
  if (one ? one.x.id !== at : at && at !== "plants") turn({ at: one?.x.id }, true);
}
/** Drop what is in hand without a change. */
export const dropAll = (): void => { grip = null; hold(null); };

const SIDES: Record<string, string> = { "-1,-1": "nwse-resize", "1,1": "nwse-resize", "1,-1": "nesw-resize", "-1,1": "nesw-resize", "-1,0": "ew-resize", "1,0": "ew-resize", "0,-1": "ns-resize", "0,1": "ns-resize" };
/** What the pointer looks like over a point: what a press there would take hold of. */
export function cursorAt(q: Point, k: number): string {
  const f = front();
  const { canvas, here } = useApp.getState();
  if (!f) return "default";
  if (canvas.tool === "Pan") return "grab";
  if (here.at === "plants" && cutsOf(f).some((x) => Math.abs(x * sizeOfImage(f.p, f.image)[0] - q[0]) < (REACH + 2) / k)) return "ew-resize";
  if (!["Select", "Box"].includes(canvas.tool)) return "crosshair";
  const held = canMove(f, f.item) ? holdOf(f.item.x.at, q, REACH / k) : null;
  if (held?.kind === "box") return SIDES[`${held.x},${held.y}`];
  if (held?.kind === "point") return "pointer";
  if (held && canvas.tool !== "Box") return "move";
  if (under(f, q, k).length) return "pointer";
  return f.shape === "box" ? "crosshair" : "grab";
}
/** The plant an item is of: the one said, or the one whose ground most of it lies on. */
export function plantOf(f: Front, x: Shape): string | undefined {
  if (x.plant || f.image.plants.length < 2) return x.plant ?? f.image.plants[0];
  const [a, b, w, h] = boundsOf(x.at);
  if (f.c.within) { const off = (y: Plant) => { const q = placeOn(f.p, f.image, y); return Math.hypot(q[0] - a - w / 2, q[1] - b - h / 2); }; return plantsOf(f.p, f.image).reduce((m, y) => (off(y) < off(m) ? y : m)).id; }
  const mid = (a + w / 2) / sizeOfImage(f.p, f.image)[0];
  return f.image.plants[cutsOf(f).filter((c) => c < mid).length];
}
