import type { Point, Shape } from "../program";

/** Where a shape lies, and what a hand does to it, in the image's own pixels. */

export type At = Shape["at"];
export type Box = [number, number, number, number];

/** The box two corners make. */
export const boxOf = (a: Point, b: Point): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
/** The box round a shape. */
export function boundsOf(at: At): Box {
  if (at.box) return at.box;
  const all = at.polygon ?? (at.point ? [at.point] : (at.points ?? []).flatMap((x) => (x.at ? [x.at] : [])));
  if (!all.length) return [0, 0, 0, 0];
  const [xs, ys] = [all.map((q) => q[0]), all.map((q) => q[1])];
  return boxOf([Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]);
}
/** The middle of a shape's box. */
export const middleOf = (at: At): Point => { const [x, y, w, h] = boundsOf(at); return [x + w / 2, y + h / 2]; };
/** The ground a shape covers. A point covers none. */
export function areaOf(at: At): number {
  if (at.box) return at.box[2] * at.box[3];
  const all = at.polygon ?? [];
  return Math.abs(all.reduce((n, [x, y], i) => { const [a, b] = all[(i + 1) % all.length]; return n + x * b - a * y; }, 0)) / 2;
}
/** The distance between two points. */
export const apart = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The place on a line nearest to a point. */
function onLine(q: Point, a: Point, b: Point): Point {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return [a[0] + dx * t, a[1] + dy * t];
}
/** The side of a polygon nearest to a point: after which of its points it comes, where on it, and how far off. */
export function nearestSide(all: Point[], q: Point): { after: number; at: Point; off: number } {
  return all.map((a, after) => { const at = onLine(q, a, all[(after + 1) % all.length]); return { after, at, off: apart(q, at) }; }).reduce((m, x) => (x.off < m.off ? x : m));
}
/** Whether a point lies on a shape, or within so many pixels of it. */
export function holds(at: At, q: Point, slack: number): boolean {
  if (at.point) return apart(at.point, q) <= slack * 2.5;
  if (at.box) { const [x, y, w, h] = at.box; return q[0] >= x - slack && q[0] <= x + w + slack && q[1] >= y - slack && q[1] <= y + h + slack; }
  const all = at.polygon ?? [];
  if (all.length < 3) return false;
  let inside = false;
  for (let i = 0, j = all.length - 1; i < all.length; j = i, i += 1) {
    const [[x1, y1], [x2, y2]] = [all[i], all[j]];
    if (y1 > q[1] !== y2 > q[1] && q[0] < ((x2 - x1) * (q[1] - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside || nearestSide(all, q).off <= slack;
}
/** A shape moved, held inside the image. */
export function moved(at: At, dx: number, dy: number, [w, h]: [number, number]): At {
  const [x, y, bw, bh] = boundsOf(at);
  const [ex, ey] = [Math.max(-x, Math.min(w - x - bw, dx)), Math.max(-y, Math.min(h - y - bh, dy))];
  const go = ([a, b]: Point): Point => [a + ex, b + ey];
  const points = at.points?.map((y) => ({ ...y, at: y.at && go(y.at) }));
  return at.box ? { box: [x + ex, y + ey, bw, bh], points } : at.point ? { point: go(at.point) } : { polygon: at.polygon?.map(go), points };
}
/** A point moved onto an image of this size. */
export const inside = ([x, y]: Point, [w, h]: [number, number]): Point => [Math.max(0, Math.min(w, x)), Math.max(0, Math.min(h, y))];

/** What of a shape a hand takes hold of: a corner or a side of a box, a point of a polygon, or the whole. */
export type Hold = { kind: "box"; x: -1 | 0 | 1; y: -1 | 0 | 1 } | { kind: "point"; i: number } | { kind: "keypoint"; i: number } | { kind: "whole" };
/** What of a shape a hand at a point takes hold of, within a slack, or nothing. */
export function holdOf(at: At, q: Point, slack: number): Hold | null {
  if (at.box) {
    const [x, y, w, h] = at.box;
    if (q[0] < x - slack || q[0] > x + w + slack || q[1] < y - slack || q[1] > y + h + slack) return null;
    const edge = (v: number, from: number, long: number): -1 | 0 | 1 => { const room = Math.min(slack, long / 3); return v < from + room ? -1 : v > from + long - room ? 1 : 0; };
    const [a, b] = [edge(q[0], x, w), edge(q[1], y, h)];
    return a || b ? { kind: "box", x: a, y: b } : { kind: "whole" };
  }
  const near = (at.points ?? []).map((y, i) => ({ i, off: y.at ? apart(y.at, q) : Infinity })).sort((a, b) => a.off - b.off)[0];
  if (near && near.off <= slack) return { kind: "keypoint", i: near.i };
  if (at.polygon) {
    const i = at.polygon.reduce((m, p, k) => (apart(p, q) < apart(at.polygon?.[m] as Point, q) ? k : m), 0);
    if (apart(at.polygon[i], q) <= slack) return { kind: "point", i };
  }
  return holds(at, q, slack) ? { kind: "whole" } : null;
}
/** A shape with the part in hand at a new place. */
export function pulled(at: At, hold: Hold, from: Point, to: Point, size: [number, number]): At {
  if (hold.kind === "whole") return moved(at, to[0] - from[0], to[1] - from[1], size);
  const q = inside(to, size);
  if (hold.kind === "point") return { ...at, polygon: at.polygon?.map((p, i) => (i === hold.i ? q : p)) };
  if (hold.kind === "keypoint") return { ...at, points: at.points?.map((y, i) => (i === hold.i ? { ...y, at: q } : y)) };
  const [x, y, w, h] = at.box as Box;
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const side = (v: number, long: number, on: number, d: number, most: number): [number, number] => {
    const [a, b] = [on === -1 ? v + d : v, on === 1 ? v + long + d : v + long].map((z) => Math.max(0, Math.min(most, z)));
    return [a, b];
  };
  const [[x0, x1], [y0, y1]] = [side(x, w, hold.x, dx, size[0]), side(y, h, hold.y, dy, size[1])];
  return { box: boxOf([x0, y0], [x1, y1]) };
}
/** A path with the points left out that lie within `off` of it without them. */
export function plainer(all: Point[], off: number): Point[] {
  if (all.length < 3) return all;
  const [a, b] = [all[0], all[all.length - 1]];
  const far = all.slice(1, -1).map((q, i) => ({ i: i + 1, off: apart(q, onLine(q, a, b)) })).reduce((m, x) => (x.off > m.off ? x : m));
  return far.off <= off ? [a, b] : [...plainer(all.slice(0, far.i + 1), off).slice(0, -1), ...plainer(all.slice(far.i), off)];
}
/** The two parts a line cuts a polygon into, or null where it does not go right across. */
export function cutBy(all: Point[], a: Point, b: Point): [Point[], Point[]] | null {
  const met = all.flatMap((p, i) => {
    const q = all[(i + 1) % all.length];
    const d = (b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0]);
    if (!d) return [];
    const t = ((p[0] - a[0]) * (q[1] - p[1]) - (p[1] - a[1]) * (q[0] - p[0])) / d;
    const u = ((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / d;
    return t >= 0 && t <= 1 && u >= 0 && u < 1 ? [{ i, t, at: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] as Point }] : [];
  }).sort((x, y) => x.t - y.t);
  if (met.length < 2) return null;
  const [one, two] = [met[0], met[1]].sort((x, y) => x.i - y.i);
  return [[one.at, ...all.slice(one.i + 1, two.i + 1), two.at], [two.at, ...all.slice(two.i + 1), ...all.slice(0, one.i + 1), one.at]];
}
/** The box round several shapes. */
export function around(all: At[]): Box {
  const boxes = all.map(boundsOf);
  return boxOf([Math.min(...boxes.map((x) => x[0])), Math.min(...boxes.map((x) => x[1]))], [Math.max(...boxes.map((x) => x[0] + x[2])), Math.max(...boxes.map((x) => x[1] + x[3]))]);
}
