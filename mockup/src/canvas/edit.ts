import { act } from "../app/act";
import { ofKinds, queueKinds } from "../app/filter";
import { go, turn, useApp, ask } from "../app/store";
import { answersOn, askedOf, boxedImages, index, labelingOn, owedBy, type Capture, type Edited, type Flag, type Image, imageAt, imageId, isOpen, personName, type Item, type Labeling, openFlag, type Point, type Program, queueOf, ref, type Ruling, type Shape, type Subject, subjectName, wholeValue, drewAlike, isApart, shapesOn, type Drawn } from "../program";
import { areaOf, around, type At, cutBy } from "./geometry";
import { type Front, front, heldTo, openWaiting, paint, pickTool } from "./view";

/** What a person's hand changes on an image. Each is one change, written over the image's own labels. */

const labelsOf = (f: Front): Shape[] => f.layers.find((l) => l.kind === "labels")?.shapes ?? [];
/** A ruling by the person at work, today. */
const ruling = (what: Ruling["what"], p: Program): Ruling => ({ what, by: p.me ?? "", on: p.today });
let made = 0;
/** A new id for a shape drawn on the image in hand. */
const newId = (f: Front): string => `n-${f.image.id}-${f.s.id}-${(made += 1)}`;

/** Whether a labeling is the one of the image in hand: of its capture and subject, and the one that holds the image where one does. */
const isFor = (l: Labeling, f: Front): boolean => { if (l.capture !== f.c.id || l.subject !== f.s.id) return false; const own = labelingOn(f.p, f.image.id, f.s.id); return !own || own.id === l.id; };
/** The labelings with an image among them, and today's version of the one it is in. */
function holding(p: Program, c: Capture, image: Image, s: Subject, shape: Drawn, reviewed = false): Labeling[] {
  const by = p.me ?? "";
  const whole = shape === "whole image";
  const own = p.labelings.find((l) => l.subject === s.id && l.capture === c.id);
  if (!own) return [...p.labelings, { id: `l-${s.id}-${c.id}`, subject: s.id, capture: c.id, shape, images: [image.i], completed: whole ? 1 : 0, by, on: p.today, byAgent: [], versions: [{ n: 1, by, on: p.today, changed: 0 }], seconds: whole ? 6 : 95, strange: 0 }];
  const last = own.versions[own.versions.length - 1];
  const today = last.on === p.today && last.by === by;
  const was = () => own.images.map((i): [string, Edited | undefined] => { const key = `${imageId(c.id, i)}/${s.id}`; return [key, p.edited.get(key)]; });
  const versions = today ? own.versions.map((v) => (v === last && v.n > 1 ? { ...v, changed: v.changed + 1 } : v)) : [...own.versions, { n: last.n + 1, by, on: p.today, changed: 1, was: was() }];
  const isNew = !own.images.includes(image.i);
  const images = !isNew ? own.images : whole ? [...own.images.slice(0, own.completed), image.i, ...own.images.slice(own.completed)] : [...own.images, image.i];
  const byAgent = reviewed ? own.byAgent.filter((i) => i !== image.i) : own.byAgent;
  return p.labelings.map((l) => (l === own ? { ...l, versions, images, byAgent, completed: whole && isNew ? l.completed + 1 : l.completed } : l));
}
/** The program's parts with an image's labels, rulings or whole value written over. */
function over(f: Front, more: Edited): Partial<Program> {
  const { p, c, image, s } = f;
  if (more.labels && askedOf(p, image, s)) return { labelings: p.labelings.map((l) => (isFor(l, f) && l.asked ? { ...l, asked: { ...l.asked, drew: { ...l.asked.drew, [image.i]: more.labels as Shape[] } } } : l)) };
  const key = `${image.id}/${s.id}`;
  const was = p.edited.get(key);
  const edited = new Map(p.edited).set(key, { ...was, ...more, ruled: more.ruled || was?.ruled ? { ...was?.ruled, ...more.ruled } : undefined });
  return { edited, ...(more.labels || more.whole !== undefined ? { labelings: holding(p, c, image, s, f.shape, !(more.labels ?? []).some((x) => x.by === "agent" && !x.review)) } : {}) };
}
/** Write a change to the labels of the image in hand, kept as one step of History with the changes after it on that image. */
const change = (f: Front, what: string, more: Edited): void => act((n) => (n === 1 ? what : `Changed ${n} labels on`), ref("image", f.image.id), () => over(f, more), `labels ${f.image.id}`);

/** Whether most of a polygon lies inside a box, so that it is drawn on that box. */
const inBox = ([x, y, w, h]: [number, number, number, number], all: Point[]): boolean => all.length > 2 && all.filter(([a, b]) => a >= x && a <= x + w && b >= y && b <= y + h).length >= all.length * 0.7;
/** Put new shapes on the image with the value the next one gets, and take the last in hand. */
export function draw(...at: At[]): void {
  const f = front();
  if (!f || f.image.note.labels === "not loaded") return;
  const { p, s } = f;
  const box = at.length === 1 && at[0].polygon ? labelsOf(f).find((x) => x.at.box && inBox(x.at.box, at[0].polygon ?? [])) : undefined;
  if (box) {
    act("Replaced a box with a polygon on", ref("image", f.image.id), (q) => {
      const more = over(f, { labels: labelsOf(f).map((x) => (x === box ? { ...x, at: { polygon: at[0].polygon, points: x.at.points }, ...touched(q, x) } : x)) });
      const l = labelingOn(q, f.image.id, s.id);
      return { ...more, labelings: (more.labelings ?? q.labelings).map((x) => (x.id === l?.id ? { ...x, versions: [...x.versions, { n: x.versions.length + 1, by: q.me ?? "", on: q.today, changed: 1 }] } : x)) };
    });
    turn({ at: box.id }, true);
    return;
  }
  const value = s.values.length ? (useApp.getState().canvas.next[s.id] ?? s.values[0].id) : null;
  const shapes = at.map((x): Shape => ({ id: newId(f), subject: s.id, value, at: x, layer: "labels", by: p.me ?? "", on: p.today, sure: null, review: null }));
  change(f, "Added a label on", { labels: [...labelsOf(f), ...shapes] });
  turn({ at: shapes[shapes.length - 1].id }, true);
}
/** A label's box with the polygon proposed inside it in its place: the same label, with its class. */
const turned = (p: Program, labels: Shape[], offered: Shape[]): Shape[] => labels.map((x) => { const y = offered.find((z) => z.replaces === x.id); return y ? { ...x, at: { polygon: y.at.polygon }, review: ruling("Accepted", p), ...touched(p, x) } : x; });
/** The item whose keypoints are being marked: the last one a person began on this image and has not given every keypoint. */
export const openItem = (f: Front): Shape | undefined => { const n = f.s.points?.length ?? 0; return labelsOf(f).filter((x) => x.at.points && x.at.points.length < n).pop(); };
/** Give the item being marked its next keypoint, or begin the next item with its first. Each is one change, so Undo takes them back one at a time. */
function nextKeypoint(f: Front, at: Point | null, occluded: boolean): void {
  const names = f.s.points ?? [];
  const open = openItem(f);
  const one = { name: names[open?.at.points?.length ?? 0], at, ...(occluded ? { occluded: true } : {}) };
  const what = at === null ? `Skipped the ${one.name.toLowerCase()} keypoint on` : occluded ? `Marked the ${one.name.toLowerCase()} occluded on` : `Added the ${one.name.toLowerCase()} keypoint on`;
  const id = open?.id ?? newId(f);
  const value = f.s.values.length ? (useApp.getState().canvas.next[f.s.id] ?? f.s.values[0].id) : null;
  act(what, ref("image", f.image.id), (p) => over(f, { labels: open ? labelsOf(f).map((x) => (x === open ? { ...x, at: { ...x.at, points: [...(x.at.points ?? []), one] } } : x)) : [...labelsOf(f), { id, subject: f.s.id, value, at: { points: [one] }, layer: "labels", by: p.me ?? "", on: p.today, sure: null, review: null }] }));
  if (occluded) useApp.setState((s) => ({ canvas: { ...s.canvas, occluded: false } }));
  turn({ at: id }, true);
}
/** Put the next keypoint of the item in hand at a place, occluded where that is switched on. */
export const markKeypoint = (q: Point): void => { const f = front(); if (f?.s.points) nextKeypoint(f, q, !!useApp.getState().canvas.occluded); };
/** Skip the next keypoint of the item in hand. */
export const skipKeypoint = (): void => { const f = front(); if (f?.s.points) nextKeypoint(f, null, false); };
/** Switch whether the next keypoint is marked occluded. */
export const toggleOccluded = (): void => useApp.setState((s) => ({ canvas: { ...s.canvas, occluded: !s.canvas.occluded } }));
/** A proposal or a prediction as the label it becomes. */
const taken = (p: Program, x: Shape, more: Partial<Shape> = {}): Shape => ({ ...x, layer: "labels", review: ruling("Accepted", p), ...more });

/** Who changed a shape that someone else made. */
const touched = (p: Program, x: Shape): Partial<Shape> => (x.by === p.me && !x.edited ? {} : { edited: { by: p.me ?? "", on: p.today } });

/** The next item nobody has ruled on, after one, in its own layer first. */
function after(f: Front, from: Item): string {
  const held = heldTo(f, useApp.getState().canvas.only).filter((y) => isOpen(y) && y.x.id !== from.x.id);
  return (held.find((y) => y.layer.id === from.layer.id && y.n > from.n) ?? held.find((y) => y.layer.id === from.layer.id) ?? held.find((y) => y.n > from.n) ?? held[0])?.x.id ?? from.x.id;
}
/** Take an item of the image in hand into hand, where it is still on the image. */
const goOn = (to: string): void => { if (front()?.items.some((y) => y.x.id === to)) turn({ at: to }, true); };
/** Write a shape's new place or value, taking it into the labels where it is not one yet. */
export function reshape(id: string, more: Partial<Pick<Shape, "at" | "value" | "plant">>): void {
  const f = front();
  const item = f?.items.find((y) => y.x.id === id);
  if (!f || !item) return;
  const { p } = f;
  const own = item.layer.kind === "labels";
  const onward = isOpen(item) && more.value !== undefined ? after(f, item) : null;
  const mark = touched(p, item.x);
  const next: Shape = own ? { ...item.x, ...more, ...mark, review: item.x.by === "agent" ? (item.x.review ?? ruling("Accepted", p)) : item.x.review } : taken(p, item.x, { ...more, ...mark });
  change(f, more.at || more.plant ? "Changed a label on" : "Changed a value on", { labels: own ? labelsOf(f).map((x) => (x.id === id ? next : x)) : [...labelsOf(f), next], ...(own ? {} : { ruled: { [id]: ruling("Accepted", p) } }) });
  paint({ editing: null });
  if (onward) goOn(onward);
}
/** Give a value by its key: to the whole image, or to the shapes in hand. The next shape drawn gets it too. */
export function setValue(value: string): void {
  const f = front();
  if (!f) return;
  const { canvas } = useApp.getState();
  if (f.whole) { rate(value); return; }
  paint({ next: { ...canvas.next, [f.s.id]: value } });
  if (!f.item) return;
  if (canvas.also.length) {
    const ids = new Set([f.item.x.id, ...canvas.also]);
    change(f, "Changed values on", { labels: labelsOf(f).map((x) => (ids.has(x.id) ? { ...x, value, edited: { by: f.p.me ?? "", on: f.p.today } } : x)) });
    return;
  }
  if (f.item.x.value === value && f.item.layer.kind === "labels" && !isOpen(f.item)) return;
  reshape(f.item.x.id, { value });
}

/** An image of a labeling that two people differ on leaves those that wait, once it has one answer. */
function settled(all: Labeling[], f: Front): Labeling[] {
  return all.map((l) => {
    const at = isFor(l, f) ? l.images.indexOf(f.image.i) : -1;
    if (at < 0 || !l.second?.open || at >= l.second.open) return l;
    const images = [...l.images];
    const last = l.second.open - 1;
    [images[at], images[last]] = [images[last], images[at]];
    return { ...l, images, second: { ...l.second, open: last } };
  });
}
/** Go on to the next image that two people differ on, where there is one. */
function nextDiffering(f: Front): void {
  const l = useApp.getState().program.labelings.find((x) => x.capture === f.c.id && x.subject === f.s.id);
  const left = l ? l.images.slice(0, l.second?.open ?? 0).sort((a, b) => a - b) : [];
  const next = left.find((i) => i > f.image.i) ?? left[0];
  const { by, find } = useApp.getState().here;
  if (next !== undefined) go({ page: "annotate/image", of: imageId(f.c.id, next), subject: f.s.id, by, find });
  else if (by === "queue") go({ page: "annotate/queue" });
}
/** Give one's own answer on an image someone else rated. With the last of them the two are laid side by side, those that differ first. */
function answer(f: Front, value: string): void {
  act((n) => (n === 1 ? `Labeled ${f.s.values.find((v) => v.id === value)?.name}:` : `Labeled ${n} images, the last one`), ref("image", f.image.id), (p) => ({ labelings: p.labelings.map((l) => (isFor(l, f) && l.asked ? beside(p, f, l, { ...l.asked, said: { ...l.asked.said, [f.image.i]: value } }) : l)) }), `whole ${f.s.id}`);
  toNextAsked(f);
}
/** Whether the second person answered an image of an asked labeling. */
const answered = (asked: NonNullable<Labeling["asked"]>, i: number): boolean => !!asked.said?.[i] || !!asked.done?.includes(i);
/** A labeling with what a second person gave so far. With the last of their images the two are laid side by side, those that differ first. */
function beside(p: Program, f: Front, l: Labeling, asked: NonNullable<Labeling["asked"]>): Labeling {
  const own = l.images.slice(0, asked.images);
  if (own.some((i) => !answered(asked, i))) return { ...l, asked };
  /** The first person's labels, which the second one is not shown. */
  const first = { ...p, labelings: p.labelings.map((x) => (x.id === l.id ? { ...x, asked: undefined } : x)) };
  const apart = own.filter((i) => { const image = imageAt(p, f.c, i); return f.whole ? f.s.values[wholeValue(first, f.c, image, f.s, null)]?.id !== asked.said?.[i] : !drewAlike(shapesOn(first, f.c, image, f.s).labels, asked.drew?.[i] ?? []); });
  return { ...l, images: [...apart, ...l.images.filter((i) => !apart.includes(i))], asked: undefined, second: { by: asked.by, images: own.length, differ: apart.length, open: apart.length, said: asked.said, drew: asked.drew } };
}
/** Go on to the next image a person was asked to label by themselves. */
function toNextAsked(f: Front): void {
  const l = useApp.getState().program.labelings.find((x) => isFor(x, f));
  const asked = l?.asked;
  const left = asked ? l.images.slice(0, asked.images).filter((i) => !answered(asked, i)).sort((a, b) => a - b) : [];
  const next = left.find((i) => i > f.image.i) ?? left[0];
  const { by, find } = useApp.getState().here;
  if (next !== undefined) go({ page: "annotate/image", of: imageId(f.c.id, next), subject: f.s.id, by, find });
  else if (by === "queue") go({ page: "annotate/queue" });
}
/** Name or rate the whole image, which completes it. */
export function rate(value: string, ruled?: Edited["ruled"]): void {
  const f = front();
  if (!f) return;
  if (askedOf(f.p, f.image, f.s)) { answer(f, value); return; }
  const settling = f.p.labelings.some((l) => answersFor(l, f));
  if (!ruled && !settling && isCompleted(f) && f.items.some((y) => y.layer.kind === "labels" && y.x.value === value && !isOpen(y))) return;
  const was = isCompleted(f);
  act((n) => (n === 1 ? `Labeled ${f.s.values.find((v) => v.id === value)?.name}:` : `Labeled ${n} images, the last one`), ref("image", f.image.id), (p) => {
    const more = over(f, { whole: value, ruled });
    return { ...more, labelings: settled(more.labelings ?? p.labelings, f) };
  }, `whole ${f.s.id}`);
  if (settling) { nextDiffering(f); return; }
  const now = front();
  if (!was && now && isCompleted(now)) moveOn(now);
}
/** Whether a labeling of the image in hand holds two people's answers that differ on it. */
const answersFor = (l: Labeling, f: Front): boolean => isFor(l, f) && isApart(l, f.image.i);
/** Settle an image on one of two people's answers, or every image they still differ on. */
export function settle(by: "first" | "second", all: boolean): void {
  const f = front();
  const l = f && f.p.labelings.find((x) => x.capture === f.c.id && x.subject === f.s.id && x.images.includes(f.image.i));
  if (!f || !l?.second) return;
  const ids = all ? l.images.slice(0, l.second.open) : [f.image.i];
  act(all ? `Used the answer of ${personName(f.p, by === "first" ? l.by : l.second.by)} for ${ids.length} images of` : `Used the answer of ${personName(f.p, by === "first" ? l.by : l.second.by)} on`, all ? ref("labeling", l.id) : ref("image", f.image.id), (p) => {
    const edited = new Map(p.edited);
    for (const i of ids) { const key = `${imageId(f.c.id, i)}/${f.s.id}`; const pair = answersOn(p, l, i); if (pair) edited.set(key, { ...edited.get(key), whole: pair[by === "first" ? 0 : 1] }); else if (by === "second") edited.set(key, { ...edited.get(key), labels: l.second?.drew?.[i] ?? [] }); }
    return { edited, labelings: all ? p.labelings.map((x) => (x.id === l.id ? { ...x, second: x.second && { ...x.second, open: 0 } } : x)) : settled(p.labelings, f) };
  });
  nextDiffering(f);
}

/** Take the item in hand into the labels as it is. */
export function accept(): void {
  const f = front();
  if (!f?.item) return;
  const { p, item } = f;
  if (f.whole) { if (item.x.value) rate(item.x.value, { [item.x.id]: ruling("Accepted", p) }); return; }
  const own = item.layer.kind === "labels";
  const to = after(f, item);
  change(f, "Accepted a label on", own ? { labels: labelsOf(f).map((x) => (x.id === item.x.id ? { ...x, review: ruling("Accepted", p) } : x)) } : { labels: item.x.replaces ? turned(p, labelsOf(f), [item.x]) : [...labelsOf(f), taken(p, item.x)], ruled: { [item.x.id]: ruling("Accepted", p) } });
  goOn(to);
}
/** Turn the item in hand down. A label the agent wrote goes; a proposal or a prediction stays as rejected. */
export function reject(): void {
  const f = front();
  if (!f?.item) return;
  const { p, item } = f;
  const to = after(f, item);
  change(f, "Rejected a label on", item.layer.kind === "labels" ? { labels: labelsOf(f).filter((x) => x.id !== item.x.id) } : { ruled: { [item.x.id]: ruling("Rejected", p) } });
  goOn(to);
}
/** The layer that Accept all acts on: the one the item in hand is in, or the first with something nobody has ruled on. */
export function nextLayer(f: Front | null): { id: string; name: string; open: Item[] } | null {
  if (!f) return null;
  const open = f.items.filter(isOpen);
  const of = (f.item && isOpen(f.item) ? f.item : open[0])?.layer;
  if (!of) return null;
  return { id: of.id, open: open.filter((y) => y.layer.id === of.id), name: of.kind === "labels" ? "Agent labels" : of.model ? `Model ${of.model.n}'s predictions` : "Agent proposals" };
}
/** Accept every proposal or prediction of the next layer on the image in hand. */
export function acceptAll(): void {
  const f = front();
  const layer = nextLayer(f);
  if (!f || !layer) return;
  const ids = new Set(layer.open.map((y) => y.x.id));
  const own = layer.id === "labels";
  act(`Accepted ${ids.size} of ${layer.name} on`, ref("image", f.image.id), (p) => over(f, own ? { labels: labelsOf(f).map((x) => (ids.has(x.id) ? { ...x, review: ruling("Accepted", p) } : x)) } : { labels: [...turned(p, labelsOf(f), layer.open.map((y) => y.x)), ...layer.open.filter((y) => !y.x.replaces).map((y) => taken(p, y.x))], ruled: Object.fromEntries([...ids].map((id) => [id, ruling("Accepted", p)])) }));
}
/** Accept every polygon a set of proposals made inside boxes, on all its images at once. Each takes the place of its box, and the labeling gains a version. */
export function acceptInBoxes(id: string): void {
  const { program } = useApp.getState();
  const q = program.proposals.find((x) => x.id === id);
  const c = q && index(program).capture.get(q.capture);
  const s = q && index(program).subject.get(q.subject);
  if (!q || !c || !s) return;
  act("Accepted the polygons of", ref("proposals", id), (p) => {
    const edited = new Map(p.edited);
    let n = 0;
    for (const i of q.images) {
      const image = imageAt(p, c, i);
      const on = shapesOn(p, c, image, s);
      const offered = on.proposals.find((x) => x.id === id)?.shapes ?? [];
      if (!offered.length) continue;
      n += offered.length;
      const key = `${image.id}/${s.id}`;
      const was = edited.get(key);
      edited.set(key, { ...was, labels: turned(p, on.labels, offered), ruled: { ...was?.ruled, ...Object.fromEntries(offered.map((x) => [x.id, ruling("Accepted", p)])) } });
    }
    const l = p.labelings.find((x) => x.capture === q.capture && x.subject === q.subject && x.shape === "box");
    return { edited, labelings: l ? p.labelings.map((x) => (x === l ? { ...x, versions: [...x.versions, { n: x.versions.length + 1, by: p.me ?? "", on: p.today, changed: n }] } : x)) : p.labelings };
  });
}
/** Propose a polygon inside each box of a subject that is still a box: on the image in hand, or on every image that holds one. */
export function makePolygons(subject: string, on?: { capture: string; images: number[] }): string | null {
  const { program } = useApp.getState();
  const all = on ? [on] : boxedImages(program, subject);
  if (!all.length) return null;
  const first = `q${program.proposals.length + 1}`;
  act("Made polygons in the boxes of", on ? ref("image", imageId(on.capture, on.images[0])) : ref("subject", subject), (p) => ({
    proposals: [...p.proposals, ...all.map((x, k) => ({ id: `q${p.proposals.length + 1 + k}`, subject, capture: x.capture, images: x.images, by: "sam", on: p.today, inBoxes: true }))],
  }));
  return first;
}
/** The labels that are picked: the item in hand where it is one, and those picked beside it. */
export const picked = (f: Front | null): Shape[] => { const { also } = useApp.getState().canvas; return f ? labelsOf(f).filter((x) => x.id === f.item?.x.id || also.includes(x.id)) : []; };
/** Remove the items picked on the image in hand. */
export function remove(): void {
  const f = front();
  const gone = new Set(picked(f).map((x) => x.id));
  if (!f || !gone.size) return;
  change(f, gone.size > 1 ? `Deleted ${gone.size} labels on` : "Deleted a label on", { labels: labelsOf(f).filter((x) => !gone.has(x.id)) });
  paint({ also: [] });
  turn({ at: undefined }, true);
}
/** One box round the boxes that are picked, with the value of the one in hand. */
export function merge(): void {
  const f = front();
  const all = picked(f);
  if (!f?.item || all.length < 2) return;
  const ids = new Set(all.map((x) => x.id));
  const one: Shape = { ...f.item.x, id: newId(f), at: { box: around(all.map((x) => x.at)) }, by: f.p.me ?? "", on: f.p.today, review: null, edited: undefined };
  change(f, `Merged ${all.length} boxes on`, { labels: [...labelsOf(f).filter((x) => !ids.has(x.id)), one] });
  paint({ also: [] });
  turn({ at: one.id }, true);
}
/** Cut the polygon in hand in two, both with its value. Returns false where the line does not go across it. */
export function cut(a: Point, b: Point): boolean {
  const f = front();
  const x = f?.item?.x;
  const parts = x?.at.polygon && cutBy(x.at.polygon, a, b);
  if (!f || !x || !parts) return false;
  const [one, two] = parts.sort((m, n) => areaOf({ polygon: n }) - areaOf({ polygon: m }));
  const base: Shape = f.item?.layer.kind === "labels" ? { ...x, ...touched(f.p, x) } : { ...taken(f.p, x), ...touched(f.p, x) };
  change(f, "Cut", { labels: [...labelsOf(f).filter((y) => y.id !== x.id), { ...base, at: { polygon: one } }, { ...base, id: newId(f), at: { polygon: two } }], ...(f.item?.layer.kind === "labels" ? {} : { ruled: { [x.id]: ruling("Accepted", f.p) } }) });
  return true;
}

/** Whether an image was said to be done, with nothing of the agent's left to review. */
export function isCompleted({ p, c, image, s }: Front): boolean {
  const l = labelingOn(p, image.id, s.id) ?? p.labelings.find((x) => x.capture === c.id && x.subject === s.id);
  const at = l ? l.images.indexOf(image.i) : -1;
  return !!l && at >= 0 && at < l.completed && !l.byAgent.includes(image.i);
}
/** Whether the image on the canvas stands completed, with nothing on it left to decide. */
export const completedNow = (): boolean => { const f = front(); return !!f && isCompleted(f) && !unruled(f).length; };
/** What the agent offers or wrote on an image and nobody has ruled on. A model's predictions are no offer: they stay whether or not the image is done. */
export const unruled = (f: Front): Item[] => f.items.filter((y) => isOpen(y) && (y.layer.kind === "labels" || y.layer.kind === "proposals"));
/** Say the image is done and go on to the next one that is not. Where something still waits for a person it asks once what becomes of all of it. */
export function complete(all?: Ruling["what"]): void {
  const f = front();
  if (!f) return;
  if (askedOf(f.p, f.image, f.s)) {
    act((n) => (n === 1 ? "Completed" : `Completed ${n} images, the last one`), ref("image", f.image.id), (p) => ({ labelings: p.labelings.map((l) => (isFor(l, f) && l.asked ? beside(p, f, l, { ...l.asked, done: [...new Set([...(l.asked.done ?? []), f.image.i])] }) : l)) }), `completed ${f.s.id}`);
    toNextAsked(f);
    return;
  }
  const waits = isCompleted(f) ? [] : unruled(f);
  if (f.whole && waits.length && all === "Accepted") { rate(waits[0].x.value ?? "", { [waits[0].x.id]: ruling("Accepted", f.p) }); return; }
  if (waits.length && !all) { ask("Complete", [ref("image", f.image.id)]); return; }
  const settling = f.p.labelings.some((l) => answersFor(l, f));
  const { p, c, image, s } = f;
  const l = labelingOn(p, image.id, s.id) ?? p.labelings.find((x) => x.capture === c.id && x.subject === s.id);
  const at = l ? l.images.indexOf(image.i) : -1;
  if (!isCompleted(f) || settling) act((n) => (n === 1 ? "Completed" : `Completed ${n}, the last one`), ref("image", image.id), () => {
    const offered = waits.filter((y) => y.layer.kind === "proposals");
    const kept = labelsOf(f).flatMap((x) => (!waits.some((y) => y.x.id === x.id) ? [x] : all === "Accepted" ? [{ ...x, review: ruling("Accepted", p) }] : []));
    const more = at < 0 || waits.length ? over(f, { labels: [...kept, ...(all === "Accepted" ? offered.map((y) => taken(p, y.x)) : [])], ...(offered.length ? { ruled: Object.fromEntries(offered.map((y) => [y.x.id, ruling(all ?? "Rejected", p)])) } : {}) }) : {};
    const labelings = settled(more.labelings ?? p.labelings, f).map((x) => { if (!isFor(x, f) || (l && at >= 0 && at < l.completed)) return x; const images = x.images.filter((i) => i !== image.i); images.splice(x.completed, 0, image.i); return { ...x, images, completed: x.completed + 1 }; });
    return { ...more, labelings };
  }, `completed ${s.id}`);
  if (settling) { nextDiffering(f); return; }
  moveOn(f);
}

/** After an image is completed, go to the next that waits: in the review queue the next of the queue, else the next image of its labeling not completed. */
function moveOn(f: Front): void {
  const { p, c, image, s } = f;
  const l = labelingOn(p, image.id, s.id) ?? p.labelings.find((x) => x.capture === c.id && x.subject === s.id);
  const { here, program } = useApp.getState();
  if (here.by === "queue") {
    const kinds = queueKinds(here);
    const all = queueOf(program).filter((x) => ofKinds(kinds, x));
    const was = queueOf(p).filter((x) => ofKinds(kinds, x));
    const from = was.findIndex((x) => x.image === image.id && x.subject === s.id);
    const onward = [...was.slice(from + 1), ...was.slice(0, Math.max(0, from))].find((x) => all.some((y) => y.image === x.image && y.subject === x.subject));
    if (onward) openWaiting(onward, kinds); else go({ page: "annotate/queue", filter: kinds.map((x) => `kind:${x}`) });
    return;
  }
  const left = l ? owedBy(p, l).filter((i) => i !== image.i) : [];
  const next = left.find((i) => i > image.i) ?? left[0] ?? (image.i + 1 < c.count ? image.i + 1 : undefined);
  if (next !== undefined) go({ page: "annotate/image", of: imageId(c.id, next), subject: s.id });
}

/** Flag the item in hand, or the image where there is none, and wait for the question. */
export function flag(): void {
  const f = front();
  if (!f) return;
  const one: Flag = { id: `g${f.p.flags.length + 1}`, image: f.image.id, subject: f.s.id, shape: f.item?.x.id ?? null, text: "", by: f.p.me ?? "", on: f.p.today };
  act(f.item ? `Flagged item ${f.item.n} on` : "Flagged", ref("image", f.image.id), (p) => ({ flags: [one, ...p.flags] }));
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-flag="${one.id}"]`)?.focus());
}
/** The flag on the item in hand, or on the image where there is none. */
export const flagHere = (f: Front | null): Flag | undefined => (f ? (f.item ? openFlag(f.p, f.item.x.id) : f.p.flags.find((x) => x.image === f.image.id && !x.shape && !x.resolved)) : undefined);
/** Resolve the flag in hand, or the first open one on the image in hand. */
export function resolveFlag(): void {
  const f = front();
  const one = flagHere(f) ?? f?.p.flags.find((x) => x.image === f.image.id && !x.resolved);
  if (f && one) act("Resolved a flag on", ref("image", f.image.id), (p) => ({ flags: p.flags.map((x) => (x.id === one.id ? { ...x, resolved: { by: p.me ?? "", on: p.today } } : x)) }));
}
/** Change the words of a flag. */
export const sayFlag = (id: string, text: string): void => act("Edited a flag on", ref("image", front()?.image.id ?? ""), (p) => ({ flags: p.flags.map((x) => (x.id === id ? { ...x, text } : x)) }), `flag ${id}`);

/** How many millimeters a line on the image is, which gives every size read off it. */
export function setScale(a: Point, b: Point, mm: number): void {
  const f = front();
  if (!f) return;
  const perMm = Math.hypot(a[0] - b[0], a[1] - b[1]) / mm;
  act("Set the scale of", ref("image", f.image.id), (p) => ({ notes: new Map(p.notes).set(f.image.id, { ...p.notes.get(f.image.id), scale: undefined, perMm }) }));
  pickTool("Select");
}
/** Where the ground of one plant ends and the next one's begins on an image of several. */
export const setAreas = (image: string, cuts: number[]): void => act("Changed the plant positions on", ref("image", image), (p) => ({ notes: new Map(p.notes).set(image, { ...p.notes.get(image), cuts }) }), `areas ${image}`);
/** Change the color of a value of a subject, or of the subject where no value is given. */
export const setColor = (subject: string, value: string | null, color: string): void =>
  act("Changed a color of", ref("subject", subject), (p) => ({ subjects: p.subjects.map((s) => (s.id !== subject ? s : value ? { ...s, values: s.values.map((v) => (v.id === value ? { ...v, color } : v)) } : { ...s, color })) }), `color ${subject} ${value}`);
/** Offer what images show of a subject and nobody has labeled. */
export function propose(subject: string, on: { capture: string; images: number[] }[]): void {
  const n = on.reduce((k, x) => k + x.images.length, 0);
  act(`Auto-labeled ${subjectName(useApp.getState().program, subject).toLowerCase()} on ${n === 1 ? "an image" : `${n.toLocaleString("en-US")} images`} of`, ref("capture", on[0].capture), (p) => ({
    proposals: [...p.proposals, ...on.map((x, i) => ({ id: `q${p.proposals.length + 1 + i}`, subject, capture: x.capture, images: x.images, by: "agent", on: p.today, fresh: true }))],
  }));
}
