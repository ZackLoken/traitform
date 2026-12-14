import { boundsOf } from "../canvas/geometry";
import { type ReactNode, useContext, useLayoutEffect, useRef } from "react";

import type { Here } from "../app/here";
import { HereBeside } from "../app/beside";
import { useStepsShown } from "../app/Acts";
import { isOwn } from "../app/places";
import { useApp } from "../app/store";
import { colorOf, Mark, Picture, pictureOf, sizeOf } from "../draw/Picture";
import { atNow, canAct, isCommand } from "../commands/registry";
import { cellOf } from "../design";
import { MEANS } from "../words";
import { type Capture, type Image, imageAt, imageOf, index, type Line, once, type Program, type Shape, shapesOn, type Subject, wholeValue, valueName, isWhole } from "../program";
import { endOf, lost, type State, statesOn, type Step, firstStep, type View, viewOf } from "../states";
import { Command, Says } from "../ui/said";

/** What every page starts from, and the few drawings several pages share. */

export interface All { p: Program; here: Here; v: View; states: State[]}
/** The program, the address, the view and the states of the page in front. */
export function useAll(): All {
  const p = useApp((s) => s.program);
  const own = useApp((s) => s.here);
  const here = useContext(HereBeside) ?? own;
  return { p, here, v: viewOf(p, here), states: statesOn(p, here) };
}

/** What is missing, and the one thing to do about it. */
export function Next({ step, look = "small" }: { step: Step | null; look?: "small" | "main" }) {
  const page = useApp((s) => s.here.page);
  if (!step || !canAct(step.does, atNow(step.on))) return null;
  const drawn = look === "main" && isOwn(step.does, page) ? "main" : "small";
  return <div className={`next ${drawn}`}><p>{step.says}</p><Command name={step.does} on={step.on} look={drawn} /></div>;
}
/** A list page where the view holds none of its kind and the program has some outside it: that sentence, and Clear view as its one step. */
export function NoneInView({ says }: { says: string }) {
  useStepsShown(["Clear view"]);
  return <div className="empty" data-none-in-view><div><h1>{says}</h1><Command name="Clear view" look="main" /></div></div>;
}
/** A page with nothing on it yet: what there is none of, and the one thing to do. `next` is that thing where it is no step of the page's own, and null where what stands under it says it. */
export function Empty({ states, children, next }: { states: State[]; children?: ReactNode; next?: Step | null }) {
  const p = useApp((s) => s.program);
  const page = useApp((s) => s.here.page);
  const own = states.map((s) => ({ s, step: cellOf(s.key).step })).map(({ s, step }) => ({ s, step: !next && step && isCommand(step) && canAct(step, atNow(s.on)) ? step : null }));
  const further = next !== null && !own.some((x) => x.step) ? (next ?? firstStep(p)) : null;
  useStepsShown([...own.flatMap((x) => (x.step ? [x.step] : [])), ...(further && canAct(further.does, atNow(further.on)) ? [further.does] : [])]);
  return (
    <div className="empty">
      {own.map(({ s, step }) => <div key={s.key}><h1><Says s={s} bare plain /></h1>{step && <Command name={step} on={s.on} look={isOwn(step, page) ? "main" : "small"} />}{endOf(s) && <p>{endOf(s)}</p>}</div>)}
      {children}
      {further && <Next step={further} look="main" />}
    </div>
  );
}

/** The shapes people drew on an image, or the model's where nobody has. */
function drawnOn(p: Program, image: Image, s: Subject, model = false): { shapes: Shape[]; line: Line } {
  const c = index(p).capture.get(image.capture) as Capture;
  const { labels, predictions } = shapesOn(p, c, image, s);
  const read = predictions.filter((x) => x.ran).slice(-1)[0];
  return labels.length && !model ? { shapes: labels, line: "label" } : { shapes: read?.shapes ?? [], line: "prediction" };
}
/** The labels of a subject drawn on an image, or a model's predictions. */
export const Marks = ({ p, id, s, model }: { p: Program; id: string; s: Subject; model?: boolean }) => {
  const image = imageOf(p, id);
  if (!image || isWhole(p, s)) return null;
  const { shapes, line } = drawnOn(p, image, s, model);
  return <>{shapes.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line={line} px={sizeOf(p, id)[0] / 320} />)}</>;
};
/** An image with what was drawn on it. */
export const Marked = ({ id, s, model, wide, className }: { id: string; s: Subject; model?: boolean; wide?: number; className?: string }) => { const p = useApp((x) => x.program); return <Picture id={id} wide={wide} className={className} subject={s.id}><Marks p={p} id={id} s={s} model={model} /></Picture>; };

/** Part of an image, drawn large: the middle of it and how wide it is, in its own pixels. With `dots` it is seen in so many pixels across, as a camera farther off has it. */
export function Crop({ id, at, wide, dots, className = "", children }: { id: string; at: [number, number]; wide: number; dots?: number; className?: string; children?: ReactNode }) {
  const p = useApp((s) => s.program);
  const ref = useRef<HTMLCanvasElement>(null);
  const image = imageOf(p, id);
  const [w, h] = sizeOf(p, id);
  const [x, y] = [Math.max(0, Math.min(w - wide, at[0] - wide / 2)), Math.max(0, Math.min(h - wide, at[1] - wide / 2))];
  const url = image?.photo?.url;
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const coarse = () => {
      if (!dots || dots >= 260) return;
      const few = document.createElement("canvas");
      few.width = few.height = Math.max(2, Math.round(dots));
      few.getContext("2d")?.drawImage(ctx.canvas, 0, 0, few.width, few.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(few, 0, 0, 260, 260);
      ctx.imageSmoothingEnabled = true;
    };
    if (url) { const img = new window.Image(); img.onload = () => { ctx.drawImage(img, x * (img.width / w), y * (img.height / h), wide * (img.width / w), wide * (img.height / h), 0, 0, 260, 260); coarse(); }; img.src = url; return; }
    const full = pictureOf(p, id, 1400);
    if (full) { const k = full.width / w; ctx.drawImage(full, x * k, y * k, wide * k, wide * k, 0, 0, 260, 260); coarse(); }
  }, [p, id, url, x, y, wide, dots, w, h]);
  return <span className={`picture ${className}`} data-picture={id}><canvas ref={ref} width={260} height={260} />{children && <svg viewBox={`${x} ${y} ${wide} ${wide}`} preserveAspectRatio="xMidYMid slice">{children}</svg>}</span>;
}

export interface Shown { id: string; at: [number, number] | null; size: number }
/** An image that shows a value of a subject, and where on it. */
export const exampleOf = (p: Program, s: Subject, value: number): Shown | null => examplesOf(p, s, value, 1)[0] ?? null;
/** So many of them, each from an image of its own that someone labeled. */
export const examplesOf = (p: Program, s: Subject, value: number, most: number): Shown[] => once(p, `examples/${s.id}/${value}/${most}`, () => {
  void p.notes; void p.labelings; void p.edited;
  const got: Shown[] = [];
  const looked = p.labelings.filter((l) => l.subject === s.id).flatMap((l) => l.images.slice(0, isWhole(p, s) ? undefined : 60).map((i) => [l.capture, i] as const));
  const apart = Math.max(1, Math.floor(looked.length / 40));
  for (const [id, i] of [...looked.filter((_, k) => k % apart === 0), ...looked]) {
    if (got.length === most) break;
    if (got.some((x) => x.id === `${id}-${i + 1}`)) continue;
    const capture = index(p).capture.get(id) as Capture;
    if (lost(p, [capture]).length) continue;
    const image = imageAt(p, capture, i);
    if (image.photo || image.note.unreadable || image.note.blurred) continue;
    if (isWhole(p, s)) { if (wholeValue(p, capture, image, s, null) === value) got.push({ id: image.id, at: null, size: 0 }); continue; }
    const x = shapesOn(p, capture, image, s).labels.find((y) => value < 0 || y.value === s.values[value]?.id);
    if (x) { const [left, top, w, h] = boundsOf(x.at); got.push({ id: image.id, at: [left + w / 2, top + h / 2], size: Math.max(w, h) }); }
  }
  return got;
});
/** What a value of a subject looks like on an image of this project that has it. */
export function Example({ s, value, className, nth = 0, of = 1 }: { s: Subject; value: number; className?: string; nth?: number; of?: number }) {
  const p = useApp((x) => x.program);
  const found = examplesOf(p, s, value, of)[nth];
  if (!found && nth) return null;
  if (!found) return <span className="picture none-there"><i>None yet</i></span>;
  return found.at ? <Crop id={found.id} at={found.at} wide={Math.max(found.size * 2.4, 260)} className={className} /> : <Picture id={found.id} className={className} wide={260} opens={false} />;
}
/** The values of a subject, each with an image that has it. Before the first label there is no such image, and they are a list of words. */
export function Values({ s, most, className = "" }: { s: Subject; most?: number; className?: string }) {
  const p = useApp((x) => x.program);
  const all = s.values.slice(0, most).map((v, i) => ({ v, i, name: valueName(p, s, v) }));
  const none = s.values.length ? all.every(({ i }) => !exampleOf(p, s, i)) : !exampleOf(p, s, -1);
  if (!s.values.length) return none ? null : <div className={`examples ${className}`}><figure><Example s={s} value={-1} /><figcaption>{s.name}</figcaption></figure></div>;
  if (none) return <div className="value-list">{all.map(({ v }) => <div key={v.id} className="row"><i className="key" style={{ background: v.color }}>{v.key}</i>{v.name}</div>)}</div>;
  return <div className={`examples ${className}`} style={className ? undefined : { gridTemplateColumns: `repeat(${all.length}, minmax(0, min(240px, 24vh)))` }}>{all.map(({ v, i, name }) => <figure key={v.id}><Example s={s} value={i} /><figcaption>{name}</figcaption></figure>)}</div>;
}

/** A part of a page under its heading. */
export const Section = ({ name, children, className = "" }: { name: ReactNode; children: ReactNode; className?: string }) => <section className={`part ${className}`}><h3 data-tip={typeof name === "string" ? MEANS[name] : undefined}>{name}</h3>{children}</section>;
