import type { Point, Shape } from "./types";

/** The bounds of a shape in the photo's pixels, as x, y, width and height. */
export function bounds(s: Pick<Shape, "box" | "polygon">): [number, number, number, number] {
  if (s.box) return s.box;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of s.polygon ?? []) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1 - x0, y1 - y0];
}

export function moved<T extends Pick<Shape, "box" | "polygon">>(s: T, dx: number, dy: number): T {
  if (s.box) return { ...s, box: [s.box[0] + dx, s.box[1] + dy, s.box[2], s.box[3]] };
  return { ...s, polygon: s.polygon?.map(([x, y]): Point => [x + dx, y + dy]) };
}
