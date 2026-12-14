import type { Line } from "./checks.ts";
import { PAGES } from "./order.ts";
import { person, type Person } from "./person.ts";
import { hollow } from "./see.ts";
import type { Seat } from "./window.ts";

/** Someone who has never seen the application names the institution and gets to a first answer, whatever they press first. They read the page in front and press what it offers, never New subject and never Confirm. */

type Goal = "rating" | "box" | "height";
interface Want { name: string; means: string; gives: RegExp; file: string; unit: string; place: string }
/** What this person wants, in the words they type where a dialog asks. */
const WANTS: Record<Goal, Want> = {
  rating: { name: "Leaf spot", means: "How much of the leaf is spotted", gives: /^A level/, file: "phone", unit: "", place: "Labeling" },
  box: { name: "Spots", means: "How many spots a leaf has", gives: /^A count/, file: "phone", unit: "", place: "Labeling" },
  height: { name: "Plant height", means: "From the ground to the highest point", gives: /^A height/, file: "flight", unit: "m", place: "Results" },
};
/** What is pressed first: a page of the row, or nothing but what the first page offers. */
const FIRST: [string, string, string][] = [["what the first page offers", "Home", ""], ["images first", "Home", "Images"], ["trait first", "Home", "Traits"], ["Labeling first", "Labeling", ""], ["Results first", "Results", ""]];
const NEVER = ["Add subject", "Confirm", "Edit subject", "Undo", "Remove", "Restore", "Clear filter", "Open"];

/** Open a page by its place and row. */
async function row(seat: Seat, place: string, page: string): Promise<void> {
  await seat.page.locator("nav.places").getByRole("button", { name: place, exact: true }).click();
  await seat.settle();
  if (page) await seat.page.locator(".thin nav").getByRole("button", { name: new RegExp(`^${page}`) }).first().click();
  await seat.settle();
}
/** Answer what a dialog asks, from what it says, and do the one thing it is there to do. */
async function fill(seat: Seat, want: Want): Promise<string | null> {
  const { page } = seat;
  const title = await page.locator("[data-form]").getAttribute("data-form");
  const typed: Record<string, string> = { Name: title === "Add trait" ? want.name : title === "Name institution" ? "Hedgerow Station" : "Pond Row", "What is your name?": "Nora Lind", Unit: want.unit, Rows: "4", Columns: "12" };
  const file = page.locator(`[data-form] [data-file=${want.file}]`);
  if (await file.count()) { await file.click(); await seat.settle(); }
  if (title === "Add trait") { await page.locator("[data-form] [role=radio]").filter({ hasText: want.gives }).click(); await seat.settle(); }
  const had = new Set<string>();
  for (let i = 0; i < 14; i += 1) {
    const why = await page.locator("[data-form] [data-main]").getAttribute("data-why");
    if (why === null) { await page.locator("[data-form] [data-main]").click(); await seat.settle(); return null; }
    const bare = await page.evaluate((x) => [...document.querySelectorAll<HTMLInputElement>("[data-form] :is(input, textarea)")].filter((y) => !y.value).map((y) => y.getAttribute("aria-label") ?? "").find((y) => !x.includes(y)), [...had]);
    if (bare) { had.add(bare); await page.locator(`[data-form] :is(input, textarea)[aria-label="${bare}"]`).fill(typed[bare] ?? (/Definition/.test(bare) ? want.means : "3")); await seat.settle(); continue; }
    const one = page.locator("[data-form] [role=radiogroup]:not(:has([aria-checked=true])) [role=radio]:not([aria-disabled])").first();
    const tick = page.locator("[data-form] .ticks:not(:has([aria-checked=true])) [role=checkbox]").first();
    const first = await one.count() ? one : await tick.count() ? tick : page.locator("[data-form] .files-in:not(:has([aria-pressed=true])) [data-file]").first();
    const days = page.locator("[data-form] .month [data-day]:not([aria-disabled])").last();
    if (!await first.count() && await days.count() && !had.has("day")) { had.add("day"); await days.click(); await seat.settle(); continue; }
    if (!await first.count()) return `${title} cannot go on: ${why}`;
    await first.click(); await seat.settle();
  }
  return `${title} asks without end`;
}
/** Whether the first answer stands on the screen, given here where the page is ready for it. */
async function reached(me: Person, goal: Goal): Promise<boolean> {
  const { seat } = me;
  const { page } = seat;
  if (goal === "height") return page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-page] .table")].some((x) => /\d\.\d m\b/.test(x.innerText)));
  if (await seat.at() !== "annotate/image" || !await page.locator("[data-scale]").count()) return false;
  const boxes = await page.locator('[data-command="Box"]:not([aria-disabled]):visible').count();
  if (goal === "rating") {
    if (boxes || await page.locator(".layers .give").count() < 2) return false;
    await me.key("3");
    return await page.locator(".layers .give[aria-pressed=true]").count() === 1;
  }
  if (!boxes) return false;
  const drawn = () => page.locator("[data-scale] [data-shape]").count();
  const was = await drawn();
  const [W, H] = await page.evaluate(() => (document.querySelector(".stage-in svg[viewBox]")?.getAttribute("viewBox") ?? "0 0 1 1").split(" ").slice(2).map(Number));
  await me.give("Box");
  await me.drag([W * 0.3, H * 0.3], [W * 0.4, H * 0.4]);
  return await drawn() === was + 1;
}
/** What the page in front offers to press: its one step where it is empty, then what is asked of a person, then its main command. */
const offered = (seat: Seat): Promise<{ names: string[]; empty: string | null }> => seat.page.evaluate((never) => {
  const root = document.querySelector<HTMLElement>("[data-page]") as HTMLElement;
  const acts = (all: Iterable<HTMLElement>) => [...all].filter((x) => x.getClientRects().length && !x.hasAttribute("aria-disabled")).map((x) => x.dataset.command as string).filter((x) => !never.includes(x));
  const bare = [...root.querySelectorAll<HTMLElement>(".empty")].find((x) => x.getClientRects().length);
  return { names: [...new Set([...acts(root.querySelectorAll(".empty [data-command]")), ...acts(root.querySelectorAll(".next [data-command]")), ...acts(root.querySelectorAll(".needs [data-command], .told [data-command]")), ...acts(document.querySelectorAll(".thin .cmd.main[data-command]"))])], empty: bare && !acts(bare.querySelectorAll("[data-command]")).length && !bare.querySelector("[data-to]") ? bare.innerText.replace(/\s+/g, " ") : null };
}, NEVER);

/** One way a person might look for a goal, by the order they try the places in, and whether it reaches it. */
async function way(seat: Seat, goal: Goal, [order, place, page]: [string, string, string]): Promise<Line> {
  const me = person(seat);
  const want = WANTS[goal];
  const line = (wrong: string | null, how?: string): Line => ({ kind: "wander", where: "first", name: `a first ${goal}, ${order}`, wrong, how });
  const path: string[] = [];
  const pressed = new Set<string>();
  const bad: string[] = [];
  const scan = async () => { const at = await seat.at(); for (const x of await seat.page.evaluate(hollow)) bad.push(`${at}: ${x}`); };
  await seat.startOver();
  await me.give("Name institution");
  const stuck = await fill(seat, want);
  if (stuck) return line(stuck);
  if (order !== FIRST[0][0]) await row(seat, place, page);
  let turns = 0;
  for (let i = 0; i < 18; i += 1) {
    await scan();
    if (await reached(me, goal)) {
      await scan();
      for (const x of PAGES.filter((y) => y.row === "yes")) { await row(seat, x.place, x.name); await scan(); const { empty } = await offered(seat); if (empty) bad.push(`${x.id} gives no way on: ${empty.slice(0, 60)}`); }
      return line(bad.length ? `${[...new Set(bad)].slice(0, 6).join("; ")}; after ${path.join(", ")}` : null, path.join(", "));
    }
    const at = await seat.at();
    const { names, empty } = await offered(seat);
    if (empty) return line(`${at} gives no way on: ${empty.slice(0, 80)}; after ${path.join(", ")}`);
    const next = names.find((x) => !pressed.has(`${at}/${x}`));
    if (next) {
      pressed.add(`${at}/${next}`); path.push(next);
      await me.give(next);
      if (await seat.page.locator("[data-form]").count()) { await scan(); const wrong = await fill(seat, want); if (wrong) return line(`${wrong}; after ${path.join(", ")}`); }
      continue;
    }
    if (turns > 6) break;
    turns += 1;
    path.push(want.place);
    for (const key of [...pressed]) if (key.startsWith(want.place.toLowerCase())) pressed.delete(key);
    await row(seat, want.place, "");
  }
  return line(`it was never reached; after ${path.join(", ")}${bad.length ? `; ${bad[0]}` : ""}`);
}

/** Every goal sought in every order, each a line. */
export async function wander(seat: Seat): Promise<Line[]> {
  const out: Line[] = [];
  for (const goal of Object.keys(WANTS) as Goal[]) for (const order of FIRST) {
    try { out.push(await way(seat, goal, order)); } catch (error) { out.push({ kind: "wander", where: "first", name: `a first ${goal}, ${order[0]}`, wrong: String(error).split("\n")[0] }); }
  }
  return out;
}
