import type { Locator, Page } from "@playwright/test";

export interface Found {
  text: string;
  box: [number, number, number, number];
}

/** Someone at the screen. Each click, drag, key and choice counts one; typed text counts one for
 *  its field. What only reads the screen counts nothing. */
export class Person {
  actions = 0;
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  button = (name: string | RegExp): Locator =>
    this.page.getByRole("button", { name, exact: typeof name === "string" });

  private async done(): Promise<void> {
    this.actions++;
    await this.page.waitForTimeout(80);
  }

  async click(what: Locator): Promise<void> {
    await what.first().click();
    await this.done();
  }

  async press(key: string): Promise<void> {
    await this.page.keyboard.press(key);
    await this.done();
  }

  async choose(what: Locator, index: number): Promise<void> {
    await what.selectOption({ index });
    await this.done();
  }

  async type(what: Locator, text: string): Promise<void> {
    await what.fill(text);
    await this.done();
  }

  async drag(from: [number, number], to: [number, number]): Promise<void> {
    const { mouse } = this.page;
    await mouse.move(...from);
    await mouse.down();
    await mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
    await mouse.move(...to, { steps: 4 });
    await mouse.up();
    await this.done();
  }

  async clickAt(at: [number, number]): Promise<void> {
    await this.page.mouse.click(...at);
    await this.done();
  }

  /** Count what `act` takes. */
  async counted(act: () => Promise<void>): Promise<number> {
    const before = this.actions;
    await act();
    return this.actions - before;
  }

  /* What the person sees */

  canvas = (): Locator => this.page.getByRole("application");
  pane = (name: string): Locator => this.page.getByRole("region", { name, exact: true });
  details = (): Locator => this.pane("Details");
  list = (name: "Rests on" | "Used in"): Locator =>
    this.details().getByRole("region", { name, exact: true });
  layers = (): Locator => this.pane("Layers");
  tree = (name: string | RegExp): Locator => this.page.getByRole("treeitem", { name });

  /** The shapes in view, as the canvas tells a reader of the screen. */
  async shapes(): Promise<Found[]> {
    return this.page.locator("#shapes-on-photo li").evaluateAll((all) =>
      all.map((li) => ({
        text: li.textContent ?? "",
        box: ((li as HTMLElement).dataset.box ?? "").split(",").map(Number) as Found["box"],
      })),
    );
  }

  /** The shape in hand, as the canvas tells it. */
  inHand = async (): Promise<string> =>
    (await this.page.locator("#shapes-on-photo li[aria-current]").textContent()) ?? "";

  view = async (): Promise<string> => (await this.canvas().getAttribute("data-view")) ?? "";

  /** Where a point of the photo stands on the screen. */
  async onScreen(x: number, y: number): Promise<[number, number]> {
    const at = await this.canvas().boundingBox();
    const view = (await this.view()).split(",").map(Number);
    if (!at || view.length !== 3) throw new Error("No photo is open");
    return [at.x + view[0] + x * view[2], at.y + view[1] + y * view[2]];
  }

  /** The check box of a layer, by its name and what follows it. */
  layer = (name: string | RegExp): Locator =>
    this.layers().getByRole("checkbox", { name, exact: typeof name === "string" });

  layerCount = async (name: string | RegExp): Promise<number> =>
    Number(
      await this.layers()
        .locator(".row", { has: this.page.getByRole("checkbox", { name, exact: true }) })
        .locator(".row-count")
        .first()
        .innerText(),
    );

  /** The item in hand on the strip, and how many there are. */
  async item(): Promise<[number, number]> {
    const text = await this.page.locator(".strip-item").innerText();
    const [a, b] = text.match(/\d+/g)?.map(Number) ?? [];
    return b === undefined ? [0, a] : [a, b];
  }

  /** The name of the value a digit gives. */
  async valueName(digit: number): Promise<string> {
    const option = this.page.locator("#next-value option").nth(digit - 1);
    return (await option.innerText()).replace(/^\d\s+/, "");
  }

  /** Which photo of the project is open. */
  photo = async (): Promise<number> =>
    Number((await this.page.locator(".foot").innerText()).match(/Photo (\d+) of/)?.[1]);

  /** Open the photo at a place in the project's order, uncounted. */
  async openPhoto(place: number): Promise<void> {
    const before = this.actions;
    if ((await this.canvas().count()) === 0)
      await this.page
        .getByRole("table", { name: "Photos" })
        .locator("[data-thing=photo]")
        .first()
        .click();
    await this.page.locator(".foot").waitFor();
    for (let now = await this.photo(); now !== place; now = await this.photo()) {
      await this.page.keyboard.press(now > place ? "ArrowLeft" : "ArrowRight");
      await this.page.waitForTimeout(60);
    }
    await this.page.waitForTimeout(700);
    this.actions = before;
  }

  /** Open a photo whose labels a person has made or ruled on, with one set of proposals over
   *  them, and take in hand a box that a model found. */
  async openRestingPhoto(): Promise<void> {
    const before = this.actions;
    await this.openPhoto(7);
    await this.press("ArrowDown");
    await this.press("ArrowDown");
    await this.page.waitForTimeout(400);
    this.actions = before;
  }
}

/** Fail with the sentence that should have held. */
export function must(holds: unknown, sentence: string): asserts holds {
  if (!holds) throw new Error(`not so: ${sentence}`);
}
