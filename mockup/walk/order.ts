import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parse } from "yaml";

import { DESIGN } from "../vite.config.ts";

/** What the design's files ask for, read as they stand, so that a row added there is a row the walk asks for. */

const read = (name: string): string => readFileSync(join(DESIGN, name), "utf8");

interface Raw { never?: string; nothing?: string; in: string; at: string; says?: string; step?: string; opens?: string; end?: string }
export interface Cell extends Raw { key: string; part: string }
const program = parse(read("program.yaml")) as { parts: { part: string; cells: Record<string, Raw>; also?: (Raw & { state: string })[] }[]; not_offered: Record<string, { in: string[]; without: string }> };
/** Every part with the states the design gives it. */
export const PARTS = program.parts;
export const CELLS: Cell[] = program.parts.flatMap(({ part, cells, also = [] }) =>
  [...Object.entries(cells), ...also.map((c) => [c.state, c] as [string, Raw])].filter(([, c]) => !c.never).map(([state, c]) => ({ ...c, key: `${part}/${state}`, part })));
/** What some programs are not offered: a task's number, the programs, and what must be on no page of theirs. */
export const NOT_OFFERED = Object.entries(program.not_offered).map(([task, x]) => ({ task: Number(task), in: x.in, without: x.without }));

const parts = parse(read("questions/parts.yaml")) as { parts: { name: string; rests_on?: { to: string; may_lack?: string }[] }[] };
/** What each part is made from, by name. */
export const LINKS: [from: string, to: string][] = parts.parts.flatMap((x) => (x.rests_on ?? []).filter((y) => y.to !== "any").map((y): [string, string] => [x.name, y.to]));

export interface PageRow { id: string; place: string; name: string; row: string; acts: string[] }
const screens = parse(read("screens.yaml")) as { pages: PageRow[]; panes: PageRow[] };
export const PAGES = screens.pages;
export const PANES = screens.panes;

const sheet = read("design-sheet.md");
/** The lines of the design sheet under a heading. */
const under = (title: string): string[] => { const from = sheet.indexOf(`\n## ${title}`); const to = sheet.indexOf("\n## ", from + 4); return sheet.slice(from, to < 0 ? undefined : to).split("\n"); };
/** The cells of the rows of a table. */
const rows = (lines: string[]): string[][] => lines.filter((x) => /^\|(?!-)/.test(x)).map((x) => x.split("|").slice(1, -1).map((y) => y.trim()));

/** Every command of the sheet's table, with its icon and its key. A row that names several gives each in turn. */
export const COMMANDS = rows(under("The commands")).slice(1).flatMap(([names, icons, keys]) => {
  const [n, i, k] = [names, icons, keys].map((x) => x.split(",").map((y) => y.trim()));
  return n.map((name, at) => ({ name, icon: i[at] ?? i[0], key: k[at] ?? "" }));
});
/** A task, and the most actions each of the ways it is done may take in version 3. */
export interface Task { task: number; words: string; most: number[] }
/** What the sheet writes under Most: one number for each way of doing it, or one for each version, which then holds its ways as they are. */
function mostOf(text: string): number[] {
  const byVersion = [...text.matchAll(/((?:\d(?:, | and )?)+): (\d+)/g)];
  if (byVersion.length) return byVersion.filter(([, who]) => /3/.test(who)).map(([, , n]) => Number(n));
  return text.split(",").map((x) => x.trim()).filter(Boolean).map((x) => (/^\d/.test(x) ? parseInt(x, 10) : NaN));
}
export const TASKS: Task[] = rows(under("The tasks")).filter(([n]) => /^\d/.test(n)).flatMap(([n, words, most]) => n.split(",").map((x) => ({ task: Number(x), words, most: mostOf(most) })));
export const PATHS = rows(under("The paths")).slice(1).map(([name]) => name);
/** The number of every task of `feature-list.md`. */
export const FEATURES = [...read("feature-list.md").matchAll(/^### (\d+)\./gm)].map((x) => Number(x[1]));
/** The lines of `refusals.md` a script can check, each by its number. */
export const REFUSALS = rows(read("refusals.md").split("\n")).filter(([n, , how]) => /^R\d+$/.test(n) && /\b(walk|text)\b/.test(how ?? "")).map(([id, words]) => ({ id, words }));
