/** Reach every page of every program by its places, rows, names and commands, and say which page was reached, which has nothing to open it from, and which said an error. `node walk/ways.ts --wide 1920`. */
import { parseArgs } from "node:util";

import { PAGES } from "./order.ts";
import { person } from "./person.ts";
import { serve } from "./serve.ts";
import { type Seat, seat } from "./window.ts";

const { values: asked } = parseArgs({ options: { wide: { type: "string", default: "1920" }, program: { type: "string", default: "empty,small,large,trouble" } } });
const wide = Number(asked.wide);

/** The page a command opens, and the pages it stands on, nearest first. */
const BY_COMMAND: Record<string, [string, string[]]> = {
  "training/new": ["New training run", ["training/runs", "training/models"]],
  "inference/new": ["Run inference", ["inference/runs", "training/models"]],
  compare: ["Compare", ["training/models", "annotate/labels", "home/orchards", "results/traits", "training/runs"]],
};
/** The pages in the menu of the institution's name. */
const MENU: Record<string, string> = { "home/files": "Files", "home/settings": "Settings" };

type Reached = "reached" | string;
/** What a page that nothing in the program can open is said to have. */
const NONE = "nothing to open it from";

/** The page the window shows. */
const pageNow = (s: Seat): Promise<string> => s.page.evaluate(() => window.mockup.app.getState().here.page);

/** Pick a plant on the field drawn in a place, where the pointer finds one. */
async function pickPlant(s: Seat, field: string): Promise<void> {
  const box = await s.page.locator(field).first().boundingBox();
  for (let k = 0; box && k < 400; k += 1) {
    const [x, y] = [box.x + box.width * (0.1 + 0.8 * ((k % 20) / 19)), box.y + box.height * (0.15 + 0.7 * (Math.floor(k / 20) / 19))];
    await s.page.mouse.move(x, y);
    if (!await s.page.locator(`${field} .map-tip`).count()) continue;
    await s.page.mouse.click(x, y); await s.settle();
    return;
  }
}

/** The page a page that is in no row is opened from, by a name on it. */
const FROM_A: Record<string, string> = {
  "home/orchard": "home/orchards", "home/plant": "home/orchard", "home/trait": "home/traits", "annotate/cloud": "home/orchard",
  "training/run": "training/runs", "training/model": "training/models", "results/trait": "results/traits", "results/evaluation": "results/trait",
};

/** Reach a page: by its place and its row, a name on the page it is opened from, a command of the thin row, or the institution's menu. */
async function onTop(s: Seat, target: string, depth = 0): Promise<Reached> {
  const me = person(s);
  const there = async () => (await pageNow(s)) === target;
  if (target === "views") { await me.click('.top [data-to="views"]'); return (await there()) ? "reached" : "the logo does not lead to Saved views"; }
  if (MENU[target]) { await me.click('.top [aria-label="Institution"]'); await me.click(`.menu .menu-item:has-text("${MENU[target]}")`); return (await there()) ? "reached" : `the institution's menu does not lead to ${MENU[target]}`; }
  const row = PAGES.find((x) => x.id === target);
  const inRow = async (id: string): Promise<boolean> => {
    const r = PAGES.find((x) => x.id === id);
    if (!r || r.row !== "yes") return false;
    await s.page.locator("nav.places").getByRole("button", { name: r.place, exact: true }).click(); await s.settle();
    const chip = s.page.locator(".thin nav .chip").filter({ hasText: new RegExp(`^${r.name}`) });
    if (!await chip.count()) return false;
    await chip.first().click(); await s.settle();
    return (await pageNow(s)) === id;
  };
  if (row && await inRow(target)) return "reached";
  if (BY_COMMAND[target]) {
    const [name, from] = BY_COMMAND[target];
    let why = "";
    for (const page of from) {
      if (!await inRow(page)) continue;
      const b = s.page.locator(`:is(.thin, [data-page]) [data-command="${name}"]:visible`);
      if (!await b.count()) continue;
      if (await b.first().getAttribute("aria-disabled")) { why ||= (await b.first().getAttribute("data-why")) ?? ""; continue; }
      await b.first().click(); await s.settle();
      if (await there()) return "reached";
    }
    return why ? `${NONE}: ${name} cannot act, ${why}` : `no ${name} opens it`;
  }
  const from = FROM_A[target];
  if (!from || depth > 3) return NONE;
  if (target === "annotate/cloud") {
    for (let i = 0; i < 12; i += 1) {
      if (!await inRow("home/orchards")) return NONE;
      const orchards = s.page.locator('[data-page] [data-to="home/orchard"]');
      if (i >= await orchards.count()) return NONE;
      await orchards.nth(i).click(); await s.settle();
      const cloud = s.page.locator('[data-page] [data-to="annotate/cloud"]');
      if (await cloud.count()) { await cloud.first().click(); await s.settle(); if (await there()) return "reached"; }
    }
    return NONE;
  }
  const up = await onTop(s, from, depth + 1);
  if (up !== "reached") return up.startsWith(NONE) ? up : `on the way through ${from}: ${up}`;
  const link = s.page.locator(`[data-page] [data-to="${target}"]`);
  if (target === "home/plant" && !await link.count()) await pickPlant(s, "[data-page] .field");
  for (let i = 0; i < Math.min(8, await link.count()); i += 1) { if (!await link.nth(i).isVisible()) continue; await link.nth(i).click(); await s.settle(); if (await there()) return "reached"; break; }
  return NONE;
}

const way = onTop;

const served = await serve();
let bad = 0;
try {
  for (const program of asked.program.split(",")) {
    const s = await seat(served, program, { version: "3", theme: "dark" }, wide);
    const said: string[] = [];
    for (const { id } of PAGES) {
      s.errors.length = 0;
      let how: Reached;
      try { how = await way(s, id); } catch (error) { how = String((error as Error).message).split("\n")[0].slice(0, 120); }
      const wrong = s.errors[0] ? `the console says ${s.errors[0]}` : null;
      const none = how.startsWith(NONE);
      if (wrong || (how !== "reached" && !none)) bad += 1;
      said.push(`${wrong ? "fails" : how === "reached" ? "holds" : none ? "none " : "fails"}  ${program}  ${id}${how === "reached" ? "" : `: ${how}`}${wrong ? `; ${wrong}` : ""}`);
    }
    console.log(said.join("\n"));
    await s.close();
  }
} finally {
  await served.close();
}
console.log(`ways     at ${wide}: ${bad} pages not reached or with an error`);
process.exitCode = bad ? 1 : 0;
