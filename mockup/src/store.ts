import { create } from "zustand";

import { type Address, writeAddress } from "./address";
import { bounds } from "./content/outline";
import type { Act, Content, Decision, Photo, Ref, Run, Shape, Words } from "./content/types";
import { isLabel, ref, settled } from "./content/types";
import { drawSides } from "./content/sides";
import { same } from "./links";
import {
  items,
  labelLayer,
  layerKeys,
  layerShown,
  openLabels,
  photosOfDates,
  waitingIn,
} from "./select";

export type Tool = "select" | "pan" | "box" | "polygon" | "point";
export type PolygonAct = "draw" | "cut" | "add" | "remove";

/** What narrows the step through a photo's items. */
export type Filter =
  { by: "all" | "undecided" | "flagged" } | { by: "value" | "maker"; of: string };

export interface View {
  x: number;
  y: number;
  k: number;
  fit: "height" | "width" | null;
}

export interface Message {
  from: "agent" | "person";
  text: Words;
}

/** A thing looked at, and how the photo stood when it was left for the next. */
export interface Place {
  of: Ref;
  stood: Pick<State, "photoId" | "selected" | "view"> | null;
}

interface Step {
  photo: string;
  before: Shape[];
  after: Shape[];
}

export interface State {
  address: Address;
  content: Content;

  photoId: string | null;
  tool: Tool;
  act: PolygonAct;
  freehand: boolean;
  snap: boolean;
  next: { subject: string; value: string | null };
  /** The item in hand on the photo in view. */
  selected: string | null;
  /** The things looked at, the last of which Details is about. */
  trail: Place[];
  hover: string | null;
  filter: Filter;
  /** Keys of the layer rows that are off. */
  off: Record<string, true>;
  /** Sets taken out of the layers pane. */
  out: string[];
  colors: Record<string, string>;
  view: View;
  size: { w: number; h: number };
  pointer: { x: number; y: number } | null;
  saving: boolean;
  flagging: boolean;
  done: Step[];
  undone: Step[];

  form: { command: string; values: Record<string, unknown> } | null;
  messages: Message[];
  stepped: number;
  /** The notices a person has seen, and those put away. */
  seen: string[];
  dismissed: string[];
}

/** The colors of values, then of subjects without any; each a color of the brand's palettes,
 *  told apart by eye on the sample's grass, snow and gray sky. */
export const VALUE_COLORS = ["#367A8A", "#FFE7B1", "#E6976B", "#996967", "#83B0BA"];
const SUBJECT_COLORS = ["#E6976B", "#C7B299", "#83B0BA"];
export const NO_VALUE_COLOR = "#3C4442";
export const PALETTE = [
  "#83B0BA",
  "#367A8A",
  "#D7E2E5",
  "#FFE7B1",
  "#E6976B",
  "#996967",
  "#C7B299",
  "#7E8F60",
  "#889E6E",
  "#507754",
];

/** A color for each value and each subject, by the layer row it is changed on. */
function firstColors({ subjects }: Content): Record<string, string> {
  return Object.fromEntries(
    subjects.flatMap((s, i) => [
      [labelLayer(s.id, null), s.values.length ? NO_VALUE_COLOR : SUBJECT_COLORS[i % 3]],
      ...s.values.map((v, j) => [labelLayer(s.id, v.id), VALUE_COLORS[j % VALUE_COLORS.length]]),
    ]),
  ) as Record<string, string>;
}

export function firstState(address: Address, content: Content): State {
  const subject = content.subjects[0];
  return {
    address,
    content,
    photoId: null,
    tool: subject?.shapes[0] ?? "pan",
    act: "draw",
    freehand: false,
    snap: true,
    next: { subject: subject?.id ?? "", value: subject?.values[0]?.id ?? null },
    selected: null,
    trail: [],
    hover: null,
    filter: { by: "all" },
    off: Object.fromEntries(
      content.sets.filter((s) => s.kind === "predictions").map((s) => [s.id, true as const]),
    ),
    out: [],
    colors: firstColors(content),
    view: { x: 0, y: 0, k: 0.1, fit: "height" },
    size: { w: 0, h: 0 },
    pointer: null,
    saving: false,
    flagging: false,
    done: [],
    undone: [],
    form: null,
    messages: [],
    stepped: 0,
    seen: content.runs.filter((r) => r.ended?.how === "finished").map((r) => `${r.id}/finished`),
    dismissed: [],
  };
}

export const useStore = create<State>()(() => ({}) as State);
const { getState: get, setState: set } = useStore;

export const photoOf = (s: State): Photo | undefined =>
  s.content.photos.find((p) => p.id === s.photoId);

export const shapeOf = (s: State, id: string | null): Shape | undefined =>
  id === null ? undefined : photoOf(s)?.shapes.find((x) => x.id === id);

let ticks = 0;
/** The person's own act, now: the sample's day, at a time past every one before it. */
export function act(): Act {
  const { person, today } = get().content;
  const time = new Date(9 * 3_600_000 + ++ticks * 1000).toISOString().slice(11, 19);
  return { by: person, on: `${today}T${time}` };
}

/* What Details is about */

/** How many things back the way through them is kept; provisional. */
const KEPT = 30;

/** Turn Details to a thing. */
export function look(of: Ref): void {
  const { trail } = get();
  if (!same(trail.at(-1)?.of, of)) set({ trail: [...trail, { of, stood: null }].slice(-KEPT) });
}

/** Note how the photo stands, for the way back to it. Called before anything moves it. */
export function leave(): void {
  const { trail, photoId, selected, view } = get();
  const last = trail.at(-1);
  if (last)
    set({ trail: [...trail.slice(0, -1), { ...last, stood: { photoId, selected, view } }] });
}

/** Take the last step back: the photo, its zoom and the item in hand as they were left. Answers
 *  the thing looked at there. */
export function stepBack(): Ref | null {
  const { trail } = get();
  const to = trail.at(-2);
  if (!to) return null;
  set({ ...to.stood, trail: trail.slice(0, -1), flagging: false, hover: null });
  refit();
  return to.of;
}

/** The thing Details is about. */
export const lookedAt = (s: State): Ref | null => s.trail.at(-1)?.of ?? null;

function withPhoto(content: Content, id: string, change: Partial<Photo>): Content {
  return { ...content, photos: content.photos.map((p) => (p.id === id ? { ...p, ...change } : p)) };
}

let savedSoon = 0;
function saveSoon(): void {
  set({ saving: true });
  window.clearTimeout(savedSoon);
  savedSoon = window.setTimeout(() => set({ saving: false }), 450);
}

/** Replace the open photo's shapes as one step that Undo takes back. */
export function change(to: (shapes: Shape[]) => Shape[]): void {
  const s = get();
  const photo = photoOf(s);
  if (!photo) return;
  const after = to(photo.shapes);
  set({
    content: withPhoto(s.content, photo.id, { shapes: after }),
    done: [...s.done, { photo: photo.id, before: photo.shapes, after }],
    undone: [],
  });
  saveSoon();
}

export function changeShape(id: string, to: (shape: Shape) => Shape): void {
  change((shapes) => shapes.map((x) => (x.id === id ? to(x) : x)));
}

function travel(from: "done" | "undone", to: "done" | "undone", side: "before" | "after"): void {
  const s = get();
  const step = s[from].at(-1);
  if (!step) return;
  set({
    content: withPhoto(s.content, step.photo, { shapes: step[side] }),
    photoId: step.photo,
    [from]: s[from].slice(0, -1),
    [to]: [...s[to], step],
  } as Partial<State>);
  if (!shapeOf(get(), get().selected)) set({ selected: null });
  saveSoon();
}
export const undo = () => travel("done", "undone", "before");
export const redo = () => travel("undone", "done", "after");

/* The photo in view */

export function openPhoto(id: string): void {
  if (get().photoId === id) return;
  set({
    photoId: id,
    selected: null,
    hover: null,
    pointer: null,
    flagging: false,
    view: { ...get().view, fit: "height" },
  });
  refit();
}

export function stepPhoto(by: 1 | -1): void {
  const s = get();
  const at = s.content.photos.findIndex((p) => p.id === s.photoId);
  const to = s.content.photos[at + by];
  if (!to) return;
  leave();
  openPhoto(to.id);
  look(ref("photo", to.id));
}

/** Say the photo is finished, and go on to the next; or take that back. */
export function finish(andGoOn: boolean): void {
  const s = get();
  const photo = photoOf(s);
  if (!photo) return;
  set({ content: withPhoto(s.content, photo.id, { finished: andGoOn || !photo.finished }) });
  saveSoon();
  if (andGoOn) stepPhoto(1);
}

/** Space kept between a fitted photo and the canvas's edge, in screen pixels; provisional. */
const MARGIN = 6;

/** Lay the photo to the canvas again while a fit holds, as after a change of its size. */
export function refit(): void {
  const s = get();
  const photo = photoOf(s);
  if (!photo || !s.view.fit || !s.size.w) return;
  const k =
    s.view.fit === "height"
      ? (s.size.h - 2 * MARGIN) / photo.height
      : (s.size.w - 2 * MARGIN) / photo.width;
  set({
    view: {
      k,
      x: (s.size.w - photo.width * k) / 2,
      y: s.view.fit === "height" ? MARGIN : (s.size.h - photo.height * k) / 2,
      fit: s.view.fit,
    },
  });
}

/** Take the canvas's new size: a fit holds, and otherwise what was in the middle stays there. */
export function resized(w: number, h: number): void {
  const { size, view } = get();
  const still = { ...view, x: view.x + (w - size.w) / 2, y: view.y + (h - size.h) / 2 };
  set({ size: { w, h }, view: view.fit || !size.w ? view : still });
  refit();
}

export function fit(way: "height" | "width"): void {
  set({ view: { ...get().view, fit: way } });
  refit();
}

/** The least and most a photo is drawn at, the least and most of the zoom list; provisional. */
export const ZOOMS = [0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8];

/** Zoom to `k`, holding the screen point `at` still; the canvas's middle when none is given. */
export function zoomTo(k: number, at?: { x: number; y: number }): void {
  const s = get();
  const p = at ?? { x: s.size.w / 2, y: s.size.h / 2 };
  const to = Math.min(ZOOMS[ZOOMS.length - 1], Math.max(ZOOMS[0], k));
  const r = to / s.view.k;
  set({ view: { k: to, x: p.x - (p.x - s.view.x) * r, y: p.y - (p.y - s.view.y) * r, fit: null } });
}

/** Bring a shape to the middle at about a third of the canvas, as the owner's annotator does. */
export function zoomToShape(id: string | null): void {
  const s = get();
  const shape = shapeOf(s, id);
  if (!shape) return;
  const [x, y, w, h] = bounds(shape);
  const k = Math.min(4, s.size.w / (3 * Math.max(w, 1)), s.size.h / (3 * Math.max(h, 1)));
  set({
    view: { k, x: s.size.w / 2 - (x + w / 2) * k, y: s.size.h / 2 - (y + h / 2) * k, fit: null },
  });
}

/** Move the view only as far as the shape needs to be whole in it. */
function reveal(id: string): void {
  const s = get();
  const shape = shapeOf(s, id);
  if (!shape) return;
  const [x, y, w, h] = bounds(shape);
  const { k } = s.view;
  const [sx, sy] = [x * k + s.view.x, y * k + s.view.y];
  const out = sx < 0 || sy < 0 || sx + w * k > s.size.w || sy + h * k > s.size.h;
  if (out)
    set({
      view: { k, x: s.size.w / 2 - (x + w / 2) * k, y: s.size.h / 2 - (y + h / 2) * k, fit: null },
    });
}

/* Items and rulings */

export function select(id: string | null): void {
  const { photoId, selected } = get();
  if (id !== selected) leave();
  set({ selected: id, flagging: false });
  if (id) {
    reveal(id);
    look(ref("shape", id));
  } else if (photoId) look(ref("photo", photoId));
}

export function stepItem(by: 1 | -1, only?: (shape: Shape) => boolean): void {
  const s = get();
  const list = items(s).filter((x) => (only ? only(x) : true));
  if (!list.length) return;
  const all = items(s, true);
  const here = all.findIndex((x) => x.id === s.selected);
  const place = (x: Shape) => all.indexOf(x);
  const to =
    by === 1
      ? (list.find((x) => place(x) > here) ?? list[0])
      : (list.findLast((x) => here < 0 || place(x) < here) ?? list[list.length - 1]);
  select(to.id);
}

/** Rule on the item in hand, and go on to the next that waits. */
export function rule(decision: "accepted" | "rejected"): void {
  const s = get();
  const shape = shapeOf(s, s.selected);
  if (!shape) return;
  const all = items(s, true);
  const after = [...all.slice(all.indexOf(shape) + 1), ...all.slice(0, all.indexOf(shape))];
  const label = isLabel(shape);
  const next = after.find(
    (x) =>
      !settled(x, s.content.person) && (label ? isLabel(x) : !isLabel(x) && x.set === shape.set),
  );
  if (isLabel(shape) && decision === "rejected") {
    removeShape(shape.id);
  } else changeShape(shape.id, (x) => ({ ...x, ruled: { ...act(), decision } }));
  select(next?.id ?? null);
}

/** The set Accept all acts on: the one the item in hand belongs to, else the first drawn set of
 *  proposals that has any undecided, else the labels nobody has ruled on. */
export function setInHand(s: State): string | null | undefined {
  const photo = photoOf(s);
  if (!photo) return undefined;
  const waits = (set: string | null) =>
    set === null ? openLabels(photo, s.content.person) > 0 : waitingIn(photo, set).length > 0;
  const held = shapeOf(s, s.selected);
  const its = held && (isLabel(held) ? null : held.set);
  if (its !== undefined && waits(its)) return its;
  const offered = s.content.sets.find(
    (x) => x.kind === "proposals" && !s.out.includes(x.id) && layerShown(s, x) && waits(x.id),
  );
  if (offered) return offered.id;
  return waits(null) ? null : undefined;
}

export function acceptAll(): void {
  const s = get();
  const set = setInHand(s);
  if (set === undefined) return;
  const ruled = { ...act(), decision: "accepted" as const };
  change((shapes) =>
    shapes.map((x) => (x.set === set && !settled(x, s.content.person) ? { ...x, ruled } : x)),
  );
}

/** A shape as the person left it: its change is their ruling, and what it changes, once it is a
 *  label, is told to whatever rests on it. */
function corrected(x: Shape, to: Partial<Shape>): Shape {
  const now = act();
  return { ...x, ...to, ruled: { ...now, decision: "accepted" }, changed: isLabel(x) ? now : null };
}

/** Give a value to the shape in hand, or to the next drawn when none is. */
export function setValue(value: string | null): void {
  const s = get();
  const shape = shapeOf(s, s.selected);
  if (!shape) set({ next: { ...s.next, value } });
  else if (shape.value !== value) changeShape(shape.id, (x) => corrected(x, { value }));
  else if (!settled(shape, s.content.person)) changeShape(shape.id, (x) => corrected(x, {}));
}

export function setFlag(note: string | null): void {
  const id = get().selected;
  set({ flagging: false });
  if (id) changeShape(id, (x) => ({ ...x, flag: note }));
}

/** Delete a label. One that came in a set goes back to it, rejected. */
export function removeShape(id: string): void {
  const { photoId } = get();
  const ruled = { ...act(), decision: "rejected" as const };
  change((shapes) =>
    shapes.flatMap((x) => (x.id !== id ? [x] : x.set === null ? [] : [{ ...x, ruled }])),
  );
  set({ selected: null });
  if (photoId) look(ref("photo", photoId));
}

let drawn = 0;
/** Add a shape the person drew, with the subject and value in hand. */
export function addDrawn(geometry: Pick<Shape, "box" | "polygon">): void {
  const s = get();
  const label: Shape = {
    ...geometry,
    id: `drawn/${++drawn}`,
    subject: s.next.subject,
    value: s.next.value,
    set: null,
    drawn: act(),
    ruled: null,
    changed: null,
    flag: null,
  };
  change((shapes) => {
    const at = shapes.findIndex((x) => x.set !== null);
    return at < 0 ? [...shapes, label] : [...shapes.slice(0, at), label, ...shapes.slice(at)];
  });
}

/** Give a shape a new outline, which accepts one that was proposed. */
export function reshape(id: string, geometry: Pick<Shape, "box" | "polygon">): void {
  changeShape(id, (x) => corrected(x, geometry));
}

/** Part a polygon in two, the first of which stays the shape it was. */
export function partInTwo(id: string, [one, two]: [Shape["polygon"], Shape["polygon"]]): void {
  change((shapes) =>
    shapes.flatMap((x) =>
      x.id === id
        ? [
            corrected(x, { polygon: one }),
            { ...x, id: `drawn/${++drawn}`, polygon: two, set: null, drawn: act(), ruled: null },
          ]
        : [x],
    ),
  );
}

/* Layers */

/** Say which layers are off. An item in hand that this hides is let go. */
export function turnOff(off: State["off"]): void {
  const before = get().off;
  set({ off });
  const s = get();
  const held = shapeOf(s, s.selected);
  if (held && layerKeys(s, held).some((key) => off[key] && !before[key])) select(null);
}

export function toggleLayer(key: string): void {
  const { [key]: was, ...rest } = get().off;
  turnOff(was ? rest : { ...rest, [key]: true });
}

export function takeOut(set_: string): void {
  set({ out: [...get().out, set_] });
  const held = shapeOf(get(), get().selected);
  if (held?.set === set_ && !isLabel(held)) select(null);
}

/** List a set in the layers again, and turn it on unless `on` says not to. */
export function bringIn(set_: string, on = true): void {
  const { [set_]: was, ...rest } = get().off;
  const off = was && !on ? { ...rest, [set_]: was } : rest;
  set({ out: get().out.filter((x) => x !== set_), off });
}

export function setColor(key: string, color: string): void {
  set({ colors: { ...get().colors, [key]: color } });
}

/* The switches, the runs and the conversation */

export function switchTo(part: Partial<Address>): void {
  const address = { ...get().address, ...part };
  writeAddress(address);
  set({ address });
}

/** Start a run on the photos of some dates, with the decisions it was started from. */
export function startRun(
  dates: string[],
  decisions: Pick<Decision, "name" | "value" | "measured">[],
): Run {
  const s = get();
  const { content } = s;
  const n = content.runs.length + 1;
  const photos = photosOfDates(content, dates);
  const sides = drawSides(photos, content.person);
  const started = act();
  const run: Run = {
    id: `run-${n}`,
    name: `Run ${n}`,
    started,
    ended: null,
    sides,
    labels: photos
      .filter((p) => sides[p.id] !== "held")
      .flatMap((p) => p.shapes.filter((x) => isLabel(x) && settled(x, content.person)))
      .map((x) => x.id),
    rounds: [],
    cleared: null,
  };
  const of = ref("run", run.id);
  set({
    content: {
      ...content,
      runs: [...content.runs, run],
      decisions: [
        ...content.decisions,
        ...decisions.map((d, i) => ({ ...d, id: `${run.id}/${i + 1}`, of, made: started })),
      ],
    },
    form: null,
  });
  look(of);
  return run;
}

/** End a live run, or take one that failed off the list. */
export function changeRun(id: string, to: Partial<Run>): void {
  const { content } = get();
  set({
    content: { ...content, runs: content.runs.map((r) => (r.id === id ? { ...r, ...to } : r)) },
  });
}

export function dismiss(id: string): void {
  set({ dismissed: [...get().dismissed, id] });
}
