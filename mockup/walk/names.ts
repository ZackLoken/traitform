import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { parse } from "yaml";

import { DESIGN } from "../vite.config.ts";
import { dialogs, type Line, views } from "./checks.ts";
import { type Shown, sourceTexts } from "./source.ts";
import type { Program } from "../src/program/index.ts";
import type { Seat } from "./window.ts";

/** Every text the application can show, held to the one name of each thing by the design's own check. */

const LOCAL = join(import.meta.dirname, "..", "local");
const SHOWN = join(LOCAL, "shown.json");
const RULES = join(DESIGN, "questions", "names.yaml");
const CHECK = join(DESIGN, "questions", "words.py");

/** Every line a person can read or hear on the page as it stands, with its tips and the reasons its commands are off. Each item of a row or a grid is a line of its own, as it stands apart on the screen, and words the style puts before an element stand in its line. */
function textsHere(): string[] {
  const strip = document.querySelector<HTMLElement>("[data-strip]");
  const out: string[] = [];
  const apart: Text[] = [];
  for (const box of document.body.querySelectorAll<HTMLElement>("*")) {
    if (!/flex|grid/.test(getComputedStyle(box).display)) continue;
    for (const one of [...box.children].slice(1)) { const tab = document.createTextNode("\t"); box.insertBefore(tab, one); apart.push(tab); }
  }
  for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
    const before = /^"(.*)"$/.exec(getComputedStyle(el, "::before").content)?.[1];
    if (before) { const said = document.createTextNode(before); el.prepend(said); apart.push(said); }
  }
  for (const one of document.body.querySelectorAll("tspan + tspan")) { const tab = document.createTextNode("\t"); one.before(tab); apart.push(tab); }
  for (const root of document.querySelectorAll<HTMLElement>("body > *")) {
    if (root.getClientRects().length || root.matches("[role=dialog], [role=menu]")) out.push(...root.innerText.split(/[\n\t]/));
  }
  for (const tab of apart) tab.remove();
  for (const el of document.querySelectorAll("svg text, svg title")) if (!strip?.contains(el)) { const lines = [...el.querySelectorAll("tspan")].map((x) => x.textContent ?? ""); out.push(lines.length ? lines.join(" ") : (el.textContent ?? "")); }
  for (const el of document.querySelectorAll("[aria-label], [placeholder], [title], [data-tip], [data-why]")) for (const x of ["aria-label", "placeholder", "title", "data-tip", "data-why"]) out.push(...(el.getAttribute(x) ?? "").split(/\s{2,}/));
  const key = /^(((Ctrl|Alt|Shift)\+)*([A-Z]\d*|Space|Enter|Delete|Esc|Up|Down|Left|Right))$/;
  return [...new Set(out.map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => /[A-Za-z]/.test(x) && !key.test(x)))];
}

/** The names a program's people gave its things, which no list of words can hold. Sentences they wrote are held to the names like any other text. */
const writtenIn = (p: Program): string[] => [
  ...p.references, ...p.datasets, ...p.files, ...p.views, ...p.cameras, ...p.people, ...p.farms, ...p.orchards, ...p.accessions, ...p.crops, ...p.traits, ...p.subjects, ...p.subjects.flatMap((s) => s.values), ...p.subjects.map((s) => ({ name: `${p.crops.find((c) => c.id === s.crop)?.name} ${s.name.toLowerCase()}` })),
].map((x) => x.name).concat([p.institution?.name ?? ""], p.families.flatMap((x) => [x.seed, x.pollen ?? ""]), p.accessions.flatMap((x) => x.renamed?.from ?? []), p.subjects.flatMap((s) => s.values.flatMap((v) => v.renamed?.from ?? [])));

/** Put every text one program shows into `all`, each with the page it was first seen on, and what its people named into `own`. */
export async function gather(seat: Seat, all: Map<string, string>, own: Set<string>): Promise<Line[]> {
  for (const x of await seat.ask(writtenIn)) if (x) own.add(x);
  const opened = new Set<string>();
  const read = async (where: string) => { for (const x of await seat.page.evaluate(textsHere)) if (!all.has(x)) all.set(x, `${seat.program} ${where}`); };
  for (const to of [...await views(seat), ...await dialogs(seat)]) {
    const where = [to.page, to.ask, to.by, to.of, to.panes].filter(Boolean).join(" ");
    await seat.go(to);
    await read(where);
    if (to.ask === "Import") for (const file of await seat.page.locator("[role=dialog] [data-file]").all()) { await file.click(); await seat.settle(); await read(where); }
    if (to.ask) continue;
    for (const menu of await seat.page.locator("[aria-haspopup]").all()) {
      const label = `${await menu.getAttribute("aria-label", { timeout: 2000 }).catch(() => null)} on ${to.page}`;
      if (opened.has(label) || !await menu.isVisible()) continue;
      opened.add(label);
      await menu.click();
      await seat.settle();
      await read(where);
      await seat.page.keyboard.press("Escape");
      await seat.settle();
    }
  }
  return [];
}

/** The names of the programs' own things: people, places, crops, traits, what is labeled and its classes, with what a definition says. */
function ownNames(listed: Set<string>, written: Set<string>, flags: string): RegExp[] {
  const out = new Set<string>(written);
  const take = (x: unknown): void => {
    if (typeof x === "string") out.add(x);
    else if (Array.isArray(x)) x.forEach(take);
    else if (x && typeof x === "object") for (const [key, y] of Object.entries(x)) if (!/^(id|crop|kind|lies|scene|how|file|label|subject|value|of|means|steps)$/.test(key)) take(y);
  };
  take(JSON.parse(readFileSync(join(LOCAL, "names.json"), "utf8")));
  const plain = (x: string) => (x.toLowerCase().match(/[a-z]+/g) ?? []).every((w) => listed.has(w));
  const quote = (all: string[]) => all.sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]]/g, String.raw`\$&`)).join("|");
  const named = [...out].filter((x) => /[A-Za-z]{2}/.test(x));
  return [new RegExp(`(?<![A-Za-z])(${quote(named.filter((x) => !plain(x)))})(?:s)?(?![A-Za-z])`, flags), new RegExp(`(?<=, )(${quote(named.filter(plain))})(?![A-Za-z])`, "g")];
}

const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const DATE = new RegExp(String.raw`\b${MONTH} \d{1,2}(?:, \d{4})?\b|\b${MONTH} \d{4}\b|\b\d{4}-\d\d-\d\d\b`, "g");

/** Write down every text with the programs' own names, days and counts taken out, and hold it to the names the design has settled. */
export function named(all: Map<string, string>, written: Set<string>): Line[] {
  const listed = new Set<string>(parse(readFileSync(RULES, "utf8")).words);
  /** On a page a name may stand in lower case inside a sentence; in the source it stands only as written. */
  const masks = (flags: string) => { const [own, plainly] = ownNames(listed, written, flags); return (x: string) => x.replace(own, "{name}").replace(plainly, "{name}"); };
  const [onPage, inSource] = [masks("gi"), masks("g")];
  const bare = (x: string, mask: (x: string) => string) => mask(x.replace(/[\w-]+\.(?:jpe?g|png|csv|json|pt|gpkg|txt|md|docx|zip|tif|laz|example\.org)\b/gi, "{name}").replace(DATE, "{date}").replace(/#[0-9a-f]{3,8}\b/gi, "{n}").replace(/\b[A-Z]{1,2}\d{2,}[a-z]?\b/g, "{name}")).replace(/\d+(?:,\d{3})*(?:\.\d+)?/g, "{n}");
  const seen = [...all.keys()].join("\n");
  /** A whole text of the source is always held; a piece of one, which starts in lower case or holds a value, only where no page showed a line that holds each of its parts. */
  const reached = (x: string) => { if (!/^[a-z]|\{n\}/.test(x)) return false; const parts = x.split("{n}").map((y) => y.trim()).filter(Boolean); return parts.length > 0 && parts.every((y) => seen.includes(y)); };
  const shown: Shown[] = [...[...all].map(([x, where]): Shown => [bare(x, onPage), where]), ...sourceTexts().filter(([x]) => !reached(x)).map(([x, where]): Shown => [bare(x, inSource), where])];
  writeFileSync(SHOWN, JSON.stringify(shown, null, 1));
  const got = spawnSync("python", [CHECK, RULES, SHOWN], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
  if (got.error) throw got.error;
  const said = `${got.stdout}${got.stderr}`.trim();
  console.log(said);
  return [{ kind: "name", where: "all", name: "one name for each thing", wrong: got.status === 0 ? null : (said.split("\n").pop() ?? "") }];
}
