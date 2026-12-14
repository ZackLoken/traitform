import { inRow, PAGES, pageRow } from "../design";
import { index, type Program, imageOf, yearsMeasured, yearsOf } from "../program";
import { cloudInHand, firstImage, viewOf } from "../states";
import { type Here, HOME } from "./here";

/** How a person gets to a page: its place on top, and the row under it. */

export const PLACES = [...new Set(PAGES.map((x) => x.place).filter((x) => x !== "none"))];
/** The pages of a place that its row shows. */
export const pagesOf = (place: string): string[] => PAGES.filter((x) => x.place === place && inRow(x)).map((x) => x.id);
/** The place a page belongs to. */
export const placeOf = (page: string): string => pageRow(page).place;

/** The page of the row that leads to one that has no row of its own. */
const UNDER: Record<string, string> = {
  "home/orchard": "home/orchards", "home/plant": "home/orchards", "home/trait": "home/traits", "annotate/cloud": "annotate/image", "training/run": "training/runs", "training/new": "training/runs",
  "training/model": "training/models", "inference/new": "inference/runs", "results/trait": "results/traits", "results/evaluation": "results/traits",
};
/** The page of the row that shows a page. */
export const rowOf = (page: string): string => UNDER[page] ?? page;

/** The thing a page of one thing is of: the one asked for, or the one a person would look for first. */
const ONE: Record<string, (p: Program, of: string) => string | undefined> = {
  "home/orchard": (p, of) => (index(p).orchard.get(of) ?? p.orchards[0])?.id,
  "home/plant": (p, of) => (index(p).plant.get(of) ?? p.plants[0])?.id,
  "home/trait": (p, of) => (index(p).trait.get(of) ?? p.traits.find((t) => t.kind === "height or volume") ?? p.traits.find((t) => t.kind !== "date") ?? p.traits[0])?.id,
  "results/trait": (p, of) => (index(p).trait.get(of) ?? p.traits.find((t) => t.kind === "size" && yearsMeasured(p, t.id, yearsOf(p)).length) ?? p.traits.find((t) => t.kind !== "date") ?? p.traits[0])?.id,
  "training/run": (p, of) => (index(p).run.get(of) ?? p.sweeps.find((x) => x.id === of) ?? p.runs.find((x) => x.state === "running") ?? p.runs.filter((x) => x.model).sort((a, b) => (a.on < b.on ? 1 : -1))[0])?.id,
  "training/model": (p, of) => (index(p).model.get(of) ?? p.models.find((x) => (x.task === "keypoints" || x.task === "segmentation") && x.state === "here") ?? p.models.find((x) => x.inUse))?.id,
};
/** An address as this program can show it. Where there is nothing for a page to be of, it is the page that lists such things. */
export function settled(here: Here, p: Program): Here {
  if (!p.institution && here.page !== HOME) return { ...here, page: HOME, of: undefined, at: undefined };
  if (here.page === "annotate/image") { const of = here.of ?? firstImage(p, viewOf(p, here)); return { ...here, of: imageOf(p, of ?? "")?.id ?? of }; }
  if (here.page === "annotate/cloud" && !here.of) return { ...here, of: cloudInHand(p, here, viewOf(p, here))?.id };
  const one = ONE[here.page];
  if (!one) return here;
  const of = one(p, here.of ?? "");
  return of ? (of === here.of ? here : { ...here, of, at: undefined }) : { ...here, page: rowOf(here.page), of: undefined, at: undefined };
}

/** The one command a page is there to do, drawn last and in green. */
export const MAIN: Record<string, string> = {
  views: "Save view", "home/overview": "Import", "home/orchards": "Import", "home/orchard": "Plan capture", "home/plant": "Show in orchard", "home/images": "Import", "home/traits": "Confirm", "home/trait": "Confirm", "home/reference": "Import",
  "home/capture": "Plan capture", "home/plan": "Ask Agent", "home/settings": "Connect", "annotate/image": "Complete", "annotate/cloud": "Accept", "annotate/queue": "Review", "annotate/subjects": "Add subject", "annotate/labels": "Label",
  "training/runs": "New training run", "training/run": "New training run", "training/new": "Start training", "training/models": "New training run", "training/model": "Run inference", "inference/runs": "Run inference", "inference/new": "Run inference", "inference/predictions": "Review",
  "results/traits": "Export", "results/trait": "Export", "results/evaluation": "Analyze errors", "results/selections": "Export", "results/exports": "Export",
};
/** Whether a command is a page's own: no page has it as its main command, or a page of the same place does. A step of another place is drawn only beside its words, as the way there. */
export const isOwn = (command: string, page: string): boolean => { const homes = Object.keys(MAIN).filter((x) => MAIN[x] === command); return !homes.length || homes.some((x) => placeOf(x) === placeOf(page)); };
/** The commands that mend something, each of which also stands beside what it mends, and so the first to leave the row where it is full. */
export const BESIDE = ["Retry", "Relink", "Replace file", "Restore", "Set coordinate system", "Set capture date"];
/** The commands that stand at the top of the window on every page. */
export const ON_TOP = ["Undo", "Redo"];
/** The commands of the filter bar, which stand in it on every page that holds one. */
const BAR = ["Filter", "Clear filter"];
/** The commands that stand on the page itself, beside what they act on, and so not in the row. */
const CANVAS = ["Select", "Pan", "Box", "Polygon", "Point", "Mark occluded", "Skip keypoint", "Freehand", "Snap", "Cut", "Add vertex", "Remove vertex", "Merge boxes", "Delete", "Previous image", "Next image", "Previous item", "Next item", "Flag", "Previous flag", "Next flag", "Resolve flag", "Accept all", "Accept", "Edit", "Reject", "Use this answer", "Add layer", "Remove layer", "Change color", "Fit Height", "Fit Width", "Zoom to item"];
export const ON_PAGE: Record<string, string[]> = {
  "annotate/image": [...CANVAS, ...BAR],
  "annotate/cloud": ["Move top", "Move ground", "Cut", "Classify points", "Previous plant", "Next plant"],
  "home/overview": ["Switch person", "Save view", "Clear view"],
  "home/history": BAR, "annotate/queue": BAR, "results/traits": BAR, "results/trait": BAR,
  "training/new": ["All parameters", "Reset", "Label", "Approve", "Return"], "inference/new": ["All parameters", "Reset", "Approve", "Return"],
  "inference/runs": ["New training run"], "inference/predictions": ["New training run", ...BAR], "results/evaluation": ["Label"],
  "home/plan": ["Edit step", "Add step", "Remove step", "Add instruction"],
  "annotate/subjects": ["Change color", "Compare"],
  views: ["Rename", "Remove"],
  "home/orchards": BAR, "home/orchard": BAR, "home/images": BAR, "annotate/labels": BAR, "training/runs": BAR, "training/models": BAR, "results/selections": BAR,
  "home/trait": ["Import", "Ask Agent"],
};
