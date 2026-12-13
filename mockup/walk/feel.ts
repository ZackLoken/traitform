import type { Line } from "./checks.ts";
import { person } from "./person.ts";
import { held, type Item, items, labeled } from "./tasks.ts";
import type { Seat } from "./window.ts";

/** What a hand feels on the canvas: a drag keeps up with the pointer, a click takes the smallest thing under it, Escape steps out, and the view stays where it was. */

type Dot = [number, number];
/** A pixel of the image as a place on the screen, and how much one is scaled. */
async function screen(seat: Seat): Promise<{ at: (q: Dot) => Dot; k: number; box: { x: number; y: number; width: number; height: number } }> {
  const [l, t, k, x, y, width, height] = await seat.page.evaluate(() => { const el = document.querySelector<HTMLElement>("[data-scale]") as HTMLElement; const b = el.getBoundingClientRect(); return [b.left + Number(el.dataset.left), b.top + Number(el.dataset.top), Number(el.dataset.scale), b.x, b.y, b.width, b.height]; });
  return { at: ([a, b]) => [l + a * k, t + b * k], k, box: { x, y, width, height } };
}
/** How the image in front is seen, as text. */
const view = (seat: Seat) => seat.page.evaluate(() => JSON.stringify(window.mockup.app.getState().look));
/** How many steps History holds. */
const steps = (seat: Seat) => seat.page.evaluate(() => window.mockup.app.getState().past.length);
/** The tool in hand. */
const toolOn = (seat: Seat) => seat.page.evaluate(() => window.mockup.app.getState().canvas.tool);
/** Whether one item lies inside another and is smaller. */
const inside = (a: Item, b: Item): boolean => a !== b && a.mid[0] > b.box[0] && a.mid[0] < b.box[0] + b.box[2] && a.mid[1] > b.box[1] && a.mid[1] < b.box[1] + b.box[3] && a.box[2] * a.box[3] < b.box[2] * b.box[3];

/** How the canvas feels in a person's hand: it zooms, pans, picks and draws as each tool says. */
export async function feel(seat: Seat): Promise<Line[]> {
  const out: Line[] = [];
  const line = (name: string, wrong: string | null) => out.push({ kind: "feel", where: seat.program, name, wrong });
  const to = await labeled(seat, "box") ?? await labeled(seat, "polygon");
  if (!to) return out;
  const me = person(seat);
  const { page } = seat;
  const fresh = async () => { await page.keyboard.press("Escape"); await seat.startOver(); await me.open(to); };
  const own = async () => (await items(seat)).filter((x) => x.layer === "labels" && x.box[2] > 0);

  /** One away from the others, whose middle nothing smaller covers. */
  const free = async (): Promise<Item> => { const all = await items(seat); const x = (await own()).find((y) => !all.some((z) => inside(z, y)) && !all.some((z) => inside(y, z))); if (!x) throw new Error("no label stands alone"); return x; };
  const follow = async (name: string, ready: () => Promise<void>) => {
    await fresh(); await ready();
    const s = await screen(seat);
    const inView = (x: Item) => { const [a, b] = s.at(x.mid); return a > s.box.x + 80 && a < s.box.x + s.box.width - 80 && b > s.box.y + 80 && b < s.box.y + s.box.height - 80; };
    const all = await items(seat);
    const x = (await own()).find((y) => inView(y) && !all.some((z) => inside(z, y)));
    if (!x) { line(name, "no label is in view"); return; }
    const [a, b] = s.at(x.mid);
    const before = await view(seat);
    await page.mouse.click(a, b); await seat.settle();
    const id = await held(seat);
    const was = (await items(seat)).find((y) => y.id === id) as Item;
    await page.mouse.move(a, b); await page.mouse.down();
    let worst = 0;
    for (const [dx, dy] of [[9, 4], [23, 11], [41, 30], [36, 22]] as Dot[]) {
      await page.mouse.move(a + dx, b + dy); await seat.settle();
      const [x0, y0] = await page.evaluate(() => { const g = document.querySelector('.stage-in [data-shape].on, .stage-in .on[data-shape]') ?? document.querySelectorAll(".stage-in svg")[1].querySelector("[data-shape]"); const r = (g?.querySelector(":scope > polygon, :scope > rect, :scope > circle") ?? g)?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : [0, 0]; });
      const [cx, cy] = s.at(was.mid);
      worst = Math.max(worst, Math.hypot(x0 - cx - dx, y0 - cy - dy));
    }
    await page.mouse.up(); await seat.settle();
    const now = (await items(seat)).find((y) => y.id === id) as Item;
    const [p, q] = [s.at(was.mid), s.at(now.mid)];
    const off = Math.hypot(q[0] - p[0] - 36, q[1] - p[1] - 22);
    line(name, worst > 4 ? `it lies ${worst.toFixed(1)} pixels from the pointer while it is dragged` : off > 4 ? `it was let go ${off.toFixed(1)} pixels from the pointer` : await view(seat) !== before ? "the view moved" : null);
  };
  await follow("a label follows the pointer at the fit", async () => undefined);
  await follow("a label follows the pointer brought near and moved", async () => {
    const x = await free(); const s = await screen(seat); const [a, b] = s.at(x.mid);
    await page.mouse.move(a, b); for (let i = 0; i < 5; i += 1) { await page.mouse.wheel(0, -120); await seat.settle(); }
    await page.keyboard.down("Space"); await page.mouse.down(); await page.mouse.move(a - 60, b + 30, { steps: 4 }); await page.mouse.up(); await page.keyboard.up("Space"); await seat.settle();
  });

  await fresh();
  const small = await free();
  const [x0, y0, w0, h0] = small.box;
  if (await page.evaluate(() => window.mockup.front()?.shape) === "box") { await me.key("b"); await me.drag([Math.max(0, x0 - 150), Math.max(0, y0 - 150)], [x0 + w0 + 150, y0 + h0 + 150]); await me.key("Escape"); } else { await me.key("p"); await me.give("Freehand"); await me.drag([x0 - 150, y0 - 150], [x0 + w0 + 150, y0 - 150], [x0 + w0 + 150, y0 + h0 + 150], [x0 - 150, y0 + h0 + 150], [x0 - 150, y0 - 150]); await me.key("Escape"); }
  await me.key("Escape");
  const drawn = (await items(seat)).find((y) => inside(small, y) && !y.id.startsWith("l-"));
  await me.tap(small.mid);
  line("a click takes the smallest thing under it", !drawn ? "no larger one was drawn round it" : await held(seat) === small.id ? null : "it took the one round it");

  await fresh();
  const wrong: string[] = [];
  for (const name of await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-tools] [data-command]")].filter((x) => x.getClientRects().length && x.getAttribute("aria-disabled") !== "true" && x.dataset.command !== "Select").map((x) => x.dataset.command as string))) {
    const n = await steps(seat);
    await page.locator(`[data-tools] [data-command="${name}"]`).click(); await seat.settle();
    if (await toolOn(seat) === "Select") continue;
    await page.keyboard.press("Escape"); await seat.settle();
    if (await toolOn(seat) !== "Select") wrong.push(`${name} stays in hand`);
    if (await steps(seat) !== n) wrong.push(`${name} changed something`);
  }
  line("Escape puts every tool down", wrong.join("; ") || null);

  const kind = to && await page.evaluate(() => window.mockup.front()?.shape);
  if (kind === "box") {
    await fresh(); const n = await steps(seat); const s = await screen(seat); const [a, b] = s.at([200, 200]);
    await page.keyboard.press("b"); await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(a + 60, b + 60, { steps: 3 }); await page.keyboard.press("Escape"); await page.mouse.up(); await seat.settle();
    line("Escape while a box is drawn drops it and keeps the tool", await steps(seat) !== n ? "the box was kept" : await toolOn(seat) !== "Box" ? "the tool was put down with it" : null);
  }

  await fresh();
  const x = await free();
  const s = await screen(seat); const [a, b] = s.at(x.mid);
  await page.mouse.move(a, b); for (let i = 0; i < 6; i += 1) { await page.mouse.wheel(0, -120); await seat.settle(); }
  const near = await screen(seat); const [p, q] = near.at(x.mid);
  await page.mouse.move(p, q); await page.mouse.wheel(0, -120); await seat.settle();
  const t = await screen(seat); const [c, d] = t.at(x.mid);
  line("the wheel keeps what is under the pointer under it", t.k <= near.k ? "it did not come nearer" : Math.hypot(c - p, d - q) > 3 ? `it slid ${Math.hypot(c - p, d - q).toFixed(1)} pixels` : null);
  await fresh();
  const jumped: string[] = [];
  const still = async (name: string, doing: () => Promise<void>) => { const v = await view(seat); await doing(); if (await view(seat) !== v) jumped.push(name); };
  await still("a click", () => me.tap(x.mid));
  await still("a value", () => me.key("2"));
  await still("Undo", () => me.key("Control+z"));
  await still("Delete", async () => { await me.tap(x.mid); await me.key("Delete"); });
  await still("Undo of Delete", () => me.key("Control+z"));
  line("the view stays where it was through an edit", jumped.length ? `${jumped.join(", ")} moved it` : null);

  await fresh();
  const y = await free(); const u = await screen(seat); const [e, f] = u.at(y.mid);
  await page.mouse.click(e, f); await page.mouse.move(e, f); await page.mouse.down(); await page.mouse.move(u.box.x + u.box.width + 200, u.box.y - 60, { steps: 4 }); await page.mouse.up(); await seat.settle();
  const last = (await items(seat)).find((z) => z.id === y.id);
  await page.mouse.move(e, f); await seat.settle();
  const after = (await items(seat)).find((z) => z.id === y.id);
  const [W, H] = await page.evaluate(() => (document.querySelector(".stage-in svg[viewBox]")?.getAttribute("viewBox") ?? "").split(" ").slice(2).map(Number));
  line("a drag let go outside the image ends there", !last || !after ? "the label is gone" : last.box.join() !== after.box.join() ? "it still follows the pointer" : last.box[0] < -1 || last.box[1] < -1 || last.box[0] + last.box[2] > W + 1 || last.box[1] + last.box[3] > H + 1 ? "it lies outside the image" : null);
  await byOffers(seat, line);
  await byTwo(seat, line);
  for (const error of seat.errors.splice(0)) line("no error is said", error);
  return out;
}

type Say = (name: string, wrong: string | null) => void;
/** What becomes of proposals: a corner dragged corrects one, the Enter that ends a typed word stays in its field, and Complete asks once for all that are left. */
async function byOffers(seat: Seat, line: Say): Promise<void> {
  const to = await seat.page.evaluate(() => { const { program: p } = window.mockup.app.getState(); const q = p.proposals.find((x) => !x.removed && p.labelings.find((l) => l.subject === x.subject)?.shape === "box"); return q ? { page: "annotate/image", of: `${q.capture}-${q.images[0] + 1}`, subject: q.subject } : null; });
  if (!to) return;
  const me = person(seat);
  const { page } = seat;
  const offers = async () => (await items(seat)).filter((x) => x.layer === "proposals" && x.open);
  const mine = async () => (await items(seat)).filter((x) => x.layer === "labels").length;
  await seat.startOver(); await me.open(to);
  const one = (await offers())[0];
  const n = await mine();
  await me.tap(one.mid);
  if (await held(seat) !== one.id) line("a proposal's corner dragged corrects it", "a click did not take it in hand");
  else {
    const [x, y, w, h] = one.box;
    await me.drag([x + w, y + h], [x + w + 40, y + h + 30]);
    const now = (await items(seat)).find((z) => z.id === one.id);
    line("a proposal's corner dragged corrects it", !now || now.layer !== "labels" || await mine() !== n + 1 ? "it is no label" : Math.abs(now.box[2] - w - 40) > 4 ? "it did not grow with the corner" : null);
  }

  await seat.startOver(); await me.open(to);
  await me.give("Flag");
  await page.keyboard.type("Is this one open"); await page.keyboard.press("Enter"); await seat.settle();
  const still = await page.evaluate(() => { const { here, program } = window.mockup.app.getState(); return here.of === new URLSearchParams(location.search).get("of") && !here.ask && program.flags[0].text === "Is this one open"; });
  line("the Enter that ends typed words belongs to the typing", still && await page.evaluate((of) => window.mockup.app.getState().here.of === of, to.of) ? null : "the image was completed or the words were not kept");

  for (const [all, kept] of [["Accept all", 1], ["Reject all", 0]] as [string, number][]) {
    await seat.startOver(); await me.open(to);
    const left = (await offers()).length;
    const had = await mine();
    await me.key("Enter");
    if (!await page.locator("[role=dialog]").count()) { line(`Complete with proposals left asks once: ${all}`, "it did not ask"); continue; }
    await me.choose(all);
    await me.open(to);
    const done = await page.evaluate(() => document.body.innerText.includes("Completed"));
    const now = await mine();
    line(`Complete with proposals left asks once: ${all}`, !done ? "the image is not completed" : (await offers()).length ? "some are still open" : now !== had + left * kept ? `${left} were left, ${had} labels became ${now}` : null);
  }
}
/** Two people draw on the same image: the second sees nothing of the first's, and then the two lie side by side and one is taken. */
async function byTwo(seat: Seat, line: Say): Promise<void> {
  const name = "two people who draw on one image are held apart until both are done";
  await seat.startOver();
  const found = await seat.page.evaluate(() => {
    const { program: p } = window.mockup.app.getState();
    const here = (c: { dataset: string }) => p.datasets.find((d) => d.id === c.dataset)?.state === "here";
    const s = p.subjects.find((x) => p.labelings.find((l) => l.subject === x.id)?.shape === "box" && p.captures.some((c) => c.scene === x.scene && here(c) && !p.labelings.some((l) => l.capture === c.id) && !p.proposals.some((q) => q.capture === c.id)));
    const c = s && p.captures.find((x) => x.scene === s.scene && here(x) && !p.labelings.some((l) => l.capture === x.id) && !p.proposals.some((q) => q.capture === x.id));
    const other = p.people.find((x) => x.id !== p.me);
    return s && c && other ? { to: { page: "annotate/image", of: `${c.id}-1`, subject: s.id }, other: p.people.filter((y) => y.name === other.name).length > 1 ? `${other.name}, ${other.team}` : other.name, me: p.people.find((x) => x.id === p.me)?.name ?? "" } : null;
  });
  if (!found) return;
  const me = person(seat);
  const { to, other } = found;
  const mine = async () => (await items(seat)).filter((x) => x.layer === "labels").length;
  const box = (x: number): Promise<void> => me.drag([x, 300], [x + 120, 620]);
  await me.open(to); await me.key("b"); await box(300); await me.key("Escape"); await me.key("Enter");
  await me.open({ page: "annotate/queue" }); await me.give("Request labels"); await me.choose(other); await me.finish();
  await me.click('[aria-label="Switch person"]'); await me.choose(new RegExp(other));
  await me.open(to);
  const seen = (await items(seat)).length;
  const told = await seat.page.evaluate((x) => (document.querySelector("[data-page]") as HTMLElement).innerText.includes(x), `${found.me} labeled this image`);
  await me.key("b"); await box(300); await box(900); await me.key("Escape"); await me.key("Enter");
  await me.open(to);
  const apart = await seat.page.locator(".answers [data-command='Use this answer']").count();
  if (!apart) { line(name, seen ? `the second sees ${seen} items` : "the two are not laid side by side"); return; }
  await seat.page.locator(".answers [data-command='Use this answer']").nth(1).click(); await seat.settle();
  await me.open(to);
  line(name, seen ? `the second sees ${seen} items` : !told ? "the second is not told why nothing shows" : await mine() !== 2 ? "taking the second's did not put their labels on the image" : await seat.page.locator(".answers").count() ? "it is still open" : null);
}
