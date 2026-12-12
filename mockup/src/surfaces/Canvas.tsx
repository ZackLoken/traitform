import Konva from "konva";
import { useEffect, useRef, useState } from "react";

import { bounds, moved } from "../content/outline";
import { type Point, ref, type Shape } from "../content/types";
import { nameOf } from "../links";
import { items, listedSets, visibleShapes, waits } from "../select";
import {
  addDrawn,
  partInTwo,
  photoOf,
  resized,
  reshape,
  select,
  shapeOf,
  type State,
  useStore,
  zoomTo,
} from "../store";
import { type Draft, drawShapes, grips } from "./drawShapes";
import { makerOf, valueName } from "../things";
import { area, corners, inside, part, toEdge } from "./geometry";
import { levelFor, loadPhoto, type PhotoImage } from "./photoImage";

/** How near the pointer takes hold of a thing, in screen pixels; a corner, an outline and a
 *  snap are the owner's annotator's own, and the least side of a box too. */
const GRIP = 8;
const OUTLINE = 6;
const SNAP = 15;
const LEAST_SIDE = 3;
const LEAST_AREA = 9;
/** How far the pointer moves before a press is a drag. */
const DRAG = 3;

const { getState: get, setState: set } = useStore;

type Gesture =
  | { does: "pan"; x: number; y: number; from: { x: number; y: number } }
  | { does: "box"; from: Point }
  | { does: "trace" }
  | { does: "cut"; from: Point }
  | { does: "move"; shape: Shape; from: Point }
  | { does: "corner"; shape: Shape; index: number };

/** The shape an outline of which lies under the pointer, the smallest where several do. */
function outlineAt(s: State, x: number, y: number): Shape | null {
  const reach = OUTLINE / s.view.k;
  return smallest(visibleShapes(s).filter((o) => toEdge(corners(o), x, y).far <= reach));
}

/** The smallest shape the pointer is in or on. */
function shapeAt(s: State, x: number, y: number): Shape | null {
  const reach = OUTLINE / s.view.k;
  return smallest(
    visibleShapes(s).filter((o) => {
      const [bx, by, bw, bh] = bounds(o);
      if (x < bx - reach || y < by - reach || x > bx + bw + reach || y > by + bh + reach)
        return false;
      const points = corners(o);
      return inside(points, x, y) || toEdge(points, x, y).far <= reach;
    }),
  );
}

const smallest = (shapes: Shape[]): Shape | null =>
  shapes.reduce<Shape | null>(
    (best, x) => (!best || area(corners(x)) < area(corners(best)) ? x : best),
    null,
  );

/** The photo in view with the shapes of every layer that is on, drawn and corrected in place. */
export function Canvas() {
  const host = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const stage = useRef<Konva.Stage | null>(null);
  const image = useRef<PhotoImage | null>(null);
  const draft = useRef<Draft>({});
  const gesture = useRef<Gesture | null>(null);
  const pressed = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const [loaded, setLoaded] = useState<"loading" | "ready" | "failed">("loading");
  const [cursor, setCursor] = useState("default");
  const url = useStore((s) => photoOf(s)?.url);
  const name = useStore((s) => photoOf(s)?.name ?? "");

  useEffect(() => {
    const el = host.current;
    if (!el || !ground.current) return;
    const made = new Konva.Stage({
      container: ground.current,
      width: 10,
      height: 10,
      listening: false,
    });
    const under = new Konva.Layer({ listening: false });
    const over = new Konva.Layer({ listening: false });
    under.add(
      new Konva.Shape({
        sceneFunc: (context) => {
          const s = get();
          const photo = photoOf(s);
          if (!photo) return;
          const c = context._context;
          const { x, y, k } = s.view;
          c.fillStyle = "#c9cdca";
          if (!image.current) {
            c.fillRect(x, y, photo.width * k, photo.height * k);
            return;
          }
          c.imageSmoothingEnabled = k < 3;
          c.imageSmoothingQuality = "high";
          const level = levelFor(image.current, k * window.devicePixelRatio);
          c.drawImage(level, x, y, photo.width * k, photo.height * k);
        },
      }),
    );
    over.add(
      new Konva.Shape({
        sceneFunc: (context) => drawShapes(context._context, get(), draft.current),
      }),
    );
    made.add(under, over);
    stage.current = made;
    const size = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      made.size({ width, height });
      resized(width, height);
    });
    size.observe(el);
    const stop = useStore.subscribe((s, was) => {
      el.dataset.view = [s.view.x, s.view.y, s.view.k].join();
      if (s.view !== was.view || s.photoId !== was.photoId) under.batchDraw();
      over.batchDraw();
    });
    return () => {
      stop();
      size.disconnect();
      made.destroy();
    };
  }, []);

  useEffect(() => {
    if (!url) return;
    let wanted = true;
    image.current = null;
    setLoaded("loading");
    loadPhoto(url).then(
      (got) => {
        if (!wanted) return;
        image.current = got;
        setLoaded("ready");
        stage.current?.batchDraw();
      },
      () => wanted && setLoaded("failed"),
    );
    return () => {
      wanted = false;
    };
  }, [url]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const { view } = get();
      if (e.shiftKey) set({ view: { ...view, x: view.x - (e.deltaY || e.deltaX), fit: null } });
      else
        zoomTo(view.k * Math.exp(-e.deltaY * 0.0015), {
          x: e.clientX - r.left,
          y: e.clientY - r.top,
        });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const points = draft.current.points;
      if (!points?.length) return;
      if (e.key === "Escape") sketch({});
      else if (e.key === "Enter") close();
      else if (e.ctrlKey && e.key.toLowerCase() === "z") sketch({ points: points.slice(0, -1) });
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const tool = useStore((s) => s.tool);
  const act = useStore((s) => s.act);
  useEffect(() => sketch({}), [tool, act, url]);

  function sketch(to: Draft): void {
    draft.current = to;
    stage.current?.getLayers()[1]?.batchDraw();
  }

  /** Close the polygon being drawn, and add it. */
  function close(): void {
    const points = draft.current.points ?? [];
    sketch({});
    if (points.length >= 3 && area(points) >= LEAST_AREA) addDrawn({ polygon: points });
  }

  function where(e: React.PointerEvent | React.MouseEvent): Point {
    const r = host.current?.getBoundingClientRect();
    const { view } = get();
    return [
      (e.clientX - (r?.left ?? 0) - view.x) / view.k,
      (e.clientY - (r?.top ?? 0) - view.y) / view.k,
    ];
  }

  function snapped([x, y]: Point): Point {
    const s = get();
    const photo = photoOf(s);
    if (!photo) return [x, y];
    let at: Point = [Math.max(0, Math.min(photo.width, x)), Math.max(0, Math.min(photo.height, y))];
    if (!s.snap) return at;
    let reach = SNAP / s.view.k;
    for (const shape of visibleShapes(s).filter((o) => o.polygon))
      for (const p of corners(shape)) {
        const far = Math.hypot(p[0] - x, p[1] - y);
        if (far < reach) [reach, at] = [far, p];
      }
    return at;
  }

  /** The index of the selected shape's corner under a point, or -1. */
  function cornerAt(s: State, shape: Shape, [x, y]: Point): number {
    const points = corners(shape);
    const held = shape.polygon ? grips(points, s.view.k) : [0, 1, 2, 3];
    const reach = GRIP / s.view.k;
    return held.find((i) => Math.hypot(points[i][0] - x, points[i][1] - y) <= reach) ?? -1;
  }

  function onPointerDown(e: React.PointerEvent): void {
    const s = get();
    if (!photoOf(s) || e.button === 2) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pressed.current = { x: e.clientX, y: e.clientY, dragged: false };
    const p = where(e);
    if (e.button === 1 || s.tool === "pan") {
      e.preventDefault();
      gesture.current = { does: "pan", x: e.clientX, y: e.clientY, from: s.view };
      setCursor("grabbing");
      return;
    }
    const held = shapeOf(s, s.selected);
    if (s.tool === "polygon" && !draft.current.points) {
      if (held?.polygon && s.act === "cut") {
        gesture.current = { does: "cut", from: p };
        return;
      }
      if (held?.polygon && s.act === "add") {
        const near = toEdge(held.polygon, ...p);
        if (near.far * s.view.k <= GRIP) {
          const points = [...held.polygon];
          points.splice(near.edge + 1, 0, p);
          gesture.current = {
            does: "corner",
            shape: { ...held, polygon: points },
            index: near.edge + 1,
          };
          sketch({ shape: { id: held.id, polygon: points } });
        }
        return;
      }
      if (held?.polygon && s.act === "remove") {
        const at = cornerAt(s, held, p);
        if (at >= 0 && held.polygon.length > 3)
          reshape(held.id, { polygon: held.polygon.filter((_, i) => i !== at) });
        return;
      }
    }
    if (held && !draft.current.points) {
      const index = cornerAt(s, held, p);
      if (index >= 0) {
        gesture.current = { does: "corner", shape: held, index };
        return;
      }
    }
    const on = draft.current.points ? null : outlineAt(s, ...p);
    if (on) {
      select(on.id);
      gesture.current = { does: "move", shape: on, from: p };
      return;
    }
    if (s.tool === "box") gesture.current = { does: "box", from: p };
    else if (s.tool === "polygon" && s.freehand) {
      gesture.current = { does: "trace" };
      sketch({ points: [snapped(p)] });
    } else if (s.tool === "polygon") {
      const points = draft.current.points ?? [];
      const last = points.at(-1);
      const again = last && Math.hypot(p[0] - last[0], p[1] - last[1]) * s.view.k <= DRAG;
      if (!again) sketch({ points: [...points, snapped(p)] });
    } else select(shapeAt(s, ...p)?.id ?? null);
  }

  function onPointerMove(e: React.PointerEvent): void {
    const s = get();
    const p = where(e);
    const g = gesture.current;
    const from = pressed.current;
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG) from.dragged = true;
    if (!g) {
      const over = shapeAt(s, ...p);
      const held = shapeOf(s, s.selected);
      set({ pointer: { x: p[0], y: p[1] }, hover: over?.id ?? null });
      if (s.tool === "pan") setCursor("grab");
      else if (held && cornerAt(s, held, p) >= 0)
        setCursor(held.polygon ? "pointer" : "nwse-resize");
      else if (outlineAt(s, ...p)) setCursor("move");
      else setCursor(s.tool === "select" ? "default" : "crosshair");
      return;
    }
    set({ pointer: { x: p[0], y: p[1] } });
    if (!from?.dragged) return;
    switch (g.does) {
      case "pan":
        set({
          view: {
            ...s.view,
            x: g.from.x + e.clientX - g.x,
            y: g.from.y + e.clientY - g.y,
            fit: null,
          },
        });
        break;
      case "box":
        sketch({ box: boxBetween(g.from, p, s) });
        break;
      case "trace": {
        const points = draft.current.points ?? [];
        const last = points.at(-1);
        if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) * s.view.k > 5)
          sketch({ points: [...points, p] });
        break;
      }
      case "cut":
        sketch({ line: [g.from, p] });
        break;
      case "move": {
        const { box, polygon } = moved(g.shape, p[0] - g.from[0], p[1] - g.from[1]);
        sketch({ shape: { id: g.shape.id, box, polygon } });
        break;
      }
      case "corner": {
        if (g.shape.polygon) {
          const to = snapped(p);
          const polygon = g.shape.polygon.map((q, i) => (i === g.index ? to : q));
          sketch({ shape: { id: g.shape.id, polygon } });
        } else {
          const across = corners(g.shape)[(g.index + 2) % 4];
          sketch({ shape: { id: g.shape.id, box: boxBetween(across, p, s) } });
        }
      }
    }
  }

  function onPointerUp(): void {
    const g = gesture.current;
    const made = draft.current;
    const dragged = pressed.current?.dragged ?? false;
    gesture.current = null;
    pressed.current = null;
    if (!g) return;
    switch (g.does) {
      case "pan":
        setCursor("grab");
        return;
      case "box":
        sketch({});
        if (made.box && Math.min(made.box[2], made.box[3]) >= LEAST_SIDE) {
          select(null);
          addDrawn({ box: made.box });
        } else if (!dragged) select(shapeAt(get(), ...g.from)?.id ?? null);
        return;
      case "trace":
        close();
        return;
      case "cut":
        sketch({});
        if (made.line && g.from) cutSelected(made.line);
        return;
      case "move":
      case "corner":
        sketch({});
        if (made.shape)
          reshape(made.shape.id, { box: made.shape.box, polygon: made.shape.polygon });
    }
  }

  return (
    <div
      ref={host}
      role="application"
      aria-label={`Photo ${name}`}
      aria-describedby="shapes-on-photo"
      className="canvas"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => !gesture.current && set({ hover: null, pointer: null })}
      onDoubleClick={() => draft.current.points && close()}
      onContextMenu={(e) => {
        e.preventDefault();
        if (draft.current.points) sketch({});
      }}
    >
      <div ref={ground} className="absolute inset-0" />
      {loaded === "failed" && (
        <p className="canvas-note">This photo did not load. Pick it again in the project tree.</p>
      )}
      {loaded !== "failed" && <EmptySets />}
      <ShapeList />
    </div>
  );
}

function boxBetween(a: Point, b: Point, s: State): [number, number, number, number] {
  const photo = photoOf(s);
  const clampX = (n: number) => Math.max(0, Math.min(photo?.width ?? n, n));
  const clampY = (n: number) => Math.max(0, Math.min(photo?.height ?? n, n));
  const [x0, x1] = [clampX(Math.min(a[0], b[0])), clampX(Math.max(a[0], b[0]))];
  const [y0, y1] = [clampY(Math.min(a[1], b[1])), clampY(Math.max(a[1], b[1]))];
  return [x0, y0, x1 - x0, y1 - y0];
}

function cutSelected([from, to]: [Point, Point]): void {
  const s = get();
  const held = shapeOf(s, s.selected);
  const parts = held?.polygon && part(held.polygon, from, to);
  if (!held || !parts) return;
  partInTwo(held.id, [parts[0], parts[1]]);
  set({ act: "draw" });
}

/** Names each set that is on and holds nothing on the photo in view. */
function EmptySets() {
  const empty = useStore((s) => {
    const photo = photoOf(s);
    return listedSets(s)
      .filter((x) => !s.off[x.id] && !s.off[x.kind] && photo && !x.photos.includes(photo.id))
      .map((x) => nameOf(s.content, ref("set", x.id)))
      .join(" and ");
  });
  return empty ? <p className="canvas-note">{empty} holds nothing on this photo.</p> : null;
}

/** Every shape in view as words, for a reader of the screen: its number on the strip, its value,
 *  and whose it is, with where it stands in the photo's pixels. */
function ShapeList() {
  const photo = useStore(photoOf);
  const selected = useStore((s) => s.selected);
  useStore((s) => s.off);
  useStore((s) => s.out);
  if (!photo) return null;
  const s = get();
  const all = items(s, true);
  return (
    <ol id="shapes-on-photo" aria-label="Shapes on this photo" className="sr-only">
      {visibleShapes(s).map((x) => {
        const box = bounds(x).map(Math.round).join(",");
        const ruled = waits(s, x) ? "not ruled on" : "ruled on";
        const value = valueName(s.content, x.value) ?? "no value";
        return (
          <li key={x.id} data-box={box} aria-current={x.id === selected || undefined}>
            {`Item ${all.indexOf(x) + 1}, ${value}, ${makerOf(s.content, x)}, ${x.ruled?.decision ?? ruled}${x.flag === null ? "" : ", flagged"}`}
          </li>
        );
      })}
    </ol>
  );
}
