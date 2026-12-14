/** The field of a program: its crops, orchards, accessions and plants, laid out from the names. */
import { later, TODAY } from "./dates";
import type { CropName, Names } from "./names";
import { noise, seedOf } from "./rand";
import type { Accession, Crop, Family, Farm, Orchard, Plant } from "./types";

/** An orchard to be planted: its crops with the rows each fills, and the accessions that stand in it. */
export interface Planting {
  name: string; farm: string; rows: number; perRow: number; apart: [number, number]; blocks: number; planted: number;
  crops: { crop: string; rows: number; accessions: number; shared?: number; seedlings?: boolean }[];
  trials: number; empty: number; dead: number; doubled?: number;
}

export interface Field { crops: Crop[]; orchards: Orchard[]; families: Family[]; accessions: Accession[]; plants: Plant[] }

/** The farms of the names given, in order. */
export const farmsOf = (named: string[]): Farm[] => named.map((name, i) => ({ id: `farm${i + 1}`, name }));
/** A crop that was found, with its database and whether the field app has it. */
export const cropOf = ({ id, name }: CropName, database: string | null, inApp: boolean): Crop => ({ id, name, database, inApp, found: true });

/** The numbers from 0 to n in an order a seed gives. */
const shuffled = (n: number, seed: number): number[] =>
  Array.from({ length: n }, (_, i) => ({ i, k: noise(seed, i, 3) })).sort((a, b) => a.k - b.k).map((x) => x.i);

/** Plant the orchards: every plot at its row and place, its accession drawn anew in each block, with
 *  the plots that were left empty, the plants that died and the plots that hold two. */
export function plantField(names: Names, crops: Crop[], plantings: Planting[], familiesOf: Record<string, number>): Field {
  const families: Family[] = [];
  const accessions: Accession[] = [];
  const pool: Record<string, Accession[]> = {};
  for (const crop of crops) {
    const own = shuffled(names.parents.length, seedOf(crop.name)).map((i) => names.parents[i]);
    for (let i = 0; i < (familiesOf[crop.id] ?? 0); i += 1) {
      const seed = own[i % own.length];
      const pollen = own[(i * 5 + 3 + Math.floor(i / own.length)) % own.length];
      families.push({ id: `${crop.id}-f${i + 1}`, seed, pollen: i % 4 === 3 || pollen === seed ? null : pollen });
    }
    pool[crop.id] = [];
  }
  const grow = (crop: Crop, n: number): Accession[] =>
    Array.from({ length: n }, () => {
      const i = pool[crop.id].length;
      const own = families.filter((f) => f.id.startsWith(`${crop.id}-f`));
      const made: Accession = {
        id: `${crop.id}-a${i + 1}`, name: `${crop.name[0]}${101 + i * 3 + Math.floor(noise(seedOf(crop.id), i) * 3)}`, crop: crop.id,
        family: own.length ? own[i < own.length ? i : Math.floor(noise(seedOf(crop.id), i, 5) * own.length)].id : null,
      };
      pool[crop.id].push(made);
      accessions.push(made);
      return made;
    });

  const plants: Plant[] = [];
  const orchards = plantings.map((p, at): Orchard => {
    const id = `o${at + 1}`;
    const seed = seedOf(p.name);
    let from = 0;
    for (const part of p.crops) {
      const crop = crops.find((c) => c.id === part.crop) as Crop;
      const shared = pool[crop.id].slice(0, part.shared ?? 0);
      const here = [...shared, ...grow(crop, part.accessions - shared.length)];
      const plots = part.rows * p.perRow;
      const perBlock = Math.ceil((p.rows * p.perRow) / p.blocks);
      for (let i = 0; i < plots; i += 1) {
        const n = from * p.perRow + i;
        const block = Math.min(p.blocks, Math.floor(n / perBlock) + 1);
        const order = orderIn(seed, block, here.length);
        if (noise(seed, n, 1) < p.empty) continue;
        const of = p.doubled && noise(seed, n, 2) < p.doubled ? 2 : 1;
        const died = noise(seed, n, 4) < p.dead;
        for (let nth = 1; nth <= of; nth += 1)
          plants.push({
            id: `${id}-${n + 1}${nth > 1 ? `-${nth}` : ""}`, orchard: id, plot: n + 1, row: Math.floor(n / p.perRow), col: n % p.perRow, block,
            crop: crop.id, accession: here[order[i % here.length]].id, nth, of,
            state: died && nth === 1 ? "dead" : "alive", since: died && nth === 1 ? later(TODAY, -60 - Math.floor(noise(seed, n, 6) * 700)) : undefined,
          });
      }
      from += part.rows;
    }
    return {
      id, name: p.name, farm: p.farm, crops: p.crops.map((c) => c.crop), rows: p.rows, perRow: p.perRow, apart: p.apart, blocks: p.blocks, planted: p.planted,
      trials: Array.from({ length: p.trials }, (_, i) => ({ name: `${p.name} ${2024 + i}`, year: 2024 + i })),
      placed: true, listed: true, found: true, map: names.maps[0],
    };
  });
  return { crops, orchards, families, accessions, plants };
}

const orders = new Map<string, number[]>();
/** The order of a block's plots, made once for each seed, block and size. */
function orderIn(seed: number, block: number, n: number): number[] {
  const key = `${seed}/${block}/${n}`;
  const had = orders.get(key);
  if (had) return had;
  const made = shuffled(n, seed + block * 101);
  orders.set(key, made);
  return made;
}
