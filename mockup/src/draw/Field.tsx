import { Maximize } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useApp } from "../app/store";
import { type Area, crownOf, empties, index, type Orchard, type Plant, plantsSeen, plotName, seed } from "../program";
import { Sized } from "../ui/parts";
import { several } from "../words";
import { crown, ground } from "./scene";

/** An orchard at its true rows and places. Far out a plant is a mark; nearer, it is numbered. */

interface Paint {
  orchard: Orchard;
  /** The color of a plant, or null when it has none. */
  color?: (x: Plant) => string | null;
  lit?: Set<string>;
  /** What the mark of a plant says when the pointer is on it. */
  tell?: (x: Plant) => string;
  /** What is written in a mark once there is room. */
  write?: (x: Plant) => string;
  onPick?: (x: Plant) => void;
  /** Whether the ground and the crowns are drawn, as an orthomosaic shows them. */
  mosaic?: boolean;
  /** A plain picture of the orchard: nothing in it moves. */
  still?: boolean;
  /** Whether the key under the drawing is left out, where several orchards stand side by side. */
  bare?: boolean;
  near?: string;
  /** The pieces it is completed by: which are done, and the one in hand. */
  areas?: { all: Area[]; done: number[]; on: number; onArea: (n: number) => void };
  /** What an open circle means where a plant has no color, for the key under the drawing. */
  open?: string;
  /** Whether a drag picks plants, and what it picked. A plant clicked is picked by itself. */
  onSome?: (plots: number[]) => void;
  /** Whether a drag picks plants however near the field is. Where the whole of it is in view one always does. */
  picking?: boolean;
}
interface Spot { x: Plant; at: [number, number]; r: number }

/** The map of an orchard at this size, with its plants, areas and pictures painted as asked. */
function Map_({ w, h, paint }: { w: number; h: number; paint: Paint }) {
  const { orchard: o, color, lit, tell, write, onPick, mosaic, still, bare, near, areas, onSome: pick, picking, open } = paint;
  const p = useApp((s) => s.program);
  const theme = useApp((s) => s.here.theme);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ax, ay] = o.apart;
  const [long, deep] = [o.perRow * ax, o.rows * ay];
  const turned = (deep > long) !== (h > w);
  const [fw, fh] = turned ? [deep, long] : [long, deep];
  const place = useCallback((row: number, col: number, shift = 0): [number, number] => { const [x, y] = [(col + 0.5) * ax + shift, (row + 0.5) * ay]; return turned ? [y, x] : [x, y]; }, [ax, ay, turned]);
  const spots = useMemo<Spot[]>(() => (o.listed ? (index(p).plantsIn.get(o.id) ?? []) : plantsSeen(p, o)).filter((x) => x.state !== "replaced").map((x) => ({ x, at: place(x.row, x.col, x.of > 1 ? (x.nth - (x.of + 1) / 2) * ax * 0.42 : 0), r: crownOf(p, x, o) })), [p, o, place, ax]);
  const gaps = useMemo(() => (o.listed ? empties(p, o).map((e) => place(e.row, e.col)) : []), [p, o, place]);
  const keyed = !mosaic && !bare && (gaps.length > 0 || spots.some((s) => s.x.state === "dead") || (!!open && !!color && spots.some((s) => !color(s.x))));
  const room = keyed ? 22 : 0;
  const fit = useMemo(() => { const k = Math.min((w - 16) / fw, (h - 16 - room) / fh); return { k, x: (w - fw * k) / 2, y: (h - room - fh * k) / 2 }; }, [w, h, fw, fh, room]);
  const [view, setView] = useState(fit);
  const [over, setOver] = useState<Spot | null>(null);
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  const [box, setBox] = useState<{ a: [number, number]; b: [number, number] } | null>(null);
  const cornersOf = useCallback((a: Area): [[number, number], [number, number]] => { const [p1, p2] = [place(a.row[0], a.col[0]), place(a.row[1], a.col[1])]; const [dx, dy] = turned ? [ay / 2, ax / 2] : [ax / 2, ay / 2]; return [[p1[0] - dx, p1[1] - dy], [p2[0] + dx, p2[1] + dy]]; }, [place, turned, ax, ay]);
  useEffect(() => {
    const on = near ? spots.find((s) => s.x.id === near) : undefined;
    if (!on) { setView(fit); return; }
    const k = Math.max(fit.k, Math.min(w, h) / (Math.max(ax, ay) * 9));
    setView({ k, x: w / 2 - on.at[0] * k, y: h / 2 - on.at[1] * k });
  }, [fit, near, spots, w, h, ax, ay]);

  useLayoutEffect(() => {
    const el = canvas.current as HTMLCanvasElement;
    const ratio = window.devicePixelRatio || 1;
    el.width = Math.round(w * ratio); el.height = Math.round(h * ratio);
    const ctx = el.getContext("2d") as CanvasRenderingContext2D;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { k } = view;
    const at = ([x, y]: [number, number]): [number, number] => [view.x + x * k, view.y + y * k];
    const seen = ([x, y]: [number, number], r: number) => x > -r && x < w + r && y > -r && y < h + r;
    if (mosaic) {
      ctx.save(); ctx.translate(view.x, view.y); ctx.beginPath(); ctx.rect(0, 0, fw * k, fh * k); ctx.clip();
      ctx.scale(k, k); ground(ctx, fw, fh, seed(o.id), (turned ? ax : ay) * 1, k * fw > 700);
      ctx.restore();
    }
    const cell = Math.min(ax, ay) * k;
    const dot = Math.max(1.5, Math.min(cell * 0.4, 17));
    for (const g of gaps) { const [x, y] = at(g); if (!seen([x, y], 6)) continue; const n = Math.min(4, dot * 0.5); ctx.strokeStyle = mosaic ? "rgba(255,255,255,0.5)" : theme === "dark" ? "#565653" : "#b4b4af"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - n, y - n); ctx.lineTo(x + n, y + n); ctx.moveTo(x + n, y - n); ctx.lineTo(x - n, y + n); ctx.stroke(); }
    for (const s of spots) {
      const [x, y] = at(s.at);
      const r = s.r * k;
      if (!seen([x, y], Math.max(r, dot) + 4)) continue;
      const dead = s.x.state === "dead";
      if (mosaic) crown(ctx, x, y, Math.max(1.2, r), seed(s.x.id), r > 9, dead);
      const fill = color?.(s.x) ?? null;
      if (color || !mosaic) {
        ctx.beginPath(); ctx.arc(x, y, dot * (dead ? 0.6 : 1), 0, 7);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); if (mosaic && dot > 3) { ctx.strokeStyle = "rgba(20,20,20,0.6)"; ctx.lineWidth = 1; ctx.stroke(); } }
        else { ctx.strokeStyle = mosaic ? "rgba(255,255,255,0.62)" : theme === "dark" ? "#6f6f6c" : "#a3a39e"; ctx.lineWidth = 1; ctx.setLineDash(dot > 4 ? [2.5, 2.5] : []); ctx.stroke(); ctx.setLineDash([]); }
      }
      if (lit?.has(s.x.id)) { ctx.strokeStyle = mosaic || theme === "dark" ? "#fff" : "#161616"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, dot + 3, 0, 7); ctx.stroke(); }
      if (dot >= 12) {
        const text = write?.(s.x) ?? String(s.x.plot);
        ctx.font = "500 11px Archivo"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = fill ? "#14181a" : mosaic || theme === "dark" ? "#ededeb" : "#262624"; ctx.fillText(text, x, y + 0.5);
      }
    }
  }, [w, h, view, spots, gaps, color, lit, write, mosaic, o, fw, fh, turned, ax, ay, theme]);

  const onSome = pick && (picking || view.k <= fit.k * 1.001) ? pick : undefined;
  const under = (e: React.PointerEvent | React.MouseEvent): Spot | null => {
    const r = (canvas.current as HTMLCanvasElement).getBoundingClientRect();
    const [x, y] = [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k];
    let best: Spot | null = null;
    let far = Math.max(Math.min(ax, ay) * 0.6, 10 / view.k);
    if (o.listed) for (const s of spots) { const d = Math.hypot(s.at[0] - x, s.at[1] - y); if (d < far) { far = d; best = s; } }
    return best;
  };
  const turn = (x: number, y: number, by: number) => setView((v) => { const k = Math.max(fit.k, Math.min(90, v.k * by)); return k === fit.k ? fit : { k, x: x - ((x - v.x) / v.k) * k, y: y - ((y - v.y) / v.k) * k }; });
  useEffect(() => {
    const el = canvas.current as HTMLCanvasElement;
    if (still) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); turn(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.2 : 1 / 1.2); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [still, fit]);
  const spot = (e: React.PointerEvent): [number, number] => { const r = (canvas.current as HTMLCanvasElement).getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k]; };
  const onScreen = ([x, y]: [number, number]): [number, number] => [view.x + x * view.k, view.y + y * view.k];
  const some = box && (o.listed ? spots : []).filter((s) => s.at[0] >= Math.min(box.a[0], box.b[0]) && s.at[0] <= Math.max(box.a[0], box.b[0]) && s.at[1] >= Math.min(box.a[1], box.b[1]) && s.at[1] <= Math.max(box.a[1], box.b[1]));
  const [tx, ty] = over ? [view.x + over.at[0] * view.k, view.y + over.at[1] * view.k] : [0, 0];
  return (
    <>
      <canvas
        ref={canvas} style={{ width: w, height: h, cursor: still ? undefined : over && onPick && !box ? "pointer" : onSome ? "crosshair" : "grab" }} aria-label={`${o.name}, ${spots.length} plants`} data-field={o.id} data-marks={spots.length}
        onPointerDown={(e) => { if (still) return; drag.current = { x: e.clientX, y: e.clientY, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); if (onSome) { const q = spot(e); setBox({ a: q, b: q }); } }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) { const [dx, dy] = [e.clientX - d.x, e.clientY - d.y]; d.moved += Math.abs(dx) + Math.abs(dy); d.x = e.clientX; d.y = e.clientY; if (onSome) { const q = spot(e); setBox((b) => b && { a: b.a, b: q }); return; } if (d.moved > 4 && view.k > fit.k) setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy })); return; }
          setOver(under(e));
        }}
        onPointerUp={(e) => { const d = drag.current; drag.current = null; setBox(null); if (d && d.moved > 4 && onSome) { if (some?.length) onSome((some ?? []).map((s) => s.x.plot)); return; } if (d && d.moved <= 4) { const s = under(e); if (s && onPick) onPick(s.x); else if (areas) { const q = spot(e as React.PointerEvent); const a = areas.all.find((y) => { const [m, n] = cornersOf(y); return q[0] >= m[0] && q[0] <= n[0] && q[1] >= m[1] && q[1] <= n[1]; }); if (a) areas.onArea(a.n); } } }}
        onPointerLeave={() => setOver(null)}
      />
      {(areas || box) && (
        <svg width={w} height={h} className="plot over">
          {areas?.all.map((a) => { const [m, n] = cornersOf(a).map(onScreen); return <g key={a.n} className={`area ${a.n === areas.on ? "on" : ""} ${areas.done.includes(a.n) ? "done" : ""}`} data-area={a.n}><rect x={m[0]} y={m[1]} width={n[0] - m[0]} height={n[1] - m[1]} />{n[0] - m[0] > 90 && <text x={Math.max(8, m[0] + 8)} y={Math.max(18, m[1] + 18)} className="halo">{`Area ${a.n}${areas.done.includes(a.n) ? ", completed" : ""}`}</text>}</g>; })}
          {box && <rect className="picks" x={onScreen([Math.min(box.a[0], box.b[0]), 0])[0]} y={onScreen([0, Math.min(box.a[1], box.b[1])])[1]} width={Math.abs(box.a[0] - box.b[0]) * view.k} height={Math.abs(box.a[1] - box.b[1]) * view.k} />}
        </svg>
      )}
      {keyed && (
        <span className="field-key" data-field-key>
          {gaps.length > 0 && <span><i className="mark-cross" />Empty plot</span>}
          {spots.some((s) => s.x.state === "dead") && <span><i className="mark-small" />Dead</span>}
          {open && color && spots.some((s) => !color(s.x)) && <span><i className="mark-open" />{open}</span>}
        </span>
      )}
      {box && some && <span className="map-tip" style={{ left: w / 2, top: 30 }}><b>{several(some.length, "plant")}</b></span>}
      {over && !box && <span className="map-tip" style={{ left: Math.max(60, Math.min(w - 80, tx)), top: Math.max(24, ty - 10) }}><b>{plotName(over.x)}</b>{tell && <i>{tell(over.x)}</i>}</span>}
      {!still && view.k > fit.k && <button type="button" className="cmd icon map-all" aria-label="Whole orchard" data-tip="Whole orchard" onClick={() => setView(fit)}><Maximize className="i" /></button>}
    </>
  );
}
/** The map of an orchard, sized to its room. */
export const Field = ({ className = "", ...paint }: Paint & { className?: string }) => <Sized className={`field ${paint.still ? "still" : ""} ${className}`}>{(w, h) => <Map_ w={w} h={h} paint={paint} />}</Sized>;

/** Colors told apart on both grounds, for names with no order. */
export const HUES = ["#8fb593", "#62b6c8", "#ffe08a", "#e6976b", "#b79ad6", "#dd8fae", "#9fc24d", "#7f9ae0", "#d8b48a", "#58c2a0"];
/** Small to large in one hue, dark to light. */
const RAMP = ["#21485a", "#2a6678", "#3b8da5", "#5fb3ca", "#94d3e4", "#c9edf6"];
/** The color of a share of a ramp, from 0 to 1. */
export const tone = (share: number): string => RAMP[Math.min(RAMP.length - 1, Math.max(0, Math.floor(share * RAMP.length)))];
export const SIDE_HUES = { Training: "#6fa374", Validation: "#62b6c8", Holdout: "#ffe08a" } as const;
/** What the colors of a ramp stand for. */
export const Ramp = ({ from, to }: { from: string; to: string }) => <span className="ramp"><span>{from}</span>{RAMP.map((r) => <i key={r} style={{ background: r }} />)}<span>{to}</span></span>;
/** The key of the marks of several orchards drawn side by side, said once under them all. */
export function FieldKey({ orchards }: { orchards: Orchard[] }) {
  const p = useApp((s) => s.program);
  const gaps = orchards.some((o) => o.listed && empties(p, o).length > 0);
  const dead = orchards.some((o) => (index(p).plantsIn.get(o.id) ?? []).some((x) => x.state === "dead"));
  if (!gaps && !dead) return null;
  return <span className="field-key below">{gaps && <span><i className="mark-cross" />Empty plot</span>}{dead && <span><i className="mark-small" />Dead</span>}</span>;
}
/** A key of names, each with its color and any count. */
export const Key = ({ all }: { all: [string, string, (number | string)?][] }) => <span className="keys">{all.map(([name, color, n]) => <span key={name}><i className="dot1" style={{ background: color }} />{name}{n !== undefined && <i className="n">{typeof n === "number" ? n.toLocaleString("en-US") : n}</i>}</span>)}</span>;
