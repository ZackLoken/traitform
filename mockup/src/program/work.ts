import { type Day, TODAY, yearOf } from "./dates";
import { imageId, whereOf } from "./images";
import { largeField } from "./large";
import { index } from "./look-up";
import { slug } from "./meaning";
import type { Names } from "./names";
import { seedOf, spread } from "./rand";
import { resultOf, seenValue } from "./results";
import { truthOf } from "./seen";
import { sideOf } from "./split";
import type {
  AgentPlan, Capture, CapturePlan, Chat, Evaluation, Export, Flag, From, Photo, Program, ProjectFile, Ref, Reference, Selection, Trait,
} from "./types";
import { ref } from "./types";

const traitIn = (p: Program, id: string): Trait => index(p).trait.get(id) as Trait;
const RUNNING = ref("inference", "x-bush-2026");

/** The large program whole: what was measured by hand, how the methods were judged, what was picked, sent, planned and said. */
export function largeProgram(names: Names, photos: Photo[]): Program {
  const p = largeField(names, photos);
  p.notes = notesOf(p);
  offered(p);
  p.references = referencesOf(p);
  p.evaluations = evaluationsOf(p);
  p.exports = exportsOf(p);
  p.selections = selectionsOf(p);
  p.capturePlans = plansOf(p);
  Object.assign(p, said(p));
  p.files = filesOf(p);
  p.reports = [
    { id: "n1", on: "2026-11-06", text: "The map jumped when I dragged over two rows.", by: "p4", saved: "2026-11-06" },
    { id: "n2", on: "2026-09-22", text: "A cart image opened on its side.", by: "p2" },
  ];
  p.events = [
    { id: "e2", on: "2026-11-15", text: ["TCIP Agent proposed labels on ", ref("capture", p.proposals[3].capture), "."], isNew: true },
    { id: "e3", on: "2026-11-12", text: [ref("export", "x2"), " went to the field app."], isNew: true },
    { id: "e4", on: "2026-11-02", text: [ref("evaluation", "v1"), " finished."], isNew: false },
    { id: "e5", on: "2026-10-28", text: [ref("dataset", "d6"), " was read."], isNew: false },
  ];
  p.queue = { subject: "tassel", model: "m-tassel-4", on: "2026-11-15" };
  p.system = { ...p.system, used: 5.4 };
  return { ...p };
}

/** What is true of single images: a few will not open, some were taken out, and a person put one match right. */
function notesOf(p: Program): Program["notes"] {
  const notes: Program["notes"] = new Map();
  const stems = p.captures.find((c) => c.scene === "stems") as Capture;
  for (let i = 0; i < 9; i += 1) notes.set(imageId(stems.id, 410 + i), { unreadable: "The file is cut short" });
  for (let i = 0; i < 14; i += 1) notes.set(imageId(stems.id, 900 + i * 7), { removed: { by: "p2", on: "2026-09-10", why: "Thumb over the lens" } });
  const branch = p.captures.find((c) => c.scene === "branch") as Capture;
  notes.set(imageId(branch.id, 60), { plant: { id: branch.plants[61], by: "p2" } });
  return notes;
}

/** The visits of the season that a person goes over first. */
export const seasonVisits = (p: Program): Capture[] => p.captures.filter((c) => c.scene === "branch" && c.dataset === "d1");

/** The images a person opens first: the photographs of the last two visits, or drawn ones where there are none. */
export function shownFirst(p: Program): string[] {
  const late = [6, 8].flatMap((i) => seasonVisits(p)[i] ?? []);
  const own = [...p.photos.keys()].filter((id) => late.some((c) => c.id === whereOf(id)[0]));
  return own.length ? own : late.flatMap((c) => [imageId(c.id, 6), imageId(c.id, 7)]);
}

/** The agent's proposals on the last visits, and the flags people left there. */
function offered(p: Program): void {
  const shown = shownFirst(p);
  const late = seasonVisits(p);
  const on = (c: Capture) => shown.filter((id) => whereOf(id)[0] === c.id).map((id) => whereOf(id)[1]);
  const subject = "tassel";
  const labeled = p.labelings.filter((l) => l.subject === subject);
  const last = labeled[labeled.length - 1];
  const own = [...p.photos.keys()].filter((id) => labeled.some((l) => l.capture === whereOf(id)[0] && l.images.includes(whereOf(id)[1])));
  const seen = [...own, ...last.images.slice(2, 4).map((i) => imageId(last.capture, i))];
  p.proposals = [
    { id: "q1", subject, capture: late[6].id, images: [...on(late[6]), 12, 13, 14, 15, 16], by: "agent", on: "2026-11-12" },
    { id: "q2", subject, capture: late[8].id, images: [...on(late[8]), 12, 13, 14, 15, 16], by: "agent", on: "2026-11-14" },
    { id: "q3", subject, capture: late[4].id, images: [3, 4, 5], by: "agent", on: "2026-10-30", removed: { by: "p1", on: "2026-11-02" } },
    { id: "q4", subject, capture: late[8].id, images: [18], by: "agent", on: "2026-11-15" },
    { id: "q5", subject, capture: last.capture, images: last.images.slice(-3), by: "agent", on: "2026-11-13" },
    ...p.labelings.filter((l) => index(p).subject.get(l.subject)?.scene === "mosaic").slice(-1).map((l) => ({ id: "q6", subject: l.subject, capture: l.capture, images: [1, 2].map((n) => Math.max(...l.images) + n), by: "agent", on: "2026-11-11" as Day })),
  ];
  const flag = (id: string, image: string, item: number, text: string): Flag => ({ id, image, subject, shape: `l-${subject}-${whereOf(image)[0]}-${whereOf(image)[1]}-${item}`, text, by: "p3", on: "2026-11-13" });
  p.flags = [
    flag("g1", seen[0], 3, "Is this one open?"), flag("g2", seen[1], 2, "Broken off"), flag("g3", seen[2], 4, "Two in one box"),
    { ...flag("g4", imageId(last.capture, last.images[4]), 1, "This is a leaf"), resolved: { by: "p1", on: "2026-11-15" } },
  ];
}

function referencesOf(p: Program): Reference[] {
  /** Every so many living plants of the trait's crop, measured by hand. */
  const table = (id: string, trait: string, on: Day, every: number, source: Reference["source"], by: string, name?: string): Reference => {
    const t = traitIn(p, trait);
    return {
      id, name: name ?? t.name, trait, on, by, unit: t.unit || null, source, unmatched: [],
      rows: p.plants.filter((x) => x.crop === t.crop && x.state === "alive" && x.accession).filter((_, i) => i % every === 0)
        .map((x) => ({ plant: x.id, value: Number((truthOf(p, t, x, yearOf(on)) + t.allowed * 0.1 * spread(seedOf(x.id), 3)).toFixed(1)) })),
    };
  };
  return [
    table("t1", "oil", "2025-10-20", 9, "field app", "p2"), table("t2", "oil", "2023-10-18", 14, "field app", "p2"),
    table("t3", "sugar", "2026-07-10", 6, "field app", "p4"),
    table("t4", "flavor", "2026-10-29", 2, "field app", "p5"), table("t5", "flavor", "2023-10-25", 3, "field app", "p5"),
    table("t6", "fruit-size", "2026-10-14", 9, "table", "p3", "Calipers, fruit"), table("t7", "berry-size", "2026-07-08", 14, "tray", "p4", "Tray, berries"),
    table("t8", "nut-size", "2025-09-30", 8, "table", "p3", "Calipers, nuts"),
    table("t9", "height", "2026-08-20", 14, "table", "p4", "Pole, heights"), table("t10", "height", "2025-08-14", 14, "table", "p4", "Pole, heights"),
    table("t11", "canker-length", "2026-09-09", 40, "table", "p2", "Ruler, cankers"),
  ];
}

function evaluationsOf(p: Program): Evaluation[] {
  /** A method's values beside the reference: a table, or what people labeled on plants it never learned from. */
  const judge = (id: string, trait: string, on: Day, year: number, orchards: string[], by: string, against = "labels", share = 0.8): Evaluation => {
    const t = traitIn(p, trait);
    const own = p.methods.filter((x) => x.trait === trait);
    const m = own.filter((x) => x.made.on <= on).slice(-1)[0] ?? own[0];
    const rows = new Map(p.references.find((r) => r.id === against)?.rows.map((r) => [r.plant, r.value]));
    const plants = resultOf(p, trait, year).values
      .filter((v) => v.n !== null && orchards.includes(v.plant.orchard) && (rows.size ? rows.has(v.plant.id) : sideOf(t.subject ?? "", v.plant) === "Holdout"))
      .slice(0, 48)
      .flatMap((v) => {
        const truth = rows.get(v.plant.id) ?? seenValue(p, t, m, v.plant, year);
        return truth === null || v.n === null ? [] : [{ plant: v.plant.id, value: m.state === "earlier" ? v.n + t.allowed * 0.7 : v.n, truth }];
      });
    return { id, trait, method: m.id, on, by, orchards, year, against, plants, need: Math.ceil(plants.length * share), needPlants: 20, why: "" };
  };
  return [
    judge("v1", "fruit-size", "2026-11-02", 2026, ["o4"], "p3", "t6"), judge("v2", "berry-size", "2026-07-30", 2026, ["o5"], "p3", "t7"),
    judge("v3", "nut-size", "2026-06-12", 2025, ["o3"], "p3", "t8"), judge("v4", "height", "2025-11-24", 2025, ["o2"], "p5", "t10"),
    judge("v5", "tassel-first", "2026-06-24", 2026, ["o1", "o2"], "p1"), judge("v6", "tassel-half", "2026-06-24", 2026, ["o1", "o2"], "p1"),
    judge("v7", "flower-half", "2026-06-12", 2026, ["o5"], "p1"), judge("v8", "blight", "2026-10-02", 2026, ["o1"], "p1", "labels", 0.75),
    judge("v9", "spot", "2026-08-14", 2026, ["o5"], "p5", "labels", 0.75), judge("v10", "burrs", "2026-02-03", 2024, ["o3"], "p3"),
    judge("v11", "berry-color", "2026-08-02", 2026, ["o5"], "p3", "labels", 0.75), judge("v12", "canker", "2026-10-03", 2026, ["o1"], "p1"),
    judge("v13", "fruit-size", "2026-05-20", 2026, ["o4"], "p3", "t6"), judge("v14", "canker-length", "2026-10-05", 2026, ["o1"], "p1", "t11"),
    judge("v15", "tassel-share", "2026-06-25", 2026, ["o1", "o2"], "p1"), judge("v16", "tassel-first", "2025-12-09", 2025, ["o1"], "p1"),
  ];
}

function exportsOf(p: Program): Export[] {
  const sent = (id: string, trait: string, on: Day, year: number, to: Export["to"], state: Export["state"], accepted?: Day): Export =>
    ({ id, name: `${traitIn(p, trait).name} ${year}`, of: ref("result", trait), on, by: "p1", to, state, rows: resultOf(p, trait, year).measured, accepted });
  return [
    sent("x1", "tassel-first", "2026-07-06", 2026, "field app", "accepted", "2026-07-11"), sent("x2", "tassel-half", "2026-11-12", 2026, "field app", "awaiting"),
    sent("x3", "fruit-size", "2026-11-03", 2026, "upload sheet", "saved"), sent("x4", "cap", "2026-11-04", 2026, "upload sheet", "saved"),
    sent("x5", "spot", "2026-08-18", 2026, "file", "saved"), sent("x6", "tassel-first", "2025-12-11", 2025, "field app", "accepted", "2025-12-16"),
    sent("x7", "spot", "2026-09-21", 2026, "file", "saved"), sent("x8", "branching", "2026-10-12", 2026, "file", "saved"),
  ];
}

function selectionsOf(p: Program): Selection[] {
  const ranked = (trait: string) => resultOf(p, trait, 2026).values.filter((v) => v.n !== null && !v.beyond).sort((a, b) => (b.n ?? 0) - (a.n ?? 0)).map((v) => v.plant.id);
  const fruit = ranked("fruit-size");
  const marked: [string, Selection["mark"], string, string][] = [
    ...fruit.slice(0, 5).map((x, i): [string, Selection["mark"], string, string] => [x, i < 3 ? "Keep" : "Cross", "fruit-size", "Large and even"]),
    ...ranked("tassel-half").slice(0, 6).map((x, i): [string, Selection["mark"], string, string] => [x, i < 4 ? "Keep" : "Cross", "tassel-half", "Late, past the frost"]),
    [fruit[fruit.length - 1], "Drop", "fruit-size", "Small two years running"],
  ];
  return marked.map(([plant, mark, trait, why], i) => ({ id: `z${i + 1}`, plant, mark, trait, why, by: i % 2 ? "p5" : "p1", on: "2026-11-05" }));
}

function plansOf(p: Program): CapturePlan[] {
  const plan = (id: string, orchard: string, day: Day, traits: string[], far: number, from: From, sent?: Day): CapturePlan => ({
    id, orchard, day, far, from, sent, traits, by: "p5", on: "2026-11-09", sides: from === "hand" ? 1 : 2,
    plants: p.plants.filter((x) => x.orchard === orchard && x.state === "alive" && x.crop === traitIn(p, traits[0]).crop).length,
  });
  const dates = ["tassel-first", "tassel-half"];
  return [
    plan("y1", "o1", "2026-12-08", dates, 1.4, "hand", "2026-11-10"), plan("y2", "o2", "2026-12-08", dates, 1.4, "hand"),
    plan("y3", "o1", "2027-02-02", dates, 1.4, "hand"), plan("y4", "o5", "2027-04-27", ["flower-half"], 2.2, "golf cart"),
  ];
}

/** The agent's plans, what it was told and what was said. */
function said(p: Program): Pick<Program, "agentPlans" | "instructions" | "chats"> {
  const stems = p.captures.find((c) => c.scene === "stems") as Capture;
  const things = `${index(p).subject.get("tassel")?.name}s`;
  const where = `${traitIn(p, "blight").name} on ${p.orchards[0].name}`;
  const done = (names: string[]): AgentPlan["steps"] => names.map((name, i) => ({ id: `s${i + 1}`, name, needs: "", state: "done" }));
  const find = `Find the ${things.toLowerCase()}`;
  const ready: Chat["messages"] = [{ from: "person", text: ["Date every bush."] }, { from: "agent", text: [ref("result", "tassel-first"), " is ready."] }];
  return {
    chats: [
      { id: "h1", name: where, on: TODAY, working: true, messages: [
        { from: "person", text: ["Rate blight on every bush from the September images."] },
        { from: "agent", text: ["One level from 1 to 5 for each bush, as ", ref("trait", "blight"), " says."] },
        { from: "agent", text: [RUNNING, " is under way."] },
      ] },
      { id: "h2", name: `${things} near the cut`, on: "2026-11-14", waits: "Are these open? They hang loose along their whole length.", messages: [
        { from: "person", text: ["Find the ones I missed."] }, { from: "agent", text: ["I proposed some on ", ref("capture", p.proposals[1].capture), "."] },
      ] },
      { id: "h3", name: `${things}, dates`, on: "2026-06-24", messages: ready },
      { id: "h4", name: `${things}, dates`, on: "2025-12-09", messages: ready },
    ],
    agentPlans: [
      { id: "a1", name: where, on: "2026-11-13", edited: "p1", chat: "h1", steps: [
        { id: "s1", name: "Read the stem images", needs: "", state: "done", on: ref("capture", stems.id) },
        { id: "s2", name: "Compare the two raters", needs: "", state: "done", on: ref("subject", "bush") },
        { id: "s3", name: "Run inference on every bush", needs: "About 40 min", state: "now", on: RUNNING },
        { id: "s4", name: "Evaluate on the holdout", needs: "About 5 min", state: "next", on: ref("evaluation", "v8") },
        { id: "s5", name: "Export the levels", needs: "Your approval", state: "next", on: ref("result", "blight") },
      ] },
      { id: "a2", name: `${things}, dates`, on: "2026-06-16", chat: "h3", steps: done([find, "Evaluate on the holdout", "Find the days"]) },
      { id: "a3", name: `${things}, dates`, on: "2025-11-30", chat: "h4", steps: done([find, "Find the days"]) },
    ],
    instructions: [
      { id: "i1", text: "Rate a bush from both sides.", by: "p1", on: "2026-02-10" },
      { id: "i2", text: "Ask before any run over 2 hours.", by: "p1", on: "2026-02-10", edited: { by: "p5", on: "2026-09-14" } },
      { id: "i3", text: "Use the calipers as the reference for fruit.", by: "p3", on: "2026-10-12" },
      { id: "i4", text: "Leave the border rows out of every split.", by: "p5", on: "2026-03-02" },
    ],
  };
}

function filesOf(p: Program): ProjectFile[] {
  const file = (id: string, name: string, folder: string, kind: ProjectFile["kind"], on: Day, by: string, of?: Ref, edited?: Day): ProjectFile =>
    ({ id, name, folder, kind, size: 4 + (seedOf(id) % 180), on, by, here: true, of, edited });
  return [
    ...p.exports.map((x, i) => file(`f${i + 1}`, `${slug(x.name)}${p.exports.slice(0, i).some((y) => y.name === x.name) ? "-2" : ""}.csv`, "Exports", "table", x.on, "p1", ref("export", x.id))),
    file("f20", "blight-notes.md", "TCIP Agent", "text", "2026-11-13", "agent", undefined, "2026-11-15"),
    file("f21", "errors.png", "TCIP Agent", "picture", "2026-11-14", "agent"), file("f22", "summary.md", "TCIP Agent", "text", "2026-06-25", "agent"),
    file("f23", "summary.md", "Reports", "text", "2026-07-02", "p1"), file("f24", "field-notes.docx", "Reports", "other", "2026-03-11", "p2"),
    file("f25", "calipers-fruit.csv", "Tables", "table", "2026-10-14", "p3", ref("reference", "t6")),
  ];
}
