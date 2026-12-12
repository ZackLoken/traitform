import { bounds } from "../content/outline";
import type { Point, Shape } from "../content/types";

type Outline = Pick<Shape, "box" | "polygon">;

/** The corners of a shape, in order around it. */
export function corners(s: Outline): Point[] {
  if (s.polygon) return s.polygon;
  const [x, y, w, h] = bounds(s);
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

export function area(points: Point[]): number {
  let sum = 0;
  points.forEach(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    sum += x * v - u * y;
  });
  return Math.abs(sum / 2);
}

export function inside(points: Point[], x: number, y: number): boolean {
  let is = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) is = !is;
  }
  return is;
}

/** The distance from a point to the nearest edge, and the index of that edge's first corner. */
export function toEdge(points: Point[], x: number, y: number): { far: number; edge: number } {
  let best = { far: Infinity, edge: 0 };
  points.forEach(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    const [dx, dy] = [x2 - x1, y2 - y1];
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
    const far = Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
    if (far < best.far) best = { far, edge: i };
  });
  return best;
}

function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
  if (!den) return null;
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
  const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

/** Part a polygon in two where a line crosses it; null unless it crosses exactly twice. */
export function part(points: Point[], from: Point, to: Point): [Point[], Point[]] | null {
  const hits: { edge: number; at: Point }[] = [];
  points.forEach((p, i) => {
    const at = crossing(p, points[(i + 1) % points.length], from, to);
    if (at) hits.push({ edge: i, at });
  });
  if (hits.length !== 2) return null;
  const [a, b] = hits;
  return [
    [a.at, ...points.slice(a.edge + 1, b.edge + 1), b.at],
    [b.at, ...points.slice(b.edge + 1), ...points.slice(0, a.edge + 1), a.at],
  ];
}
