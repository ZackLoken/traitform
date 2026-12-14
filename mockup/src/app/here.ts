/** Where the window is: the mockup's switches, the page, what it is of, the scope and the panes, read from and written to the address. */
import { PAGES } from "../design";
import type { Selected, ProgramId } from "../program";

/** Where a person is and what they have in hand, as the address holds it, with what is in view. */
export interface Here extends Selected {
  version: number;
  layout: "A" | "B" | "C";
  program: ProgramId;
  theme: "dark" | "light";
  photos: "all" | "drawn";
  page: string;
  /** The thing the page is of, or the one in hand on it. */
  of?: string;
  /** What is picked inside it: a plant, an item on an image, the second of two compared. */
  at?: string;
  subject?: string;
  /** How a page gathers or colors what it shows. */
  by?: string;
  find?: string;
  /** The chips of the page's filter that narrow its list, each `field:value`. */
  filter: string[];
  /** A filter on plants carried from the page it was set on: that page and its chips, `page|field:value;field:value`. */
  carry?: string;
  /** What is typed in Search while it is open, which may be nothing yet. */
  search?: string;
  /** The command whose dialog is open, and what it is about. */
  ask?: string;
  about?: string;
  panes: string[];
}
/** The levels of each ladder of what is in view, each a key of the address. */
export const LADDERS = { place: ["farms", "orchards", "blocks"], plants: ["crops", "families", "accessions", "plants"], time: ["years", "dates"] } as const satisfies Record<string, readonly (keyof Selected)[]>;
export type Level = keyof Selected;
export { NO_VIEW } from "../program";
/** Somewhere to go: a page, with what it opens on. The rest stays as it is. */
export type To = Pick<Here, "page"> & Partial<Pick<Here, "of" | "at" | "subject" | "by" | "find" | "filter" | "carry" | "search" | "ask" | "about" | Level | "panes">>;

const PROGRAMS: ProgramId[] = ["first", "empty", "small", "large", "trouble"];
export const VERSIONS: Record<number, string> = {
  2: "Values suggested, you edit", 3: "Summary first, you edit", 4: "Agent offers options, you select", 5: "Agent proposes, you approve",
};
export const LAYOUTS: Record<Here["layout"], string> = { A: "Work on top", B: "Tree with tabs", C: "Field map first" };
export const PROGRAM_NAMES: Record<ProgramId, string> = { first: "First run", empty: "Nothing yet", small: "Small", large: "Large", trouble: "Large, with trouble" };
/** The versions and layouts there are so far. */
export const DRAWN = { versions: [3], layouts: ["A", "B", "C"] as Here["layout"][] };

/** The parts of a comma-separated value. */
const listed = (text: string | null): string[] => (text ? text.split(",") : []);
/** The page every program opens on. */
export const HOME = "home/overview";

/** Where the window is, read from its address. */
export function readHere(search: string): Here {
  const q = new URLSearchParams(search);
  const one = <T extends string>(key: string, all: readonly T[], otherwise: T): T => (all.includes(q.get(key) as T) ? (q.get(key) as T) : otherwise);
  const program = one("program", PROGRAMS, "large");
  const page = one("page", PAGES.map((x) => x.id), HOME);
  return {
    version: Number(one("version", DRAWN.versions.map(String), "3")), layout: one("layout", DRAWN.layouts, "A"), program, theme: one("theme", ["dark", "light"], "dark"), photos: one("photos", ["all", "drawn"], "all"), page,
    of: q.get("of") ?? undefined, at: q.get("at") ?? undefined, subject: q.get("subject") ?? undefined, by: q.get("by") ?? undefined, search: q.get("search") ?? undefined, find: q.get("find") ?? undefined, ask: q.get("ask") ?? undefined, about: q.get("about") ?? undefined,
    farms: listed(q.get("farms")), orchards: listed(q.get("orchards")), blocks: listed(q.get("blocks")), crops: listed(q.get("crops")), families: listed(q.get("families")), accessions: listed(q.get("accessions")), plants: listed(q.get("plants")),
    years: listed(q.get("years")).map(Number), dates: listed(q.get("dates")), panes: listed(q.get("panes")), filter: listed(q.get("filter")), carry: q.get("carry") ?? undefined,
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
