import { must, type Person } from "./person.ts";

/** A task of the design sheet: its number there, the most actions it may take, and how a person
 *  does it, which answers the actions taken and fails where the screen shows no effect. */
export interface Task {
  number: number;
  name: string;
  projects: string[];
  most: number;
  does: (p: Person) => Promise<number>;
}

const STATES = ["states"];
/** The photo of the sample whose labels are the agent's and not ruled on. */
const BY_THE_AGENT = 6;

/** Draw a box in the sky of the open photo, where no shape lies, and answer its corners. */
async function drawInTheSky(p: Person): Promise<void> {
  await p.drag(await p.onScreen(300, 300), await p.onScreen(700, 800));
}

/** Fill in every field of New run as a person would who has nothing filled in for them. */
export async function fillNewRun(p: Person): Promise<void> {
  const { page } = p;
  await p.click(page.getByRole("checkbox", { name: "Every one of Dates" }));
  await p.choose(page.getByLabel("Whose labels"), 1);
  await p.choose(page.getByLabel("Photos that check the model"), 1);
  await p.choose(page.getByLabel("Tile size"), 2);
  await p.choose(page.getByLabel("Overlap"), 2);
  await p.click(page.getByRole("checkbox", { name: "Mirror" }));
  await p.choose(page.getByLabel("Model", { exact: true }), 1);
  await p.type(page.getByLabel("Learning rate"), "0.002");
  await p.type(page.getByLabel("Most rounds"), "40");
  await p.choose(page.getByLabel("Stop early"), 1);
}

/** Start a run, from the Train tab to the run's own tab. */
export async function startRun(p: Person): Promise<void> {
  await p.click(p.button("New run"));
  await fillNewRun(p);
  await p.click(p.button("Start"));
  await p.page.getByRole("table", { name: /^Decisions of/ }).waitFor();
}

export const TASKS: Task[] = [
  {
    number: 1,
    name: "Draw a box that has a value",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openPhoto(7);
      const before = await p.layerCount("Labels");
      const n = await p.counted(() => drawInTheSky(p));
      must((await p.layerCount("Labels")) === before + 1, "one more label is counted");
      must(
        (await p.shapes()).some((x) => x.box[0] === 300 && x.box[3] === 500),
        "it is where it was drawn",
      );
      return n;
    },
  },
  {
    number: 1,
    name: "Draw a box of another value",
    projects: STATES,
    most: 2,
    does: async (p) => {
      await p.openPhoto(7);
      const third = await p.valueName(3);
      const n = await p.counted(async () => {
        await p.press("3");
        await drawInTheSky(p);
      });
      const made = (await p.shapes()).find((x) => x.box[0] === 300);
      must(made?.text.includes(third), "it has the third value");
      return n;
    },
  },
  {
    number: 2,
    name: "Change the value of the item in hand",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openRestingPhoto();
      const third = await p.valueName(3);
      must(!(await p.inHand()).includes(third), "it starts with another value");
      const n = await p.counted(() => p.press("3"));
      must((await p.inHand()).includes(third), "the item has the third value");
      return n;
    },
  },
  {
    number: 2,
    name: "Change the value of a shape on the photo",
    projects: STATES,
    most: 2,
    does: async (p) => {
      await p.openPhoto(7);
      const third = await p.valueName(3);
      const other = (await p.shapes()).find((s) => !s.text.includes(third));
      must(other, "a shape has another value");
      const [x, y, , h] = other.box;
      const n = await p.counted(async () => {
        await p.clickAt(await p.onScreen(x, y + h / 2));
        await p.press("3");
      });
      const now = (await p.shapes()).find((s) => s.box.join() === other.box.join());
      must(now?.text.includes(third), "that shape has the third value");
      return n;
    },
  },
  {
    number: 3,
    name: "Read every value on a full photo",
    projects: STATES,
    most: 0,
    does: async (p) => {
      const n = await p.counted(() => p.openPhoto(7));
      const view = (await p.view()).split(",").map(Number);
      must(view[2] > 0, "the photo is drawn at Fit Height");
      must(
        (await p.button("Fit Height").getAttribute("aria-pressed")) === "true",
        "Fit Height is on",
      );
      must((await p.layers().locator(".swatch").count()) >= 3, "each value's color is in the key");
      return n;
    },
  },
  {
    number: 4,
    name: "Move a shape",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openPhoto(7);
      const [x, y, w, h] = (await p.shapes())[0].box;
      const from = await p.onScreen(x, y + h / 2);
      const n = await p.counted(() => p.drag(from, [from[0] - 40, from[1] - 30]));
      const now = (await p.shapes()).find(
        (s) => s.box[2] === w && s.box[3] === h && s.box[0] < x - 50,
      );
      must(now, "the shape stands elsewhere at its own size");
      return n;
    },
  },
  {
    number: 4,
    name: "Resize a shape",
    projects: STATES,
    most: 2,
    does: async (p) => {
      await p.openPhoto(7);
      const [x, y, w, h] = (await p.shapes())[0].box;
      const n = await p.counted(async () => {
        await p.clickAt(await p.onScreen(x, y + h / 2));
        const corner = await p.onScreen(x + w, y + h);
        await p.drag(corner, [corner[0] + 30, corner[1] + 30]);
      });
      must(
        (await p.shapes()).some((s) => s.box[0] === x && s.box[2] > w + 50),
        "the box is larger",
      );
      return n;
    },
  },
  {
    number: 5,
    name: "Say a photo is finished, and go on",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openPhoto(BY_THE_AGENT);
      const n = await p.counted(() => p.press("Enter"));
      must((await p.photo()) === BY_THE_AGENT + 1, "the next photo is open");
      await p.openPhoto(BY_THE_AGENT);
      must((await p.button("Finished").getAttribute("aria-pressed")) === "true", "it is finished");
      return n;
    },
  },
  {
    number: 6,
    name: "Accept what the agent wrote",
    projects: STATES,
    most: 3,
    does: async (p) => {
      await p.openPhoto(BY_THE_AGENT);
      const n = await p.counted(async () => {
        await p.press("ArrowDown");
        await p.click(p.button(/^Accept all/));
      });
      const labels = (await p.shapes()).slice(0, await p.layerCount("Labels"));
      must(
        labels.every((x) => !x.text.includes("not ruled on")),
        "every label is ruled on",
      );
      return n;
    },
  },
  {
    number: 8,
    name: "Review one model across dates",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openPhoto(5);
      await p.click(p.layer(/^Model 2/));
      const n = await p.counted(() => p.press("ArrowLeft"));
      must(await p.layer(/^Model 2/).isChecked(), "the model is still on");
      must(
        (await p.shapes()).some((x) => x.text.includes("Model 2")),
        "its boxes are drawn here",
      );
      return n;
    },
  },
  ...(
    [
      ["Accept a proposal", "a", "accepted", 1],
      ["Reject a proposal", "r", "rejected", 1],
    ] as const
  ).map(([name, key, word, most]): Task => ({
    number: 11,
    name,
    projects: STATES,
    most,
    does: async (p) => {
      await p.openPhoto(7);
      const labels = await p.layerCount("Labels");
      const waiting = await p.layerCount("Proposals");
      const at = (await p.shapes()).findIndex((x) => x.text.includes("TCIP Agent"));
      for (let i = 0; i <= at; i++) await p.press("ArrowDown");
      const item = await p.item();
      const n = await p.counted(() => p.press(key));
      must((await p.layerCount("Proposals")) === waiting - 1, "one fewer waits");
      must((await p.shapes())[at].text.includes(word), `the proposal says ${word}`);
      must((await p.layerCount("Labels")) === labels + (key === "a" ? 1 : 0), "the labels agree");
      must((await p.item())[0] === item[0] + 1, "the next one is in hand");
      return n;
    },
  })),
  {
    number: 11,
    name: "Flag an item",
    projects: STATES,
    most: 2,
    does: async (p) => {
      await p.openRestingPhoto();
      const n = await p.counted(async () => {
        await p.press("c");
        await p.press("Enter");
      });
      must((await p.button("Flag").getAttribute("aria-pressed")) === "true", "the item is flagged");
      return n;
    },
  },
  {
    number: 12,
    name: "The agent shows an item, and Back returns",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openPhoto(2);
      await p.click(p.button("Next message"));
      must((await p.photo()) === 7, "the canvas moved to the agent's photo");
      const n = await p.counted(() => p.click(p.button("Back")));
      must((await p.photo()) === 2, "the person's own photo is back");
      return n;
    },
  },
  {
    number: 16,
    name: "Start a run",
    projects: STATES,
    most: 12,
    does: async (p) => {
      await p.openRestingPhoto();
      await p.page.getByRole("tab", { name: "Train" }).click();
      const n = await p.counted(() => startRun(p));
      await p.click(p.button("Unfold Runs"));
      must((await p.tree(/^Run \d+, Running/).count()) === 1, "the tree shows it running");
      return n;
    },
  },
  {
    number: 17,
    name: "Stop a run",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openRestingPhoto();
      await p.page.getByRole("tab", { name: "Train" }).click();
      await startRun(p);
      const n = await p.counted(() => p.click(p.button("Stop")));
      must((await p.details().innerText()).includes("Stopped"), "Details says it stopped");
      return n;
    },
  },
  {
    number: 20,
    name: "Count the labels",
    projects: STATES,
    most: 1,
    does: async (p) => {
      const said = Number((await p.tree(/^Labels/).innerText()).match(/\d+/)?.[0]);
      const n = await p.counted(() => p.click(p.tree(/^Labels/)));
      const rows = p.page.getByRole("table", { name: "Labels" }).locator("tbody tr");
      must((await rows.count()) === said, "the table holds as many as the tree says");
      return n;
    },
  },
  {
    number: 27,
    name: "See what went wrong",
    projects: STATES,
    most: 1,
    does: async (p) => {
      const n = await p.counted(() => p.click(p.button(/^Notifications/)));
      const said = await p.pane("Notifications").innerText();
      must(/failed/.test(said) && /Start it again/.test(said), "a failure says what to do");
      return n;
    },
  },
  {
    number: 29,
    name: "Switch the set in view",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openPhoto(7);
      const before = (await p.shapes()).length;
      const n = await p.counted(() => p.click(p.layer(/^Model 2/)));
      must((await p.shapes()).length > before, "the model's boxes are drawn");
      return n;
    },
  },
  {
    number: 30,
    name: "See each photo's side of a run",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.click(p.button("Unfold Runs"));
      const n = await p.counted(() => p.click(p.tree(/^Run 3/)));
      const sides = await p.page.getByRole("table", { name: "Photos of Run 3" }).innerText();
      must(/Trained/.test(sides) && /Checked the model/.test(sides), "each photo names its side");
      return n;
    },
  },
  {
    number: 31,
    name: "Open a file from the tree",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.click(p.button("Unfold Files"));
      await p.click(p.button("Unfold TCIP Agent"));
      const n = await p.counted(() => p.click(p.tree(/^range-test/)));
      must(
        await p.page.getByRole("table", { name: "range-test.csv" }).count(),
        "its rows are shown",
      );
      return n;
    },
  },
  {
    number: 32,
    name: "Clear a failed run",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.page.getByRole("tab", { name: "Train" }).click();
      await p.click(p.button("Unfold Runs"));
      const n = await p.counted(() => p.click(p.button("Clear")));
      must((await p.tree(/Failed/).count()) === 0, "the tree no longer lists it");
      await p.click(p.tree(/^History/));
      const history = await p.page.getByRole("table", { name: "History" }).innerText();
      must(/Cleared Run 2/.test(history), "History holds that it was cleared");
      return n;
    },
  },
  {
    number: 33,
    name: "Take a set out, and bring it in",
    projects: STATES,
    most: 3,
    does: async (p) => {
      await p.openPhoto(7);
      const own = p.page.getByRole("checkbox", { name: /^Model 1/ });
      const row = p.layers().locator(".row", { has: own });
      await row.hover();
      const n = await p.counted(async () => {
        await p.click(row.getByRole("button", { name: /^Take out/ }));
        must((await p.layer(/^Model 1/).count()) === 0, "it is listed no more");
        await p.click(p.button("Add a layer"));
        await p.click(p.page.getByRole("menuitem", { name: /^Model 1/ }));
      });
      must(await p.layer(/^Model 1/).isChecked(), "it is back, and on");
      return n;
    },
  },
  {
    number: 47,
    name: "See what a run was started with",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.click(p.button("Unfold Runs"));
      const n = await p.counted(() => p.click(p.tree(/^Run 3/)));
      const rows = p.page.getByRole("table", { name: "Decisions of Run 3" }).locator("tbody tr");
      must((await rows.count()) >= 3, "its decisions are listed");
      must(
        (await rows.first().locator("[data-thing=run]").count()) === 1,
        "with what they rest on",
      );
      return n;
    },
  },
  {
    number: 54,
    name: "See what is wrong in the project",
    projects: STATES,
    most: 1,
    does: async (p) => {
      const n = await p.counted(() => p.click(p.button("Unfold Health")));
      must((await p.tree(/ran out of memory/).count()) === 1, "the failed run is listed");
      return n;
    },
  },
  {
    number: 58,
    name: "Go to another photo",
    projects: STATES,
    most: 1,
    does: async (p) => {
      await p.openPhoto(3);
      const n = await p.counted(() => p.press("ArrowRight"));
      must((await p.photo()) === 4, "the next photo is open");
      return n;
    },
  },
];
