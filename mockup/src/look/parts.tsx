import { Hammer, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { bounds } from "../content/outline";
import { type Content, isLabel, type Photo } from "../content/types";

import { crossing, DAYS, dayName, type Grown, GROWN, PER_ROW, ROWS, sisters } from "./field";
import { colorOf, Crop } from "./shell";

/** What is in question is white with a triangle, since no hue is told apart from the three values' colors. */
export const ASKED = "#ffffff";
export const Asked = () => <TriangleAlert className="i asked" aria-label="In question" />;
/** Stands beside what is drawn and not built. */
export const Soon = () => <Hammer className="soon" aria-label="Not built" />;
/** A milestone is a diamond and an image date a circle, wherever either is drawn. `open` is where it would be. */
export const Gem = ({ x, y, r = 5, open, fill = ASKED }: { x: number; y: number; r?: number; open?: boolean; fill?: string }) => (
  <rect x={x - r} y={y - r} width={r * 2} height={r * 2} rx={1.5} transform={`rotate(45 ${x} ${y})`} fill={open ? "#212121" : fill} stroke={open ? fill : "#212121"} strokeWidth={open ? 2 : 1.5} />
);
export const plant = (id: string) => GROWN.find((b) => b.id === id) as Grown;
export const signed = (n: number) => `${n > 0 ? "+" : ""}${n} d`;

/** The share of one plant over the season, its sister plants behind it, and a lead from each day to its photo below. */
export function Season({ of, w, h, columns, bend = 2 }: { of: Grown; w: number; h: number; columns?: number; bend?: number }) {
  const [l, r, t, b] = [40, 16, 8, columns ? 34 : 22];
  const x = (d: number) => l + (d / DAYS[4]) * (w - l - r);
  const y = (v: number) => t + (1 - v / 100) * (h - t - b);
  const line = (b: Grown) => b.share.map((s, i) => `${i ? "L" : "M"}${x(b.days[i])} ${y(s)}`).join("");
  const at = crossing(of.share, 5, of.days) as number;
  const others = sisters(of);
  return (
    <svg width={w} height={h} className="plot" aria-label="Share over the season">
      {[0, 50, 100].map((v) => <text key={v} x={l - 8} y={y(v) + 4} textAnchor="end">{v}%</text>)}
      <line x1={l} x2={w - r} y1={y(5)} y2={y(5)} stroke="#6f6f6c" strokeDasharray="3 4" />
      {others.map((s) => <path key={s.id} d={line(s)} fill="none" stroke="#8f8f8b" strokeWidth={1.25} />)}
      <text x={x(30)} y={y(others[0].share[3] * 0.62) - 8} textAnchor="end" className="soft">Accession {of.accession}</text>
      <path d={line(of)} fill="none" stroke={ASKED} strokeWidth={2.25} />
      {of.share.map((s, i) => <circle key={of.days[i]} cx={x(of.days[i])} cy={y(s)} r={4} fill={i === bend ? ASKED : "#212121"} stroke={ASKED} strokeWidth={2} />)}
      <text x={x(38.6)} y={y(40)} className="strong">{of.id}</text>
      <Gem x={x(at)} y={y(5)} r={5.5} />
      <text x={x(at) - 10} y={y(5) - 8} textAnchor="end" className="strong">{dayName(at)}</text>
      <text x={l + 6} y={y(5) - 6}>5%</text>
      {columns
        ? of.days.map((d, i) => <path key={d} d={`M${x(d)} ${y(0) + 7}V${y(0) + 13}L${((i + 0.5) * (w + 8)) / columns - 4} ${h}`} fill="none" stroke={i === bend ? ASKED : "#4b4b49"} strokeWidth={1.25} />)
        : DAYS.map((d, i) => <text key={d} x={x(d)} y={h - 4} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>{i > 1 ? dayName(d).split(" ")[1] : dayName(d)}</text>)}
    </svg>
  );
}

/** The dates of two plants among those of their accessions, as they stand and as they would be. */
export function Sisters({ w, h, rows }: { w: number; h: number; rows: { of: Grown; now: number; then: number }[] }) {
  const [l, r] = [92, 16];
  const [lo, hi] = [23, 39];
  const x = (d: number) => l + ((Math.ceil(d) - lo) / (hi - lo)) * (w - l - r);
  const step = (h - 22) / rows.length;
  return (
    <svg width={w} height={h} className="plot" aria-label="Dates of the same accession">
      {[24, 28, 32, 36].map((d) => <g key={d}><line x1={x(d)} x2={x(d)} y1={2} y2={h - 20} stroke="#2e2e2e" /><text x={x(d)} y={h - 4} textAnchor="middle">{dayName(d)}</text></g>)}
      {rows.map(({ of, now, then }, i) => {
        const y = step * (i + 0.5);
        return (
          <g key={of.id}>
            <text x={0} y={y + 4}>Accession {of.accession}</text>
            {sisters(of).map((s, j, all) => <Gem key={s.id} x={x(s.day as number)} y={y + 13 + all.slice(0, j).filter((o) => Math.ceil(o.day as number) === Math.ceil(s.day as number)).length * 6} r={2.75} fill="#8f8f8b" />)}
            <line x1={x(now)} x2={x(then)} y1={y} y2={y} stroke={ASKED} strokeWidth={1.25} />
            <Gem x={x(now)} y={y} />
            <Gem x={x(then)} y={y} r={6} open />
            <text x={x(now)} y={y - 11} textAnchor="middle" className="strong">{of.id}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** The planting, each plant a point. `color` gives a plant its color, and null leaves it open. */
export function Field({ w, h, color, lit, names = true, over, size, scale, number }: {
  w: number; h: number; color: (b: Grown) => string | null; lit?: (b: Grown) => boolean; names?: boolean;
  over?: (x: (c: number) => number, y: (r: number) => number, d: number) => ReactNode; size?: number;
  /** A point's share of the full size, and a number to write in it. */
  scale?: (b: Grown) => number; number?: (b: Grown) => number | null;
}) {
  const l = names ? 20 : 6;
  const dx = (w - l - 8) / PER_ROW;
  const dy = (h - 8) / ROWS.length;
  const d = size ?? Math.min(dx * (number ? 0.44 : 0.36), dy * 0.34, number ? 30 : 15);
  const x = (c: number) => l + (c + 0.5) * dx;
  const y = (r: number) => 4 + (r + 0.5) * dy;
  return (
    <svg width={w} height={h} className="plot" aria-label="The planting">
      {names && [...ROWS].map((r, i) => <text key={r} x={4} y={y(i) + 4}>{r}</text>)}
      {GROWN.map((b) => {
        const fill = color(b);
        const k = d * (scale?.(b) ?? 1);
        const n = number?.(b);
        return (
          <g key={b.id}>
            {lit?.(b) && <circle cx={x(b.col)} cy={y(b.row)} r={k + 4} fill="none" stroke="#fff" strokeWidth={1.75} />}
            <circle cx={x(b.col)} cy={y(b.row)} r={k} fill={fill ?? "none"} stroke={fill ? "none" : "#6f6f6c"} strokeWidth={1.5} strokeDasharray={fill ? undefined : "2.5 2.5"} />
            {n ? <text x={x(b.col)} y={y(b.row) + 4} textAnchor="middle" style={{ fill: n >= 39 ? "#16262b" : "#ededeb", fontWeight: 500 }}>{Math.round(n)}</text> : null}
          </g>
        );
      })}
      {over?.(x, y, d)}
    </svg>
  );
}

export const Marks = ({ c, photo, width = 2 }: { c: Content; photo: Photo; width?: number }) => (
  <>
    {photo.shapes.filter(isLabel).map((s) => {
      const [x, y, w, h] = bounds(s);
      const line = { fill: colorOf(c, s.value), fillOpacity: 0.2, stroke: colorOf(c, s.value), strokeWidth: width, vectorEffect: "non-scaling-stroke" as const };
      return s.polygon ? <polygon key={s.id} points={s.polygon.map((p) => p.join(",")).join(" ")} {...line} /> : <rect key={s.id} x={x} y={y} width={w} height={h} rx={3} {...line} />;
    })}
  </>
);
/** The share of a photo's shapes that have reached the last value, with how many have none. */
export const counted = (c: Content, photo: Photo) => {
  const every = photo.shapes.filter(isLabel).filter((s) => s.subject === c.subjects[0].id);
  const all = every.filter((s) => s.value);
  const last = all.filter((s) => s.value === c.subjects[0].values[c.subjects[0].values.length - 1].id).length;
  const none = every.length - all.length;
  return { all: all.length, none, part: (last / all.length) * 100, of: `${last} of ${all.length}`, share: `${Math.round((last / all.length) * 100)}%` };
};
/** The values' colors, named where no list of layers names them. */
export const Values = ({ c }: { c: Content }) => (
  <div className="keys">{c.subjects[0].values.map((v) => <span key={v.id}><i className="box1 filled" style={{ borderColor: colorOf(c, v.id) }} />{v.name}</span>)}</div>
);

/** A plant's photo of one day, with its count and share. */
export function DayPhoto({ c, photo, at, day, asked, children, width = 1.5 }: {
  c: Content; photo: Photo; at?: [number, number, number, number]; day: string; asked?: boolean; children?: ReactNode; width?: number;
}) {
  const n = counted(c, photo);
  return (
    <figure className={`day-photo ${asked ? "in-question" : ""}`}>
      <figcaption><span>{asked && <Asked />}{day}</span><span>{n.none > 0 && <i className="unset">{n.none} unset</i>}<i>{n.of}</i><b>{n.share}</b></span></figcaption>
      <Crop photo={photo} at={at ?? [120, 560, 2160, 2640]}><Marks c={c} photo={photo} width={width} /></Crop>
      {children}
    </figure>
  );
}
