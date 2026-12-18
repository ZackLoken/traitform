/**
 * The rules of the filter bar: a list's fields, the chips the address holds for it, and which
 * rows they keep.
 */
import { useWindow } from "../store";

/** The field of a chip that keeps the rows whose name holds its words. */
export const WORDS = "words";

/** A field of a list's rows, and the value of a row in it. */
export interface Field<T> {
  id: string;
  name: string;
  valueOf: (row: T) => { id: string; name: string };
}

/** A list the bar heads: its name in the address, its rows' fields, a row's name, and its words. */
export interface Listed<T> {
  list: string;
  fields: Field<T>[];
  nameOf: (row: T) => string;
  one: string;
  many: string;
}

export interface Chip {
  field: string;
  value: string;
}

/** The chips of `list` the address holds. */
export function chipsOf(filter: string[], list: string): Chip[] {
  return filter.flatMap((spelled) => {
    const [of, rest] = spelled.split("|", 2);
    if (of !== list || rest === undefined) return [];
    const at = rest.indexOf(":");
    return [{ field: rest.slice(0, at), value: rest.slice(at + 1) }];
  });
}

/** The address's chip of `list` for `field` and `value`. */
export const chipOf = (list: string, field: string, value: string): string =>
  `${list}|${field}:${value}`;

/** Whether `row` holds every chip. */
export function keeps<T>(listed: Listed<T>, row: T, chips: Chip[]): boolean {
  return chips.every((chip) =>
    chip.field === WORDS
      ? listed.nameOf(row).toLowerCase().includes(chip.value.toLowerCase())
      : listed.fields.find((f) => f.id === chip.field)?.valueOf(row).id === chip.value,
  );
}

/** The rows of `listed` the chips of its filter bar keep. */
export function useFiltered<T>(listed: Listed<T>, rows: T[]): T[] {
  const filter = useWindow((s) => s.here.filter);
  const chips = chipsOf(filter, listed.list);
  return rows.filter((row) => keeps(listed, row, chips));
}
