import type { Content, Photo, Shape, ShapeSet } from "./content/types";
import { isLabel, settled } from "./content/types";
import { setOf } from "./links";
import type { Filter, State } from "./store";
import { makerOf } from "./things";

/** What the surfaces read out of the store. Nothing here holds a figure of its own. */

const openPhotoOf = (s: State): Photo | undefined =>
  s.content.photos.find((p) => p.id === s.photoId);

/** The layer row of a label: its value's, or its subject's where it has none. */
export const labelLayer = (subject: string, value: string | null) => `label/${value ?? subject}`;

/** The layer rows a shape stands under, from the nearest up to its group's. */
export function layerKeys(s: State, x: Shape): string[] {
  if (!isLabel(x)) return [x.set ?? "", setOf(s.content, x.set)?.kind ?? ""];
  return [labelLayer(x.subject, x.value), x.subject, "labels"];
}

export const layerShown = (s: State, set: ShapeSet) => !s.off[set.id] && !s.off[set.kind];

/** The sets the layers pane lists for the open photo: those on it, and any model's that was
 *  brought in, which stays listed on a photo it does not cover. */
export function listedSets(s: State): ShapeSet[] {
  const photo = openPhotoOf(s);
  if (!photo) return [];
  return s.content.sets.filter(
    (x) =>
      !s.out.includes(x.id) &&
      (x.photos.includes(photo.id) || (x.kind === "predictions" && !s.off[x.id])),
  );
}

/** Whether a shape still waits for a person's ruling. */
export const waits = (s: State, x: Shape) => !settled(x, s.content.person);

/** Every object on the open photo, whatever its layer, in the order the strip numbers them;
 *  narrowed by the filter unless `all`. */
export function items(s: State, all = false): Shape[] {
  const photo = openPhotoOf(s);
  if (!photo) return [];
  const listed = photo.shapes.filter((x) => isLabel(x) || !s.out.includes(x.set ?? ""));
  return all ? listed : listed.filter((x) => passes(s, s.filter, x));
}

export function passes(s: State, filter: Filter, x: Shape): boolean {
  switch (filter.by) {
    case "all":
      return true;
    case "undecided":
      return waits(s, x);
    case "flagged":
      return x.flag !== null;
    case "value":
      return (x.value ?? "") === filter.of;
    case "maker":
      return makerOf(s.content, x) === filter.of;
  }
}

/** The shapes the canvas draws: those of the layers that are on, and the item in hand. */
export function visibleShapes(s: State): Shape[] {
  return items(s, true).filter(
    (x) => x.id === s.selected || layerKeys(s, x).every((key) => !s.off[key]),
  );
}

export type PhotoState = "Finished" | "Started" | "Not started";

export function photoState(p: Photo): PhotoState {
  if (p.finished) return "Finished";
  return p.shapes.some(isLabel) ? "Started" : "Not started";
}

export const labelsOn = (p: Photo) => p.shapes.filter(isLabel);

/** The shapes of a set on a photo that nobody has ruled on. */
export const waitingIn = (p: Photo, set: string) =>
  p.shapes.filter((x) => x.set === set && x.ruled === null);

/** How many labels on a photo no person has made or ruled on. */
export const openLabels = (p: Photo, person: string) =>
  labelsOn(p).filter((x) => !settled(x, person)).length;

export const photosOfDates = (c: Content, dates: string[]) =>
  c.photos.filter((p) => !dates.length || dates.includes(p.date));
