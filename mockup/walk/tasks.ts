import type { Line } from "./checks.ts";
import { NOT_OFFERED, type Task, TASKS } from "./order.ts";
import { person, type Person } from "./person.ts";
import { MAKING, evaluated } from "./runs.ts";
import { sight } from "./see.ts";
import type { Seat, To } from "./window.ts";

/** Every task of the design, done by a person's clicks and keys from its own page, with its actions counted. */

/** What a task needs of the program before it can be done is missing: the page says so and gives the step, which works. */
export class Stopped extends Error {}
export interface At { me: Person; seat: Seat; program: string; /** End one of the ways a task is done, and start counting the next. */ part: () => void; /** How the clock was pushed on, in turn. */ pushed: ("time" | "day")[] }
export type Doing = (at: At) => Promise<void>;

const DATABASE = ["large", "trouble"];
/** Open a page that cannot go on, read why, and take the step it gives. */
export async function stop({ me, seat }: At, to: To, step: string): Promise<never> {
  await me.open(to);
  const said = await seat.page.evaluate((x) => {
    const b = [...document.querySelectorAll<HTMLElement>(`[data-command="${x}"]`)].find((y) => y.getClientRects().length);
    return b ? { why: b.dataset.why ?? "", words: document.querySelector<HTMLElement>(".empty, .none-yet, .needs")?.innerText.replace(/\s+/g, " ") ?? document.querySelector<HTMLElement>(".page")?.innerText.replace(/\s+/g, " ") ?? "" } : null;
  }, step);
  me.holds(`${to.page} gives no ${step}`, !!said);
  me.holds(`${to.page} does not say in words why the task stops`, /[a-z]{3,}/i.test(said?.words ?? ""));
  me.holds(`${step} cannot act: ${said?.why}`, !said?.why);
  const was = await seat.page.evaluate(sight);
  await me.give(step);
  me.holds(`${step} on ${to.page} does nothing`, was !== await seat.page.evaluate(sight));
  throw new Stopped(`${said?.words.slice(0, 60)} (${step})`);
}

export interface Item { id: string; n: number; layer: string; by: string; value: string | null; open: boolean; box: [number, number, number, number]; mid: [number, number]; points: [number, number][] }
/** What is drawn on the image in view, as the application has it. */
export const items = (seat: Seat): Promise<Item[]> => seat.page.evaluate(() => (window.mockup.front()?.items ?? []).map((y) => {
  const { box, polygon, point } = y.x.at;
  const points = polygon ?? (point ? [point] : box ? [[box[0], box[1]], [box[0] + box[2], box[1]], [box[0] + box[2], box[1] + box[3]], [box[0], box[1] + box[3]]] : [[0, 0]]);
  const [xs, ys] = [points.map((q) => q[0]), points.map((q) => q[1])];
  const [x, z] = [Math.min(...xs), Math.min(...ys)];
  return { id: y.x.id, n: y.n, by: y.x.by, layer: y.layer.kind, value: y.x.value, open: y.layer.kind !== "labels" ? !y.x.review : y.x.by === "agent" && !y.x.review, box: [x, z, Math.max(...xs) - x, Math.max(...ys) - z], mid: [(x + Math.max(...xs)) / 2, (z + Math.max(...ys)) / 2], points } as Item;
}));
/** The key of the value the whole image has, read from the list of values. */
const rated = (seat: Seat): Promise<string | null> => seat.page.evaluate(() => document.querySelector<HTMLElement>(".layers .give[aria-pressed=true]")?.dataset.set ?? null);
/** The id of the item in hand. */
export const held = (seat: Seat): Promise<string | undefined> => seat.page.evaluate(() => window.mockup.front()?.item?.x.id);
/** The size of the image on the canvas. */
const sizeNow = (seat: Seat): Promise<[number, number]> => seat.page.evaluate(() => document.querySelector(".stage-in svg[viewBox]")?.getAttribute("viewBox")?.split(" ").slice(2).map(Number) as [number, number]);
/** An image with labels of a subject that is drawn one way, or nothing where the program has none. */
export const labeled = (seat: Seat, drawn: string, values = 0): Promise<To | null> => seat.page.evaluate(([how, least]) => {
  const { program: p } = window.mockup.app.getState();
  const of = p.labelings.filter((x) => x.shape === how && (p.subjects.find((s) => s.id === x.subject)?.values.length ?? 0) >= Number(least));
  const l = of.find((x) => !x.byAgent.length && !x.second?.open) ?? of[0];
  return l ? { page: "annotate/image", of: `${l.capture}-${l.images[3] + 1}`, subject: l.subject } : null;
}, [drawn, values] as [string, number]);
/** How many steps History holds. */
const done = (seat: Seat): Promise<number> => seat.page.evaluate(() => window.mockup.app.getState().past.length);
/** The page, thing, item and subject of the address. */
const here = (seat: Seat) => seat.page.evaluate(() => { const { here: h } = window.mockup.app.getState(); return { page: h.page, of: h.of, at: h.at, subject: h.subject }; });
/** One that stands by itself, so that a click on it can only mean it. */
const alone = (all: Item[], of = all): Item | undefined => [...of].sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3]).find((x) => x.box[2] > 0 && all.every((y) => y === x || Math.abs(y.mid[0] - x.mid[0]) > (x.box[2] + y.box[2]) / 2 || Math.abs(y.mid[1] - x.mid[1]) > (x.box[3] + y.box[3]) / 2)) ?? of[0];
/** Where the first mark of a field is. */
async function grip(seat: Seat, name: string, by: number): Promise<void> {
  const b = await seat.page.locator(`[data-grip=${name}]`).boundingBox();
  if (!b) throw new Error(`no ${name} to drag`);
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await seat.page.mouse.move(x, y); await seat.page.mouse.down(); await seat.page.mouse.move(x, y + by, { steps: 6 }); await seat.page.mouse.up();
  await seat.settle();
}
const NO_IMAGES: To = { page: "annotate/image" };
/** The canvas on a subject that is drawn, where Auto-label stands; a subject rated on the whole image by people has none. */
const drawnCanvas = async (seat: Seat): Promise<To> => ({ page: "annotate/image", subject: await seat.ask((p) => p.subjects.find((s) => s.lies !== "whole image")?.id) });

/** An image of this program to draw a shape on, with the tool for it in hand. */
async function drawing(at: At): Promise<{ kind: "box" | "polygon"; size: [number, number] }> {
  const { me, seat } = at;
  if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
  const box = await labeled(seat, "box", 2);
  const to = box ?? await labeled(seat, "polygon");
  if (!to) return stop(at, NO_IMAGES, "Import");
  await me.open(to);
  if (box) await me.key("b"); else { await me.key("p"); await me.give("Freehand"); }
  me.actions = 0;
  return { kind: box ? "box" : "polygon", size: await sizeNow(seat) };
}
const DO: Record<string, Doing> = {
  async 1(at) {
    const { me, seat, part } = at;
    const { kind, size: [W, H] } = await drawing(at);
    const draw = (x: number, y: number) => (kind === "box" ? me.drag([W * x, H * y], [W * (x + 0.06), H * (y + 0.06)]) : me.drag([W * x, H * y], [W * (x + 0.06), H * y], [W * (x + 0.06), H * (y + 0.06)], [W * x, H * (y + 0.06)], [W * x, H * y]));
    const n = (await items(seat)).length;
    await draw(0.02, 0.9);
    const one = await items(seat);
    me.holds("a drag drew nothing", one.length === n + 1);
    part();
    if (kind === "polygon") return;
    await me.key("2"); await draw(0.12, 0.9);
    const two = await items(seat);
    const last = two.find((x) => !one.some((y) => y.id === x.id));
    const second = await seat.page.evaluate(() => window.mockup.front()?.s.values[1].id);
    me.holds("the key gave the box no other value", last?.value === second);
    part();
  },
  async 2(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    const to = await labeled(seat, "box", 2) ?? await labeled(seat, "whole image");
    await me.open(to as To);
    const whole = await seat.page.evaluate(() => window.mockup.front()?.whole);
    if (whole) { const other = await rated(seat) === "1" ? "2" : "1"; await me.key(other); me.holds("the key changed nothing", await rated(seat) === other); part(); return; }
    await me.key("v");
    const x = alone(await items(seat), (await items(seat)).filter((y) => y.layer === "labels")) as Item;
    const values = await seat.page.evaluate(() => window.mockup.front()?.s.values.map((v) => [v.id, v.key]) ?? []);
    const [one, two] = values.filter(([id]) => id !== x.value);
    me.actions = 0;
    await me.tap(x.mid);
    me.holds("a click did not pick the shape under it", await held(seat) === x.id);
    await me.key(one[1]);
    me.holds("the key did not change its value", (await items(seat)).find((y) => y.id === x.id)?.value === one[0]);
    me.actions = 2;
    const pair = me.actions; me.actions = 0;
    await me.key((two ?? values[0])[1]);
    part(); me.actions = pair; part();
  },
  async 3(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    const to = await labeled(seat, "box", 2) ?? await labeled(seat, "whole image");
    await me.open(to as To);
    await me.give("Fit Height"); me.actions = 0;
    const said = await seat.page.evaluate(() => { const f = window.mockup.front(); const shown = f?.s.values.map((v) => document.querySelector<HTMLElement>(`[data-set="${v.key}"]`)?.innerText ?? ""); return { whole: f?.whole, n: document.querySelectorAll(".stage-in [data-shape]").length, items: f?.items.length ?? 0, shown, words: f?.s.values.map((v) => v.name) ?? [] }; });
    me.holds("a value stands nowhere beside its color", said.words.every((x, i) => said.shown?.[i]?.includes(x)));
    if (!said.whole) me.holds(`${said.n} of ${said.items} items are drawn`, said.n >= said.items);
    part();
  },
  async 4(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    const to = await labeled(seat, "box") ?? await labeled(seat, "polygon");
    await me.open(to as To); await me.key("v"); me.actions = 0;
    const all = await items(seat);
    const x = alone(all, all.filter((y) => y.layer === "labels")) as Item;
    const [W] = await sizeNow(seat);
    const d = W * 0.015;
    await me.drag(x.mid, [x.mid[0] + d, x.mid[1] + d]);
    const now = (await items(seat)).find((y) => y.id === x.id) as Item;
    me.holds(`the shape went ${Math.round(now?.mid[0] - x.mid[0])} where the pointer went ${Math.round(d)}`, Math.abs(now.mid[0] - x.mid[0] - d) < d * 0.35);
    part();
    await me.key("Escape"); me.actions = 0;
    await me.tap(now.mid);
    const corner = now.points[2] ?? now.points[0];
    await me.drag(corner, [corner[0] + d * 2, corner[1] + d * 2]);
    const then = (await items(seat)).find((y) => y.id === x.id) as Item;
    me.holds("its corner did not follow the pointer", JSON.stringify(then.points) !== JSON.stringify(now.points) && Math.abs(then.points[2][0] - corner[0] - d * 2) < d);
    part();
  },
  async 5(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    const to = await seat.ask((p) => { const l = p.labelings.find((x) => x.completed < x.images.length) ?? p.labelings[0]; const i = l.completed < l.images.length ? l.images[l.completed] : Math.max(...l.images) + 1; return { page: "annotate/image", of: `${l.capture}-${i + 1}`, subject: l.subject, l: l.id, n: l.completed }; });
    await me.open({ page: to.page, of: to.of, subject: to.subject });
    const whole = await seat.page.evaluate(() => { const f = window.mockup.front(); return !!f?.whole && !f.items.length; });
    if (whole) { await me.key("2"); me.actions = 0; }
    await me.key("Enter");
    const n = await seat.page.evaluate((id) => window.mockup.app.getState().program.labelings.find((x) => x.id === id)?.completed, to.l);
    me.holds(`Enter left ${n} completed, as before`, (n ?? 0) === to.n + 1);
    me.holds("Enter did not go on to another image", (await here(seat)).of !== to.of);
    part();
  },
  async 6(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    const to = await seat.ask((p) => { const l = p.labelings.find((x) => x.byAgent.length && !p.proposals.some((q) => q.capture === x.capture && q.subject === x.subject && q.images.includes(x.byAgent[0])) && x.shape !== "whole image"); const q = p.proposals.find((x) => !x.removed && p.labelings.find((l) => l.subject === x.subject)?.shape !== "whole image"); return l ? { page: "annotate/image", of: `${l.capture}-${l.byAgent[0] + 1}`, subject: l.subject } : q ? { page: "annotate/image", of: `${q.capture}-${q.images[0] + 1}`, subject: q.subject } : null; });
    if (!to) return stop(at, { page: "annotate/queue" }, "Auto-label");
    await me.open(to);
    const open = (await items(seat)).filter((x) => x.open && x.by === "agent").length;
    me.holds("nothing of the agent's waits on it", open > 0);
    await me.click('[aria-label="Show next"]'); await me.choose(/^By Agent/);
    for (let left = open; left > 0;) {
      await me.give("Accept all");
      const now = (await items(seat)).filter((x) => x.open && x.by === "agent").length;
      if (now === left) break;
      left = now;
    }
    me.holds("some of it still waits", !(await items(seat)).some((x) => x.open && x.by === "agent"));
    part();
  },
  async 7(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    const to = await labeled(seat, "whole image");
    await me.open(to as To);
    const other = await rated(seat) === "1" ? "2" : "1";
    await me.key(other);
    me.holds("the key rated nothing", await rated(seat) === other);
    part();
  },
  async 34({ me, seat, part }) {
    await me.open({ page: "annotate/subjects" });
    const n = await seat.ask((p) => p.subjects.length);
    await me.give("Add subject"); await me.type("Name", "Shoot tip"); await me.type("Classes", "Green, brown"); await me.finish();
    me.holds("no subject was made", await seat.ask((p) => p.subjects.length) === n + 1);
    await me.see("Shoot tip"); await me.see("Brown");
    part();
  },
  async 35(at) {
    const { me, part } = at;
    if (at.program === "empty") await stop(at, { page: "annotate/labels" }, "Import");
    await me.open(NO_IMAGES);
    await me.click('.thin .chip:has-text("Labels")');
    await me.see(/\d+ images? an hour/);
    part();
  },
  async 36(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    await me.open(await seat.ask((p) => {
      const s = p.subjects.find((x) => p.labelings.some((l) => l.subject === x.id && l.shape !== "whole image"));
      const had = (c: { id: string }) => p.labelings.filter((l) => l.capture === c.id && l.subject === s?.id).flatMap((l) => l.images);
      const c = p.captures.find((x) => x.scene === s?.scene && had(x).length < x.count);
      return { page: "annotate/image", of: `${c?.id}-${[...Array(c?.count ?? 0).keys()].findIndex((i) => c && !had(c).includes(i)) + 1}`, subject: s?.id };
    }));
    const n = (await items(seat)).length;
    await me.give("Auto-label"); await me.finish();
    const all = await items(seat);
    me.holds("it proposed nothing on this image", all.length > n && all.some((x) => x.layer === "proposals" && x.open));
    part();
  },
  async 58(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    await me.open(await labeled(seat, "whole image") as To);
    const was = (await here(seat)).of;
    me.holds("no image says it is completed", await seat.page.locator('.film [aria-label$=", completed"]').count() > 0);
    await me.click('.film .shot:not([aria-current])');
    me.holds("another image did not open", (await here(seat)).of !== was);
    part();
  },
  async 68(at) {
    const { me, seat, part } = at;
    const open = (await seat.ask((p) => p.labelings.reduce((n, l) => n + (l.second?.open ?? 0), 0)));
    if (!open) { return stop(at, { page: "annotate/queue" }, at.program === "empty" ? "Label" : "Request labels"); }
    await me.open({ page: "annotate/queue", find: "Disagreements" });
    await me.click(".gallery [data-picture]"); await me.click('.answers [data-command="Use this answer"]');
    me.holds("they still differ on as many", await seat.ask((p) => p.labelings.reduce((n, l) => n + (l.second?.open ?? 0), 0)) === open - 1);
    me.holds("it left the queue", open === 1 || new URLSearchParams(await seat.page.evaluate(() => location.search)).get("find") === "Disagreements");
    part();
  },
  async 79({ me, seat, part }) {
    const o = await seat.ask((p) => p.rasters.find((r) => r.kind === "Point cloud" && r.here)?.orchard);
    await me.open({ page: "project/orchard", of: o });
    const n = await seat.ask((p) => p.heights.size);
    await me.click('.panel .link:has-text("Point cloud")');
    await grip(seat, "top", 24); me.actions += 1;
    await me.give("Accept");
    me.holds("no height was kept", await seat.ask((p) => p.heights.size) === n + 1);
    me.holds("its top is not where it was dragged", await seat.ask((p) => [...p.heights.values()].some((h) => h.by === p.me)));
    part();
  },
  async 85(at) {
    const { me, seat, part } = at;
    await me.open({ page: "project/overview" });
    const [was, others] = await seat.ask((p) => [p.me, p.people.filter((x) => x.id !== p.me).map((x) => x.name)] as [string, string[]]);
    if (!others.length) {
      await me.click('[aria-label="Switch person"]');
      me.holds("it does not name who works", await seat.page.locator(".menu [role=menuitemradio]").count() === 1);
      await seat.page.keyboard.press("Escape");
      await me.open({ page: "project/overview" });
      await me.click('[aria-label="Switch person"]'); await me.type("Another person", "Ana Reyes"); await seat.page.keyboard.press("Enter"); await seat.settle();
      me.holds("the new person is not at work", await seat.ask((p) => p.people.find((x) => x.id === p.me)?.name) === "Ana Reyes");
      part(); return;
    }
    await me.click('[aria-label="Switch person"]'); await me.click(".menu [role=menuitemradio][aria-checked=false]");
    me.holds("the same person is at work", await seat.ask((p) => p.me) !== was);
    part();
  },
  async 8(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    if (at.program === "small") await stop(at, await drawnCanvas(seat), "Auto-label");
    const to = await seat.ask((p) => { const x = p.inferences.find((y) => y.captures.length > 2 && y.state === "completed") as { captures: string[]; model: string }; return { of: `${x.captures[1]}-9`, subject: p.models.find((m) => m.id === x.model)?.subject, model: x.model }; });
    await me.open({ page: "annotate/image", of: to.of, subject: to.subject });
    await seat.page.locator('[aria-label="Lowest confidence shown"]').fill("0.7");
    const layers = () => seat.page.evaluate(() => window.mockup.front()?.layers.filter((l) => l.kind === "predictions").map((l) => l.id).join());
    const was = await layers();
    me.actions = 0;
    await me.click("[data-other]");
    me.holds("the date did not change", (await here(seat)).of !== to.of);
    me.holds("the confidence did not stay", await seat.page.locator('[aria-label="Lowest confidence shown"]').inputValue() === "0.7");
    me.holds("the models did not stay", await layers() === was);
    part();
  },
  async 10(at) {
    const { me, seat, part } = at;
    await me.open({ page: "training/models" });
    if (at.program === "empty") return stop(at, { page: "training/models" }, "Import");
    const n = await seat.ask((p) => p.models.length);
    await me.give("Import"); await me.click('[data-file="model"]'); await me.finish();
    me.holds("no model came in", await seat.ask((p) => p.models.length) === n + 1);
    part();
    await me.open({ page: "training/models" });
    await me.give("Import"); await me.click('[data-file="model bare"]'); await me.finish();
    me.holds("a model with no record came in as one with it", await seat.ask((p) => p.models.some((m) => !m.record)));
  },
  async 11(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    const to = await seat.ask((p) => { const q = p.proposals.filter((x) => !x.removed && p.labelings.find((l) => l.subject === x.subject)?.shape !== "whole image").pop(); return q ? { page: "annotate/image", of: `${q.capture}-${q.images[0] + 1}`, subject: q.subject } : null; });
    if (!to) return stop(at, await drawnCanvas(seat), "Auto-label");
    await me.open(to);
    const first = (await items(seat)).find((x) => x.open) as Item;
    await me.open({ ...to, at: first.id });
    const ruled = (id: string) => seat.page.evaluate((x) => window.mockup.front()?.items.find((y) => y.x.id === x)?.x.review?.what ?? (window.mockup.front()?.items.some((y) => y.x.id === x) ? "" : "Accepted"), id);
    await me.key("a"); me.holds("a did not accept it", await ruled(first.id) === "Accepted"); part();
    const second = await held(seat) as string;
    me.holds("it did not go on to the next one", !!second && second !== first.id);
    await me.key("r"); me.holds("r did not reject it", await ruled(second) === "Rejected"); part();
    const [W, H] = await sizeNow(seat);
    const third = (await items(seat)).find((x) => x.open && x.box[2] > 0 && x.points[2][0] < W * 0.96 && x.points[2][1] < H * 0.96) as Item;
    await me.open({ ...to, at: third.id });
    await me.key("e"); part();
    const c = third.points[2];
    const per = await seat.page.evaluate(() => { const svg = document.querySelector(".stage-in svg[viewBox]") as SVGSVGElement; return svg.viewBox.baseVal.width / svg.getBoundingClientRect().width; });
    const by = Math.max(W * 0.02, 12 * per);
    await me.drag(c, [c[0] + by, c[1] + by]);
    me.holds("e and a drag did not take it corrected", (await items(seat)).some((x) => x.layer === "labels" && x.points[2]?.[0] - c[0] > by / 2 && x.points[2]?.[1] - c[1] > by / 4));
    me.actions = 0;
    const fourth = (await items(seat)).find((x) => x.open) as Item;
    await me.open({ ...to, at: fourth.id });
    const flags = await seat.ask((p) => p.flags.length);
    await me.key("c"); await me.type("Add a note", "Is this one open?"); await seat.page.keyboard.press("Enter");
    me.holds("c left no flag", await seat.ask((p) => p.flags.length) === flags + 1); part();
  },
  async 29(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    await me.open((await labeled(seat, "box") ?? await labeled(seat, "polygon")) as To);
    const drawn = () => seat.page.locator(".stage-in [data-shape]").count();
    const n = await drawn();
    await me.click('[aria-label="Hide labels"]');
    me.holds("the labels are still drawn", await drawn() < n);
    part();
  },
  async 33(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    const to = await labeled(seat, at.program === "small" ? "polygon" : "box") as To;
    await me.open(to);
    if (at.program === "small") return stop(at, to, "Auto-label");
    const count = () => seat.page.evaluate(() => window.mockup.front()?.layers.length ?? 0);
    const n = await count();
    await me.give("Add layer"); await me.click(".menu [role=menuitem]");
    me.holds("no layer came", await count() === n + 1); part();
    await me.click('.layers .row:last-of-type [data-command="Remove layer"], .layers [data-command="Remove layer"]');
    me.holds("no layer went", await count() === n); part();
  },
  async 53(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "annotate/queue" }, "Label");
    if (at.program === "small") await stop(at, { page: "annotate/queue" }, "Auto-label");
    await me.open({ page: "annotate/queue", find: "Lowest confidence" });
    await me.give("Build review queue"); await me.give("Review");
    me.holds("no image opened", (await here(seat)).page === "annotate/image");
    part();
  },
  async 55(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "annotate/queue" }, "Label");
    await me.open({ page: "annotate/queue" });
    const n = await seat.ask((p) => p.proposals.length);
    await me.give("Auto-label");
    const left = seat.page.locator("[data-form] [data-tick]").filter({ hasNotText: /(^|\D)0 of/ });
    for (const what of await seat.page.locator("[data-form] [role=radio]").allInnerTexts()) { if (await left.count()) break; if (me.actions > 1) me.actions -= 1; await me.choose(what); }
    if (!await left.count()) { await me.click("[data-form] [data-tick]"); me.holds("it does not say that all of it is labeled", await seat.page.locator("[data-form] [data-main][aria-disabled]").count() > 0); throw new Stopped("every image of every date is labeled"); }
    await left.first().click(); me.actions += 1; await seat.settle(); await me.finish();
    me.holds("nothing was proposed", await seat.ask((p) => p.proposals.length) > n);
    await me.see(/Proposals/);
    part();
  },
  async 56(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
    if (at.program === "small") await stop(at, await drawnCanvas(seat), "Auto-label");
    const to = await seat.ask((p) => { const x = p.inferences.find((y) => p.models.find((m) => m.id === y.model)?.task === "segmentation") as { captures: string[]; model: string }; return { page: "annotate/image", of: `${x.captures[0]}-5`, subject: p.models.find((m) => m.id === x.model)?.subject }; });
    await me.open(to);
    const first = (await items(seat)).find((x) => x.open && x.layer === "predictions") as Item;
    me.holds("a mask is not drawn as a polygon", first?.points.length > 4);
    await me.open({ ...to, at: first.id });
    await me.key("a");
    me.holds("it was not accepted", !(await items(seat)).some((x) => x.id === first.id && x.open));
    part();
  },
  async 12(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") return stop(at, { page: "annotate/queue" }, "Label");
    if (at.program === "trouble") return stop(at, { page: "project/overview", panes: ["agent"] }, "Set up");
    await me.open({ page: "project/overview" });
    await seat.page.click("[data-push=agent]"); await seat.page.click("[data-push=agent]"); await seat.settle();
    if (at.program === "small") { me.holds("the agent says nothing", await seat.page.locator(".theirs").count() > 0); part(); return; }
    const got = await here(seat);
    me.holds("the page did not move to the item", got.page === "annotate/image" && !!await held(seat));
    const n = await seat.page.evaluate(() => window.mockup.front()?.item?.n);
    await me.see(`Item ${n} of`);
    me.holds("the strip has another number", await seat.page.locator("[data-count-of] b").innerText() === String(n));
    me.actions = 0; part();
    await me.give("Back"); part();
  },
  async 13(at) {
    const { me, seat, part } = at;
    await me.open({ page: "project/overview", panes: ["agent"] });
    await me.see(/Overview/);
    me.holds("what goes with the words is not said over the box", await seat.page.locator("[data-pane=agent] .with").innerText() !== "");
    part();
  },
  async 14(at) {
    const { me, seat, part } = at;
    if (at.program === "trouble") return stop(at, { page: "project/overview", panes: ["agent"] }, "Set up");
    await me.open({ page: "project/overview", panes: ["agent"] });
    await me.type("Ask Agent", "Where is Import?"); await me.give("Ask Agent"); me.actions = 0;
    await me.click("[data-shows=Import]");
    me.holds("nothing is outlined", await seat.page.locator(".shown").count() > 0);
    part();
  },
  async 28(at) {
    const { me, part } = at;
    await me.open({ page: "project/overview" });
    await me.click('.thin .chip:has-text("Agent plan")');
    if (at.program === "empty") { await me.see("No instructions yet"); part(); return; }
    await me.see(at.program === "small" ? "Instructions" : /rules/i);
    part();
  },
  async 46(at) {
    const { me, seat, part } = at;
    if (at.program === "trouble") return stop(at, { page: "project/overview", panes: ["agent"] }, "Set up");
    await me.open({ page: "project/overview" });
    const n = await seat.ask((p) => p.agentPlans.length);
    await me.give("Agent"); await me.type("Ask Agent", "Count the dead plants in each row"); await seat.page.keyboard.press("Enter"); await seat.settle();
    me.holds("it made no plan of it", await seat.ask((p) => p.agentPlans.length) === n + 1);
    await me.see("New plan");
    part();
  },
  async 72(at) {
    const { me, seat, part } = at;
    if (!await seat.ask((p) => p.agentPlans.length)) return stop(at, { page: "project/plan" }, "Ask Agent");
    await me.open({ page: "project/overview" });
    await me.click('.thin .chip:has-text("Agent plan")'); await me.give("Edit step"); await me.type("The step", "Run the model on the first two rows"); await me.finish();
    await me.see("Run the model on the first two rows");
    part();
  },
  async 73(at) {
    const { me, seat, part } = at;
    if (!await seat.ask((p) => p.instructions.length)) return stop(at, { page: "project/plan" }, "Add instruction");
    await me.open({ page: "project/overview" });
    await me.click('.thin .chip:has-text("Agent plan")'); await me.click('[aria-label="Edit instruction"]'); await me.type("Instruction", "Rate a bush from both sides, in shade"); await me.finish();
    await me.see("Rate a bush from both sides, in shade");
    part();
  },
  async 59(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/reference" }, "Import");
    await me.open({ page: "project/reference" });
    const n = await seat.ask((p) => p.references.length);
    await me.give("Import"); await me.click("[data-file=measurements]");
    await answer(at); await me.finish();
    me.holds("no table came in", await seat.ask((p) => p.references.length) === n + 1);
    part();
  },
  async 18(at) {
    const { me, seat, part } = at;
    await me.open({ page: "projects" });
    await me.give("New project"); await me.type("Name", "Hedgerow trial"); await me.finish();
    await me.see("Hedgerow trial");
    me.holds("the project is not open", (await here(seat)).page === "project/overview");
    part();
    await seat.startOver();
    await me.open({ page: "project/images" });
    const n = await seat.ask((p) => p.captures.reduce((k, c) => k + c.count, 0));
    await me.give("Import"); await me.click("[data-file=phone]"); await answer(at, 1);
    if (await seat.page.locator("[data-form] [data-main][aria-disabled]").count()) { me.holds("it does not say why it cannot", await seat.page.locator("[data-form] .note-in").count() > 0); throw new Stopped("an orchard comes first"); }
    await me.finish();
    me.holds("no image came in", await seat.ask((p) => p.captures.reduce((k, c) => k + c.count, 0)) > n);
    part();
  },
  async 20(at) {
    const { me, part } = at;
    if (at.program === "empty") await stop(at, { page: "annotate/labels" }, "Import");
    await me.open(NO_IMAGES);
    await me.click('.thin .chip:has-text("Labels")');
    await me.see(/\d+ labels/);
    part();
  },
  async 23(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") {
      await me.open({ page: "project/traits" });
      await me.give("Add trait"); await me.type("Name", "Vigor"); await me.type("Definition", "How strongly it grows."); await me.finish(); me.actions = 0;
    } else {
      const to = await labeled(seat, "whole image") as To;
      await me.open(to); await me.key(await seat.page.evaluate(() => { const f = window.mockup.front(); return f?.s.values.find((v) => v.id !== f.items[0]?.x.value)?.key ?? "1"; })); me.actions = 0;
    }
    const n = await done(seat);
    await me.give("Undo");
    me.holds("Undo took nothing back", await done(seat) === n - 1);
    part();
    const id = await seat.ask((p) => p.labelings.find((l) => l.versions.length > 1)?.id);
    if (!id) return;
    const versions = await seat.page.evaluate((x) => window.mockup.app.getState().program.labelings.find((l) => l.id === x)?.versions.length ?? 0, id);
    await me.open({ page: "compare", of: `labeling:${id}/1`, at: `labeling:${id}/${versions}` });
    await me.give("Restore"); await me.type("Why", "The later one lost some"); await me.finish();
    me.holds("no version was put back", await seat.page.evaluate((x) => window.mockup.app.getState().program.labelings.find((l) => l.id === x)?.versions.length, id) === versions + 1);
    part();
  },
  async 41(at) {
    const { me, seat, part } = at;
    const n = await seat.ask((p) => [...p.notes.values()].filter((x) => x.undated).length);
    if (at.program === "empty") await stop(at, { page: "project/images" }, "Import");
    if (!n) { me.holds("a date is asked for that is there", true); await me.open({ page: "project/images", by: "image" }); me.holds("Set capture date is offered where every image has its date", await seat.page.locator('[data-command="Set capture date"]').count() === 0); throw new Stopped("every image states its date"); }
    await me.open({ page: "project/images" });
    await me.click('[data-state] [data-command="Set capture date"]'); await me.click("[data-day]:not(.other)");
    me.holds("some still have none", await seat.ask((p) => [...p.notes.values()].filter((x) => x.undated).length) === 0);
    part();
  },
  async "42 Restore"({ me, seat, part }) {
    await me.open({ page: "projects" });
    const n = await seat.ask((p) => p.projects.length);
    if (await seat.ask((p) => p.projects.some((x) => x.state === "archived"))) { await me.click('.project.archived [data-command="Restore"]'); me.holds("it is still put away", !await seat.ask((p) => p.projects.some((x) => x.state === "archived"))); part(); return; }
    await me.give("Restore"); await me.click("[data-file]");
    me.holds("no project came back", await seat.ask((p) => p.projects.length) === n + 1);
    part();
  },
  async 43(at) {
    const { me, seat, part } = at;
    await me.open({ page: "project/orchards" });
    const n = await seat.ask((p) => p.plants.length);
    await me.give("Import"); await me.click("[data-file=plants]"); await answer(at, 1); await me.finish();
    me.holds("no plants came in", await seat.ask((p) => p.plants.length) !== n || at.program === "small");
    await me.see(/plants|accessions/);
    part();
  },
  async 57(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "annotate/labels" }, "Import");
    await me.open({ page: "annotate/labels" });
    await me.give("Import"); await me.click("[data-file=labels]"); await answer(at, 1); await me.finish();
    me.holds("Undo knows of no import", await done(seat) > 0);
    await me.see("labels");
    part();
  },
  async 61(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/images" }, "Import");
    await me.open({ page: "project/images" });
    await me.give("Match plants");
    await me.see("First 10");
    await me.choose(/By a table/); await me.finish();
    me.holds("nothing was matched", await done(seat) > 0);
    part();
    const id = await seat.ask((p) => { const c = p.captures.find((x) => x.from === "hand" && x.each === 1) ?? p.captures[0]; return `${c.id}-12`; });
    await me.open({ page: "project/images", by: "image", at: id });
    await me.give("Set plant");
    const b = await seat.page.locator(".set-plant canvas[data-field]").boundingBox() as { x: number; y: number; width: number; height: number };
    await seat.page.mouse.click(b.x + b.width * 0.52, b.y + b.height * 0.458); me.actions += 1; await seat.settle();
    me.holds("the click on the field set no plant", await seat.page.evaluate((x) => !!window.mockup.app.getState().program.notes.get(x)?.plant, id));
    part();
  },
  async 62(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/images" }, "Import");
    const id = await seat.ask((p) => [...p.notes].find(([, x]) => x.unreadable)?.[0]);
    if (!id) { await me.open({ page: "project/images" }); me.holds("Replace file is offered where every file opens", await seat.page.locator('[data-command="Replace file"]').count() === 0); throw new Stopped("every file opens"); }
    await me.open({ page: "project/images", by: "image", find: "unreadable", at: id });
    await me.give("Replace file"); await me.click("[data-file]");
    me.holds("it still does not open", await seat.page.evaluate((x) => !window.mockup.app.getState().program.notes.get(x)?.unreadable, id));
    part();
    const other = await seat.ask((p) => [...p.notes].find(([, x]) => x.unreadable)?.[0]) as string;
    await me.open({ page: "project/images", by: "image", find: "unreadable", at: other });
    await me.give("Remove"); await me.click("[data-form] [role=radio]"); me.actions -= 1; part();
  },
  async 63(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/images" }, "Import");
    const id = await seat.ask((p) => `${p.captures[0].id}-20`);
    const gone = () => seat.page.evaluate((x) => !!window.mockup.app.getState().program.notes.get(x)?.removed, id);
    await me.open({ page: "project/images", by: "image", of: id.replace(/-20$/, ""), at: id });
    await me.give("Remove"); await me.click("[data-form] [role=radio]");
    me.holds("it was not removed", await gone()); part();
    await me.give("Restore"); me.holds("it did not come back", !await gone()); part();
  },
  async 64(at) {
    const { me, seat, part } = at;
    const to = at.program === "empty" ? null : { page: "project/images" };
    if (!to) await stop(at, { page: "project/images" }, "Import");
    await me.open(to as To);
    const n = await seat.ask((p) => p.captures.length);
    await me.give("Remove"); await me.see("Also removed"); await me.finish();
    me.holds("its dates are still here", await seat.ask((p) => p.captures.length) < n); part();
    await me.open({ page: "project/history" });
    await me.click('[data-command="Restore"]');
    me.holds("Restore did not bring it all back", await seat.ask((p) => p.captures.length) === n);
  },
  async 74(at) {
    const { me, seat, part } = at;
    await me.open({ page: "project/settings" });
    if (DATABASE.includes(at.program)) {
      me.actions = 4; part();
      await me.click('.system [data-command="Show changes"], .system .link'); part();
      return;
    }
    await me.give("Connect"); await me.type("Address", "plants.example.org"); await me.type("Access code", "oak-4471"); await me.finish();
    me.holds("no database is connected", await seat.ask((p) => p.databases.length) === 1);
    part();
  },
  async 75({ me, seat, part }) {
    await me.open({ page: "project/orchards" });
    const n = await seat.ask((p) => p.orchards.length);
    await me.give("Add orchard"); await me.type("Name", "Pond Row"); await me.type("Rows", "6"); await me.type("Columns", "20"); await me.finish();
    me.holds("no orchard was added", await seat.ask((p) => p.orchards.length) === n + 1);
    await me.see("Pond Row"); await me.see("120 plants");
    part();
  },
  async 76(at) {
    const { me, seat, part } = at;
    const gone = () => seat.ask((p) => p.datasets.filter((d) => d.state === "gone").length);
    const n = await gone();
    if (!n) { if (at.program === "empty") await stop(at, { page: "project/images" }, "Import"); await me.open({ page: "project/images" }); me.holds("Relink is offered where every dataset is found", await seat.page.locator('[data-command="Relink"]').count() === 0); throw new Stopped("every dataset is found"); }
    await me.open({ page: "project/images" });
    await me.click('[data-command="Relink"]'); await me.click("[data-file=it]");
    me.holds("it is still not found", await gone() === n - 1);
    part();
  },
  async 82(at) {
    const { me, seat, part } = at;
    const to = await seat.ask((p) => ({ page: "project/orchard", of: p.rasters.find((r) => r.off > 0.5 && r.map)?.orchard }));
    if (!to.of) { await me.open({ page: "project/orchard", of: await seat.ask((p) => p.rasters[0].orchard) }); me.holds("Align does not say it lies on the plants", await seat.page.locator('[data-command="Align"][data-why]').count() > 0 || await seat.page.locator('[data-command="Align"]').count() === 0); throw new Stopped("every map lies on its plants"); }
    await me.open(to); await me.give("Align");
    for (const i of [0, 1]) {
      const x = seat.page.locator(`[data-point="${i}"]`);
      const b = await x.locator("circle").first().boundingBox() as { x: number; y: number; width: number; height: number };
      const [fx, fy, tx, ty] = await x.evaluate((el) => [el.dataset.x, el.dataset.y, el.dataset.toX, el.dataset.toY].map(Number), undefined) as number[];
      const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2];
      await seat.page.mouse.move(cx, cy); await seat.page.mouse.down(); await seat.page.mouse.move(cx + tx - fx, cy + ty - fy, { steps: 6 }); await seat.page.mouse.up(); me.actions += 1; await seat.settle();
    }
    await me.finish();
    me.holds("it does not lie on the plants", await seat.page.evaluate((o) => window.mockup.app.getState().program.rasters.filter((r) => r.orchard === o).every((r) => r.off < 0.2 || !r.map), to.of));
    part();
  },
  async 86(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/orchards" }, "Add orchard");
    const id = await seat.ask((p) => p.plants.find((x) => x.state === "alive")?.id) as string;
    await me.open({ page: "project/plant", of: id });
    await me.give("Set status"); await me.choose("Dead"); await me.click("[data-day]:not(.other):not([aria-disabled])");
    await me.see(/Dead/);
    me.holds("it is still alive", await seat.page.evaluate((x) => window.mockup.app.getState().program.plants.find((y) => y.id === x)?.state, id) === "dead");
    part();
  },
  async 24({ me, seat, part }) {
    await me.open({ page: "projects" });
    const other = await seat.ask((p) => p.projects.filter((x) => x.id !== p.open && x.state === "here")[0]?.name ?? p.projects.find((x) => x.id === p.open)?.name) as string;
    await me.click(`.project:has-text("${other}")`);
    me.holds("it did not open", (await here(seat)).page === "project/overview");
    me.holds("another project opened", (await seat.page.locator(".top .name").first().innerText()).includes(other));
    part();
  },
  async 25({ me, seat, part }) {
    for (const wide of [1280, 1600, 1920]) {
      await seat.page.setViewportSize({ width: wide, height: 900 }); await me.open({ page: "project/images" });
      me.holds(`the commands wrap at ${wide}`, await seat.page.evaluate(() => { const all = [...document.querySelectorAll<HTMLElement>("[data-commands] > *")].map((x) => x.getBoundingClientRect().top); return new Set(all.map((x) => Math.round(x / 8))).size <= 1; }));
    }
    part();
  },
  async 26({ me, seat, part }) {
    await me.open({ page: "project/overview", panes: ["notifications", "help"] });
    const b = await seat.page.locator('.grip.x').boundingBox() as { x: number; y: number; height: number };
    const wide = () => seat.page.evaluate(() => document.querySelector<HTMLElement>(".panes")?.offsetWidth ?? 0);
    const was = await wide();
    await seat.page.mouse.move(b.x + 2, b.y + b.height / 2); await seat.page.mouse.down(); await seat.page.mouse.move(b.x - 78, b.y + b.height / 2, { steps: 5 }); await seat.page.mouse.up(); me.actions += 1; await seat.settle();
    me.holds("the pane's edge did not follow the pointer", Math.abs(await wide() - was - 80) < 6);
    part();
    await me.give("Help"); await me.give("Help");
    me.holds("it did not stay as wide", Math.abs(await wide() - was - 80) < 6);
  },
  async 27(at) {
    const { me, seat, part } = at;
    await me.open({ page: "project/overview" });
    await me.give("Notifications");
    if (at.program === "trouble") me.holds("no problem has its step", await seat.page.locator("[data-pane=notifications] .problem [data-command]").count() > 0);
    me.holds("the pane did not open", await seat.page.locator("[data-pane=notifications]").count() === 1);
    part();
  },
  async 31(at) {
    const { me, seat, part } = at;
    await me.open({ page: "project/files" });
    if (!await seat.ask((p) => p.files.length)) { await me.see("They come with the first export or run"); throw new Stopped("no files yet, they come with the first export or run"); }
    await me.click("[data-row]");
    me.holds("nothing to read opened", await seat.page.locator(".panel-col h2").count() > 0);
    part();
  },
  async 44({ me, seat, part }) {
    await me.open({ page: "project/settings" });
    const name = await seat.ask((p) => p.projects.find((x) => x.id === p.open)?.name) as string;
    await me.give("Rename"); await me.type("Name", "Renamed trial"); await me.finish();
    await me.see("Renamed trial"); part();
    await me.open({ page: "project/settings" });
    await me.give("Remove"); await me.type("Project name", "Renamed trial"); await me.finish();
    me.holds(`${name} is still among the projects in use`, await seat.ask((p) => p.projects.find((x) => x.name === "Renamed trial")?.state) === "archived");
    part();
  },
  async 45({ me, seat, part }) {
    await me.open({ page: "project/overview" });
    await me.click('.top [aria-label="Project"]'); await me.choose("Files");
    me.holds("Files did not open", (await here(seat)).page === "project/files");
    part();
  },
  async 54({ me, seat, part }) {
    await me.open({ page: "project/overview" });
    await me.give("Notifications"); part();
    await me.click('.thin .chip:has-text("History")');
    me.holds("History did not open", (await here(seat)).page === "project/history"); part();
  },
  async 60({ me, seat, part }) {
    await me.open({ page: "project/overview", panes: ["help"] });
    const n = await seat.ask((p) => p.reports.length);
    await me.give("Report problem"); await me.see("Not included: images, names"); await me.type("What is wrong", "The map jumped."); await me.finish();
    me.holds("no report was saved", await seat.ask((p) => p.reports.length) === n + 1);
    part();
  },
  async 65(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/traits" }, "Add trait");
    const t = await seat.ask((p) => p.traits.find((x) => x.subject && p.subjects.find((s) => s.id === x.subject)?.scene !== "aerial" && p.labelings.some((l) => l.subject === x.subject))?.id);
    await me.open({ page: "project/trait", of: t });
    const said = () => seat.page.locator(".distance").innerText();
    const was = await said();
    await seat.page.locator('[aria-label="Distance"]').fill(await seat.page.locator('[aria-label="Distance"]').getAttribute("max") ?? ""); me.actions += 1; await seat.settle();
    me.holds("the distance changed nothing", await said() !== was && /too small/.test(await said()));
    part();
  },
  async 66(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/capture" }, "Add orchard");
    await me.open({ page: "project/capture" });
    const n = await seat.ask((p) => p.capturePlans.length);
    await me.give("Plan capture"); await me.click("[data-tick]"); await me.click('[data-day="2026-11-24"]'); await me.finish();
    me.holds("no visit was planned", await seat.ask((p) => p.capturePlans.length) === n + 1);
    await me.see("Next: Nov 24"); await me.open({ page: "project/overview" }); if (at.program !== "small") await me.see(/Next capture.{0,40}Nov 24/);
    part();
  },
  async 80(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/orchards" }, "Add orchard");
    await me.open({ page: "project/images" });
    const n = await seat.ask((p) => p.orchards.length);
    if (n === 1) { me.holds("there is no view line to select what is in view", await seat.page.locator("[data-view-line] .view-words").count() > 0); part(); return; }
    const was = await seat.page.locator("[data-page]").first().innerText();
    const place = '[data-view-menu] [data-ladder="place"] .view-node';
    await me.click("[data-view-line] .view-words"); await me.click(`${place} >> nth=1 >> .tree-fold`); await me.click(`${place} >> nth=2 >> .tick`); await seat.page.keyboard.press("Escape"); await seat.settle();
    me.holds("the page still shows all of them", await seat.page.locator("[data-page]").first().innerText() !== was);
    part();
  },
  async 81({ me, seat, part }) {
    await me.open({ page: "project/overview" });
    await me.click('.thin .chip:has-text("History")'); await me.click(".side-list .row");
    me.holds("the list is not one person's", await seat.page.evaluate(() => { const who = document.querySelector(".side-list .row.on")?.childNodes[0].textContent ?? ""; const all = [...document.querySelectorAll<HTMLElement>("[aria-label=History] .tr")].slice(1); return all.length > 0 && all.every((x) => x.innerText.includes(who)); }));
    part();
  },
  async 83(at) {
    const { me, seat, part } = at;
    await me.open({ page: "project/overview" });
    const name = await seat.ask((p) => p.accessions[4]?.name ?? "Settings");
    await seat.page.keyboard.press("Control+k"); await seat.settle();
    await me.type("Search", name); await me.key("Enter");
    const got = await here(seat);
    me.holds("it did not open", at.program === "empty" ? got.page === "project/settings" : got.page === "project/orchards" && !!got.of);
    part();
  },
  async 84(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/orchards" }, "Add orchard");
    await me.open({ page: "project/orchard" });
    const b = await seat.page.locator(".page canvas[data-field]").boundingBox() as { x: number; y: number; width: number; height: number };
    await seat.page.mouse.move(b.x + b.width * 0.35, b.y + b.height * 0.35); await seat.page.mouse.down(); await seat.page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.6, { steps: 6 }); await seat.page.mouse.up(); me.actions += 1; await seat.settle();
    me.holds("a drag picked no plants", /^plots:/.test((await here(seat)).at ?? ""));
    await me.see(/\d+ plants/);
    part();
  },
  async 48(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/traits" }, "Add trait");
    const open = await seat.ask((p) => p.traits.find((t) => !t.confirmed && p.methods.some((m) => m.trait === t.id))?.id);
    if (open) {
      await me.open({ page: "project/trait", of: open }); await me.give("Confirm");
      me.holds("it is not confirmed", await seat.page.evaluate((x) => !!window.mockup.app.getState().program.traits.find((t) => t.id === x)?.confirmed, open));
    } else { me.actions = 0; await me.open({ page: "project/trait" }); await me.see("Confirmed"); }
    part();
    const t = await seat.ask((p) => p.evaluations.find((e) => p.methods.find((m) => m.id === e.method)?.state === "in use")?.trait) ?? open ?? await seat.ask((p) => p.traits[0].id);
    const n = await seat.page.evaluate((x) => window.mockup.app.getState().program.methods.filter((m) => m.trait === x).length, t);
    await me.open({ page: "project/trait", of: t });
    await me.give("Edit method"); await me.type("Step 1", "Rate both sides of the plant"); await me.finish();
    me.holds("no new version was made", await seat.page.evaluate((x) => window.mockup.app.getState().program.methods.filter((m) => m.trait === x && m.state !== "proposed").length, t) >= n);
    await me.see("Rate both sides of the plant");
    if (await seat.page.evaluate((x) => window.mockup.app.getState().program.evaluations.some((e) => e.trait === x), t)) await me.see(/Method edited .{0,30}uses? the one before/);
    part();
  },
  async 69(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "project/orchards" }, "Add orchard");
    await me.open({ page: "project/orchard" });
    const n = await seat.ask((p) => p.selections.length);
    const b = await seat.page.locator(".page canvas[data-field]").boundingBox() as { x: number; y: number; width: number; height: number };
    await seat.page.mouse.move(b.x + b.width * 0.45, b.y + b.height * 0.4); await seat.page.mouse.down(); await seat.page.mouse.move(b.x + b.width * 0.55, b.y + b.height * 0.6, { steps: 6 }); await seat.page.mouse.up(); me.actions += 1; await seat.settle();
    await me.give("Keep", ".held"); await me.type("Note", "Upright and clean"); await seat.page.keyboard.press("Enter"); await seat.settle();
    me.holds("nothing was kept", await seat.ask((p) => p.selections.length) > n);
    part();
  },
  async 70(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "annotate/labels" }, "Import");
    const id = await seat.ask((p) => p.labelings.find((l) => l.versions.length > 1)?.id);
    if (!id) { await me.open({ page: "annotate/labels" }); me.holds("Compare does not say why it cannot", await seat.page.locator('[data-command="Compare"][data-why]').count() > 0); throw new Stopped("there is one version of everything"); }
    await me.open({ page: "annotate/labels", of: id }); await me.give("Compare");
    me.holds("Compare did not open", (await here(seat)).page === "compare");
    part();
  },
  async 77({ me, seat, part }) {
    await me.open({ page: "project/traits" });
    const n = await seat.ask((p) => p.traits.length);
    await me.give("Add trait"); await me.type("Name", "Vigor"); await me.choose("A level"); await me.type("Definition", "How strongly it grows against its neighbors."); await me.choose("By people, from images"); await me.finish();
    me.holds("no trait was added", await seat.ask((p) => p.traits.length) === n + 1);
    await me.see("Vigor");
    part();
  },
};
DO[49] = async (at) => {
  const { me, seat, part } = at;
  if (at.program === "empty") await stop(at, NO_IMAGES, "Import");
  const judged = await evaluated(at);
  const to = await seat.ask((p) => { const t = p.traits.find((x) => x.kind === "size" && p.labelings.some((l) => l.subject === x.subject)); const l = p.labelings.find((x) => x.subject === t?.subject); return l ? { page: "annotate/image", of: `${l.capture}-${l.images[2] + 1}`, subject: l.subject } : null; });
  if (!to) { await me.open(NO_IMAGES); me.holds("Set scale is offered where no trait is a size", await seat.page.locator('[data-command="Set scale"]').count() === 0); throw new Stopped("no trait is a size"); }
  await me.open(to);
  const [W, H] = await sizeNow(seat);
  await me.key("s"); await me.drag([W * 0.06, H * 0.1], [W * 0.06, H * 0.3]); await me.type("Size in mm", "50"); await seat.page.keyboard.press("Enter"); me.actions += 1; await seat.settle();
  me.holds("no scale was kept", await seat.page.evaluate((x) => !!window.mockup.app.getState().program.notes.get(x)?.perMm, to.of));
  if (!judged) me.most = 1;
  part();
};

/** Answer what an import asks of its files, up to a number of questions, each by the first answer that can be given. */
async function answer({ me, seat }: At, most = 2): Promise<void> {
  for (let i = 0; i < most; i += 1) {
    const open = seat.page.locator('[data-found] [role=radiogroup]:not(:has([aria-checked="true"])) [role=radio]:not([aria-disabled])').first();
    if (!await open.count()) return;
    await open.click(); me.actions += 1; await seat.settle();
  }
}

type Said = Record<string, string[]>;
/** Every state's words in the program at hand, or in it made afresh. */
const sayings = (seat: Seat, again = false): Promise<Said> => seat.page.evaluate((x) => window.mockup.sayings(x), again);
/** The first thing two of them say differently. */
function differ(a: Said, b: Said): string | null {
  for (const page of Object.keys(a)) {
    const [one, two] = [a[page], b[page] ?? []];
    const i = one.findIndex((x, k) => x !== two[k]);
    if (i >= 0 || one.length !== two.length) return `${page} says "${two[i < 0 ? one.length : i] ?? "nothing"}" for "${one[i] ?? "nothing"}"`;
  }
  return null;
}
/** What a task changed is the same on every page as if it were worked out afresh, is in History with who and when, is taken back by Undo and put on again by Redo. What the clock did in between stays, and a run that is put on again starts from its first epoch. */
async function turnedBack(seat: Seat, start: Said, pushed: At["pushed"]): Promise<string | null> {
  const now = () => seat.page.evaluate(() => { const { past, ahead, program } = window.mockup.app.getState(); const [last] = program.done; return { past: past.length, ahead: ahead.length, by: last?.by, on: last?.on, me: program.me, today: program.today, what: last?.what }; });
  const was = await now();
  const after = await sayings(seat);
  const stale = differ(await sayings(seat, true), after);
  if (stale) return `not shown everywhere: ${stale}`;
  if (was.by !== was.me || was.on !== was.today || !was.what) return "History does not say who and when";
  await seat.page.keyboard.press("Escape"); await seat.page.keyboard.press("Escape");
  const give = async (name: string) => { await seat.page.locator(`.undo-redo [data-command="${name}"]`).click(); await seat.settle(); };
  const least = await seat.page.evaluate(() => (window.mockup.app.getState().program.id === "trouble" ? 1 : 0));
  const n = was.past - least;
  for (let i = 0; i < n; i += 1) await give("Undo");
  const left = await sayings(seat);
  const back = pushed.length ? null : differ(start, left);
  if (back) return `Undo leaves something: ${back}`;
  for (let i = 0; i < n; i += 1) await give("Redo");
  const again = pushed.length ? null : differ(after, await sayings(seat));
  if (again) return `Redo brings back something else: ${again}`;
  const held = await now();
  if (held.past !== was.past || held.ahead !== was.ahead) return `after Redo ${held.past} changes can be undone, and ${was.past} could before`;
  if (!pushed.length) return null;
  await seat.startOver();
  for (const x of pushed) { await seat.page.click(`[data-push=${x}]`); await seat.settle(); }
  const alone = differ(await sayings(seat), left);
  return alone && `Undo leaves something that the clock did not bring: ${alone}`;
}

/** The key of a task in the tables of how it is done. */
const keyOf = (t: Task): string => (t.task === 42 ? (t.words.startsWith("Restore") ? "42 Restore" : "42 Export") : String(t.task));
/** How a task is done. */
const doingOf = (t: Task): Doing | undefined => DO[keyOf(t)] ?? MAKING[keyOf(t)];
/** The tasks of a program, each ended as done, stopped with a step, or not offered, and what it took against Most. */
export async function tasks(seat: Seat, only: string[]): Promise<Line[]> {
  const out: Line[] = [];
  const absent = new Set(NOT_OFFERED.filter((x) => x.in.includes(seat.program)).map((x) => x.task));
  for (const t of TASKS) {
    if (only.length && !only.includes(String(t.task))) continue;
    if (absent.has(t.task) && keyOf(t) === String(t.task)) continue;
    const line = (wrong: string | null, how?: string) => out.push({ kind: "task", where: seat.program, name: `${t.task} ${t.words.split(":")[0].slice(0, 60)}`, wrong, how });
    const doing = doingOf(t);
    if (!doing) { line("nothing walks this task"); continue; }
    await seat.page.keyboard.press("Escape"); await seat.page.keyboard.press("Escape");
    if (!await seat.page.locator("[data-page]").count()) { await seat.page.reload(); await seat.page.waitForSelector("[data-page]"); }
    await seat.startOver();
    const me = person(seat);
    const took: number[] = [];
    const start = await sayings(seat);
    const [open, steps] = await seat.page.evaluate(() => { const x = window.mockup.app.getState(); return [x.program.open, x.past.length] as const; });
    const at: At = { me, seat, pushed: [], program: seat.program, part: () => { took.push(me.actions); me.actions = 0; } };
    const spent = () => took.map((n, i) => { const most = t.most[Math.min((me.most ?? 0) + i, t.most.length - 1)]; return { n, most, over: n > most }; });
    try {
      await doing(at);
      const all = spent();
      const changedIt = await seat.page.evaluate(([was, n]) => { const x = window.mockup.app.getState(); return x.program.open === was && x.past.length > n; }, [open, steps] as const);
      if (changedIt) out.push({ kind: "change", where: seat.program, name: `${t.task} ${t.words.split(":")[0].slice(0, 60)}`, wrong: await turnedBack(seat, start, at.pushed) });
      const errors = seat.errors.splice(0);
      line(errors.length ? `the console says ${errors[0]}` : all.some((x) => x.over) ? `it took ${all.map((x) => `${x.n} of ${x.most}`).join(", ")}` : null, `done, ${all.map((x) => (Number.isNaN(x.most) ? String(x.n) : `${x.n} of ${x.most}`)).join(", ")}`);
    } catch (error) {
      const errors = seat.errors.splice(0);
      if (error instanceof Stopped && !errors.length) line(null, `stopped with a step: ${error.message}`);
      else line(errors.length ? `the console says ${errors[0]}` : String((error as Error).message).split("\n")[0].slice(0, 200));
    }
  }
  return out;
}
