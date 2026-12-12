import type { Day } from "./dates";
import type { SubjectName, TraitName } from "./names";
import type { Method, Subject, Trait } from "./types";

/** Three states told apart by the color-vision check of the chart skill, in the Savanna Institute's blue, yellow and orange. */
const STATES = ["#3aa7cc", "#bd9a14", "#cc5236"];
/** Levels from the least to the most, so that a worse one is warmer. */
const LEVELS = ["#5fb3ca", "#8fc27a", "#d9c04a", "#e08f3e", "#cc5236"];
const PLAIN = ["#c7b299", "#d7a3c6", "#9fc3a3", "#e0b878"];

/** Every color a value or a subject can be given. */
export const PALETTE = [...new Set([...STATES, ...LEVELS, ...PLAIN])];

export const slug = (...words: string[]): string => words.join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-");

export function subjectsOf(named: SubjectName[]): Subject[] {
  return named.map((s, i) => {
    const colors = s.values.length > 3 ? LEVELS : STATES;
    return {
      id: s.id, name: s.name, crop: s.crop, drawn: s.drawn, color: PLAIN[i % PLAIN.length], scene: s.scene, season: s.season,
      values: s.values.map((name, k) => ({ id: `${s.id}-${slug(name)}`, name, key: /^\d$/.test(name) ? name : String(k + 1), color: colors[k % colors.length] })),
    };
  });
}

const ALLOWED: Partial<Record<Trait["kind"], number>> = { date: 3, percent: 8 };

export function traitsOf(named: TraitName[], subjects: Subject[], by: string, on: Day, inDatabase: boolean): Trait[] {
  return named.map((t): Trait => {
    const subject = subjects.find((s) => s.id === t.subject) ?? null;
    return {
      id: t.id, name: t.name, crop: t.crop, kind: t.kind, means: t.means, subject: subject?.id ?? null, unit: t.unit ?? (t.kind === "percent" ? "%" : ""),
      value: subject?.values.find((v) => v.name === t.value)?.id ?? null, level: t.level ?? 0, levels: t.levels ?? [], allowed: t.allowed ?? ALLOWED[t.kind] ?? 0,
      of: t.of ?? [], mean: t.mean ?? 0, between: t.between ?? 1, within: t.within ?? 0.5, confirmed: { by, on },
      inDatabase, imageVersion: true, repeats: t.kind !== "date", examples: true,
    };
  });
}

const many = (name: string) => `${name.toLowerCase()}s`.replace(/fs$/, "ves");
/** What a method does, one line for a step, before the step that makes one value of a plant's images. */
function stepsFor(t: Trait, s: Subject | null, how: Method["how"], of: string[]): string[] {
  const what = s ? many(s.name) : "";
  const last: Record<string, string> = {
    date: `Find the day ${t.level}% is crossed`, percent: "Take the middle of the plant's images", size: "Take the mean of the plant's images", count: "Take the middle of the plant's images",
    rating: "Take the middle of the plant's images", category: "Take the commonest of the plant's images", presence: "Yes when any image shows one",
  };
  const end = last[t.kind] ?? "Take the mean of the plant's images";
  if (how === "people") return [`Rate each image by its ${(s ?? t).name.toLowerCase()}`, end];
  if (how === "field") return ["Read from the field app"];
  if (how === "traits") return ["Take each plant's values", `Divide ${of[0]} by ${of[1]}`];
  if (how === "points") return ["Cut the plant out of the cloud", "Find the ground under it", t.unit === "m" ? "Measure from the ground to the top" : "Wrap the crown and measure inside"];
  if (s?.drawn === "whole image") return [`Read the ${t.kind === "rating" ? "level" : "name"} from the image`, end];
  const middle = t.kind === "date" || t.kind === "percent" ? `Take the share that is ${s?.values.find((v) => v.id === t.value)?.name.toLowerCase()}` : t.kind === "size" ? "Turn pixels into the unit by the scale" : `Count the ${what}`;
  return [`Find the ${what}`, middle, end];
}

/** A version of the method of a trait, from its name's own steps or the usual ones for its kind. */
export function methodOf(t: Trait, named: TraitName, of: string[], subjects: Subject[], model: string | null, version: number, made: Method["made"], now = true): Method {
  const how = named.how ?? "people";
  return {
    id: `${t.id}-m${version}`, trait: t.id, version, how, model: how === "model" || how === "custom" ? model : null, made, state: now ? "in use" : "earlier",
    steps: named.steps ?? stepsFor(t, subjects.find((s) => s.id === t.subject) ?? null, how, of),
    why: version === 1 ? "The first that was confirmed" : "A lower threshold finds more of the small ones", threshold: how === "model" ? Number((0.5 - version * 0.06).toFixed(2)) : null,
  };
}
