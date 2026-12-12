import { seeded } from "../content/build";

/** An invented planting: 120 plants in six rows, 24 accessions of five plants each, a share at each
 *  photo day and the date it crossed five percent. Nothing here was measured. */
export const ROWS = "ABCDEF";
export const PER_ROW = 20;
export const DAYS = [0, 19, 26, 35, 41];
const START = Date.UTC(2026, 1, 11);
const MONTHS = ["Jan", "Feb", "Mar", "Apr"];
export const dayName = (d: number) => {
  const at = new Date(START + Math.ceil(d) * 864e5);
  return `${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}`;
};

export interface Grown {
  id: string;
  row: number;
  col: number;
  accession: number;
  /** The days it was photographed, and the share seen on each. */
  days: number[];
  share: number[];
  /** The day it crossed five percent, or null with the reason in `blank`. */
  day: number | null;
  blank?: string;
}

/** The day a share reached a level, between the two photo days around it. */
export const crossing = (share: number[], level = 5, days = DAYS) => {
  const i = share.findIndex((v) => v >= level);
  return i < 1 ? null : days[i - 1] + ((level - share[i - 1]) / (share[i] - share[i - 1])) * (days[i] - days[i - 1]);
};

const rand = seeded(11);
const order = Array.from({ length: 120 }, (_, i) => ({ a: (i % 24) + 1, k: rand() })).sort((p, q) => p.k - q.k).map((p) => p.a);
const early = Array.from({ length: 25 }, () => (rand() - 0.5) * 9);
early[order[21]] = 10.6;
early[order[20]] = 1.6;
export const BLANKS: Record<string, string> = {
  C14: "No image Mar 9 or 18",
  D07: "Dead since 2025",
  E03: "Too few to count",
  F18: "Images unreadable",
};

export const GROWN: Grown[] = order.map((accession, i) => {
  const row = Math.floor(i / PER_ROW);
  const col = i % PER_ROW;
  const id = `${ROWS[row]}${String(col + 1).padStart(2, "0")}`;
  const wet = row >= 4 && col >= 14 ? 2.6 : 0;
  const mid = 33.5 + early[accession] + wet + (rand() - 0.5) * 2.4;
  const share = DAYS.map((d) => Math.min(99, 100 / (1 + Math.exp(-(d - mid) / 3))));
  const blank = BLANKS[id];
  return { id, row, col, accession, days: DAYS, share, day: blank ? null : crossing(share), blank };
});
export const median = (all: number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)];
/** The other plants of its accession that have a date. */
export const sisters = (of: Grown, all = GROWN) => all.filter((b) => b.accession === of.accession && b.id !== of.id && b.day !== null);
/** How many days a plant's date lies from the middle one of its accession. */
export const off = (b: Grown, all = GROWN) => (b.day === null ? null : Math.ceil(b.day) - Math.ceil(median(sisters(b, all).map((s) => s.day as number))));
