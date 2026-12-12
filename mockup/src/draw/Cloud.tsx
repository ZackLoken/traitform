import { useLayoutEffect, useMemo, useRef } from "react";

import { crownOf, index, noise, type Orchard, type Plant, pointsOn, type Program, type Raster, seed, spread, touching, truthOf, yearOf } from "../program";
import { tone } from "./Field";

/** A plant and its neighbors as points in meters, and the same ground as a surface of heights. */

type P = [x: number, y: number, z: number, kind: number];
const [GROUND, LOW, OTHER, MINE, TUBE] = [0, 1, 2, 3, 4];
export interface Stand { high: number; wide: number; points: P[]; slope: (x: number, y: number) => number; around: { x: Plant; at: [number, number]; high: number; wide: number }[]; counts: Record<number, number>; thin: boolean }

/** How high a plant stands on a day, in meters. */
const heightOf = (p: Program, x: Plant, year: number): number => { const t = p.traits.find((y) => y.kind === "3D size" && y.unit === "m" && y.crop === x.crop) ?? p.traits.find((y) => y.kind === "3D size" && y.unit === "m"); return t ? Math.max(0.6, truthOf(p, t, x, year)) : 2.6; };

function standOf(p: Program, r: Raster, o: Orchard, id: string, thin: boolean): Stand | null {
  const me = index(p).plant.get(id);
  if (!me) return null;
  const s = seed(id);
  const tilt: [number, number] = [0.02 + noise(seed(o.id), 1) * 0.05, 0.02];
  const slope = (x: number, y: number) => tilt[0] * x + tilt[1] * y + 0.05 * Math.sin(x * 1.3 + s) * Math.cos(y * 0.9);
  const [ax, ay] = o.apart;
  const around = (index(p).plantsIn.get(o.id) ?? []).filter((x) => Math.abs(x.row - me.row) <= 1 && Math.abs(x.col - me.col) <= 3 && x.state !== "replaced").map((x) => ({ x, at: [(x.col - me.col) * ax, (x.row - me.row) * ay] as [number, number], high: heightOf(p, x, yearOf(r.day)), wide: crownOf(p, x, o) }));
  const points: P[] = [];
  const [rx, ry] = [ax * 3.6, ay * 1.7];
  let n = 0;
  const next = () => noise(s, (n += 1), 5);
  const bell = () => (next() + next() + next() + next() - 2) * 0.87;
  for (let i = 0; i < 30000; i += 1) {
    const [x, y] = [(next() - 0.5) * 2 * rx, (next() - 0.5) * 2 * ry];
    const tall = next() < 0.4 && Math.abs((((y + ay * 1.5) % ay) + ay) % ay - ay / 2) > ay * 0.18;
    points.push([x, y, slope(x, y) + (tall ? next() * next() * 0.3 : next() * 0.03), tall ? LOW : GROUND]);
  }
  for (const q of around) {
    const mine = q.x.id === id;
    const kind = mine ? MINE : OTHER;
    const base = slope(...q.at);
    if (q.x.state === "dead") { for (let i = 0; i < 160; i += 1) points.push([q.at[0] + bell() * 0.05, q.at[1] + bell() * 0.05, base + next() * q.high * 0.5, OTHER]); continue; }
    const meets = touching(p, q.x);
    const toward = meets ? (meets.col > q.x.col ? 0 : Math.PI) : null;
    const limbs = Array.from({ length: 14 }, (_, i) => (toward !== null && i > 11 ? { a: toward + (i - 12.5) * 0.2, from: q.high * 0.3, up: 0.35 + (i - 12) * 0.3, out: 1.1 } : { a: next() * 6.283, from: q.high * (0.2 + next() * 0.3), up: i ? 0.4 + next() * 0.6 : 1.04, out: i ? 0.5 + next() * 0.5 : 0.06 }));
    const many = (thin && mine ? 140 : mine ? pointsOn(id) : 2600) * 0.95;
    for (let i = 0; i < many / 19; i += 1) { const a = next() * 6.283; points.push([q.at[0] + Math.cos(a) * 0.04, q.at[1] + Math.sin(a) * 0.04, base + next() * q.high * 0.5, kind]); }
    if (index(p).crop.get(q.x.crop)?.plant === "tree") for (let i = 0; i < many * 0.06; i += 1) { const a = next() * 6.283; points.push([q.at[0] + Math.cos(a) * 0.09, q.at[1] + Math.sin(a) * 0.09, base + next() * 1.1, TUBE]); }
    for (let i = 0; i < many; i += 1) {
      const l = limbs[Math.floor(next() * limbs.length)];
      const t = Math.sqrt(next());
      const puff = q.wide * (0.08 + 0.16 * t);
      const z = l.from + (q.high * 0.97 - l.from) * l.up * t + bell() * puff * 0.7;
      points.push([q.at[0] + Math.cos(l.a) * q.wide * l.out * t * 0.9 + bell() * puff, q.at[1] + Math.sin(l.a) * q.wide * l.out * t * 0.9 + bell() * puff, base + Math.max(0.05, Math.min(z, q.high - next() * 0.04)), kind]);
    }
  }
  const mine = around.find((q) => q.x.id === id);
  const counts: Record<number, number> = {};
  for (const q of points) if (Math.hypot(q[0], q[1]) < (mine?.wide ?? 1) * 1.1) counts[q[3]] = (counts[q[3]] ?? 0) + 1;
  return { high: mine?.high ?? 2.6, wide: mine?.wide ?? 1, points, slope, around, counts, thin };
}
export const CLASSES: [string, number, string][] = [["Ground", GROUND, "#a08a5c"], ["Low vegetation", LOW, "#7f8f58"], ["Tree shelter", TUBE, "#c4bca8"]];
const INK: Record<number, [number, number, number]> = { [GROUND]: [124, 108, 84], [LOW]: [110, 124, 80], [OTHER]: [92, 108, 94], [MINE]: [132, 198, 136], [TUBE]: [200, 192, 172] };

type Eye = (x: number, y: number, z: number) => [number, number, number] | null;
const AZ = -0.62;
const EL = 0.24;
/** The eye a little over the plants, looking at the one in hand. */
function eyeOf(w: number, h: number, s: Stand): Eye {
  const near = Math.max(6.5, s.high * 3.1);
  const f = Math.max(h * 1.6, w * 0.82);
  return (x, y, z) => {
    const up0 = z - s.high * 0.5;
    const [rx, ry] = [x * Math.cos(AZ) - y * Math.sin(AZ), x * Math.sin(AZ) + y * Math.cos(AZ)];
    const depth = near + ry * Math.cos(EL) - up0 * Math.sin(EL);
    if (depth < near * 0.55) return null;
    const up = ry * Math.sin(EL) + up0 * Math.cos(EL);
    return [w / 2 + (rx / depth) * f, h / 2 - (up / depth) * f, depth];
  };
}
function useDrawn(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, on: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = ref.current as HTMLCanvasElement;
    const ratio = window.devicePixelRatio || 1;
    el.width = w * ratio; el.height = h * ratio;
    const ctx = el.getContext("2d") as CanvasRenderingContext2D;
    ctx.scale(ratio, ratio);
    draw(ctx);
  }, [w, h, ...on]); // eslint-disable-line
  return <canvas ref={ref} style={{ width: w, height: h }} />;
}

/** The cloud with the plant in hand lit and its neighbors dim. */
export function Points({ w, h, s }: { w: number; h: number; s: Stand }) {
  return useDrawn(w, h, (ctx) => {
    const eye = eyeOf(w, h, s);
    const seen = s.points.flatMap((q) => { const at = eye(q[0], q[1], q[2]); return at && at[0] > 0 && at[0] < w && at[1] > 0 && at[1] < h ? [{ at, q }] : []; }).sort((a, b) => b.at[2] - a.at[2]);
    const far = Math.max(8, s.high * 5.5);
    for (const { at, q } of seen) {
      const high = Math.max(0, Math.min(1, q[2] / s.high));
      const lift = q[3] === MINE ? 0.6 + high * 0.7 : Math.max(0.32, 1.05 - at[2] / far * 0.62);
      const [r, g, b] = INK[q[3]].map((v) => Math.min(255, v * lift));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      const size = Math.max(1.1, 13 / at[2]);
      ctx.fillRect(at[0], at[1], size, size);
    }
  }, [s]);
}

/** The height of everything at a place, as a height model holds it. */
function topAt(s: Stand, x: number, y: number, bare: boolean): number {
  let z = 0;
  if (!bare) for (const q of s.around) {
    const d = Math.hypot(x - q.at[0], y - q.at[1]) / q.wide;
    if (d < 1.15 && q.x.state !== "dead") z = Math.max(z, q.high * Math.max(0, 1 - d ** 2.6 * 0.72) * (0.86 + 0.14 * noise(seed(q.x.id), Math.round(x * 7), Math.round(y * 7))));
  }
  return z + spread(Math.round(x * 9), Math.round(y * 9), 3) * 0.02;
}
/** A height model as a surface, light where it is high. */
export function Surface({ w, h, s, bare, ground }: { w: number; h: number; s: Stand; bare: boolean; ground: boolean }) {
  return useDrawn(w, h, (ctx) => {
    const eye = eyeOf(w, h, s);
    const xs = Math.max(...s.around.map((q) => Math.abs(q.at[0])), 3) * 1.1;
    const ys = Math.max(...s.around.map((q) => Math.abs(q.at[1])), 3) * 1.3;
    const [nx, ny] = [120, 96];
    const z = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => { const [x, y] = [(i / nx - 0.5) * 2 * xs, (j / ny - 0.5) * 2 * ys]; return topAt(s, x, y, bare) + (ground ? s.slope(x, y) : 0); }));
    const quads: { d: number; at: [number, number][]; color: string }[] = [];
    for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => eye((a / nx - 0.5) * 2 * xs, (b / ny - 0.5) * 2 * ys, z[b][a]));
      if (c.some((q) => !q)) continue;
      const at = c as [number, number, number][];
      const mean = (z[j][i] + z[j + 1][i + 1]) / 2;
      const light = 0.75 + Math.max(-0.35, Math.min(0.4, (z[j][i] - z[j][i + 1]) * 0.9 + (z[j][i] - z[j + 1][i]) * 0.5));
      const [r, g, b] = [1, 3, 5].map((k) => parseInt(tone(Math.min(0.99, Math.max(0, mean / s.high))).slice(k, k + 2), 16) * light);
      quads.push({ d: Math.max(...at.map((q) => q[2])), at: at.map((q) => [q[0], q[1]]), color: `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})` });
    }
    quads.sort((a, b) => b.d - a.d);
    for (const q of quads) { ctx.fillStyle = q.color; ctx.strokeStyle = q.color; ctx.beginPath(); q.at.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  }, [s, bare, ground]);
}

/** A slice through the plant, with the ground line, the top, and the height between them. */
export function Slice({ w, h, s, said, unseen }: { w: number; h: number; s: Stand; said: string; unseen: string | null }) {
  const span = Math.max(s.high * 1.35, 1.6);
  const k = (h - 34) / span;
  const mid = w * 0.46;
  const zero = s.slope(0, 0);
  const x = (v: number) => mid + v * k;
  const y = (z: number) => h - 22 - (z - zero + span * 0.06) * k;
  const points = useDrawn(w, h, (ctx) => {
    for (const q of s.points) {
      if (Math.abs(q[1]) > Math.max(0.25, s.wide * 0.3)) continue;
      const [a, b] = [x(q[0]), y(q[2])];
      if (a < 0 || a > w) continue;
      const lift = q[3] === MINE ? 0.7 + 0.5 * Math.min(1, q[2] / s.high) : 0.72;
      const [r, g, c] = INK[q[3]].map((v) => Math.min(255, v * lift));
      ctx.fillStyle = `rgb(${r},${g},${c})`; ctx.fillRect(a, b, 1.8, 1.8);
    }
  }, [s]);
  return (
    <>
      {points}
      <svg width={w} height={h} className="plot over" aria-label={`Slice, ${said}`}>
        <path d={Array.from({ length: 121 }, (_, i) => -span * 2 + (i / 120) * span * 4).filter((v) => x(v) > -4 && x(v) < w + 4).map((v, i) => `${i ? "L" : "M"}${x(v)} ${y(s.slope(v, 0))}`).join("")} className={`ground-line ${unseen ? "dashed" : ""}`} />
        <line x1={x(-s.wide)} x2={x(s.wide)} y1={y(zero + s.high)} y2={y(zero + s.high)} className="top-line" /><line x1={mid} x2={mid} y1={y(zero)} y2={y(zero + s.high)} className="height-line" />
        <circle cx={mid} cy={y(zero + s.high)} r={5} className="top-dot" /><circle cx={mid} cy={y(zero)} r={5} className="ground-dot" />
        <text x={mid + 10} y={y(zero + s.high) - 9} className="strong halo">{said}</text>
        {unseen && <text x={10} y={h - 6} className="soft">{unseen}</text>}
      </svg>
    </>
  );
}

/** The plant from above, with its edge. */
export function Above({ w, h, s }: { w: number; h: number; s: Stand }) {
  const k = Math.min(w, h) / (s.wide * 4.4);
  const points = useDrawn(w, h, (ctx) => {
    for (const q of [...s.points].sort((a, b) => a[2] - b[2])) {
      const [a, b] = [w / 2 + q[0] * k, h / 2 + q[1] * k];
      if (a < 0 || a > w || b < 0 || b > h) continue;
      const lift = q[3] === MINE ? 0.55 + 0.75 * Math.min(1, q[2] / s.high) : q[3] === OTHER ? 0.8 : 0.6;
      const [r, g, c] = INK[q[3]].map((v) => Math.min(255, v * lift));
      ctx.fillStyle = `rgb(${r},${g},${c})`; ctx.fillRect(a, b, 2.1, 2.1);
    }
  }, [s]);
  return <>{points}<svg width={w} height={h} className="plot over"><circle cx={w / 2} cy={h / 2} r={s.wide * 1.06 * k} fill="none" className="top-line" /></svg></>;
}
export const useStand = (p: Program, r: Raster, o: Orchard, id: string, thin: boolean): Stand | null => useMemo(() => standOf(p, r, o, id, thin), [p, r, o, id, thin]);
