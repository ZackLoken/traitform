import { seasonOf, yearOf } from "./dates";
import { imageId, shotsOf, whereOf } from "./images";
import { worked } from "./memo";
import type { Capture, Plant, Program, ProjectRow } from "./types";

const byId = <T extends { id: string }>(all: T[]): Map<string, T> => new Map(all.map((x) => [x.id, x]));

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
    dataset: byId(p.datasets), capture: byId(p.captures), camera: byId(p.cameras), trait: byId(p.traits), subject: byId(p.subjects), method: byId(p.methods),
    run: byId(p.runs), model: byId(p.models), inference: byId(p.inferences), raster: byId(p.rasters), sample: byId(p.samples), flight: byId(p.flights),
    plantsIn, plantsOf,
    placeIn: new Map(p.captures.map((c) => [c.id, new Map(c.plants.map((x, i) => [x, i]))])),
  };
});

/** The year a capture's images count in: the year their samples were picked, or that of the season they were taken in. */
const yearsOfCaptures = worked("capture years", (p) => {
  const picked = new Map(p.samples.map((s) => [s.capture, yearOf(s.picked)]));
  return new Map(p.captures.map((c) => [c.id, picked.get(c.id) ?? seasonOf(c.day)]));
});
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
export const methodNow = (p: Program, trait: string) => p.methods.find((m) => m.trait === trait && m.state === "in use") ?? null;
/** A name of a list by itself, and one that several share with what each sits in. */
export const shared = (names: string[], name: string): boolean => names.filter((x) => x === name).length > 1;
