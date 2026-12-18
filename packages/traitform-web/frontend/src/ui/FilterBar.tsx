/**
 * The window's one filter bar, which heads every list: its chips, kept in the address so that a
 * link can carry them, the field to type in, how many match, and Clear filter. Typing offers each
 * field's values with how many rows hold them; Enter on words that are no value keeps the rows
 * whose name holds them.
 */
import * as Popover from "@radix-ui/react-popover";
import { X } from "lucide-react";
import { useState } from "react";

import { go, useWindow } from "../store";
import { count } from "../words";

import { Command } from "./Command";
import { type Chip, chipOf, chipsOf, keeps, type Listed, WORDS } from "./filter";
import { EDGE_PX, MENU_GAP_PX } from "./Menu";

interface Hit {
  field: string;
  fieldName: string;
  value: string;
  name: string;
  n: number;
}

/** The bar over the rows `rows` of `listed`. */
export function FilterBar<T>({ listed, rows }: { listed: Listed<T>; rows: T[] }) {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const filter = useWindow((s) => s.here.filter);
  const chips = chipsOf(filter, listed.list);
  const shown = rows.filter((row) => keeps(listed, row, chips)).length;
  const others = filter.filter((x) => !x.startsWith(`${listed.list}|`));
  const set = (next: Chip[]) =>
    go({ filter: [...others, ...next.map((c) => chipOf(listed.list, c.field, c.value))] }, false);
  const nameOfChip = (chip: Chip): string => {
    if (chip.field === WORDS) return `"${chip.value}"`;
    const field = listed.fields.find((f) => f.id === chip.field);
    const row = rows.find((r) => field?.valueOf(r).id === chip.value);
    return row && field ? field.valueOf(row).name : chip.value;
  };
  const said = typed.trim().toLowerCase();
  const hits: Hit[] = listed.fields.flatMap((field) => {
    const within = rows.filter((row) =>
      keeps(
        listed,
        row,
        chips.filter((c) => c.field !== field.id),
      ),
    );
    const values = new Map<string, Hit>();
    for (const row of within) {
      const { id, name } = field.valueOf(row);
      const hit = values.get(id) ?? {
        field: field.id,
        fieldName: field.name,
        value: id,
        name,
        n: 0,
      };
      hit.n += 1;
      values.set(id, hit);
    }
    return [...values.values()].filter(
      (hit) =>
        hit.name.toLowerCase().includes(said) &&
        !chips.some((c) => c.field === hit.field && c.value === hit.value),
    );
  });
  const add = (chip: Chip) => {
    set([...chips.filter((c) => c.field !== chip.field || chip.field === WORDS), chip]);
    setTyped("");
    setOpen(false);
  };
  return (
    <div className="filter-bar" data-filter={listed.list}>
      {chips.map((chip) => (
        <span key={`${chip.field}:${chip.value}`} className="chip on filter-chip">
          <span>{nameOfChip(chip)}</span>
          <button
            type="button"
            className="cmd icon"
            aria-label={`Remove ${nameOfChip(chip)}`}
            data-tip="Remove"
            onClick={() => set(chips.filter((c) => c !== chip))}
          >
            <X className="i" aria-hidden />
          </button>
        </span>
      ))}
      <Popover.Root open={open && hits.length > 0} onOpenChange={setOpen}>
        <Popover.Anchor asChild>
          <span className="filter-in">
            <Command
              name="Filter"
              look="icon"
              label={`Filter ${listed.many}`}
              run={() => setOpen(true)}
            />
            <input
              className="typed"
              aria-label={`Filter ${listed.many}`}
              placeholder={`Filter ${listed.many}`}
              value={typed}
              onFocus={() => setOpen(true)}
              onChange={(e) => {
                setTyped(e.target.value);
                setOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && said) {
                  e.preventDefault();
                  const exact = hits.find((h) => h.name.toLowerCase() === said);
                  add(
                    exact
                      ? { field: exact.field, value: exact.value }
                      : { field: WORDS, value: typed.trim() },
                  );
                }
                if (e.key === "Escape") {
                  setTyped("");
                  setOpen(false);
                }
              }}
            />
          </span>
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content
            className="menu filter-hits"
            align="start"
            sideOffset={MENU_GAP_PX}
            collisionPadding={EDGE_PX}
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            {hits.map((hit) => (
              <button
                type="button"
                key={`${hit.field}/${hit.value}`}
                className="menu-item"
                onClick={() => add({ field: hit.field, value: hit.value })}
              >
                <span className="grow">
                  {hit.name}
                  <i className="note">{hit.fieldName}</i>
                </span>
                <span className="n">{count(hit.n)}</span>
              </button>
            ))}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {chips.length > 0 && (
        <span className="soft filter-n">{`${count(shown)} of ${count(rows.length)} ${
          rows.length === 1 ? listed.one : listed.many
        }`}</span>
      )}
      <Command
        name="Clear filter"
        look="small"
        label={`Clear filter ${listed.many}`}
        why={chips.length ? null : "Nothing is filtered"}
        run={() => set([])}
      />
    </div>
  );
}
