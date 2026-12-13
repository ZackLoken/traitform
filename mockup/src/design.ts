import program from "@design/program.yaml";
import screens from "@design/screens.yaml";

/** The design's own files, typed: what a program holds with the words of each state, and the pages. */

export interface Cell {
  never?: string;
  nothing?: string;
  in: string;
  at: string;
  says: string;
  step?: string;
  opens?: string;
  end?: string;
}

interface Part {
  part: string;
  cells: Record<string, Cell>;
  also?: (Cell & { state: string })[];
}

export interface PageRow {
  id: string;
  place: string;
  name: string;
  row: string;
  scope?: string;
  acts: string[];
}

export const PARTS = program.parts as Part[];
/** A page that can leave something out can take it in again. */
const bothWays = (acts: string[]): string[] => (acts.includes("Include") ? acts : acts.flatMap((x) => (x === "Exclude" ? [x, "Include"] : [x])));
/** Every page of `screens.yaml`, with the commands it acts with. */
export const PAGES = (screens.pages as PageRow[]).map((x) => ({ ...x, acts: bothWays(x.acts) }));
/** Whether a page stands in its place's row. The rest open from a name. */
export const inRow = (x: PageRow): boolean => x.row === "yes";
export const PANES = screens.panes as PageRow[];
/** How large each made-up program is. */
export const SIZES = program.programs as unknown as Record<"small" | "large", Record<string, number>>;

const CELLS = new Map<string, Cell>(
  PARTS.flatMap((p) => [
    ...Object.entries(p.cells).map(([state, c]) => [`${p.part}/${state}`, c] as const),
    ...(p.also ?? []).map((c) => [`${p.part}/${c.state}`, c] as const),
  ]),
);

/** What a screen says of a part in a state, as `program.yaml` has it. */
export function cellOf(key: string): Cell {
  const cell = CELLS.get(key);
  if (!cell?.says) throw new Error(`program.yaml has no words for ${key}`);
  return cell;
}

/** The row of `screens.yaml` for a page or pane; it throws for a page the file has not. */
export const pageRow = (id: string): PageRow => {
  const found = [...PAGES, ...PANES].find((p) => p.id === id);
  if (!found) throw new Error(`screens.yaml has no page ${id}`);
  return found;
};
