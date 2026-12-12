import { mkdirSync } from "node:fs";

import { type Browser, chromium, type Page } from "@playwright/test";
import { createServer } from "vite";

import { LINES, type Line } from "./lines.ts";
import { Person } from "./person.ts";
import { TASKS } from "./tasks.ts";

/** Goes through the mockup in Edge as a person would, for one pairing of the switches:
 *  `npm run walk -- <who> <layout> <project> <ground>`. It writes the window's screenshots, then
 *  prints each task with its actions and each line of `refusals.md` it can assert, and fails if
 *  any does not hold. */

const [who = "1", layout = "a", project = "states", ground = "light"] = process.argv.slice(2);
/** The three sizes the order names. */
const SIZES = [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
] as const;
const SHOTS = "local/shots";
const ADDRESS = `http://127.0.0.1:4180/?who=${who}&layout=${layout}&ground=${ground}&project=${project}`;

const wrong: string[] = [];

/** A window of its own with nothing kept from another, at the pairing's address. */
async function open(browser: Browser, width: number, height: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => wrong.push(`An error on the page: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && wrong.push(`On the console: ${m.text()}`));
  await page.goto(ADDRESS);
  await page.getByRole("tree", { name: "Project" }).waitFor();
  return page;
}

async function shots(browser: Browser): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  for (const [width, height] of SIZES) {
    const page = await open(browser, width, height);
    const person = new Person(page);
    const at = `${who}-${layout}-${project}-${ground}-${width}`;
    await person.openRestingPhoto();
    await page.screenshot({ path: `${SHOTS}/rest-${at}.png` });
    await person.click(page.getByRole("tab", { name: "Train" }));
    await person.click(person.button("New run"));
    await page.mouse.move(width / 2, 4);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/new-run-${at}.png` });
    await page.context().close();
  }
}

/** Why a line did not hold, or null when it did. */
async function attempt(browser: Browser, line: Line, width: number, height: number) {
  const page = await open(browser, width, height);
  try {
    await line.holds(new Person(page));
    return null;
  } catch (e) {
    return (e as Error).message.split("\n").slice(0, 3).join(" ");
  } finally {
    await page.context().close();
  }
}

const row = (cells: (string | number)[], widths: number[]) =>
  cells.map((x, i) => String(x).padEnd(widths[i])).join("  ");

async function main(): Promise<void> {
  const server = await createServer({ logLevel: "error" });
  await server.listen();
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    await shots(browser);

    const columns = [5, 46, 16, 8, 5];
    console.log(row(["Task", "", "Project", "Actions", "Most"], columns));
    for (const task of TASKS.filter((t) => t.projects.includes(project))) {
      const page = await open(browser, 1600, 900);
      const person = new Person(page);
      let said = "done";
      let actions: number | string = "";
      try {
        actions = await task.does(person);
        if (actions > task.most) said = "TOO MANY";
      } catch (e) {
        said = `NOT DONE: ${(e as Error).message.split("\n").slice(0, 3).join(" ")}`;
      }
      if (said !== "done") wrong.push(`Task ${task.number}, ${task.name}: ${said}`);
      console.log(row([task.number, task.name, project, actions, task.most], columns), said);
      await page.context().close();
    }

    console.log("");
    for (const line of LINES.filter((x) => x.projects?.includes(project) ?? true)) {
      const sizes = line.everyWidth ? SIZES : [SIZES[1]];
      const failed: string[] = [];
      for (const [width, height] of sizes) {
        const why = await attempt(browser, line, width, height);
        if (why) failed.push(`at ${width}: ${why}`);
      }
      if (failed.length) wrong.push(`${line.id}, ${line.name}: ${failed.join("; ")}`);
      console.log(
        line.id.padEnd(6),
        line.name.padEnd(72),
        failed.length ? failed.join("; ") : "holds",
      );
    }
  } finally {
    await browser.close();
    await server.close();
  }
  console.log(
    wrong.length ? `\n${wrong.length} wrong:\n${wrong.join("\n")}` : "\nEverything holds.",
  );
  process.exitCode = wrong.length ? 1 : 0;
}

await main();
