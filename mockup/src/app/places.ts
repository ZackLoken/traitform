import { inRow, PAGES, pageRow } from "../design";

/** How layout A gets to a page: its place on top, and the row under it. */

export const PLACES = [...new Set(PAGES.map((x) => x.place).filter((x) => x !== "none"))];
export const pagesOf = (place: string): string[] => PAGES.filter((x) => x.place === place && inRow(x)).map((x) => x.id);
export const placeOf = (page: string): string => pageRow(page).place;

/** The page of the row that leads to one that has no row of its own. */
const UNDER: Record<string, string> = {
  "project/orchard": "project/orchards", "project/plant": "project/orchards", "project/trait": "project/traits", "annotate/cloud": "annotate/image", "training/run": "training/runs", "training/new": "training/runs",
  "training/model": "training/models", "inference/new": "inference/runs", "results/trait": "results/traits", "results/evaluation": "results/traits",
};
export const rowOf = (page: string): string => UNDER[page] ?? page;

/** The one command a page is there to do, drawn last and in green. */
export const MAIN: Record<string, string> = {
  projects: "New project", "project/overview": "Import", "project/orchards": "Import", "project/orchard": "Plan capture", "project/plant": "Show in field", "project/images": "Import", "project/traits": "Confirm", "project/trait": "Confirm", "project/reference": "Import",
  "project/capture": "Plan capture", "project/plan": "Ask TCIP Agent", "project/settings": "Connect", "annotate/image": "Complete", "annotate/cloud": "Accept", "annotate/queue": "Review", "annotate/subjects": "New subject", "annotate/labels": "Annotate",
  "training/runs": "New training run", "training/run": "New training run", "training/new": "Start training", "training/models": "New training run", "training/model": "Run inference", "inference/runs": "Run inference", "inference/new": "Run inference", "inference/predictions": "Review",
  "results/traits": "Export", "results/trait": "Export", "results/evaluation": "Analyze errors", "results/selections": "Export", "results/exports": "Export",
};
/** The commands that stand on the page itself, beside what they act on, and so not in the row. */
const CANVAS = ["Select", "Pan", "Box", "Polygon", "Point", "Freehand", "Snap", "Cut", "Add point", "Remove point", "Merge boxes", "Delete", "Previous image", "Next image", "Previous item", "Next item", "Flag", "Previous flag", "Next flag", "Resolve flag", "Accept all", "Accept", "Edit", "Reject", "Use this", "Add layer", "Remove layer", "Change color", "Fit Height", "Fit Width", "Zoom to item"];
export const ON_PAGE: Record<string, string[]> = {
  "annotate/image": CANVAS,
  "annotate/cloud": ["Move top", "Move ground", "Cut", "Classify points", "Previous plant", "Next plant"],
  "project/overview": ["Switch person"],
  "project/history": ["Clear filter"],
  "training/new": ["All parameters", "Reset"], "inference/new": ["All parameters", "Reset"],
  "project/plan": ["Edit step", "Add step", "Remove step", "Add instruction"],
  "annotate/subjects": ["Change color"],
};
