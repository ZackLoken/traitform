/** The captures and images of a program, and the photographs laid on them. */
import type { Day } from "./dates";
import { FROM } from "./names";
import type { Camera, Capture, Dataset, From, Image, ImageNote, Photo, Plant, Program, Sample, Scene } from "./types";

/** A visit to photograph: one scene of some plants of an orchard on one day. */
export interface Visit {
  dataset: string; orchard: string; day: Day; scene: Scene; camera: string; by: string; match: Capture["match"];
  plants: Plant[]; each?: number; sides?: number; count?: number; from?: From; flight?: string;
}

/** The capture a visit to an orchard made. */
export const captureOf = (v: Visit, at: number): Capture => {
  const [each, sides] = [v.each ?? 1, v.sides ?? 1];
  return {
    id: `c${at + 1}`, dataset: v.dataset, orchard: v.orchard, day: v.day, camera: v.camera, from: v.from ?? FROM[v.scene], scene: v.scene,
    plants: v.plants.map((p) => p.id), each, sides, count: v.count ?? Math.ceil(v.plants.length / each) * sides, flight: v.flight, by: v.by, match: v.match,
  };
};

/** Pixels to a millimeter of an image: what a person drew, or what the scale in it says. */
export const scaleOf = (image: Image, c: Capture): number => image.note.perMm ?? ({ leaf: 14.2, fruit: 11.6, stems: 1.9 } as Partial<Record<Scene, number>>)[c.scene] ?? 9.8;
const NOTHING: ImageNote = {};
/** The id of an image of a capture. */
export const imageId = (capture: string, i: number): string => `${capture}-${i + 1}`;
/** The capture and number of an image, from its id. */
export function whereOf(id: string): [string, number] {
  const cut = id.lastIndexOf("-");
  return [id.slice(0, cut), Number(id.slice(cut + 1)) - 1];
}

/** The plants an image of a capture shows, before anyone matched it to another. From the air an image
 *  shows the dozen plants under it; on the ground it shows the next plant of the row, or the next few. */
export function plantsOn(c: Capture, i: number): string[] {
  if (c.within) return c.within[i];
  const at = c.from === "drone" ? Math.floor((i / c.count) * c.plants.length) : Math.floor(i / c.sides) * c.each;
  return c.plants.slice(at, at + c.each);
}

/** The places in a capture of the images that show a plant. */
export function shotsOf(c: Capture, plant: string, at: number): number[] {
  if (at < 0) return [];
  if (c.from !== "drone") {
    const first = Math.floor(at / c.each) * c.sides;
    return Array.from({ length: c.sides }, (_, k) => first + k).filter((i) => i < c.count);
  }
  const step = c.count / c.plants.length;
  const some: number[] = [];
  for (let i = Math.max(0, Math.floor((at - c.each) * step)); i < Math.min(c.count, Math.ceil((at + 1) * step) + 1); i += 1)
    if (plantsOn(c, i).includes(plant)) some.push(i);
  return some;
}

const PREFIX: Record<From, string> = { hand: "P", "golf cart": "R", drone: "D", lab: "B" };
/** One row of a capture: an image is made when it is asked for, never kept. */
export function imageAt(p: Program, c: Capture, i: number): Image {
  const id = imageId(c.id, i);
  const note = p.notes.get(id) ?? NOTHING;
  const shown = plantsOn(c, i);
  const plants = note.unmatched ? [] : note.plant ? [note.plant.id] : c.taken ? shown.filter(Boolean) : shown;
  const sample = p.samples.length && c.from === "lab" ? (p.samples.find((s) => s.capture === c.id && s.i === i)?.id ?? null) : null;
  const plot = c.taken ? String(c.taken[i].plot) : c.match === "file name" ? shown[0].split("-")[1] : null;
  const serial = c.within ? `Area ${i + 1}` : plot ? `${plot.padStart(3, "0")}${"ab"[i % c.sides]}` : `${PREFIX[c.from]}${String(i + 1).padStart(4, "0")}`;
  return { id, capture: c.id, i, name: c.within ? serial : `${serial}.jpg`, plants, shows: shown, sample, note, photo: p.photos.get(id) ?? null };
}

/** A camera that is known. */
export const cameraOf = (id: string, name: string, size: [number, number]): Camera => ({ id, name, size, known: true });
/** A dataset of images read from a folder. */
export const datasetOf = (id: string, name: string, place: string, crops: string[], read: Day): Dataset => ({
  id, name, folder: `${place}/${name}`, place, crops, read, state: "here",
});

/** The samples of a bench capture: one sample to an image, each of a plant but for the last few, which are of an accession alone. */
export function traysOf(c: Capture, plants: Map<string, Plant>, collected: Day, loose: number): Sample[] {
  return Array.from({ length: c.count }, (_, i) => {
    const plant = plants.get(plantsOn(c, i)[0]) as Plant;
    const alone = i >= c.count - loose;
    return { id: `s-${c.id}-${i + 1}`, n: (i % c.sides) + 1, plant: alone ? null : plant.id, accession: plant.accession, orchard: c.orchard, collected, capture: c.id, i };
  });
}

/** Lay the photographs over the images of their scene, a visit's first plants first. */
export function layPhotos(photos: Photo[], captures: Capture[], visits: Record<string, number[]>): Map<string, Photo> {
  const laid = new Map<string, Photo>();
  for (const [scene, per] of Object.entries(visits)) {
    const own = photos.filter((x) => x.scene === scene);
    const on = captures.filter((c) => c.scene === scene);
    per.forEach((n, at) => { for (let k = 0; k < n; k += 1) { const x = own.shift(); if (x && on[at]) laid.set(imageId(on[at].id, k * on[at].sides + 6), x); } });
  }
  return laid;
}
