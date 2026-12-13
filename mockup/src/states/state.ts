/** A state, the view the scope gives, and what the pages ask of both. */
import type { Here, To } from "../app/here";
import { cellOf } from "../design";
import { type Capture, captureYear, type Dataset, index, type Orchard, type Program, type Ref, ref, same, yearsOf, mapsIn } from "../program";
import { type Fills, say } from "../words";

/** One state of a thing as a page shows it: which words, what fills them, what it is true of and where a click on it leads. */
export interface State {
  key: string;
  fills: Fills;
  /** The thing it is true of. Without one it is true of the page. */
  on?: Ref;
  /** What the pointer on its words shows: the rule behind them. */
  tip?: string;
  /** Where its words lead: what a count counts, or what the state opens. */
  go?: To;
  /** It is the name the page or the row carries. */
  title?: boolean;
}
/** A state with its words' fills. */
export const st = (key: string, fills: Fills = {}, more: Omit<State, "key" | "fills"> = {}): State => ({ key, fills, ...more });
/** A state when it holds, and nothing when it does not. */
export const when = (holds: unknown, key: string, fills: Fills = {}, more: Omit<State, "key" | "fills"> = {}): State[] => (holds ? [st(key, fills, more)] : []);
/** A state of several things, with its count; nothing when there are none. */
export const many = (n: number, key: string, more: Omit<State, "key" | "fills"> = {}): State[] => when(n > 0, key, { n }, more);

/** The words of a state. */
export const wordsOf = (s: State): string => say(s.key, s.fills);
/** Where a state ends that has no step here: what would change it, and who does that. */
export const endOf = (s: State): string | undefined => { const { end } = cellOf(s.key); return end && `${end[0].toUpperCase()}${end.slice(1)}`; };
/** Whether something is wrong or waits on a person: its cell offers the step that mends it, or is a state of trouble. */
export const asksFor = (s: State): boolean => { const c = cellOf(s.key); return !!c.step || (c.in === "trouble" && !s.title); };

/** Steps that go on with the work, so their states are no trouble. */
const ONWARD = ["Stop", "Restore", "Reset", "Import", "Show changes", "Review", "Label", "Add trait", "Add crop", "Add orchard", "New training run", "Add subject", "New project", "Run inference", "Plan capture", "Build review queue", "Complete", "Switch person", "Ask Agent", "Compare", "Undo", "Connect", "Set status", "Add instruction"];
/** Whether a state is trouble, which is marked and comes first. */
export const isWrong = (s: State): boolean => asksFor(s) && !ONWARD.includes(cellOf(s.key).step ?? "");

/** The part of the program in view: the orchards and years chosen at the top, or all of them. */
export interface View { orchards: Orchard[]; ids: Set<string>; years: number[]; captures: Capture[]; /** The orthomosaics, as captures of their areas. */ maps: Capture[]; whole: boolean }
/** The orchards, years and captures in view. */
export function viewOf(p: Program, here: Pick<Here, "orchards" | "years">): View {
  const orchards = p.orchards.filter((o) => !here.orchards.length || here.orchards.includes(o.id));
  const ids = new Set(orchards.map((o) => o.id));
  const years = yearsOf(p).filter((y) => !here.years.length || here.years.includes(y));
  return { orchards, ids, years, captures: p.captures.filter((c) => (c.orchard ? ids.has(c.orchard) : !here.orchards.length) && years.includes(captureYear(p, c))), maps: mapsIn(p).filter((c) => ids.has(c.orchard) && years.includes(captureYear(p, c))), whole: !here.orchards.length && !here.years.length };
}
/** How many images some captures hold. */
export const imagesIn = (captures: Capture[]): number => captures.reduce((n, c) => n + c.count, 0);

/** Whether a capture's images can be opened: its dataset is found where it was. */
export const lost = (p: Program, captures: Capture[]): Capture[] => captures.filter((c) => ["no drive", "gone", "another", "unreadable"].includes(index(p).dataset.get(c.dataset)?.state ?? "") || index(p).raster.get(c.id)?.here === false);

/** What is wrong with where a dataset lies, besides its drive not being connected. */
export function misplaced(d: Dataset): State[] {
  const on = ref("dataset", d.id);
  return [
    ...when(d.state === "gone", "Dataset/its folder not found", {}, { on }), ...when(d.state === "moved", "Dataset/found in another place", { name: d.moved }, { on }),
    ...when(d.state === "another", "Dataset/another dataset stands in its place", {}, { on }), ...when(d.state === "unreadable", "Dataset/its record will not read", { why: d.why }, { on }),
  ];
}

/** The states of the page itself. */
export const ofPage = (all: State[]): State[] => all.filter((s) => !s.on);
/** The states of one thing. */
export const ofThing = (all: State[], r: Ref): State[] => all.filter((s) => same(s.on, r));
