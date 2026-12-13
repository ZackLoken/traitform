import { act } from "../app/act";
import { turn, useApp } from "../app/store";
import { type CloudMark, type Height, index, plantHigh, plotName, type Program, type Raster, ref, yearOf } from "../program";
import { cloudInHand, treeIn, viewOf } from "../states";
import { pickTool } from "./view";

/** What a person's hand changes on a plant in a point cloud or a height model: its top, the ground under it, what is cut off it and what its points are. */

export interface Seen { p: Program; r: Raster; id: string; key: string; year: number; high: number; set: Height | undefined }
/** The plant in hand on the 3D page, with what a person set for it. */
export function seenNow(): Seen | null {
  const { program: p, here } = useApp.getState();
  const r = here.page === "annotate/cloud" ? cloudInHand(p, here, viewOf(p, here)) : undefined;
  const id = r ? treeIn(p, r, here.at) : "";
  const x = index(p).plant.get(id);
  if (!r || !x) return null;
  const year = yearOf(r.day);
  return { p, r, id, key: `${id}/${year}`, year, high: plantHigh(p, x, year), set: p.heights.get(`${id}/${year}`) };
}
/** Write a change to the height of the plant in hand. */
function write(what: string, more: Partial<Height>, joins?: string): void {
  const s = seenNow();
  if (!s) return;
  act(what, ref("plant", s.id), (p) => ({ heights: new Map(p.heights).set(s.key, { top: s.high, ground: 0, ...p.heights.get(s.key), by: p.me ?? "", on: p.today, rejected: false, ...more }) }), joins);
}
/** Move the top and ground lines of the plant in hand. */
export const setLines = (top: number, ground: number): void => { const s = seenNow(); write("Moved the top and ground of", { top, ground }, `height ${s?.key}`); };
/** Take what lies beyond a line, seen from above, off the plant. */
export const cutOff = (line: Height["cut"]): void => { write("Cut", { cut: line }); pickTool("Select"); };
/** Classify points of the plant in hand. */
export const classify = (mark: CloudMark): void => write("Classified points of", { marks: [...(seenNow()?.set?.marks ?? []), mark] });

/** The living plants of the orchard in the order they stand. */
const standing = (s: Seen) => (index(s.p).plantsIn.get(s.r.orchard) ?? []).filter((x) => x.state === "alive" && x.nth === 1);
/** How many plants of a raster's orchard have a height looked at in its year. */
export const reviewedIn = (p: Program, r: Raster): number => (index(p).plantsIn.get(r.orchard) ?? []).filter((x) => p.heights.has(`${x.id}/${yearOf(r.day)}`)).length;
/** Rule on the height as it stands, and go on to the next plant nobody has looked at. */
function rule(rejected: boolean): void {
  const s = seenNow();
  if (!s) return;
  write(rejected ? "Rejected the height of" : "Accepted the height of", { rejected });
  const all = standing(s);
  const at = all.findIndex((x) => x.id === s.id);
  const next = [...all.slice(at + 1), ...all.slice(0, at)].find((x) => !s.p.heights.has(`${x.id}/${s.year}`));
  pickTool("Select");
  if (next) turn({ at: next.id }, true);
}
/** Accept the height of the plant in hand and go on. */
export const acceptHeight = (): void => rule(false);
/** Reject the height of the plant in hand and go on. */
export const rejectHeight = (): void => rule(true);
/** Why the height of the plant in hand cannot be ruled on. */
export const notRead = (): string | null => { const s = seenNow(); return !s ? "No plant is selected" : s.r.here ? null : "File not found: it was moved or deleted"; };
/** The plot of the plant in hand. */
export const plotNow = (): string => { const s = seenNow(); const x = s && index(s.p).plant.get(s.id); return x ? plotName(x) : ""; };
