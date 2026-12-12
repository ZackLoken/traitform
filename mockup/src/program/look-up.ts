import { yearOf } from "./dates";
import { shotsOf } from "./images";
import { worked } from "./memo";
import type { Capture, Plant, Program } from "./types";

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

/** The year a capture's images count in: the year their samples were picked, or the day they were taken. */
export const yearsOfCaptures = worked("capture years", (p) => {
  const picked = new Map(p.samples.map((s) => [s.capture, yearOf(s.picked)]));
  return new Map(p.captures.map((c) => [c.id, picked.get(c.id) ?? yearOf(c.day)]));
});
export const captureYear = (p: Program, c: Capture): number => yearsOfCaptures(p).get(c.id) as number;

/** The years something was seen, picked or measured in, the first first. */
export const yearsOf = worked("years", (p) =>
  [...new Set([...yearsOfCaptures(p).values(), ...p.references.map((r) => yearOf(r.on)), ...p.rasters.map((r) => yearOf(r.day))])].sort());

/** The images that show a plant, by capture, with any that a person or a match moved to it or away. */
export function imagesOfPlant(p: Program, plant: Plant): { capture: Capture; at: number[] }[] {
  const { placeIn } = index(p);
  return p.captures.filter((c) => c.orchard === plant.orchard).flatMap((capture) => {
    const at = shotsOf(capture, plant.id, placeIn.get(capture.id)?.get(plant.id) ?? -1);
    return at.length ? [{ capture, at }] : [];
  });
}

export const methodNow = (p: Program, trait: string) => p.methods.find((m) => m.trait === trait && m.state === "in use") ?? null;
export const modelsOf = (p: Program, subject: string) => p.models.filter((m) => m.subject === subject);
/** A name of a list by itself, and one that several share with what each sits in. */
export const shared = (names: string[], name: string): boolean => names.filter((x) => x === name).length > 1;
