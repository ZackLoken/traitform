import { cellOf } from "./design";

/** What fills the braces of a state's words: each brace takes the next of its own list. */
export interface Fills {
  n?: number | string | (number | string)[];
  name?: string | string[];
  date?: string | string[];
  why?: string;
}

const listed = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
export const count = (n: number | string): string =>
  typeof n === "number" ? n.toLocaleString("en-US") : n;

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
  return cellOf(key).says.replace(/\{(n|name|date|why)\}/g, (_, brace: string) => {
    const next = left[brace].shift();
    if (next === undefined) throw new Error(`${key} has nothing to fill {${brace}} with`);
    return count(next);
  });
}
