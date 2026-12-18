/**
 * The words a person reads in the window: the states of the design's `program.yaml` this window
 * shows, copied as they stand there, the names of the pages and places of `screens.yaml`, and the
 * few the window says that neither file holds, each marked as the window's own.
 */

/** A state's words, the command beside them, and where nothing can be done, where it can. */
export interface Cell {
  says: string;
  step?: string;
  end?: string;
}

/** The states of `program.yaml` this window shows, by part and cell, as the file has them. */
export const STATES = {
  "Institution/none": { says: "No institution named yet", step: "Name institution" },
  "Person/none": { says: "What is your name?" },
  "Person/changed": { says: "Working as {name}", step: "Switch person" },
  "Year/many": { says: "{n} years" },
  "Year/not captured": { says: "No capture" },
  "Image/many": { says: "{n} images" },
  "Notification/none": { says: "Nothing needs you" },
  "Notification/one": { says: "{n} new" },
  "Notification/many": { says: "{n} new" },
  "Notification/changed": { says: "Earlier" },
  "Problem/one": { says: "{n} problem" },
  "Problem/many": { says: "{n} problems" },
  "Problem/changed": { says: "Resolved {date}" },
  "File/none": { says: "No files yet", end: "they come with the first export or run" },
  "File/many": { says: "{n} files" },
  "File/not_found": { says: "File not found: it was moved or deleted", step: "Open folder" },
  "File/changed": { says: "Edited {date}" },
  "File/cannot be shown here": { says: "No preview", step: "Open folder" },
  "Saved view/none": { says: "No saved views yet" },
  "Trait/none": { says: "No traits added", step: "Add trait" },
} as const satisfies Record<string, Cell>;

/** A state of `STATES`, by its part and cell. */
export type StateKey = keyof typeof STATES;

/** The places of the top bar, in `screens.yaml`'s order. */
export const PLACES = ["Home", "Labeling", "Training", "Inference", "Results"] as const;

/** The pages of Home's row, by their `screens.yaml` id and name. */
export const HOME_ROW = [
  ["home/overview", "Overview"],
  ["home/orchards", "Orchards"],
  ["home/images", "Images"],
  ["home/traits", "Traits"],
  ["home/reference", "Reference measurements"],
  ["home/capture", "Capture plan"],
  ["home/plan", "Agent plan"],
  ["home/history", "History"],
] as const;

/** The builds of `build-map.md` a page or a command of this window waits for, by number. */
const BUILDS = {
  2: "Data in",
  3: "The orchards, the view and the other panes",
  4: "Traits, subjects and capture",
  5: "Labeling in 2D",
  7: "Training",
  8: "Inference",
  9: "Results and sending",
  10: "The agent's process and the whole paths",
} as const;

/** The window's own words: why something waits for a later build. */
export const later = (build: keyof typeof BUILDS): string =>
  `Not built yet. It comes in B${build}, ${BUILDS[build]}.`;

/** The window's own words, which no design file holds. */
export const OWN = {
  firstRunAsks: "Is there a plant database or a field app?",
  noneOfThem: "Neither",
  someOfThem: "A plant database, a field app, or both",
  lengths: "Lengths in",
  areas: "Areas in",
  coordinates: "Coordinate system",
  findCoordinates: "Search by name or EPSG code",
  folderIs: "The institution's folder",
  whoIsWorking: "Who is working?",
  anotherPerson: "Another person",
  download: "Download",
  searchPlants: "Search accessions and families",
  place: "Place",
  plants: "Plants",
  time: "Time",
  ofPlants: ", plants",
  ofImages: ", images",
  everything: "Everything",
  code: "Code",
  withChanges: "with changes",
  lost: "The backend does not answer. Start it again, then Retry.",
  messages: "Messages",
  storeShut: "The store is read only through Traitform",
} as const;

/** A number with its thousands marked. */
export const count = (n: number): string => n.toLocaleString("en-US");

/** A count of things, with the word for one or several. */
export const several = (n: number, one: string, many = `${one}s`): string =>
  `${count(n)} ${n === 1 ? one : many}`;

/** What fills a state's braces: each brace takes the next of its own list. */
export interface Fills {
  n?: number[];
  name?: string[];
  date?: string[];
}

/** The words of a state, its braces filled in turn. Refuses a brace nothing fills. */
export function say(key: StateKey, fills: Fills = {}): string {
  const left: Record<string, (number | string)[]> = {
    n: [...(fills.n ?? [])],
    name: [...(fills.name ?? [])],
    date: [...(fills.date ?? [])],
  };
  return STATES[key].says.replace(/\{(n|name|date)\}/g, (_, brace: string) => {
    const next = left[brace].shift();
    if (next === undefined) throw new Error(`${key} has nothing to fill {${brace}} with`);
    return typeof next === "number" ? count(next) : next;
  });
}

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );

/** The year, the month counted from 0 and the day of an ISO time, on the person's own clock. */
function local(at: string): [number, number, number] {
  const when = new Date(at);
  return [when.getFullYear(), when.getMonth(), when.getDate()];
}

/** The person's own day of an ISO time, its month as a word, as the design sheet writes a date. */
export function day(at: string): string {
  const [year, month, date] = local(at);
  return `${date} ${MONTHS[month]} ${year}`;
}

/** The person's own day of an ISO time as `YYYY-MM-DD`, which a filter's choice holds. */
export function dayKey(at: string): string {
  const [year, month, date] = local(at);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
}

/** A size in bytes, in the largest unit that keeps it at one or more. */
export function size(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let at = 0;
  let n = bytes;
  while (n >= 1000 && at < units.length - 1) {
    n /= 1000;
    at += 1;
  }
  return at === 0 ? several(bytes, "byte") : `${n.toFixed(n < 10 ? 1 : 0)} ${units[at]}`;
}
