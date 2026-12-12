import type { ReactNode } from "react";

import raw from "../../local/mosaic/mosaic.json";

import { Sized } from "./shell";

/** An invented mosaic of 12 rows of 10 plots, five trees planted to a plot, at 2.5 cm to a pixel. */
export interface Stem { plot: string; x: number; y: number; r: number; state: string }
export const STEMS = raw as Stem[];
export const [WIDE, HIGH] = [4000, 2000];
export const PLOT = 390;
export const LEFT = 51;
export const plotAt = (n: number) => LEFT + (n - 1) * PLOT;
export const standing = STEMS.filter((t) => t.state === "standing");
export const sprouts = STEMS.filter((t) => t.state === "sprout");
export const widest = Math.max(...STEMS.map((t) => t.r * 2));
export const numberOf = (t: Stem) => Number(t.plot.slice(1));

export type Box = [number, number, number, number];
/** A piece of the mosaic, with what is drawn on it in the mosaic's own pixels. */
export const Ortho = ({ at = [0, 0, WIDE, HIGH], fit = "slice", children }: { at?: Box; fit?: "slice" | "meet"; children?: ReactNode }) => (
  <svg className="crop" viewBox={at.join(" ")} preserveAspectRatio={`xMidYMid ${fit}`} aria-label="Mosaic">
    <image href="/local/mosaic/mosaic.jpg" width={WIDE} height={HIGH} />
    {children}
  </svg>
);
/** A piece of the mosaic filling its box, with a ruler of letters and numbers along the two edges in view. `text` is in screen pixels. */
export const Ruled = ({ at = [0, 0, WIDE, HIGH], text = 13, numbers = true, children }: { at?: Box; text?: number; numbers?: boolean; children: (px: number, left: number, top: number) => ReactNode }) => (
  <Sized>
    {(w, h) => {
      const px = 1 / Math.max(w / at[2], h / at[3]);
      const [left, top] = [at[0] + (at[2] - w * px) / 2, at[1] + (at[3] - h * px) / 2];
      return <Ortho at={at}>{children(px, left, top)}<Names left={left} top={top} text={text * px} numbers={numbers} /></Ortho>;
    }}
  </Sized>
);
const still = { vectorEffect: "non-scaling-stroke" as const };

/** Where no image of the last capture opened, which is invented. */
export const HOLE: [number, number][] = [[1240, 1505], [1580, 1470], [1990, 1520], [2360, 1490], [2420, 1700], [2350, 1905], [1960, 1880], [1600, 1930], [1290, 1890], [1200, 1690]];
export const Hole = ({ width = 2 }: { width?: number }) => <polygon points={HOLE.map((p) => p.join(",")).join(" ")} fill="#161616" stroke="#fff" strokeWidth={width} strokeDasharray="5 4" {...still} />;
/** The rows' letters and the plots' numbers along two edges of what is in view. */
export const Names = ({ left = 0, top = 0, text = 52, numbers = true }: { left?: number; top?: number; text?: number; numbers?: boolean }) => {
  const line = { fontSize: text, fontWeight: 500, fill: "#d8d8d4", textAnchor: "middle" as const };
  const edge = text * 1.7;
  return (
    <g>
      <rect x={left} y={top} width={edge} height={HIGH * 2} fill="#212121" />
      {numbers && <rect x={left} y={top} width={WIDE * 2} height={edge} fill="#212121" />}
      {[...new Set(STEMS.map((t) => t.plot[0]))].map((row) => {
        const y = STEMS.find((t) => t.plot[0] === row)?.y ?? 0;
        return y > top + (numbers ? edge + text * 0.3 : text * 0.5) ? <text key={row} x={left + edge / 2} y={y + text * 0.35} {...line}>{row}</text> : null;
      })}
      {numbers && Array.from({ length: 10 }, (_, i) => plotAt(i + 1) + PLOT / 2).map((x, i) => (x > left + edge + text ? <text key={x} x={x} y={top + edge / 2 + text * 0.36} {...line}>{i + 1}</text> : null))}
    </g>
  );
};

export const TILE = 384;
export const LAP = 96;
const STEP = TILE - LAP;
export const SIDES = [
  { name: "Train", color: "#8fb593", from: 1, to: 6 },
  { name: "Validation", color: "#3aa7cc", from: 8, to: 8 },
  { name: "Holdout", color: "#bd9a14", from: 10, to: 10 },
];
export const treesIn = (from: number, to: number) => standing.filter((t) => numberOf(t) >= from && numberOf(t) <= to).length;

/** The middle of the gap below the first row that lies under a height. */
const rowsFrom = (under: number) => {
  const rows = [...new Set(STEMS.map((t) => t.plot[0]))].map((r) => STEMS.find((t) => t.plot[0] === r)?.y ?? 0).filter((y) => y > under);
  return (rows[0] + rows[1]) / 2;
};

/** The corners of the tiles that cover one side of the split, the last of a row moved back to end at its edge. */
export function tilesOf(from: number, to: number): [number, number][] {
  const [l, r] = [plotAt(from), plotAt(to + 1)];
  const along = (a: number, b: number) => { const all = []; for (let p = a; p + TILE < b; p += STEP) all.push(p); return [...all, b - TILE]; };
  return along(0, HIGH).flatMap((y) => along(l, r).map((x): [number, number] => [x, y]));
}

/** The split as blocks of plots, with what is left out between them dimmed. A side's name stands between the first two rows in view. */
export const Split = ({ text, left, top }: { text: number; left: number; top: number }) => (
  <>
    {[7, 9].map((n) => <rect key={n} x={plotAt(n)} y={0} width={PLOT} height={HIGH} fill="#161616" fillOpacity={0.72} />)}
    {SIDES.map((s) => (
      <g key={s.name}>
        <rect x={plotAt(s.from)} y={6} width={PLOT * (s.to - s.from + 1)} height={HIGH - 12} fill={s.color} fillOpacity={0.1} stroke={s.color} strokeWidth={2} {...still} />
        <text x={Math.max(left + text * 1.9, plotAt(s.from)) + text * 0.5} y={rowsFrom(top + text * 1.7) + text * 0.36} fontSize={text} fontWeight={600} fill="#fff" stroke="#161616" strokeWidth={text / 4} paintOrder="stroke">{s.name}</text>
      </g>
    ))}
  </>
);
/** The tiles of the training blocks, one in hand, and the tile beside it that shares its edge. */
export function Tiles({ lit }: { lit: number }) {
  const all = tilesOf(1, 6);
  const [x, y] = all[lit];
  return (
    <>
      {all.map(([a, b]) => <rect key={`${a}-${b}`} x={a} y={b} width={TILE} height={TILE} fill="none" stroke="#fff" strokeOpacity={0.28} strokeWidth={1} {...still} />)}
      <rect x={x + STEP} y={y} width={TILE} height={TILE} fill="none" stroke="#fff" strokeOpacity={0.8} strokeDasharray="5 4" strokeWidth={1.5} {...still} />
      <rect x={x} y={y} width={TILE} height={TILE} fill="#fff" fillOpacity={0.1} stroke="#fff" strokeWidth={2.5} {...still} />
    </>
  );
}
export const Stems = ({ of = standing, r = 11, ring }: { of?: Stem[]; r?: number; ring?: boolean }) => (
  <>{of.map((t) => ring
    ? <rect key={`${t.x}-${t.y}`} x={t.x - t.r - 5} y={t.y - t.r - 5} width={t.r * 2 + 10} height={t.r * 2 + 10} rx={3} fill="#b9dcbc" fillOpacity={0.14} stroke="#b9dcbc" strokeWidth={1.75} {...still} />
    : <circle key={`${t.x}-${t.y}`} cx={t.x} cy={t.y} r={r} fill="#b9dcbc" stroke="#161616" strokeWidth={1} {...still} />)}</>
);
