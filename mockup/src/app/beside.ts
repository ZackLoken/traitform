/** What the layouts need beyond the address: B's tabs and the tab beside the one in front, and whether C's panel is drawn out to the whole window. */
import { createContext, useContext } from "react";
import { create } from "zustand";

import type { Here, To } from "./here";
import { useApp } from "./store";

/** One tab: where it is, and whether it is kept or passes when the next thing opens. */
export interface Tab { id: number; to: To; kept: boolean }

interface Tabs {
  tabs: Tab[];
  /** The id of the tab in front, and of the one beside it. */
  at: number;
  beside: number | null;
  /** Whether layout C's panel is drawn out to the whole window. */
  drawnOut: boolean;
}

export const useTabs = create<Tabs>(() => ({ tabs: [], at: 0, beside: null, drawnOut: false }));

/** The address of a tab beside the one in front, which the pages drawn in it read in place of the window's own. */
export const HereBeside = createContext<Here | null>(null);
/** Whether a page stands in a pane beside another, two tabs of layout B or layout C's panel beside the field, so that each table keeps its cells whole and scrolls sideways. */
export const useSplit = (): boolean => {
  const layout = useApp((s) => s.here.layout);
  const split = useTabs((s) => s.beside !== null && s.beside !== s.at && s.tabs.some((t) => t.id === s.beside));
  const out = useTabs((s) => s.drawnOut);
  return layout === "B" ? split : layout === "C" && !out;
};
/** Whether the page being drawn is the one beside the tab in front. */
export const useBeside = (): boolean => useContext(HereBeside) !== null;
