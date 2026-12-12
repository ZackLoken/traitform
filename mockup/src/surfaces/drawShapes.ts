import { bounds } from "../content/outline";
import { isLabel, type Point, type Shape } from "../content/types";
import { labelLayer, layerShown, listedSets, visibleShapes, waits } from "../select";
import type { State } from "../store";
import { valueName } from "../things";
import { corners } from "./geometry";

/** Sizes in screen pixels, the same at every zoom: the line as thin as still reads over a photo
 *  of grass, and the grip about the size ArcGIS Pro and Illustrator draw; provisional. */
const LINE = 2;
const HANDLE = 6;
const DASH = [5, 4];
/** The side under which a shape's dashes shrink with it, so that each side still shows two. */
const SMALL = 20;
/** The least distance between two grips of one polygon. */
const APART = 9;
const EDGE = "rgba(18, 22, 20, 0.72)";
const INK = "#1d2320";
const TAG_FONT = "500 11px Archivo";

/** How light a color is, from 0 to 1, as the eye weighs its parts. */
function lightness(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
const isDark = (hex: string) => lightness(hex) < 0.5;
/** The thin edge that keeps a line legible on any photo: light round a dark color, and dark
 *  round a light one. */
const edgeOf = (color: string) => (isDark(color) ? "rgba(255, 255, 255, 0.9)" : EDGE);

/** What a hand is doing on the canvas, drawn over the shapes until it lets go. */
export interface Draft {
  /** A shape given another outline while it is dragged. */
  shape?: { id: string } & Pick<Shape, "box" | "polygon">;
  box?: [number, number, number, number];
  points?: Point[];
  line?: [Point, Point];
}

type Rect = [number, number, number, number];
const meets = (a: Rect, b: Rect) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

const inHand = (s: State, x: Shape) => x.id === s.selected || x.id === s.hover;
const hasValues = (s: State, x: Shape) =>
  (s.content.subjects.find((n) => n.id === x.subject)?.values.length ?? 0) > 0;

/** The letter of each drawn set where two of one kind are drawn together. */
export function setLetters(s: State): Record<string, string> {
  const letters: Record<string, string> = {};
  for (const kind of ["proposals", "predictions"]) {
    const drawn = listedSets(s).filter((x) => x.kind === kind && layerShown(s, x));
    if (drawn.length > 1)
      drawn.forEach((x, i) => {
        letters[x.id] = String.fromCharCode(65 + i);
      });
  }
  return letters;
}

/** The corners of a polygon that stand far enough apart on the screen to take hold of one. */
export function grips(points: Point[], k: number): number[] {
  const held: number[] = [];
  let last: Point | null = null;
  points.forEach((p, i) => {
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) * k >= APART) {
      held.push(i);
      last = p;
    }
  });
  return held;
}

/** Draw every shape in view, then its marks, then the tags that find room. */
export function drawShapes(c: CanvasRenderingContext2D, s: State, draft: Draft): void {
  const { x: ox, y: oy, k } = s.view;
  const onScreen = (x: Pick<Shape, "box" | "polygon">): Rect => {
    const [bx, by, bw, bh] = bounds(x);
    return [bx * k + ox, by * k + oy, bw * k, bh * k];
  };
  const window: Rect = [-20, -20, s.size.w + 40, s.size.h + 40];
  const kinds = Object.fromEntries(s.content.sets.map((x) => [x.id, x.kind]));
  const letters = setLetters(s);
  const held = draft.shape;
  const colorOf = (x: Shape) => s.colors[labelLayer(x.subject, x.value)];
  const shapes = visibleShapes(s)
    .map((x) => (held && x.id === held.id ? { ...x, ...held } : x))
    .filter((x) => meets(onScreen(x), window));

  const path = (points: Point[], closed = true) => {
    c.beginPath();
    points.forEach(([px, py], i) => {
      if (i) c.lineTo(px * k + ox, py * k + oy);
      else c.moveTo(px * k + ox, py * k + oy);
    });
    if (closed) c.closePath();
  };
  const stroke = (color: string, width: number, dash: number[] = []) => {
    c.setLineDash([]);
    c.strokeStyle = edgeOf(color);
    c.lineWidth = width + 2;
    c.stroke();
    c.setLineDash(dash);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
    c.setLineDash([]);
  };

  c.lineJoin = "round";
  for (const x of shapes) {
    const color = colorOf(x);
    const offered = !isLabel(x) && kinds[x.set ?? ""] === "proposals";
    path(corners(x));
    if (isLabel(x) && !waits(s, x)) {
      c.globalAlpha = 0.2;
      c.fillStyle = color;
      c.fill();
      c.globalAlpha = 1;
    }
    if (x.id === s.selected) {
      c.strokeStyle = "#ffffff";
      c.lineWidth = LINE + 5;
      c.stroke();
    }
    const side = Math.min(...onScreen(x).slice(2));
    const dash = side < SMALL ? DASH.map((n) => (n * Math.max(side, SMALL / 2)) / SMALL) : DASH;
    stroke(color, inHand(s, x) ? LINE + 0.75 : LINE, offered ? dash : []);
  }
  for (const x of shapes) drawMarks(c, s, x, onScreen(x), letters);

  c.font = TAG_FONT;
  c.textBaseline = "middle";
  const taken: Rect[] = [];
  const heldFirst = [...shapes].sort((a, b) => Number(inHand(s, b)) - Number(inHand(s, a)));
  for (const x of heldFirst) {
    const text = valueName(s.content, x.value) ?? (hasValues(s, x) ? "No value" : "");
    if (!text) continue;
    const at = onScreen(x);
    const gripped = x.id === s.selected && s.tool !== "pan" ? HANDLE : 0;
    const tag: Rect = [
      at[0] - 1,
      at[1] - 17 - gripped,
      Math.ceil(c.measureText(text).width) + 8,
      15,
    ];
    const covers = (o: Shape) => {
      const r = onScreen(o);
      return o !== x && r[2] < s.size.w / 2 && meets(tag, r);
    };
    const room = at[2] > 14 && !taken.some((t) => meets(t, tag)) && !shapes.some(covers);
    if (!room && !inHand(s, x)) continue;
    taken.push(tag);
    c.fillStyle = colorOf(x);
    c.fillRect(...tag);
    c.strokeStyle = EDGE;
    c.lineWidth = 1;
    c.strokeRect(tag[0] + 0.5, tag[1] + 0.5, tag[2] - 1, tag[3] - 1);
    c.fillStyle = isDark(colorOf(x)) ? "#ffffff" : INK;
    c.fillText(text, tag[0] + 4, tag[1] + 8);
  }

  const color = s.colors[labelLayer(s.next.subject, s.next.value)] ?? "#ffffff";
  if (draft.box) {
    path(corners({ box: draft.box }));
    stroke(color, LINE);
  }
  if (draft.points?.length) {
    path(draft.points, false);
    stroke(color, LINE);
    for (const i of grips(draft.points, k))
      drawGrip(c, draft.points[i][0] * k + ox, draft.points[i][1] * k + oy, true);
  }
  if (draft.line) {
    path(draft.line, false);
    stroke("#ffffff", LINE, DASH);
  }
  const selected = shapes.find((x) => x.id === s.selected);
  if (selected && s.tool !== "pan") {
    const [bx, by, bw, bh] = bounds(selected);
    const out = Math.min(bw, bh) * k < SMALL && !selected.polygon ? HANDLE / 2 / k : 0;
    const points = corners(
      out ? { box: [bx - out, by - out, bw + 2 * out, bh + 2 * out] } : selected,
    );
    for (const i of selected.polygon ? grips(points, k) : points.keys())
      drawGrip(c, points[i][0] * k + ox, points[i][1] * k + oy, !!selected.polygon);
  }
}

function drawGrip(c: CanvasRenderingContext2D, x: number, y: number, round: boolean): void {
  c.beginPath();
  if (round) c.arc(x, y, HANDLE / 2, 0, Math.PI * 2);
  else c.rect(x - HANDLE / 2, y - HANDLE / 2, HANDLE, HANDLE);
  c.fillStyle = "#ffffff";
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 1;
  c.stroke();
}

/** The marks at a shape's corner: a ring while nobody has ruled on the agent's label, a cross once
 *  it is rejected, its set's letter, and its flag. */
function drawMarks(
  c: CanvasRenderingContext2D,
  s: State,
  x: Shape,
  [left, top, width]: Rect,
  letters: Record<string, string>,
): void {
  const right = left + width;
  const sign = (draw: () => void) => {
    c.lineCap = "round";
    const under: [string, number] = [EDGE, 3];
    const over: [string, number] = ["#ffffff", 1.4];
    for (const [color, line] of [under, over]) {
      c.strokeStyle = color;
      c.lineWidth = line;
      c.beginPath();
      draw();
      c.stroke();
    }
    c.lineCap = "butt";
  };
  if (isLabel(x) && waits(s, x)) sign(() => c.arc(right, top, 2, 0, Math.PI * 2));
  if (x.ruled?.decision === "rejected")
    sign(() => {
      c.moveTo(right - 3, top - 3);
      c.lineTo(right + 3, top + 3);
      c.moveTo(right + 3, top - 3);
      c.lineTo(right - 3, top + 3);
    });
  const letter = x.set && !isLabel(x) ? letters[x.set] : undefined;
  if (letter && (width > 12 || inHand(s, x))) {
    c.font = "600 10px Archivo";
    c.textBaseline = "middle";
    c.fillStyle = EDGE;
    c.fillRect(right + 3, top - 6, 11, 12);
    c.fillStyle = "#ffffff";
    c.fillText(letter, right + 5.5, top + 0.5);
  }
  if (x.flag !== null) {
    c.beginPath();
    c.moveTo(left, top);
    c.lineTo(left, top - 14);
    c.lineTo(left + 9, top - 10.5);
    c.lineTo(left, top - 7);
    c.fillStyle = "#E6976B";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 1.2;
    c.stroke();
  }
}
