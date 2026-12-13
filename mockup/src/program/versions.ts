import { imageAt, imageId, whereOf } from "./images";
import { index } from "./look-up";
import { changed } from "./memo";
import { noise, seedOf } from "./rand";
import { shapesOn, wholeValue } from "./shapes";
import type { Capture, Edited, Image, Labeling, Program, Shape, Subject } from "./types";

/** A labeling as it stood at an earlier version. */

export interface Changed { id: string; what: "added" | "removed" | "changed"; at: number }
/** What a version made before the program was opened here changed, on which images. */
export function changesOf(l: Labeling, n: number): Changed[] {
  const v = l.versions.find((x) => x.n === n);
  if (v?.was) return [];
  return [...l.images].sort((a, b) => noise(a, n, 5) - noise(b, n, 5)).slice(0, v?.changed ?? 0).map((i) => { const id = imageId(l.capture, i); const dice = noise(seedOf(id), n, 6); return { id, what: dice < 0.45 ? "added" : dice < 0.7 ? "removed" : "changed", at: noise(seedOf(id), n, 7) }; });
}
/** The value after another of a subject, round its list. */
const nextValue = (s: Subject, id: string | null): string | null => (s.values.length > 1 ? s.values[(s.values.findIndex((v) => v.id === id) + 1) % s.values.length].id : id);

/** What people had on an image at a version of its labeling, as what would put it there again. */
export function editedAt(p: Program, l: Labeling, i: number, n: number): Edited {
  const c = index(p).capture.get(l.capture) as Capture;
  const s = index(p).subject.get(l.subject) as Subject;
  const image: Image = imageAt(p, c, i);
  const key = `${image.id}/${s.id}`;
  const next = l.versions.find((v) => v.n > n && v.was);
  const was = next?.was?.find(([k]) => k === key);
  const then = next ? changed(p, { edited: new Map(was?.[1] ? [[key, was[1]]] : []) }) : p;
  const later = l.versions.filter((v) => v.n > n).flatMap((v) => changesOf(l, v.n)).filter((x) => whereOf(x.id)[1] === i);
  if (l.shape === "whole image") { const on = wholeValue(then, c, image, s, null); return { whole: on < 0 ? null : later.length ? nextValue(s, s.values[on].id) : s.values[on].id }; }
  const labels = later.reduce((all: Shape[], x) => {
    const k = Math.floor(x.at * all.length);
    return x.what === "removed" ? all : all.flatMap((y, at) => (at !== k ? [y] : x.what === "added" ? [] : [{ ...y, value: nextValue(s, y.value) }]));
  }, shapesOn(then, c, image, s).labels);
  return { labels, ruled: was?.[1]?.ruled };
}
