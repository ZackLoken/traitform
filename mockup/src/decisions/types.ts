import type { Words } from "../content/types";
import type { State } from "../store";
import type { TableOf } from "../ui/Table";

/** What a person has filled in so far, by field. */
export type Values = Record<string, unknown>;

export interface FactTable extends TableOf {
  title: string;
}

/** The measured facts a field rests on: one or two sentences, and the table that shows them. */
export interface Fact {
  text: Words;
  table?: FactTable;
}

export interface Choice {
  key: string;
  label: string;
  /** Why it cannot be picked. */
  off?: string;
}

interface Base {
  id: string;
  name: string;
  fact: (s: State, v: Values) => Fact;
}

export type Field =
  | (Base & { kind: "choice" | "checks"; choices: (s: State) => Choice[] })
  | (Base & { kind: "number"; placeholder: string; low: number; high: number })
  | (Base & {
      kind: "table";
      columns: string[];
      rows: (s: State) => { key: string; cells: (string | number)[] }[];
    });

/** One decision of the design sheet: the fields that state it, whoever fills them. */
export interface DecisionSpec {
  id: string;
  name: string;
  fields: Field[];
}

/** A field's value as words, or null while it is empty or outside its limits. */
export function worded(field: Field, s: State, v: Values): string | null {
  const given = v[field.id];
  switch (field.kind) {
    case "choice":
      return field.choices(s).find((c) => c.key === given)?.label ?? null;
    case "checks": {
      const keys = (given as string[] | undefined) ?? [];
      const picked = field.choices(s).filter((c) => keys.includes(c.key));
      return picked.length ? picked.map((c) => c.label).join(", ") : null;
    }
    case "table": {
      const keys = (given as string[] | undefined) ?? [];
      const picked = field.rows(s).filter((r) => keys.includes(r.key));
      return picked.length ? picked.map((r) => r.cells[0]).join(", ") : null;
    }
    case "number": {
      const n = Number(given);
      return given && n >= field.low && n <= field.high ? String(n) : null;
    }
  }
}
