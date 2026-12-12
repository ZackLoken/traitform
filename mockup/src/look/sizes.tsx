import { seeded } from "../content/build";
import { isLabel, type Photo, type Point, type Shape } from "../content/types";

import { GROWN, type Grown, median } from "./field";

/** The plant whose photo is the worst, the same one whose labels have two versions. */
export const SHOWN = "F08";
/** Pixels to a millimeter in its photo, from the calipers that lie in it: 717 pixels from the tick at 70 to the one at 150. */
export const PER_MM = 717 / 80;
/** Its size by calipers, the same as the second version of its outlines measures with that scale. Both screens that draw it measure again and compare. */
export const CALIPERS_MM = 49.1;

/** An invented size for each of the 120 places but that one, in millimeters, and two models' invented errors on 30 of them. */
export const NONE: Record<string, string> = {
  B06: "No scale",
  C17: "Dead since 2023",
  E11: "Nothing to measure",
  F03: "Unreadable",
};
export interface Tree extends Grown { mm: number | null; none?: string }

const rand = seeded(29);
const base = Array.from({ length: 25 }, () => 35 + rand() * 15);
base[18] -= 1.3;
const GUESSED: Tree[] = GROWN.map((b) => {
  const mm = base[b.accession] + (rand() - 0.5) * 5;
  return { ...b, accession: 25 - b.accession, blank: undefined, none: NONE[b.id], mm: NONE[b.id] ? null : mm };
});

/** What a size may be off by for this trait, and how many of the 30 holdout plants must be inside it. */
export const ALLOWED = 2;
export const NEEDED = 27;
export interface Test { id: string; dark: boolean; one: number; two: number }
const picked = GUESSED.filter((b) => b.mm !== null && b.id !== SHOWN).filter((_, i) => i % 3 === 1).slice(0, 30);
export const TESTS: Test[] = picked.map((b, i) => {
  const dark = i % 5 === 0;
  const two = dark ? 2.3 + rand() * 1.4 : i === 7 ? -2.6 : i === 18 ? 2.4 : (rand() - 0.45) * 2.6;
  return { id: b.id, dark, two, one: dark ? two + 1.2 + rand() * 1.8 : two * 1.3 + (rand() - 0.2) * 3 };
}).sort((a, b) => a.two - b.two).map((t, i, all) => (i === all.length - 1 ? { ...t, id: SHOWN, dark: true } : t));
/** Every plant as Model 2 measures it: the plant shown is off from its calipers by that model's error on it. */
const error = (id: string) => TESTS.find((t) => t.id === id)?.two;
export const TREES: Tree[] = GUESSED.map((b) => (b.id === SHOWN ? { ...b, mm: CALIPERS_MM + (error(b.id) as number) } : b));
/** What calipers gave for a holdout plant. */
export const byCalipers = (p: { id: string; v: number }) => { const e = error(p.id); return e === undefined ? null : p.v - e; };

export interface Line { accession: number; plants: { id: string; v: number }[]; mid: number; none: number }
export const LINES: Line[] = Array.from({ length: 24 }, (_, i) => {
  const all = TREES.filter((b) => b.accession === i + 1);
  const plants = all.filter((b) => b.mm !== null).map((b) => ({ id: b.id, v: b.mm as number }));
  return { accession: i + 1, plants, mid: median(plants.map((p) => p.v)), none: all.length - plants.length };
}).sort((a, b) => b.mid - a.mid);

export const inside = (key: "one" | "two") => TESTS.filter((t) => Math.abs(t[key]) <= ALLOWED).length;

const centerOf = (p: Point[]): Point => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
export const areaOf = (p: Point[]) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0) / 2);
/** The diameter of a circle as large as the outline, in the photo's pixels. */
export const across = (p: Point[]) => Math.sqrt((4 * areaOf(p)) / Math.PI);
export const outlines = (photo: Photo) => photo.shapes.filter(isLabel).filter((s) => s.polygon && s.subject === photo.shapes[0].subject);
export { centerOf };

/** The outline that left the cap out, made whole: the points farthest from its center joined around. */
export function whole(p: Point[]): Point[] {
  const sorted = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (all: Point[]) => all.reduce<Point[]>((h, q) => { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); return [...h, q]; }, []);
  return [...half(sorted).slice(0, -1), ...half(sorted.reverse()).slice(0, -1)];
}
/** The one outline of a photo that left the cap out: the one farthest from its own hull. */
export const capless = (photo: Photo) => {
  const full = (s: Shape) => across(s.polygon ?? []) / across(whole(s.polygon ?? []));
  return outlines(photo).reduce((a, b) => (full(b) < full(a) ? b : a));
};

/** An outline drawn out toward its shadow at the lower right, as a model that takes the shadow in would draw it. */
export const intoShadow = (p: Point[], by: number): Point[] => {
  const [cx, cy] = centerOf(p);
  return p.map(([x, y]) => {
    const toward = Math.max(0, ((x - cx) * 0.75 + (y - cy) * 0.66) / Math.hypot(x - cx, y - cy));
    return [cx + (x - cx) * (1 + by * toward), cy + (y - cy) * (1 + by * toward)];
  });
};
export const path = (p: Point[]) => p.map((q) => q.join(",")).join(" ");
