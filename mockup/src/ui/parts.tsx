import { type CSSProperties, Fragment, type KeyboardEvent, type ReactNode, type UIEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

import { createPortal } from "react-dom";

import { useBeside, useSplit, useTabs } from "../app/beside";
import { go, turn, useApp } from "../app/store";
import { cellOf } from "../design";
import { index, manyOf, nameOf, pageOf, type Program, type Ref, same, sourceOf, usedBy } from "../program";
import { asksFor, isWrong, ofPage, ofThing, type State, wordsOf } from "../states";
import { count, MEANS, upper } from "../words";
import { Command, Facts, Name, Needs, Says } from "./said";

/** The pieces a page is laid out with: a head, a table of any length, and what is known of the thing in hand. */

/** A box that tells what is drawn in it how large it is. */
export function Sized({ className = "", children }: { className?: string; children: (w: number, h: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = box.current as HTMLDivElement;
    const read = () => setSize((was) => (was && was[0] === el.clientWidth && was[1] === el.clientHeight ? was : [el.clientWidth, el.clientHeight]));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return <div ref={box} className={`sized ${className}`}>{size && size[0] > 0 && size[1] > 0 && children(...size)}</div>;
}

/** Keep the thing a page has in hand where the commands find it. */
export function useHand(of: Ref | null): void {
  const key = of ? `${of.kind}:${of.id}` : "";
  const beside = useBeside();
  useLayoutEffect(() => { if (beside) return undefined; useApp.setState({ hand: of }); return () => useApp.setState({ hand: null }); }, [key, beside]);
}

/** The head of a page: what it is about in large type, its counts, and what needs a person. */
export function Head({ states, title, at, children }: { states: State[]; title?: ReactNode; at?: (s: State) => boolean; children?: ReactNode }) {
  const own = ofPage(states);
  const named = own.filter((s) => s.title);
  const asks = own.filter((s) => !s.title && asksFor(s));
  const facts = own.filter((s) => !s.title && !asksFor(s));
  const [first, ...rest] = title === undefined && !named.length ? facts : [undefined, ...facts];
  return (
    <header className="head">
      <div className="head-row">
        {(title !== undefined || named.length > 0 || first) && <h1>{title}{named.map((s) => <Says key={s.key} s={s} plain />)}{first && <span className={`fact ${at?.(first) ? "on" : ""}`}><Says s={first} plain /></span>}</h1>}
        <Facts all={rest as State[]} at={at} />
        {children}
      </div>
      <Needs all={asks} />
    </header>
  );
}

/** A column is as wide as what it says. One that is drawn says its own width, and whether it takes what is left over. */
export interface Column<T> { name: string; head?: ReactNode; get: (x: T) => ReactNode; w?: number; grows?: boolean; n?: boolean }
const ROW = 34;
const GAP = 14;
/** Share a table's width out: each column what it needs, and where that is too much, the widest give way first, unless the table is `whole`, which keeps every cell whole and scrolls sideways. */
function shared(columns: Column<never>[], needs: number[], wide: number, whole: boolean): string {
  const over = wide - GAP * (columns.length - 1);
  const firm = columns.map((c) => c.w !== undefined || c.n);
  const sum = (most: number) => needs.reduce((n, x, i) => n + (firm[i] ? x : Math.min(x, most)), 0);
  if (sum(Infinity) <= over) return columns.map((c, i) => (c.grows || !firm[i] ? `minmax(${needs[i]}px, ${c.grows ? needs[i] * 2 : needs[i]}fr)` : `${needs[i]}px`)).join(" ");
  if (whole) return needs.map((x) => `${x}px`).join(" ");
  let most = Math.max(...needs);
  while (most > 40 && sum(most) > over) most -= 1;
  return needs.map((x, i) => `${firm[i] ? x : Math.min(x, most)}px`).join(" ");
}
interface TableProps<T> {
  label: string; rows: T[]; columns: Column<T>[]; keyOf: (x: T) => string; hand?: string; onHand?: (x: T) => void; onOpen?: (x: T) => void; tall?: number;
}
/** A table of any length: only the rows in view are made, and the arrow keys move in it. */
export function Table<T>({ label, rows, columns, keyOf, hand, onHand, onOpen, tall = ROW }: TableProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  const whole = useSplit();
  const head = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ from: 0, n: 40 });
  const read = (el: HTMLElement) => { const from = Math.max(0, Math.floor(el.scrollTop / tall) - 4); const n = Math.ceil(el.clientHeight / tall) + 8; setView((was) => (was.from === from && was.n === n ? was : { from, n })); };
  useLayoutEffect(() => { const el = box.current as HTMLDivElement; read(el); const watch = new ResizeObserver(() => read(el)); watch.observe(el); return () => watch.disconnect(); }, [tall]);
  const at = rows.findIndex((x) => keyOf(x) === hand);
  useEffect(() => {
    const el = box.current as HTMLDivElement;
    if (at < 0) return;
    if (at * tall < el.scrollTop) el.scrollTop = at * tall; else if ((at + 1) * tall > el.scrollTop + el.clientHeight) el.scrollTop = (at + 1) * tall - el.clientHeight;
  }, [at, tall, rows.length]);
  const table = useRef<HTMLDivElement>(null);
  const [grid, setGrid] = useState<CSSProperties>({});
  const needs = useRef({ of: rows, by: [] as number[] });
  useLayoutEffect(() => {
    const el = table.current as HTMLDivElement;
    const read = () => {
      el.classList.add("measuring");
      const had = needs.current.of === rows && needs.current.by.length === columns.length ? needs.current.by : columns.map((c) => c.w ?? 0);
      for (const row of el.querySelectorAll(".tr")) [...row.children].forEach((cell, i) => { if (columns[i].w === undefined) had[i] = Math.max(had[i], Math.ceil(cell.getBoundingClientRect().width)); });
      needs.current = { of: rows, by: had };
      el.classList.remove("measuring");
      const gridTemplateColumns = shared(columns, had, (box.current as HTMLDivElement).clientWidth - 16, whole);
      setGrid((was) => (was.gridTemplateColumns === gridTemplateColumns ? was : { gridTemplateColumns }));
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [rows, view.from, columns.map((c) => c.name).join(), whole]);
  const cols = String(grid.gridTemplateColumns ?? "").split(" ");
  const across = whole && cols.every((x) => x.endsWith("px")) ? cols.reduce((n, x) => n + parseFloat(x), 0) + GAP * (cols.length - 1) + 16 : undefined;
  return (
    <div ref={table} className="table" role="table" aria-label={label} aria-rowcount={rows.length}>
      <div ref={head} className="tr th" role="row" style={grid}>{columns.map((c) => <span key={c.name} role="columnheader" className={c.n ? "num" : ""} data-tip={MEANS[c.name]}>{c.head ?? c.name}</span>)}</div>
      <div
        ref={box} className="rows" tabIndex={0} onScroll={(e: UIEvent<HTMLDivElement>) => { read(e.currentTarget); if (head.current) head.current.scrollLeft = e.currentTarget.scrollLeft; }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || !onHand) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); const x = rows[at + (e.key === "ArrowDown" ? 1 : -1)]; if (x) onHand(x); }
          if (e.key === "Enter" && rows[at]) { e.preventDefault(); e.stopPropagation(); onOpen?.(rows[at]); }
        }}
      >
        <div style={{ height: rows.length * tall, position: "relative", width: across, minWidth: "100%" }}>
          {rows.slice(view.from, view.from + view.n).map((x, i) => {
            const key = keyOf(x);
            return (
              <div key={key} role="row" data-row={key} aria-selected={onHand ? key === hand : undefined} className={`tr ${key === hand ? "on" : ""} ${onHand ? "picks" : ""}`} style={{ ...grid, top: (view.from + i) * tall, height: tall }} onClick={() => onHand?.(x)} onDoubleClick={() => onOpen?.(x)}>
                {columns.map((c) => <span key={c.name} role="cell" className={c.n ? "num" : ""}>{c.get(x)}</span>)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Rows with something to mend come first, and the rest keep their order. */
export function needsFirst<T>(rows: T[], states: State[], refOf: (x: T) => Ref): T[] {
  const asks = new Set(states.filter((s) => s.on && isWrong(s)).map((s) => `${s.on?.kind}:${s.on?.id}`));
  const key = (x: T) => { const r = refOf(x); return asks.has(`${r.kind}:${r.id}`) ? 0 : 1; };
  return asks.size ? [...rows].sort((a, b) => key(a) - key(b)) : rows;
}

interface ListProps<T> {
  label: string; rows: T[]; refOf: (x: T) => Ref; states: State[]; columns: Column<T>[]; first?: string; onHand?: (x: T) => void; tall?: number; hand?: string; before?: Column<T>[];
}
/** Whether the window is too narrow for a row to say two things beside each other. */
function useNarrow(): boolean {
  const [is, set] = useState(innerWidth < 1400);
  useEffect(() => { const on = () => set(innerWidth < 1400); addEventListener("resize", on); return () => removeEventListener("resize", on); }, []);
  return is;
}
/** A table of things: each by its name, what is true of it, and the step where something is wrong. */
export function List<T>({ label, rows, refOf, states, columns, first = label, onHand, tall, hand, before = [] }: ListProps<T>) {
  const p = useApp((s) => s.program);
  const of = (x: T) => ofThing(states, refOf(x));
  const told = rows.some((x) => of(x).some((s) => !s.title));
  const narrow = useNarrow();
  const tight = narrow && rows.some((x) => { const own = of(x).filter((s) => !s.title); return own.length > 1 || own.some((s) => wordsOf(s).length > 36); });
  const all: Column<T>[] = [
    ...before,
    { name: first, get: (x) => { const s = of(x).filter((y) => y.title); return s.length ? s.map((y) => <Says key={y.key} s={y} plain />) : <Name of={refOf(x)} />; } },
    ...columns,
    ...(told ? [{ name: "Status", get: (x: T) => <span className={`told ${tight ? "stacked" : ""}`}>{of(x).filter((s) => !s.title).map((s, i, all) => <Fragment key={`${s.key}${i}`}>{i > 0 && !cellOf(all[i - 1].key).step && <span className="told-sep" aria-hidden="true">.</span>}<Says s={s} short /></Fragment>)}</span> }] : []),
  ];
  return <Table label={label} rows={rows} columns={all} keyOf={(x) => refOf(x).id} hand={hand} onHand={onHand ?? ((x) => turn({ of: refOf(x).id }, true))} onOpen={(x) => go(pageOf(p, refOf(x)))} tall={Math.max(tall ?? 0, tight ? 66 : 0) || undefined} />;
}

/** A name and what stands beside it. Nothing is drawn for one with nothing to say. */
export const Row = ({ name, children }: { name: string; children: ReactNode }) => (children === null || children === undefined || children === "" ? null : <div className="kv"><span data-tip={MEANS[name]}>{name}</span><span>{children}</span></div>);

const MOST = 6;
/** What each kind of thing is called where a list names things of several kinds. */
const KIND: Partial<Record<Ref["kind"], string>> = {
  database: "Plant database", app: "Field app", crop: "Crop", orchard: "Orchard", block: "Block", plant: "Plant", accession: "Accession", family: "Family", person: "Person", dataset: "Dataset", capture: "Capture", flight: "Flight", camera: "Camera", image: "Image",
  sample: "Sample", plan: "Capture plan", subject: "Subject", trait: "Trait", method: "Method", labeling: "Labels", proposals: "Proposals", run: "Training run", sweep: "Sweep", model: "Model", inference: "Inference run", evaluation: "Evaluation",
  reference: "Reference measurements", result: "Result", export: "Export", selection: "Selection", agentplan: "Agent plan", instruction: "Instruction", chat: "Chat", file: "File", report: "Problem report", flag: "Flag",
};
/** The kind of a thing beside its name, where the name does not say it already. */
const kindOf = (p: Program, r: Ref): string => { const shape = r.kind === "method" ? index(p).method.get(r.id)?.shape : null; if (shape) return upper(manyOf(shape)); const word = r.kind === "raster" ? (index(p).raster.get(r.id)?.kind ?? "") : (KIND[r.kind] ?? ""); const name = nameOf(p, r); return word && !name.startsWith(word.split(" ")[0]) ? word : ""; };
/** What a thing rests on, as a chain of names, the nearest first, with the rest behind More. */
export function Chain({ name, all, p }: { name: string; all: Ref[]; p: Program }) {
  const [more, setMore] = useState(false);
  if (!all.length) return null;
  return (
    <section className="chain">
      <h3>{name}</h3>
      {(more ? all : all.slice(0, MOST)).map((r) => <div key={`${r.kind}${r.id}`} className="row"><Name of={r}>{nameOf(p, r)}</Name>{kindOf(p, r) && <span className="soft n">{kindOf(p, r)}</span>}</div>)}
      {all.length > MOST && !more && <button type="button" className="row link" onClick={() => setMore(true)}>{count(all.length - MOST)} more</button>}
    </section>
  );
}
/** What is known of a thing: its name, what it holds, what it was made from and what was made from it. */
export function Panel({ of, title, children, picture, links = true }: { of?: Ref | null; title?: ReactNode; children?: ReactNode; picture?: ReactNode; links?: boolean }) {
  const p = useApp((s) => s.program);
  return (
    <Docked>
      <aside className="panel" data-panel>
        {picture && <div className="peek">{picture}</div>}
        {(title || of) && <h2>{title ?? nameOf(p, of as Ref)}</h2>}
        {children}
        {of && links && <><Chain name="Source" all={sourceOf(p, of)} p={p} /><Chain name="Used by" all={usedBy(p, of).filter((r) => !same(r, of))} p={p} /></>}
      </aside>
    </Docked>
  );
}
/** What is known of the thing in hand, drawn where the layout keeps it: beside the page, or under the tree in layout B; a page drawn beside the tab in front shows none. */
export function Docked({ children }: { children: ReactNode }) {
  const tree = useApp((s) => s.here.layout === "B");
  const at = useTabs((s) => s.props);
  const beside = useBeside();
  if (beside) return null;
  return tree && at ? createPortal(children, at) : <>{children}</>;
}

/** A bar filled to a share, from 0 to 1. */
export const Bar = ({ share, tone }: { share: number; tone?: string }) => <span className="bar"><i style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, background: tone }} /></span>;
/** A big number with its words under it. */
export const Big = ({ n, children }: { n: ReactNode; children?: ReactNode }) => <div className="big"><b>{n}</b>{children && <span>{children}</span>}</div>;
/** What a filter holds the page to, with the way to let it go. */
export const Filtered = () => { const find = useApp((s) => s.here.find); return find ? <Command name="Clear filter">{find}</Command> : null; };

interface GalleryProps<T> { label: string; all: T[]; keyOf: (x: T) => string; card: (x: T) => ReactNode; wide?: number; hand?: string; onHand?: (x: T) => void; onOpen?: (x: T) => void }
const BETWEEN = 12;
const FOOT = 46;
/** Pictures in rows that fill the width, made as they come into view. With a hand the arrows move it and Enter opens what it holds. */
export function Gallery<T>(props: GalleryProps<T>) { return <Sized className="gallery">{(w, h) => <Pictures {...props} w={w} h={h} />}</Sized>; }
/** A gallery of pictures at this size, made only as they come into view. */
function Pictures<T>({ label, all, keyOf, card, wide = 240, hand, onHand, onOpen, w, h }: GalleryProps<T> & { w: number; h: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const across = Math.max(2, Math.floor((w + BETWEEN) / (wide + BETWEEN)));
  const each = (w - 16 - (across - 1) * BETWEEN) / across;
  const tall = each * 0.75 + FOOT;
  const from = Math.max(0, Math.floor(top / tall) - 1);
  const at = hand === undefined ? -1 : all.findIndex((x) => keyOf(x) === hand);
  useEffect(() => {
    const el = box.current as HTMLDivElement;
    const y = Math.floor(at / across) * tall;
    if (at >= 0 && (y < el.scrollTop || y + tall > el.scrollTop + el.clientHeight)) el.scrollTop = y < el.scrollTop ? y : y + tall - el.clientHeight;
  }, [at, across, tall, all.length]);
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -across, ArrowDown: across }[e.key];
    const to = by === undefined ? undefined : all[at + by];
    if (e.target !== e.currentTarget || !onHand || at < 0 || (by === undefined && e.key !== "Enter")) return;
    e.preventDefault(); e.stopPropagation();
    if (to) onHand(to); else if (e.key === "Enter") onOpen?.(all[at]);
  };
  return (
    <div ref={box} className="gallery-in" aria-label={label} onScroll={(e) => setTop(e.currentTarget.scrollTop)} tabIndex={0} onKeyDown={onKeyDown}>
      <div style={{ height: Math.ceil(all.length / across) * tall, position: "relative" }}>
        {all.slice(from * across, (from + Math.ceil(h / tall) + 2) * across).map((x, i) => {
          const n = from * across + i;
          return <div key={keyOf(x)} data-row={keyOf(x)} aria-selected={onHand ? n === at : undefined} className={`card ${onHand ? "picks" : ""} ${n === at ? "on" : ""}`} style={{ left: (n % across) * (each + BETWEEN), top: Math.floor(n / across) * tall, width: each, height: tall - BETWEEN }} onClick={() => onHand?.(x)}>{card(x)}</div>;
        })}
      </div>
    </div>
  );
}
