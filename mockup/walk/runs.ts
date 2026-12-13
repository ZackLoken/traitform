import type { Seat, To } from "./window.ts";
import { type At, type Doing, stop, Stopped } from "./tasks.ts";

/** The tasks of training, reading images with a model, and what comes out of it. */

const here = (seat: Seat) => seat.page.evaluate(() => { const { here: h } = window.mockup.app.getState(); return { page: h.page, of: h.of, at: h.at, about: h.about }; });
/** Push the clock on. What it did stays when the person's change is taken back, so the walk counts how often. */
const push = async ({ seat, pushed }: At, what: "time" | "day", times = 1): Promise<void> => { for (let i = 0; i < times; i += 1) { await seat.page.click(`[data-push=${what}]`); await seat.settle(); pushed.push(what); } };
const NEW: To = { page: "training/new" };
const RUNS: To = { page: "training/runs" };
const MODELS: To = { page: "training/models" };
/** What a run says of itself, by its id. */
const run = (seat: Seat, id: string | undefined) => seat.page.evaluate((x) => { const r = window.mockup.app.getState().program.runs.find((y) => y.id === x); return r && { state: r.state, epoch: r.epoch, curve: r.curve.length, model: r.model, task: r.task }; }, id);
/** End a task that needs labels enough to learn from where there are too few, by the step the page gives. */
async function enough(at: At): Promise<void> {
  if (at.program === "empty") await stop(at, NEW, "Import");
  await at.me.open(NEW);
  if (await at.seat.page.locator('[data-page] [data-state="Split/none"]').count()) await stop(at, NEW, "Label");
}
/** Take what is suggested where what was chosen before cannot be. */
async function allowed({ me, seat }: At): Promise<void> {
  if (await seat.page.locator('[data-command="Start training"][aria-disabled]').count() && await seat.page.locator('[data-command="Reset"]').count()) await me.give("Reset");
}
/** Start a run as the page suggests it, and stay on its page. */
async function started(at: At): Promise<string> {
  const { me, seat } = at;
  await enough(at); await allowed(at); await me.give("Start training");
  const { page, of } = await here(seat);
  me.holds("the new run did not open", page === "training/run");
  return of as string;
}
/** The rows of a page that say one thing and not another, by their ids. */
async function rowsWith({ me, seat }: At, to: To, says: RegExp, not?: RegExp): Promise<string[]> {
  await me.open(to);
  const all = await seat.page.locator("[data-page] [data-row]").evaluateAll((x) => x.map((y) => [(y as HTMLElement).dataset.row ?? "", (y as HTMLElement).innerText.replace(/\s+/g, " ")]));
  return all.filter(([, text]) => says.test(text) && !not?.test(text)).map(([id]) => id);
}
const RESULTS: To = { page: "results/traits" };
/** The page of a row of the list of results, which is a trait's result of one year. */
const resultTo = (row: string): To => { const [of, year] = row.split("/"); return { page: "results/trait", of, ...(year && year !== "null" ? { years: [Number(year)] } : {}) }; };
/** The models that can read images, the one in use first. */
const reader = (seat: Seat): Promise<string | undefined> => seat.ask((p) => p.models.filter((m) => m.state === "here" && m.record).sort((a, b) => +b.inUse - +a.inUse)[0]?.id);

/** What a trait's subject holds of boxes and polygons, and the shape and class of one label that is a box. */
const mixedOf = (seat: Seat, of: string) => seat.page.evaluate((id) => {
  const { program: p } = window.mockup.app.getState();
  const t = p.traits.find((x) => x.id === id);
  const own = p.labelings.filter((l) => l.subject === t?.subject);
  return { labels: own.reduce((n, l) => n + l.completed, 0), edited: p.edited.size, words: document.querySelector<HTMLElement>(".mixed")?.innerText.replace(/\s+/g, " ") ?? "", first: document.querySelector<HTMLElement>(".mixed .cmd.main")?.dataset.command ?? "", count: document.querySelector<HTMLElement>(".mixed .cmd.main .count")?.innerText ?? "", tip: document.querySelector<HTMLElement>('.mixed [data-command="Use boxes"]')?.dataset.tip ?? "" };
}, of);
/** The traits whose subject's labels are both boxes and polygons: one measured from the polygons first, and one with no method. */
const mixedTraits = (seat: Seat) => seat.ask((p) => {
  const both = (s: string | null) => ["box", "polygon"].every((x) => p.labelings.some((l) => l.subject === s && l.shape === x && l.completed));
  const now = (t: { id: string }) => p.methods.find((m) => m.trait === t.id && m.state === "in use");
  const all = p.traits.filter((t) => both(t.subject));
  return { measured: all.find((t) => now(t)?.shape === "polygon" && !p.subjects.find((s) => s.id === t.subject)?.points?.length)?.id, keyed: all.find((t) => !!now(t) && !!p.subjects.find((s) => s.id === t.subject)?.points?.length)?.id, bare: all.find((t) => !now(t))?.id };
});

/** The keypoints of each item on the image in hand, in the order they were marked. */
const keypointsHere = (seat: Seat) => seat.page.evaluate(() => window.mockup.front()?.layers.find((x) => x.kind === "labels")?.shapes.filter((y) => y.at.points).map((y) => ({ id: y.id, points: y.at.points ?? [] })) ?? []);

export const MAKING: Record<string, Doing> = {
  async 87(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "annotate/image" }, "Import");
    const to = await seat.ask((p) => {
      const s = p.subjects.find((x) => x.points?.length);
      const c = s && p.captures.find((y) => y.id === p.labelings.find((l) => l.subject === s.id)?.capture);
      const k = c && p.cameras.find((x) => x.id === c.camera);
      return s && c && k ? { image: `${c.id}-${c.count - 3}`, subject: s.id, names: s.points ?? [], size: k.size } : null;
    });
    if (!to) await stop(at, { page: "annotate/subjects" }, "Add subject");
    const { image, subject, names, size: [W, H] } = to as NonNullable<typeof to>;
    await me.open({ page: "annotate/image", of: image, subject }); await me.give("Point"); me.actions = 0;
    const hint = () => seat.page.locator("[data-waits]").innerText().catch(() => "");
    const had = (await keypointsHere(seat)).length;
    for (const [i, name] of names.entries()) {
      me.holds(`the canvas does not name the ${name.toLowerCase()} it waits for`, (await hint()).toLowerCase().includes(`click the ${name.toLowerCase()}`));
      await me.tap([W * (0.3 + i * 0.05), H * (0.75 - (0.45 * i) / Math.max(1, names.length - 1))]);
    }
    const first = (await keypointsHere(seat))[had];
    me.holds("the item does not hold its keypoints in order, by name", !!first && first.points.map((x) => x.name).join() === names.join() && first.points.every((x) => !!x.at));
    me.holds("its length is not shown as the item is marked", /mm|px/.test(await hint()));
    me.holds(`it took ${me.actions} actions for ${names.length} keypoints`, me.actions <= names.length);
    part();
    await me.key("h"); await me.tap([W * 0.6, H * 0.75]);
    const second = () => keypointsHere(seat).then((all) => all[had + 1]);
    me.holds("an occluded keypoint is not kept as occluded", (await second())?.points[0]?.occluded === true);
    part();
    for (let i = 1; i < names.length; i += 1) await me.key("n");
    const done = await second();
    me.holds("a skipped keypoint is drawn, or the item does not end", done?.points.length === names.length && done.points.slice(1).every((x) => x.at === null));
    me.holds("a keypoint outside the image is not named at the right", await seat.page.locator('[data-panel] .kv:has-text("Outside the image"), .panel .kv:has-text("Outside the image")').count() > 0);
    part();
    await me.give("Select");
    const was = first?.points[0].at as [number, number];
    await seat.page.evaluate((id) => window.mockup.app.setState((s) => ({ here: { ...s.here, at: id } })), first?.id ?? "");
    await me.drag(was, [was[0] + W * 0.04, was[1] - H * 0.04]);
    const moved = (await keypointsHere(seat)).find((x) => x.id === first?.id)?.points[0].at;
    me.holds("a keypoint does not move where it is dragged", !!moved && Math.abs(moved[0] - was[0]) > W * 0.02);
    await me.key("Control+z");
    const back = (await keypointsHere(seat)).find((x) => x.id === first?.id)?.points[0].at;
    me.holds("Undo does not put the keypoint back in one step", !!back && Math.abs(back[0] - was[0]) < 1 && Math.abs(back[1] - was[1]) < 1);
  },
  async 88(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NEW, "Import");
    const { measured, keyed, bare } = await mixedTraits(seat);
    if (!measured) await stop(at, NEW, "Label");
    const to = { page: "training/new", of: measured as string };
    await me.open(to); await allowed(at); me.actions = 0;
    const was = await mixedOf(seat, to.of);
    me.holds("it does not say how many boxes and polygons there are", /[\d,]+ boxes and [\d,]+ polygons/.test(was.words));
    me.holds(`Make polygons is not the way offered for a trait measured from the polygons, but ${was.first}`, was.first === "Make polygons");
    me.holds("Make polygons does not carry the count of boxes", !!was.count && was.words.startsWith(`${was.count} boxes`));
    me.holds("Use boxes does not say what would no longer be measured", /measured from the polygons/.test(was.tip));
    const label = await seat.ask((p) => { const s = p.traits.find((t) => t.id === new URLSearchParams(location.search).get("of"))?.subject; const l = p.labelings.find((x) => x.shape === "box" && x.completed && x.subject === s); return l && { page: "annotate/image", of: `${l.capture}-${l.images[0] + 1}`, subject: l.subject }; });
    const onCanvas = () => seat.page.evaluate(() => window.mockup.front()?.layers.find((x) => x.kind === "labels")?.shapes.map((y) => ({ id: y.id, value: y.value, box: !!y.at.box, polygon: !!y.at.polygon })) ?? []);
    if (label) await me.open(label);
    const before = label ? await onCanvas() : [];
    await me.open(to); await allowed(at); me.actions = 0;
    await me.give("Make polygons", ".mixed"); await me.give("Accept all", ".mixed");
    const after = await mixedOf(seat, to.of);
    me.holds("boxes are left after every proposed polygon was accepted", !/boxes and/.test(after.words));
    me.holds("the count of labels changed", after.labels === was.labels);
    const back = me.actions;
    if (label) await me.open(label);
    const turned = label ? await onCanvas() : [];
    me.holds("a box did not become a polygon in the same label with its class, or the count of items changed", before.some((b) => b.box) && turned.length === before.length && turned.every((y) => y.polygon && !y.box) && before.every((b) => turned.some((y) => y.id === b.id && y.value === b.value)));
    await me.open(to); me.actions = back;
    if (await seat.page.locator('.thin [data-command="Start training"][aria-disabled]').count()) { me.holds("Start training does not say why it cannot", !!await seat.page.locator('.thin [data-command="Start training"]').getAttribute("data-why")); throw new Stopped(`Start training cannot act: ${await seat.page.locator('.thin [data-command="Start training"]').getAttribute("data-why")}`); }
    await me.give("Start training");
    me.holds("the run is not a segmentation run", await seat.ask((p) => p.runs[p.runs.length - 1].task) === "segmentation");
    part();
    await seat.startOver(); await me.open(to); await allowed(at); me.actions = 0;
    const edits = await seat.ask((p) => p.edited.size);
    await me.give("Use boxes", ".mixed");
    me.holds("Use boxes changed a label", await seat.ask((p) => p.edited.size) === edits);
    await me.give("Start training");
    me.holds("the run is not a detection run", await seat.ask((p) => p.runs[p.runs.length - 1].task) === "detection");
    part();
    if (label) {
      await seat.startOver(); await me.open(label);
      const was = await onCanvas();
      const one = await seat.page.evaluate(() => window.mockup.front()?.layers.find((x) => x.kind === "labels")?.shapes.find((y) => y.at.box));
      if (one?.at.box) {
        const [x, y, w, h] = one.at.box;
        await seat.page.evaluate((id) => window.mockup.app.setState((s) => ({ here: { ...s.here, at: id } })), one.id);
        await me.give("Polygon");
        for (const [a, b] of [[0.3, 0.2], [0.8, 0.3], [0.7, 0.8], [0.2, 0.7]] as const) await me.tap([x + w * a, y + h * b]);
        await me.key("Enter");
        const now = await onCanvas();
        me.holds("a polygon drawn on a box is not that label, or the count changed", now.length === was.length && !!now.find((z) => z.id === one.id)?.polygon);
        await me.key("Control+z");
        me.holds("Undo does not give the box back in one step", !!(await onCanvas()).find((z) => z.id === one.id)?.box);
      }
    }
    await seat.startOver(); await me.open({ page: "annotate/labels", ask: "Import" });
    const over = seat.page.locator("[role=dialog] [data-file=labels-over]");
    if (await over.count()) {
      await over.click(); await seat.settle();
      const lines = await seat.page.locator("[role=dialog] .finds li").allInnerTexts();
      const n = (words: string) => Number((lines.find((x) => x.includes(words)) ?? "").replace(/,/g, "").match(/^\d+/)?.[0] ?? NaN);
      const [file, project, same, fileOnly, projectOnly, unsure] = ["items in the file", "items in the project", "the same in both", "only in the file", "only in the project", "not sure"].map(n);
      me.holds(`the import's numbers do not add up: ${lines.join("; ")}`, file === same + fileOnly + unsure && project === same + projectOnly + unsure);
      const [props, versions] = await seat.ask((p) => [p.proposals.length, p.labelings.reduce((k, l) => k + l.versions.length, 0)]);
      await me.finish();
      me.holds("what only the file has and the pairs not sure do not wait for a person, or the labels gained no version", await seat.ask((p) => p.proposals.length) === props + 1 && await seat.ask((p) => p.labelings.reduce((k, l) => k + l.versions.length, 0)) === versions + 1);
    }
    for (const [of, what] of [[keyed, "a length taken from keypoints"], [bare, "a trait with no method"]] as const) {
      if (!of) continue;
      await seat.startOver(); await me.open({ page: "training/new", of });
      const got = await mixedOf(seat, of);
      const [boxes, polygons] = (/([\d,]+) boxes and ([\d,]+) polygons/.exec(got.words) ?? []).slice(1).map((x) => Number(x.replace(/,/g, "")));
      me.holds(`${what} is offered ${got.first || "nothing"}, not the way that changes fewer labels`, !!got.first && got.first === (boxes <= polygons ? "Make polygons" : "Use boxes"));
    }
  },
  async 9(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, MODELS, "Import");
    const id = await seat.ask((p) => p.models.find((m) => m.state === "here" && p.models.some((n) => n !== m && n.subject === m.subject && n.state === "here"))?.id);
    if (!id) { await me.open(MODELS); me.holds("Compare does not say why it cannot", await seat.page.locator('[data-command="Compare"][data-why]').count() > 0); throw new Stopped("there is one model of everything"); }
    await me.open({ page: "training/model", of: id }); await me.give("Compare");
    me.holds("Compare did not open", (await here(seat)).page === "compare");
    part();
  },
  async 15(at) {
    const { me, seat, part } = at;
    await enough(at);
    await me.see(/[\d,]+ images, \d+ captures?/);
    part();
    const n = () => seat.page.locator("table.sides tbody tr").first().innerText();
    const was = await n();
    await me.click('[data-choice=data] button.val');
    const off = seat.page.locator('[role=menu] [aria-checked=true]');
    if (await off.count() > 1) { await off.last().click(); await seat.settle(); await me.key("Escape"); me.holds("leaving a visit out changes no count", await n() !== was); await me.give("Reset", "[data-choice=data]"); me.holds("Reset did not bring it back", await n() === was); } else await me.key("Escape");
    const other = await seat.ask((p) => { const s = p.labelings.find((l) => l.id === p.runs[0]?.labelings[0])?.subject; return p.runs.filter((r) => r.subject === s && r.labelings.length).map((r) => ({ id: r.id, labelings: r.labelings.join(), split: r.chose.split ?? "accession", subject: r.subject }))[0]; });
    if (other) {
      const trait = await seat.ask((p) => p.runs.find((r) => r.labelings.length)?.trait);
      await me.open({ page: "training/new", of: trait as string });
      if (await seat.page.locator("[data-choice=like] button.val").count()) {
        await me.click("[data-choice=like] button.val"); await seat.page.locator(`[role=menu] [role^=menuitem]`).nth(1).click(); await seat.settle();
        const got = await seat.page.evaluate(() => { const { program: p, here } = window.mockup.app.getState(); const t = p.traits.find((x) => x.id === here.of); return p.drafts.get(t?.subject ?? "")?.like ?? ""; });
        me.holds("Same images and split as another run is not one choice", !!got);
      }
    }
  },
  async 16(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, RUNS, "Import");
    await enough(at); await allowed(at);
    const n = await seat.ask((p) => p.runs.length);
    await me.open(RUNS); await me.give("New training run"); await me.give("Start training");
    const { page, of } = await here(seat);
    me.holds("no run was started", page === "training/run" && await seat.ask((p) => p.runs.length) === n + 1);
    part();
    const was = await run(seat, of);
    await push(at, "time"); const then = await run(seat, of);
    me.holds("time passes and the run stands still", (then?.curve ?? 0) > (was?.curve ?? 0));
    for (let i = 0; i < 60 && !(await run(seat, of))?.model; i += 1) await push(at, "time");
    me.holds("the run never made a model", !!(await run(seat, of))?.model);
    await me.see(/Stopped early|Completed/);
  },
  async 17(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, RUNS, "Import");
    const id = await started(at);
    await me.open(RUNS);
    await me.click(`[data-row="${id}"] [data-to="training/run"]`); await me.see(/or less to go/);
    part();
    await me.give("Stop"); await me.see("Stopping");
    part();
    for (let i = 0; i < 4; i += 1) await push(at, "time");
    const now = await run(seat, id);
    me.holds(`it goes on as ${now?.state}`, now?.state === "canceled");
  },
  async 19(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "inference/runs" }, "Import");
    const n = await seat.ask((p) => p.inferences.length);
    const id = await seat.ask((p) => p.models.filter((m) => m.state === "here" && m.record).sort((a, b) => +a.inUse - +b.inUse)[0]?.id);
    if (!id) return stop(at, { page: "inference/runs" }, "New training run");
    await me.open({ page: "training/model", of: id }); await me.give("Run inference"); await me.see(/new images? of/);
    await me.give("Run inference");
    me.holds("no inference run was started", await seat.ask((p) => p.inferences.length) === n + 1);
    part();
    const { of } = await here(seat);
    const at_ = () => seat.page.evaluate((x) => { const y = window.mockup.app.getState().program.inferences.find((z) => z.id === x); return { done: y?.done ?? 0, of: y?.of, state: y?.state }; }, of);
    for (let i = 0; i < 80 && (await at_()).state === "running"; i += 1) await push(at, "time");
    const end = await at_();
    me.holds(`it ended as ${end.state} at ${end.done} of ${end.of}`, end.state === "completed");
  },
  async 21(at) { await toFile(at, { page: "annotate/labels" }, "Labels", "Import"); },
  async 22(at) { await toFile(at, { page: "results/trait" }, "Results", "Import"); },
  async "42 Export"(at) { await toFile(at, { page: "project/settings" }, "The project", "Import"); },
  async 30(at) {
    const { me, seat, part } = at;
    await enough(at);
    me.holds("the split is not drawn on the field", await seat.page.locator(".panel-col canvas[data-field]").count() === 1);
    const n = await seat.page.locator("table.sides tbody tr").first().locator("td").nth(1).innerText();
    me.actions = 0;
    await me.click('table.sides tbody tr:first-child td:nth-child(3) [data-to="project/images"]');
    me.holds(`the filter does not hold the ${n} images of its side`, await seat.page.locator(".head-row .soft").first().innerText() === n);
    part();
  },
  async 32(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, RUNS, "Import");
    await me.open(RUNS);
    const n = await seat.ask((p) => p.runs.length);
    const empty = await seat.ask((p) => p.runs.filter((r) => ["failed", "canceled"].includes(r.state) && !r.model).length);
    if (!n) await enough(at);
    if (!empty) { me.holds("Delete is offered with no empty run", await seat.page.locator('[data-command="Delete"]').count() === 0); part(); return; }
    me.actions = 0; await me.give("Delete", ".thin");
    me.holds("they are still there", await seat.ask((p) => p.runs.length) === n - empty);
    part();
    await me.open({ page: "project/history" }); await me.see(/Deleted/);
  },
  async 37(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, RUNS, "Import");
    if (!await seat.ask((p) => p.runs.length)) await started(at);
    await me.open(RUNS); await me.click('[data-page] [data-row] [data-to="training/run"]:text-matches("^Run")');
    await me.see("Split"); await me.see("Parameters"); await me.see(/Tile size|Image size/);
    part();
  },
  async 38(at) {
    const { me, part } = at;
    if (at.program === "empty") await stop(at, RUNS, "Import");
    await me.open(RUNS); await me.see(/GB|No GPU found/);
    part();
  },
  async 39(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "inference/runs" }, "Import");
    if (!await seat.ask((p) => p.models.some((m) => m.state === "here" && m.record))) return stop(at, { page: "inference/runs" }, "New training run");
    if (!await seat.ask((p) => p.inferences.some((x) => x.state === "running"))) {
      const held = await seat.ask((p) => p.inferences.find((x) => x.state === "interrupted")?.id);
      if (held) { await me.open({ page: "inference/runs", of: held }); await me.give("Resume"); } else { await me.open({ page: "inference/new", of: await reader(seat) }); await me.give("Run inference"); }
    }
    await me.open({ page: "inference/runs" });
    await me.see("Time left");
    part();
    await me.give("Stop"); await me.see("Interrupted");
    part();
  },
  async 40(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "inference/new" }, "Import");
    if (!await seat.ask((p) => p.models.some((m) => m.state === "here" && m.record))) return stop(at, { page: "inference/new" }, "New training run");
    await me.open({ page: "inference/new", of: await reader(seat) });
    await me.see(/[\d,]+ new images? of [\d,]+/); await me.see("for all of them");
    part();
    if (!await seat.ask((p) => p.inferences.some((x) => x.state === "interrupted"))) {
      await me.open({ page: "inference/runs" });
      if (!await seat.ask((p) => p.inferences.some((x) => x.state === "running"))) { await me.open({ page: "inference/new", of: await reader(seat) }); await me.give("Run inference"); }
      await me.give("Stop");
    }
    const id = await seat.ask((p) => p.inferences.find((x) => x.state === "interrupted")?.id);
    await me.open({ page: "inference/runs", of: id }); await me.give("Resume");
    me.holds("it does not go on", await seat.page.evaluate((x) => window.mockup.app.getState().program.inferences.find((y) => y.id === x)?.state, id) === "running");
    part();
  },
  async 47(at) {
    const { me, seat, part } = at;
    await enough(at);
    const lines = seat.page.locator(".choice");
    for (let i = 0; i < await lines.count(); i += 1) me.holds("a choice has no reason", (await lines.nth(i).locator(".why").innerText()).length > 5);
    await me.click("[data-choice=data] button.val"); await me.see(/\d+ with /);
    part();
  },
  async 50(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "results/traits" }, "Import");
    await me.open({ page: "results/traits" });
    await me.click("[data-page] [data-row] [data-to='results/trait']");
    me.holds("no result opened", (await here(seat)).page === "results/trait");
    await seat.page.locator("[data-page] .table [data-row]").nth(1).click({ position: { x: 30, y: 12 } }); me.actions += 1; await seat.settle();
    me.holds("the accession shows no plant with its image", await seat.page.locator("[data-panel] [data-picture]").count() > 0);
    await me.click('[data-panel] [data-to="project/plant"]');
    me.holds("the plant has no image", await seat.page.locator("[data-picture]").count() > 0);
    part();
  },
  async 51(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, MODELS, "Import");
    const id = await seat.ask((p) => p.models.find((m) => m.state === "here" && m.inUse)?.id);
    if (!id) return stop(at, MODELS, "New training run");
    await me.open({ page: "training/model", of: id }); await me.give("Analyze errors");
    const [n, m] = [await seat.page.locator("[data-wrong]").count(), await seat.page.locator('[data-side="Training"]').count()];
    me.holds("no image it fails on is shown", n > 0); me.holds("images it learned from are shown as its errors", m === 0);
    part();
    const wrong = await seat.page.locator("[data-wrong]").evaluateAll((all) => all.map((x) => Number((x as HTMLElement).dataset.wrong)));
    me.holds("the worst does not come first", wrong.every((x, i) => i === 0 || x <= wrong[i - 1]));
    await seat.page.locator("[data-wrong]").first().locator("figcaption .warn").click(); await seat.settle();
    await me.give("Find similar");
    me.holds("no images like it are lined up", (await here(seat)).page === "annotate/queue" && await seat.page.locator("[data-page] [data-picture]").count() > 0);
  },
  async 52(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, RUNS, "Import");
    if (!await seat.ask((p) => p.runs.length)) await started(at);
    const n = await seat.ask((p) => p.sweeps.length);
    await me.open(RUNS); await me.give("New sweep"); await me.choose("Tile size"); await me.choose("3"); await me.finish();
    me.holds("no sweep was started", await seat.ask((p) => p.sweeps.length) === n + 1);
    part();
    const { of } = await here(seat);
    const trials = () => seat.page.evaluate((x) => window.mockup.app.getState().program.sweeps.find((w) => w.id === x)?.trials.length ?? 0, of);
    for (let i = 0; i < 30 && await trials() < 3; i += 1) await push(at, "time");
    me.holds("it did not try three values", await trials() === 3);
    await me.see(/best, 0\.\d+/);
  },
  async 67(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, NEW, "Import");
    await enough(at);
    await me.open(RUNS); await me.give("New training run");
    await me.see(/Tiles and augmentation|One tile, of/);
    me.holds("the image does not stand beside it", await seat.page.locator(".pair-in [data-picture]").count() > 0);
    part();
  },
  async 71(at) {
    const { me, seat, part } = at;
    if (at.program === "empty") await stop(at, { page: "results/traits" }, "Import");
    const [late] = await rowsWith(at, RESULTS, /Out of date/);
    const id = late ?? (await rowsWith(at, RESULTS, /[1-9][\d,]* of [\d,]+/))[0];
    await me.open(resultTo(id)); me.actions = 1; await me.see(/Source.{0,20}Method, version \d|Out of date/);
    part();
    if (!late) { await me.open(resultTo(id)); me.holds("Update results is offered with nothing out of date", await seat.page.locator('[data-command="Update results"]:not([data-why])').count() === 0); return; }
    await me.open(resultTo(late)); await me.see("Out of date"); await me.give("Update results");
    me.holds("it is still out of date", !(await rowsWith(at, RESULTS, /Out of date/)).includes(late));
    part();
  },
  async 78(at) {
    const { me, seat, part } = at;
    if (at.program === "small") { await me.open({ page: "results/traits" }); await me.give("Export"); me.holds("a plant database is offered where none is connected", await seat.page.getByRole("radio", { name: "The plant database" }).count() === 0); await me.key("Escape"); throw new Stopped("no plant database is connected"); }
    if (at.program === "empty") await stop(at, { page: "results/traits" }, "Import");
    const n = await seat.ask((p) => p.exports.length);
    const [id] = await rowsWith(at, RESULTS, /Validated for/, /Out of date|No place/);
    await me.open(resultTo(id)); await me.give("Export");
    if (await seat.ask((p) => !p.people.find((x) => x.id === p.me)?.maySend)) { me.holds("it does not say that this person may not", await seat.page.locator('[data-why="Your account cannot export to the plant database"]').count() > 0); await me.key("Escape"); throw new Stopped("this person may not send"); }
    await me.choose("The plant database"); await me.see(/To review in the field app|As an upload table/); await me.finish();
    me.holds("nothing was sent", await seat.ask((p) => p.exports.length) === n + 1);
    part();
    const [weak] = await rowsWith(at, RESULTS, /Not validated|Not evaluated/);
    if (weak) { await me.open(resultTo(weak)); await me.give("Export"); await me.choose("The plant database"); await me.see(/Not validated, so it cannot be exported|which is not validated/); await me.key("Escape"); }
  },
};
/** Judge a method against what it has been judged by before, where the program has one that can be. */
export async function evaluated(at: At): Promise<boolean> {
  const { me, seat, part } = at;
  const id = await seat.ask((p) => p.evaluations.map((e) => p.methods.find((m) => m.id === e.method && m.state === "in use" && m.model)?.trait).find((x) => x));
  if (!id) return false;
  const n = await seat.ask((p) => p.evaluations.length);
  await me.open({ page: "results/trait", of: id }); await me.give("Evaluate"); await me.finish();
  me.holds("nothing was evaluated", await seat.ask((p) => p.evaluations.length) === n + 1);
  await me.see(/Validated|Not validated/);
  part();
  return true;
}
/** Send what a page is of to a file, and read there what went. */
async function toFile(at: At, to: To, what: string, step: string): Promise<void> {
  const { me, seat, part } = at;
  if (at.program === "empty" && what !== "The project") await stop(at, to, step);
  const n = await seat.ask((p) => p.exports.length);
  await me.open(to); await me.give("Export");
  me.holds(`${what} is not what is offered first`, await seat.page.getByRole("radio", { name: what, exact: true }).getAttribute("aria-checked") === "true");
  await me.finish();
  me.holds("no file was made", await seat.ask((p) => p.exports.length) === n + 1);
  me.holds("the file is not shown", (await here(seat)).page === "results/exports");
  part();
}
