import { parseArgs } from "node:util";

import { byLink, cells, commands, counts, dialogs, judged, type Line, looks, notOffered, type Tried, views, ways } from "./checks.ts";
import { CELLS, COMMANDS, PAGES } from "./order.ts";
import { paths } from "./paths.ts";
import { refusals, refused, textsOf } from "./refusals.ts";
import { feel } from "./feel.ts";
import { gone } from "./gone.ts";
import { numbers } from "./numbers.ts";
import { serve } from "./serve.ts";
import { tasks } from "./tasks.ts";
import { seat, type Setting } from "./window.ts";

/** Go through the application as a person would and say what holds. `npm run walk` goes through all of it, `npm run walk -- --only cells --program small` through a part, and `npm run walk -- --only tasks --task 1,23` through those tasks. */

const PROGRAMS = ["first", "empty", "small", "large", "trouble"];
const WIDTHS = [1600, 1280, 1920];
const KINDS = ["cells", "pages", "looks", "counts", "commands", "tasks", "paths", "numbers", "feel", "gone", "refusals"];
const { values: asked } = parseArgs({ options: { version: { type: "string", default: "3" }, layout: { type: "string", default: "A" }, theme: { type: "string", default: "dark" }, program: { type: "string", default: "all" }, only: { type: "string", default: "all" }, task: { type: "string", default: "" }, real: { type: "string", default: "" }, line: { type: "string", default: "" } } });
const among = (said: string, all: string[], what: string): string[] => {
  const got = said === "all" ? all : said.split(",");
  const strange = got.filter((x) => !all.includes(x));
  if (strange.length) throw new Error(`No ${what} is called ${strange.join(" or ")}. There is ${all.join(", ")}.`);
  return got;
};
const versions = among(asked.version, ["1", "2", "3", "4", "5", "6"], "version");
const layouts = among(asked.layout, ["A", "B", "C"], "layout");
const themes = among(asked.theme, ["dark", "light"], "theme");
const programs = among(asked.program, PROGRAMS, "program");
const task = asked.task.split(",").filter(Boolean);
const lineOf = asked.line.split(",").filter(Boolean);
const only = new Set(among(asked.only, KINDS, "kind of check"));

/** What a check finds, or, where a person could not have gone on, one line that does not hold and says where. */
async function guarded(kind: string, where: string, check: () => Promise<Line[]>): Promise<Line[]> {
  try { return await check(); } catch (error) { return [{ kind, where, name: "the walk could not go on", wrong: String(error).split("\n").slice(0, 2).join(" ") }]; }
}

const served = await serve();
const started = Date.now();
const lines: (Line & { set: string })[] = [];
try {
  for (const version of versions) for (const layout of layouts) for (const theme of themes) {
    const set: Setting = { version, layout, theme };
    const name = `version ${version}, layout ${layout}, ${theme}`;
    const put = (all: Line[]) => lines.push(...all.map((x) => ({ ...x, set: name })));
    const first = await seat(served, "first", set, 1600);
    const drawn = new URLSearchParams(await first.page.evaluate(() => location.search));
    await first.close();
    if (drawn.get("version") !== version || drawn.get("layout") !== layout) {
      const none = (kind: string, where: string, what: string): Line => ({ kind, where, name: what, wrong: `${name} is not built` });
      put([...programs.flatMap((p) => CELLS.filter((c) => c.in === p).map((c) => none("cell", p, c.key))), ...PAGES.map((x) => none("page", "all", x.id)), ...COMMANDS.map((c) => none("command", "all", c.name))]);
      continue;
    }
    const tried = new Map<string, Tried[]>();
    const linked = new Set<string>();
    const turned = new Map<string, Awaited<ReturnType<typeof refused>>>();
    const all = await Promise.all(programs.map(async (program) => {
      const own: Line[] = [];
      const s = await seat(served, program, set, 1600);
      if (only.has("cells")) own.push(...await guarded("cell", program, () => cells(s)));
      if (only.has("pages")) own.push(...await guarded("page", program, () => ways(s)), ...await guarded("page", program, () => byLink(s, linked)));
      if (only.has("counts")) own.push(...await guarded("count", program, () => counts(s)));
      if (only.has("commands") || (only.has("tasks") && !task.length) || only.has("pages")) own.push(...await guarded("command", program, async () => { await commands(s, tried); return []; }));
      if (only.has("tasks") && !task.length) own.push(...await notOffered(s, tried));
      if (only.has("tasks") && program !== "first") own.push(...await guarded("task", program, () => tasks(s, task)));
      if (only.has("paths")) own.push(...await guarded("path", program, () => paths(s)));
      if (only.has("numbers") && program !== "first") { await s.startOver(); own.push(...await guarded("number", program, () => numbers(s))); }
      if (only.has("feel") && program !== "first") own.push(...await guarded("feel", program, () => feel(s)));
      if (only.has("gone") && program !== "first") own.push(...await guarded("gone", program, () => gone(s)));
      if (only.has("refusals")) { await s.startOver(); turned.set(program, await refused(s, await textsOf(s, [...await views(s), ...await dialogs(s)]), asked.real, lineOf)); }
      await s.close();
      if (only.has("looks")) for (const wide of WIDTHS) { const t = await seat(served, program, set, wide); own.push(...await guarded("look", `${program} at ${wide}`, () => looks(t, wide))); await t.close(); }
      return own;
    }));
    put(all.flat());
    const led = (id: string) => [...tried].find(([, all]) => all.some((t) => t.led === id))?.[0];
    if (only.has("pages")) put(PAGES.map((x): Line => ({ kind: "page", where: "all", name: `${x.id} by a link`, wrong: linked.has(x.id) || led(x.id) ? null : "no name and no command on any page leads there", how: linked.has(x.id) ? undefined : `by ${led(x.id)}` })));
    if (only.has("commands")) put(judged(tried, layout));
    if (only.has("refusals")) put(refusals(turned, lines.filter((x) => x.kind === "task"), lineOf));
  }
} finally {
  await served.close();
}

const several = new Set(lines.map((x) => x.set)).size > 1;
for (const x of lines) console.log(`${x.wrong ? "fails" : "holds"}  ${x.kind.padEnd(8)}${several ? `${x.set}  ` : ""}${x.where}  ${x.name}${x.wrong ? `: ${x.wrong}` : x.how ? `: ${x.how}` : ""}`);
console.log("");
for (const kind of new Set(lines.map((x) => x.kind))) {
  const own = lines.filter((x) => x.kind === kind);
  const held = own.filter((x) => !x.wrong);
  const ended = (how: string) => `${how} ${held.filter((x) => x.how?.startsWith(how)).length}`;
  console.log(`${kind.padEnd(8)} ${held.length} of ${own.length} hold${kind === "task" ? ` (${["done", "stopped with a step", "not offered"].map(ended).join(", ")})` : ""}`);
}
const held = lines.filter((x) => !x.wrong).length;
console.log(`all      ${held} of ${lines.length} hold, ${lines.length - held} do not, in ${Math.round((Date.now() - started) / 1000)} s`);
process.exitCode = held === lines.length ? 0 : 1;
