import { type Line, views } from "./checks.ts";
import { person } from "./person.ts";
import type { Seat } from "./window.ts";

/** One thing of every kind a person can take out is taken out, every page still stands without it, and Undo puts all of it back. */

/** How many things each list of the program holds. */
const sizes = (seat: Seat): Promise<string> => seat.page.evaluate(() => Object.entries(window.mockup.app.getState().program).flatMap(([k, y]) => (Array.isArray(y) && k !== "done" && k !== "past" ? [`${k} ${y.length}`] : [])).join(", "));

/** What happens when a thing a page shows is taken away: each page says it is gone and leads on. */
export async function gone(seat: Seat): Promise<Line[]> {
  const out: Line[] = [];
  const me = person(seat);
  await seat.startOver();
  const pages = await views(seat);
  const things = await seat.ask((p) => {
    const l = p.labelings[0];
    const c = p.captures.find((x) => x.id === l?.capture);
    const all: [string, string | undefined][] = [
      ["orchard", c?.orchard], ["dataset", c?.dataset], ["capture", c?.id], ["subject", l?.subject], ["trait", p.traits[0]?.id], ["labeling", l?.id], ["model", p.models.find((m) => !m.inUse)?.id ?? p.models[0]?.id], ["run", p.runs.find((r) => r.state !== "running")?.id],
      ["raster", p.rasters[0]?.id], ["reference", p.references[0]?.id], ["plan", p.capturePlans[0]?.id], ["export", p.exports[0]?.id], ["file", p.files[0]?.id], ["evaluation", p.evaluations[0]?.id], ["instruction", p.instructions[0]?.id],
    ];
    return all.filter((x): x is [string, string] => !!x[1]);
  });
  for (const [kind, id] of things) {
    if (!await seat.page.locator("[data-window]").count()) { await seat.page.reload(); await seat.settle(); }
    await seat.startOver();
    const line = (wrong: string | null) => out.push({ kind: "gone", where: seat.program, name: `one ${kind} removed`, wrong });
    const before = await sizes(seat);
    await seat.go({ page: "project/history", ask: "Remove", about: `${kind}:${id}` });
    const box = seat.page.locator("[role=dialog]");
    if (!await box.count()) { line("no dialog asks for it"); continue; }
    const main = box.locator(".main").last();
    if (await main.getAttribute("aria-disabled") === "true") {
      const says = (await box.innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
      line(says.length > 3 ? null : `it cannot be removed and does not say why: ${says.join(" / ")}`);
      await seat.page.keyboard.press("Escape");
      continue;
    }
    await main.click();
    await seat.settle();
    if (await sizes(seat) === before) { line("nothing was removed"); await seat.page.keyboard.press("Escape"); continue; }
    seat.errors.length = 0;
    const bad: string[] = [];
    for (const to of pages) {
      await seat.go(to);
      if (seat.errors.length) bad.push(`${to.page}${to.of ? ` of ${to.of}` : ""}: ${seat.errors.splice(0)[0].slice(0, 90)}`);
      if (!await seat.page.locator("[data-page]").count()) break;
    }
    await me.key("Control+z");
    if (await sizes(seat) !== before) bad.push("Undo does not put all of it back");
    line(bad.length ? `${bad.slice(0, 3).join("; ")}${bad.length > 3 ? `; and ${bad.length - 3} more` : ""}` : null);
  }
  return out;
}
