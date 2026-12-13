/** The words of the application: numbers, plurals, the states' words from `program.yaml`, and what a word means. */
import { cellOf } from "./design";

/** What fills the braces of a state's words: each brace takes the next of its own list. */
export interface Fills {
  n?: number | string | (number | string)[];
  name?: string | string[];
  date?: string | string[];
  why?: string;
}

/** A value as a list. */
const listed = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
/** A number with its thousands marked, or words as they are. */
export const count = (n: number | string): string =>
  typeof n === "number" ? n.toLocaleString("en-US") : n;

/** Words no count is of, so that a search for what is counted ends at them. */
const ENDS = new Set(["of", "on", "in", "to", "with", "from", "no", "not", "has", "is"]);
const VERBS: Record<string, string> = { match: "matches", fit: "fits", use: "uses", wait: "waits" };
/** The words after a count of one: "images with no scale" is told as "image with no scale". */
function single(words: string): string {
  const all = words.split(" ");
  const at = all.findIndex((x) => ENDS.has(x) || /^[a-z]+s[.,]?$/.test(x));
  if (at < 0 || ENDS.has(all[at])) return words;
  all[at] = all[at].replace(/ies([.,]?)$/, "y$1").replace(/s([.,]?)$/, "$1");
  if (all[at + 1] in VERBS) all[at + 1] = VERBS[all[at + 1]];
  return all.join(" ");
}

/** A count of things, with the word for them. */
export const several = (n: number, word: string): string => `${count(n)} ${word}${n === 1 ? "" : "s"}`;

/** The words of a part in a state, filled in. Every state on the screen is said by this. A count
 *  whose place is filled by a number that is no count, such as a year or a run's, is given as text. */
export function say(key: string, fills: Fills = {}): string {
  const left: Record<string, (number | string)[]> = {
    n: [...listed(fills.n)],
    name: [...listed(fills.name)],
    date: [...listed(fills.date)],
    why: listed(fills.why),
  };
  return cellOf(key).says.replace(/\{(n|name|date|why)\}([^{]*)/g, (_, brace: string, after: string) => {
    const next = left[brace].shift();
    if (next === undefined) throw new Error(`${key} has nothing to fill {${brace}} with`);
    return `${count(next)}${next === 1 ? single(after) : after}`;
  });
}
/** Words with their first letter large, as a name starts. */
export const upper = (x: string): string => x && x[0].toUpperCase() + x.slice(1);

const SUBJECT = "What you label on an image, a leaf or a fruit";
/** What a word of the screen means, where the word alone may not say; its tip shows it wherever it names a tab, a row or a column. */
const EVALUATION = "A result compared with reference measurements";
const VALIDATED = "Within the tolerance on enough of the plants for an orchard and year";
export const MEANS: Partial<Record<string, string>> = {
  Subject: SUBJECT, Subjects: SUBJECT, Confirmed: "The definition and method a person accepted", Evaluate: "Compare a result with reference measurements",
  Evaluation: EVALUATION, Evaluations: EVALUATION, Validated: VALIDATED, "Not validated": VALIDATED,
};
