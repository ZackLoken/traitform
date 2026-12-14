/** A window over a program, as the walk opens it. */
import type { Page } from "@playwright/test";

import type { Program } from "../src/program/index.ts";
import type { Carrier } from "../src/states/cells.ts";
import type { Served } from "./serve.ts";

export type To = { page: string } & Record<string, string | string[] | number[] | undefined>;
export interface Setting { version: string; layout: string; theme: string }

/** One window of the application on one program, moved about by its address. */
export interface Seat {
  page: Page;
  program: string;
  /** What the console called an error since it was last emptied. */
  errors: string[];
  settle: () => Promise<void>;
  /** Put the program back as it was made, with nothing done in it. */
  startOver: () => Promise<void>;
  /** Open an address as a link from outside would, without building the program again. */
  go: (to: To) => Promise<void>;
  at: () => Promise<string>;
  carriers: () => Promise<Record<string, Carrier | null>>;
  /** Read something off the program in memory. */
  ask: <T>(read: (p: Program) => T) => Promise<T>;
  close: () => Promise<void>;
}

/** A window over a program, at a width, with what it says and where it is. */
export async function seat(served: Served, program: string, set: Setting, wide: number): Promise<Seat> {
  const context = await served.open(wide);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await page.goto(`${served.url}?version=${set.version}&layout=${set.layout}&theme=${set.theme}&program=${program}`);
  await page.waitForSelector("[data-page]");
  const settle = async () => { await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))); };
  const go = async (to: To): Promise<void> => {
      await page.evaluate((more) => {
        const now = new URLSearchParams(location.search);
        const q = new URLSearchParams();
        for (const key of ["version", "layout", "theme", "program"]) q.set(key, now.get(key) ?? "");
        for (const [key, x] of Object.entries(more)) if (x !== undefined && String(x) !== "") q.set(key, String(x));
        history.pushState({ depth: 0 }, "", `?${q}`);
        dispatchEvent(new PopStateEvent("popstate", { state: { depth: 0 } }));
      }, to);
      await settle();
  };
  return {
    page, program, errors, settle, go,
    async startOver() { await go({ page: "home/overview" }); await page.evaluate(() => window.mockup.startOver()); await settle(); if (program !== "first") await go({ page: "home/history" }); },
    at: () => page.evaluate(() => document.querySelector<HTMLElement>("[data-page]")?.dataset.page ?? ""),
    carriers: () => page.evaluate(() => window.mockup.carriers()),
    ask: <T>(read: (p: Program) => T) => page.evaluate(`(${read.toString()})(window.mockup.app.getState().program)`) as Promise<T>,
    close: () => context.close(),
  };
}
