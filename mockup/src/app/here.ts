/** Where the window is: the mockup's switches, the page, what it is of, the scope and the panes, read from and written to the address. */
import { PAGES } from "../design";
import type { ProgramId } from "../program";

/** Where a person is and what they have in hand, as the address holds it. */
export interface Here {
  version: number;
  layout: "A" | "B" | "C";
  program: ProgramId;
  theme: "dark" | "light";
  photos: "all" | "drawn";
  /** Another project of the program than its own, where one was opened. */
  project?: string;
  page: string;
  /** The thing the page is of, or the one in hand on it. */
  of?: string;
  /** What is picked inside it: a plant, an item on an image, the second of two compared. */
  at?: string;
  subject?: string;
  /** How a page gathers or colors what it shows. */
  by?: string;
  find?: string;
  /** What is typed in Search while it is open, which may be nothing yet. */
  search?: string;
  /** The command whose dialog is open, and what it is about. */
  ask?: string;
  about?: string;
  /** What is in view: what is selected on each level of the three ladders, place, plants and time. Nothing selected on a ladder is all of it. */
  farms: string[]; orchards: string[];
  crops: string[]; families: string[]; accessions: string[]; plants: string[];
  years: number[]; dates: string[];
  panes: string[];
}
/** The levels of each ladder of what is in view, each a key of the address. */
export const LADDERS = { place: ["farms", "orchards"], plants: ["crops", "families", "accessions", "plants"], time: ["years", "dates"] } as const;
export type Level = (typeof LADDERS)[keyof typeof LADDERS][number];
/** What is selected on every level: nothing, so everything is in view. */
export const NO_VIEW: Pick<Here, Level> = { farms: [], orchards: [], crops: [], families: [], accessions: [], plants: [], years: [], dates: [] };
/** Somewhere to go: a page, with what it opens on. The rest stays as it is. */
export type To = Pick<Here, "page"> & Partial<Pick<Here, "of" | "at" | "subject" | "by" | "find" | "search" | "ask" | "about" | Level | "panes">>;

const PROGRAMS: ProgramId[] = ["first", "empty", "small", "large", "trouble"];
export const VERSIONS: Record<number, string> = {
  2: "Values suggested, you edit", 3: "Summary first, you edit", 4: "Agent offers options, you select", 5: "Agent proposes, you approve",
};
export const LAYOUTS: Record<Here["layout"], string> = { A: "Work on top", B: "Tree with tabs", C: "Field map first" };
export const PROGRAM_NAMES: Record<ProgramId, string> = { first: "Before the first project", empty: "Nothing yet", small: "Small", large: "Large", trouble: "Large, with trouble" };
/** The versions and layouts there are so far. */
export const DRAWN = { versions: [3], layouts: ["A", "B", "C"] as Here["layout"][] };

/** The parts of a comma-separated value. */
const listed = (text: string | null): string[] => (text ? text.split(",") : []);
/** The page a program opens on. */
export const homeOf = (program: ProgramId): string => (program === "first" ? "projects" : "project/overview");

/** Where the window is, read from its address. */
export function readHere(search: string): Here {
  const q = new URLSearchParams(search);
  const one = <T extends string>(key: string, all: readonly T[], otherwise: T): T => (all.includes(q.get(key) as T) ? (q.get(key) as T) : otherwise);
  const program = one("program", PROGRAMS, "large");
  const page = one("page", PAGES.map((x) => x.id), homeOf(program));
  return {
    version: Number(one("version", DRAWN.versions.map(String), "3")), layout: one("layout", DRAWN.layouts, "A"), program, theme: one("theme", ["dark", "light"], "dark"), photos: one("photos", ["all", "drawn"], "all"), page,
    project: q.get("project") ?? undefined, of: q.get("of") ?? undefined, at: q.get("at") ?? undefined, subject: q.get("subject") ?? undefined, by: q.get("by") ?? undefined, search: q.get("search") ?? undefined, find: q.get("find") ?? undefined, ask: q.get("ask") ?? undefined, about: q.get("about") ?? undefined,
    farms: listed(q.get("farms")), orchards: listed(q.get("orchards")), crops: listed(q.get("crops")), families: listed(q.get("families")), accessions: listed(q.get("accessions")), plants: listed(q.get("plants")),
    years: listed(q.get("years")).map(Number), dates: listed(q.get("dates")), panes: listed(q.get("panes")),
  };
}

/** The address of where the window is, leaving out what is not set. */
export function writeHere(here: Here): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(here)) {
    if (value === undefined || (value === "" && key !== "search") || (Array.isArray(value) && !value.length) || (key === "photos" && value === "all")) continue;
    q.set(key, String(value));
  }
  return `?${q.toString().replace(/%2F/g, "/").replace(/%2C/g, ",").replace(/%3A/g, ":")}`;
}
