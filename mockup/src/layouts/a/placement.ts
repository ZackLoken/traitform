import type { CommandId } from "../../commands/registry";

/** What stands in a group that is no command: the choice of what is drawn next, and the
 *  selected shape's value. */
export type Extra = "next" | "value";

export interface Group {
  name: string;
  /** Its main commands, as large icons over their names. */
  large?: CommandId[];
  /** The others, as small icons beside their names, three to a column. */
  small?: CommandId[];
  extra?: Extra;
}

export interface RibbonTab {
  id: string;
  name: string;
  groups: Group[];
}

/** Where each command stands in layout A. A command is in one group alone. */
export const RIBBON: RibbonTab[] = [
  {
    id: "project",
    name: "Project",
    groups: [
      { name: "Projects", large: ["openProject"], small: ["newProject", "fromFile"] },
      { name: "Photos", large: ["addPhotos"], small: ["setDate", "addPlants"] },
      { name: "Traits", large: ["confirm"] },
      { name: "This project", small: ["rename", "changeSite", "removeProject"] },
    ],
  },
  {
    id: "label",
    name: "Label",
    groups: [
      { name: "Draw", large: ["select"], small: ["pan", "box", "polygon"] },
      {
        name: "Polygon",
        small: ["freehand", "snap", "cut", "addPoint", "removePoint"],
      },
      { name: "Next shape", extra: "next" },
      { name: "Changes", large: ["undo", "redo"] },
      { name: "Find shapes", large: ["find"], small: ["nextToLabel"] },
      {
        name: "Labels",
        large: ["addLabels"],
        small: ["addSubject", "removeLabels", "labelsAlone"],
      },
    ],
  },
  {
    id: "train",
    name: "Train",
    groups: [
      { name: "Start", large: ["newRun"], small: ["tune"] },
      { name: "Runs", large: ["compare"], small: ["stop", "clear"] },
    ],
  },
  {
    id: "model",
    name: "Run a model",
    groups: [
      { name: "Start", large: ["runModel"] },
      { name: "Models", large: ["check", "misses"], small: ["addModel"] },
    ],
  },
  {
    id: "results",
    name: "Results",
    groups: [{ name: "Out", large: ["exportData"] }],
  },
];

/** The tab that comes with a selected shape and leaves with it. */
export const SELECTION_GROUPS: Group[] = [
  { name: "Value", extra: "value" },
  { name: "Shape", large: ["zoomToItem"], small: ["deleteShape"] },
];
