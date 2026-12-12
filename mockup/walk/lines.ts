import type { Locator } from "@playwright/test";

import { must, type Person } from "./person.ts";
import { startRun } from "./tasks.ts";

/** What must hold: the lines of `refusals.md` that the drawn part of the mockup can show, by
 *  their names there, and those of the design sheet's "How the parts connect", named L. */
export interface Line {
  id: string;
  name: string;
  /** Whether it is asserted at every width, and not at 1600 alone. */
  everyWidth?: boolean;
  /** The project types it concerns; all of them when not given. */
  projects?: string[];
  holds: (p: Person) => Promise<void>;
}

/** The texts of a place that are wider than the room they are given. */
const cutIn = (where: Locator): Promise<string[]> =>
  where.evaluateAll((roots) =>
    roots
      .flatMap((root) => [...root.querySelectorAll<HTMLElement>("*")])
      .filter((el) => {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
        const hides = getComputedStyle(el).overflowX !== "visible";
        return own && hides && el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1;
      })
      .map((el) => el.textContent ?? ""),
  );

/** Whether every part of a row stands within it, side by side on one line. */
const oneRow = (row: Locator): Promise<boolean> =>
  row.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const inside = [...el.querySelectorAll("button, select, label")].every((x) => {
      const b = x.getBoundingClientRect();
      return b.left >= r.left - 1 && b.right <= r.right + 1 && b.bottom <= r.bottom + 1;
    });
    return inside && el.scrollWidth <= el.clientWidth + 1;
  });

/** Whether a shape stands where it should, to within the pixel a pointer can aim at. */
const near = (box: number[], should: number[]): boolean =>
  box.length === 4 && box.every((n, i) => Math.abs(n - should[i]) <= 8);

const TABS = ["Project", "Label", "Train", "Run a model", "Results"];

/** Step to the first item whose words hold `text`. */
async function stepTo(p: Person, text: string): Promise<void> {
  for (let i = 0; i < 120; i++) {
    await p.press("ArrowDown");
    if ((await p.inHand()).includes(text)) return;
  }
  throw new Error(`no item says ${text}`);
}

export const LINES: Line[] = [
  {
    id: "R1",
    name: "The commands take one row, and so does the review strip",
    everyWidth: true,
    holds: async (p) => {
      await p.openRestingPhoto();
      for (const tab of TABS) {
        await p.click(p.page.getByRole("tab", { name: tab, exact: true }));
        const row = p.page.getByRole("toolbar", { name: "Commands of this tab" });
        must(await oneRow(row), `${tab} takes one row`);
      }
      must(
        await oneRow(p.page.getByRole("toolbar", { name: "Review" })),
        "the strip takes one row",
      );
      must(
        await oneRow(p.page.getByRole("toolbar", { name: "View", exact: true })),
        "the view's bar takes one row",
      );
    },
  },
  {
    id: "R2",
    name: "No pane's text is cut at its first size",
    everyWidth: true,
    holds: async (p) => {
      await p.openRestingPhoto();
      const panes = p.page.locator("section.pane");
      const cut = await cutIn(panes);
      must(!cut.length, `nothing is cut, yet ${cut.join(", ")}`);
      for (const name of ["TCIP Agent", /^Notifications/, "Help"]) await p.click(p.button(name));
      const more = await cutIn(panes);
      must(!more.length, `nothing is cut in the common panes, yet ${more.join(", ")}`);
    },
  },
  {
    id: "R3",
    name: "Every pane closes, and opens again where it was",
    holds: async (p) => {
      for (const name of ["Layers", "Project", "Details"]) {
        const before = await p.pane(name).boundingBox();
        await p.click(p.button(`Close ${name}`));
        must((await p.pane(name).count()) === 0, `${name} closes`);
        await p.click(p.page.locator(".edge").getByRole("button", { name, exact: true }));
        const after = await p.pane(name).boundingBox();
        must(before && after && Math.abs(before.x - after.x) < 4, `${name} is on its own side`);
        must(Math.abs(before.y - after.y) < 4, `${name} is at its own height`);
      }
    },
  },
  {
    id: "R4",
    name: "The three common panes are each as tall as the canvas",
    holds: async (p) => {
      await p.openRestingPhoto();
      const doc = await p.page.locator(".doc").boundingBox();
      for (const name of ["TCIP Agent", "Notifications", "Help"]) {
        await p.click(p.button(new RegExp(`^${name}`)));
        const pane = await p.pane(name).boundingBox();
        must(doc && pane && pane.height >= doc.height - 30, `${name} fills the height`);
        await p.click(p.button(`Close ${name}`));
      }
      must(await p.details().isVisible(), "Details is back under the tree");
    },
  },
  {
    id: "R4b",
    name: "Details goes back under the tree when a form closes",
    holds: async (p) => {
      const before = await p.details().boundingBox();
      await p.page.getByRole("tab", { name: "Train" }).click();
      await p.click(p.button("New run"));
      must(!(await p.details().isVisible()), "the form has the column's height");
      await p.click(p.button("Close New run"));
      const after = await p.details().boundingBox();
      must(before && after && Math.abs(before.y - after.y) < 4, "Details stands where it was");
    },
  },
  {
    id: "R6",
    name: "The common panes share a column whose heights drag",
    holds: async (p) => {
      for (const name of ["TCIP Agent", /^Notifications/, "Help"]) await p.click(p.button(name));
      const at = async (name: string) => p.pane(name).boundingBox();
      const [a, b, c] = [await at("TCIP Agent"), await at("Notifications"), await at("Help")];
      must(a && b && c && a.x === b.x && b.x === c.x, "they stand in one column");
      must(a.y < b.y && b.y < c.y, "in their order");
      const line: [number, number] = [b.x + b.width / 2, b.y - 4];
      await p.drag(line, [line[0], line[1] + 40]);
      const now = await at("Notifications");
      must(now && now.y > b.y + 20, "a height drags");
    },
  },
  {
    id: "R7",
    name: "The color picker opens beside its color",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      const swatch = p
        .layers()
        .getByRole("button", { name: /^Color of/ })
        .first();
      await p.click(swatch);
      const from = await swatch.boundingBox();
      const picker = await p.page.getByRole("dialog").boundingBox();
      must(from && picker, "a picker opens");
      must(Math.abs(picker.x - from.x) < 40 && Math.abs(picker.y - from.y) < 60, "beside it");
    },
  },
  {
    id: "R8",
    name: "The project tree lists dates, photos, sets, runs, models and files",
    holds: async (p) => {
      for (const name of ["Dates", "Runs", "Models", "Files", "Labels", "Plants"])
        must((await p.tree(new RegExp(`^${name}`)).count()) > 0, `${name} is in the tree`);
      const date = p.page.locator("[role=tree] [role=group] [role=treeitem]").first();
      await p.click(date.locator(".twist"));
      must((await p.tree(/^Sets/).count()) > 0, "a date holds its sets");
      must((await p.tree(/, (Finished|Started|Not started)$/).count()) > 0, "and its photos");
    },
  },
  {
    id: "R10",
    name: "A message stays until it is dismissed, in the one list",
    holds: async (p) => {
      await p.click(p.button(/^Notifications/));
      const all = p.pane("Notifications").getByRole("listitem");
      const before = await all.count();
      await p.page.waitForTimeout(1500);
      must((await all.count()) === before && before > 0, "they stay");
      await p.click(p.button(/^Dismiss/));
      must((await all.count()) === before - 1, "one dismissed is gone");
    },
  },
  {
    id: "R13",
    name: "There is no Layout button and no View menu",
    holds: async (p) => {
      const app = p.page.locator(".window");
      must(
        (await app.getByRole("button", { name: /^(Layout|View)$/ }).count()) === 0,
        "there is none",
      );
    },
  },
  {
    id: "R14",
    name: "The layers pane lists every set on the photo, whatever is drawn",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      must((await p.layers().locator(".line-key").count()) === 3, "three sets are listed");
    },
  },
  {
    id: "R15",
    name: "Labels and two other sets are drawn together, each turned off alone",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      await p.click(p.layer(/^Model 2/));
      const drawn = async (who: string) =>
        (await p.shapes()).filter((x) => x.text.includes(who)).length;
      const all = (await p.shapes()).length;
      const [offered, found] = [await drawn("TCIP Agent"), await drawn("Model 2")];
      must(offered && found && all > offered + found, "all three are drawn");
      await p.click(p.layer(/^Model 2/));
      must(
        (await drawn("Model 2")) === 0 && (await drawn("TCIP Agent")) === offered,
        "one goes alone",
      );
    },
  },
  {
    id: "R16",
    name: "A group of layers turns off and on whole",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      const all = (await p.shapes()).length;
      await p.click(p.layer("Labels"));
      const without = (await p.shapes()).length;
      must(without > 0 && without < all, "its shapes go");
      await p.click(p.layer("Labels"));
      must((await p.shapes()).length === all, "and come back");
    },
  },
  {
    id: "R20",
    name: "No button chooses what the color follows",
    projects: ["states"],
    holds: async (p) => {
      must((await p.page.getByText(/color by/i).count()) === 0, "there is none");
    },
  },
  {
    id: "R21",
    name: "An outline on the photo has its key's own color",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      await p.press("3");
      await p.drag(await p.onScreen(300, 300), await p.onScreen(900, 900));
      await p.page.waitForTimeout(200);
      const key = await p
        .layers()
        .locator(".swatch")
        .nth(2)
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      const [x, y] = await p.onScreen(300, 600);
      const near = await p.page.evaluate(
        ([px, py]) => {
          const canvas = [...document.querySelectorAll<HTMLCanvasElement>(".canvas canvas")].at(-1);
          if (!canvas) return [];
          const r = canvas.getBoundingClientRect();
          const k = canvas.width / r.width;
          const c = canvas.getContext("2d");
          const across = Array.from(
            { length: 9 },
            (_, i) =>
              c?.getImageData(
                Math.round((px - r.left) * k) - 4 + i,
                Math.round((py - r.top) * k),
                1,
                1,
              ).data,
          );
          return across.map((d) => (d ? `rgb(${d[0]}, ${d[1]}, ${d[2]})` : ""));
        },
        [x, y],
      );
      must(near.includes(key), `${key} is on its edge, among ${near.join(" ")}`);
    },
  },
  {
    id: "R24",
    name: "Hiding an object hides its flag, and flags are stepped through (R25)",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      for (let i = 0; i < 2; i++) {
        await p.press("ArrowDown");
        await p.press("c");
        await p.press("Enter");
      }
      await p.click(p.button("Previous flag"));
      const first = await p.item();
      await p.click(p.button("Next flag"));
      must((await p.item())[0] !== first[0], "the next flag is another item");
      await p.page.keyboard.press("Escape");
      const flagged = async () =>
        (await p.shapes()).filter((x) => x.text.includes("flagged")).length;
      must((await flagged()) === 2, "both flags are drawn");
      await p.click(p.layer("Labels"));
      must((await flagged()) === 0, "with their layer off, neither is");
    },
  },
  {
    id: "R28",
    name: "There are two fits and no third",
    holds: async (p) => {
      await p.openPhoto(7);
      const fits = p.page.getByRole("button", { name: /fit/i });
      must((await fits.count()) === 2, "two buttons say fit");
    },
  },
  {
    id: "R29",
    name: "A set that covers no part of a photo says so there",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      await p.click(p.layer(/^Model 1/));
      must(
        (await p.shapes()).some((x) => x.text.includes("Model 1")),
        "it is drawn where it covers",
      );
      const note = p.page.getByText(/^Model 1.* holds nothing on this photo[.]$/);
      must((await note.count()) === 0, "nothing is said where it covers the photo");
      await p.openPhoto(4);
      must(await note.isVisible(), "the canvas says which set holds nothing here");
      must(await p.layer(/^Model 1/).isChecked(), "it stays listed, and on");
    },
  },
  {
    id: "R30",
    name: "The polygon's tools are there only while it is in hand",
    projects: ["states", "sizes"],
    holds: async (p) => {
      await p.openPhoto(7);
      await p.click(p.button("Box"));
      must((await p.button("Snap").count()) === 0, "Box shows none of them");
      await p.click(p.button("Polygon"));
      must((await p.button("Snap").count()) === 1, "Polygon shows them");
    },
  },
  {
    id: "R30b",
    name: "A polygon is drawn, moved, reshaped and cut in two",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(1);
      const before = await p.layerCount("Labels");
      await p.click(p.button("Polygon"));
      for (const at of [
        [300, 300],
        [900, 300],
        [900, 900],
      ])
        await p.clickAt(await p.onScreen(at[0], at[1]));
      await p.press("Enter");
      must((await p.layerCount("Labels")) === before + 1, "a polygon was drawn");
      const at = async () => (await p.shapes()).at(await held())?.box ?? [];
      const held = async () =>
        (await p.shapes()).findIndex((x) => x.box[1] < 600 && x.box[2] > 400 && x.box[2] < 1100);
      must(near(await at(), [300, 300, 600, 600]), "it stands where it was clicked");
      await p.drag(await p.onScreen(600, 300), await p.onScreen(700, 400));
      must(near(await at(), [400, 400, 600, 600]), "its edge moves it whole");
      await p.drag(await p.onScreen(1000, 1000), await p.onScreen(1100, 1200));
      must(near(await at(), [400, 400, 700, 800]), "its corner reshapes it");
      await p.click(p.button("Cut"));
      await p.drag(await p.onScreen(300, 600), await p.onScreen(1300, 600));
      must((await p.layerCount("Labels")) === before + 2, "a line across it makes two");
      await p.click(p.button("Undo"));
      must(near(await at(), [400, 400, 700, 800]), "Undo makes it one again");
    },
  },
  {
    id: "R31",
    name: "Undo is one action",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      const before = await p.layerCount("Labels");
      await p.drag(await p.onScreen(300, 300), await p.onScreen(700, 800));
      must((await p.layerCount("Labels")) === before + 1, "a box was drawn");
      const n = await p.counted(() => p.click(p.button("Undo")));
      must(n === 1 && (await p.layerCount("Labels")) === before, "one click takes it back");
    },
  },
  {
    id: "R36",
    name: "The step visits every object, and shows one in a hidden layer",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      const [, all] = await p.item();
      const seen = new Set<number>();
      let hidden = false;
      for (let i = 0; i < all; i++) {
        await p.page.keyboard.press("ArrowDown");
        seen.add((await p.item())[0]);
        hidden ||= (await p.inHand()).includes("Model 2");
      }
      must(seen.size === all, `all ${all} are visited, yet ${seen.size}`);
      must(hidden, "one of a set that is off is shown while it is the item");
    },
  },
  {
    id: "R40",
    name: "A proposal with a wrong value is corrected in review",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      await stepTo(p, "TCIP Agent");
      const before = await p.inHand();
      await p.press(before.includes(await p.valueName(3)) ? "1" : "3");
      const now = await p.inHand();
      must(now !== before && now.includes("accepted"), "it has the other value and is accepted");
    },
  },
  {
    id: "R41",
    name: "Who made a box and who ruled on it is shown",
    projects: ["states"],
    holds: async (p) => {
      await p.openRestingPhoto();
      const said = await p.details().innerText();
      must(/Found/.test(said) && /Accepted/.test(said), "Details says both");
    },
  },
  {
    id: "R42",
    name: "The number the agent names is the strip's",
    projects: ["states"],
    holds: async (p) => {
      await p.click(p.button("Next message"));
      await p.click(p.button("Next message"));
      const named = p.pane("TCIP Agent").getByRole("button", { name: /^item \d+$/ });
      const number = Number((await named.innerText()).match(/\d+/)?.[0]);
      must((await p.item())[0] === number, "the strip says the same");
      await p.press("ArrowDown");
      await p.click(named);
      must((await p.item())[0] === number, "and its name in the message opens it");
    },
  },
  {
    id: "R57",
    name: "Nothing of a scale, a mosaic or a rating is shown",
    projects: ["states"],
    holds: async (p) => {
      await p.openRestingPhoto();
      for (const tab of TABS) {
        await p.click(p.page.getByRole("tab", { name: tab, exact: true }));
        const said = await p.page.locator(".window").innerText();
        const found = said.match(/\b(scale|mosaic|rating|rate this)\b/i);
        must(!found, `${tab} names none of them, yet ${found?.[0]}`);
      }
    },
  },
  {
    id: "L1",
    name: "Details ends in Rests on and Used in, each entry a link",
    projects: ["states"],
    holds: async (p) => {
      await p.openRestingPhoto();
      const check = async (what: string) => {
        for (const list of ["Rests on", "Used in"] as const) {
          const rows = p.list(list).getByRole("listitem");
          must((await rows.count()) > 0, `${what} has its list ${list}`);
          for (const row of await rows.all()) {
            const names = await row.getByRole("button").count();
            must(names === 1 || /^Nothing/.test(await row.innerText()), `${what}: each is a link`);
          }
        }
        const last = p.details().getByRole("region").last();
        must((await last.getAttribute("aria-label")) === "Used in", "Used in comes last");
      };
      await check("a box");
      for (const kind of ["set", "model", "run"]) {
        await p.click(p.list("Rests on").locator(`[data-thing=${kind}]`));
        await check(`a ${kind}`);
      }
      await p.click(p.tree(/, (Finished|Started|Not started)$/));
      await check("a photo");
    },
  },
  {
    id: "L2",
    name: "A box leads to its model and its run, and each leads back",
    projects: ["states"],
    holds: async (p) => {
      await p.openRestingPhoto();
      const view = await p.view();
      const item = await p.item();
      for (const kind of ["set", "model", "run"])
        await p.click(p.list("Rests on").locator(`[data-thing=${kind}]`));
      must(
        await p.page.getByRole("table", { name: /^Decisions of/ }).isVisible(),
        "the run is open",
      );
      for (const kind of ["model", "set"])
        await p.click(p.list("Used in").locator(`[data-thing=${kind}]`));
      must(
        await p
          .list("Used in")
          .getByRole("button", { name: /^\d+ labels$/ })
          .count(),
        "to labels",
      );
      for (let i = 0; i < 5; i++) await p.click(p.button("Back"));
      must((await p.view()) === view, "the photo stands as it was left");
      must((await p.item())[0] === item[0], "with the same item in hand");
    },
  },
  {
    id: "L2b",
    name: "Back returns to a photo at the zoom it was left at",
    projects: ["states"],
    holds: async (p) => {
      await p.openRestingPhoto();
      await p.press("z");
      const view = await p.view();
      await p.press("ArrowRight");
      must((await p.view()) !== view, "the next photo stands whole");
      await p.press("Backspace");
      must((await p.photo()) === 7 && (await p.view()) === view, "Back is at the same place");
      must((await p.item())[0] === 2, "with the same item");
    },
  },
  {
    id: "L3",
    name: "A changed label puts what rests on it out of date, and says why",
    projects: ["states"],
    holds: async (p) => {
      await p.openRestingPhoto();
      const health = async () => Number((await p.tree(/^Health/).innerText()).match(/\d+/)?.[0]);
      const before = await health();
      await p.press("3");
      must((await health()) > before, "Health has one more to say");
      await p.click(p.list("Used in").getByRole("button", { name: "Run 3" }));
      must(
        /1 label it learned from changed since/.test(await p.details().innerText()),
        "the run says so",
      );
      await p.click(p.page.getByRole("tab", { name: "Label", exact: true }));
      await p.click(p.button("Undo"));
      must((await health()) === before, "and Undo mends it");
    },
  },
  {
    id: "L4",
    name: "The same count stands in the tree, the layers and the table",
    projects: ["states"],
    holds: async (p) => {
      await p.openPhoto(7);
      await p.drag(await p.onScreen(300, 300), await p.onScreen(700, 800));
      const layers = await p.layerCount("Labels");
      await p.click(p.tree(/, Finished$/).last());
      must(
        (await p.details().innerText()).includes(`Labels\n${layers}`),
        "Details agrees with the layers",
      );
      for (const group of ["Proposals", "Predictions"]) {
        const said = `${await p.layerCount(group)} ${group.toLowerCase()}`;
        must(
          await p.list("Used in").getByRole("button", { name: said, exact: true }).count(),
          said,
        );
      }
      const tree = Number((await p.tree(/^Labels/).innerText()).match(/\d+/)?.[0]);
      await p.click(p.tree(/^Labels/));
      const rows = await p.page.getByRole("table", { name: "Labels" }).locator("tbody tr").count();
      must(rows === tree, "the table agrees with the tree");
    },
  },
  {
    id: "L5",
    name: "A new run is linked to the labels it learns from",
    projects: ["states"],
    holds: async (p) => {
      await p.openRestingPhoto();
      await p.page.getByRole("tab", { name: "Train" }).click();
      await startRun(p);
      await p.click(p.list("Rests on").getByRole("button", { name: /^\d+ labels$/ }));
      const rows = p.page.getByRole("table", { name: /^Labels, Run/ });
      await p.click(rows.locator("[data-thing=shape]").first());
      const used = await p.list("Used in").innerText();
      must(/Run 4|4 runs/.test(used), `a label it learned from names it, yet ${used}`);
    },
  },
  {
    id: "L6",
    name: "The window keeps its arrangement, and the content starts over",
    projects: ["states"],
    holds: async (p) => {
      const labels = () => p.tree(/^Labels/).innerText();
      const before = await labels();
      await p.openPhoto(7);
      await p.drag(await p.onScreen(300, 300), await p.onScreen(700, 800));
      must((await labels()) !== before, "a label was added");
      await p.click(p.button("Close Layers"));
      await p.page.reload();
      await p.page.getByRole("tree", { name: "Project" }).waitFor();
      must((await p.layers().count()) === 0, "a closed pane stays closed");
      must((await labels()) === before, "the labels are the sample's again");
    },
  },
];
