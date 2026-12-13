/** The areas of an orchard that an orthomosaic is completed by. */
import type { Orchard, Plant } from "./types";

/** A piece of an orchard: its number, and the rows and the places in them it holds. */
export interface Area { n: number; row: [number, number]; col: [number, number] }
/** The pieces an orthomosaic of an orchard is completed by. */
export function areasOf(o: Orchard): Area[] {
  const [down, across] = [Math.min(o.rows, 4), Math.min(o.perRow, 6)];
  const part = (all: number, of: number, i: number): [number, number] => [Math.round((i * all) / of), Math.round(((i + 1) * all) / of) - 1];
  return Array.from({ length: down * across }, (_, i) => ({ n: i + 1, row: part(o.rows, down, Math.floor(i / across)), col: part(o.perRow, across, i % across) }));
}
/** Whether a plant stands in an area. */
export const inArea = (a: Area, x: Plant): boolean => x.row >= a.row[0] && x.row <= a.row[1] && x.col >= a.col[0] && x.col <= a.col[1];
