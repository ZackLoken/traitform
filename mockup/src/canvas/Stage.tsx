/** The canvas of an image: the picture, the layers drawn on it, and the hand that draws and moves. */
import { Flag as FlagIcon } from "lucide-react";
import { type PointerEvent, useEffect, useMemo, useRef } from "react";

import { useApp, WHOLE } from "../app/store";
import { cannotOpen, colorOf, Drawing, Mark, topOf } from "../draw/Picture";
import { index, type Item, lineOf, scaleOf, plotName, type Point, sizeOfImage, placeOn, plantsOf } from "../program";
import { Sized } from "../ui/parts";
import { setScale } from "./edit";
import { areaOf, boundsOf, boxOf, middleOf } from "./geometry";
import { clickAt, cursorAt, cutsOf, drawnItems, dropAll, letGo, press, pull, canMove } from "./hand";
import { openItem } from "./edit";
import { type Front, tintsOf } from "./view";

/** Points as an SVG points list. */
const points = (all: Point[]): string => all.map((x) => x.join(",")).join(" ");
/** What to do with the tool in hand, for a tool a click alone does not explain. */
const HINTS: Record<string, string> = {
  Polygon: "Click to add each vertex, Enter to close", Freehand: "Drag along the edge", Point: "Click to add", Cut: "Drag a line across the selected item", "Add vertex": "Click the edge of the selected polygon",
  "Remove vertex": "Click a vertex to remove it", "Set scale": "Drag along an item of known size",
};

/** What the Point tool waits for on a subject with keypoints: the next one's name, its item's length so far, and whether it is occluded. */
function keyNext(f: Front): string | null {
  const names = f.s.points;
  if (!names) return null;
  const open = openItem(f);
  const done = open?.at.points ?? [];
  const last = !open && f.item?.x.at.points ? f.item.x.at.points : done;
  const placed = last.flatMap((x) => (x.at ? [x.at] : []));
  const long = placed.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - placed[i][0], q[1] - placed[i][1]), 0);
  const scale = scaleOf(f.image, f.c);
  const size = placed.length > 1 ? `${scale ? `${(long / scale).toFixed(1)} mm` : `${Math.round(long)} px`} from the ${last[0].name.toLowerCase()} to the ${last[last.length - 1].name.toLowerCase()}` : "";
  return `Click the ${names[done.length].toLowerCase()}${useApp.getState().canvas.occluded ? ", occluded" : ""}${size ? `. ${size}` : ""}`;
}
/** The image as large as it goes, with every layer that is on drawn over it, and what a hand does to it. */
export function Stage({ f, whole }: { f: Front; whole: string | null }) {
  const { p, image, item } = f;
  const look = useApp((x) => x.look);
  const tool = useApp((x) => x.canvas.tool);
  const refused = useApp((x) => x.refused);
  const off = useApp((x) => x.canvas.off);
  const also = useApp((x) => x.canvas.also);
  const editing = useApp((x) => x.canvas.editing);
  const at = useApp((x) => x.here.at);
  const shut = cannotOpen(p, index(p).capture.get(image.capture), image.note);
  const [W, H] = sizeOfImage(p, image);
  const pan = useRef<[number, number] | null>(null);
  const drawn = useMemo(() => drawnItems(f, off), [f, off]);
  return (
    <Sized className="stage">
      {(w, h) => {
        const fit = look.fit === "height" ? h / H : look.fit === "width" ? w / W : Math.min(w / W, h / H);
        const k = fit * look.zoom;
        const keep = (c: number, size: number, room: number) => { const half = room / 2 / k / size; return half >= 0.5 ? 0.5 : Math.max(half, Math.min(1 - half, c)); };
        const [cx, cy] = [keep(look.x, W, w), keep(look.y, H, h)];
        const [left, top] = [w / 2 - cx * W * k, h / 2 - cy * H * k];
        const where = (e: { clientX: number; clientY: number; currentTarget: Element }): Point => { const box = e.currentTarget.getBoundingClientRect(); return [(e.clientX - box.left - left) / k, (e.clientY - box.top - top) / k]; };
        const over = (e: PointerEvent<HTMLElement>) => { if (e.currentTarget.style.cursor !== "grabbing") e.currentTarget.style.cursor = shut ? "default" : cursorAt(where(e), k); };
        return (
          <Wheel onWheel={(e, box) => {
            const zoom = Math.max(1, Math.min(24, look.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
            const next = fit * zoom;
            const [mx, my] = [e.clientX - box.left, e.clientY - box.top];
            useApp.setState({ look: zoom === 1 ? { ...WHOLE, fit: look.fit } : { ...look, zoom, x: ((mx - left) / k - (mx - w / 2) / next) / W, y: ((my - top) / k - (my - h / 2) / next) / H } });
          }}>
            <div
              className="stage-in" data-zoom={Math.round(k * 100)} data-left={left} data-top={top} data-scale={k}
              onPointerDown={(e) => {
                if (e.button > 1 || (e.target as Element).closest(".length")) return;
                e.preventDefault();
                (document.activeElement as HTMLElement | null)?.blur();
                e.currentTarget.setPointerCapture(e.pointerId);
                if (e.button === 1 || shut || !press(where(e), k, e.shiftKey)) { pan.current = [e.clientX, e.clientY]; if (look.zoom > 1 || tool === "Pan") e.currentTarget.style.cursor = "grabbing"; }
              }}
              onPointerMove={(e) => {
                if (!pan.current) { pull(where(e), k); if (!e.buttons) over(e); return; }
                const [x, y] = pan.current;
                if (Math.hypot(e.clientX - x, e.clientY - y) < 4 && e.currentTarget.dataset.went !== "yes") return;
                e.currentTarget.dataset.went = "yes";
                pan.current = [e.clientX, e.clientY];
                useApp.setState({ look: { ...look, x: keep(cx - (e.clientX - x) / (W * k), W, w), y: keep(cy - (e.clientY - y) / (H * k), H, h) } });
              }}
              onPointerUp={(e) => {
                const went = e.currentTarget.dataset.went === "yes";
                delete e.currentTarget.dataset.went;
                const panned = !!pan.current;
                pan.current = null;
                e.currentTarget.style.cursor = "";
                if (shut) return;
                if (!panned) letGo(where(e), k);
                else if (!went && e.button === 0 && tool !== "Pan") clickAt(where(e), k, e.shiftKey);
                over(e);
              }}
              onPointerCancel={() => { pan.current = null; dropAll(); }}
            >
              <div className="photo" style={{ left, top, width: W * k, height: H * k }}>
                {shut ? <span className="shut-picture">{shut}</span> : image.photo ? <img src={image.photo.url} alt="" draggable={false} /> : <Drawing id={image.id} wide={1600} />}
                {!shut && <Still f={f} drawn={drawn} k={k} also={also} />}
                {!shut && <Moving f={f} k={k} areas={at === "plants"} />}
              </div>
              {!shut && <Tags f={f} drawn={drawn} k={k} left={left} top={top} w={w} h={h} />}
              {!shut && f.c.within && at === "plants" && plantsOf(p, image).map((x) => { const [a, b] = placeOn(p, image, x); return <span key={x.id} className="tag plot on" style={{ left: left + a * k, top: top + b * k }}>{x.plot}</span>; })}
              {!shut && image.plants.length > 1 && cutsOf(f).length > 0 && <Plots f={f} k={k} left={left} top={top} on={at === "plants"} />}
              {!shut && whole && <span className="tag whole" style={{ left: Math.max(12, left + 12), top: Math.max(12, top + 12) }}>{whole}</span>}
              {!shut && <Length left={left} top={top} k={k} w={w} h={h} />}
              {refused ? <span className="hint" role="status">{refused}</span> : !shut && (keyNext(f) && tool === "Point" ? <span className="hint" data-waits>{keyNext(f)}</span> : HINTS[tool] && <span className="hint">{HINTS[tool]}</span>)}
              {!shut && editing && !refused && !HINTS[tool] && <span className="hint">Change it and it is accepted</span>}
            </div>
            <Follow item={item} W={W} H={H} cx={cx} cy={cy} rx={w / 2 / k / W} ry={h / 2 / k / H} />
          </Wheel>
        );
      }}
    </Sized>
  );
}

/** A box that hears the wheel and keeps the browser from zooming the window by it. */
function Wheel({ onWheel, children }: { onWheel: (e: WheelEvent, box: DOMRect) => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const now = useRef(onWheel);
  now.current = onWheel;
  useEffect(() => {
    const el = box.current as HTMLDivElement;
    const hear = (e: WheelEvent) => { e.preventDefault(); now.current(e, el.getBoundingClientRect()); };
    el.addEventListener("wheel", hear, { passive: false });
    return () => el.removeEventListener("wheel", hear);
  }, []);
  return <div ref={box} className="wheel">{children}</div>;
}
/** Bring the item in hand into view when it is out of it, at the zoom as it is. */
function Follow({ item, W, H, cx, cy, rx, ry }: { item: Item | undefined; W: number; H: number; cx: number; cy: number; rx: number; ry: number }) {
  useEffect(() => {
    if (!item || (!item.x.at.box && !item.x.at.polygon && !item.x.at.point && !item.x.at.points)) return;
    const [x, y] = middleOf(item.x.at);
    if (Math.abs(x / W - cx) > rx || Math.abs(y / H - cy) > ry) useApp.setState(({ look }) => ({ look: { ...look, x: x / W, y: y / H } }));
  }, [item?.x.id]);
  return null;
}

/** Every shape but the one in hand. It is drawn again only when a shape, a layer or the zoom changes. */
function Still({ f, drawn, k, also }: { f: Front; drawn: Item[]; k: number; also: string[] }) {
  const [W, H] = sizeOfImage(f.p, f.image);
  const off = useApp((x) => x.canvas.off);
  const tints = useMemo(() => tintsOf(f, off), [f, off]);
  const held = f.item?.x.id;
  return useMemo(() => <svg viewBox={`0 0 ${W} ${H}`}>{drawn.filter((y) => y.x.id !== held).map((y) => ({ y, n: areaOf(y.x.at) })).sort((a, b) => b.n - a.n).map(({ y }) => <Mark key={y.x.id} x={y.x} color={tints.get(y.layer.id) ?? colorOf(f.s, y.x.value)} line={lineOf(y.layer, y.x)} px={1 / k} on={also.includes(y.x.id)} />)}</svg>, [drawn, held, k, also, W, H, f.s, tints]);
}
/** The shape in hand and what is being drawn, which follow the pointer. */
function Moving({ f, k, areas }: { f: Front; k: number; areas: boolean }) {
  const draft = useApp((x) => x.draft);
  const next = useApp((x) => x.canvas.next[f.s.id]);
  const snap = useApp((x) => x.canvas.tool === "Polygon");
  const [W, H] = sizeOfImage(f.p, f.image);
  const { item, s } = f;
  const x = item && draft?.kind === "shape" && draft.id === item.x.id ? { ...item.x, at: draft.at } : item?.x;
  const color = colorOf(s, next ?? s.values[0]?.id ?? null);
  const line = { fill: "none", stroke: color, strokeWidth: 2, vectorEffect: "non-scaling-stroke" as const };
  const corner = ([a, b]: Point, i: number) => <circle key={i} cx={a} cy={b} r={(i ? 3 : 4.5) / k} fill="#fff" stroke="#161616" strokeWidth={1 / k} />;
  const cuts = draft?.kind === "areas" ? draft.cuts : cutsOf(f);
  return (
    <svg viewBox={`0 0 ${W} ${H}`}>
      {f.c.within && plantsOf(f.p, f.image).map((x) => { const [a, b] = placeOn(f.p, f.image, x); return <path key={x.id} d={`M${a - 4 / k} ${b}h${8 / k}M${a} ${b - 4 / k}v${8 / k}`} stroke="#fff" strokeOpacity={0.7} strokeWidth={1} vectorEffect="non-scaling-stroke" />; })}
      {f.image.plants.length > 1 && cuts.map((c, i) => <line key={i} x1={c * W} x2={c * W} y1={0} y2={H} stroke="#fff" strokeOpacity={areas ? 0.95 : 0.4} strokeWidth={areas ? 2.5 : 1} strokeDasharray={areas ? undefined : "6 6"} vectorEffect="non-scaling-stroke" />)}
      {item && x && <Mark x={x} color={colorOf(s, x.value)} line={lineOf(item.layer, item.x)} px={1 / k} on held={canMove(f, item)} />}
      {draft?.kind === "box" && (() => { const [a, b, c, d] = boxOf(draft.a, draft.b); return <rect x={a} y={b} width={c} height={d} {...line} fill={color} fillOpacity={0.16} />; })()}
      {draft?.kind === "free" && <polyline points={points(draft.points)} {...line} />}
      {draft?.kind === "polygon" && <><polyline points={points([...draft.points, draft.to])} {...line} />{draft.points.map(corner)}{snap && <circle cx={draft.to[0]} cy={draft.to[1]} r={2.5 / k} fill={color} />}</>}
      {draft?.kind === "line" && <><line x1={draft.a[0]} y1={draft.a[1]} x2={draft.b[0]} y2={draft.b[1]} stroke="#161616" strokeOpacity={0.6} strokeWidth={4} vectorEffect="non-scaling-stroke" /><line x1={draft.a[0]} y1={draft.a[1]} x2={draft.b[0]} y2={draft.b[1]} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />{[draft.a, draft.b].map(corner)}</>}
    </svg>
  );
}
/** The value of each shape over it, where they do not cover each other, and always of the one in hand. */
function Tags({ f, drawn, k, left, top, w, h }: { f: Front; drawn: Item[]; k: number; left: number; top: number; w: number; h: number }) {
  const draft = useApp((x) => x.draft);
  const tags = drawn.filter((y) => y.x.value && y.layer.kind !== "predictions" && (y === f.item || boundsOf(y.x.at)[2] * k > 34)).concat(f.item?.layer.kind === "predictions" && f.item.x.value ? [f.item] : []);
  const flags = new Set(f.p.flags.filter((x) => x.image === f.image.id && x.shape && !x.resolved).map((x) => x.shape));
  const named = new Set(tags);
  return tags.concat(drawn.filter((y) => flags.has(y.x.id) && !named.has(y))).map((y) => {
    if (!y.x.at.box && !y.x.at.polygon && !y.x.at.point && !y.x.at.points) return null;
    const on = y === f.item;
    const [a, b] = topOf(on && draft?.kind === "shape" && draft.id === y.x.id ? { ...y.x, at: draft.at } : y.x);
    const [x, z] = [left + a * k, top + b * k];
    return x > 20 && x < w - 20 && z > 24 && z < h ? <span key={y.x.id} className={`tag ${on ? "on" : ""}`} style={{ left: x, top: z }}>{flags.has(y.x.id) && <FlagIcon className="i" />}{named.has(y) && f.s.values.find((v) => v.id === y.x.value)?.name}</span> : null;
  });
}
/** The plot of each plant of an image of several, over its own ground. */
function Plots({ f, k, left, top, on }: { f: Front; k: number; left: number; top: number; on: boolean }) {
  const draft = useApp((x) => x.draft);
  const cuts = [0, ...(draft?.kind === "areas" ? draft.cuts : cutsOf(f)), 1];
  const [W] = sizeOfImage(f.p, f.image);
  return f.image.plants.map((id, i) => { const x = index(f.p).plant.get(id); return x ? <span key={id} className={`tag plot ${on ? "on" : ""}`} style={{ left: left + ((cuts[i] + cuts[i + 1]) / 2) * W * k, top: Math.max(30, top + 30) }}>{plotName(x)}</span> : null; });
}
/** The box beside a line that was drawn over something of a known length. */
function Length({ left, top, k, w, h }: { left: number; top: number; k: number; w: number; h: number }) {
  const draft = useApp((x) => x.draft);
  const text = useRef<HTMLInputElement>(null);
  const done = draft?.kind === "line" && draft.done;
  useEffect(() => { if (done) text.current?.focus(); }, [done]);
  if (draft?.kind !== "line" || !draft.done) return null;
  const save = () => { const mm = Number(text.current?.value.replace(",", ".")); if (mm > 0) setScale(draft.a, draft.b, mm); else text.current?.focus(); };
  const [x, y] = [left + Math.max(draft.a[0], draft.b[0]) * k + 12, top + ((draft.a[1] + draft.b[1]) / 2) * k];
  return (
    <div className="length" data-length style={{ left: Math.min(w - 220, x), top: Math.max(8, Math.min(h - 50, y - 20)) }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); save(); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); dropAll(); } }}>
      <input ref={text} aria-label="Size in mm" inputMode="decimal" autoComplete="off" /><span>mm</span>
      <button type="button" className="cmd main" onClick={save}><span>Save</span></button>
    </div>
  );
}
