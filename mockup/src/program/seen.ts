import { between, type Day, yearOf } from "./dates";
import { captureYear, index, levelsOf, shownOn } from "./look-up";
import { editedOn, once } from "./memo";
import { noise, seedOf, spread } from "./rand";
import type { Capture, Image, Model, Plant, Program, Subject, Trait, Drawn } from "./types";

/** What is there to be seen, and what a model makes of it. The truth of a plant is worked out from its accession, its
 *  family and itself; an image shows that truth; a model reads the image with the error its score says. */

const seeds = new Map<string, number>();
/** The seed of some words, made once. */
export const seed = (text: string): number => {
  let s = seeds.get(text);
  if (s === undefined) seeds.set(text, (s = seedOf(text)));
  return s;
};

/** How far a plant stands from the middle of its kind, from its family, its accession and its own place. */
function standing(p: Program, plant: Plant, of: string, year: number): { bred: number; own: number } {
  const accession = plant.accession ? index(p).accession.get(plant.accession) : undefined;
  const a = seed(accession?.id ?? plant.id);
  const f = accession?.family ? seed(accession.family) : a;
  const s = seed(of);
  return { bred: 0.6 * spread(f, s, 1) + 0.75 * spread(a, s, 2), own: spread(seed(plant.id), s, year) };
}

/** What a rating of a leaf goes by: the spots on it, which are there whether or not a trait is made of them. */
const SPOTS = "spot";
/** The level of the spots on a leaf that nobody rates, from 0, in the middle and the spread a trait added here gets. */
export const spotsOn = (p: Program, c: Capture, image: Image, plant: Plant): number => {
  const { bred, own } = standing(p, plant, SPOTS, captureYear(p, c));
  return levelOf(MIDDLE.rating[0] + MIDDLE.rating[1] * bred + MIDDLE.rating[2] * own, image, "leaf", 0, 5);
};
/** The level an image shows of a value of so many levels, near the true one. */
const levelOf = (n: number, image: Image, of: string, at: number, most: number): number => Math.max(0, Math.min(most - 1, Math.round(Math.max(1, Math.min(most, n)) + spread(seed(image.id), seed(of), at) * 0.35) - 1));
/** What a plant of a made-up program gives for a trait added here: its middle, and how far accessions and then plants lie from it. */
export const MIDDLE = { rating: [2.4, 1.1, 0.5], count: [24, 6, 3], size: [18, 2.4, 1], percent: [50, 14, 6], "height or volume": [2.4, 0.5, 0.2], number: [12, 2, 1], "from the field": [12, 2, 1], category: [1, 0.6, 0.2], presence: [0.5, 0.4, 0.1] } as const;

/** How large a plant was beside its size a year later. */
const GROWS = 0.89;
/** The true value of a plant for a trait that is a number, a level or the place of a name in its list. */
export function truthOf(p: Program, t: Trait, plant: Plant, year: number): number {
  const grows = t.kind === "height or volume";
  const { bred, own } = standing(p, plant, t.kind === "rating" && index(p).subject.get(t.subject ?? "")?.scene === "leaf" ? SPOTS : t.id, grows ? 0 : year);
  const raw = t.mean + t.between * bred + t.within * own;
  if (t.kind === "rating") return Math.max(1, Math.min(levelsOf(p, t).length, raw));
  if (t.kind === "percent") return Math.max(0, Math.min(100, raw));
  if (t.kind === "category") return Math.max(0, Math.min(2, Math.round(raw)));
  if (t.kind === "presence") return raw > 0.5 ? 1 : 0;
  return Math.max(t.mean * 0.15, raw) * (grows ? GROWS ** (yearOf(p.today) - year) : 1);
}

/** The share of a plant's objects that have changed on a day. */
function shareOn(p: Program, s: Subject, plant: Plant, on: Day): number {
  if (!s.season) return 0;
  const { middle, wide, pace } = s.season;
  const season = Number(on.slice(5, 7)) > 10 ? Number(on.slice(0, 4)) + 1 : Number(on.slice(0, 4));
  const { bred, own } = standing(p, plant, s.id, season);
  return 1 / (1 + Math.exp(-(between(`${season}-${middle}`, on) - bred * wide - own * 1.6) / pace));
}

interface Seen { n: number; by: number[] }
/** The trait of a kind that a subject is measured for. */
const traitOn = (p: Program, s: Subject, kind: Trait["kind"]): Trait | undefined => p.traits.find((t) => t.subject === s.id && t.kind === kind);

/** How many objects of a subject an image shows, and how many have each value. Nothing is drawn for it. */
export function seenOn(p: Program, c: Capture, image: Image, s: Subject): Seen {
  if (image.photo) {
    const own = image.photo.shapes.filter((x) => x.subject === s.id);
    return { n: own.length, by: s.values.map((v) => own.filter((x) => x.value === v.name).length) };
  }
  const plants = shownOn(p, image).filter((x) => x.state !== "dead" && (!c.within || x.crop === s.crop));
  const all = plants.map((plant, k) => onePlant(p, c, image, s, plant, k));
  return { n: all.reduce((t, x) => t + x.n, 0), by: s.values.map((_, i) => all.reduce((t, x) => t + (x.by[i] ?? 0), 0)) };
}

/** The same as people labeled it, which is what they changed where they did. */
export function toldOn(p: Program, c: Capture, image: Image, s: Subject, shape: Drawn = s.lies): Seen {
  const own = editedOn(p, image.id, s.id);
  if (own?.whole !== undefined && (shape === "whole image" || !own.labels)) return { n: own.whole === null ? 0 : 1, by: s.values.map((v) => (v.id === own.whole ? 1 : 0)) };
  if (own?.labels && shape !== "whole image") return { n: own.labels.length, by: s.values.map((v) => own.labels?.filter((x) => x.value === v.id).length ?? 0) };
  return seenOn(p, c, image, s);
}

/** The same for one plant of an image. */
function onePlant(p: Program, c: Capture, image: Image, s: Subject, plant: Plant, at: number): Seen {
  const year = captureYear(p, c);
  const wobble = spread(seed(image.id), seed(s.id), at);
  const whole = (n: number): Seen => ({ n, by: s.values.length ? s.values.map((_, i) => (i === 0 ? n : 0)) : [] });
  if (s.season) {
    const n = Math.round(s.season.many + 12 * wobble);
    const last = Math.round(n * shareOn(p, s, plant, c.day));
    const turning = Math.min(n - last, Math.round(n * shareOn(p, s, plant, c.day) * (1 - shareOn(p, s, plant, c.day)) * 1.6));
    return { n, by: s.scene === "branch" ? [n - last - turning, turning, last] : [n - last, last, 0] };
  }
  if (s.lies === "whole image") {
    const t = p.traits.find((x) => x.subject === s.id);
    if (!t) return { n: 0, by: [] };
    const n = truthOf(p, t, plant, year);
    const on = t.kind === "rating" ? levelOf(n, image, s.scene === "leaf" ? s.scene : s.id, at, s.values.length) : Math.max(0, Math.min(s.values.length - 1, n));
    return { n: 1, by: s.values.map((_, i) => (i === on ? 1 : 0)) };
  }
  const percent = traitOn(p, s, "percent");
  if (percent) {
    const n = s.scene === "leaf" ? 2 : 10;
    if (s.scene === "leaf") return { n, by: [1, 1] };
    const last = Math.round((n * truthOf(p, percent, plant, year)) / 100);
    return { n, by: [n - last, last] };
  }
  const counted = traitOn(p, s, "count");
  if (counted) {
    const n = Math.max(1, Math.round(truthOf(p, counted, plant, year) * (1 + wobble * 0.05)));
    const name = traitOn(p, s, "category");
    const of = name ? truthOf(p, name, plant, year) : s.values.length === 2 ? -1 : 0;
    return { n, by: s.values.map((_, i) => (of < 0 ? (i === 1 ? Math.round(n * 0.3) : n - Math.round(n * 0.3)) : i === of ? n : 0)) };
  }
  const there = traitOn(p, s, "presence");
  if (there) {
    const rated = p.subjects.find((x) => x.scene === s.scene && x.crop === s.crop && x.lies === "whole image");
    const has = rated ? onePlant(p, c, image, rated, plant, at).by[0] === 0 : truthOf(p, there, plant, year) > 0;
    return whole(has ? 1 + Math.floor(noise(seed(plant.id), 5) * 3) : 0);
  }
  if (s.scene === "leaf" || s.scene === "mosaic") return whole(1);
  return whole(9 + Math.floor(noise(seed(image.id), 3) * 4));
}

/** What a model finds of it: some are missed, a few are given the value beside their own. `missed` and `turned` say how many. From a lower confidence it misses fewer. */
export function foundOn(p: Program, c: Capture, image: Image, s: Subject, model: Model, from: number | null = model.threshold): Seen & { missed: number; turned: number } {
  return once(p, `found/${model.id}/${image.id}/${from}`, () => {
    const seen = seenOn(p, c, image, s);
    const weak = 1 - model.score;
    const dice = noise(seed(image.id), seed(model.id));
    if (s.lies === "whole image") {
      const on = seen.by.findIndex((n) => n > 0);
      const turned = on >= 0 && dice < weak * 1.1 ? 1 : 0;
      const to = turned ? (on === 0 ? 1 : on - 1) : on;
      return { n: seen.n, by: seen.by.map((_, i) => (i === to ? 1 : 0)), missed: 0, turned };
    }
    const missed = Math.min(seen.n, Math.round(seen.n * weak * dice * 1.9 * ((from ?? 1) / (model.threshold ?? 1))));
    const by = [...seen.by];
    for (let left = missed, i = 0; left > 0 && i < by.length; i += 1) { const off = Math.min(by[i], left); by[i] -= off; left -= off; }
    const turned = by.length > 1 && by[by.length - 1] > 1 ? Math.round(by[by.length - 1] * weak * 2.6 * noise(seed(model.id), seed(image.id))) : 0;
    if (turned) { by[by.length - 1] -= turned; by[by.length - 2] += turned; }
    return { n: seen.n - missed, by, missed, turned };
  });
}

/** How far a model's size of a plant's thing is off, as a share of it. */
export const sizeError = (image: string, model: Model | null): number => (model?.task === "detection" ? BOXED : 0) + spread(seed(image), model ? seed(model.id) : 1, 9) * (model ? (1 - model.score) * 0.62 : 0.01);
/** How much larger a thing is by its box than by its polygon, as a share of it. */
const BOXED = 0.06;
