/** A day as `2026-03-10`, which sorts as text. */
export type Day = string;

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const AT = 864e5;

export const TODAY: Day = "2026-11-16";
/** The year of a day. */
export const yearOf = (d: Day): number => Number(d.slice(0, 4));
/** A day as milliseconds since 1970. */
const stamp = (d: Day): number => Date.UTC(yearOf(d), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
/** The day some days after another. */
export const later = (d: Day, days: number): Day =>
  new Date(stamp(d) + Math.round(days) * AT).toISOString().slice(0, 10);
/** How many days lie from one day to another. */
export const between = (a: Day, b: Day): number => (stamp(b) - stamp(a)) / AT;

/** A day as a person reads it, with its year unless it is this year's. */
export function day(d: Day, year = d.slice(0, 4) !== TODAY.slice(0, 4)): string {
  return `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}${year ? `, ${d.slice(0, 4)}` : ""}`;
}
/** The month and day a season starts on, which names it by the year it ends in. */
export const SEASON = "12-01";
/** The year of the season a day falls in. A season starts on the first of December. */
export const seasonOf = (d: Day): number => yearOf(d) + (d.slice(5) >= SEASON ? 1 : 0);
