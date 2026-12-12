import { create } from "zustand";

import { emptyProgram, largeProgram, type Names, type Photo, type Program, type Ref, smallProgram, troubledProgram } from "../program";
import { placeOf, settled } from "./places";
import { type Here, homeOf, readHere, type To, writeHere } from "./here";

/** How an image is looked at: how far in, and what stands in the middle. */
export interface Look { fit: "all" | "height" | "width"; zoom: number; x: number; y: number }
export const WHOLE: Look = { fit: "all", zoom: 1, x: 0.5, y: 0.5 };

interface App {
  here: Here;
  program: Program;
  /** How many steps back there are inside the application. */
  depth: number;
  tool: "Select" | "Pan";
  look: Look;
  searching: boolean;
  /** The thing the page has in hand: the row that is picked, or the page's own thing. */
  hand: Ref | null;
  /** The share of the right column each pane takes, and the ones folded to their head. */
  heights: Record<string, number>;
  folded: string[];
  wide: number;
  /** The page last used in each place. */
  last: Record<string, To>;
}

let names: Names;
let photos: Photo[] = [];
const made = new Map<string, Program>();
function programOf(here: Here): Program {
  const key = `${here.program}/${here.photos}`;
  const own = here.photos === "drawn" ? [] : photos;
  const had = made.get(key);
  if (had) return had;
  const program = here.program === "large" ? largeProgram(names, own) : here.program === "trouble" ? troubledProgram(names, own) : here.program === "small" ? smallProgram(names) : emptyProgram(here.program, names);
  made.set(key, program);
  return program;
}

export const useApp = create<App>(() => ({}) as App);
const fresh = { tool: "Select" as const, look: WHOLE, searching: false };

/** The first width of the column of panes, in pixels, from the design sheet. */
export const PANE = 320;
/** The page a person leaves is the one its place opens on next. */
const left = ({ page, of, at, subject, by, find }: Here): Record<string, To> => ({ [placeOf(page)]: { page, of, at, subject, by, find } });

/** Build the program the address asks for and show it. */
export function start(named: Names, taken: Photo[]): void {
  names = named;
  photos = taken;
  const arrive = (depth: number) => {
    const asked = readHere(window.location.search);
    const program = programOf(asked);
    const here = settled(asked, program);
    window.history.replaceState({ depth }, "", writeHere(here));
    useApp.setState({ ...fresh, here, program, depth });
  };
  useApp.setState({ hand: null, heights: {}, folded: [], last: {} });
  arrive(0);
  useApp.setState(({ program }) => ({ wide: program.column ?? PANE }));
  window.addEventListener("popstate", (e) => arrive((e.state as { depth?: number } | null)?.depth ?? 0));
}

const OPENED = { of: undefined, at: undefined, subject: undefined, by: undefined, find: undefined };
/** Go to a page. What is chosen at the top and the open panes come along; what was in hand on the last page does not. */
export function go(to: To): void {
  const { here, depth, look, program } = useApp.getState();
  const next = settled({ ...here, ...OPENED, ...to }, program);
  if (writeHere(next) === writeHere(here)) return;
  window.history.pushState({ depth: depth + 1 }, "", writeHere(next));
  useApp.setState(({ last }) => ({ here: next, depth: depth + 1, searching: false, last: { ...last, ...left(here) }, look: next.of === here.of && next.page === here.page ? look : WHOLE }));
}
/** Change what is in hand on the page without leaving it. */
export function turn(more: Partial<Omit<To, "page">>, over = false): void {
  const { here, depth } = useApp.getState();
  const next = { ...here, ...more };
  window.history[over ? "replaceState" : "pushState"]({ depth: over ? depth : depth + 1 }, "", writeHere(next));
  useApp.setState({ here: next, depth: over ? depth : depth + 1 });
}
export const back = (): void => window.history.back();

/** Turn one of the mockup's own switches. Another program opens on its own first page. */
export function change(more: Partial<Pick<Here, "version" | "layout" | "program" | "theme">>): void {
  const { here } = useApp.getState();
  const next: Here = { ...here, ...more, ...(more.program ? { ...OPENED, page: homeOf(more.program), orchards: [], years: [], panes: [] } : {}) };
  window.history.pushState({ depth: 0 }, "", writeHere(next));
  const program = programOf(next);
  useApp.setState(({ last, wide }) => ({ ...fresh, here: next, program, depth: 0, last: more.program ? {} : last, wide: more.program ? (program.column ?? PANE) : wide }));
}

export const pane = (id: string): void => {
  const { here } = useApp.getState();
  turn({ panes: here.panes.includes(id) ? here.panes.filter((x) => x !== id) : [...here.panes, id] });
};
export const setMe = (me: string): void => useApp.setState(({ program, here }) => { const next = { ...program, me }; made.set(`${here.program}/${here.photos}`, next); return { program: next }; });
