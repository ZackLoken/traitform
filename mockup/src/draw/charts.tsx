import type { ReactNode } from "react";

import { MEASURE, day, type Evaluation, index, isClose, later, levelsOf, middle, type PlantValue, type Program, type Run, sayGap, sayLevel, sayValue, type Trait, yearOf } from "../program";
import { HUES, tone } from "./Field";

/** Charts. Every plant is drawn, and what is in hand stands over the rest. */

/** Round numbers across a span, a handful of them. */
export function ticks(lo: number, hi: number, most = 6): number[] {
  const raw = (hi - lo) / most || 1;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const by = [1, 2, 5, 10].map((x) => x * ten).find((x) => x >= raw) ?? raw;
  return Array.from({ length: Math.floor(hi / by) - Math.ceil(lo / by) + 1 }, (_, i) => (Math.ceil(lo / by) + i) * by);
}
/** A place on a trait's own axis as a person reads it. */
export const sayAt = (p: Program, t: Trait, n: number, year: number, bare = true): string => (t.kind === "date" ? day(later(`${year}-01-01`, n), false) : sayValue(p, t, { n }, bare));

/** The span of some numbers, padded on both sides. */
const spanOf = (all: number[], pad = 0.04): [number, number] => { const [lo, hi] = [Math.min(...all), Math.max(...all)]; const room = (hi - lo || 1) * pad; return [lo - room, hi + room]; };

/** A name in lines that fit a room of so many pixels, two at most, each word whole. */
const fitted = (name: string, room: number): string[] => {
  const most = Math.max(4, Math.floor(room / 6.4));
  const lines: string[] = [];
  for (const word of name.split(" ")) { const last = lines[lines.length - 1]; if (last !== undefined && `${last} ${word}`.length <= most) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word); }
  if (lines.length <= 2) return lines;
  const rest = lines.slice(1).join(" ").split(" ");
  let shown = "";
  for (const word of rest) { if (`${shown} ${word}`.trim().length > most - 1) break; shown = `${shown} ${word}`.trim(); }
  return [lines[0], shown.length < rest.join(" ").length ? `${shown}…` : shown];
};
/** Whether a trait's answer is a name or a yes, which has no place on an axis. */
const isName = (t: Trait): boolean => t.kind === "category" || t.kind === "presence";
/** Whether the key to a trait's colors is a list: its names, or every level of its scale. */
export const hasNames = (t: Trait): boolean => isName(t) || t.kind === "rating";
/** The names a result can have, each with its color. */
export const namesOf = (p: Program, t: Trait): [string, string][] =>
  t.kind === "presence" ? [["No", "#4c5a60"], ["Yes", HUES[0]]] : t.kind === "rating" ? levelsOf(p, t).map((v, i, all): [string, string] => [sayLevel(v), tone(i / (all.length - 1))]) : (index(p).subject.get(t.subject ?? "")?.values ?? []).map((v): [string, string] => [v.name, v.color]);

/** The color of a value on a map or a chart. */
export function painter(p: Program, t: Trait, values: PlantValue[]): (v?: PlantValue) => string | null {
  if (isName(t)) { const all = namesOf(p, t); return (v) => (v?.n === null || v?.n === undefined ? null : all[Math.round(v.n)]?.[1] ?? null); }
  if (t.kind === "rating") { const most = levelsOf(p, t).length; return (v) => (v?.n === null || v?.n === undefined ? null : tone((v.n - 1) / (most - 1))); }
  const all = values.flatMap((v) => (v.n === null ? [] : [v.n])).sort((a, b) => a - b);
  const [lo, hi] = [all[Math.floor(all.length * 0.03)] ?? 0, all[Math.floor(all.length * 0.97)] ?? 1];
  return (v) => (v?.n === null || v?.n === undefined ? null : tone((v.n - lo) / (hi - lo || 1)));
}
/** The two ends of the colors of a value. */
export function endsOf(p: Program, t: Trait, values: PlantValue[], year: number): [string, string] {
  const all = values.flatMap((v) => (v.n === null ? [] : [v.n])).sort((a, b) => a - b);
  return [sayAt(p, t, all[Math.floor(all.length * 0.03)] ?? 0, year), sayAt(p, t, all[Math.floor(all.length * 0.97)] ?? 0, year, false)];
}

/** How a trait's values spread over every plant: a bar for a name, a day or a size, with the visits under a date and the plant in hand over them. */
export function Spread({ w, h, p, t, values, year, visits = [], hand, level }: { w: number; h: number; p: Program; t: Trait; values: PlantValue[]; year: number; visits?: string[]; hand?: number[]; level?: string }) {
  const all = values.filter((v) => v.n !== null) as (PlantValue & { n: number })[];
  if (!all.length) return null;
  const [l, r, top, base] = [8, 12, 14, h - 24];
  if (isName(t) || t.kind === "rating") {
    const names = namesOf(p, t);
    const from = t.kind === "rating" ? 1 : 0;
    const n = names.map((_, i) => all.filter((v) => Math.round(v.n) === i + from).length);
    const step = (w - l - r) / names.length;
    const low = names.some(([name]) => fitted(name, step).length > 1) ? 12 : 0;
    const most = Math.max(...n, 1);
    return (
      <svg width={w} height={h} className="plot" aria-label={`Spread of ${t.name}`}>
        {names.map(([name, color], i) => { const tall = Math.max(0, ((base - low - top - 12) * n[i]) / most); return (
          <g key={name} data-tip={fitted(name, step).join(" ") !== name ? name : undefined}><rect x={l + step * i + step * 0.12} y={base - low - tall} width={step * 0.76} height={tall} rx={3} fill={color} /><text x={l + step * (i + 0.5)} y={base - low - tall - (hand?.some((x) => Math.round(x) === i + from) ? 8 : 5)} textAnchor="middle" className="soft">{n[i].toLocaleString("en-US")}</text><text x={l + step * (i + 0.5)} y={h - 7 - (fitted(name, step).length - 1) * 12} textAnchor="middle">{fitted(name, step).map((x, k, all) => <tspan key={k} x={l + step * (i + 0.5)} dy={k ? 12 : 0}>{k < all.length - 1 ? `${x} ` : x}</tspan>)}</text>
            {hand?.some((x) => Math.round(x) === i + from) && <rect x={l + step * i + step * 0.12 - 3} y={base - low - tall - 3} width={step * 0.76 + 6} height={tall + 6} rx={5} fill="none" className="lit-line" />}</g>); })}
      </svg>
    );
  }
  const span = spanOf([...all.map((v) => v.n), ...visits.map((d) => (Date.parse(d) - Date.parse(`${year}-01-01`)) / 864e5)], 0.02);
  const whole = (t.kind === "date" || t.kind === "count") && span[1] - span[0] < 90;
  const [lo, hi] = whole ? [Math.round(span[0]) - 0.5, Math.round(span[1]) + 0.5] : span;
  const x = (n: number) => l + ((n - lo) / (hi - lo)) * (w - l - r);
  const bins = whole ? hi - lo : 56;
  const at = (n: number) => Math.min(bins - 1, Math.max(0, Math.floor(((n - lo) / (hi - lo)) * bins)));
  const held = Array.from({ length: bins }, () => 0);
  for (const v of all) held[at(v.n)] += 1;
  const most = Math.max(...held);
  const step = (w - l - r) / bins;
  const color = painter(p, t, all);
  return (
    <svg width={w} height={h} className="plot" aria-label={`Spread of ${t.name}`}>
      {held.map((n, i) => n > 0 && <rect key={i} x={l + i * step + 0.5} y={base - ((base - top) * n) / most} width={Math.max(1, step - 1.5)} height={((base - top) * n) / most} rx={Math.min(2, step / 3)} fill={color({ n: lo + ((i + 0.5) / bins) * (hi - lo) } as PlantValue) ?? undefined} />)}
      <line x1={l} x2={w - r} y1={base + 0.5} y2={base + 0.5} className="base" />
      {ticks(lo, hi).map((n) => <text key={n} x={x(n)} y={h - 7} textAnchor="middle">{sayAt(p, t, n, year)}</text>)}
      {t.unit && t.kind !== "date" && <text x={w - r} y={11} textAnchor="end" className="axis-name">{t.unit}</text>}
      {visits.map((d) => <circle key={d} cx={x((Date.parse(d) - Date.parse(`${year}-01-01`)) / 864e5)} cy={base + 0.5} r={4} className="visit" />)}
      {hand?.map((n, i) => <rect key={i} x={x(n) - 4} y={base - 10} width={8} height={8} rx={1.5} transform={`rotate(45 ${x(n)} ${base - 6})`} className="gem" />)}
      {level && <text x={w - r} y={11} textAnchor="end">{level}</text>}
    </svg>
  );
}

/** Where a value stands on the axis the lines share. */
const across = (w: number, span: [number, number]) => (n: number) => 8 + ((n - span[0]) / (span[1] - span[0] || 1)) * (w - 16);

/** The plants of one line, an accession or a family, on the axis all the lines share. A name is drawn as its share. */
export function Plants({ w, p, t, values, span, allowed }: { w: number; p: Program; t: Trait; values: PlantValue[]; span: [number, number]; allowed: number }) {
  const all = values.flatMap((v) => (v.n === null ? [] : [v.n]));
  const H = 26;
  if (isName(t)) {
    const names = namesOf(p, t);
    let from = 0;
    return <svg width={w} height={H} className="plot">{names.map(([name, color], i) => { const n = all.filter((v) => Math.round(v) === i).length; const wide = (n / all.length) * w; const x0 = from; from += wide; return n ? <rect key={name} x={x0} y={8} width={Math.max(1, wide - 2)} height={10} rx={3} fill={color} /> : null; })}</svg>;
  }
  const x = across(w, span);
  const mid = middle(all);
  const color = (n: number) => tone((n - span[0]) / (span[1] - span[0] || 1));
  return (
    <svg width={w} height={H} className="plot">
      {allowed > 0 && <rect x={x(mid - allowed)} y={8} width={Math.max(2, x(mid + allowed) - x(mid - allowed))} height={10} rx={5} className="band" />}
      {all.map((n, i) => <circle key={i} cx={x(n)} cy={13} r={4} fill={color(n)} className="edge" />)}
      <rect x={x(mid) - 1} y={5} width={2.5} height={16} rx={1} className="mid-line" />

    </svg>
  );
}
/** The axis over those lines. */
export const Axis = ({ w, p, t, span, year }: { w: number; p: Program; t: Trait; span: [number, number]; year: number }) => (isName(t) ? null : <svg width={w} height={20} className="plot">{ticks(...span, 5).map((n, i, all) => { const x = across(w, span)(n); const half = sayAt(p, t, n, year, i < all.length - 1).length * 3.4; return x > half && x < w - half ? <text key={n} x={x} y={14} textAnchor="middle">{sayAt(p, t, n, year, i < all.length - 1)}</text> : null; })}</svg>);
/** The span of the numbers of some plants. */
export const spanFor = (values: PlantValue[]): [number, number] => { const all = values.flatMap((v) => (v.n === null ? [] : [v.n])); return all.length ? spanOf(all) : [0, 1]; };

/** Each plant's number against its reference, with the allowed error as a band. */
export function Scatter({ w, h, p, t, e, hand, onHand }: { w: number; h: number; p: Program; t: Trait; e: Evaluation; hand?: string; onHand?: (plant: string) => void }) {
  const [l, r, top, b] = [58, 14, 12, 42];
  const [lo, hi] = spanOf(e.plants.flatMap((x) => [x.value, x.truth]), 0.06);
  const x = (n: number) => l + ((n - lo) / (hi - lo)) * (w - l - r);
  const y = (n: number) => top + (1 - (n - lo) / (hi - lo)) * (h - top - b);
  const names = isName(t) || t.kind === "rating";
  const at = names ? Array.from({ length: Math.ceil(hi) - Math.floor(lo) + 1 }, (_, i) => Math.floor(lo) + i).filter((n) => n >= lo && n <= hi) : ticks(lo, hi, 5);
  const say = (n: number, last: boolean) => (t.kind === "rating" ? String(n) : isName(t) ? (namesOf(p, t)[n]?.[0] ?? "") : sayAt(p, t, n, e.year, !last));
  const held = new Map<string, number>();
  const a = t.allowed;
  return (
    <svg width={w} height={h} className="plot" aria-label={`${t.name} against its reference, ${e.plants.length} plants`}>
      <clipPath id="plot"><rect x={l} y={top} width={w - l - r} height={h - top - b} /></clipPath>
      <rect x={l} y={top} width={w - l - r} height={h - top - b} rx={6} className="well-fill" />
      {at.map((n, i) => <g key={n}><line x1={x(n)} x2={x(n)} y1={top} y2={h - b} className="grid" /><line y1={y(n)} y2={y(n)} x1={l} x2={w - r} className="grid" /><text x={x(n)} y={h - b + 17} textAnchor="middle">{say(n, i === at.length - 1)}</text><text x={l - 8} y={y(n) + 4} textAnchor="end">{say(n, false)}</text></g>)}
      <g clipPath="url(#plot)">
        {a > 0 && !names && <polygon points={`${x(lo)},${y(lo + a)} ${x(hi)},${y(hi + a)} ${x(hi)},${y(hi - a)} ${x(lo)},${y(lo - a)}`} className="band" />}
        <line x1={x(lo)} y1={y(lo)} x2={x(hi)} y2={y(hi)} className="one-line" />
        {e.plants.map((q) => {
          const key = `${q.value}/${q.truth}`;
          const n = names ? (held.get(key) ?? 0) : 0;
          held.set(key, n + 1);
          const [ox, oy] = [((n % 5) - 2) * 9 * (names ? 1 : 0), (Math.floor(n / 5) - 1) * 9 * (names ? 1 : 0)];
          const ok = isClose(t, q);
          return <circle key={q.plant} data-plant={q.plant} cx={x(q.truth) + ox} cy={y(q.value) + oy} r={q.plant === hand ? 7 : 5} className={`${ok ? "ok" : "miss"} ${q.plant === hand ? "lit-line" : ""}`} style={{ cursor: "pointer" }} onClick={() => onHand?.(q.plant)} />;
        })}
      </g>
      <text x={l} y={10} className="axis-name">{`Method${t.unit ? `, ${t.unit}` : ""}`}</text>
      <text x={w - r} y={h - 6} textAnchor="end" className="soft">{`Reference${t.unit ? `, ${t.unit}` : ""}`}</text><text x={l} y={h - 6} className="soft">{a > 0 && !names ? `Tolerance: ${sayGap(t, a)} either way` : ""}</text>
    </svg>
  );
}

/** A run's score on the validation images, epoch by epoch, with the best one marked. */
export function Curve({ w, h, run, beside }: { w: number; h: number; run: Run; beside?: Run }) {
  const [l, r, top, b] = [40, 14, 14, 26];
  const x = (e: number) => l + ((e - 1) / Math.max(1, run.epochs - 1)) * (w - l - r);
  const y = (v: number) => top + (1 - v) * (h - top - b);
  const line = (all: number[]) => all.map((v, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const best = run.curve[run.best - 1];
  return (
    <svg width={w} height={h} className="plot" aria-label={`${MEASURE[run.task]} on the validation images by epoch`}>

      {[0, 0.25, 0.5, 0.75, 1].map((v) => <g key={v}><line x1={l} x2={w - r} y1={y(v)} y2={y(v)} className="grid" /><text x={l - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
      {ticks(1, run.epochs, 8).filter((e) => e >= 1).map((e) => <text key={e} x={x(e)} y={h - 6} textAnchor="middle">{e}</text>)}
      {beside && <path d={line(beside.curve)} className="other-line" />}
      <path d={line(run.curve)} className="main-line" />
      {best !== undefined && <><circle cx={x(run.best)} cy={y(best)} r={5} className="gem" /><text x={x(run.best)} y={y(best) - 12} textAnchor="middle" className="strong">{best.toFixed(2)}</text></>}
    </svg>
  );
}

/** The trials of a sweep, each value against its score. */
export function Trials({ w, h, sweep }: { w: number; h: number; sweep: Program["sweeps"][number] }) {
  const [l, r, top, b] = [44, 24, 24, 28];
  const values = [...sweep.trials].sort((m, n) => m.value - n.value);
  const best = values.reduce((m, n) => (n.score > m.score ? n : m));
  const [lo, hi] = spanOf(values.map((v) => v.score), 0.2);
  const x = (i: number) => l + ((i + 0.5) / values.length) * (w - l - r);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (h - top - b);
  return (
    <svg width={w} height={h} className="plot" aria-label={`Score by ${sweep.over}`}>
      {ticks(lo, hi, 4).map((v) => <g key={v}><line x1={l} x2={w - r} y1={y(v)} y2={y(v)} className="grid" /><text x={l - 8} y={y(v) + 4} textAnchor="end">{v.toFixed(2)}</text></g>)}
      <path d={values.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v.score)}`).join("")} className="main-line" />
      {values.map((v, i) => <g key={v.value}><circle cx={x(i)} cy={y(v.score)} r={v === best ? 7 : 5} className={v === best ? "gem" : "point"} /><text x={x(i)} y={y(v.score) - 13} textAnchor="middle" className={v === best ? "strong" : "soft"}>{v.score.toFixed(2)}</text><text x={x(i)} y={h - 7} textAnchor="middle">{v.value.toLocaleString("en-US", { maximumFractionDigits: 5 })}{i === values.length - 1 && sweep.unit ? ` ${sweep.unit}` : ""}</text></g>)}
    </svg>
  );
}

/** How many days a day lies after another. */
const atDay = (d: string, y0: string): number => (Date.parse(d) - Date.parse(y0)) / 864e5;
/** A season as a line from one day to another, with whatever stands on it. */
export function Season({ w, h, from, to, children }: { w: number; h: number; from: string; to: string; children: (x: (d: string) => number, mid: number) => ReactNode }) {
  const days = atDay(to, from);
  const x = (d: string) => 14 + (atDay(d, from) / days) * (w - 28);
  const months: string[] = [];
  for (let y = yearOf(from), m = Number(from.slice(5, 7)); `${y}-${String(m).padStart(2, "0")}-01` <= to; m += 1) { if (m > 12) { m = 1; y += 1; } months.push(`${y}-${String(m).padStart(2, "0")}-01`); }
  return (
    <svg width={w} height={h} className="plot" aria-label="Dates">
      {months.filter((d) => d >= from && d <= to).map((d) => <g key={d}><line x1={x(d)} x2={x(d)} y1={4} y2={h - 20} className="grid" /><text x={x(d) + 5} y={h - 6}>{day(d, d.slice(5, 7) === "01").replace(" 1", "")}</text></g>)}
      <line x1={14} x2={w - 14} y1={h - 20} y2={h - 20} className="base" />
      {children(x, h - 20)}
    </svg>
  );
}
/** The share of a plant's things in a state on each date, and the day it passed the level. */
export function Share({ w, h, all, level, on, others = [] }: { w: number; h: number; all: [string, number][]; level: number; on?: string; others?: [string, number][][] }) {
  const [l, r, top, b] = [40, 16, 10, 24];
  if (!all.length) return null;
  const every = [all, ...others].flat().map(([d]) => d).sort();
  const [from, to] = [every[0], every[every.length - 1]];
  const x = (d: string) => l + (atDay(d, from) / Math.max(1, atDay(to, from))) * (w - l - r);
  const y = (v: number) => top + (1 - v / 100) * (h - top - b);
  const named = (i: number): string => { let last = all[0][0]; for (let k = 1; k < i; k += 1) if (x(all[k][0]) - x(last) > 62) last = all[k][0]; return last; };
  const line = (q: [string, number][]) => q.map(([d, v], i) => `${i ? "L" : "M"}${x(d)} ${y(v)}`).join("");
  return (
    <svg width={w} height={h} className="plot" aria-label="Percent by date">
      {[0, 50, 100].map((v) => <text key={v} x={l - 8} y={y(v) + 4} textAnchor="end">{v}%</text>)}
      <line x1={l} x2={w - r} y1={y(level)} y2={y(level)} className="level" />
      {others.map((q, i) => <path key={i} d={line(q)} className="other-line" />)}
      <path d={line(all)} className="main-line" />
      {all.map(([d, v], i) => <g key={`${d}${i}`}><circle cx={x(d)} cy={y(v)} r={4} className="visit" />{(i === 0 || i === all.length - 1 || (x(d) - x(named(i)) > 62 && x(to) - x(d) > 78)) && <text x={x(d)} y={h - 7} textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}>{day(d, false)}</text>}</g>)}
      {on && on >= from && on <= to && <rect x={x(on) - 5} y={y(level) - 5} width={10} height={10} rx={1.5} transform={`rotate(45 ${x(on)} ${y(level)})`} className="gem" />}
    </svg>
  );
}
