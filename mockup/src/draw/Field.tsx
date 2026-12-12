import { Maximize } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useApp } from "../app/store";
import { empties, index, noise, type Orchard, type Plant, plotName, seed, truthOf, yearsOf } from "../program";
import { Sized } from "../ui/parts";
import { crown, ground } from "./scene";

/** An orchard at its true rows and places. Far out a plant is a mark; nearer, it is numbered. */

export interface Paint {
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
  near?: string;
}
interface Spot { x: Plant; at: [number, number]; r: number }

/** How wide a plant stands, in meters. */
export function reach(p: ReturnType<typeof useApp.getState>["program"], x: Plant, o: Orchard): number {
  const t = p.traits.find((y) => y.kind === "3D size" && y.crop === x.crop);
  const big = t ? Math.min(1.5, truthOf(p, t, x, yearsOf(p).slice(-1)[0]) / t.mean) : 1;
  return Math.min(...o.apart) * (0.27 + noise(seed(x.id), 2) * 0.09) * big;
}

function Map_({ w, h, paint }: { w: number; h: number; paint: Paint }) {
  const { orchard: o, color, lit, tell, write, onPick, mosaic, still, near } = paint;
  const p = useApp((s) => s.program);
  const theme = useApp((s) => s.here.theme);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ax, ay] = o.apart;
  const [long, deep] = [o.perRow * ax, o.rows * ay];
  const turned = (deep > long) !== (h > w);
  const [fw, fh] = turned ? [deep, long] : [long, deep];
  const place = useCallback((row: number, col: number, shift = 0): [number, number] => { const [x, y] = [(col + 0.5) * ax + shift, (row + 0.5) * ay]; return turned ? [y, x] : [x, y]; }, [ax, ay, turned]);
  const spots = useMemo<Spot[]>(() => (index(p).plantsIn.get(o.id) ?? []).filter((x) => x.state !== "replaced").map((x) => ({ x, at: place(x.row, x.col, x.of > 1 ? (x.nth - (x.of + 1) / 2) * ax * 0.42 : 0), r: reach(p, x, o) })), [p, o, place, ax]);
  const gaps = useMemo(() => (o.listed ? empties(p, o).map((e) => place(e.row, e.col)) : []), [p, o, place]);
  const fit = useMemo(() => { const k = Math.min((w - 16) / fw, (h - 16) / fh); return { k, x: (w - fw * k) / 2, y: (h - fh * k) / 2 }; }, [w, h, fw, fh]);
  const [view, setView] = useState(fit);
  const [over, setOver] = useState<Spot | null>(null);
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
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

  const under = (e: React.PointerEvent | React.MouseEvent): Spot | null => {
    const r = (canvas.current as HTMLCanvasElement).getBoundingClientRect();
    const [x, y] = [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k];
    let best: Spot | null = null;
    let far = Math.max(Math.min(ax, ay) * 0.6, 7 / view.k);
    for (const s of spots) { const d = Math.hypot(s.at[0] - x, s.at[1] - y); if (d < far) { far = d; best = s; } }
    return best;
  };
  const turn = (x: number, y: number, by: number) => setView((v) => { const k = Math.max(fit.k, Math.min(90, v.k * by)); return k === fit.k ? fit : { k, x: x - ((x - v.x) / v.k) * k, y: y - ((y - v.y) / v.k) * k }; });
  useEffect(() => {
    const el = canvas.current as HTMLCanvasElement;
    if (still) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); turn(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.2 : 1 / 1.2); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [still, fit]); // eslint-disable-line
  const [tx, ty] = over ? [view.x + over.at[0] * view.k, view.y + over.at[1] * view.k] : [0, 0];
  return (
    <>
      <canvas
        ref={canvas} style={{ width: w, height: h, cursor: still ? undefined : over && onPick ? "pointer" : "grab" }} aria-label={`${o.name}, ${spots.length} plants`} data-field={o.id} data-marks={spots.length}
        onPointerDown={(e) => { if (still) return; drag.current = { x: e.clientX, y: e.clientY, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) { const [dx, dy] = [e.clientX - d.x, e.clientY - d.y]; d.moved += Math.abs(dx) + Math.abs(dy); d.x = e.clientX; d.y = e.clientY; if (d.moved > 4 && view.k > fit.k) setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy })); return; }
          setOver(under(e));
        }}
        onPointerUp={(e) => { const d = drag.current; drag.current = null; if (d && d.moved <= 4) { const s = under(e); if (s) onPick?.(s.x); } }}
        onPointerLeave={() => setOver(null)}
      />
      {over && <span className="map-tip" style={{ left: Math.max(60, Math.min(w - 80, tx)), top: Math.max(24, ty - 10) }}><b>{plotName(over.x)}</b>{tell && <i>{tell(over.x)}</i>}</span>}
      {!still && view.k > fit.k && <button type="button" className="cmd icon map-all" aria-label="Whole orchard" data-tip="Whole orchard" onClick={() => setView(fit)}><Maximize className="i" /></button>}
    </>
  );
}
export const Field = ({ className = "", ...paint }: Paint & { className?: string }) => <Sized className={`field ${paint.still ? "still" : ""} ${className}`}>{(w, h) => <Map_ w={w} h={h} paint={paint} />}</Sized>;

/** Colors told apart on both grounds, for names with no order. */
export const HUES = ["#8fb593", "#62b6c8", "#ffe08a", "#e6976b", "#b79ad6", "#dd8fae", "#9fc24d", "#7f9ae0", "#d8b48a", "#58c2a0"];
/** Small to large in one hue, dark to light. */
export const RAMP = ["#21485a", "#2a6678", "#3b8da5", "#5fb3ca", "#94d3e4", "#c9edf6"];
export const tone = (share: number): string => RAMP[Math.min(RAMP.length - 1, Math.max(0, Math.floor(share * RAMP.length)))];
export const SIDE_HUES = { Train: "#6fa374", Val: "#62b6c8", Holdout: "#ffe08a" } as const;
/** What the colors of a ramp stand for. */
export const Ramp = ({ from, to }: { from: string; to: string }) => <span className="ramp"><span>{from}</span>{RAMP.map((r) => <i key={r} style={{ background: r }} />)}<span>{to}</span></span>;
export const Key = ({ all }: { all: [string, string, (number | string)?][] }) => <span className="keys">{all.map(([name, color, n]) => <span key={name}><i className="dot1" style={{ background: color }} />{name}{n !== undefined && <i className="n">{typeof n === "number" ? n.toLocaleString("en-US") : n}</i>}</span>)}</span>;
