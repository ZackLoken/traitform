import { readOf } from "./going";
import { shapeOf } from "./tasks";
import { type Orchard } from "./types";
import { crownOf } from "./stand";
import { later, TODAY } from "./dates";
import { imageAt, whereOf } from "./images";
import { index, shownOn, placeOn, sizeOfImage } from "./look-up";
import { editedOn, once } from "./memo";
import { noise, spread } from "./rand";
import { foundOn, seed, seenOn, toldOn, truthOf } from "./seen";
import type { Capture, Image, Labeling, Model, Plant, Point, Program, Shape, Subject, Drawn } from "./types";

/** Where everything on an image lies, and the labels, proposals and predictions drawn round it. */

/** One thing on a picture: its middle, its half width and half height, how it is turned, its outline and its value. */
export interface Thing { x: number; y: number; w: number; h: number; turn: number; value: number; outline?: Point[]; seed: number }

/** The points of a rough oval. */
const oval = (x: number, y: number, w: number, h: number, turn: number, s: number, n = 20, rough = 0.05): Point[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + spread(s, i, 4) * rough;
    const [dx, dy] = [Math.cos(a) * w * k, Math.sin(a) * h * k];
    return [x + dx * Math.cos(turn) - dy * Math.sin(turn), y + dx * Math.sin(turn) + dy * Math.cos(turn)];
  });

/** The branches of a picture, as lines its things hang from, from the trunk side to the tip. */
export function branchesOf(image: Image, [w, h]: [number, number]): Point[][] {
  const s = seed(image.id);
  return Array.from({ length: 5 }, (_, b) => {
    const left = b % 2 === 0;
    const from: Point = [left ? -40 : w + 40, h * (0.16 + b * 0.17 + noise(s, b, 1) * 0.08)];
    const rise = h * (0.04 + noise(s, b, 2) * 0.16) * (b > 3 ? -0.4 : 1);
    return Array.from({ length: 9 }, (_, i): Point => {
      const t = i / 8;
      return [from[0] + (left ? 1 : -1) * t * w * (0.82 + noise(s, b, 3) * 0.2), from[1] - rise * t + Math.sin(t * 5 + b) * h * 0.012 + spread(s, b * 9 + i, 5) * h * 0.008];
    });
  });
}

/** The point a share of the way along a line. */
export function along(line: Point[], t: number): Point {
  const at = Math.max(0, Math.min(line.length - 1.001, t * (line.length - 1)));
  const i = Math.floor(at);
  const [a, b] = [line[i], line[i + 1]];
  return [a[0] + (b[0] - a[0]) * (at - i), a[1] + (b[1] - a[1]) * (at - i)];
}

/** The things a subject has on an image, as many as were counted there and with the same values. */
export function thingsOn(p: Program, c: Capture, image: Image, s: Subject): Thing[] {
  return once(p, `things/${image.id}/${s.id}`, () => { void p.notes; return place(p, c, image, s); });
}

/** Where a subject's things lie on an image: from its photograph's labels, or laid out by its scene. */
function place(p: Program, c: Capture, image: Image, s: Subject): Thing[] {
  if (image.photo)
    return image.photo.shapes.filter((x) => x.subject === s.id).map((x, i) => {
      const xs = x.box ? [x.box[0], x.box[0] + x.box[2]] : (x.polygon ?? []).map((q) => q[0]);
      const ys = x.box ? [x.box[1], x.box[1] + x.box[3]] : (x.polygon ?? []).map((q) => q[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: (x1 - x0) / 2, h: (y1 - y0) / 2, turn: 0, value: s.values.findIndex((v) => v.name === x.value), outline: x.polygon, seed: i };
    });
  const { n, by } = seenOn(p, c, image, s);
  if (s.lies === "whole image") return [];
  const size = sizeOfImage(p, image);
  const [w, h] = size;
  const base = seed(image.id) ^ seed(s.id);
  const values = by.flatMap((k, v) => Array.from({ length: k }, () => v));
  const plants = shownOn(p, image);
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => noise(base, a, 9) - noise(base, b, 9));
  return order.map((from, i): Thing => {
    const [r1, r2, r3] = [noise(base, i, 1), noise(base, i, 2), noise(base, i, 3)];
    const value = values.length ? values[from] : -1;
    const at = (x: number, y: number, hw: number, hh: number, turn = 0, rough = 0.05): Thing =>
      ({ x, y, w: hw, h: hh, turn, value, outline: oval(x, y, hw, hh, turn, base + i, 22, rough), seed: base + i });
    if (c.scene === "branch") {
      const lines = branchesOf(image, size);
      const [x, y] = along(lines[i % lines.length], 0.14 + ((i / n) * 0.8 + r1 * 0.12) * 0.94);
      const long = h * [0.026, 0.044, 0.066][Math.max(0, value)] * (0.85 + r2 * 0.4);
      return at(x + spread(base, i, 6) * 12, y + long + 8, w * 0.0105, long, spread(base, i, 7) * 0.16);
    }
    if (c.within) {
      const on = plants.filter((x) => x.state !== "dead" && x.crop === s.crop)[from];
      const [x, y] = placeOn(p, image, on);
      const r = (crownOf(p, on, index(p).orchard.get(on.orchard) as Orchard) * 100) / (index(p).raster.get(c.id)?.cm ?? 2.5);
      return at(x, y, r * 1.04, r, r1 * 3, 0.07);
    }
    if (c.scene === "nuts" || c.scene === "fruit") {
      const across = c.scene === "nuts" ? 4 : 3;
      const [col, row] = [i % across, Math.floor(i / across)];
      const trait = p.traits.find((t) => t.subject === s.id && t.kind === "size");
      const big = trait && plants[0] ? truthOf(p, trait, plants[0], Number(c.day.slice(0, 4))) / trait.mean : 1;
      const r = (w * (c.scene === "nuts" ? 0.064 : 0.085)) * big * (0.95 + r3 * 0.1);
      const rows = Math.ceil(n / across);
      return at(w * (0.17 + (col + 0.5) * (0.72 / across)) + spread(base, i, 6) * 18, h * (0.24 + (row + 0.5) * (0.68 / Math.max(3, rows))), r, r * (c.scene === "nuts" ? 1.08 : 0.94), r1 * 3, 0.025);
    }
    if (c.scene === "tree") {
      const a = i * 2.399;
      const d = Math.sqrt((i + 0.5) / n);
      const r = w * 0.0125 * (0.85 + r2 * 0.4);
      return at(w * 0.5 + Math.cos(a) * d * w * 0.36, h * 0.4 + Math.sin(a) * d * h * 0.28, r, r, 0, 0.12);
    }
    if (c.scene === "row") {
      const k = plants.length > 1 ? i % plants.length : 0;
      const [a, d] = [r1 * 6.283, Math.sqrt(r3) * 0.86];
      return at((w * (k + 0.5 + Math.cos(a) * d * 0.27)) / Math.max(1, plants.length), h * (0.56 + Math.sin(a) * d * 0.22), w * 0.008, h * (0.018 + r2 * 0.012));
    }
    if (c.scene === "cluster") {
      const berry = s.lies === "polygon";
      if (!berry) return at(w * (0.3 + i * 0.4), h * 0.5, w * 0.09, h * 0.4);
      const r = w * 0.032 * (0.9 + r2 * 0.2);
      const side = i % 2 ? 1 : -1;
      return at(w * (i % 4 < 2 ? 0.3 : 0.7) + side * w * 0.034, h * (0.2 + (Math.floor(i / 4) / Math.max(2, Math.ceil(n / 4))) * 0.64), r, r, 0, 0.02);
    }
    if (c.scene === "leaf") {
      const blade = s.values.length === 0;
      if (blade) return at(w * 0.5, h * 0.5, w * 0.3, h * 0.36, 0, 0.1);
      return at(w * (0.42 + r1 * 0.2), h * (0.4 + i * 0.2), w * 0.1, h * 0.08, r3, 0.16);
    }
    if (s.lies === "point") return at(w * (0.3 + ((i + 0.5) / n) * 0.4), h * (0.86 - r1 * 0.05), w * 0.011, w * 0.011);
    return at(w * (0.36 + r1 * 0.28), h * (0.3 + r2 * 0.4), w * 0.014, h * (0.03 + r3 * 0.05), spread(base, i, 5) * 0.2, 0.18);
  });
}

/** The middle of a shape. */
const middleOf = ({ box, polygon, point }: Shape["at"]): Point => {
  if (box) return [box[0] + box[2] / 2, box[1] + box[3] / 2];
  const all = polygon ?? (point ? [point] : [[-1e6, -1e6]]);
  return [all.reduce((n, q) => n + q[0], 0) / all.length, all.reduce((n, q) => n + q[1], 0) / all.length];
};
/** A thing drawn in a shape: a box, a point, a polygon or keypoints. */
const geometry = (shape: Drawn, x: Thing): Shape["at"] =>
  shape === "box" && !x.outline ? { box: [x.x - x.w, x.y - x.h, x.w * 2, x.h * 2] }
    : shape === "point" ? { point: [x.x, x.y] }
      : shape === "box" ? { box: [x.x - x.w * 1.12, x.y - x.h * 1.06, x.w * 2.24, x.h * 2.12] }
        : { polygon: x.outline };

/** A label's shape with its item's keypoints where the subject has them, spread along the item's longer side as it is turned: across a wide item from left to right, up a tall one from its foot to its top. */
const withKeys = (s: Subject, x: Thing, at: Shape["at"]): Shape["at"] => {
  if (!s.points?.length) return at;
  const wide = x.w > x.h;
  const [ax, ay] = wide ? [Math.cos(x.turn) * x.w, Math.sin(x.turn) * x.w] : [Math.sin(x.turn) * x.h, -Math.cos(x.turn) * x.h];
  const [dx, dy] = wide && ax < 0 ? [-ax, -ay] : [ax, ay];
  const [first, last]: Point[] = [[x.x - dx, x.y - dy], [x.x + dx, x.y + dy]];
  const hidden = noise(x.seed, 11) < 0.12;
  return { ...at, points: s.points.map((name, i) => ({ name, ...(hidden && i === 0 ? { occluded: true } : {}), at: [first[0] + ((last[0] - first[0]) * i) / Math.max(1, s.points!.length - 1), first[1] + ((last[1] - first[1]) * i) / Math.max(1, s.points!.length - 1)] as Point })) };
};

/** The labeling that holds an image for a subject, or null. */
export const labelingOn = (p: Program, image: string, subject: string): Labeling | null => {
  const [capture, i] = whereOf(image);
  return p.labelings.find((l) => l.capture === capture && l.subject === subject && l.images.includes(i)) ?? null;
};

/** The shape the labels of a subject have on an image, or would have. */
export const shapeOn = (p: Program, image: string, s: Subject): Drawn => labelingOn(p, image, s.id)?.shape ?? shapeOf(p, s);
/** The shape a model draws round what it finds. What is labeled with points is found as points. */
const shapeBy = (m: Model): Drawn => (m.task === "segmentation" ? "polygon" : m.task === "keypoints" ? "point" : "box");
/** The shape a label was drawn in. */
export const drawnAs = ({ box, polygon, point, points }: Shape["at"]): Drawn => (box ? "box" : polygon ? "polygon" : point || points ? "point" : "whole image");

/** Keypoints as a model predicts them: each a little off where it truly lies, more for a weaker model. */
const offKeys = (at: Shape["at"], model: Model, x: Thing): Shape["at"] => ({ points: at.points?.map((k, i) => ({ ...k, occluded: undefined, at: k.at && [k.at[0] + noise(x.seed, 20 + i) * (1 - model.score) * x.w * 0.6, k.at[1] + noise(x.seed, 30 + i) * (1 - model.score) * x.h * 0.6] as Point })) });
/** How far a model's keypoints lie from people's on an image, in pixels: the mean over every keypoint both have, and how many there are. */
export function keypointsOff(p: Program, c: Capture, image: Image, s: Subject, model: Model): { px: number; n: number } {
  const labels = shapesOn(p, c, image, s).labels;
  const found = foundBy(p, c, image, s, model);
  let [sum, n] = [0, 0];
  for (const y of found) { const own = labels.find((z) => z.id.split("-").pop() === y.id.split("-").pop()); for (const [i, k] of (y.at.points ?? []).entries()) { const t = own?.at.points?.[i]?.at; if (k.at && t) { sum += Math.hypot(k.at[0] - t[0], k.at[1] - t[1]); n += 1; } } }
  return { px: n ? sum / n : 0, n };
}
/** What a model finds of a subject on an image, whether or not an inference run has read it. */
export function foundBy(p: Program, c: Capture, image: Image, s: Subject, model: Model): Shape[] {
  const found = foundOn(p, c, image, s, model);
  return thingsOn(p, c, image, s).slice(0, found.n).map((x, i): Shape => {
    const turned = x.value === s.values.length - 1 && i < found.turned + 1 && found.turned > 0;
    const at = model.task === "keypoints" && s.points?.length ? offKeys(withKeys(s, x, {}), model, x) : geometry(shapeBy(model), x);
    return { id: `${model.id}-${image.i}-${i + 1}`, subject: s.id, value: s.values[turned ? Math.max(0, x.value - 1) : x.value]?.id ?? null, at, layer: model.id, by: model.id, on: model.on, sure: 0.5 + noise(x.seed, 3) * 0.49, review: null };
  });
}

interface OnImage { things: Thing[]; labels: Shape[]; proposals: { id: string; shapes: Shape[] }[]; predictions: { model: Model; shapes: Shape[]; ran: boolean }[] }

/** Everything drawn round a subject's things on one image, in layers. A label is numbered before a proposal, and that before a prediction. */
export function shapesOn(p: Program, c: Capture, image: Image, s: Subject): OnImage {
  return once(p, `shapes/${image.id}/${s.id}`, () => {
    void p.notes;
    const own = editedOn(p, image.id, s.id);
    const ruling = (id: string, seeded: Shape["review"]) => own?.ruled?.[id] ?? seeded;
    const things = thingsOn(p, c, image, s);
    const l = labelingOn(p, image.id, s.id);
    const shape = shapeOn(p, image.id, s);
    if (shape === "whole image") return wholes(p, c, image, s, l);
    const alone = askedOf(p, image, s);
    if (alone) return { things, labels: alone.drew?.[image.i] ?? [], proposals: [], predictions: [] };
    const offers = p.proposals.filter((q) => !q.removed && !q.fresh && !q.inBoxes && q.subject === s.id && q.capture === c.id && q.images.includes(image.i));
    const offered = offers.map((q) => (q.images.length === 1 ? 1 : Math.min(5, Math.max(1, things.length - 2))));
    const kept = things.slice(0, Math.max(0, things.length - offered.reduce((a, b) => a + b, 0)));
    const value = (x: Thing) => s.values[x.value]?.id ?? null;
    const labels: Shape[] = own?.labels ?? (l ? kept.map((x, i) => {
      const agents = l.byAgent.includes(image.i);
      const taken = !agents && i % 7 === 2;
      return {
        id: `${l.id}-${image.i}-${i + 1}`, subject: s.id, value: value(x), at: withKeys(s, x, geometry(shape, x)), layer: "labels", by: agents ? "agent" : l.by, on: l.on, sure: null,
        review: taken ? { what: "Accepted", by: l.by, on: l.on } : null, edited: !agents && i % 7 === 4 ? { by: "p3", on: later(l.on, 4) > TODAY ? TODAY : later(l.on, 4) } : undefined,
      };
    }) : []);
    let from = kept.length;
    const proposals = offers.map((q, k) => {
      const mine = things.slice(from, from + offered[k]);
      from += offered[k];
      return { id: q.id, shapes: mine.map((x, i): Shape => ({ id: `${q.id}-${image.i}-${i + 1}`, subject: s.id, value: value(x), at: withKeys(s, x, geometry(shape, x)), layer: q.id, by: "agent", on: q.on, sure: 0.52 + noise(x.seed, 8) * 0.3, review: ruling(`${q.id}-${image.i}-${i + 1}`, i === 2 ? { what: "Rejected", by: "p1", on: TODAY } : null) })).filter((x) => x.review?.what !== "Accepted") };
    });
    for (const q of p.proposals.filter((x) => x.inBoxes && !x.removed && x.subject === s.id && x.capture === c.id && x.images.includes(image.i))) {
      const of = (x: Shape) => things[Number(x.id.split("-").pop()) - 1];
      proposals.push({ id: q.id, shapes: labels.filter((x) => drawnAs(x.at) === "box" && of(x)?.outline).map((x): Shape => { const id = `${q.id}-${image.i}-${x.id.split("-").pop()}`; return { id, subject: s.id, value: x.value, at: { polygon: of(x).outline }, layer: q.id, by: q.by, on: q.on, sure: 0.6 + noise(of(x).seed, 8) * 0.38, review: ruling(id, null), replaces: x.id }; }).filter((x) => x.review?.what !== "Accepted") });
    }
    for (const q of p.proposals.filter((x) => x.fresh && !x.removed && x.subject === s.id && x.capture === c.id && x.images.includes(image.i))) {
      const held = [...labels, ...proposals.flatMap((x) => x.shapes)].map((x) => middleOf(x.at));
      const bare = things.map((x, i) => ({ x, i })).filter(({ x, i }) => ruling(`${q.id}-${image.i}-${i + 1}`, null) || !held.some(([a, b]) => Math.abs(a - x.x) < Math.max(x.w, 6) && Math.abs(b - x.y) < Math.max(x.h, 6)));
      proposals.push({ id: q.id, shapes: bare.map(({ x, i }): Shape => ({ id: `${q.id}-${image.i}-${i + 1}`, subject: s.id, value: value(x), at: withKeys(s, x, geometry(shape, x)), layer: q.id, by: q.by, on: q.on, sure: 0.55 + noise(x.seed, 8) * 0.43, review: ruling(`${q.id}-${image.i}-${i + 1}`, null) })).filter((x) => x.review?.what !== "Accepted") });
    }
    const predictions = modelsOn(p, s).map((model) => {
      const ran = readOn(p, c, image, model);
      const shapes = ran ? foundBy(p, c, image, s, model).map((x): Shape => ({ ...x, review: ruling(x.id, null) })).filter((x) => x.review?.what !== "Accepted") : [];
      return { model, shapes, ran };
    });
    return { things, labels, proposals, predictions };
  });
}

/** The models that read images for a subject, and whether one of them read an image. */
const modelsOn = (p: Program, s: Subject): Model[] => p.models.filter((m) => m.subject === s.id && p.inferences.some((r) => r.model === m.id));
/** Whether a model has read an image. */
function readOn(p: Program, c: Capture, image: Image, model: Model): boolean {
  return image.i < (readOf(p, model.id).get(c.id) ?? 0) && !image.note.unreadable;
}
/** The same for a subject that is the whole image, where an offer is a level or a name with no shape. */
function wholes(p: Program, c: Capture, image: Image, s: Subject, l: Labeling | null): OnImage {
  if (askedOf(p, image, s)) return { things: [], labels: [], proposals: [], predictions: [] };
  const own = editedOn(p, image.id, s.id);
  const offer = (id: string, layer: string, by: string, on: string, value: number, sure: number): Shape[] => {
    const x: Shape = { id: `${id}-${image.i}`, subject: s.id, value: s.values[value]?.id ?? null, at: {}, layer, by, on, sure, review: own?.ruled?.[`${id}-${image.i}`] ?? null };
    return value < 0 || x.review?.what === "Accepted" ? [] : [x];
  };
  const proposals = p.proposals.filter((q) => !q.removed && q.subject === s.id && q.capture === c.id && q.images.includes(image.i) && (!l || own?.ruled?.[`${q.id}-${image.i}`]))
    .map((q) => ({ id: q.id, shapes: offer(q.id, q.id, q.by, q.on, seenOn(p, c, image, s).by.findIndex((n) => n > 0), 0.6 + noise(seed(image.id), 8) * 0.35) }));
  const predictions = modelsOn(p, s).map((model) => { const ran = readOn(p, c, image, model); return { model, ran, shapes: ran ? offer(model.id, model.id, model.id, model.on, wholeValue(p, c, image, s, model), 0.5 + noise(seed(image.id), 3) * 0.49) : [] }; });
  return { things: [], labels: own?.labels ?? [], proposals, predictions };
}

/** The level or name people gave a whole image, or the model did, as the place of it in the subject's values. */
export function wholeValue(p: Program, c: Capture, image: Image, s: Subject, model: Model | null): number {
  const got = model ? foundOn(p, c, image, s, model) : toldOn(p, c, image, s);
  return got.by.findIndex((n) => n > 0);
}

/** The request the person at work has to rate an image by themselves, where there is one. */
export function askedOf(p: Program, image: Image, s: Subject): Labeling["asked"] | null {
  const l = labelingOn(p, image.id, s.id);
  return l?.asked?.by === p.me && l.images.slice(0, l.asked.images).includes(image.i) ? l.asked : null;
}
/** The value of a whole image as the person at work sees it. Someone asked to rate it by themselves sees their own answer alone. */
export function toldTo(p: Program, c: Capture, image: Image, s: Subject): number {
  const own = askedOf(p, image, s);
  return own ? s.values.findIndex((v) => v.id === own.said?.[image.i]) : wholeValue(p, c, image, s, null);
}
/** Whether two people differ on an image of a labeling and nobody has settled it. */
export const isApart = (l: Labeling, i: number): boolean => { const at = l.images.indexOf(i); return at >= 0 && at < (l.second?.open ?? 0); };
/** Whether two people drew the same on an image: each shape of one lies on a shape of the other with the same value. */
export const drewAlike = (a: Shape[], b: Shape[]): boolean => {
  const size = ({ box, polygon }: Shape["at"]): number => (box ? Math.max(box[2], box[3]) : polygon ? Math.max(...polygon.map((q) => q[0])) - Math.min(...polygon.map((q) => q[0])) : 40);
  const met = (x: Shape, all: Shape[]) => all.some((y) => { const [m, n] = [middleOf(x.at), middleOf(y.at)]; return x.value === y.value && Math.hypot(m[0] - n[0], m[1] - n[1]) < Math.max(size(x.at), size(y.at)) / 2; });
  return a.every((x) => met(x, b)) && b.every((x) => met(x, a));
};
/** The two levels or names people gave an image they differ on. */
export function answersOn(p: Program, l: Labeling, i: number): [string, string] | null {
  const s = index(p).subject.get(l.subject);
  const c = index(p).capture.get(l.capture);
  if (!s || !c || l.shape !== "whole image" || !isApart(l, i)) return null;
  const own = wholeValue(p, c, imageAt(p, c, i), s, null);
  return own < 0 ? null : [s.values[own].id, l.second?.said?.[i] ?? s.values[own > 0 ? own - 1 : own + 1].id];
}

/** The plants a picture was really taken of, whatever it is matched to. */
export const plantsOf = (p: Program, image: Image): Plant[] => image.plants.flatMap((id) => index(p).plant.get(id) ?? []);
