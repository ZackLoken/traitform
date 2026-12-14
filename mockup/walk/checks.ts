/** The checks of the cells, pages, looks, counts and commands. */
import type { Carrier } from "../src/states/cells.ts";
import { type Cell, CELLS, COMMANDS, NOT_OFFERED, PAGES, PANES } from "./order.ts";
import { type Answer, type Asked, commandsShown, findState, hollow, type Shown, sight, spoiled, wordsOfPage } from "./see.ts";
import type { Seat, To } from "./window.ts";

/** One thing asked and what came of it: nothing wrong when it holds. */
export interface Line { kind: string; where: string; name: string; wrong: string | null; how?: string }
const PANE = new Set(PANES.map((x) => x.id));
/** The page a program opens on. */
const HOME = "home/overview";
/** The address of a page or of a pane over the first page. */
const addressOf = (at: string): To => (PANE.has(at) ? { page: HOME, panes: [at] } : { page: at });

/** The words of a cell with its braces filled, worked out from the file and not by the application. */
function filled(cell: Cell, fills: Carrier["fills"]): string {
  const left = Object.fromEntries(Object.entries(fills).map(([k, x]) => [k, Array.isArray(x) ? [...x] : [x]]));
  return (cell.says ?? "").replace(/\{(\w+)\}([^{]*)/g, (_, k: string, after: string) => { const x = left[k]?.shift(); return `${typeof x === "number" ? x.toLocaleString("en-US") : String(x ?? `{${k}}`)}${x === 1 ? ofOne(after) : after}`; }).replace(/\s+/g, " ").trim();
}
/** What follows a count of one: the first word that is told of several is told of one, with the verb after it. */
function ofOne(after: string): string {
  const all = after.split(" ");
  const at = all.findIndex((x) => /^(of|on|in|to|with|from|no|not|has|is)$/.test(x) || /^[a-z]+s[.,]?$/.test(x));
  if (at < 0 || !/s[.,]?$/.test(all[at]) || ["has", "is"].includes(all[at])) return after;
  all[at] = all[at].replace(/ies([.,]?)$/, "y$1").replace(/s([.,]?)$/, "$1");
  if (["match", "fit", "use", "wait"].includes(all[at + 1])) all[at + 1] += all[at + 1] === "match" ? "es" : "s";
  return all.join(" ");
}

/** Every state of `program.yaml` this program is to show, on the page it is to be on. */
export async function cells(seat: Seat): Promise<Line[]> {
  const carried = await seat.carriers();
  const address = () => seat.page.evaluate(() => location.search);
  const words = () => seat.page.evaluate(() => document.body.innerText);
  const out: Line[] = [];
  for (const cell of CELLS.filter((c) => c.in === seat.program)) {
    const line = (wrong: string | null) => out.push({ kind: "cell", where: seat.program, name: cell.key, wrong });
    if (cell.nothing) {
      await seat.go(addressOf(cell.at));
      const words = await seat.page.evaluate(wordsOfPage, PANE.has(cell.at) ? cell.at : null);
      const there = new RegExp(`\\b${cell.part.replace(/y$/, "(y|ie)")}s?\\b`, "i").exec(words);
      line(there ? `${cell.at} names it: ${there[0]}` : null);
      continue;
    }
    const c = carried[cell.key];
    if (!c) { line("nothing in this program is in this state"); continue; }
    await seat.go(c.to as To);
    const asked: Asked = { key: cell.key, words: filled(cell, c.fills), step: cell.step, end: cell.end, click: !!cell.opens };
    const was = [await address(), cell.opens && await words()].join();
    const got: Answer = await seat.page.evaluate(findState, asked);
    await seat.settle();
    const now = new URLSearchParams(await address());
    const wrong = !got.words ? [`"${asked.words}" is not in view on ${cell.at}${got.near ? `, which says: ${got.near}` : ""}`] : [
      ...(got.step === "works" ? [] : [`${cell.step} beside it ${got.step}`]), ...(got.end ? [] : [`it does not say: ${cell.end}`]),
      ...(!cell.opens ? [] : !got.link ? [`its words are no link, and should open ${cell.opens}`] : was === [await address(), await words()].join() || (c.go && now.get("page") !== c.go.page) ? [`its words do not lead to ${cell.opens}`] : []),
    ];
    line(wrong.length ? wrong.join("; ") : null);
  }
  return out;
}

/** Every page of the row, reached as a person reaches it, and the panes by their buttons and keys. */
export async function ways(seat: Seat): Promise<Line[]> {
  const out: Line[] = [];
  const line = (name: string, wrong: string | null) => out.push({ kind: "page", where: seat.program, name, wrong });
  const { page } = seat;
  await seat.go({ page: HOME });
  const tree = !(await page.locator("nav.places").count());
  for (const row of PAGES.filter((x) => x.row === "yes" && seat.program !== "first")) {
    if (tree) {
      const own = page.locator(`[data-tree="${row.id}"]`);
      if (!(await own.count())) continue;
      await own.click();
      await seat.settle();
      const at = await seat.at();
      line(`${row.id} by the tree`, at !== row.id ? `it led to ${at}` : null);
      continue;
    }
    await page.locator("nav.places").getByRole("button", { name: row.place, exact: true }).click();
    await page.locator(".thin nav").getByRole("button", { name: new RegExp(`^${row.name}`) }).first().click();
    await seat.settle();
    const at = await seat.at();
    const on = (await page.locator(".thin nav [aria-current=page]").innerText()).split("\n")[0].trim();
    line(`${row.id} by the row`, at !== row.id ? `it led to ${at}` : on !== row.name ? `the row says ${on}` : null);
  }
  for (const [id, name] of seat.program === "first" ? [] : [["views", "Saved views"], ["home/files", "Files"], ["home/settings", "Settings"]]) {
    await page.locator(".top").getByRole("button", { name: "Institution", exact: true }).first().click();
    await page.getByRole("menu").getByRole("menuitem", { name, exact: true }).click();
    await seat.settle();
    const at = await seat.at();
    line(`${id} by the institution's name`, at === id ? null : `it led to ${at}`);
  }
  for (const pane of PANES.filter((x) => seat.program !== "first" || x.id === "help")) {
    await seat.go({ page: HOME });
    const button = page.locator(".top").getByRole("button", { name: new RegExp(`^${pane.name}`) });
    const shown = page.locator(pane.id === "search" ? "[role=dialog]" : `[data-pane="${pane.id}"]`);
    const key = { agent: "Control+j", help: "F1", search: "Control+k" }[pane.id];
    const wrong: string[] = [];
    await button.click();
    await seat.settle();
    if (await shown.isVisible()) {
      if (pane.id === "search") await page.keyboard.press("Escape"); else await button.click();
      await seat.settle();
      if (await shown.isVisible()) wrong.push("it does not close");
    } else wrong.push("its button does not open it");
    if (key && !wrong.length) { await page.keyboard.press(key); await seat.settle(); if (!(await shown.isVisible())) wrong.push(`${key} does not open it`); }
    await page.keyboard.press("Escape");
    line(`${pane.id}, a pane`, wrong.join("; ") || null);
  }
  return out;
}

/** The pages a name leads to, found by clicking one name for each from every page that has some. */
export async function byLink(seat: Seat, reached: Set<string>): Promise<Line[]> {
  const out: Line[] = [];
  const asked = new Set<string>();
  const waits: To[] = PAGES.filter((x) => seat.program !== "first" ? x.row === "yes" || x.id === "views" : x.id === HOME).map((x) => ({ page: x.id }));
  if (seat.program !== "first") waits.push({ page: "home/overview", panes: ["notifications", "agent"] }, ...await seat.ask((p) => p.selections.slice(0, 1).map((x) => ({ page: "home/plant", of: x.plant }))));
  const come = async (to: To) => { await seat.go(to); for (const more of await seat.page.locator(".more").all()) await more.click(); };
  while (waits.length) {
    const from = waits.shift() as To;
    await come(from);
    const targets = await seat.page.evaluate(() => [...new Set([...document.querySelectorAll<HTMLElement>("[data-to]")].filter((x) => x.getClientRects().length).map((x) => x.dataset.to as string))]);
    for (const to of targets.filter((x) => !asked.has(x) && x !== from.page)) {
      asked.add(to);
      await come(from);
      await seat.page.locator(`[data-to="${to}"]`).first().click();
      await seat.settle();
      const at = await seat.at();
      if (at !== to) { out.push({ kind: "page", where: seat.program, name: `${to}, from ${from.page}`, wrong: `its name led to ${at}` }); continue; }
      reached.add(to);
      const q = new URLSearchParams(await seat.page.evaluate(() => location.search));
      waits.push({ page: to, of: q.get("of") ?? undefined, at: q.get("at") ?? undefined, by: q.get("by") ?? undefined });
    }
  }
  return out;
}

/** Every dialog, opened from the first page that offers it, and those that differ from page to page from each. */
export async function dialogs(seat: Seat): Promise<To[]> {
  const forms = new Set(await seat.page.evaluate(() => window.mockup.forms));
  const had = new Set<string>();
  const out: To[] = [];
  const pages: To[] = seat.program === "first" ? [{ page: HOME }] : PAGES.map((x) => ({ page: x.id }));
  for (const to of [...pages, { page: HOME, panes: ["help"] }]) {
    await seat.go(to);
    const more = seat.page.getByRole("button", { name: "More actions", exact: true });
    if (await more.isVisible()) await more.click();
    const hand = await seat.page.evaluate(() => { const x = window.mockup.app.getState().hand; return x ? `${x.kind}:${x.id}` : undefined; });
    for (const { name, why } of await seat.page.evaluate(commandsShown)) {
      const key = ["Remove", "Import", "Edit", "Set plant"].includes(name) ? `${name}/${to.page}` : name;
      if (why !== null || !forms.has(name) || had.has(key)) continue;
      had.add(key);
      out.push({ ...to, ask: name, about: hand });
    }
    await seat.page.keyboard.press("Escape");
  }
  return out;
}
/** Every page, with each thing it draws in a way of its own: one trait of each kind, one image of each scene, every orchard. */
export async function views(seat: Seat): Promise<To[]> {
  if (seat.program === "first") return [{ page: HOME }, { page: HOME, panes: ["help"] }];
  const kinds = await seat.ask((p) => {
    const one = <T, K>(all: T[], key: (x: T) => K) => [...new Map(all.map((x) => [key(x), x])).values()];
    const models = one(p.models, (m) => m.task);
    return {
      traits: one(p.traits, (t) => t.kind).map((t) => t.id), models: models.map((m) => m.id), taught: models.map((m) => m.trait), scenes: one(p.captures, (c) => c.scene).map((c) => `${c.id}-3`),
      evaluations: one(p.evaluations, (e) => p.traits.find((t) => t.id === e.trait)?.kind).map((e) => e.id), flat: p.rasters.filter((r) => r.kind === "Orthomosaic").slice(0, 1).map((r) => r.id), deep: one(p.rasters.filter((r) => r.kind !== "Orthomosaic"), (r) => r.kind).map((r) => r.id),
      plants: one(p.plants, (x) => x.crop).map((x) => x.id), orchards: p.orchards.map((o) => o.id),
      gathered: [["accession", p.accessions], ["family", p.families], ["plant", p.plants]].flatMap(([by, all]) => (all.length ? [by as string] : [])),
      images: [["capture", p.captures], ["flight", p.flights], ["orthomosaic", p.rasters.filter((r) => r.kind === "Orthomosaic")], ["height", p.rasters.filter((r) => /model$/.test(r.kind))], ["cloud", p.rasters.filter((r) => r.kind === "Point cloud")], ["sample", p.samples], ["image", p.captures], ["camera", p.cameras]].flatMap(([by, all]) => (all.length ? [by as string] : [])),
    };
  });
  const each = (page: string, all: string[]): To[] => all.map((of) => ({ page, of }));
  return [
    ...PAGES.map((x): To => ({ page: x.id })), ...["agent", "notifications", "help"].map((x): To => ({ page: "home/overview", panes: [x] })), { page: "annotate/image", panes: ["agent", "notifications", "help"] },
    ...kinds.gathered.map((by): To => ({ page: "home/orchards", by })), ...kinds.images.map((by): To => ({ page: "home/images", by })),
    ...each("home/trait", kinds.traits), ...each("results/trait", kinds.traits), ...each("training/model", kinds.models), ...each("training/new", kinds.taught), ...each("inference/new", kinds.models), ...each("annotate/image", [...kinds.scenes, ...kinds.flat]), ...each("annotate/cloud", kinds.deep),
    ...each("results/evaluation", kinds.evaluations), ...each("home/plant", kinds.plants), ...each("home/orchard", kinds.orchards),
  ];
}
/** An address in words. */
const sayTo = (to: To): string => [to.page, to.ask && `with ${to.ask} open`, to.by, to.of, to.panes && `with ${[to.panes].flat().join(" and ")}`].filter(Boolean).join(" ");
/** Every page at one width: nothing cut, spilled or laid over something else, and no error said. */
export async function looks(seat: Seat): Promise<Line[]> {
  const out: Line[] = [];
  for (const to of [...await views(seat), ...await dialogs(seat)]) {
    seat.errors.length = 0;
    await seat.go(to);
    if (to.ask && !await seat.page.locator("[role=dialog]").count()) { out.push({ kind: "look", where: seat.program, name: sayTo(to), wrong: "no dialog opened" }); continue; }
    let bad = await seat.page.evaluate(spoiled);
    if (bad.length) { await seat.page.waitForTimeout(400); bad = await seat.page.evaluate(spoiled); }
    const wrong = [...seat.errors.map((x) => `error: ${x}`), ...bad, ...await seat.page.evaluate(hollow)];
    out.push({ kind: "look", where: seat.program, name: sayTo(to), wrong: wrong.length ? `${wrong.slice(0, 5).join("; ")}${wrong.length > 5 ? `; and ${wrong.length - 5} more` : ""}` : null });
  }
  return out;
}

/** The first number in the words of a state on the page in front, or nothing where it is not said. */
const counted = (seat: Seat, key: string): Promise<number> => seat.page.evaluate((k) => {
  const el = document.querySelector<HTMLElement>(`[data-page] [data-state="${CSS.escape(k)}"] .words`);
  return el ? Number((/[\d,]+/.exec(el.innerText)?.[0] ?? "").replace(/,/g, "")) : 0;
}, key);
/** What a column of a list says, row by row, through the whole list. */
const column = (seat: Seat, name: string): Promise<Record<string, number>> => seat.page.evaluate(async (head) => {
  const found: Record<string, number> = {};
  const table = [...document.querySelectorAll<HTMLElement>("[data-page] .table")].find((t) => [...t.querySelectorAll("[role=columnheader]")].some((x) => x.textContent === head));
  const list = table?.querySelector<HTMLElement>(".rows");
  if (!table || !list) return found;
  const at = [...table.querySelectorAll("[role=columnheader]")].findIndex((x) => x.textContent === head);
  for (let top = 0; top <= list.scrollHeight; top += Math.max(60, list.clientHeight - 80)) {
    list.scrollTop = top;
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    for (const row of list.querySelectorAll<HTMLElement>("[data-row]")) found[row.dataset.row as string] = Number((/[\d,]+/.exec(row.querySelectorAll("[role=cell]")[at]?.textContent ?? "")?.[0] ?? "0").replace(/,/g, ""));
  }
  return found;
}, name);
/** The sum of some numbers. */
const sum = (all: number[]): number => all.reduce((n, x) => n + x, 0);

/** Counts read off the screen under one orchard, under one year and under all, held to each other. */
export async function counts(seat: Seat): Promise<Line[]> {
  const out: Line[] = [];
  const orchards = await seat.ask((p) => p.orchards.map((o) => o.id));
  if (!orchards.length) return out;
  const line = (name: string, wrong: string | null) => out.push({ kind: "count", where: seat.program, name, wrong });
  const agree = (name: string, parts: number[], whole: number) => line(name, sum(parts) === whole && whole > 0 ? null : `${parts.join(" + ")} is ${sum(parts)}, and all of them say ${whole}`);
  const read = async (to: To, key: string) => { await seat.go(to); return counted(seat, key); };
  const over = async (to: To, key: string): Promise<number[]> => { const all: number[] = []; for (const o of orchards) all.push(await read({ ...to, orchards: [o] }, key)); return all; };

  const images = await read({ page: "home/images" }, "Image/many");
  agree("images, orchard by orchard", await over({ page: "home/images" }, "Image/many"), images);
  const byYear: number[] = [];
  for (const y of [2023, 2024, 2025, 2026]) byYear.push(await read({ page: "home/images", years: [y] }, "Image/many"));
  agree("images, year by year", byYear, images);
  await seat.go({ page: "home/images" });
  agree("images, dataset by dataset", await seat.page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-page] [data-images]")].map((x) => Number(x.innerText.replace(/[^0-9]/g, "")))), images);
  await seat.go({ page: "home/orchards" });
  agree("images, in the list of orchards", Object.values(await column(seat, "Images")), images);
  agree("plants, orchard by orchard", await over({ page: "home/orchards" }, "Plant/many"), await read({ page: "home/orchards" }, "Plant/many"));
  const labels = await read({ page: "annotate/labels" }, "Label/many");
  agree("labels, orchard by orchard", await over({ page: "annotate/labels" }, "Label/many"), labels);
  await seat.go({ page: "annotate/labels" });
  agree("labels, date by date", Object.values(await column(seat, "Labels")).slice(0), labels);
  await seat.go({ page: "results/traits" });
  const whole = await column(seat, "Plants with a value");
  const each: Record<string, number>[] = [];
  for (const o of orchards) { await seat.go({ page: "results/traits", orchards: [o] }); each.push(await column(seat, "Plants with a value")); }
  const off = Object.entries(whole).filter(([id, n]) => sum(each.map((x) => x[id] ?? 0)) !== n);
  line("plants with a value, trait by trait and orchard by orchard", !Object.keys(whole).length ? "no trait is listed" : off.length ? `${off.length} of ${Object.keys(whole).length} do not add up, such as ${off[0][0]}: ${each.map((x) => x[off[0][0]] ?? 0).join(" + ")} and ${off[0][1]}` : null);
  return out;
}

/** What a command did on a page that holds it, and the page it led to. */
export interface Tried { program: string; page: string; how: "acts" | "refuses" | "dead" | "breaks"; shown: Shown; led?: string }
/** A page to look for commands on, and the command to click first, for one that stands there only afterward. */
interface Stand { to: To; first?: string; two?: boolean; /** What is clicked to open where the commands stand, such as the view's menu. */ open?: string }
/** The key pressed before a command so that it has something to change. */
const BEFORE: Record<string, string> = { "Fit Height": "w", "Fit Width": "f" };
/** Find every command on every page, and click each that says it can act. */
export async function commands(seat: Seat, into: Map<string, Tried[]>): Promise<void> {
  const mine = (name: string) => (into.get(name) ?? []).filter((t) => t.program === seat.program);
  const add = (name: string, t: Tried) => into.set(name, [...(into.get(name) ?? []), t]);
  const { page } = seat;
  const none = seat.program === "first";
  const special = await seat.ask((p) => { const l = p.labelings.find((x) => x.second?.open); const on = (shape: string) => { const y = p.labelings.find((x) => x.shape === shape); return { of: y && `${y.capture}-${y.images[0] + 1}`, subject: y?.subject, at: "1" }; };
    const q = p.proposals.find((x) => !x.removed);
    return [{ of: p.flags.find((f) => !f.resolved)?.image }, { of: l && `${l.capture}-${l.images[0] + 1}`, subject: l?.subject }, on("box"), on("polygon"), on("point"), { of: q && `${q.capture}-${q.images[0] + 1}`, subject: q?.subject, at: "1" }].filter((x) => x.of); });
  const spare = await seat.ask((p) => p.models.filter((m) => !m.inUse && m.record).slice(0, 1).map((m) => m.id));
  const keyed = await seat.ask((p) => { const s = p.subjects.find((x) => x.points?.length); const l = s && p.labelings.find((x) => x.subject === s.id); return l ? [{ of: `${l.capture}-${l.images[0] + 1}`, subject: l.subject }] : []; });
  const mixed = await seat.ask((p) => p.traits.filter((t) => ["box", "polygon"].every((x) => p.labelings.some((l) => l.subject === t.subject && l.shape === x && l.completed))).slice(0, 1).map((t) => t.id));
  const usual: Stand[] = (none ? [HOME] : PAGES.map((x) => x.id)).map((x) => ({ to: { page: x } }));
  for (const x of none ? ["help"] : ["agent", "notifications", "help"]) usual.push({ to: { page: HOME, panes: [x] } });
  const rarer: Stand[] = none ? [] : [
    ...(await views(seat)).map((to) => ({ to })), ...special.map((x) => ({ to: { page: "annotate/image", ...x } })), { to: { page: "annotate/cloud" }, first: "Exclude" }, ...special.slice(0, 1).map((x) => ({ to: { page: "annotate/image", ...x }, first: "Next flag" })), ...special.slice(2, 3).map((x) => ({ to: { page: "annotate/image", ...x }, two: true })), ...spare.map((of) => ({ to: { page: "training/model", of } })),
    ...keyed.map((x) => ({ to: { page: "annotate/image", ...x }, first: "Point" })), ...special.slice(3, 4).map((x) => ({ to: { page: "annotate/image", ...x }, first: "Polygon" })), ...mixed.map((of) => ({ to: { page: "training/new", of } })),
    { to: { page: "home/overview", panes: ["agent"] }, first: "Collapse" }, { to: { page: "home/overview", crops: await seat.ask((p) => p.crops.slice(0, 1).map((c) => c.id)) }, open: "[data-view-line] .view-words" }, { to: { page: "home/orchard", of: await seat.ask((p) => p.orchards[0]?.id ?? ""), at: "plots:1-20" } }, { to: { page: "home/history" }, first: "Undo" }, { to: { page: "home/plant" }, first: "Show in orchard" }, { to: { page: "home/history", filter: ["month:2026-11"] } },
  ];
  const more = page.getByRole("button", { name: "More actions", exact: true });
  const act = (name: string, listed = false) => page.locator(listed ? ".menu [role^=menuitem]" : `[data-command="${name}"]:not([aria-disabled])`).filter({ hasText: listed ? name : "" }).first();
  const laid = await page.evaluate(() => { const { folded, heights, wide } = window.mockup.app.getState(); return { folded, heights, wide }; });
  for (const { to, first, once, two, open: opener } of [...usual.map((x) => ({ ...x, once: false })), ...rarer.map((x) => ({ ...x, once: true }))]) {
    const come = async (): Promise<boolean> => {
      await page.keyboard.press("Escape");
      await seat.startOver();
      await page.evaluate((x) => window.mockup.app.setState(x), laid);
      await seat.go(to);
      if (two) await page.evaluate(() => { const { canvas } = window.mockup.app.getState(); const all = window.mockup.front()?.layers.find((l) => l.kind === "labels")?.shapes ?? []; window.mockup.app.setState({ canvas: { ...canvas, also: all.slice(0, 2).map((x) => x.id) } }); });
      if (first && await act(first).isVisible()) { await act(first).click(); await seat.settle(); }
      if (opener && await page.locator(opener).isVisible()) { await page.locator(opener).click(); await seat.settle(); }
      const open = await more.isVisible();
      if (open) await more.click();
      return open;
    };
    await come();
    const here = await seat.at();
    const shown = new Map((await page.evaluate(commandsShown)).reverse().map((x) => [`${x.name}/${x.why}`, x]));
    for (const x of shown.values()) {
      if (once && mine(x.name).some((t) => t.how === "acts" || x.why !== null)) continue;
      if (x.why !== null) { add(x.name, { program: seat.program, page: to.page, how: x.why ? "refuses" : "dead", shown: x }); continue; }
      const open = await come();
      if (!x.more && open) await page.keyboard.press("Escape");
      if (BEFORE[x.name]) await page.keyboard.press(BEFORE[x.name]);
      await seat.settle();
      const was = await page.evaluate(sight);
      const chosen = ["Select", "Pan"].includes(x.name) && await act(x.name).getAttribute("aria-pressed") === "true";
      try { await act(x.name, x.more).click({ timeout: 3000 }); } catch { add(x.name, { program: seat.program, page: to.page, how: "dead", shown: x }); continue; }
      await seat.settle();
      if (seat.errors.splice(0).length) {
        add(x.name, { program: seat.program, page: to.page, how: "breaks", shown: x });
        if (!await page.locator("[data-page]").count()) { await page.reload(); await page.waitForSelector("[data-page]"); }
        continue;
      }
      const led = await seat.at();
      add(x.name, { program: seat.program, page: to.page, how: chosen || (await page.evaluate(sight)) !== was ? "acts" : "dead", shown: x, led: led === here ? undefined : led });
    }
  }
}
const KEYS: Record<string, string> = { up: "Up", down: "Down", left: "Left", right: "Right", space: "Space", enter: "Enter", delete: "Delete" };
/** A key as the sheet writes it. */
const keyed = (key: string): string => key.split("+").map((x) => KEYS[x.toLowerCase()] ?? (x.length === 1 ? x.toUpperCase() : x)).join("+");
/** The commands that only some layouts have, by the sheet's own words for them. */
const ONLY_IN: Record<string, string[]> = { Dock: ["B", "C"] };
/** One line for each command of the sheet: it stands somewhere, with its icon and its key, it acts on some page, and where it cannot it says why. */
export function judged(tried: Map<string, Tried[]>, layout: string): Line[] {
  const sheet = new Set(COMMANDS.map((c) => c.name));
  return [
    ...COMMANDS.filter((c) => !ONLY_IN[c.name] || ONLY_IN[c.name].includes(layout) || tried.has(c.name)).map((c): Line => {
      const all = tried.get(c.name) ?? [];
      const say = (words: string, how: Tried["how"]) => { const at = [...new Set(all.filter((t) => t.how === how).map((t) => `${t.page} in ${t.program}`))]; return at.length ? [`${words} on ${at[0]}${at.length > 1 ? ` and ${at.length - 1} more` : ""}`] : []; };
      const icon = all.find((t) => t.shown.icon)?.shown.icon ?? "";
      const told = all.find((t) => t.shown.tip.includes("  "))?.shown.tip.split("  ")[1] ?? "";
      const wrong = [
        ...(all.length ? [] : ["on no page"]), ...(all.length && ONLY_IN[c.name] && !ONLY_IN[c.name].includes(layout) ? [`it stands in layout ${layout}`] : []), ...say("a click changes nothing", "dead"), ...say("a click ends in an error", "breaks"),
        ...(all.length && all.every((t) => t.how === "refuses") ? [`it can act on no page: ${[...new Set(all.map((t) => t.shown.why))].slice(0, 2).join(", ")}`] : []),
        ...(icon && !icon.split(" ").includes(`lucide-${c.icon}`) ? [`its icon is ${icon.replace(/lucide lucide-|\bi\b/g, "").trim()} and the sheet's is ${c.icon}`] : []), ...(all.length && c.key && told !== keyed(c.key) ? [`its key is ${told || "not said"} and the sheet's is ${c.key}`] : []),
      ];
      return { kind: "command", where: "all", name: c.name, wrong: wrong.join("; ") || null };
    }),
    ...[...tried.keys()].filter((name) => !sheet.has(name)).map((name): Line => ({ kind: "command", where: "all", name, wrong: "the sheet has no such command" })),
  ];
}

/** What a program is not offered: the commands that must be on none of its pages. */
export async function notOffered(seat: Seat, tried: Map<string, Tried[]>): Promise<Line[]> {
  const { program } = seat;
  const out: Line[] = [];
  for (const { task, without } of NOT_OFFERED.filter((x) => x.in.includes(program))) {
    const line = (wrong: string | null): Line => ({ kind: "task", where: program, name: String(task), wrong, how: wrong ? undefined : "not offered" });
    const dialog = /\b(Import|Export)\b/.exec(without)?.[0];
    if (dialog) {
      await seat.go({ page: dialog === "Import" ? "home/orchards" : "results/exports", ask: dialog });
      const box = seat.page.locator("[role=dialog]");
      const bad = !await box.count() ? `${dialog} does not open` : dialog === "Import" ? (await box.locator("[data-file=plants]").count() ? "it takes plants" : null) : /plant database/i.test(await box.innerText()) ? "it goes to a plant database" : null;
      await seat.page.keyboard.press("Escape");
      out.push(line(bad));
      continue;
    }
    const there = without.split(",").map((x) => x.trim()).flatMap((n) => (tried.get(n) ?? []).filter((t) => t.program === program).map((t) => `${n} on ${t.page}`));
    out.push(line(there.length ? `it should not be offered, and there is ${there[0]}` : null));
  }
  return out;
}
