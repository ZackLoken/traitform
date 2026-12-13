/** A person at the window, as the walk acts. */
import type { Locator } from "@playwright/test";

import type { Seat, To } from "./window.ts";

/** Someone at the window, who clicks, drags, types and reads, and whose actions are counted. A click, a drag, a key and a menu choice are one each, and so is the text typed in one field. */
export interface Person {
  seat: Seat;
  actions: number;
  /** Which of the sheet's numbers the first way that is done here is held to, where it is not the first. */
  most?: number;
  open: (to: To) => Promise<void>;
  /** Give a command by its button, from the thing named by `on` where several stand on the page. */
  give: (name: string, on?: string) => Promise<void>;
  key: (key: string) => Promise<void>;
  /** Draw on the image from one of its own pixels to another, or along several. */
  drag: (...points: [number, number][]) => Promise<void>;
  tap: (at: [number, number], more?: { shift?: boolean }) => Promise<void>;
  type: (field: string, text: string) => Promise<void>;
  /** Choose one of a list, a menu or a dialog by its name. */
  choose: (name: string | RegExp) => Promise<void>;
  /** Click what a selector finds first in sight. */
  click: (selector: string) => Promise<void>;
  /** The one thing a dialog is there to do. */
  finish: () => Promise<void>;
  see: (words: string | RegExp) => Promise<void>;
  holds: (what: string, is: boolean) => void;
}

/** What could not be done or was not there, in words for the walk's line. */
class Stuck extends Error {}

/** A person at the window: what they click, type and press, and what they see. */
export function person(seat: Seat): Person {
  const { page, settle } = seat;
  const first = async (all: Locator, what: string): Promise<Locator> => {
    const n = await all.count();
    for (let i = 0; i < n; i += 1) if (await all.nth(i).isVisible()) return all.nth(i);
    throw new Stuck(`there is no ${what}`);
  };
  const able = async (x: Locator, what: string): Promise<void> => {
    if ((await x.getAttribute("aria-disabled")) === "true") throw new Stuck(`${what} cannot act: ${await x.getAttribute("data-why")}`);
  };
  const place = async ([x, y]: [number, number]): Promise<[number, number]> => page.evaluate(([a, b]) => {
    const el = document.querySelector<HTMLElement>("[data-scale]") as HTMLElement;
    const box = el.getBoundingClientRect();
    return [box.left + Number(el.dataset.left) + a * Number(el.dataset.scale), box.top + Number(el.dataset.top) + b * Number(el.dataset.scale)] as [number, number];
  }, [x, y] as [number, number]);
  const me: Person = {
    seat, actions: 0,
    async open(to) { await seat.go(to); me.actions = 0; },
    async give(name, on) {
      const root = on ? page.locator(on) : page;
      const all = root.locator(`[data-command="${name}"]:visible`);
      if (await all.count()) { const x = all.first(); await able(x, name); await x.click(); } else {
        const more = page.locator('[aria-label="More actions"]');
        if (!(await more.count())) throw new Stuck(`there is no ${name}`);
        await more.click(); me.actions += 1;
        const x = await first(page.locator(".menu .menu-item").filter({ hasText: name }), name);
        await able(x, name); await x.click();
      }
      me.actions += 1;
      await settle();
    },
    async key(key) { await page.keyboard.press(key); me.actions += 1; await settle(); },
    async drag(...points) {
      const at = await Promise.all(points.map(place));
      await page.mouse.move(...at[0]); await page.mouse.down();
      for (const to of at.slice(1)) await page.mouse.move(...to, { steps: 5 });
      await page.mouse.up(); me.actions += 1; await settle();
    },
    async tap(at, more = {}) {
      if (more.shift) await page.keyboard.down("Shift");
      await page.mouse.click(...await place(at));
      if (more.shift) await page.keyboard.up("Shift");
      me.actions += 1; await settle();
    },
    async type(field, text) { const x = await first(page.locator(`:is(input, textarea)[aria-label="${field}"]`), `field ${field}`); await x.fill(text); me.actions += 1; await settle(); },
    async choose(name) {
      const named = { name, exact: typeof name === "string" };
      const root = (await page.locator("[role=menu], [role=dialog]").count()) ? page.locator("[role=menu], [role=dialog]").last() : page;
      for (const role of ["menuitemradio", "menuitem", "radio", "checkbox", "button"] as const) {
        const all = root.getByRole(role, named);
        if (!(await all.count())) continue;
        const x = await first(all, String(name));
        await able(x, String(name)); await x.click(); me.actions += 1; await settle();
        return;
      }
      throw new Stuck(`there is no ${name} to choose`);
    },
    async click(selector) { const x = await first(page.locator(selector), selector); await able(x, selector); await x.click(); me.actions += 1; await settle(); },
    async finish() { const x = page.locator("[data-form] [data-main]"); await able(x, "the dialog"); await x.click(); me.actions += 1; await settle(); },
    async see(words) {
      const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
      if (typeof words === "string" ? !text.includes(words) : !words.test(text)) throw new Stuck(`the page does not say ${words}`);
    },
    holds(what, is) { if (!is) throw new Stuck(what); },
  };
  return me;
}
