/** Hold every row page of the large program to the view: with a farm, a crop and a year in view, with a farm alone, with a farm and a crop it does not grow, with three accessions alone, and with one block alone, each page's count is the count worked out here from the program's data by the rule that a thing is in view when it meets every ladder it touches, the crops in view being those selected or of the accessions selected, grown on the farm, a page whose count is none says that none is in this view, and no control of the page besides the view selects a place, a crop or a year. `node walk/inview.ts`. */
import { seasonOf } from "../src/program/dates.ts";
import type { Ref } from "../src/program/index.ts";
import { serve } from "./serve.ts";
import { type Seat, seat } from "./window.ts";

/** The year in view, one the large program has captures in. */
const YEAR = 2025;

/** What the page shows its count by: the rows of its first list, the things its rows are of where a thing has a row for each year, how many of an element it has, or the first number in an element's text. */
type Reader = { rows: true } | { things: true } | { many: string } | { number: string };
const READ: Record<string, Reader> = {
  "home/overview": { many: ".matrix .orchard" }, "home/orchards": { rows: true }, "home/images": { many: ".sets .set" }, "home/traits": { rows: true },
  "home/reference": { rows: true }, "home/capture": { rows: true }, "home/plan": { number: "section.part h3" }, "home/history": { rows: true },
  "annotate/queue": { number: "header.head h1" }, "annotate/subjects": { many: "nav.side-list[aria-label=Subjects] > button.row" }, "annotate/labels": { rows: true }, "training/runs": { rows: true }, "training/models": { rows: true },
  "inference/runs": { rows: true }, "inference/predictions": { rows: true }, "results/traits": { things: true }, "results/selections": { number: ".crop-selections .note-in" }, "results/exports": { rows: true },
};

const served = await serve();
const out: string[] = [];
let bad = 0;
let viewed = 0;
try {
  const s = await seat(served, "large", { version: "3", layout: "A", theme: "dark" }, 1600);
  const d = await s.page.evaluate(() => {
    const { program: p } = window.mockup.app.getState();
    return {
      farms: p.farms, orchards: p.orchards.map((o) => ({ id: o.id, name: o.name, farm: o.farm, crops: o.crops, blocks: o.blocks })), crops: p.crops.map((c) => ({ id: c.id, name: c.name })),
      plants: p.plants.map((x) => ({ id: x.id, orchard: x.orchard, block: x.block, crop: x.crop, accession: x.accession, state: x.state })), accessions: p.accessions.map((a) => ({ id: a.id, crop: a.crop })), samples: p.samples.map((x) => ({ capture: x.capture, collected: x.collected })),
      captures: p.captures.map((c) => ({ id: c.id, orchard: c.orchard, day: c.day, dataset: c.dataset })), maps: p.rasters.filter((r) => r.kind === "Orthomosaic").map((r) => ({ id: r.id, orchard: r.orchard, day: r.day })), datasets: p.datasets.map((x) => x.id),
      subjects: p.subjects.map((x) => ({ id: x.id, crop: x.crop })), traits: p.traits.map((x) => ({ id: x.id, crop: x.crop })), models: p.models.map((x) => ({ id: x.id, subject: x.subject })),
      runs: [...p.runs, ...p.sweeps].map((x) => ({ id: x.id, subject: x.subject })), labelings: p.labelings.map((x) => ({ id: x.id, capture: x.capture, subject: x.subject })), proposals: p.proposals.map((x) => ({ id: x.id, capture: x.capture, subject: x.subject })),
      inferences: p.inferences.map((x) => ({ id: x.id, captures: x.captures, model: x.model })), evaluations: p.evaluations.map((x) => ({ id: x.id, trait: x.trait, year: x.year, orchards: x.orchards })), references: p.references.map((x) => ({ trait: x.trait, on: x.on, plants: x.rows.map((y) => y.plant) })),
      plans: p.capturePlans.map((x) => ({ orchard: x.orchard, traits: x.traits })), selections: p.selections.map((x) => x.plant), exports: p.exports.map((x) => ({ id: x.id, of: x.of, years: x.years, orchards: x.orchards })),
      agentPlans: p.agentPlans.map((a) => a.steps.flatMap((x) => (x.on ? [x.on] : []))), done: p.done.map((x) => x.of ?? null), queue: window.mockup.queue().map((w) => ({ image: w.image, subject: w.subject })),
      years: [...new Set(p.captures.map((c) => c.day.slice(0, 4)))],
    };
  });
  const farm = d.farms[0].id;
  const onFarm = d.orchards.filter((o) => o.farm === farm);
  const crop = onFarm[0]?.crops[0] ?? "";
  const elsewhere = d.crops.find((x) => !onFarm.some((o) => o.crops.includes(x.id)))?.id ?? "";
  const three = d.accessions.filter((a) => a.crop === crop).slice(0, 3).map((a) => a.id);
  const blocked = d.orchards.find((o) => o.blocks > 1);
  if (!blocked) throw new Error("The large program has no orchard of several blocks to hold the pages to");
  const views: { said: string; view: { farms: string[]; blocks: string[]; crops: string[]; accessions: string[]; years: number[] } }[] = [
    { said: `a farm, a crop and ${YEAR}`, view: { farms: [farm], blocks: [], crops: [crop], accessions: [], years: [YEAR] } },
    { said: "a farm and no crop, so its own crops", view: { farms: [farm], blocks: [], crops: [], accessions: [], years: [] } },
    { said: "a farm and a crop it does not grow, so none", view: { farms: [farm], blocks: [], crops: [elsewhere], accessions: [], years: [] } },
    { said: "three accessions of one crop on every farm", view: { farms: [], blocks: [], crops: [], accessions: three, years: [] } },
    { said: "one block of one orchard alone", view: { farms: [], blocks: [`${blocked.id}/2`], crops: [], accessions: [], years: [] } },
  ];
  const sampled = new Map(d.samples.map((x) => [x.capture, Number(x.collected.slice(0, 4))]));
  const yearOfCapture = (c: { id: string; day: string }) => sampled.get(c.id) ?? seasonOf(c.day);
  const names = new Set([...d.farms.map((f) => f.name), ...d.orchards.map((o) => o.name), ...d.crops.map((c) => c.name), ...d.years]);
  for (const { said, view } of views) {
    const yearIn = (y: number) => !view.years.length || view.years.includes(y);
    const placed = d.orchards.filter((o) => (!view.farms.length && !view.blocks.length) || view.farms.includes(o.farm) || view.blocks.some((b) => b.startsWith(`${o.id}/`)));
    const blockIn = (x: { orchard: string; block: number }) => !view.blocks.length || view.farms.includes(d.orchards.find((o) => o.id === x.orchard)?.farm ?? "") || view.blocks.includes(`${x.orchard}/${x.block}`);
    const grown = new Set(placed.flatMap((o) => o.crops));
    const picked = view.crops.length + view.accessions.length > 0;
    const chosen = picked ? [...view.crops, ...d.accessions.filter((a) => view.accessions.includes(a.id)).map((a) => a.crop)] : d.crops.map((x) => x.id);
    const cropIn = new Set(chosen.filter((x) => (!view.farms.length && !view.blocks.length) || grown.has(x)));
    const orchardIn = new Set(placed.filter((o) => !o.crops.length || o.crops.some((x) => cropIn.has(x))).map((o) => o.id));
    const plantIn = new Set(d.plants.filter((x) => orchardIn.has(x.orchard) && blockIn(x) && (!picked || view.crops.includes(x.crop) || (!!x.accession && view.accessions.includes(x.accession)))).map((x) => x.id));
    const captureIn = new Set([...d.captures, ...d.maps].filter((c) => orchardIn.has(c.orchard) && yearIn(yearOfCapture(c))).map((c) => c.id));
    const subjectIn = (id: string) => { const s = d.subjects.find((x) => x.id === id); return !s?.crop || cropIn.has(s.crop); };
    const traitIn = (id: string) => { const t = d.traits.find((x) => x.id === id); return !t || cropIn.has(t.crop); };
    const modelIn = (id: string) => { const m = d.models.find((x) => x.id === id); return !m || subjectIn(m.subject); };
    const refIn = (r: Ref): boolean => {
      switch (r.kind) {
        case "trait": case "result": return traitIn(r.id);
        case "orchard": return orchardIn.has(r.id);
        case "plant": return plantIn.has(r.id);
        case "capture": return captureIn.has(r.id);
        case "image": return captureIn.has(r.id.slice(0, r.id.lastIndexOf("-")));
        case "subject": return subjectIn(r.id);
        case "model": return modelIn(r.id);
        case "run": case "sweep": { const x = d.runs.find((y) => y.id === r.id); return !x || subjectIn(x.subject); }
        case "labeling": case "proposals": { const x = [...d.labelings, ...d.proposals].find((y) => y.id === r.id); return !x || (captureIn.has(x.capture) && subjectIn(x.subject)); }
        case "inference": { const x = d.inferences.find((y) => y.id === r.id); return !x || (x.captures.some((c) => captureIn.has(c)) && modelIn(x.model)); }
        case "dataset": { const own = d.captures.filter((c) => c.dataset === r.id); return !own.length || own.some((c) => captureIn.has(c.id)); }
        case "export": { const x = d.exports.find((y) => y.id === r.id); return !x || exportIn(x); }
        case "evaluation": { const x = d.evaluations.find((y) => y.id === r.id); return !x || (traitIn(x.trait) && yearIn(x.year) && (!x.orchards.length || x.orchards.some((o) => orchardIn.has(o)))); }
        default: return true;
      }
    };
    const exportIn = (x: (typeof d.exports)[number]) => refIn(x.of) && (!x.years.length || x.years.some(yearIn)) && (!x.orchards.length || x.orchards.some((o) => orchardIn.has(o)));
    const expected: Record<string, number> = {
      "home/overview": orchardIn.size,
      "home/orchards": orchardIn.size,
      "home/images": d.datasets.filter((id) => { const own = d.captures.filter((c) => c.dataset === id); return !own.length || own.some((c) => captureIn.has(c.id)); }).length,
      "home/traits": d.traits.filter((t) => cropIn.has(t.crop)).length,
      "home/reference": d.references.filter((x) => traitIn(x.trait) && yearIn(Number(x.on.slice(0, 4))) && x.plants.some((y) => plantIn.has(y))).length,
      "home/capture": d.plans.filter((x) => orchardIn.has(x.orchard) && (!x.traits.length || x.traits.some(traitIn))).length,
      "home/plan": d.agentPlans.filter((on) => !on.length || on.some(refIn)).length,
      "home/history": d.done.filter((of) => !of || refIn(of)).length,
      "annotate/queue": d.queue.filter((w) => refIn({ kind: "image", id: w.image }) && subjectIn(w.subject)).length,
      "annotate/subjects": d.subjects.filter((x) => subjectIn(x.id)).length,
      "annotate/labels": d.labelings.filter((x) => captureIn.has(x.capture) && subjectIn(x.subject)).length,
      "training/runs": d.runs.filter((x) => subjectIn(x.subject)).length,
      "training/models": d.models.filter((x) => subjectIn(x.subject)).length,
      "inference/runs": d.inferences.filter((x) => x.captures.some((c) => captureIn.has(c)) && modelIn(x.model)).length,
      "inference/predictions": d.inferences.filter((x) => x.captures.some((c) => captureIn.has(c)) && modelIn(x.model)).length,
      "results/traits": d.traits.filter((t) => cropIn.has(t.crop)).length,
      "results/selections": d.selections.filter((x) => plantIn.has(x)).length,
      "results/exports": d.exports.filter(exportIn).length,
    };
    const before = out.length;
    viewed += 1;
    for (const [page, read] of Object.entries(READ)) {
      await s.go({ page, ...view });
      await s.page.waitForFunction(() => (document.querySelector("[data-page]")?.textContent ?? "").trim().length > 0);
      await s.settle();
      const shown = await count(s, read);
      const others = await s.page.evaluate((all) => [...document.querySelectorAll<HTMLElement>("[data-page] :is(button.chip, [role=tab], [aria-pressed])")].filter((x) => x.getClientRects().length && all.includes(x.innerText.trim())).map((x) => x.innerText.trim()), [...names]);
      const none = await s.page.locator("[data-page] [data-none-in-view]").count();
      const wrong = [shown !== expected[page] ? `the page counts ${shown}, the view holds ${expected[page]}` : "", !expected[page] && page !== "home/history" && page !== "home/plan" && !none ? "the page does not say none is in this view" : "", expected[page] && none ? "the page says none is in this view" : "", others.length ? `the page also selects ${[...new Set(others)].join(", ")}` : ""].filter(Boolean).join("; ");
      if (wrong) bad += 1;
      out.push(`${wrong ? "fails" : "holds"}  ${said}, ${page}: ${wrong || `${shown}`}`);
    }
    out.push(`inview   ${out.length - before - out.slice(before).filter((x) => x.startsWith("fails")).length} of ${out.length - before} pages hold to ${said} in view`);
  }
  await s.close();
} finally {
  await served.close();
}
console.log(out.join("\n"));
console.log(`inview   ${bad ? `${bad} pages fail` : "every page holds"} over ${viewed} views`);
process.exitCode = bad ? 1 : 0;

/** The count a page shows, by its reader. */
async function count(s: Seat, read: Reader): Promise<number> {
  if ("rows" in read) return Number(await s.page.locator("[data-page] [role=table][aria-rowcount]").first().getAttribute("aria-rowcount").catch(() => null) ?? (await s.page.locator("[data-page] .empty").count() ? 0 : -1));
  if ("things" in read) return (await s.page.locator("[data-page] [role=table] [data-row]").count()) ? new Set((await s.page.locator("[data-page] [role=table] [data-row]").evaluateAll((all) => all.map((x) => x.getAttribute("data-row") ?? ""))).map((x) => x.split("/")[0])).size : (await s.page.locator("[data-page] .empty").count() ? 0 : -1);
  if ("many" in read) return s.page.locator(`[data-page] ${read.many}`).count();
  const text = await s.page.locator(`[data-page] ${read.number}`).allInnerTexts();
  const n = text.map((x) => /([\d,]+) of the/.exec(x) ?? /^([\d,]+) /.exec(x)).find(Boolean);
  if (n) return text.filter((x) => / of the /.test(x)).reduce((k, x) => k + Number(/([\d,]+) of the/.exec(x)?.[1].replace(/,/g, "") ?? 0), 0) || Number(n[1].replace(/,/g, ""));
  return (await s.page.locator("[data-page] .empty").count()) ? 0 : 1;
}
