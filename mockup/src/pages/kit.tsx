import { type ReactNode, useLayoutEffect, useRef } from "react";

import type { Here } from "../app/here";
import { useApp } from "../app/store";
import { colorOf, type Line, Mark, Picture, pictureOf, sizeOf } from "../draw/Picture";
import { type CommandName, isCommand } from "../commands/registry";
import { cellOf } from "../design";
import { type Capture, captureYear, type Image, imageAt, imageId, imageOf, index, type Program, type Shape, shapesOn, type Subject, thingsOn, whereOf, wholeValue } from "../program";
import { endOf, lost, type State, statesOn, type View, viewOf } from "../states";
import { Command, Says } from "../ui/said";

/** What every page starts from, and the few drawings several pages share. */

export interface All { p: Program; here: Here; v: View; states: State[]}
export function useAll(): All {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  return { p, here, v: viewOf(p, here), states: statesOn(p, here) };
}

/** A page with nothing on it yet: what there is none of, and the one thing to do. */
export const Empty = ({ states, children }: { states: State[]; children?: ReactNode }) => (
  <div className="empty">
    {states.map((s) => { const { step } = cellOf(s.key); return <div key={s.key}><h1><Says s={s} bare plain /></h1>{step && isCommand(step) && <Command name={step as CommandName} on={s.on} look="main" />}{endOf(s) && <p>{endOf(s)}</p>}</div>; })}
    {children}
  </div>
);

/** The shapes people drew on an image, or the model's where nobody has. */
export function drawnOn(p: Program, image: Image, s: Subject, model = false): { shapes: Shape[]; line: Line } {
  const c = index(p).capture.get(image.capture) as Capture;
  const { labels, predictions } = shapesOn(p, c, image, s);
  const read = predictions.filter((x) => x.ran).slice(-1)[0];
  return labels.length && !model ? { shapes: labels, line: "label" } : { shapes: read?.shapes ?? [], line: "prediction" };
}
export const Marks = ({ p, id, s, model }: { p: Program; id: string; s: Subject; model?: boolean }) => {
  const image = imageOf(p, id);
  if (!image || s.drawn === "whole image") return null;
  const { shapes, line } = drawnOn(p, image, s, model);
  return <>{shapes.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line={line} px={sizeOf(p, id)[0] / 320} />)}</>;
};
/** An image with what was drawn on it. */
export const Marked = ({ id, s, model, wide, className }: { id: string; s: Subject; model?: boolean; wide?: number; className?: string }) => { const p = useApp((x) => x.program); return <Picture id={id} wide={wide} className={className}><Marks p={p} id={id} s={s} model={model} /></Picture>; };

/** Part of an image, drawn large: the middle of it and how wide it is, in its own pixels. */
export function Crop({ id, at, wide, className = "", children }: { id: string; at: [number, number]; wide: number; className?: string; children?: ReactNode }) {
  const p = useApp((s) => s.program);
  const ref = useRef<HTMLCanvasElement>(null);
  const image = imageOf(p, id);
  const [w, h] = sizeOf(p, id);
  const [x, y] = [Math.max(0, Math.min(w - wide, at[0] - wide / 2)), Math.max(0, Math.min(h - wide, at[1] - wide / 2))];
  const url = image?.photo?.url;
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    if (url) { const img = new window.Image(); img.onload = () => ctx.drawImage(img, x * (img.width / w), y * (img.height / h), wide * (img.width / w), wide * (img.height / h), 0, 0, 260, 260); img.src = url; return; }
    const full = pictureOf(p, id, 1400);
    if (full) { const k = full.width / w; ctx.drawImage(full, x * k, y * k, wide * k, wide * k, 0, 0, 260, 260); }
  }, [p, id, url, x, y, wide, w, h]);
  return <span className={`picture ${className}`} data-picture={id}><canvas ref={ref} width={260} height={260} />{children && <svg viewBox={`${x} ${y} ${wide} ${wide}`} preserveAspectRatio="xMidYMid slice">{children}</svg>}</span>;
}

/** An image that shows a value of a subject, and where on it. */
export function exampleOf(p: Program, s: Subject, value: number): { id: string; at: [number, number] | null; size: number } | null {
  const c = index(p).capture;
  const own = p.labelings.filter((l) => l.subject === s.id);
  const looked = own.length ? own.flatMap((l) => l.images.slice(0, s.drawn === "whole image" ? undefined : 60).map((i) => [l.capture, i] as const)) : p.captures.filter((x) => x.scene === s.scene && index(p).plant.get(x.plants[0])?.crop === s.crop).flatMap((x) => Array.from({ length: Math.min(60, x.count) }, (_, i) => [x.id, i] as const));
  for (const [id, i] of looked) {
    const capture = c.get(id) as Capture;
    if (lost(p, [capture]).length) continue;
    const image = imageAt(p, capture, i);
    if (image.photo || image.note.unreadable || image.note.blurred) continue;
    if (s.drawn === "whole image") { if (wholeValue(p, capture, image, s, null) === value) return { id: image.id, at: null, size: 0 }; continue; }
    const t = thingsOn(p, capture, image, s).find((x) => value < 0 || x.value === value);
    if (t) return { id: image.id, at: [t.x, t.y], size: Math.max(t.w, t.h) * 2 };
  }
  return null;
}
/** What a value of a subject looks like on a real image of this project. */
export function Example({ s, value, className }: { s: Subject; value: number; className?: string }) {
  const p = useApp((x) => x.program);
  const found = exampleOf(p, s, value);
  if (!found) return <span className="picture none-there" />;
  return found.at ? <Crop id={found.id} at={found.at} wide={Math.max(found.size * 2.4, 260)} className={className} /> : <Picture id={found.id} className={className} wide={260} opens={false} />;
}

/** The images of a scene in view, the newest visit first. */
export const imagesOfSubject = (p: Program, v: View, s: Subject): string[] => v.captures.filter((c) => c.scene === s.scene && index(p).plant.get(c.plants[0])?.crop === s.crop && !lost(p, [c]).length).slice().reverse().map((c) => imageId(c.id, Math.min(c.count - 1, 6)));
export const yearOfImage = (p: Program, id: string): number => captureYear(p, index(p).capture.get(whereOf(id)[0]) as Capture);
export const Section = ({ name, children, className = "" }: { name: ReactNode; children: ReactNode; className?: string }) => <section className={`part ${className}`}><h3>{name}</h3>{children}</section>;
