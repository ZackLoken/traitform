/** The filter bar that heads a list, the field or the image strip, and the rows it keeps. */
import { X } from "lucide-react";
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { type Chip, chipKey, type Choice, choicesOf, carriedPlants, contextOf, type Field, filtered, kept, type Kind } from "../app/filter";
import type { Here, Level } from "../app/here";
import { turn } from "../app/store";
import { placeTicked, select, toggled } from "../app/View";
import { pageRow } from "../design";
import type { Program } from "../program";
import { type View, viewOf } from "../states";
import { count, several } from "../words";
import { Menu, MenuItem } from "./Menu";
import { Command } from "./said";

/** The levels of the place ladder, which a tick covers from the farm down. */
const PLACE: Level[] = ["farms", "orchards", "blocks"];
/** The levels of each ladder, which a count of a ladder's value is worked out without. */
const LADDER_OF: Record<string, Level[]> = { farms: PLACE, orchards: PLACE, blocks: PLACE, crops: ["crops", "families", "accessions", "plants"], families: ["crops", "families", "accessions", "plants"], accessions: ["crops", "families", "accessions", "plants"], plants: ["crops", "families", "accessions", "plants"], years: ["years", "dates"], dates: ["years", "dates"] };

/** Put a value of a field of a ladder in view, as the view's menu ticks it. */
function pick(p: Program, here: Here, level: Level, value: string): void {
  if (level === "orchards" || level === "blocks") select(placeTicked(p, here, level === "orchards" ? "orchard" : "block", value));
  else if (level === "years") select({ years: toggled(here.years, Number(value)) });
  else select({ [level]: toggled(here[level] as string[], value) });
}

export interface Filtered<T> {
  /** The rows in view, and those the filter keeps of them. */
  all: T[]; shown: T[];
  /** Whether the filter narrows the rows at all. */
  narrows: boolean;
  bar: ReactNode;
}

/** The filter of a page over the rows its view holds: `rowsOf` gives the rows in a view. Chips of a field of a ladder go into the view; the others narrow the rows here. `onAll` acts on every match, where the page has a way to act on several. */
export function useFilter<T>(p: Program, here: Here, kind: Kind<T>, rowsOf: (v: View) => T[], onAll?: { name: string; run: (rows: T[]) => void }): Filtered<T> {
  const v = useMemo(() => viewOf(p, here), [p, here]);
  const c = useMemo(() => contextOf(p, v), [p, v]);
  const all = useMemo(() => rowsOf(v), [p, v, rowsOf]);
  const { chips, carry, shown } = useMemo(() => filtered(p, here, kind, all, v, c), [p, all, here.filter, here.carry, here.page, c]);
  const by = (rows: T[]) => (carry ? rows.filter((x) => (kind.plantsOf?.(p, x, c) ?? []).some((y) => carry.plants.has(y))) : rows);
  const narrows = chips.length > 0 || !!carry;
  const bar = <Bar p={p} here={here} kind={kind} all={all} shown={shown} chips={chips} c={c} carry={carry} by={by} rowsOf={rowsOf} onAll={onAll} />;
  return { all, shown, narrows, bar };
}

interface BarProps<T> {
  p: Program; here: Here; kind: Kind<T>; all: T[]; shown: T[]; chips: Chip[]; c: ReturnType<typeof contextOf>; carry: ReturnType<typeof carriedPlants>;
  by: (rows: T[]) => T[]; rowsOf: (v: View) => T[]; onAll?: { name: string; run: (rows: T[]) => void };
}
/** The bar: the carried filter first, each chip with its value to change in place and its x, the field to type in, how many match, Clear filter, and with no match the chip that would bring back the most. */
function Bar<T>({ p, here, kind, all, shown, chips, c, carry, by, rowsOf, onAll }: BarProps<T>) {
  const [typed, setTyped] = useState("");
  const [field, setField] = useState<Field<T> | null>(null);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const set = (next: Chip[]) => turn({ filter: next.map(chipKey) }, true);
  const others = (f: Field<T>) => by(kept(p, kind, all, chips, c, f.id));
  /** The values of a field with their counts: within the other chips, or for a field of a ladder within the view without that ladder. */
  const choices = (f: Field<T>): Choice[] => {
    if (!f.level) return choicesOf(p, f, others(f), c);
    const wide = viewOf(p, { ...here, ...Object.fromEntries(LADDER_OF[f.level].map((l) => [l, []])) });
    return choicesOf(p, f, by(kept(p, kind, rowsOf(wide), chips, c)), contextOf(p, wide));
  };
  const offered = useMemo(() => kind.fields.filter((f) => choicesOf(p, f, all, c).length > 1 || chips.some((x) => x.field === f.id)), [kind, all, c]);
  const add = (f: Field<T>, value: string) => {
    setTyped(""); setField(null); setOpen(false);
    if (f.level) pick(p, here, f.level, value);
    else if (!chips.some((x) => x.field === f.id && x.value === value)) set([...chips, { field: f.id, value }]);
  };
  const said = typed.trim().toLowerCase();
  const hits: { f: Field<T>; x?: Choice }[] = field
    ? choices(field).filter((x) => !said || x.name.toLowerCase().includes(said)).map((x) => ({ f: field, x }))
    : [...offered.filter((f) => f.name.toLowerCase().includes(said)).map((f) => ({ f })), ...(said ? offered.flatMap((f) => choices(f).filter((x) => x.name.toLowerCase().includes(said)).slice(0, 6).map((x) => ({ f, x }))) : [])];
  const choose = (h: { f: Field<T>; x?: Choice }) => { if (h.x) add(h.f, h.x.id); else { setField(h.f); setTyped(""); input.current?.focus(); } };
  const none = shown.length === 0 && (chips.length > 0 || !!carry);
  const back = none ? [...chips.map((x) => ({ name: nameOf(kind, p, x), n: by(kept(p, kind, all, chips.filter((y) => y !== x), c)).length, drop: () => set(chips.filter((y) => y !== x)) })), ...(carry ? [{ name: fromName(carry.from), n: kept(p, kind, all, chips, c).length, drop: () => turn({ carry: undefined }, true) }] : [])].sort((a, b) => b.n - a.n)[0] : undefined;
  return (
    <div className="filter-bar" data-filter>
      {carry && <span className="chip on filter-chip" data-chip="carried">{`From ${fromName(carry.from)}, ${several(carry.plants.size, "plant")}`}<button type="button" className="cmd icon" aria-label="Remove" data-tip="Remove" onClick={() => turn({ carry: undefined }, true)}><X className="i" /></button></span>}
      {chips.map((x) => {
        const f = kind.fields.find((y) => y.id === x.field) as Field<T>;
        return (
          <span key={chipKey(x)} className="chip on filter-chip" data-chip={chipKey(x)}>
            <Menu label={f.name} className="chip-in" face={nameOf(kind, p, x)}>
              {(close) => choices(f).map((y) => <MenuItem key={y.id} name={y.name} note={count(y.n)} checked={y.id === x.value} onPick={() => { close(); set(chips.map((z) => (z === x ? { field: x.field, value: y.id } : z))); }} />)}
            </Menu>
            <button type="button" className="cmd icon" aria-label="Remove" data-tip="Remove" onClick={() => set(chips.filter((y) => y !== x))}><X className="i" /></button>
          </span>
        );
      })}
      <span className="filter-in">
        <Command name="Filter" look="icon" />
        {field && <span className="soft">{field.name}</span>}
        <input
          ref={input} className="typed" aria-label={`Filter ${kind.many}`} placeholder={`Filter ${kind.many}`} value={typed}
          onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 150)} onChange={(e) => { setTyped(e.target.value); setOpen(true); }}
          onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) { e.preventDefault(); choose(hits[0]); } if (e.key === "Escape") { setField(null); setTyped(""); e.currentTarget.blur(); } if (e.key === "Backspace" && !typed && field) setField(null); }}
        />
        {open && hits.length > 0 && <Hits at={input.current} hits={hits} onPick={choose} />}
      </span>
      {(chips.length > 0 || carry) && <span className="soft filter-n">{`${count(shown.length)} of ${counted(kind, all.length)}`}</span>}
      <Command name="Clear filter" look="small" />
      {onAll && (chips.length > 0 || carry) && shown.length > 0 && <button type="button" className="chip" onClick={() => onAll.run(shown)}>{`${onAll.name}, ${count(shown.length)}`}</button>}
      {back && <span className="filter-none"><span>{`None match. Without ${back.name}, ${counted(kind, back.n)}`}</span><button type="button" className="chip" onClick={back.drop}>Remove</button></span>}
    </div>
  );
}

/** A chip in words: its field's value, as the field names it. */
const nameOf = <T,>(kind: Kind<T>, p: Program, x: Chip): string => { const f = kind.fields.find((y) => y.id === x.field); return f ? f.say(p, x.value) : x.value; };
/** The page a carried filter came from, by its name. */
const fromName = (page: string): string => pageRow(page).name;

/** What typing offers under the field: the fields first, then their values, each with how many match, a value with none in gray. */
function Hits<T>({ at, hits, onPick }: { at: HTMLElement | null; hits: { f: Field<T>; x?: Choice }[]; onPick: (h: { f: Field<T>; x?: Choice }) => void }) {
  const [box, setBox] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => { if (at) { const r = at.getBoundingClientRect(); setBox({ left: r.left, top: r.bottom + 2 }); } }, [at]);
  return createPortal(
    <div className="menu filter-hits" role="listbox" style={box}>
      {hits.map((h) => (
        <button type="button" key={`${h.f.id}/${h.x?.id ?? ""}`} role="option" aria-selected={false} className={`menu-item ${h.x && !h.x.n ? "none" : ""}`} onMouseDown={(e) => { e.preventDefault(); onPick(h); }}>
          <span className="grow">{h.x ? h.x.name : h.f.name}{h.x && <i className="note">{h.f.name}</i>}</span>
          {h.x && <span className="n">{count(h.x.n)}</span>}
        </button>
      ))}
    </div>,
    document.body,
  );
}
/** A number of a kind's rows, with the word for one or several. */
const counted = <T,>(kind: Kind<T>, n: number): string => `${count(n)} ${n === 1 ? kind.one : kind.many}`;
