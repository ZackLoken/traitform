import { readdirSync } from "node:fs";

import type { Line } from "./checks.ts";
import { FEATURES, LINKS, PAGES, PARTS, REFUSALS } from "./order.ts";
import { person, type Person } from "./person.ts";
import type { Seat, To } from "./window.ts";

/** The lines of `refusals.md` a script can check, each by its number, in every program it can happen in. */

/** What went wrong, or nothing where it holds, or that it cannot happen in this program. */
type Found = string | null | undefined;
interface At { seat: Seat; me: Person; program: string; texts: Said[]; real: string }
/** The words of one page, pane or dialog. */
export interface Said { at: string; text: string }

const IMAGE = "annotate/image";
/** An image whose labels, proposals and predictions all stand on it, where there is one. */
const layered = (seat: Seat): Promise<To | null> => seat.ask((p) => {
  for (const q of p.proposals.filter((x) => !x.removed)) {
    const s = p.subjects.find((x) => x.id === q.subject);
    const i = q.images.find((n) => p.labelings.some((l) => l.capture === q.capture && l.subject === q.subject && l.images.includes(n)));
    if (s && i !== undefined && p.labelings.some((l) => l.capture === q.capture && l.subject === q.subject && l.shape !== "whole image") && p.models.some((m) => m.subject === q.subject)) return { page: "annotate/image", of: `${q.capture}-${i + 1}`, subject: q.subject };
  }
  return null;
});
/** The address of an image with labels in a shape, or nothing. */
const drawnAs = (seat: Seat, how: string): Promise<To | null> => seat.page.evaluate((x) => {
  const { program: p } = window.mockup.app.getState();
  const l = p.labelings.find((y) => y.shape === x);
  return l ? { page: "annotate/image", of: `${l.capture}-${l.images[0] + 1}`, subject: l.subject } : null;
}, how);
/** How many shapes the canvas draws. */
const shapes = (seat: Seat): Promise<number> => seat.page.locator(".stage-in [data-shape]").count();
/** The drawing tools shown. */
const tools = (seat: Seat): Promise<string[]> => seat.page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-tools] [data-command]")].filter((x) => x.getClientRects().length).map((x) => x.dataset.command as string));
/** The page, thing and item of the address. */
const here = (seat: Seat) => seat.page.evaluate(() => { const { here: h } = window.mockup.app.getState(); return { page: h.page, of: h.of, at: h.at }; });
/** The id of the item in hand. */
const heldId = (seat: Seat) => seat.page.evaluate(() => window.mockup.front()?.item?.x.id);
/** The first text that says what it should not, with where, or null. */
const said = (texts: Said[], wrong: RegExp, but?: (x: Said) => boolean): Found => {
  for (const x of texts) { const got = but?.(x) ? null : wrong.exec(x.text); if (got) return `${x.at} says "${x.text.slice(Math.max(0, got.index - 20), got.index + got[0].length + 20).replace(/\s+/g, " ")}"`; }
  return null;
};
/** How many words a text holds. */
const words = (x: string): number => x.trim().split(/\s+/).filter((y) => /[A-Za-z]/.test(y)).length;
/** Whether a program has a project with something in it. */
const started = (at: At): boolean => !["first", "empty"].includes(at.program);

const DO: Record<string, (at: At) => Promise<Found>> = {
  async R1({ seat, program }) {
    for (const wide of [1280, 1600, 1920]) {
      await seat.page.setViewportSize({ width: wide, height: Math.round((wide * 9) / 16) });
      for (const x of PAGES.filter((y) => program !== "first" || y.id === "projects")) {
        await seat.go({ page: x.id });
        const high = await seat.page.evaluate(() => document.querySelector(".thin")?.getBoundingClientRect().height ?? 0);
        if (high > 44) return `the row is ${Math.round(high)} pixels high on ${x.id} at ${wide}`;
      }
    }
    return null;
  },
  async R2({ seat, program }) {
    for (const pane of program === "first" ? ["help"] : ["agent", "notifications", "help"]) {
      await seat.go({ page: program === "first" ? "projects" : "project/overview", panes: [pane] });
      const cut = await seat.page.evaluate((id) => { const box = document.querySelector(`[data-pane="${id}"]`) as HTMLElement; return [...box.querySelectorAll<HTMLElement>("*")].filter((x) => x.children.length === 0 && x.innerText?.trim() && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== "visible" && x.tagName !== "INPUT").map((x) => x.innerText)[0]; }, pane);
      if (cut) return `${pane} cuts "${cut}"`;
    }
    return null;
  },
  async R3({ seat, me, program }) {
    for (const [id, name] of program === "first" ? [["help", "Help"]] : [["agent", "Agent"], ["notifications", "Notifications"], ["help", "Help"]]) {
      await me.open({ page: program === "first" ? "projects" : "project/overview" });
      const there = () => seat.page.locator(`[data-pane="${id}"]`).count();
      await me.click(`.top [data-command="${name}"]`); if (!await there()) return `${name} does not open`;
      const [pane, main] = await seat.page.evaluate((x) => [document.querySelector(`[data-pane="${x}"]`)?.getBoundingClientRect().right ?? 0, innerWidth], id);
      if (pane < main - 16) return `${name} does not stand at the right edge`;
      await me.click(`[data-pane="${id}"] [data-command="Dismiss"]`); if (await there()) return `${name} does not close`;
      await me.click(`.top [data-command="${name}"]`); if (!await there()) return `${name} does not open again`;
    }
    return null;
  },
  async R4(at) {
    if (!started(at)) return undefined;
    const { seat } = at;
    await seat.go({ page: IMAGE, panes: ["agent", "notifications", "help"] });
    const [panes, page] = await seat.page.evaluate(() => [".panes", "[data-page]"].map((x) => { const r = (document.querySelector(x) as HTMLElement).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
    return panes[0] > page[0] || Math.abs(panes[1] - page[1]) > 2 ? `the panes go from ${panes} and the canvas from ${page}` : null;
  },
  async R6(at) {
    if (at.program === "first") return undefined;
    const { seat } = at;
    await seat.go({ page: "project/overview", panes: ["agent", "notifications", "help"] });
    const order = await seat.page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".top [data-command]")].map((x) => x.dataset.command).filter((x) => ["Agent", "Notifications", "Help"].includes(x ?? "")));
    if (order.join() !== "Agent,Notifications,Help") return `the buttons stand as ${order}`;
    const high = () => seat.page.evaluate(() => document.querySelector<HTMLElement>("[data-pane=agent]")?.offsetHeight ?? 0);
    const was = await high();
    const b = await seat.page.locator(".grip.y").first().boundingBox();
    if (!b) return "no edge between two panes";
    await seat.page.mouse.move(b.x + 60, b.y + b.height / 2); await seat.page.mouse.down(); await seat.page.mouse.move(b.x + 60, b.y + b.height / 2 + 60, { steps: 5 }); await seat.page.mouse.up(); await seat.settle();
    const by = await high() - was;
    return Math.abs(by - 60) > 5 ? `an edge dragged 60 pixels moved ${by}` : null;
  },
  async R7(at) {
    const to = started(at) ? await drawnAs(at.seat, "box") ?? await drawnAs(at.seat, "polygon") : null;
    if (!to) return undefined;
    const { seat, me } = at;
    await me.open(to); await me.give("Change color");
    const far = await seat.page.evaluate(() => { const a = document.querySelector('.layers [data-command="Change color"]')?.getBoundingClientRect(); const b = document.querySelector(".menu")?.getBoundingClientRect(); return a && b ? Math.hypot(Math.max(b.left - a.right, a.left - b.right, 0), Math.max(b.top - a.bottom, a.top - b.bottom, 0)) : 999; });
    return far > 12 ? `the colors open ${Math.round(far)} pixels from their button` : null;
  },
  async R8({ seat, me, program }) {
    if (program === "first") return undefined;
    await me.open({ page: "project/overview" });
    const places = await seat.page.locator("nav.places button").allInnerTexts();
    if (places.length !== 5) return `there are ${places.length} places`;
    await me.click('.top [aria-label="Project"]');
    return await seat.page.getByRole("menuitem", { name: "Files", exact: true }).count() ? null : "Files is not one step from the project's name";
  },
  async R9(at) {
    const { seat, me, program } = at;
    if (program !== "large") return undefined;
    await me.open({ page: "project/overview", panes: ["agent"] });
    const file = seat.page.locator("[data-pane=agent] [data-to='project/files']");
    for (let i = 0; i < 8 && !await file.count(); i += 1) { if (await seat.page.locator("[data-push=agent][aria-disabled=true], [data-push=agent]:disabled").count()) break; await seat.page.click("[data-push=agent]"); await seat.settle(); await seat.go({ page: "project/overview", panes: ["agent"] }); }
    if (!await file.count()) return "the agent names no file";
    await file.first().click(); await seat.settle();
    return (await here(seat)).page === "project/files" && await seat.page.locator(".panel-col h2").count() ? null : "a file the agent names does not open in the window";
  },
  async R10(at) {
    if (at.program === "first") return undefined;
    const { seat } = at;
    const n = await seat.ask((p) => p.events.length);
    if (!n) return undefined;
    await seat.go({ page: "project/overview", panes: ["notifications"] });
    const list = () => seat.page.locator("[data-pane=notifications] .event").count();
    const was = await list();
    await seat.page.waitForTimeout(1200);
    if (await list() !== was) return "a message went away by itself";
    await seat.go({ page: "project/overview" }); await seat.go({ page: "project/overview", panes: ["notifications"] });
    return await list() === was && was >= n ? null : `${n} things happened and the list has ${await list()}`;
  },
  R13: async ({ texts }) => said(texts, /\blayout\b/i, (x) => x.at.startsWith("help") || x.at.includes("help")),
  async R14(at) {
    const to = started(at) ? await drawnAs(at.seat, "box") : null;
    if (!to || at.program === "small") return undefined;
    const { seat, me } = at;
    await me.open(to);
    const all = await seat.page.evaluate(() => { const f = window.mockup.front(); if (!f) return null; const { p, c, image, s } = f; return { proposals: p.proposals.filter((q) => !q.removed && q.subject === s.id && q.capture === c.id && q.images.includes(image.i)).length, models: p.models.filter((m) => m.subject === s.id && p.inferences.some((x) => x.model === m.id && x.captures.includes(c.id))).length }; });
    const rows = () => seat.page.evaluate(() => (window.mockup.front()?.layers ?? []).map((l) => l.kind as string));
    const shown = await rows();
    await me.give("Add layer");
    const more = await seat.page.locator(".menu [role=menuitem] kbd").allInnerTexts();
    const [q, m] = [shown.filter((x) => x === "proposals").length + more.filter((x) => x === "Proposals").length, shown.filter((x) => x === "predictions").length + more.filter((x) => x === "Predictions").length];
    return q < (all?.proposals ?? 0) ? `${all?.proposals} sets of proposals, and the layers offer ${q}` : m < Math.min(1, all?.models ?? 0) ? "a model read it, and no layer has its predictions" : null;
  },
  async R15(at) {
    const to = started(at) ? await layered(at.seat) : null;
    if (!to) return undefined;
    const { seat, me } = at;
    await me.open(to);
    const kinds = await seat.page.evaluate(() => (window.mockup.front()?.layers ?? []).filter((l) => l.shapes.length).map((l) => l.kind as string));
    if (!["labels", "proposals", "predictions"].every((x) => kinds.includes(x))) return `it draws ${kinds.join(", ")}`;
    const all = await shapes(seat);
    for (const name of ["labels", "proposals", "predictions"]) {
      await me.click(`[aria-label="Hide ${name}"]`); const less = await shapes(seat);
      if (less >= all || less === 0) return `with the ${name} off ${less} of ${all} shapes are drawn`;
      await me.click(`[aria-label="Show ${name}"]`); if (await shapes(seat) !== all) return `the ${name} do not come back whole`;
    }
    return null;
  },
  R16: (at) => DO.R15(at),
  async R17(at) {
    const to = started(at) && at.program !== "small" ? await drawnAs(at.seat, "box") : null;
    if (!to) return undefined;
    const { seat, me } = at;
    await me.open(to);
    const n = () => seat.page.evaluate(() => window.mockup.front()?.layers.length ?? 0);
    const was = await n();
    await me.give("Add layer"); await me.click(".menu [role=menuitem]"); if (await n() !== was + 1) return "no set was added";
    await me.click('.layers [data-command="Remove layer"]'); return await n() === was ? null : "no set was taken out";
  },
  R20: async ({ texts }) => said(texts, /colou?r by|by subject|by state/i),
  async R21(at) {
    if (!started(at)) return undefined;
    const { seat } = at;
    for (const how of ["box", "polygon"]) {
      const to = await drawnAs(seat, how);
      if (!to) continue;
      await seat.go(to);
      const wrong = await seat.page.evaluate(() => {
        const f = window.mockup.front();
        const keys = new Map([...document.querySelectorAll<HTMLElement>(".layers .value")].map((x, i) => [f?.s.values[i].id, getComputedStyle(x.querySelector(".key") as HTMLElement).backgroundColor]));
        for (const y of f?.layers[0].shapes ?? []) {
          const el = document.querySelector(`.stage-in [data-shape="${y.id}"]`);
          if (!el || !y.value) continue;
          const lines = [el, ...el.querySelectorAll("*")].map((x) => getComputedStyle(x).stroke);
          if (!lines.includes(keys.get(y.value) ?? "")) return `${y.value} is drawn in ${lines.filter((x) => x !== "none")[0]} and its key is ${keys.get(y.value)}`;
        }
        return null;
      });
      if (wrong) return wrong;
    }
    return null;
  },
  async R23(at) {
    const to = started(at) ? await drawnAs(at.seat, "box") : null;
    if (!to) return undefined;
    await at.seat.go(to);
    const wrong = await at.seat.page.evaluate(() => { const f = window.mockup.front(); const names = f?.s.values.map((v) => v.name) ?? []; return [...document.querySelectorAll<HTMLElement>(".stage-in .tag")].map((x) => x.innerText.trim()).find((x) => x && !names.includes(x)); });
    return wrong ? `a label on the canvas says "${wrong}"` : said(at.texts, /\b(box|polygon|point) tool\b/i);
  },
  async R24(at) {
    const to = started(at) ? await at.seat.ask((p) => { const f = p.flags.find((x) => !x.resolved && x.shape && !p.notes.get(x.image)?.unreadable && p.datasets.find((d) => d.id === p.captures.find((c) => x.image.startsWith(`${c.id}-`))?.dataset)?.state === "here"); return f ? { page: "annotate/image", of: f.image, subject: f.subject } : null; }) : null;
    if (!to) return undefined;
    const { seat, me } = at;
    await me.open(to);
    const flags = () => seat.page.locator(".stage-in .tag .lucide-flag").count();
    if (!await flags()) return "the flag is not drawn";
    await me.click('[aria-label="Hide labels"]');
    return await flags() ? "the flag stays when its object is hidden" : null;
  },
  async R25(at) {
    const all = await at.seat.ask((p) => p.flags.filter((f) => !f.resolved).map((f) => f.image)).catch(() => []);
    if (!all.length) return undefined;
    const { seat, me } = at;
    await me.open({ page: IMAGE, of: all[0] });
    for (const name of ["Next flag", "Previous flag"]) {
      const seen = new Set<string>();
      for (let i = 0; i < all.length + 1; i += 1) { await me.give(name); const h = await here(seat); seen.add(`${h.of}/${h.at}`); }
      if (seen.size !== all.length) return `${name} comes to ${seen.size} of ${all.length} flags`;
    }
    return null;
  },
  async R28(at) {
    if (!started(at)) return undefined;
    await at.seat.go({ page: IMAGE });
    const all = await at.seat.page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-window] [data-command]")].map((x) => x.dataset.command ?? "").filter((x) => /^fit/i.test(x)));
    return all.join() === "Fit Height,Fit Width" ? null : `it offers ${all.join(", ") || "none"}`;
  },
  async R30(at) {
    if (!started(at)) return undefined;
    const got: Record<string, string[]> = {};
    for (const how of ["box", "polygon", "point", "whole image"]) { const to = await drawnAs(at.seat, how); if (to) { await at.seat.go(to); got[how] = await tools(at.seat); if (await at.seat.page.evaluate(() => !!window.mockup.front()?.s.points?.length)) got[how] = got[how].filter((x) => x !== "Point"); } }
    const own: Record<string, string[]> = { polygon: ["Polygon", "Freehand", "Snap", "Cut", "Add vertex", "Remove vertex"], box: ["Box", "Merge boxes"], point: ["Point"] };
    for (const [how, all] of Object.entries(got)) for (const [kind, names] of Object.entries(own)) { const strange = kind !== how && names.find((x) => all.includes(x)); if (strange) return `${strange} stands where a ${how} is drawn`; }
    return null;
  },
  async R31({ seat, program }) {
    if (program === "first") return undefined;
    for (const x of PAGES) { await seat.go({ page: x.id }); if (await seat.page.locator('[data-window] .undo-redo [data-command="Undo"]').count() !== 1) return `${x.id} has no Undo in sight`; }
    return null;
  },
  async R36(at) {
    const to = started(at) ? await layered(at.seat) ?? await drawnAs(at.seat, "polygon") : null;
    if (!to) return undefined;
    const { seat, me } = at;
    await me.open(to);
    if (await seat.page.locator('[aria-label="Hide predictions"]').count()) await me.click('[aria-label="Hide predictions"]');
    const all = await seat.page.evaluate(() => window.mockup.front()?.items.map((y) => y.x.id) ?? []);
    const seen = new Set<string>();
    for (let i = 0; i < all.length; i += 1) { await me.key("ArrowDown"); const id = await heldId(seat); if (id) { seen.add(id); if (!await seat.page.locator(`.stage-in [data-shape="${id}"]`).count()) return `item ${i + 1} is in hand and not drawn`; } }
    return seen.size === all.length ? null : `the step comes to ${seen.size} of ${all.length} items`;
  },
  R39: async ({ texts }) => said(texts, /\bitem \d+ of \d+ (box|polygon|point)|\b(bush|box) polygon\b/i),
  async R40(at) {
    const to = started(at) ? await at.seat.ask((p) => { const q = p.proposals.find((x) => !x.removed && (p.subjects.find((s) => s.id === x.subject)?.values.length ?? 0) > 1); return q ? { page: "annotate/image", of: `${q.capture}-${q.images[0] + 1}`, subject: q.subject } : null; }) : null;
    if (!to) return undefined;
    const { seat, me } = at;
    await me.open(to);
    const one = await seat.page.evaluate(() => { const f = window.mockup.front(); const y = f?.items.find((x) => x.layer.kind === "proposals" && !x.x.review); const v = f?.s.values.find((x) => x.id !== y?.x.value); return y && v ? { id: y.x.id, key: v.key, value: v.id, labels: f?.layers[0].shapes.length ?? 0 } : null; });
    if (!one) return "no proposal waits";
    await me.open({ ...to, at: one.id }); await me.key(one.key);
    const now = await seat.page.evaluate((x) => { const l = window.mockup.front()?.layers[0].shapes ?? []; return { n: l.length, value: l.find((y) => y.id === x)?.value }; }, one.id);
    return now.n === one.labels + 1 && now.value === one.value ? null : "a proposal with a wrong value was not taken with the right one";
  },
  async R41(at) {
    const to = started(at) ? await at.seat.ask((p) => { const l = p.labelings.find((x) => x.byAgent.length && x.shape !== "whole image"); return l ? { page: "annotate/image", of: `${l.capture}-${l.byAgent[0] + 1}`, subject: l.subject, at: "1" } : null; }) : null;
    if (!to) return undefined;
    const { seat, me } = at;
    await me.open(to);
    const panel = () => seat.page.locator("[data-panel]").innerText();
    if (!/Agent/.test(await panel())) return "nobody is said to have made it";
    if (!/not reviewed/i.test(await panel())) return "it does not say that nobody has ruled on it";
    await me.give("Accept all");
    await me.open(to);
    return /Accepted/i.test(await panel()) ? null : "it does not say who ruled on it";
  },
  async R44({ seat, texts }) {
    const own = new Set(await seat.ask((p) => p.subjects.flatMap((s) => s.values.map((v) => v.name.toLowerCase()))));
    for (const x of texts.filter((y) => y.at.startsWith("key "))) if (words(x.text) > 3 && !own.has(x.text.split("\n").map((y) => y.trim()).filter((y) => /[A-Za-z]/.test(y)).join(" ").replace(/^[0-9]+ /, "").toLowerCase())) return `an entry of the key says "${x.text}"`;
    return null;
  },
  async R29({ seat, program }) {
    if (!["large", "trouble"].includes(program)) return undefined;
    const to = await seat.ask((p) => {
      for (const x of p.inferences.filter((y) => y.state === "completed")) {
        const m = p.models.find((y) => y.id === x.model);
        const c = m && p.captures.find((y) => p.labelings.some((l) => l.subject === m.subject && l.capture === y.id) && !x.captures.includes(y.id) && !p.inferences.some((z) => z.model === m.id && z.captures.includes(y.id)));
        if (m && c) return { page: "annotate/image", of: `${c.id}-1`, subject: m.subject, n: m.n };
      }
      return null;
    });
    if (!to) return "no image lies outside every inference run of its model";
    await seat.go({ page: to.page, of: to.of, subject: to.subject });
    const said = await seat.page.locator('[data-state="Prediction/the image was not in the run"]').innerText().catch(() => "");
    return said.includes(`Model ${to.n} not run on this image`) ? null : `an image Model ${to.n} was not run on does not say so`;
  },
  async R45({ seat, program }) {
    await seat.go({ page: program === "first" ? "projects" : IMAGE, panes: ["help"] });
    const long = await seat.page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-pane=help] .row")].map((x) => x.innerText.split("\n")[0]).find((x) => x.split(/\s+/).length > 6));
    return long ? `Help says "${long}"` : null;
  },
  R46: async ({ texts }) => said(texts, /\b(user|person|name|by): ?[A-Z]/),
  R47: async ({ texts }) => said(texts, /\bterminal\b/i),
  R48: async ({ texts }) => said(texts, /\b(bucket|staging|digest|schema|json key|undefined|null|NaN)\b|\[object|\b[0-9a-f]{10,}\b|\b[lq]-[a-z]+-c\d/i, (x) => x.at.includes("project/files")),
  R49: async ({ texts }) => said(texts, /\b(suggested labels?|candidates?|detections|pseudo-?labels?|annotations?|inferences)\b/i, (x) => x.at.includes("project/files")),
  async R55(at) {
    if (!["small", "large"].includes(at.program)) return undefined;
    const { seat } = at;
    for (const of of await seat.ask((p) => p.traits.map((t) => t.id))) {
      await seat.go({ page: "results/trait", of, by: "plant" });
      if (await seat.page.locator("[data-page] input:not([type=range]):not(.find)").count()) return `the result of ${of} asks for something to be typed`;
      const n = await seat.page.evaluate((x) => window.mockup.measured(x, window.mockup.app.getState().program), of);
      const rows = Number(await seat.page.locator("[data-page] .table").first().getAttribute("aria-rowcount").catch(() => "0") ?? 0);
      if (n && rows !== n) return `${n} plants have a value of ${of} and its table holds ${rows}`;
    }
    return null;
  },
  async R57(at) {
    if (!["empty", "small"].includes(at.program)) return undefined;
    const absent = PARTS.flatMap((x) => Object.values(x.cells).some((c) => c.nothing && c.in === at.program) ? [x.part] : []).filter((x) => /orthomosaic|height model|point cloud|flight|family|plant database|field app/i.test(x));
    for (const x of absent) { const got = said(at.texts, new RegExp(`\\b${x}s?\\b`, "i"), (y) => /settings|Connect|Import|accession|family|annotate.cloud/.test(y.at)); if (got) return `it has no ${x.toLowerCase()}, and ${got}`; }
    return null;
  },
  async R58(at) {
    if (!["large", "trouble"].includes(at.program)) return undefined;
    const { seat, me } = at;
    const kept = (): Promise<string | null> => seat.page.evaluate(() => {
      const s = window.mockup.app.getState();
      const m = (s.program.chats.find((c) => c.id === s.chat) ?? s.program.chats[0])?.messages.at(-1);
      if (!m || m.from !== "agent") return null;
      const [a, b] = m.text;
      if (a === "Next: " && typeof b === "object" && b.kind === "image") return s.here.page === "annotate/image" && s.here.of === b.id ? null : `Agent says it shows ${b.id}, and the page is ${s.here.page} ${s.here.of ?? ""}`;
      if (typeof a === "object" && a.kind === "command" && b === " is here.") return [...document.querySelectorAll(`[data-command="${a.id}"]`)].some((x) => x.getClientRects().length) ? null : `Agent says ${a.id} is here, and the page shows none`;
      return null;
    });
    await seat.go({ page: "project/overview", panes: ["agent"] });
    let moved = false;
    for (let i = 0; i < 8 && await seat.page.locator("[data-push=agent]:not([aria-disabled])").count(); i += 1) {
      await seat.page.click("[data-push=agent]"); await seat.settle();
      const bad = await kept(); if (bad) return bad;
      if (!moved && (await here(seat)).page === IMAGE) {
        moved = true;
        if (!await heldId(seat)) return "the page did not move to the item the agent shows";
        const at_ = await seat.page.evaluate(() => { const id = window.mockup.front()?.item?.x.id; const a = document.querySelector(`.stage-in [data-shape="${id}"]`)?.getBoundingClientRect(); const b = document.querySelector(".well")?.getBoundingClientRect(); return a && b ? { inside: a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom } : null; });
        if (!at_?.inside) return "the item is not in view";
      }
    }
    if (at.program === "large" && !moved) return "the page did not move to the item the agent shows";
    for (const [page, asked] of [["annotate/queue", "Show me the next one"], ["project/overview", "Where is Import?"]]) {
      await seat.go({ page, panes: ["agent"] });
      if (!await seat.page.locator("[data-ask]:not([disabled])").count()) { if (at.program === "large") return "Agent cannot be asked"; continue; }
      await me.type("Ask Agent", asked); await me.key("Enter");
      const bad = await kept(); if (bad) return `asked "${asked}": ${bad}`;
    }
    return null;
  },
  /** A parameter is read on the page of what it belongs to, and the project is one of the places, so neither is a click from a page. */
  async R66(at) {
    if (at.program !== "large") return undefined;
    const { seat, me } = at;
    const pagesOf = (name: string): string[] => [...new Set(Object.values(PARTS.find((x) => x.part === name)?.cells ?? {}).concat(PARTS.find((x) => x.part === name)?.also ?? []).filter((c) => !c.never && PAGES.some((y) => y.id === c.at)).map((c) => c.at))];
    const links = new Map<string, Map<string, To>>();
    const onto = async (page: string): Promise<Map<string, To>> => {
      const had = links.get(page); if (had) return had;
      await seat.go({ page });
      const all = new Map<string, To>();
      const look = async (): Promise<void> => { const got = await seat.page.evaluate(() => ({ at: (({ page, of, at, by, find }) => ({ page, of, at, by, find }))(window.mockup.app.getState().here), to: [...document.querySelectorAll<HTMLElement>("[data-page] [data-to]")].filter((x) => x.getClientRects().length).map((x) => x.dataset.to as string) })); for (const x of got.to) if (!all.has(x)) all.set(x, got.at); };
      await look();
      const rows = seat.page.locator("[data-page] [data-row]");
      for (let i = 1; i < Math.min(5, await rows.count()); i += 1) { await rows.nth(i).click({ position: { x: 5, y: 8 } }); await seat.settle(); if ((await here(seat)).page !== page) { await seat.go({ page }); continue; } await look(); }
      if (["project/trait", "results/trait"].includes(page)) for (const of of await seat.ask((p) => [...new Set(p.methods.filter((m) => m.state === "in use").map((m) => m.how))].map((how) => p.methods.find((m) => m.how === how && m.state === "in use")?.trait ?? ""))) { await seat.go({ page, of }); await look(); }
      links.set(page, all); return all;
    };
    const followed = new Set<string>();
    const apart: string[] = [];
    for (const [from, to] of LINKS) {
      if (to === "Project" || [from, to].includes("Parameter")) continue;
      const [a, b] = [pagesOf(from), pagesOf(to)];
      if (!a.length || !b.length || a.some((x) => b.includes(x))) continue;
      let done = false;
      for (const x of a) {
        const all = await onto(x); const go = [...all.keys()].find((y) => b.includes(y));
        if (!go) continue;
        done = true;
        if (followed.has(`${x}>${go}`)) break;
        followed.add(`${x}>${go}`);
        await seat.go(all.get(go) as To); await me.click(`[data-page] [data-to="${go}"]`);
        if ((await here(seat)).page !== go) return `a click from ${x} does not come to ${go}`;
        break;
      }
      if (!done) apart.push(`${from} to ${to}`);
    }
    return apart.length ? `no click leads from ${apart.join("; ")}` : followed.size ? null : "no link was followed";
  },
  R68: async ({ texts }) => said(texts, /\b(not supported|unsupported|the platform|not implemented|backend|coming soon)\b/i, (x) => x.at.includes("project/plan")),
  R69: async ({ texts }) => said(texts, /\brun (a|the) model\b/i),
  R70: async ({ texts }) => said(texts, /\brests? on\b/i),
  async R71({ seat, program }) {
    const back = seat.page.url();
    const was = new URL(back);
    try {
      for (const x of PAGES.filter((y) => program !== "first" || y.id === "projects")) {
        const bare = new URL(was.origin + was.pathname);
        for (const key of ["version", "layout", "program"]) bare.searchParams.set(key, was.searchParams.get(key) ?? "");
        bare.searchParams.set("page", x.id);
        await seat.page.goto(bare.href);
        await seat.page.waitForSelector("[data-page]");
        const light = await seat.page.evaluate(drawnLight);
        if (light > 60) return `${x.id} is light at first, ${Math.round(light)} of 255`;
      }
      return null;
    } finally {
      await seat.page.goto(back);
      await seat.page.waitForSelector("[data-page]");
    }
  },
  async R72(at) {
    if (at.program === "first") return undefined;
    const { seat } = at;
    for (const wide of [1280, 1600, 1920]) {
      await seat.page.setViewportSize({ width: wide, height: Math.round((wide * 9) / 16) });
      for (const x of PAGES) {
        await seat.go({ page: x.id });
        const gap = await seat.page.evaluate(() => {
          const all = [...document.querySelectorAll<HTMLElement>(".top button, .thin button")].map((y) => y.getBoundingClientRect()).filter((r) => r.width).sort((a, b) => a.left - b.left);
          let [to, most] = [0, 0];
          for (const r of all) { most = Math.max(most, r.left - to); to = Math.max(to, r.right); }
          return Math.max(most, innerWidth - to);
        });
        if (gap > wide / 3) return `${Math.round(gap)} of ${wide} pixels stand empty over ${x.id}`;
      }
    }
    return null;
  },
  async R73({ seat, program }) {
    await seat.go({ page: program === "first" ? "projects" : "project/overview" });
    const [logo, name, places] = await seat.page.evaluate(() => [".logo", ".top .name", "nav.places"].map((x) => { const r = document.querySelector(x)?.getBoundingClientRect(); return r ? { l: r.left, r: r.right, y: r.top + r.height / 2 } : null; }));
    if (!logo || !name) return "no logo or no name";
    return name.l - logo.r > 24 || Math.abs(name.y - logo.y) > 6 || (places && places.l !== places.r && Math.abs(places.y - logo.y) > 6) ? "the project's name does not stand beside the logo on the row of the places" : null;
  },
  async R74({ texts }) {
    const bad = new Set<string>();
    for (const x of texts) {
      if (x.at.startsWith("command ") && words(x.text) > 3) bad.add(`a command says "${x.text}"`);
      if (x.at.startsWith("heading ") && words(x.text) > 4) bad.add(`a heading says "${x.text}"`);
      if (x.at.startsWith("page ")) { const long = x.text.split(/(?<=[.?!])\s+|\n+/).find((y) => words(y) > 20); if (long) bad.add(`${x.at} says "${long.slice(0, 90)}"`); }
    }
    return [...bad].slice(0, 12).join("; ") || null;
  },
  async R75(at) {
    if (at.program !== "trouble") return undefined;
    const { seat, me } = at;
    const twins = await seat.ask((p) => ({ model: p.models.find((m) => p.models.some((n) => n !== m && n.subject === m.subject))?.id, trait: p.traits.find((t) => p.methods.filter((m) => m.trait === t.id).length > 1)?.id }));
    for (const [page, what] of [["annotate/labels", "labels"], ["inference/predictions", "predictions"], ["training/runs", "splits"], ["training/models", "models"], ["project/trait", "methods"], ["results/trait", "results"]]) {
      await me.open({ page, of: page === "training/models" ? twins.model : page === "project/trait" ? twins.trait : undefined }); await me.give("Compare");
      if ((await here(seat)).page !== "compare" || !await seat.page.locator("[data-page] .beside figure, [data-page] svg[aria-label*=' against '], [data-page] .versus").count()) return `two ${what} do not stand side by side`;
      if (what === "splits" && !/Train/.test(await seat.page.locator("[data-page]").innerText())) return "two runs say nothing of their splits";
    }
    const traits = await seat.ask((p) => p.traits.find((t) => t.redefined)); const subject = await seat.ask((p) => p.subjects.find((s) => s.values.some((v) => v.renamed)));
    const moved = await seat.ask((p) => [...p.notes].find(([, n]) => n.plant?.app !== undefined)?.[0]);
    if (!traits || !subject || !moved) return "no trait, subject or plant match has another version";
    for (const [to, was] of [[{ page: "project/trait", of: traits.id }, traits.redefined?.from], [{ page: "project/images", by: "image", at: moved }, "Plot"]] as const) {
      await me.open(to); await me.give("Show changes");
      if (!(await seat.page.locator("[role=dialog] s").allInnerTexts()).some((x) => x.includes(was ?? "")) || !await seat.page.locator("[role=dialog] b").count()) return `${to.page} does not show what it was beside what it is`;
      await seat.page.keyboard.press("Escape"); await seat.settle();
    }
    await me.open({ page: "annotate/subjects", of: subject.id });
    return (await seat.page.locator("[data-page]").innerText()).includes(subject.values.find((v) => v.renamed)?.renamed?.from ?? "?") ? null : "a renamed value does not say what it was";
  },
  async R79(at) {
    if (at.program !== "large") return undefined;
    const { seat } = at;
    const all = await seat.ask((p) => p.traits.map((t) => ({ id: t.id, kind: t.kind as string })));
    const drawn = new Set<string>();
    for (const t of all) {
      await seat.go({ page: "results/trait", of: t.id });
      const got = await seat.page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-page] .spread")].map((x) => x.textContent ?? ""));
      if (!got.length) { if (await seat.page.evaluate((x) => window.mockup.measured(x, window.mockup.app.getState().program), t.id)) return `${t.id} has values and no drawing`; continue; }
      const dates = got.some((x) => /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d/.test(x));
      if (dates !== (t.kind === "date")) return `${t.id} is a ${t.kind} and ${dates ? "draws" : "does not draw"} dates`;
      drawn.add(t.kind);
    }
    const none = [...new Set(all.map((t) => t.kind))].filter((x) => !drawn.has(x));
    return none.length ? `no ${none.join(", ")} is drawn` : null;
  },
  async R76(at) {
    if (!started(at) || at.program === "small") return undefined;
    const { seat, me } = at;
    await me.open({ page: "project/plan" });
    const steps = seat.page.locator("[data-page] ol.plan [data-step]");
    if (!await steps.count()) return "the plan is not to be read";
    await steps.first().click(); await seat.settle();
    await me.give("Edit step"); await me.type("The step", "Measure the first two rows only"); await me.finish();
    if (!await seat.page.locator('[data-page] ol.plan [data-step]:has-text("Measure the first two rows only")').count()) return "a changed step does not show in the plan";
    if (!await seat.page.locator('[data-page] [aria-label="Edit instruction"]').count()) { await me.give("Add instruction"); await me.type("Instruction", "Ask before training longer than an hour"); await me.finish(); }
    await me.click('[data-page] [aria-label="Edit instruction"]'); await me.type("Instruction", "Rate each bush from both sides"); await me.finish();
    if (!await seat.page.locator('[data-page] [data-instruction]:has-text("Rate each bush from both sides")').count()) return "an edited instruction does not show";
    const rules = await seat.page.locator("[data-page] section.part").filter({ has: seat.page.locator("h3", { hasText: /rules/i }) }).locator(".rule").allInnerTexts();
    return rules.some((x) => /[a-z]{3,}/i.test(x)) ? null : "the rules the agent works under are not to be read";
  },
  async R78(at) {
    if (!["large", "trouble"].includes(at.program)) return undefined;
    const { seat } = at;
    for (const kind of ["Point cloud", "Height model", "Orthomosaic"]) {
      const of = await seat.page.evaluate((x) => window.mockup.app.getState().program.rasters.find((r) => r.kind === x && r.here)?.id, kind);
      const to = kind === "Orthomosaic" ? { page: IMAGE, of } : { page: "annotate/cloud", of };
      await seat.go(to);
      const able = await seat.page.evaluate(() => ({ view: [...document.querySelectorAll("canvas")].some((c) => c.width > 200), grip: document.querySelectorAll("[data-grip], [data-area], [data-above]").length }));
      if (!able.view) return `a ${kind.toLowerCase()} shows no picture`;
      if (!able.grip) return `nothing on a ${kind.toLowerCase()} can be measured or corrected`;
    }
    return null;
  },
  async R82(at) {
    if (at.program !== "trouble") return undefined;
    const all: { text: string; step: boolean }[] = [];
    for (const of of await at.seat.ask((p) => p.traits.map((t) => t.id))) {
      await at.seat.go({ page: "project/trait", of });
      all.push(...await at.seat.page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-page] .says.asks")].filter((x) => ["Trait/one answer missing", "Trait/too small to see in the images there are", "Trait/no image can show it", "Method/none"].includes(x.dataset.state ?? "")).map((x) => ({ text: x.innerText.replace(/\s+/g, " "), step: !!(x.querySelector("[data-command]") ?? x.parentElement?.querySelector("[data-command]")) }))));
    }
    const none = all.find((x) => !x.step);
    return all.length < 2 ? `${all.length} traits say what is wrong with them` : none ? `"${none.text}" gives no step` : null;
  },
  async R83(at) {
    if (at.program !== "first") return undefined;
    for (const { part, cells } of PARTS) {
      const [a, b] = [cells.none, cells.not_found];
      if (!a?.says || !b?.says || a.never || b.never) continue;
      if (a.says === b.says) return `none and not found of ${part} say the same`;
      if (a.step && a.step === b.step) return `none and not found of ${part} have the same step, ${a.step}`;
    }
    return null;
  },
  async R85(at) {
    if (!started(at)) return undefined;
    const { seat } = at;
    for (const o of await seat.ask((p) => p.orchards.filter((x) => p.plants.some((y) => y.orchard === x.id)).map((x) => ({ id: x.id, n: p.plants.filter((y) => y.orchard === x.id && y.state !== "replaced").length })))) {
      await seat.go({ page: "project/orchard", of: o.id, at: "table" });
      const rows = Number(await seat.page.locator("[data-page] .table").first().getAttribute("aria-rowcount").catch(() => "0"));
      if (rows !== o.n) return `${o.id} has ${o.n} plants and its table ${rows}`;
    }
    return said(at.texts, /\b1 plant (per|in each|to a) plot\b/i);
  },
  async R87(at) {
    if (!["large", "trouble"].includes(at.program)) return undefined;
    const { seat } = at;
    await seat.go({ page: "project/overview" });
    await seat.page.keyboard.press("Control+k"); await seat.page.keyboard.type("Plot 12"); await seat.settle();
    const rows = (await seat.page.locator(".hits .row").allInnerTexts()).filter((x) => /^Plot 12\b/.test(x));
    await seat.page.keyboard.press("Escape");
    return rows.length < 2 ? "plot 12 is found once" : new Set(rows).size === rows.length ? null : "two plots of one number are not told apart";
  },
  async R88(at) {
    if (!at.real) return "say with --real where the real projects are, to hold their names against the words";
    const names = readdirSync(at.real, { withFileTypes: true }).filter((x) => x.isDirectory() && !x.name.startsWith(".")).map((x) => x.name.replace(/[-_]+/g, " ").toLowerCase()).filter((x) => x.length > 4);
    for (const x of at.texts) { const got = names.find((n) => x.text.toLowerCase().includes(n)); if (got) return `${x.at} names a real project`; }
    return null;
  },
  async R89(at) {
    const systems = [...new Set([...await at.seat.ask((p) => p.databases.map((d) => d.system)), "BreedBase", "TreeScribe"])].filter(Boolean);
    return said(at.texts, new RegExp(`\\b(${systems.join("|")})\\b`, "i"), (x) => /settings|Connect|Sign in|ask=Export/.test(x.at));
  },
  async R90(at) {
    if (!["large", "trouble"].includes(at.program)) return undefined;
    const got = await at.seat.ask((p) => ({ n: p.databases.length, crops: p.databases.some((d) => d.crops.length), traits: p.traits.some((t) => t.inDatabase) }));
    if (got.n < 2 || !got.crops || !got.traits) return `it reads from ${got.n} systems, ${got.crops ? "with" : "without"} plants and ${got.traits ? "with" : "without"} traits`;
    if (!await at.seat.ask((p) => !!p.app?.signedIn)) return null;
    await at.seat.go({ page: "project/images", ask: "Import" });
    await at.me.choose("The field app");
    if (!await at.seat.page.locator('[data-file="app"]').count()) return "no image comes from the field app";
    return null;
  },
};

/** The words of every page, pane and dialog of a program, with its keys, its headings and its commands apart. */
export async function textsOf(seat: Seat, views: To[]): Promise<Said[]> {
  const all: Said[] = [];
  for (const to of views) {
    await seat.go(to);
    if (to.by && !await seat.page.locator("[data-page] .chip.on").count()) continue;
    const at = [to.page, to.by, to.of, to.ask && `ask=${to.ask}`, to.panes].filter(Boolean).join(" ");
    const got = await seat.page.evaluate(() => {
      const of = (x: string) => [...document.querySelectorAll<HTMLElement>(x)].filter((y) => y.getClientRects().length).map((y) => y.innerText.replace(/\s+/g, " ").trim()).filter(Boolean);
      const strip = document.querySelector<HTMLElement>("[data-strip]");
      if (strip) strip.style.display = "none";
      const page = document.querySelector<HTMLElement>("[role=dialog]")?.innerText ?? `${document.querySelector<HTMLElement>("[data-page]")?.innerText ?? ""}\n${[...document.querySelectorAll<HTMLElement>("[data-pane]")].map((x) => x.innerText).join("\n")}`;
      if (strip) strip.style.display = "";
      return { page, keys: of(".layers .give, .key-list li"), heads: of("[data-page] h3, [data-pane] h3").filter((x) => !/\d/.test(x)), acts: [...document.querySelectorAll<HTMLElement>("[data-command]")].map((x) => x.dataset.command ?? "") };
    });
    all.push({ at: `page ${at}`, text: got.page }, ...got.keys.map((text) => ({ at: `key ${at}`, text })), ...got.heads.map((text) => ({ at: `heading ${at}`, text })), ...got.acts.map((text) => ({ at: `command ${at}`, text })));
  }
  return all;
}

/** What each refusal came to in one program: nothing where it cannot happen there. */
export async function refused(seat: Seat, texts: Said[], real: string, only: string[]): Promise<Map<string, Found>> {
  const out = new Map<string, Found>();
  const size = seat.page.viewportSize();
  for (const { id } of REFUSALS) {
    const check = DO[id];
    if (!check || (only.length && !only.includes(id))) continue;
    await seat.page.keyboard.press("Escape"); await seat.page.keyboard.press("Escape");
    await seat.startOver();
    try { out.set(id, await check({ seat, me: person(seat), program: seat.program, texts, real })); } catch (error) { out.set(id, String((error as Error).message).split("\n")[0].slice(0, 160)); }
    if (size) await seat.page.setViewportSize(size);
  }
  return out;
}

/** The refusals another check of the walk answers: the tasks that do what the line asks. */
const BY_TASK: Record<string, number[]> = { R92: [87], R93: [88], R32: [2], R33: [1, 2, 3, 4, 5, 8, 11, 58], R35: [5], R42: [12], R43: [8], R50: [16], R51: [32], R52: [30], R53: [22, 78], R54: [21, 22, 42], R56: [47] };
/** The refusals answered by every line of another kind. */
const BY_KIND: Record<string, string> = { R91: "name", R67: "command", R81: "cell", R86: "command" };
/** How light the background drawn behind the window is, from 0 to 255: that of the window or of its first ancestor, up to the body, whose background is not transparent. */
export const drawnLight = (): number => {
  for (let x = document.querySelector<HTMLElement>("[data-window]"); x; x = x === document.body ? null : x.parentElement) {
    const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(getComputedStyle(x).backgroundColor);
    if (m && Number(m[4] ?? 1) > 0) return (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3;
  }
  return 255;
};
/** One line for each refusal a script can check, over every program it can happen in. */
export function refusals(got: Map<string, Map<string, Found>>, walked: Line[], only: string[]): Line[] {
  const tasks = walked.filter((x) => x.kind === "task");
  return REFUSALS.filter((x) => !only.length || only.includes(x.id)).map(({ id, words: w }): Line => {
    const line = (wrong: string | null, how?: string): Line => ({ kind: "refusal", where: "all", name: `${id} ${w.slice(0, 60)}`, wrong, how });
    const kind = BY_KIND[id];
    if (kind) {
      const own = walked.filter((x) => x.kind === kind);
      const bad = own.filter((x) => x.wrong);
      return line(!own.length ? `its ${kind} lines were not walked` : bad.length ? `${bad.length} of ${own.length} ${kind} lines do not hold` : null, `by every ${kind} line`);
    }
    if (id === "R65") {
      const undone = FEATURES.filter((n) => !tasks.some((x) => x.name.startsWith(`${n} `) && !x.wrong && x.how?.startsWith("done")));
      return line(undone.length ? `${undone.length} of ${FEATURES.length} tasks are done in no program: ${undone.join(", ")}` : null, `each of the ${FEATURES.length} tasks of the feature list, done in a program`);
    }
    const by = BY_TASK[id];
    if (by) {
      const own = tasks.filter((x) => by.some((n) => x.name.startsWith(`${n} `)));
      const bad = own.find((x) => x.wrong);
      return line(bad ? `task ${bad.name} in ${bad.where}: ${bad.wrong}` : own.some((x) => x.how?.startsWith("done")) ? null : "the tasks that show it were not walked", `by task ${by.join(", ")}`);
    }
    const all = [...got].filter(([, x]) => x.get(id) !== undefined && x.has(id));
    const bad = all.find(([, x]) => x.get(id));
    return line(bad ? `${bad[0]}: ${bad[1].get(id)}` : all.length ? null : "nothing checks this line", `in ${all.map(([x]) => x).join(", ")}`);
  });
}
