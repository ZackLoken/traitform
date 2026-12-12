import { create } from "zustand";

import { changed, emptyProgram, historyOf, largeProgram, type Names, type Photo, type Program, type Ref, smallProgram, troubledProgram, watched } from "../program";
import type { Step } from "./act";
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
  /** The changes made here, the last one last, and those taken back, the next one first. */
  past: Step[];
  ahead: Step[];
}

/** The last thing the person did before the program was opened here, which can still be taken back. */
const pastOf = (p: Program): Step[] => (p.lately ? [{ name: p.lately.name, of: p.lately.of, before: p.lately.before, after: Object.fromEntries(Object.keys(p.lately.before).map((key) => [key, p[key as keyof Program]])), from: changed(p, p.lately.before), to: p }] : []);

let names: Names;
let photos: Photo[] = [];
type Made = Pick<App, "program" | "past" | "ahead">;
const made = new Map<string, Made>();
const keyOf = (here: Here): string => `${here.program}/${here.photos}`;
function programOf(here: Here): Made {
  const key = keyOf(here);
  const taken = here.photos === "drawn" ? [] : photos;
  const had = made.get(key);
  if (had) return had;
  const bare = watched(here.program === "large" ? largeProgram(names, taken) : here.program === "trouble" ? troubledProgram(names, taken) : here.program === "small" ? smallProgram(names) : emptyProgram(here.program, names));
  const program = changed(bare, { done: historyOf(bare) });
  const own = { program, past: pastOf(program), ahead: [] };
  made.set(key, own);
  return own;
}
/** Keep what was done in this program for when it is opened again. */
export const keep = (): void => { const { here, program, past, ahead } = useApp.getState(); made.set(keyOf(here), { program, past, ahead }); };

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
    const now = programOf(asked);
    const here = settled(asked, now.program);
    window.history.replaceState({ depth }, "", writeHere(here));
    useApp.setState({ ...fresh, here, ...now, depth });
  };
  useApp.setState({ hand: null, heights: {}, folded: [], last: {} });
  arrive(0);
  useApp.setState(({ program }) => ({ wide: program.column ?? PANE }));
  window.addEventListener("popstate", (e) => arrive((e.state as { depth?: number } | null)?.depth ?? 0));
}

const SHUT = { ask: undefined, about: undefined };
const OPENED = { of: undefined, at: undefined, subject: undefined, by: undefined, find: undefined, ...SHUT };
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
  const now = programOf(next);
  useApp.setState(({ last, wide }) => ({ ...fresh, here: next, ...now, depth: 0, last: more.program ? {} : last, wide: more.program ? (now.program.column ?? PANE) : wide }));
}

export const pane = (id: string): void => {
  const { here } = useApp.getState();
  turn({ panes: here.panes.includes(id) ? here.panes.filter((x) => x !== id) : [...here.panes, id] });
};
export const setMe = (me: string): void => { useApp.setState(({ program }) => ({ program: changed(program, { me }) })); keep(); };
/** Open a command's dialog over the page, on the things it is about. Going on from the page shuts it. */
export const ask = (name: string, about: Ref[] = []): void => turn({ ask: name, about: about.map((x) => `${x.kind}:${x.id}`).join(",") || undefined }, true);
export const shut = (): void => turn(SHUT, true);
