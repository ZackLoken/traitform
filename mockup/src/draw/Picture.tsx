import { type ReactNode, useLayoutEffect, useRef } from "react";

import { useApp } from "../app/store";
import { go } from "../app/store";
import { type Capture, imageOf, index, type Line, type Point, type Program, type Shape, sizeOfImage, type Subject } from "../program";
import { lost } from "../states";
import { drawPicture } from "./scene";

/** Pictures on the page: a photograph where there is one, and one drawn by code where there is not. */

const KEPT = 260;
const drawn = new Map<string, HTMLCanvasElement>();
/** An image drawn once at a size, and kept while it is among the last ones asked for. */
export function pictureOf(p: Program, id: string, wide: number): HTMLCanvasElement | null {
  const key = `${p.id}/${id}/${wide}`;
  const had = drawn.get(key);
  if (had) { drawn.delete(key); drawn.set(key, had); return had; }
  const image = imageOf(p, id);
  const c = image && index(p).capture.get(image.capture);
  if (!image || !c) return null;
  const [w, h] = sizeOfImage(p, image);
  const canvas = document.createElement("canvas");
  canvas.width = wide;
  canvas.height = Math.round((wide * h) / w);
  drawPicture(canvas.getContext("2d") as CanvasRenderingContext2D, p, c, image, wide);
  drawn.set(key, canvas);
  if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value as string);
  return canvas;
}

/** Why an image cannot be opened: its file is not found or not readable. */
export const cannotOpen = (p: Program, c: Capture | undefined, note?: { unreadable?: string }): string | null => (c && lost(p, [c]).length ? "Not found" : note?.unreadable ? "Unreadable" : null);

/** The size of an image in its own pixels. */
export const sizeOf = (p: Program, id: string): [number, number] => { const x = imageOf(p, id); return x ? sizeOfImage(p, x) : [3200, 2400]; };

/** An image drawn by code, at so many pixels across. */
export function Drawing({ id, wide }: { id: string; wide: number }) {
  const p = useApp((s) => s.program);
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const made = pictureOf(p, id, wide);
    const canvas = ref.current as HTMLCanvasElement;
    if (!made) return;
    canvas.width = made.width;
    canvas.height = made.height;
    canvas.getContext("2d")?.drawImage(made, 0, 0);
  }, [p, id, wide]);
  return <canvas ref={ref} />;
}

/** One image as a picture that fills its box. A click opens it, with the subject that is said of it. */
export function Picture({ id, wide = 320, className = "", children, opens = true, whole, subject, onOpen }: { onOpen?: () => void; id: string; subject?: string; wide?: number; className?: string; children?: ReactNode; opens?: boolean; whole?: boolean }) {
  const p = useApp((s) => s.program);
  const image = imageOf(p, id);
  const c = index(p).capture.get(image?.capture ?? "");
  const shut = cannotOpen(p, c, image?.note);
  const photo = !shut && image?.photo;
  const size = sizeOf(p, id);
  if (!image) return null;
  const inside = (
    <>
      {shut ? <span className="shut-picture">{shut}</span> : photo ? <img src={photo.small} alt="" draggable={false} /> : <Drawing id={id} wide={wide} />}
      {children && !shut && <svg viewBox={`0 0 ${size[0]} ${size[1]}`} preserveAspectRatio={whole ? "xMidYMid meet" : "xMidYMid slice"}>{children}</svg>}
    </>
  );
  const cls = `picture ${whole ? "whole" : ""} ${className}`;
  return opens ? <button type="button" className={cls} aria-label={image.name} data-picture={id} onClick={(e) => { e.stopPropagation(); if (onOpen) onOpen(); else go({ page: "annotate/image", of: id, subject }); }}>{inside}</button> : <span className={cls} data-picture={id}>{inside}</span>;
}

/** Points as an SVG points list. */
const points = (all: Point[]): string => all.map((x) => x.join(",")).join(" ");
/** The middle top of a shape, where its tag stands. */
export function topOf({ at }: Shape): Point {
  if (at.box) return [at.box[0] + at.box[2] / 2, at.box[1]];
  if (at.point) return at.point;
  const all = at.polygon ?? (at.points ?? []).flatMap((x) => (x.at ? [x.at] : []));
  if (!all.length) return [0, 0];
  return all.reduce((a, b) => (b[1] < a[1] ? b : a));
}
/** One shape in its value's color. Its line says what it is: a label has a fill, a proposal is dashed, a prediction has no fill, and one the agent wrote and nobody reviewed has an open ring. One that can be moved has its points to take hold of. */
export function Mark({ x, color, line, on, held, px = 1, onPick }: { x: Shape; color: string; line: Line; on?: boolean; held?: boolean; px?: number; onPick?: () => void }) {
  const look = {
    fill: color, fillOpacity: line === "label" ? (on ? 0.34 : 0.2) : 0, stroke: color, strokeWidth: on ? 3.25 : line === "prediction" ? 1.5 : 1.75, strokeDasharray: line === "proposal" ? "6 4" : undefined, vectorEffect: "non-scaling-stroke" as const, pointerEvents: "all" as const,
    style: onPick ? { cursor: "pointer" } : undefined, onClick: onPick,
  };
  const { box, polygon, point, points: keys } = x.at;
  if (!box && !polygon && !point && !keys) return null;
  const placed = (keys ?? []).flatMap((y) => (y.at ? [y.at] : []));
  const tagged = placed.every((a, i) => i === 0 || Math.hypot(a[0] - placed[i - 1][0], a[1] - placed[i - 1][1]) / px > 64);
  const top = topOf(x);
  const xs = polygon ? polygon.map((q) => q[0]) : box ? [box[0], box[0] + box[2]] : [];
  const room = (Math.max(...xs) - Math.min(...xs)) / px;
  const every = polygon ? Math.max(1, Math.ceil((polygon.length * 11) / (room * 3))) : 1;
  return (
    <g data-shape={x.id} data-value={x.value ?? ""}>
      {box && <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} rx={2 * px} {...look} />}
      {polygon && <polygon points={points(polygon)} strokeLinejoin="round" {...look} />}
      {point && <circle cx={point[0]} cy={point[1]} r={7 * px} {...look} />}
      {keys && <polyline points={points(keys.flatMap((y) => (y.at ? [y.at] : [])))} fill="none" stroke={color} strokeWidth={look.strokeWidth} strokeDasharray={look.strokeDasharray} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
      {keys?.map((y) => (y.at ? <g key={y.name} data-keypoint={y.name} data-occluded={y.occluded || undefined}><circle cx={y.at[0]} cy={y.at[1]} r={6 * px} {...look} fill={y.occluded ? "none" : color} fillOpacity={y.occluded ? 0 : 0.85} /><text x={y.at[0] + 9 * px} y={y.at[1] - 9 * px} fontSize={13 * px} fill="#fff" stroke="#161616" strokeWidth={3 * px} paintOrder="stroke" pointerEvents="none" visibility={tagged ? undefined : "hidden"}>{y.name}</text></g> : null))}
      {line === "unreviewed" && <circle cx={top[0]} cy={top[1]} r={4 * px} fill="#161616" stroke={color} strokeWidth={1.75 * px} />}
      {held && box && room > 22 && [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => <rect key={`${a}${b}`} x={box[0] + a * box[2] - 3.5 * px} y={box[1] + b * box[3] - 3.5 * px} width={7 * px} height={7 * px} rx={1.5 * px} fill="#fff" stroke="#161616" strokeWidth={px} />)}
      {held && room > 30 && polygon?.filter((_, i) => i % every === 0).map(([a, b]) => <circle key={`${a},${b}`} cx={a} cy={b} r={3 * px} fill="#fff" stroke="#161616" strokeWidth={px} />)}
    </g>
  );
}
/** The color of a value of a subject, or of the subject where the value has none. */
export const colorOf = (s: Subject, value: string | null): string => s.values.find((v) => v.id === value)?.color ?? s.color;
