/** Looking up the things of a program by id, and what each image, capture and year holds. */
import { seasonOf, yearOf } from "./dates";
import { areasOf, inArea } from "./areas";
import { imageAt, imageId, shotsOf, whereOf } from "./images";
import { worked } from "./memo";
import type { Capture, Image, Orchard, Plant, Program, ProjectRow, Subject, Trait, Value } from "./types";

/** Things by their id. */
const byId = <T extends { id: string }>(all: T[]): Map<string, T> => new Map(all.map((x) => [x.id, x]));

/** Each orthomosaic as a capture whose images are the areas it is completed by. Its images are no photographs and are never counted as such. */
export const mapsIn = worked("maps", (p): Capture[] => p.rasters.filter((r) => r.kind === "Orthomosaic").flatMap((r) => {
  const o = p.orchards.find((x) => x.id === r.orchard);
  const f = p.flights.find((x) => x.id === r.flight);
  if (!o || !f) return [];
  const own = p.plants.filter((x) => x.orchard === o.id && x.state !== "replaced");
  const within = areasOf(o).map((a) => own.filter((x) => inArea(a, x)).map((x) => x.id));
  return [{ id: r.id, dataset: f.dataset, orchard: o.id, day: r.day, camera: f.camera, from: "drone", scene: "mosaic", plants: own.map((x) => x.id), each: 1, sides: 1, count: within.length, flight: f.id, by: p.captures.find((c) => c.flight === f.id)?.by ?? "", match: "position", within }];
}));

/** The program's things by their ids. */
export const index = worked("index", (p) => {
  const plantsIn = new Map<string, Plant[]>(p.orchards.map((o) => [o.id, []]));
  const plantsOf = new Map<string, Plant[]>(p.accessions.map((a) => [a.id, []]));
  for (const x of p.plants) {
    plantsIn.get(x.orchard)?.push(x);
    if (x.accession) plantsOf.get(x.accession)?.push(x);
  }
  return {
    plant: byId(p.plants), orchard: byId(p.orchards), accession: byId(p.accessions), family: byId(p.families), crop: byId(p.crops), person: byId(p.people),
    dataset: byId(p.datasets), capture: byId([...p.captures, ...mapsIn(p)]), camera: byId(p.cameras), trait: byId(p.traits), subject: byId(p.subjects), method: byId(p.methods),
    run: byId(p.runs), model: byId(p.models), inference: byId(p.inferences), raster: byId(p.rasters), sample: byId(p.samples), flight: byId(p.flights),
    plantsIn, plantsOf,
    placeIn: new Map(p.captures.map((c) => [c.id, new Map(c.plants.map((x, i) => [x, i]))])),
  };
});

/** Whether an orchard holds a crop. What was made before any crop was named goes with what else has none. */
export const grows = (o: Orchard | undefined, crop: string): boolean => !!o && (o.crops.length ? o.crops.includes(crop) : !crop);
/** The crop a capture shows: that of its plants, else that of its orchard, else the first there is. */
export const cropOn = (p: Program, c: Capture): string => index(p).plant.get(c.plants.find(Boolean) ?? "")?.crop || (index(p).orchard.get(c.orchard)?.crops[0] ?? p.crops[0]?.id ?? "");
/** The captures that show a subject, the orthomosaics among them. */
export const showing = (p: Program, s: Subject): Capture[] => (s.scene === "mosaic" ? mapsIn(p).filter((c) => index(p).orchard.get(c.orchard)?.crops.includes(s.crop)) : p.captures.filter((c) => c.scene === s.scene && cropOn(p, c) === s.crop));
/** How many images of a capture can show a subject: all of them, but on an orthomosaic the areas where its crop grows. */
export const imagesOf = (p: Program, c: Capture, s: Subject): number => (c.within ? c.within.filter((x) => index(p).plant.get(x[0] ?? "")?.crop === s.crop).length : c.count);
/** An image by its id. An orthomosaic by its own id is the first of its areas that shows a subject and is not completed. */
export function imageOf(p: Program, id: string): Image | null {
  const { capture, plant } = index(p);
  const map = capture.get(id);
  if (map?.within) {
    const s = p.subjects.filter((x) => x.scene === map.scene);
    const done = new Set(p.labelings.filter((l) => l.capture === id).flatMap((l) => l.images.slice(0, l.completed)));
    const shows = map.within.flatMap((x, i) => (s.some((y) => y.crop === plant.get(x[0] ?? "")?.crop) ? [i] : []));
    return imageAt(p, map, shows.find((i) => !done.has(i)) ?? shows[0] ?? 0);
  }
  const [of, i] = whereOf(id);
  const c = capture.get(of);
  return c && i >= 0 && i < c.count ? imageAt(p, c, i) : null;
}
/** The size of an image in its own pixels. An area of an orthomosaic is as large as its ground at the detail it was made with. */
export function sizeOfImage(p: Program, image: Image): [number, number] {
  const { capture, orchard, raster, camera } = index(p);
  const c = capture.get(image.capture);
  const o = c?.within && orchard.get(c.orchard);
  if (!c || !o) return image.photo?.size ?? camera.get(c?.camera ?? "")?.size ?? [3200, 2400];
  const a = areasOf(o)[image.i];
  const k = 100 / (raster.get(c.id)?.cm ?? 2.5);
  return [Math.round((a.col[1] - a.col[0] + 1) * o.apart[0] * k), Math.round((a.row[1] - a.row[0] + 1) * o.apart[1] * k)];
}
/** Where a plant stands on an area of an orthomosaic, in its pixels. */
export function placeOn(p: Program, image: Image, x: Plant): [number, number] {
  const { orchard, raster } = index(p);
  const o = orchard.get(x.orchard) as Orchard;
  const a = areasOf(o)[image.i];
  const k = 100 / (raster.get(image.capture)?.cm ?? 2.5);
  return [(x.col - a.col[0] + 0.5 + (x.of > 1 ? (x.nth - (x.of + 1) / 2) * 0.42 : 0)) * o.apart[0] * k, (x.row - a.row[0] + 0.5) * o.apart[1] * k];
}
/** The plants the picture was really taken of, as they stood that day. */
export const shownOn = (p: Program, image: Image): Plant[] => { const taken = index(p).capture.get(image.capture)?.taken; return taken ? [taken[image.i]] : image.shows.flatMap((id) => index(p).plant.get(id) ?? []); };

/** The year a capture's images count in: the year their samples were picked, or that of the season they were taken in. */
const yearsOfCaptures = worked("capture years", (p) => {
  const picked = new Map(p.samples.map((s) => [s.capture, yearOf(s.collected)]));
  return new Map([...p.captures, ...mapsIn(p)].map((c) => [c.id, picked.get(c.id) ?? seasonOf(c.day)]));
});
/** The year of a capture. */
export const captureYear = (p: Program, c: Capture): number => yearsOfCaptures(p).get(c.id) as number;

/** The years something was seen, picked or measured in, the first first. */
export const yearsOf = worked("years", (p) =>
  [...new Set([...yearsOfCaptures(p).values(), ...p.references.map((r) => yearOf(r.on)), ...p.rasters.map((r) => yearOf(r.day))])].sort());

/** The images a person moved to another plant than their place says, by the plant they show. */
const movedTo = worked("moved to", (p) => {
  const all = new Map<string, string[]>();
  for (const [id, note] of p.notes) if (note.plant) all.set(note.plant.id, [...(all.get(note.plant.id) ?? []), id]);
  return all;
});

const movedFrom = worked("moved from", (p) => new Set([...p.notes].flatMap(([id, note]) => (note.plant || note.unmatched ? [whereOf(id)[0]] : []))));

/** The images that show a plant, by capture, of one scene and year where they are given, with any that were moved to it and none that were moved away. */
export function imagesOfPlant(p: Program, plant: Plant, scene?: string, year?: number): { capture: Capture; at: number[] }[] {
  const { placeIn } = index(p);
  const moved = (movedTo(p).get(plant.id) ?? []).map(whereOf);
  return p.captures.filter((c) => c.orchard === plant.orchard && (year === undefined || (c.scene === scene && captureYear(p, c) === year))).flatMap((capture) => {
    const own = shotsOf(capture, plant.id, placeIn.get(capture.id)?.get(plant.id) ?? -1);
    if (!moved.length && !movedFrom(p).has(capture.id)) return own.length ? [{ capture, at: own }] : [];
    const kept = own.filter((i) => { const n = p.notes.get(imageId(capture.id, i)); return !n?.unmatched && (!n?.plant || n.plant.id === plant.id); });
    const at = [...new Set([...kept, ...moved.filter(([id]) => id === capture.id).map(([, i]) => i)])].sort((a, b) => a - b);
    return at.length ? [{ capture, at }] : [];
  });
}

/** A project of the list as it stands: the open one by what it holds now. */
export const projectNow = (p: Program, x: ProjectRow): ProjectRow => (x.id === p.open ? { ...x, crops: p.crops.filter((c) => c.found).map((c) => c.name), orchards: p.orchards.length, images: p.captures.reduce((n, c) => n + c.count, 0) } : x);
/** The levels of a rating from the least to the most, each with its key and its words. One that is rated nowhere but in the field runs from 1 to 5, as its form says. */
export const levelsOf = (p: Program, t: Trait): Pick<Value, "key" | "name">[] => { const all = index(p).subject.get(t.subject ?? "")?.values ?? []; return all.length ? all : ["1", "2", "3", "4", "5"].map((key) => ({ key, name: key })); };
/** A level as its key and its words, where it has words. */
export const sayLevel = (v: Pick<Value, "key" | "name">): string => (v.name === v.key ? v.key : `${v.key}, ${v.name[0].toLowerCase()}${v.name.slice(1)}`);
/** A value by its name, and a level of a rating by its key before it. */
export const valueName = (p: Program, s: Subject, v: Value): string => (p.traits.some((t) => t.subject === s.id && t.kind === "rating") ? sayLevel(v) : v.name);
/** The confidence threshold of the method in use that reads a subject with a model, where there is one. */
export const lowestShown = (p: Program, subject: string): number => p.traits.flatMap((t) => (t.subject === subject ? [methodNow(p, t.id)?.threshold ?? null] : [])).find((x): x is number => x !== null) ?? 0;
/** Whether a person matched an image to another plant than its place in the capture says. */
export const rematched = (p: Program, id: string): boolean => { const x = imageOf(p, id); return !!x?.note.plant && !x.shows.includes(x.note.plant.id); };
/** Whether a thing is of a trait whose value is a date, so that a page opens on it only where nothing else is there. */
export const ofDate = (p: Program, trait: string | undefined): boolean => index(p).trait.get(trait ?? "")?.kind === "date";
/** What a list of plants says of its plots: that each holds one plant, or how many hold more than one. */
export function plotsNote(plants: Plant[]): string {
  const more = new Set(plants.filter((x) => x.of > 1).map((x) => `${x.orchard}/${x.plot}`)).size;
  return more ? `${more.toLocaleString("en-US")} plots have more than one plant` : "Each plot holds one plant";
}
/** Whether a subject is labeled on the whole image for traits that people alone measure: it is rated, with nothing to draw and no model. */
export const ratedByPeople = (p: Program, s: Subject): boolean => {
  const own = p.traits.filter((t) => t.subject === s.id);
  return s.lies === "whole image" && own.length > 0 && own.every((t) => methodNow(p, t.id)?.how === "people");
};
/** The method of a trait that is in use, or null. */
export const methodNow = (p: Program, trait: string) => p.methods.find((m) => m.trait === trait && m.state === "in use") ?? null;
/** A name of a list by itself, and one that several share with what each sits in. */
export const shared = (names: string[], name: string): boolean => names.filter((x) => x === name).length > 1;
