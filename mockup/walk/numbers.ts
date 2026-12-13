import type { Line } from "./checks.ts";
import { person } from "./person.ts";
import type { Seat } from "./window.ts";

/** A number or a date that stands on two pages is the same on both, read off the pages themselves. */

const text = (seat: Seat, of = "[data-page]"): Promise<string> => seat.page.evaluate((x) => [...document.querySelectorAll<HTMLElement>(x)].map((y) => y.innerText).join("\n"), of);
/** The line after a name in some words. */
const after = (words: string, name: string): string | undefined => { const all = words.split("\n").map((x) => x.trim()).filter(Boolean); const i = all.indexOf(name); return i < 0 ? undefined : all[i + 1]; };
/** Words with their spaces made one. */
const plain = (x: string | undefined): string => (x ?? "nothing").replace(/\s+/g, " ").trim();

/** The numbers a page shows, held to what the program holds. */
export async function numbers(seat: Seat): Promise<Line[]> {
  const out: Line[] = [];
  const line = (name: string, wrong: string[]) => out.push({ kind: "number", where: seat.program, name, wrong: wrong.length ? `${wrong.slice(0, 3).join("; ")}${wrong.length > 3 ? `; and ${wrong.length - 3} more` : ""}` : null });

  const runs = await seat.ask((p) => p.runs.map((r) => r.id));
  const epochs: string[] = [];
  let read = 0;
  for (const of of runs) {
    await seat.go({ page: "training/run", of });
    const words = await text(seat);
    const all = [...words.matchAll(/Epoch \d+ of (\d+)/g)].map((x) => x[1]).concat([...words.matchAll(/(?:^|\n)Epochs\s*\n\s*(\d+)/g)].map((x) => x[1]));
    read += all.length > 1 ? 1 : 0;
    if (new Set(all).size > 1) epochs.push(`${of} says ${[...new Set(all)].join(" and ")}`);
  }
  if (read) line("the epochs of a run", epochs);

  if (await seat.ask((p) => p.proposals.length + p.flags.length > 0)) {
    await seat.go({ page: "annotate/queue" });
    const badge = plain((await seat.page.locator(".thin nav button:has-text('Review queue')").innerText()).replace("Review queue", "")).replace(",", "");
    const head = /([0-9,]+) images?[,:]/.exec(await text(seat))?.[1].replace(",", "");
    line("the images that wait for review", badge === head ? [] : [`the row says ${badge} and the page ${head}`]);
  }

  const on = await seat.page.evaluate(() => {
    const { program: p } = window.mockup.app.getState();
    const some = [...p.proposals.filter((q) => !q.removed).map((q) => ({ of: `${q.capture}-${q.images[0] + 1}`, subject: q.subject })), ...p.labelings.map((l) => ({ of: `${l.capture}-${l.images[0] + 1}`, subject: l.subject })), ...p.captures.filter((c) => c.scene !== "aerial").map((c) => ({ of: `${c.id}-1`, subject: undefined }))];
    return some.filter((x, i) => p.datasets.find((d) => d.id === p.captures.find((c) => x.of.startsWith(`${c.id}-`))?.dataset)?.state === "here" && some.findIndex((y) => y.of === x.of && y.subject === x.subject) === i);
  });
  const sums: string[] = [];
  let summed = 0;
  for (const to of on) {
    await seat.go({ page: "annotate/image", ...to });
    const got = await seat.page.evaluate(() => {
      const items = /([0-9,]+) items?/.exec(document.querySelector<HTMLElement>("[data-strip-foot]")?.innerText ?? "")?.[1];
      const rows = [...document.querySelectorAll<HTMLElement>(".layers .row.deep")].flatMap((x) => { const n = x.querySelector<HTMLElement>(".n"); if (!n) return []; return [n.innerText.trim() || (/([\d,]+) predictions?/.exec(x.innerText)?.[1] ?? "")]; });
      return items && !window.mockup.front()?.whole ? { items: Number(items.replace(",", "")), sum: rows.reduce((n, x) => n + Number(/(\d+)(?: rejected| not reviewed)?$/.exec(x.replace(",", ""))?.[1] ?? 0), 0), rows } : null;
    });
    if (!got) continue;
    summed += 1;
    if (got.items !== got.sum) sums.push(`${to.of} has ${got.items} items and its layers ${got.rows.join(", ")}`);
  }
  if (summed) line("the items of an image and what its layers hold", sums);

  const captures = await seat.ask((p) => p.captures.filter((c) => p.datasets.find((d) => d.id === c.dataset)?.state === "here" && c.scene !== "aerial").map((c) => c.id));
  const days: string[] = [];
  for (const id of captures) {
    await seat.go({ page: "annotate/image", of: `${id}-1` });
    const shown = plain(await seat.page.locator(".film-col button").first().innerText());
    await seat.go({ page: "project/images", by: "image", of: id });
    const list = plain(await seat.page.locator("[data-page] .gallery [data-row]").first().innerText());
    if (!list.includes(shown.replace(/, \d{4}$/, ""))) days.push(`${id} is of ${shown} on the canvas, and Images says ${list.slice(0, 40)}`);
  }
  if (captures.length) line("the date of a visit", days);

  /** What a plant has for a trait on its own page, in Results and on the map. */
  let compared = 0;
  const same = async (trait: string, name: string, year: number, plant: string): Promise<string | null> => {
    await seat.go({ page: "results/trait", of: trait, by: "plant", at: plant, years: [year] });
    const there = await seat.page.evaluate((x) => { const row = document.querySelector<HTMLElement>(`[data-page] .table [data-row="${x}"]`); const heads = [...document.querySelectorAll<HTMLElement>("[data-page] .table [role=columnheader]")].map((y) => y.innerText.trim()); const i = heads.findIndex((y) => /^(Value|Middle|\d{4})$/.test(y)); return row && i >= 0 ? row.querySelectorAll<HTMLElement>("[role=cell]")[i].innerText : null; }, plant);
    if (there === null) return null;
    await seat.go({ page: "project/plant", of: plant });
    const own = await seat.page.evaluate(([x, y]) => { const heads = [...document.querySelectorAll<HTMLElement>("[data-page] .values [role=columnheader]")].map((z) => z.innerText.trim()); const i = heads.indexOf(y); const row = [...document.querySelectorAll<HTMLElement>("[data-page] .values [data-row]")].find((z) => z.dataset.row === x); return row && i >= 0 ? row.querySelectorAll<HTMLElement>("[role=cell]")[i].innerText.split("\n")[0] : null; }, [trait, String(year)]);
    const orchard = await seat.page.evaluate((x) => window.mockup.app.getState().program.plants.find((z) => z.id === x)?.orchard, plant);
    await seat.go({ page: "project/orchard", of: orchard, by: `trait:${trait}`, at: plant, years: [year] });
    const map = after(await text(seat, "[data-panel]"), "Shown");
    const all = [["Results", there], ["its page", own], ["the map", map]].filter(([, x]) => x !== null && x !== undefined).map(([a, b]) => [a, plain(b as string).replace(/,? ?(±|\().*$/, "").replace(/[^0-9A-Za-z.%-]+/g, " ").trim()]);
    if (all.length > 1) compared += 1;
    return new Set(all.map(([, x]) => x)).size > 1 ? `${name} of ${plant}: ${all.map(([a, b]) => `${a} ${b}`).join(", ")}` : null;
  };
  const some = await seat.page.evaluate(() => {
    const p = window.mockup.app.getState().program;
    return [...new Map(p.traits.map((t) => [t.kind, t])).values()].flatMap((t) => [2026, 2025, 2024].flatMap((year) => window.mockup.valued(t.id, year).slice(0, 2).map((plant) => ({ trait: t.id, name: t.name, year, plant }))).slice(0, 2));
  });
  const values: string[] = [];
  for (const x of some) { const wrong = await same(x.trait, x.name, x.year, x.plant); if (wrong) values.push(wrong); }
  if (some.length) line("the value of a plant, in Results, on its page and on the map", compared * 2 >= some.length ? values : [`${compared} of ${some.length} could be compared`]);

  const height = await seat.page.evaluate(() => {
    const p = window.mockup.app.getState().program;
    for (const t of p.traits.filter((x) => x.kind === "height or volume" && x.unit === "m")) for (const r of p.rasters.filter((x) => x.kind === "Point cloud" && x.here)) {
      const year = Number(r.day.slice(0, 4));
      const plant = window.mockup.valued(t.id, year).find((x) => p.plants.find((y) => y.id === x)?.orchard === r.orchard);
      if (plant) return { trait: t.id, name: t.name, year, plant, cloud: r.id };
    }
    return null;
  });
  if (height) {
    const me = person(seat);
    await me.open({ page: "annotate/cloud", of: height.cloud, at: height.plant });
    const grip = await seat.page.locator("[data-grip=top]").boundingBox();
    if (grip) {
      const [x, y] = [grip.x + grip.width / 2, grip.y + grip.height / 2];
      await seat.page.mouse.move(x, y); await seat.page.mouse.down(); await seat.page.mouse.move(x, y + 30, { steps: 5 }); await seat.page.mouse.up(); await seat.settle();
      await me.give("Accept");
      const wrong = await same(height.trait, height.name, height.year, height.plant);
      line("the height of a plant, once a person moved its top", wrong ? [wrong] : []);
    }
  }
  return out;
}
