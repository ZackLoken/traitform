import { type PointerEvent, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";

import { crownOf, type Height, index, noise, once, type Orchard, type Plant, plantHigh, pointsOn, type Program, type Raster, seed, spread, touching, yearOf } from "../program";
import { tone } from "./Field";

/** A plant and its neighbors as points in meters, and the same ground as a surface of heights. */

type P = [x: number, y: number, z: number, kind: number];
const [GROUND, LOW, OTHER, MINE, TUBE, NOISE] = [0, 1, 2, 3, 4, 5];
/** The height above which a plant stands in a tree shelter, in m: the made-up bushes reach 3.4 m at most (plantHigh) and the trees average 4.6 m (the height trait in local/names.json). */
const TALL = 3.5;
export interface Stand { high: number; wide: number; points: P[]; slope: (x: number, y: number) => number; around: { x: Plant; at: [number, number]; high: number; wide: number }[]; counts: Record<number, number>; thin: boolean }

/** A plant of a point cloud and its neighbors, as they are drawn, or nothing where the plant is not known. */
function standOf(p: Program, r: Raster, o: Orchard, id: string, thin: boolean): Stand | null {
  const me = index(p).plant.get(id);
  if (!me) return null;
  const s = seed(id);
  const tilt: [number, number] = [0.02 + noise(seed(o.id), 1) * 0.05, 0.02];
  const slope = (x: number, y: number) => tilt[0] * x + tilt[1] * y + 0.05 * Math.sin(x * 1.3 + s) * Math.cos(y * 0.9);
  const [ax, ay] = o.apart;
  const around = (index(p).plantsIn.get(o.id) ?? []).filter((x) => Math.abs(x.row - me.row) <= 1 && Math.abs(x.col - me.col) <= 3 && x.state !== "replaced").map((x) => ({ x, at: [(x.col - me.col) * ax, (x.row - me.row) * ay] as [number, number], high: plantHigh(p, x, yearOf(r.day)), wide: crownOf(p, x, o) }));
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
    const limbs = Array.from({ length: 14 }, (_, i) => (toward !== null && i > 10 ? { a: toward + (i - 12) * 0.2, from: q.high * 0.3, up: 0.3 + (i - 11) * 0.2, out: 1.4 } : { a: next() * 6.283, from: q.high * (0.2 + next() * 0.3), up: i ? 0.4 + next() * 0.6 : 1.04, out: i ? 0.5 + next() * 0.5 : 0.06 }));
    const many = (thin && mine ? 140 : mine ? pointsOn(id) : 2600) * 0.95;
    for (let i = 0; i < many / 19; i += 1) { const a = next() * 6.283; points.push([q.at[0] + Math.cos(a) * 0.04, q.at[1] + Math.sin(a) * 0.04, base + next() * q.high * 0.5, kind]); }
    if (mine) for (let i = 0; i < many * 0.01; i += 1) points.push([q.at[0] + bell() * q.wide, q.at[1] + bell() * q.wide, base + q.high * (1.08 + next() * 0.4), NOISE]);
    if (q.high > TALL) for (let i = 0; i < many * 0.06; i += 1) { const a = next() * 6.283; points.push([q.at[0] + Math.cos(a) * 0.09, q.at[1] + Math.sin(a) * 0.09, base + next() * 1.1, TUBE]); }
    for (let i = 0; i < many; i += 1) {
      const l = limbs[Math.floor(next() * limbs.length)];
      const t = Math.sqrt(next());
      const puff = q.wide * (0.08 + 0.16 * t);
      const z = l.from + (q.high * 0.97 - l.from) * l.up * t + bell() * puff * 0.7;
      points.push([q.at[0] + Math.cos(l.a) * q.wide * l.out * t * 0.9 + bell() * puff, q.at[1] + Math.sin(l.a) * q.wide * l.out * t * 0.9 + bell() * puff, base + Math.max(0.05, Math.min(z, q.high - next() * 0.04)), kind]);
    }
  }
  const mine = around.find((q) => q.x.id === id);
  return { high: mine?.high ?? 2.6, wide: mine?.wide ?? 1, points, slope, around, counts: countsOf(points, mine?.wide ?? 1), thin };
}
/** How many points of each kind lie on and by the plant. */
function countsOf(points: P[], wide: number): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const q of points) if (Math.hypot(q[0], q[1]) < wide * 1.1) counts[q[3]] = (counts[q[3]] ?? 0) + 1;
  return counts;
}
export { MINE };
export const CLASSES: [string, number, string][] = [["Ground", GROUND, "#a08a5c"], ["Low vegetation", LOW, "#7f8f58"], ["Tree shelter", TUBE, "#c4bca8"], ["Noise", NOISE, "#c98a8a"]];
const INK: Record<number, [number, number, number]> = { [GROUND]: [124, 108, 84], [LOW]: [110, 124, 80], [OTHER]: [92, 108, 94], [MINE]: [132, 198, 136], [TUBE]: [200, 192, 172], [NOISE]: [201, 138, 138] };

type Eye = (x: number, y: number, z: number) => [number, number, number] | null;
/** Where the eye stands round the plant and how high over it, as angles. */
export type Round = [number, number];
const FRONT: Round = [-0.62, 0.24];
/** The eye a little over the plants, looking at the one in hand. */
function eyeOf(w: number, h: number, s: Stand, [AZ, EL]: Round): Eye {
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
/** A canvas of this size, drawn again when what it is drawn from changes. */
function useDrawn(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, on: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = ref.current as HTMLCanvasElement;
    const ratio = window.devicePixelRatio || 1;
    el.width = w * ratio; el.height = h * ratio;
    const ctx = el.getContext("2d") as CanvasRenderingContext2D;
    ctx.scale(ratio, ratio);
    draw(ctx);
  }, [w, h, ...on]);
  return <canvas ref={ref} style={{ width: w, height: h }} />;
}

/** A view that a drag turns round the plant, drawn with less while it turns. */
function Turned({ children }: { children: (round: Round, turning: boolean) => ReactNode }) {
  const [round, setRound] = useState<Round>(FRONT);
  const from = useRef<{ x: number; y: number; round: Round } | null>(null);
  const [turning, setTurning] = useState(false);
  const end = () => { from.current = null; setTurning(false); };
  return <div className="turns" data-turns={round.map((x) => x.toFixed(2)).join(" ")} onDoubleClick={() => setRound(FRONT)} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY, round }; }} onPointerMove={(e) => { const f = from.current; if (!f) return; setTurning(true); setRound([f.round[0] + (e.clientX - f.x) * 0.008, Math.max(0.02, Math.min(1.35, f.round[1] + (e.clientY - f.y) * 0.006))]); }} onPointerUp={end} onPointerCancel={end}>{children(round, turning)}</div>;
}
/** The cloud with the plant in hand lit and its neighbors dim. */
export const Points = ({ w, h, s }: { w: number; h: number; s: Stand }) => <Turned>{(round, turning) => <Dots w={w} h={h} s={s} round={round} some={turning ? 4 : 1} />}</Turned>;
/** A point cloud drawn as dots, seen from a round about the plant. */
function Dots({ w, h, s, round, some }: { w: number; h: number; s: Stand; round: Round; some: number }) {
  return useDrawn(w, h, (ctx) => {
    const eye = eyeOf(w, h, s, round);
    const seen = (some > 1 ? s.points.filter((_, i) => i % some === 0) : s.points).flatMap((q) => { const at = eye(q[0], q[1], q[2]); return at && at[0] > 0 && at[0] < w && at[1] > 0 && at[1] < h ? [{ at, q }] : []; }).sort((a, b) => b.at[2] - a.at[2]);
    const far = Math.max(8, s.high * 5.5);
    for (const { at, q } of seen) {
      const high = Math.max(0, Math.min(1, q[2] / s.high));
      const lift = q[3] === MINE ? 0.6 + high * 0.7 : Math.max(0.32, 1.05 - at[2] / far * 0.62);
      const [r, g, b] = INK[q[3]].map((v) => Math.min(255, v * lift));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      const size = Math.max(1.1, 13 / at[2]) * (some > 1 ? 1.7 : 1);
      ctx.fillRect(at[0], at[1], size, size);
    }
  }, [s, round, some]);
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
export const Surface = (x: { w: number; h: number; s: Stand; bare: boolean; ground: boolean }) => <Turned>{(round, turning) => <Sheet {...x} round={round} fine={turning ? 2 : 1} />}</Turned>;
/** A point cloud drawn as a surface, seen from a round about the plant, with or without its ground. */
function Sheet({ w, h, s, bare, ground, round, fine }: { w: number; h: number; s: Stand; bare: boolean; ground: boolean; round: Round; fine: number }) {
  return useDrawn(w, h, (ctx) => {
    const eye = eyeOf(w, h, s, round);
    const xs = Math.max(...s.around.map((q) => Math.abs(q.at[0])), 3) * 1.1;
    const ys = Math.max(...s.around.map((q) => Math.abs(q.at[1])), 3) * 1.3;
    const [nx, ny] = [120 / fine, 96 / fine];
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
  }, [s, bare, ground, round, fine]);
}

type Span = [number, number, number, number];
/** A box or a line drawn over a view, in the view's own meters. `at` turns a place on the screen into them. */
function useOver(at: (e: PointerEvent) => [number, number], onEnd: ((a: [number, number], b: [number, number]) => void) | undefined) {
  const [over, setOver] = useState<{ a: [number, number]; b: [number, number] } | null>(null);
  return {
    over,
    on: onEnd ? {
      onPointerDown: (e: PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); const q = at(e); setOver({ a: q, b: q }); },
      onPointerMove: (e: PointerEvent) => { if (over) setOver({ a: over.a, b: at(e) }); },
      onPointerUp: () => { if (over && Math.hypot(over.a[0] - over.b[0], over.a[1] - over.b[1]) > 0.08) onEnd(over.a, over.b); setOver(null); },
    } : {},
  };
}
/** The span two corners make. */
const spanOf = (a: [number, number], b: [number, number]): Span => [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];

export interface Lines { top: number; ground: number }
interface SliceProps { w: number; h: number; s: Stand; lines?: Lines; said: string; unseen: string | null; put?: "top" | "ground" | null; onDrag?: (to: Lines | null) => void; onDrop?: (to: Lines) => void; onBox?: (box: Span) => void }
/** A slice through the plant, with the ground and the top as lines that drag, and the height between them. */
export function Slice({ w, h, s, lines = { top: s.high, ground: 0 }, said, unseen, put, onDrag, onDrop, onBox }: SliceProps) {
  const span = Math.max(s.high * 1.35, 1.6);
  const k = (h - 34) / span;
  const mid = w * 0.46;
  const zero = s.slope(0, 0);
  const x = (v: number) => mid + v * k;
  const y = (z: number) => h - 22 - (z - zero + span * 0.06) * k;
  const box = useRef<SVGSVGElement>(null);
  const hold = useRef<{ what: "top" | "ground"; off: number } | null>(null);
  const high = (e: PointerEvent) => (h - 22 - (e.clientY - (box.current as SVGSVGElement).getBoundingClientRect().top)) / k - span * 0.06;
  const { over, on } = useOver((e) => { const r = (box.current as SVGSVGElement).getBoundingClientRect(); return [(e.clientX - r.left - mid) / k, high(e)]; }, onBox && ((a, b) => onBox(spanOf(a, b))));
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
  const to = (what: "top" | "ground", z: number): Lines => (what === "top" ? { ...lines, top: Math.max(lines.ground + 0.1, Math.min(span * 0.93, z)) } : { ...lines, ground: Math.max(-span * 0.05, Math.min(lines.top - 0.1, z)) });
  const move = (e: PointerEvent): Lines | null => (hold.current ? to(hold.current.what, high(e) - hold.current.off) : null);
  const grips = (what: "top" | "ground") => ({
    onPointerDown: (e: PointerEvent) => { if (onBox) return; e.stopPropagation(); (box.current as SVGSVGElement).setPointerCapture(e.pointerId); hold.current = { what, off: high(e) - lines[what] }; },
  });
  const [top, ground] = [y(zero + lines.top), y(zero + lines.ground)];
  return (
    <>
      {points}
      <svg
        ref={box} width={w} height={h} className={`plot over slice ${put || onBox ? "aims" : ""}`} aria-label={`Slice, ${said}`} data-slice data-top={top} data-ground={ground} data-mid={mid}
        {...(onBox ? on : !onDrag || !onDrop ? {} : {
          onPointerDown: (e: PointerEvent) => { if (put) { e.currentTarget.setPointerCapture(e.pointerId); hold.current = { what: put, off: 0 }; onDrag(move(e)); } },
          onPointerMove: (e: PointerEvent) => { const next = move(e); if (next) onDrag(next); },
          onPointerUp: (e: PointerEvent) => { const next = move(e); hold.current = null; if (next) onDrop(next); else onDrag(null); },
          onPointerCancel: () => { hold.current = null; onDrag(null); },
        })}
      >
        <path d={Array.from({ length: 121 }, (_, i) => -span * 2 + (i / 120) * span * 4).filter((v) => x(v) > -4 && x(v) < w + 4).map((v, i) => `${i ? "L" : "M"}${x(v)} ${y(s.slope(v, 0) + lines.ground)}`).join("")} className={`ground-line ${unseen ? "dashed" : ""}`} />
        <line x1={x(-s.wide)} x2={x(s.wide)} y1={top} y2={top} className="top-line" /><line x1={mid} x2={mid} y1={ground} y2={top} className="height-line" />
        <circle cx={mid} cy={top} r={5} className="top-dot" /><circle cx={mid} cy={ground} r={5} className="ground-dot" />
        {onDrag && <><rect x={x(-s.wide) - 10} width={(s.wide * 2 * k) + 20} y={top - 9} height={18} className="takes" data-grip="top" {...grips("top")} /><rect x={0} width={w} y={ground - 9} height={18} className="takes" data-grip="ground" {...grips("ground")} /></>}
        <text x={mid + 10} y={top - 9} className="strong halo">{said}</text>
        {unseen && <text x={10} y={h - 6} className="soft">{unseen}</text>}
        {over && (() => { const [a, b, c, d] = spanOf(over.a, over.b); return <rect x={x(a)} y={y(zero + d)} width={(b - a) * k} height={(d - c) * k} className="picks" />; })()}
      </svg>
    </>
  );
}

/** The plant from above, with its edge, the line it was cut along and what is being drawn on it. */
export function Above({ w, h, s, cut, onCut, onBox }: { w: number; h: number; s: Stand; cut?: [[number, number], [number, number]]; onCut?: (line: [[number, number], [number, number]]) => void; onBox?: (box: Span) => void }) {
  const k = Math.min(w, h) / (s.wide * 4.4);
  const box = useRef<SVGSVGElement>(null);
  const { over, on } = useOver((e) => { const r = (box.current as SVGSVGElement).getBoundingClientRect(); return [(e.clientX - r.left - w / 2) / k, (e.clientY - r.top - h / 2) / k]; }, onCut ? (a, b) => onCut([a, b]) : onBox && ((a, b) => onBox(spanOf(a, b))));
  const points = useDrawn(w, h, (ctx) => {
    for (const q of [...s.points].sort((a, b) => a[2] - b[2])) {
      const [a, b] = [w / 2 + q[0] * k, h / 2 + q[1] * k];
      if (a < 0 || a > w || b < 0 || b > h) continue;
      const lift = q[3] === MINE ? 0.55 + 0.75 * Math.min(1, q[2] / s.high) : q[3] === OTHER ? 0.8 : 0.6;
      const [r, g, c] = INK[q[3]].map((v) => Math.min(255, v * lift));
      ctx.fillStyle = `rgb(${r},${g},${c})`; ctx.fillRect(a, b, 2.1, 2.1);
    }
  }, [s]);
  const line = ([a, b]: [[number, number], [number, number]]) => <line x1={w / 2 + a[0] * k} y1={h / 2 + a[1] * k} x2={w / 2 + b[0] * k} y2={h / 2 + b[1] * k} className="cut-line" />;
  return (
    <>
      {points}
      <svg ref={box} width={w} height={h} className={`plot over ${onCut || onBox ? "aims" : ""}`} data-above data-k={k} {...on}>
        <circle cx={w / 2} cy={h / 2} r={s.wide * 1.06 * k} fill="none" className="top-line" />
        {cut && line(cut)}
        {over && (onCut ? line([over.a, over.b]) : (() => { const [a, b, c, d] = spanOf(over.a, over.b); return <rect x={w / 2 + a * k} y={h / 2 + c * k} width={(b - a) * k} height={(d - c) * k} className="picks" />; })())}
      </svg>
    </>
  );
}

/** The points as a person cut them and said what they are. */
function told(s: Stand, set: Height | undefined): Stand {
  if (!set?.cut && !set?.marks?.length) return s;
  const side = (q: [number, number]) => { const [a, b] = set.cut as [[number, number], [number, number]]; return (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]); };
  const own = set.cut ? Math.sign(side([0, 0])) : 0;
  const points = s.points.map((q): P => {
    let kind = q[3];
    if (own && kind === MINE && Math.sign(side([q[0], q[1]])) === -own) kind = OTHER;
    for (const m of set.marks ?? []) { const v = m.from === "above" ? q[1] : q[2] - s.slope(0, 0); if (q[0] >= m.box[0] && q[0] <= m.box[1] && v >= m.box[2] && v <= m.box[3] && (m.from === "above" || Math.abs(q[1]) < Math.max(0.25, s.wide * 0.3))) kind = m.kind; }
    return kind === q[3] ? q : [q[0], q[1], q[2], kind];
  });
  return { ...s, points, counts: countsOf(points, s.wide) };
}
/** How many points lie on and by a plant in its cloud, every class counted: the sum its key of classes shows. */
export const pointsCounted = (p: Program, r: Raster, o: Orchard, id: string, thin: boolean): number => Object.values(once(p, `stand/${r.id}/${id}/${thin}`, () => standOf(p, r, o, id, thin))?.counts ?? {}).reduce((n, k) => n + k, 0);
/** A plant of a point cloud as it is drawn, with the top and ground set on it, made once. */
export const useStand = (p: Program, r: Raster, o: Orchard, id: string, thin: boolean, set?: Height): Stand | null => {
  const s = once(p, `stand/${r.id}/${id}/${thin}`, () => standOf(p, r, o, id, thin));
  return useMemo(() => s && told(s, set), [s, set]);
};
