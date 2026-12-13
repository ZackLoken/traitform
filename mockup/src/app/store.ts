/** The application's state: the program open, where the window is, History, and the moves that change them. */
import { create } from "zustand";

import { changed, emptyProgram, grownProject, historyOf, projectNow, largeProgram, type Names, pageOf, type Photo, type Program, type Ref, smallProgram, troubledProgram, watched } from "../program";
import type { Step } from "./act";
import { placeOf, settled } from "./places";
import { type Canvas, type Draft, FRESH } from "../canvas/state";
import { type Here, homeOf, readHere, type To, writeHere } from "./here";

/** How an image is looked at: how far in, and what stands in the middle. */
export interface Look { fit: "all" | "height" | "width"; zoom: number; x: number; y: number }
export const WHOLE: Look = { fit: "all", zoom: 1, x: 0.5, y: 0.5 };

interface App {
  here: Here;
  program: Program;
  /** How many steps back there are inside the application. */
  depth: number;
  canvas: Canvas;
  /** What a hand is drawing or dragging, before it is a change. */
  draft: Draft | null;
  look: Look;
  /** Why the key pressed last did nothing, for as long as it is said. */
  refused: string;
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
  /** The conversation that is open, and how many steps of the canned one were taken. */
  chat?: string;
  stepped: number;
  /** What is being written to the agent. */
  asking: string;
  /** Whether a drag over the field picks plants. */
  picking: boolean;
}

/** The last thing the person did before the program was opened here, which can still be taken back. */
const pastOf = (p: Program): Step[] => (p.lately ? [{ name: p.lately.name, of: p.lately.of, at: pageOf(p, p.lately.of) ?? { page: "project/overview" }, before: p.lately.before, after: Object.fromEntries(Object.keys(p.lately.before).map((key) => [key, p[key as keyof Program]])), from: changed(p, p.lately.before), to: p }] : []);

let names: Names;
let photos: Photo[] = [];
type Made = Pick<App, "program" | "past" | "ahead">;
const made = new Map<string, Made>();
/** Each program as it was first made here. */
const bare = new Map<string, Made>();
/** The key a made program is kept under. */
const keyOf = (here: Here): string => `${here.program}/${here.photos}/${here.project ?? ""}`;
/** The program of an address, made once and then kept. */
function programOf(here: Here): Made {
  const key = keyOf(here);
  const taken = here.photos === "drawn" ? [] : photos;
  const had = made.get(key);
  if (had) return had;
  if (here.project) return otherOf(here);
  const built = watched(here.program === "large" ? largeProgram(names, taken) : here.program === "trouble" ? troubledProgram(names, taken) : here.program === "small" ? smallProgram(names) : emptyProgram(here.program, names));
  const program = changed(built, { done: historyOf(built) });
  const own = { program, past: pastOf(program), ahead: [] };
  made.set(key, own);
  bare.set(key, own);
  return own;
}
/** Another project of the list, made when it is first opened. What is not in the list is the program's own. */
function otherOf(here: Here): Made {
  const own = programOf({ ...here, project: undefined });
  const row = own.program.projects.find((x) => x.id === here.project);
  if (!row) return own;
  const id = here.program === "first" ? "empty" : here.program;
  const base = { ...emptyProgram("empty", names), id, me: own.program.me, people: own.program.people, open: row.id, projects: own.program.projects };
  const grown = grownProject(names, base, row);
  const program = changed(watched(grown), { done: [{ id: "h1", on: row.images ? "2025-02-03" : base.today, by: base.me ?? "", what: "Created the project", of: { kind: "project", id: row.id } }] });
  const made_ = { program, past: [], ahead: [] };
  made.set(keyOf(here), made_);
  return made_;
}
/** Open a project of the list. The list itself, the people and who is at work come along. */
export function openProject(id: string): void {
  const { here, program } = useApp.getState();
  if (id === program.open) { go({ page: "project/overview" }); return; }
  const listed = program.projects.map((x) => ({ ...projectNow(program, x), ...(x.id === id ? { opened: program.today } : {}) }));
  keep();
  const next: Here = { ...here, ...OPENED, project: id === "here" && here.program !== "first" ? undefined : id, page: "project/overview", orchards: [], years: [] };
  const own = made.get(keyOf({ ...here, project: undefined }));
  if (own) made.set(keyOf({ ...here, project: undefined }), { ...own, program: changed(own.program, { projects: listed, people: program.people, me: program.me }) });
  const now = programOf(next);
  const shown = { ...now, program: changed(now.program, { projects: listed, people: program.people, me: program.me, today: program.today }) };
  window.history.pushState({ depth: 0 }, "", writeHere(next));
  useApp.setState({ ...fresh, here: next, ...shown, depth: 0, last: {}, hand: null });
  keep();
}
/** Make a project and open it. */
export function createProject(name: string, person?: string): void {
  const { program } = useApp.getState();
  const id = `project-${program.projects.length + 1}`;
  const row = { id, name, place: "This computer", crops: [], orchards: 0, images: 0, opened: program.today, state: "here" as const };
  const people = person ? [...program.people, { id: `p${program.people.length + 1}`, name: person, team: "", maySend: true }] : program.people;
  useApp.setState({ program: changed(program, { projects: [...program.projects, row], people, me: program.me ?? people[people.length - 1].id }) });
  openProject(id);
}
/** Put the program back as it was first made, with nothing done in it. */
export function startOver(): void {
  const { here } = useApp.getState();
  const own = bare.get(keyOf({ ...here, project: undefined }));
  for (const key of [...made.keys()]) if (!bare.has(key)) made.delete(key);
  if (own) made.set(keyOf({ ...here, project: undefined }), own);
  if (own) useApp.setState({ ...fresh, ...own, hand: null });
}
/** The made-up names the programs are written with. */
export const namesNow = (): Names => names;
/** Keep what was done in this program for when it is opened again. */
export const keep = (): void => { const { here, program, past, ahead } = useApp.getState(); made.set(keyOf(here), { program, past, ahead }); };

export const useApp = create<App>(() => ({}) as App);
const fresh = { chat: undefined, stepped: 0, asking: "", picking: false, canvas: FRESH, draft: null, look: WHOLE, refused: "" };
/** An image is first seen whole, at the fit the last one was seen at. What was in hand on the last one is let go of. */
const opened = ({ look, canvas }: App, from: Here, to: Here) => (from.page === to.page && from.of === to.of ? {} : { look: { ...WHOLE, fit: look.fit }, draft: null, canvas: { ...canvas, also: [], editing: null } });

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
    const was = useApp.getState();
    const same = was.here && keyOf(was.here) === keyOf(here);
    useApp.setState({ ...(same ? { picking: false, ...opened(was, was.here, here) } : fresh), here, ...now, depth });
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
  const { here, depth, program } = useApp.getState();
  const next = settled({ ...here, ...OPENED, ...to }, program);
  if (writeHere(next) === writeHere(here)) return;
  window.history.pushState({ depth: depth + 1 }, "", writeHere(next));
  useApp.setState((s) => ({ here: next, depth: depth + 1, last: { ...s.last, ...left(here) }, ...opened(s, here, next) }));
}
/** Change what is in hand on the page without leaving it. */
export function turn(more: Partial<Omit<To, "page">>, over = false): void {
  const { here, depth } = useApp.getState();
  const next = { ...here, ...more };
  window.history[over ? "replaceState" : "pushState"]({ depth: over ? depth : depth + 1 }, "", writeHere(next));
  useApp.setState((s) => ({ here: next, depth: over ? depth : depth + 1, ...opened(s, here, next) }));
}
/** Go back to where the window was. */
export const back = (): void => window.history.back();

/** Turn one of the mockup's own switches. Another program opens on its own first page. */
export function change(more: Partial<Pick<Here, "version" | "layout" | "program" | "theme">>): void {
  const { here } = useApp.getState();
  const next: Here = { ...here, ...more, ...(more.program ? { ...OPENED, page: homeOf(more.program), project: undefined, orchards: [], years: [], panes: [] } : {}) };
  window.history.pushState({ depth: 0 }, "", writeHere(next));
  const now = programOf(next);
  useApp.setState(({ last, wide }) => ({ ...fresh, here: next, ...now, depth: 0, last: more.program ? {} : last, wide: more.program ? (now.program.column ?? PANE) : wide }));
}

/** Open a pane, or shut it where it is open. */
export const pane = (id: string): void => {
  const { here } = useApp.getState();
  turn({ panes: here.panes.includes(id) ? here.panes.filter((x) => x !== id) : [...here.panes, id] });
};
/** Put a new person on the list, who is then at work. */
export function addPerson(name: string): void {
  const id = `p${useApp.getState().program.people.length + 1}`;
  useApp.setState(({ program }) => ({ program: changed(program, { me: id, people: [...program.people, { id, name, team: "", maySend: false }] }) }));
  keep();
}
/** Change who is at work. */
export const setMe = (me: string): void => { useApp.setState(({ program }) => ({ program: changed(program, { me }) })); keep(); };
/** Open a command's dialog over the page, on the things it is about. Going on from the page shuts it. */
export const ask = (name: string, about: Ref[] = [], more: string[] = []): void => turn({ ask: name, about: [...about.map((x) => `${x.kind}:${x.id}`), ...more].join(",") || undefined }, true);
/** Shut the dialog over the page. */
export const shut = (): void => turn(SHUT, true);
