/** Reach every page of every program by a layout's own way around, and say which page was reached, which has nothing to open it from, and which said an error. `node walk/ways.ts --layout B --wide 1920`. */
import { parseArgs } from "node:util";

import { PAGES } from "./order.ts";
import { person } from "./person.ts";
import { serve } from "./serve.ts";
import { type Seat, seat } from "./window.ts";

const { values: asked } = parseArgs({ options: { layout: { type: "string", default: "B" }, wide: { type: "string", default: "1920" }, program: { type: "string", default: "empty,small,large,trouble" } } });
const wide = Number(asked.wide);

/** The page a command opens, and the pages it stands on, nearest first. */
const BY_COMMAND: Record<string, [string, string[]]> = {
  "training/new": ["New training run", ["training/runs", "training/models"]],
  "inference/new": ["Run inference", ["inference/runs", "training/models"]],
  compare: ["Compare", ["training/models", "annotate/labels", "project/orchards", "results/traits", "training/runs"]],
};
/** The rows of the tree whose things open a page that has no row of its own. */
const UNDER: Record<string, string[]> = {
  "project/orchard": ["project/orchards"], "project/plant": ["project/orchards"], "project/trait": ["project/traits"],
  "annotate/image": ["annotate/queue", "annotate/labels", "project/images"], "annotate/cloud": ["project/images"],
  "training/run": ["training/runs"], "training/model": ["training/models"], "results/trait": ["results/traits"], "results/evaluation": ["results/traits"],
};
/** The pages in the menu of the project's name. */
const MENU: Record<string, string> = { "project/files": "Files", "project/settings": "Settings" };

type Reached = "reached" | string;
/** What a page that nothing in the program can open is said to have. */
const NONE = "nothing to open it from";

/** The page the window shows. */
const pageNow = (s: Seat): Promise<string> => s.page.evaluate(() => window.mockup.app.getState().here.page);

/** Reach a page in layout B: by its row of the tree, a thing under a row, a command of a page, or the project's menu. */
async function inTree(s: Seat, target: string): Promise<Reached> {
  const me = person(s);
  const row = (page: string) => s.page.locator(`[data-tree="${page}"]`);
  if (target === "projects") { await me.click('.top [data-to="projects"]'); return (await pageNow(s)) === target ? "reached" : "the logo does not lead to Projects"; }
  if (MENU[target]) { await me.click('.top [aria-label="Project"]'); await me.click(`.menu .menu-item:has-text("${MENU[target]}")`); return (await pageNow(s)) === target ? "reached" : `the project's menu does not lead to ${MENU[target]}`; }
  if (await row(target).count()) { await row(target).click(); return (await pageNow(s)) === target ? "reached" : "its row does not open it"; }
  if (BY_COMMAND[target]) {
    const [name, from] = BY_COMMAND[target];
    let why = "";
    for (const page of from) {
      if (!await row(page).count()) continue;
      await row(page).click();
      const b = s.page.locator(`:is(.tab-row, [data-page]) [data-command="${name}"]:visible`);
      if (!await b.count()) continue;
      if (await b.first().getAttribute("aria-disabled")) { why ||= (await b.first().getAttribute("data-why")) ?? ""; continue; }
      await b.first().click(); await s.settle();
      if ((await pageNow(s)) === target) return "reached";
    }
    return why ? `${NONE}: ${name} cannot act, ${why}` : `no ${name} opens it`;
  }
  for (const page of UNDER[target] ?? []) {
    const group = s.page.locator(`[data-tree-group="${page}"]`);
    if (!await group.count()) continue;
    const fold = group.locator('[data-tree] .tree-fold[aria-expanded="false"]');
    if (await fold.count()) { await fold.click(); await s.settle(); }
    const deep = ["project/plant", "annotate/image", "results/evaluation"].includes(target);
    const rows = group.locator(deep ? "[data-tree-thing]" : '[data-tree-thing][data-depth="1"]');
    for (let i = 0; i < Math.min(60, await rows.count()); i += 1) {
      const thing = rows.nth(i);
      await thing.click(); await s.settle();
      if ((await pageNow(s)) === target) return "reached";
      const kids = thing.locator('.tree-fold[aria-expanded="false"]');
      if (deep && await kids.count()) { await kids.click(); await s.settle(); }
    }
  }
  return NONE;
}

/** The page a page that has no place in the menu is opened from in layout C. */
const FROM: Record<string, string> = {
  "project/trait": "project/traits", "annotate/image": "project/plant", "annotate/cloud": "project/plant",
  "training/run": "training/runs", "training/model": "training/models", "results/trait": "results/traits", "results/evaluation": "results/trait",
};

/** Reach a page in layout C: by the panel's menu, the field and its path, a name on the page the panel shows, or a command of it. */
async function inField(s: Seat, target: string, depth = 0): Promise<Reached> {
  const me = person(s);
  const there = async () => (await pageNow(s)) === target;
  if (target === "projects") { await me.click('.top [data-to="projects"]'); return (await there()) ? "reached" : "the logo does not lead to Projects"; }
  if (MENU[target]) { await me.click('.top [aria-label="Project"]'); await me.click(`.menu .menu-item:has-text("${MENU[target]}")`); return (await there()) ? "reached" : `the project's menu does not lead to ${MENU[target]}`; }
  const listed = async (page: string): Promise<boolean> => {
    await me.click('[aria-label="Page"]');
    const item = s.page.locator(".menu .menu-item").filter({ hasText: new RegExp(`^${(PAGES.find((x) => x.id === page)?.name ?? page).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) });
    if (!await item.count()) { await s.page.keyboard.press("Escape"); return false; }
    await item.first().click(); await s.settle();
    return (await pageNow(s)) === page;
  };
  if (await listed(target)) return "reached";
  if (target === "project/orchard" || target === "project/plant") {
    const steps = s.page.locator(".path .chip");
    if (await steps.count()) { await steps.first().click(); await s.settle(); }
    const farm = s.page.locator(".ground-farm:has(.farm-orchard)");
    if (!await farm.count()) return NONE;
    await farm.first().click(); await s.settle();
    const o = s.page.locator(".ground-orchard");
    if (await o.count()) { await o.first().click(); await s.settle(); }
    if (target === "project/orchard") { await s.page.locator(".path .chip").last().click(); await s.settle(); return (await there()) ? "reached" : "the orchard's step of the path does not open it"; }
    await pickPlant(s, ".ground .field");
    return (await there()) ? "reached" : "a plant of the field does not open it";
  }
  if (BY_COMMAND[target]) {
    const [name, from] = BY_COMMAND[target];
    let why = "";
    for (const page of from) {
      if (!await listed(page)) continue;
      const b = s.page.locator(`:is(.side-head, .field-bar, [data-page]) [data-command="${name}"]:visible`);
      if (!await b.count()) continue;
      if (await b.first().getAttribute("aria-disabled")) { why ||= (await b.first().getAttribute("data-why")) ?? ""; continue; }
      await b.first().click(); await s.settle();
      if (await there()) return "reached";
    }
    return why ? `${NONE}: ${name} cannot act, ${why}` : `no ${name} opens it`;
  }
  const from = FROM[target];
  if (!from || depth > 3) return NONE;
  const up = await inField(s, from, depth + 1);
  if (up !== "reached") return up.startsWith(NONE) ? up : `on the way through ${from}: ${up}`;
  const cloud = s.page.locator('.ground [data-to="annotate/cloud"]');
  if (target === "annotate/cloud" && await cloud.count()) { await cloud.first().click(); await s.settle(); if (await there()) return "reached"; }
  const picture = s.page.locator(".ground-picture");
  if (target === "annotate/image" && await picture.count()) { await picture.first().click(); await s.settle(); if (await there()) return "reached"; }
  const link = s.page.locator(`[data-page] [data-to="${target}"]`);
  const follow = async (): Promise<boolean> => { for (let i = 0; i < Math.min(6, await link.count()); i += 1) { if (!await link.nth(i).isVisible()) continue; await link.nth(i).click(); await s.settle(); return there(); } return false; };
  if (await follow()) return "reached";
  if (from === "project/orchard") {
    for (let i = 1; i < await s.page.locator(".ground-orchard").count() || i < 8; i += 1) {
      await s.page.locator(".path .chip").first().click(); await s.settle();
      const o = s.page.locator(".ground-orchard");
      if (i >= await o.count()) break;
      await o.nth(i).click(); await s.settle();
      if (await follow()) return "reached";
    }
  }
  return NONE;
}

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

/** The page a page that is in no row is opened from in layout A, by a name on it. */
const FROM_A: Record<string, string> = {
  "project/orchard": "project/orchards", "project/plant": "project/orchard", "project/trait": "project/traits", "annotate/cloud": "project/orchard",
  "training/run": "training/runs", "training/model": "training/models", "results/trait": "results/traits", "results/evaluation": "results/trait",
};

/** Reach a page in layout A: by its place and its row, a name on the page it is opened from, a command of the thin row, or the project's menu. */
async function onTop(s: Seat, target: string, depth = 0): Promise<Reached> {
  const me = person(s);
  const there = async () => (await pageNow(s)) === target;
  if (target === "projects") { await me.click('.top [data-to="projects"]'); return (await there()) ? "reached" : "the logo does not lead to Projects"; }
  if (MENU[target]) { await me.click('.top [aria-label="Project"]'); await me.click(`.menu .menu-item:has-text("${MENU[target]}")`); return (await there()) ? "reached" : `the project's menu does not lead to ${MENU[target]}`; }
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
      if (!await inRow("project/orchards")) return NONE;
      const orchards = s.page.locator('[data-page] [data-to="project/orchard"]');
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
  if (target === "project/plant" && !await link.count()) await pickPlant(s, "[data-page] .field");
  for (let i = 0; i < Math.min(8, await link.count()); i += 1) { if (!await link.nth(i).isVisible()) continue; await link.nth(i).click(); await s.settle(); if (await there()) return "reached"; break; }
  return NONE;
}

const WAYS: Record<string, (s: Seat, target: string) => Promise<Reached>> = { A: onTop, B: inTree, C: inField };
const way = WAYS[asked.layout];
if (!way) throw new Error(`No way around is written for layout ${asked.layout}. There is ${Object.keys(WAYS).join(", ")}.`);

const served = await serve();
let bad = 0;
try {
  for (const program of asked.program.split(",")) {
    const s = await seat(served, program, { version: "3", layout: asked.layout, theme: "dark" }, wide);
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
console.log(`ways     layout ${asked.layout} at ${wide}: ${bad} pages not reached or with an error`);
process.exitCode = bad ? 1 : 0;
