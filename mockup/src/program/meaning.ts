/** The subjects and traits made from the names, with their values, colors and methods. */
import type { Day } from "./dates";
import type { SubjectName, TraitName } from "./names";
import type { Method, Scene, Subject, Trait, TraitKind, Value, Drawn } from "./types";

/** Three states told apart by the color-vision check of the chart skill, in the Savanna Institute's blue, yellow and orange. */
const STATES = ["#3aa7cc", "#bd9a14", "#cc5236"];
/** Levels from the least to the most, so that a worse one is warmer. */
const LEVELS = ["#5fb3ca", "#8fc27a", "#d9c04a", "#e08f3e", "#cc5236"];
const PLAIN = ["#c7b299", "#d7a3c6", "#9fc3a3", "#e0b878"];

/** Every color a value or a subject can be given. */
export const PALETTE = [...new Set([...STATES, ...LEVELS, ...PLAIN])];

/** Words as one lowercase id joined by hyphens. */
export const slug = (...words: string[]): string => words.join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Values with a key for each, from the least to the most where they are levels. */
export const valuesOf = (subject: string, named: string[]): Value[] => {
  const colors = named.length > 3 ? [...LEVELS, ...PLAIN] : STATES;
  return named.map((name, i) => ({ id: `${subject}-${slug(name)}`, name, key: String(i + 1), color: colors[i % colors.length] }));
};
/** How a kind of trait is labeled on an image. The kinds that no image is labeled for have none. */
export const DRAWS: Partial<Record<TraitKind, Drawn>> = { rating: "whole image", category: "whole image", presence: "whole image", count: "box", size: "polygon", percent: "box", date: "box" };
/** What gets labeled for a trait, in colors no other subject has. */
export const subjectFor = (all: Subject[], x: { id: string; name: string; crop: string; lies: Drawn; values: string[]; scene: Scene }): Subject =>
  ({ id: x.id, name: x.name, crop: x.crop, lies: x.lies, scene: x.scene, color: PALETTE.find((c) => !all.some((s) => s.color === c)) ?? PALETTE[all.length % PALETTE.length], values: valuesOf(x.id, x.values) });

/** The subjects of the names given, each with its values and color. */
export function subjectsOf(named: SubjectName[]): Subject[] {
  return named.map((s, i) => {
    return {
      id: s.id, name: s.name, crop: s.crop, lies: s.lies, color: PLAIN[i % PLAIN.length], scene: s.scene, season: s.season, points: s.points,
      values: valuesOf(s.id, s.values),
    };
  });
}

const ALLOWED: Partial<Record<Trait["kind"], number>> = { date: 3, percent: 8 };

/** The traits of the names given, each on its subject, made by a person on a day. */
export function traitsOf(named: TraitName[], subjects: Subject[], by: string, on: Day, inDatabase: boolean): Trait[] {
  return named.map((t): Trait => {
    const subject = subjects.find((s) => s.id === t.subject) ?? null;
    return {
      id: t.id, name: t.name, crop: t.crop, kind: t.kind, means: t.means, subject: subject?.id ?? null, unit: t.unit ?? (t.kind === "percent" ? "%" : ""),
      value: subject?.values.find((v) => v.name === t.value)?.id ?? null, level: t.level ?? 0, allowed: t.allowed ?? ALLOWED[t.kind] ?? 0,
      of: t.of ?? [], range: t.range, mean: t.mean ?? 0, between: t.between ?? 1, within: t.within ?? 0.5, confirmed: { by, on },
      inDatabase, imageVersion: true, repeats: t.kind !== "date", examples: true,
    };
  });
}

/** The step that makes one value of a plant from the values of its images, by the trait's kind. */
export function lastStep(t: Trait): string {
  const last: Record<string, string> = {
    date: `The date it reaches ${t.level}%`, percent: "Median of the plant's images", size: "Mean of the plant's images", count: "Median of the plant's images",
    rating: "The highest level of the plant's images", category: "Most common of the plant's images", presence: "Yes if one image shows it",
  };
  return last[t.kind] ?? "Mean of the plant's images";
}
/** What a method does, one line for a step, before the step that makes one value of a plant's images. */
function stepsFor(t: Trait, s: Subject | null, how: Method["how"], of: string[], shape: Drawn | null): string[] {
  const what = s ? s.name : "";
  const end = lastStep(t);
  if (how === "people") return [`Label each image: ${(s ?? t).name}`, end];
  if (how === "field") return ["Import from the field app"];
  if (how === "traits") return ["Use the plant's values", `Divide ${of[0]} by ${of[1]}`];
  if (how === "points") return ["Separate the plant in the point cloud", "The height of the ground under the plant", t.unit === "m" ? "Measure the height from bottom to top" : "Measure the volume of the canopy"];
  if (shape === "whole image") return [`Predict the ${t.kind === "rating" ? "level" : "class"} of the image`, end];
  if (s?.points?.length && how === "model") return [`Predict the keypoints of each ${what}`, `Measure from the ${s.points[0]} to the ${s.points[s.points.length - 1]} keypoint`, end];
  const middle = t.kind === "date" || t.kind === "percent" ? `Percent that is ${s?.values.find((v) => v.id === t.value)?.name}` : t.kind === "size" ? (shape === "box" ? "Measure the width of each box" : "Measure the width of each polygon") : `Count each ${what}`;
  return [`Predict each ${what}${t.kind === "size" ? (shape === "box" ? " as a box" : " as a polygon") : ""}`, middle, end];
}

/** A version of the method of a trait, from its name's own steps or the usual ones for its kind. */
export function methodOf(t: Trait, named: TraitName, of: string[], subjects: Subject[], model: string | null, version: number, made: Method["made"], now = true, as?: Drawn): Method {
  const how = named.how ?? "people";
  const s = subjects.find((x) => x.id === t.subject) ?? null;
  const shape = ["people", "model", "custom"].includes(how) && s ? (as ?? s.lies) : null;
  return {
    id: `${t.id}-m${version}`, trait: t.id, version, how, shape, model: how === "model" || how === "custom" ? model : null, made, state: now ? "in use" : "earlier",
    steps: named.steps ?? stepsFor(t, s, how, of, shape),
    why: version === 1 ? "The first one confirmed" : (as ? "A polygon follows the edge, a box is wider" : "A lower threshold keeps more of the small ones"), threshold: how === "model" ? Number((0.5 - version * 0.06).toFixed(2)) : null,
  };
}
