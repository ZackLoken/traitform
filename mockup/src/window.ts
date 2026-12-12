import { create } from "zustand";

import type { Kind, Ref } from "./content/types";
import type { FactTable } from "./decisions/types";

/** The parts of the window a layout places: what stands in a pane, and how one is asked for. */

export type PaneId = "layers" | "project" | "details" | "agent" | "notifications" | "help" | "form";

export const PANE_NAMES: Record<Exclude<PaneId, "form">, string> = {
  layers: "Layers",
  project: "Project",
  details: "Details",
  agent: "TCIP Agent",
  notifications: "Notifications",
  help: "Help",
};

/** Something open in the middle of the window or under it. */
export type Doc =
  | { kind: "photo" }
  | { kind: "run"; run: string }
  | { kind: "facts"; table: FactTable }
  | { kind: "file"; file: string }
  | { kind: "all"; thing: Kind }
  | { kind: "links"; of: Ref; way: "rests" | "used"; word: string }
  | { kind: "history" };

/** What each layout's shell offers the rest of the application. */
export interface Frame {
  openPane: (id: PaneId, name?: string) => void;
  closePane: (id: PaneId) => void;
  openDoc: (id: string, name: string, doc: Doc, below?: boolean) => void;
}

interface Win {
  frame: Frame | null;
  /** The panes on the screen now, which the layout keeps current. */
  open: string[];
}

export const useWin = create<Win>()(() => ({ frame: null, open: [] }));

/** The shell in place. Every caller runs after it has mounted. */
export function frame(): Frame {
  const now = useWin.getState().frame;
  if (!now) throw new Error("No layout is mounted");
  return now;
}
