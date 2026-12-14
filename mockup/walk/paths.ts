import type { Line } from "./checks.ts";
import { PATHS } from "./order.ts";
import { person, type Person } from "./person.ts";
import type { Seat } from "./window.ts";

/** A person's work gone through from its first step to its last in one window, each step on what the one before it made. */

/** A step with nothing to do is one nothing walks yet, and the path ends there. */
type Step = [name: string, doing: ((at: At) => Promise<void>) | null];
interface At { me: Person; seat: Seat; place: (name: string) => Promise<void>; row: (name: string) => Promise<void>; /** Open Files, Settings or the saved views from the institution's name. */ menu: (name: string) => Promise<void> }
interface Path { program: string; steps: Step[] }

/** Where the window is. */
const now = (seat: Seat) => seat.page.evaluate(() => window.mockup.app.getState().here);
/** How many of a kind of thing the program holds. */
const count = (seat: Seat, what: "orchards" | "plants" | "captures" | "traits" | "subjects" | "references" | "proposals" | "databases" | "methods" | "exports" | "selections" | "evaluations" | "inferences"): Promise<number> => seat.page.evaluate((x) => window.mockup.app.getState().program[x].length, what);
const begin: Step = ["the institution named", async ({ me, seat }) => {
  await me.open({ page: "home/overview" });
  await me.give("Name institution"); await me.type("Name", "Hedgerow Station"); await me.type("What is your name?", "Nora Lind"); await me.finish();
  me.holds("the institution is not named", (await now(seat)).page === "home/overview" && await seat.ask((p) => p.institution?.name) === "Hedgerow Station");
}];
const orchard: Step = ["an orchard typed as rows by plants", async ({ me, seat, row }) => {
  await row("Orchards");
  await me.give("Add orchard"); await me.type("Name", "Pond Row"); await me.type("Rows", "6"); await me.type("Columns", "20"); await me.finish();
  me.holds("it has not the plants that were typed", await count(seat, "plants") === 120);
}];
/** The step that adds a crop. */
const crop = (name: string): Step => ["a crop added", async ({ me, row }) => {
  await row("Traits"); await me.give("Add crop"); await me.type("Name", name); await me.finish(); await me.see(name);
}];
/** The step that adds a trait with what it gives, how it is measured and its unit. */
const trait = (name: string, gives: string, how: string, unit?: string): Step => ["a trait added", async ({ me, row }) => {
  await row("Traits"); await me.give("Add trait"); await me.type("Name", name); await me.choose(gives); await me.type("Definition", "As the breeder says it.");
  if (unit) await me.type("Unit", unit);
  await me.choose(how); await me.finish(); await me.see(name);
}];
const phone: Step = ["a folder of phone images in", async ({ me, seat, row }) => {
  await row("Images"); await me.give("Import"); await me.click("[data-file=phone]"); await me.see(/\d+ images/); await me.finish();
  me.holds("no images came in", await count(seat, "captures") === 1);
}];
const byName: Step = ["matched to their plants by name", async ({ me, seat }) => {
  await me.give("Match plants"); await me.see("012a.jpg is plot 12"); await me.finish();
  me.holds("some have no plant", await seat.ask((p) => [...p.notes.values()].filter((x) => x.unmatched).length) === 0);
}];
/** The step that sees a trait has values. */
const values = (n: number, what: string): Step => [what, async ({ me, seat }) => {
  if (n > 4) await me.give("Update results");
  const got = await seat.page.evaluate(() => { const { program: p, here } = window.mockup.app.getState(); return window.mockup.measured(here.of ?? "", p); });
  me.holds(`${got} plants have a value`, got >= n);
}];
/** The step that imports a drone flight, to a new orchard or to the one there is. */
const flightIn = (how: "new" | "here"): Step => ["a flight's orthomosaic, height model and cloud in", async ({ me, seat, row }) => {
  await row("Images"); await me.give("Import"); await me.click("[data-file=flight]");
  if (how === "new") await me.type("Name", "Pond Row");
  await me.choose("Sea level"); await me.finish();
  me.holds("its three pictures are not here", await seat.ask((p) => p.rasters.filter((r) => r.day === "2026-11-13").length) === 3);
}];

/** Push the mockup's time on by ten minutes or a day, some times. */
const push = async (seat: Seat, what: "time" | "day", times = 1): Promise<void> => { for (let i = 0; i < times; i += 1) { await seat.page.click(`[data-push=${what}]`); await seat.settle(); } };
/** The thing the page in front is of. */
const id = async (seat: Seat): Promise<string> => (await now(seat)).of ?? "";
/** Start the run the page suggests for a trait, and wait until it has made its model. */
async function run({ me, seat, place, row }: At, trait?: string): Promise<string> {
  await place("Training"); await row("Training runs"); await me.give("New training run"); if (trait) await me.open({ page: "training/new", of: trait });
  await me.give("Start training");
  const of = await id(seat);
  const made = () => seat.page.evaluate((x) => window.mockup.app.getState().program.runs.find((r) => r.id === x)?.model, of);
  for (let i = 0; i < 60 && !await made(); i += 1) await push(seat, "time");
  const model = await made();
  me.holds("the run made no model", !!model);
  return model as string;
}
/** Put the model a run page shows to use, read every image it has not read, and bring the result up to date. */
async function used({ me, seat }: At, model: string, trait: string): Promise<void> {
  await me.open({ page: "training/model", of: model }); await me.give("Use this model"); await me.give("Run inference"); await me.give("Run inference");
  const of = await id(seat);
  const going = () => seat.page.evaluate((x) => window.mockup.app.getState().program.inferences.find((y) => y.id === x)?.state === "running", of);
  for (let i = 0; i < 5 && await going(); i += 1) await push(seat, "day");
  me.holds("it never read them all", !await going());
  await me.open({ page: "results/trait", of: trait });
  if (await seat.page.locator('[data-page] [data-command="Update results"]:visible').count()) await me.give("Update results");
}
/** Judge the method of the result in view as it was judged before. */
async function judge({ me, seat }: At): Promise<string> { await me.give("Evaluate"); await me.finish(); return (await seat.page.locator("[data-page]").innerText()).replace(/\s+/g, " "); }
const toFile: Step = ["exported to a file", async ({ me, seat, place }) => {
  const n = await count(seat, "exports");
  await place("Results"); await me.give("Export"); if (await seat.page.locator("[data-form] [role=checkbox][aria-checked=true]").count() === 0) await me.click("[data-form] [role=checkbox]"); await me.finish();
  me.holds("no file was made", await count(seat, "exports") === n + 1); await me.see("A file");
}];

const WALKS: Path[] = [
  { program: "first", steps: [
    begin, orchard,
    ["its accessions from a table", async ({ me, seat }) => { await me.give("Import"); await me.click("[data-file=plants]"); await me.choose("Accession"); await me.finish(); me.holds("a plant has no accession", await seat.ask((p) => p.plants.every((x) => !!x.accession)) && await count(seat, "plants") === 120); }],
    crop("Plum"), trait("Vigor", "A level", "By people, from images"), phone, byName,
    ["images rated by one person", async ({ me, place, row, seat }) => {
      await place("Labeling"); await row("Canvas");
      for (const key of ["3", "4", "2", "5"]) { await me.key(key); await me.key("ArrowRight"); }
      me.holds("four ratings are not four labels", await seat.ask((p) => p.labelings[0].completed) === 4);
    }],
    ["the same images rated by a second, who does not see the first's", async ({ me, row, seat }) => {
      await row("Review queue"); await me.give("Request labels"); await me.type("Name", "Ben Ortiz"); await me.finish();
      await me.click('[aria-label="Switch person"]'); await me.choose(/Ben Ortiz/);
      await me.see("Asked of you"); await me.give("Review");
      for (const key of ["3", "4", "3", "5"]) {
        me.holds("the first person's answer shows", await seat.page.locator(".layers .give[aria-pressed=true]").count() === 0);
        await me.key(key);
      }
      me.holds("the two are not laid side by side", await seat.ask((p) => p.labelings[0].second?.differ) === 1);
    }],
    ["where they differ, settled", async ({ me, row, seat }) => { await row("Review queue"); await me.see(/1 disagreements?/); await me.give("Review"); await me.see("Ben Ortiz"); await me.give("Use this answer"); me.holds("it is still open", await seat.ask((p) => p.labelings[0].second?.open) === 0); }],
    ["a value for each plant that was rated", async (at) => { await at.place("Home"); await at.row("Traits"); await at.me.click("[data-page] [data-to='home/trait']"); await (values(4, "")[1] as (x: At) => Promise<void>)(at); }],
    ["a plant that died, marked", async ({ me, row, seat }) => { await row("Orchards"); const f = await seat.page.locator("[data-page] canvas[data-field]").boundingBox() as { x: number; y: number; width: number; height: number }; await seat.page.mouse.click(f.x + f.width * 0.525, f.y + f.height * 0.42); await seat.settle(); const at = (await now(seat)).at ?? (await now(seat)).of; me.holds("a click on the field picked no plant", !!at); await me.give("Set status"); await me.choose("Dead"); await me.click("[data-day]:not(.other):not([aria-disabled])"); me.holds("none is dead", await seat.ask((p) => p.plants.filter((x) => x.state === "dead").length) === 1); }],
    toFile,
  ] },
  { program: "first", steps: [
    begin,
    ["the plant database and the field app connected", async ({ me, seat, menu }) => {
      await menu("Settings");
      await me.give("Connect"); await me.type("Address", "plants.example.org"); await me.type("Access code", "oak-4471"); await me.finish();
      me.holds("no plants came", await count(seat, "plants") > 0 && await count(seat, "databases") === 1);
    }],
    ["traits picked from the database", async ({ me, seat, place, row }) => { await place("Home"); await row("Traits"); await me.click('[data-page] .table button:has-text("Use it here")'); me.holds("no trait is here", await count(seat, "traits") === 1); }],
    ["images in, with their plants named", async ({ me, seat, menu, place, row }) => {
      if (!await seat.ask((p) => !!p.app)) { await menu("Settings"); await me.give("Connect"); await me.type("Address", "field.example.org"); await me.type("Access code", "oak-4471"); await me.finish(); }
      await place("Home"); await row("Images"); await me.give("Import"); await me.choose("The field app"); await me.finish();
      me.holds("an image has no plant", await count(seat, "captures") === 1 && await seat.ask((p) => [...p.notes.values()].every((x) => !x.unmatched)));
    }],
    ["twenty labeled", async ({ me, seat, place }) => {
      await place("Labeling");
      if (!await count(seat, "subjects")) { await me.give("Add subject"); if (await seat.page.locator('[aria-label="Name"]').inputValue() === "") await me.type("Name", "Plant"); await me.finish(); await place("Labeling"); }
      for (let i = 0; i < 20; i += 1) {
        const how = await seat.page.evaluate(() => window.mockup.front()?.shape);
        if (how === "whole image") await me.key("2"); else { await me.key("b"); await me.drag([300, 300], [700, 900]); await me.key("Enter"); continue; }
        await me.key("ArrowRight");
      }
      me.holds("twenty are not completed", await seat.ask((p) => p.labelings.reduce((n, l) => n + l.completed, 0)) >= 20);
    }],
    ["the first run, its model, its errors", async (at) => {
      const { me, seat, row } = at;
      await run(at); await row("Models"); await me.see("In use"); await me.click("[data-page] [data-to='training/model']"); await me.give("Analyze errors"); await me.see(/with an error|right/);
      me.holds("its trait is not measured with it", await seat.ask((p) => p.methods.some((m) => m.model === p.models[p.models.length - 1].id)));
    }],
  ] },
  { program: "large", steps: [
    ["images of one orchard on five dates, weeks apart", async ({ me, seat, place }) => {
      await place("Home"); const days = await seat.ask((p) => p.captures.filter((c) => c.scene === "branch" && c.dataset === "d1").map((c) => c.id)); me.holds(`there are ${days.length} dates`, days.length >= 5);
      await me.open({ page: "annotate/image", of: `${days[days.length - 1]}-31` }); await me.see(/completed/);
    }],
    ["labels of two states", async ({ me, seat }) => {
      const n = await seat.ask((p) => p.labelings.length);
      await me.key("b"); await me.drag([200, 200], [260, 420]); await me.key("2"); await me.drag([400, 200], [460, 420]); await me.key("Enter");
      me.holds("the date has no labels", await seat.ask((p) => p.labelings.length) === n + 1);
    }],
    ["a run", async (at) => { const model = await run(at, "tassel-half"); await at.me.open({ page: "training/model", of: model }); await at.me.see("Not evaluated"); }],
    ["what it reads wrong, and more labels of that", async ({ me, seat }) => {
      await me.give("Analyze errors"); await me.click('.chips button:text("Wrong")');
      await seat.page.locator("[data-wrong] figcaption .warn").first().click(); await seat.settle();
      const n = await seat.ask((p) => p.labelings.reduce((k, l) => k + l.completed, 0));
      await me.give("Find similar"); await me.give("Review");
      await me.key("b"); await me.key("2"); await me.drag([300, 300], [380, 520]); await me.key("Enter");
      if (await seat.page.locator("[role=dialog]").count()) await me.choose(/Accept all|Reject all/);
      me.holds("the image is not completed", await seat.ask((p) => p.labelings.reduce((k, l) => k + l.completed, 0)) === n + 1);
    }],
    ["a second run, in use, and every image read by it", async (at) => { const model = await run(at, "tassel-half"); await used(at, model, "tassel-half"); await at.me.see(/Not validated|not evaluated/); }],
    ["an evaluation", async (at) => { const said = await judge(at); at.me.holds(`it says ${said.slice(0, 90)}`, /Validated/.test(said)); }],
    ["a date for every plant, some before the first visit", async ({ me }) => { await me.open({ page: "results/trait", of: "tassel-half" }); await me.see(/[\d,]+ plants with a value/); await me.open({ page: "results/trait", of: "flower-half", by: "plant" }); await me.see(/Before [A-Z][a-z]{2} \d+/); }],
    ["one that looks wrong, led back to an image matched to the neighbor, and mended", async ({ me, seat }) => {
      await me.open({ page: "results/trait", of: "tassel-half", by: "plant" });
      await seat.page.locator("[data-page] .table [data-row]").first().click(); await seat.settle();
      await me.click("[data-page] .thumbs button, [data-page] [data-picture], [data-page] figure button"); me.holds("its image did not open", (await now(seat)).page === "annotate/image");
      const image = await id(seat); await me.give("Set plant");
      const b = await seat.page.locator(".set-plant canvas[data-field]").boundingBox() as { x: number; y: number; width: number; height: number };
      await seat.page.mouse.click(b.x + b.width * 0.52, b.y + b.height * 0.458); await seat.settle();
      me.holds("the image is still with the plant it was with", await seat.page.evaluate((x) => !!window.mockup.app.getState().program.notes.get(x)?.plant, image));
    }],
    ["sent", async ({ me, seat }) => { const n = await count(seat, "exports"); await me.open({ page: "results/trait", of: "tassel-first" }); await me.give("Export"); await me.choose("The plant database"); await me.finish(); me.holds("nothing was sent", await count(seat, "exports") === n + 1); await me.see("Awaiting review in the field app"); }],
  ] },
  { program: "large", steps: [
    ["samples with calipers in their images", async ({ me, seat, place }) => { await place("Home"); await me.open({ page: "home/images", by: "sample" }); me.holds("no sample has a size on a bench", await seat.ask((p) => p.samples.length) > 0); }],
    ["a scale put right", async ({ me, seat }) => {
      const to = await seat.ask((p) => { const s = p.subjects.find((x) => p.labelings.find((l) => l.subject === x.id)?.shape === "polygon" && p.traits.some((t) => t.kind === "size" && t.subject === x.id)); const c = p.captures.find((x) => x.scene === s?.scene); return { page: "annotate/image", of: `${c?.id}-7`, subject: s?.id }; });
      await me.open(to); await me.key("s"); await me.drag([200, 300], [200, 900]); await me.type("Size in mm", "50"); await me.key("Enter");
      me.holds("no scale was kept", await seat.page.evaluate((x) => !!window.mockup.app.getState().program.notes.get(x)?.perMm, to.of));
    }],
    ["polygons", async ({ me, seat }) => { const n = await seat.page.evaluate(() => window.mockup.front()?.layers[0].shapes.length ?? 0); await me.key("p"); await me.give("Freehand"); await me.drag([300, 300], [420, 300], [420, 420], [300, 420], [300, 300]); me.holds("no polygon was drawn", await seat.page.evaluate(() => window.mockup.front()?.layers[0].shapes.length ?? 0) === n + 1); }],
    ["a run, and its error against the reference", async (at) => { const model = await run(at, "nut-size"); await used(at, model, "nut-size"); const said = await judge(at); at.me.holds(`it says ${said.slice(0, 90)}`, /within 1.5 mm|off/.test(said)); }],
    ["not validated; more of them labeled; validated", async (at) => { const { me, seat } = at; if (!/(^|[^t]) ?Validated/.test((await seat.page.locator("[data-page]").innerText()).replace(/Not validated/g, ""))) { await me.give("Analyze errors");
      const left = await seat.ask((p) => { const l = p.labelings.filter((x) => x.subject === "nut" && x.completed < x.images.length).slice(-1)[0]; return l.images.slice(l.completed).map((i) => `${l.capture}-${i}`); });
      for (const of of left) { await me.open({ page: "annotate/image", of, subject: "nut" }); await me.key("Enter"); if (await seat.page.locator("[role=dialog]").count()) await me.choose(/Accept all/); }
      const model = await run(at, "nut-size"); await used(at, model, "nut-size"); await judge(at); } await me.see("Validated for"); }],
    ["accessions in order, and which to keep", async ({ me, seat }) => {
      const n = await count(seat, "selections");
      await me.open({ page: "results/trait", of: "nut-size" });
      const of = await seat.page.locator("[data-page] .table [data-row]").first().innerText(); me.holds("the first in the order is not first", /^1\b/.test(of.trim()));
      await me.give("Keep", ".held"); await me.type("Note", "Large and even"); await me.finish();
      me.holds("nothing was kept", await count(seat, "selections") > n);
    }],
  ] },
  { program: "first", steps: [
    begin, flightIn("new"),
    ["the plants found on it, for an orchard with no list", async ({ me, seat }) => { await me.see("No plant list"); await me.give("Propose plants"); await me.see("All 120"); await me.finish(); me.holds("they are not all here", await count(seat, "plants") === 120); }],
    crop("Plum"), trait("Plant height", "A height or volume", "From a point cloud or height model", "m"),
    values(100, "the height of each plant"),
    ["two that touch cut apart", async ({ me, place, seat, row }) => {
      await place("Home"); await row("Orchards"); await me.click("[data-page] [data-to='home/orchard']"); await me.click("[data-to='annotate/cloud']");
      await me.see(/Touches plot [0-9]+/); await me.give("Cut");
      const b = await seat.page.locator("[data-above]").boundingBox() as { x: number; y: number; width: number; height: number };
      await seat.page.mouse.move(b.x + b.width * 0.72, b.y + b.height * 0.15); await seat.page.mouse.down(); await seat.page.mouse.move(b.x + b.width * 0.72, b.y + b.height * 0.85, { steps: 5 }); await seat.page.mouse.up(); await seat.settle();
      me.holds("no line was kept", await seat.ask((p) => [...p.heights.values()].some((h) => !!h.cut)));
    }],
    ["the height evaluated against poles", async ({ me, seat, place, row }) => {
      await place("Home"); await row("Reference measurements"); await me.give("Import"); await me.click("[data-file=measurements]");
      const open_ = seat.page.locator('[data-found] [role=radiogroup]:not(:has([aria-checked="true"]))');
      for (let i = 0; i < 4 && await open_.count(); i += 1) { const own = open_.first().getByRole("radio", { name: /^(m|Plum, Plant height|Plant height.*)$/ }); await (await own.count() ? own.first() : open_.first().locator("[role=radio]:not([aria-disabled])").first()).click(); await seat.settle(); }
      await me.finish(); await place("Results"); await me.click("[data-to='results/trait']"); await me.give("Evaluate");
      if (await seat.page.locator('[data-form] input[aria-label="Tolerance"]').count()) await me.type("Tolerance", "0.4");
      await me.finish(); await me.see(/\d+ of \d+/);
      me.holds("nothing was evaluated", await count(seat, "evaluations") === 1);
    }],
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
    ["a count for each plant and none for the neighbor's", async ({ me, seat }) => {
      await me.key("Escape");
      const each = () => seat.page.locator("[data-of-plant] .n").allInnerTexts();
      const was = await each(); me.holds("the plants have no count", was.length > 1 && was.every((x) => /\d/.test(x)));
      await me.key("b"); await me.drag([300, 900], [380, 1060]);
      const is = await each();
      me.holds(`the counts went from ${was} to ${is}`, is.filter((x, i) => x !== was[i]).length === 1);
    }],
  ] },
  { program: "large", steps: [
    ["last year's model on this year's images, and what it never saw said first", async ({ me, seat }) => {
      await me.open({ page: "training/models" });
      for (const of of await seat.ask((p) => p.models.filter((m) => m.state === "here" && m.record).map((m) => m.id))) {
        await me.open({ page: "training/model", of }); if (!/Not trained on/.test(await seat.page.locator("[data-page]").innerText())) continue;
        await me.give("Run inference"); if (/Not trained on/.test(await seat.page.locator("[data-page]").innerText())) return;
      }
      me.holds("no model is run on images of an orchard it was not trained on with that said first", false);
    }],
    ["the two years compared, and whether the order of the accessions held", async ({ me, seat }) => {
      await me.open({ page: "results/trait", of: "tassel-half" }); await me.give("Compare"); await me.see(/Rank correlation 0\.\d+, \d+ accessions in both/);
      me.holds("no plot of one year against the other", await seat.page.locator("svg[aria-label*=' against ']").count() === 1);
    }],
    ["two orchards with no accession in both, by family", async ({ me, seat }) => {
      for (const t of await seat.ask((p) => p.traits.map((x) => x.id))) {
        await me.open({ page: "results/trait", of: t }); if (!await seat.page.locator('.thin [data-command="Compare"]:not([data-why])').count()) continue;
        await me.give("Compare"); const way = seat.page.locator('.chips button:text-is("Orchards")'); if (!await way.count()) continue;
        await way.click(); await seat.settle();
        if (/No accession in both/.test(await seat.page.locator("[data-page]").innerText())) { await me.see("Families that changed most"); return; }
      }
      me.holds("every two orchards share an accession", false);
    }],
  ] },
  { program: "small", steps: [
    ["a trait added with no method", async (at) => { await at.place("Home"); await (trait("Sugar", "A number", "Not yet")[1] as (x: At) => Promise<void>)(at); await at.me.see("No method measures this yet"); }],
    ["its values brought from a table", async ({ me, seat, row }) => {
      const n = await count(seat, "references");
      await row("Reference measurements"); await me.give("Import"); await me.click("[data-file=measurements]");
      const sugar = seat.page.locator("[data-found] [role=radio]", { hasText: "Sugar" }); if (await sugar.count()) { await sugar.first().click(); await seat.settle(); }
      const open_ = seat.page.locator('[data-found] [role=radiogroup]:not(:has([aria-checked="true"]))');
      for (let i = 0; i < 4 && await open_.count(); i += 1) { const own = open_.first().getByRole("radio", { name: /Sugar/ }); await (await own.count() ? own.first() : open_.first().locator("[role=radio]:not([aria-disabled])").first()).click(); await seat.settle(); }
      await me.finish(); me.holds("no table came in", await count(seat, "references") === n + 1);
    }],
    ["the agent's method proposed and confirmed", async ({ me, seat, place, row }) => {
      const n = await count(seat, "methods");
      for (let i = 0; i < 8 && await count(seat, "methods") === n; i += 1) { if (await seat.page.locator("[data-push=agent][aria-disabled]").count()) break; await seat.page.click("[data-push=agent]"); await seat.settle(); }
      me.holds("it proposed none", await count(seat, "methods") === n + 1);
      await place("Home"); await row("Traits"); await me.click("[data-page] [data-state='Trait/waits for a person'], [data-page] :text('Sugar')");
      if ((await now(seat)).page !== "home/trait") { const of = await seat.ask((p) => p.traits[p.traits.length - 1].id); await me.open({ page: "home/trait", of }); }
      await me.see("Proposed by Agent"); await me.give("Confirm"); await me.see("Confirmed");
    }],
    ["a number for each plant, evaluated against the table", async ({ me, seat }) => {
      const of = await seat.ask((p) => p.traits[p.traits.length - 1].id);
      await me.open({ page: "results/trait", of }); if (await seat.page.locator('[data-command="Update results"]:visible').count()) await me.give("Update results");
      await me.give("Evaluate"); const near = seat.page.locator("[data-form] input[aria-label='Tolerance']"); if (await near.count()) { await near.first().fill("2"); await seat.settle(); }
      await me.finish(); await me.see(/\d+ of \d+/); me.holds("nothing was evaluated", await count(seat, "evaluations") === 1);
    }],
  ] },
  { program: "trouble", steps: [
    ["a saved view opened after two days away", async ({ me, seat }) => {
      await me.open({ page: "views" });
      const day = await seat.ask((p) => p.today);
      for (let i = 0; i < 2; i += 1) { await seat.page.click('[data-push=day], .strip :text("2026")'); await seat.settle(); }
      me.holds("no day went by", await seat.ask((p) => p.today) > day);
      await me.click(".view-card"); me.holds("it did not open", (await now(seat)).page === "home/overview");
    }],
    ["what finished, what stopped and what waits", async ({ me }) => { await me.give("Notifications"); await me.see(/\d+ problems/); }],
    ["a drive plugged in again, and all it held up clear", async ({ me, seat, row }) => {
      const gone = () => seat.ask((p) => p.datasets.filter((d) => d.state === "no drive").length);
      const n = await gone(); await row("Images"); await me.give("Retry"); me.holds("it still holds things up", await gone() < n);
    }],
    ["a run resumed", async ({ me, seat, place, row }) => {
      const held = await seat.ask((p) => p.inferences.find((x) => x.state === "interrupted")?.id ?? p.runs.find((x) => x.state === "interrupted")?.id);
      me.holds("nothing was interrupted", !!held);
      const read = await seat.ask((p) => p.inferences.some((x) => x.state === "interrupted"));
      await place(read ? "Inference" : "Training"); await row(read ? "Inference runs" : "Training runs"); await me.give("Resume");
      me.holds("it does not go on", await seat.page.evaluate((x) => { const { program: p } = window.mockup.app.getState(); return (p.inferences.find((y) => y.id === x) ?? p.runs.find((y) => y.id === x))?.state; }, held) === "running");
    }],
    ["what changed in the plant database", async ({ me, seat, menu }) => { await menu("Settings"); await me.click('.system [data-command="Show changes"], .system .link'); me.holds("no plant is named", await seat.page.locator("[role=dialog] [data-to='home/plant'], [role=dialog] .row, [role=dialog] .run-row").count() > 0); await me.key("Escape"); }],
    ["the results that are out of date, brought up to date", async ({ me, seat, place }) => {
      await place("Results"); const late = () => seat.page.locator("[data-page] [data-row]:has-text('Out of date')").count();
      const n = await late(); me.holds("none is out of date", n > 0);
      await seat.page.locator("[data-page] [data-row]:has-text('Out of date')").first().dblclick({ position: { x: 300, y: 20 } }); await seat.settle();
      await me.give("Update results"); await place("Results"); me.holds("it still says so", await late() < n);
    }],
    ["what was already sent, and what changed since", async ({ me, place, row }) => { await place("Results"); await row("Exports"); await me.see(/\d+ values changed since/); await me.give("Show changes"); }],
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
      menu: async (name) => { await page.click('.top [aria-label="Institution"]'); await page.getByRole("menuitem", { name, exact: true }).click(); await settle(); },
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
