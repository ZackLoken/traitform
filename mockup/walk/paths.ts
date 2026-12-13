import type { Line } from "./checks.ts";
import { PATHS } from "./order.ts";
import { person, type Person } from "./person.ts";
import type { Seat } from "./window.ts";

/** A person's work gone through from its first step to its last in one window, each step on what the one before it made. */

/** A step with nothing to do is one nothing walks yet, and the path ends there. */
type Step = [name: string, doing: ((at: At) => Promise<void>) | null];
interface At { me: Person; seat: Seat; place: (name: string) => Promise<void>; row: (name: string) => Promise<void>; /** Open Files, Settings or the projects from the project's name. */ menu: (name: string) => Promise<void> }
interface Path { program: string; steps: Step[] }

const now = (seat: Seat) => seat.page.evaluate(() => window.mockup.app.getState().here);
const count = (seat: Seat, what: "orchards" | "plants" | "captures" | "traits" | "subjects" | "references" | "proposals" | "databases" | "methods"): Promise<number> => seat.page.evaluate((x) => window.mockup.app.getState().program[x].length, what);
const begin: Step = ["a new project", async ({ me, seat }) => {
  await me.open({ page: "projects" });
  await me.give("New project"); await me.type("Name", "Hedgerow trial"); await me.type("What is your name?", "Nora Lind"); await me.finish();
  me.holds("the project is not open", (await now(seat)).page === "project/overview");
}];
const orchard: Step = ["an orchard typed as rows by plants", async ({ me, seat, row }) => {
  await row("Orchards");
  await me.give("Add orchard"); await me.type("Name", "Pond Row"); await me.type("Rows", "6"); await me.type("Plants in a row", "20"); await me.finish();
  me.holds("it has not the plants that were typed", await count(seat, "plants") === 120);
}];
const crop = (name: string, grows: string): Step => ["a crop added", async ({ me, row }) => {
  await row("Traits"); await me.give("Add crop"); await me.type("Name", name); await me.choose(grows); await me.finish(); await me.see(name);
}];
const trait = (name: string, gives: string, how: string, unit?: string): Step => ["a trait added", async ({ me, row }) => {
  await row("Traits"); await me.give("Add trait"); await me.type("Name", name); await me.choose(gives); await me.type("What it means, in the breeder's words", "As the breeder says it.");
  if (unit) await me.type("Unit", unit);
  await me.choose(how); await me.finish(); await me.see(name);
}];
const phone: Step = ["a folder of phone images in", async ({ me, seat, row }) => {
  await row("Images"); await me.give("Import"); await me.click("[data-file=phone]"); await me.see("120 images"); await me.finish();
  me.holds("the images are not one for each plant", await seat.ask((p) => p.captures.reduce((n, c) => n + c.count, 0)) === 120);
}];
const byName: Step = ["matched to their plants by name", async ({ me, seat }) => {
  await me.give("Match plants"); await me.see("012a.jpg is plot 12"); await me.finish();
  me.holds("some have no plant", await seat.ask((p) => [...p.notes.values()].filter((x) => x.unmatched).length) === 0);
}];
const confirm: Step = ["the trait confirmed", async ({ me, row, seat }) => {
  await row("Traits"); await me.click("[data-page] .table [data-row], [data-page] [data-to='project/trait']");
  if ((await now(seat)).page !== "project/trait") await me.click("[data-page] [data-to='project/trait']");
  await me.give("Confirm"); await me.see("Confirmed");
}];
const values = (n: number, what: string): Step => [what, async ({ me, seat }) => {
  if (n > 4) await me.give("Update results");
  const got = await seat.page.evaluate(() => { const { program: p, here } = window.mockup.app.getState(); return window.mockup.measured(here.of ?? "", p); });
  me.holds(`${got} plants have a value`, got >= n);
}];
const flightIn = (how: "new" | "here"): Step => ["a flight's orthomosaic, height model and cloud in", async ({ me, seat, row }) => {
  await row("Images"); await me.give("Import"); await me.click("[data-file=flight]");
  if (how === "new") await me.type("Its name", "Pond Row");
  await me.choose("Sea level"); await me.finish();
  me.holds("its three pictures are not here", await seat.ask((p) => p.rasters.filter((r) => r.day === "2026-11-13").length) === 3);
}];

const WALKS: Path[] = [
  { program: "first", steps: [
    begin, orchard,
    ["its accessions from a table", async ({ me, seat }) => { await me.give("Import"); await me.click("[data-file=plants]"); await me.choose("Accession"); await me.finish(); me.holds("a plant has no accession", await seat.ask((p) => p.plants.every((x) => !!x.accession)) && await count(seat, "plants") === 120); }],
    crop("Plum", "A bush"), trait("Vigor", "A level, as 1 to 5", "People rate or label images"), phone, byName,
    ["what is labeled set up", async ({ me, place, seat }) => { await place("Annotate"); await me.see("No subjects yet"); await me.give("New subject"); await me.finish(); me.holds("the trait is not seen by it", await seat.ask((p) => p.traits[0].subject === p.subjects[0].id)); }],
    ["the trait confirmed", async (at) => { await at.place("Project"); await (confirm[1] as (x: At) => Promise<void>)(at); }],
    ["images rated by one person", async ({ me, place, row, seat }) => {
      await place("Annotate"); await row("Canvas");
      for (const key of ["3", "4", "2", "5"]) { await me.key(key); await me.key("ArrowRight"); }
      me.holds("four ratings are not four labels", await seat.ask((p) => p.labelings[0].completed) === 4);
    }],
    ["the same images rated by a second, who does not see the first's", async ({ me, row, seat }) => {
      await row("Review queue"); await me.give("Request labels"); await me.type("Their name", "Ben Ortiz"); await me.finish();
      await me.click('[aria-label="Switch person"]'); await me.choose(/Ben Ortiz/);
      await me.see("Asked of you"); await me.give("Review");
      for (const key of ["3", "4", "3", "5"]) {
        me.holds("the first person's answer shows", await seat.page.locator(".layers .give[aria-pressed=true]").count() === 0);
        await me.key(key);
      }
      me.holds("the two are not laid side by side", await seat.ask((p) => p.labelings[0].second?.differ) === 1);
    }],
    ["where they differ, settled", async ({ me, row, seat }) => { await row("Review queue"); await me.see("1 image labeled differently"); await me.give("Review"); await me.see("Ben Ortiz"); await me.give("Use this"); me.holds("it is still open", await seat.ask((p) => p.labelings[0].second?.open) === 0); }],
    ["a value for each plant that was rated", async (at) => { await at.place("Project"); await at.row("Traits"); await at.me.click("[data-page] [data-to='project/trait']"); await (values(4, "")[1] as (x: At) => Promise<void>)(at); }],
    ["a plant that died, marked", async ({ me, row, seat }) => { await row("Orchards"); const f = await seat.page.locator("[data-page] canvas[data-field]").boundingBox() as { x: number; y: number; width: number; height: number }; await seat.page.mouse.click(f.x + f.width * 0.525, f.y + f.height * 0.42); await seat.settle(); const at = (await now(seat)).at ?? (await now(seat)).of; me.holds("a click on the field picked no plant", !!at); await me.give("Set status"); await me.choose("Dead"); await me.click("[data-day]:not(.other):not([aria-disabled])"); me.holds("none is dead", await seat.ask((p) => p.plants.filter((x) => x.state === "dead").length) === 1); }],
    ["exported to a file", null],
  ] },
  { program: "first", steps: [
    begin,
    ["the plant database and the field app connected", async ({ me, seat, menu }) => {
      await menu("Settings");
      await me.give("Connect"); await me.type("Address", "plants.example.org"); await me.type("Access code", "oak-4471"); await me.finish();
      me.holds("no plants came", await count(seat, "plants") > 0 && await count(seat, "databases") === 1);
    }],
    ["traits picked from the database", async ({ me, seat, place, row }) => { await place("Project"); await row("Traits"); await me.click('[data-page] .table button:has-text("Use it here")'); me.holds("no trait is here", await count(seat, "traits") === 1); }],
    ["images in, with their plants named", async ({ me, seat, menu, place, row }) => {
      if (!await seat.ask((p) => !!p.app)) { await menu("Settings"); await me.give("Connect"); await me.type("Address", "field.example.org"); await me.type("Access code", "oak-4471"); await me.finish(); }
      await place("Project"); await row("Images"); await me.give("Import"); await me.choose("The field app"); await me.finish();
      me.holds("an image has no plant", await count(seat, "captures") === 1 && await seat.ask((p) => [...p.notes.values()].every((x) => !x.unmatched)));
    }],
    ["twenty labeled", async ({ me, seat, place }) => {
      await place("Annotate");
      if (!await count(seat, "subjects")) { await me.give("New subject"); if (await seat.page.locator('[aria-label="Name"]').inputValue() === "") await me.type("Name", "Plant"); await me.finish(); await place("Annotate"); }
      for (let i = 0; i < 20; i += 1) {
        const how = await seat.page.evaluate(() => window.mockup.front()?.shape);
        if (how === "whole image") await me.key("2"); else { await me.key("b"); await me.drag([300, 300], [700, 900]); await me.key("Enter"); continue; }
        await me.key("ArrowRight");
      }
      me.holds("twenty are not completed", await seat.ask((p) => p.labelings.reduce((n, l) => n + l.completed, 0)) >= 20);
    }],
    ["the first run, its model, its errors", null],
  ] },
  { program: "large", steps: [
    ["images of one orchard on five dates, weeks apart", async ({ me, seat, place }) => {
      await place("Project"); const days = await seat.ask((p) => p.captures.filter((c) => c.scene === "branch" && c.dataset === "d1").map((c) => c.id)); me.holds(`there are ${days.length} dates`, days.length >= 5);
      await me.open({ page: "annotate/image", of: `${days[days.length - 1]}-31` }); await me.see(/completed/);
    }],
    ["labels of two states", async ({ me, seat }) => {
      const n = await seat.ask((p) => p.labelings.length);
      await me.key("b"); await me.drag([200, 200], [260, 420]); await me.key("2"); await me.drag([400, 200], [460, 420]); await me.key("Enter");
      me.holds("the date has no labels", await seat.ask((p) => p.labelings.length) === n + 1);
    }],
    ["a run", null],
  ] },
  { program: "large", steps: [
    ["samples with calipers in their images", async ({ me, seat, place }) => { await place("Project"); await me.open({ page: "project/images", by: "sample" }); me.holds("no sample has a size on a bench", await seat.ask((p) => p.samples.length) > 0); }],
    ["a scale put right", async ({ me, seat }) => {
      const to = await seat.ask((p) => { const s = p.subjects.find((x) => p.labelings.find((l) => l.subject === x.id)?.shape === "polygon" && p.traits.some((t) => t.kind === "size" && t.subject === x.id)); const c = p.captures.find((x) => x.scene === s?.scene); return { page: "annotate/image", of: `${c?.id}-7`, subject: s?.id }; });
      await me.open(to); await me.key("s"); await me.drag([200, 300], [200, 900]); await me.type("How long it is, in mm", "50"); await me.key("Enter");
      me.holds("no scale was kept", await seat.page.evaluate((x) => !!window.mockup.app.getState().program.notes.get(x)?.perMm, to.of));
    }],
    ["outlines", async ({ me, seat }) => { const n = await seat.page.evaluate(() => window.mockup.front()?.layers[0].shapes.length ?? 0); await me.give("Freehand"); await me.drag([300, 300], [420, 300], [420, 420], [300, 420], [300, 300]); me.holds("no outline was drawn", await seat.page.evaluate(() => window.mockup.front()?.layers[0].shapes.length ?? 0) === n + 1); }],
    ["a run, and its error against the reference", null],
  ] },
  { program: "first", steps: [
    begin, flightIn("new"),
    ["the plants found on it, for an orchard with no list", async ({ me, seat }) => { await me.see("No plant list"); await me.give("Find plants"); await me.see("120 crowns"); await me.finish(); me.holds("they are not all here", await count(seat, "plants") === 120); }],
    crop("Plum", "A tree"), trait("Plant height", "A height or a volume", "From a flight", "m"),
    ["the trait confirmed", async ({ me }) => { await me.give("Confirm"); await me.see("Confirmed"); }],
    values(100, "the height of each plant"),
    ["two that touch cut apart", async ({ me, place, seat, row }) => {
      await place("Project"); await row("Orchards"); await me.click("[data-page] [data-to='project/orchard']"); await me.click("[data-to='annotate/cloud']");
      await me.see(/Touches plot [0-9]+/); await me.give("Cut");
      const b = await seat.page.locator("[data-above]").boundingBox() as { x: number; y: number; width: number; height: number };
      await seat.page.mouse.move(b.x + b.width * 0.72, b.y + b.height * 0.15); await seat.page.mouse.down(); await seat.page.mouse.move(b.x + b.width * 0.72, b.y + b.height * 0.85, { steps: 5 }); await seat.page.mouse.up(); await seat.settle();
      me.holds("no line was kept", await seat.ask((p) => [...p.heights.values()].some((h) => !!h.cut)));
    }],
    ["the height evaluated against poles", null],
  ] },
  { program: "large", steps: [
    ["images of a hedgerow from a cart, several plants on each", async ({ me, seat }) => {
      const of = await seat.ask((p) => { const c = p.captures.find((x) => x.each > 1 && x.from === "golf cart"); return `${c?.id}-5`; });
      await me.open({ page: "annotate/image", of, at: "plants" }); await me.see(/3 plants|Plants/);
    }],
    ["their areas put right on one", async ({ me, seat }) => {
      const [W, H, cut] = await seat.page.evaluate(() => { const f = window.mockup.front(); const [w, h] = (document.querySelector(".stage-in svg[viewBox]")?.getAttribute("viewBox") ?? "0 0 1 1").split(" ").slice(2).map(Number); return [w, h, 1 / (f?.image.plants.length ?? 1)]; });
      await me.drag([W * cut, H * 0.5], [W * (cut + 0.05), H * 0.5]);
      me.holds("the line did not move", await seat.page.evaluate(() => window.mockup.app.getState().past.length) > 0);
    }],
    ["boxes, each with its plant", async ({ me, seat }) => {
      await me.key("Escape"); await me.key("b"); await me.drag([300, 600], [380, 760]);
      me.holds("the box has no plant", await seat.page.locator("[data-panel]").innerText().then((x) => /Plant\s/.test(x)));
    }],
    ["a count for each plant and none for the neighbor's", null],
  ] },
  { program: "large", steps: [["last year's model on this year's images", null]] },
  { program: "small", steps: [
    ["a trait added with no method", async (at) => { await at.place("Project"); await (trait("Sugar", "Another number", "Decide later")[1] as (x: At) => Promise<void>)(at); await at.me.see("No method measures this yet"); }],
    ["its values brought from a table", async ({ me, seat, row }) => {
      const n = await count(seat, "references");
      await row("Reference measurements"); await me.give("Import"); await me.click("[data-file=measurements]");
      const open_ = seat.page.locator('[data-found] [role=radiogroup]:not(:has([aria-checked="true"]))');
      for (let i = 0; i < 4 && await open_.count(); i += 1) { const own = open_.first().getByRole("radio", { name: /Sugar/ }); await (await own.count() ? own.first() : open_.first().locator("[role=radio]:not([aria-disabled])").first()).click(); await seat.settle(); }
      await me.finish(); me.holds("no table came in", await count(seat, "references") === n + 1);
    }],
    ["the agent's method proposed and confirmed", async ({ me, seat, place, row }) => {
      const n = await count(seat, "methods");
      for (let i = 0; i < 8 && await count(seat, "methods") === n; i += 1) { if (await seat.page.locator("[data-push=agent][aria-disabled]").count()) break; await seat.page.click("[data-push=agent]"); await seat.settle(); }
      me.holds("it proposed none", await count(seat, "methods") === n + 1);
      await place("Project"); await row("Traits"); await me.click("[data-page] [data-state='Trait/waits for a person'], [data-page] :text('Sugar')");
      if ((await now(seat)).page !== "project/trait") { const of = await seat.ask((p) => p.traits[p.traits.length - 1].id); await me.open({ page: "project/trait", of }); }
      await me.see("Proposed by TCIP Agent"); await me.give("Confirm"); await me.see("Confirmed");
    }],
    ["evaluated against the table", null],
  ] },
  { program: "trouble", steps: [
    ["the project opened after two days away", async ({ me, seat }) => {
      await me.open({ page: "projects" });
      const day = await seat.ask((p) => p.today);
      for (let i = 0; i < 2; i += 1) { await seat.page.click('[data-push=day], .strip :text("2026")'); await seat.settle(); }
      me.holds("no day went by", await seat.ask((p) => p.today) > day);
      await me.click(".project"); me.holds("it did not open", (await now(seat)).page === "project/overview");
    }],
    ["what finished, what stopped and what waits", async ({ me }) => { await me.give("Notifications"); await me.see(/\d+ problems/); }],
    ["a drive plugged in again, and all it held up clear", async ({ me, seat, row }) => {
      const gone = () => seat.ask((p) => p.datasets.filter((d) => d.state === "no drive").length);
      const n = await gone(); await row("Images"); await me.click('[data-command="Retry"]'); me.holds("it still holds things up", await gone() < n);
    }],
    ["a run resumed", null],
  ] },
];

/** Each path of the sheet as far as it reaches: one line for a step, and one that says where it ends. */
export async function paths(seat: Seat): Promise<Line[]> {
  const out: Line[] = [];
  for (const [i, path] of WALKS.entries()) {
    if (path.program !== seat.program) continue;
    const line = (step: string, wrong: string | null) => out.push({ kind: "path", where: seat.program, name: `${PATHS[i]}: ${step}`, wrong });
    await seat.page.keyboard.press("Escape"); await seat.page.keyboard.press("Escape");
    await seat.startOver();
    seat.errors.length = 0;
    const { page, settle } = seat;
    const at: At = {
      seat, me: person(seat),
      place: async (name) => { await page.locator("nav.places").getByRole("button", { name, exact: true }).click(); await settle(); },
      menu: async (name) => { await page.click('.top [aria-label="Project"]'); await page.getByRole("menuitem", { name, exact: true }).click(); await settle(); },
      row: async (name) => { await page.locator(".thin nav").getByRole("button", { name: new RegExp(`^${name}`) }).first().click(); await settle(); },
    };
    for (const [name, doing] of path.steps) {
      if (!doing) { line(name, "nothing walks this step"); break; }
      try { await doing(at); } catch (error) { line(name, String((error as Error).message).split("\n")[0].slice(0, 200)); break; }
      const apart = await page.evaluate(() => { const [a, b] = [window.mockup.sayings(), window.mockup.sayings(true)]; return Object.keys(a).find((x) => a[x].join() !== b[x]?.join()); });
      const wrong = seat.errors.length ? `the console says ${seat.errors[0]}` : apart ? `${apart} does not show it` : null;
      line(name, wrong);
      if (wrong) break;
    }
  }
  return out;
}
