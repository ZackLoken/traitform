/**
 * What is in view, as rules: a pick spelled in the address and back, the ladders' values read
 * for a view, the saved views and the one in view, the view said in one sentence, and how a
 * tick on a place changes the picks.
 */
import { get } from "../api/request";
import { ROUTES } from "../api/routes";
import {
  type LadderValue,
  PLACE,
  PLANTS,
  type SavedView,
  type Thing,
  type YearPick,
} from "../api/types.generated";
import { useLoaded } from "../api/useLoaded";
import { useWindow } from "../store";
import { count, OWN } from "../words";

/** One thing picked on a ladder, or a year. */
type Pick = Thing | YearPick;

/** A pick as the address spells it. */
export const spell = (pick: Pick): string =>
  pick.kind === "year" ? `year:${pick.number}` : `${pick.kind}:${pick.id}`;

/** The pick the address spells, as the backend takes it. */
export function unspell(spelled: string): Pick {
  const [kind, of] = spelled.split(":", 2);
  return kind === "year"
    ? { kind: "year", number: Number(of) }
    : { kind: kind as Thing["kind"], id: of };
}

/** The ladders' values within the view `picks` spells, read once for every part of the page that
 *  shows them, or with the accessions and families `find` finds, read for the search alone. */
export function useLadders(picks: string[], find = ""): LadderValue[] | null {
  const named = useWindow((s) => s.shown?.institution?.id ?? "");
  return useLoaded(
    () => get<LadderValue[]>(ROUTES.getLadders, find ? { pick: picks, find } : { pick: picks }),
    `${picks.join(",")}|${find}|${named}`,
    find ? undefined : "ladders",
  ).value;
}

/** The saved views, read once for every part of the page that shows them, and none while
 *  nobody is working. */
export function useSavedViews(): SavedView[] | null {
  const saved = useWindow((s) => s.viewsSaved);
  const person = useWindow((s) => s.person);
  return useLoaded(
    () => (person ? get<SavedView[]>(ROUTES.getSavedViews) : Promise.resolve(null)),
    `${saved}|${person}`,
    "saved views",
  ).value;
}

/** Whether `a` and `b` put the same things in view, whatever their order. */
function sameView(a: string[], b: string[]): boolean {
  const held = new Set(a);
  return held.size === new Set(b).size && b.every((x) => held.has(x));
}

/** The saved view whose picks are exactly `picks`, the first where several are. */
export const savedViewOf = (views: SavedView[], picks: string[]): SavedView | undefined =>
  views.find((x) => sameView(x.picks.map(spell), picks));

/** The kind of pick the time ladder holds. */
const TIME = ["year"] as const;

/** Whether `kind` is one of `kinds`, the kinds a ladder holds. */
export const isOf = (kinds: readonly string[], kind: string): boolean => kinds.includes(kind);

/** Names in their shortest form: one or two by name, more by a count of each kind. */
function named(values: LadderValue[], kinds: [string, string, string][]): string | null {
  if (!values.length) return null;
  if (values.length <= 2) return values.map((v) => v.name).join(" and ");
  return kinds
    .map(
      ([kind, one, many]) =>
        [values.filter((v) => v.pick.kind === kind).length, one, many] as const,
    )
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${count(n)} ${n === 1 ? one : many}`)
    .join(" and ");
}

/** What is in view, as one sentence: "Everything", or each ladder's picks, the rest as all. */
export function sayView(picks: string[], values: LadderValue[]): string {
  const picked = values.filter((v) => picks.includes(spell(v.pick)));
  const of = (kinds: readonly string[]) => picked.filter((v) => isOf(kinds, v.pick.kind));
  const plants = named(of(PLANTS), [
    ["crop", "crop", "crops"],
    ["family", "family", "families"],
    ["accession", "accession", "accessions"],
  ]);
  const place = named(of(PLACE), [
    ["farm", "farm", "farms"],
    ["orchard", "orchard", "orchards"],
  ]);
  const time = named(of(TIME), [["year", "year", "years"]]);
  if (!plants && !place && !time) return OWN.everything;
  const said = [plants ?? "all crops", place ?? "all farms", time ?? "all years"].join(", ");
  return `${said[0].toUpperCase()}${said.slice(1)}`;
}

/** The place picks after a tick on a farm or an orchard: a farm covers its orchards, a tick on
 *  an orchard a farm covers keeps the farm's other orchards, and a farm whose orchards are all
 *  picked is picked as the farm. */
export function placeTicked(values: LadderValue[], picks: string[], tick: string): string[] {
  const orchardsOf = (farm: string) =>
    values.filter((v) => v.pick.kind === "orchard" && v.farm === farm).map((v) => spell(v.pick));
  const farmOf = (orchard: string) => values.find((v) => spell(v.pick) === orchard)?.farm ?? null;
  let next = [...picks];
  if (tick.startsWith("farm:")) {
    const farm = tick.slice("farm:".length);
    next = next.includes(tick)
      ? next.filter((p) => p !== tick)
      : [...next.filter((p) => !orchardsOf(farm).includes(p)), tick];
  } else {
    const farm = farmOf(tick);
    const farmPick = farm ? `farm:${farm}` : null;
    if (farmPick && next.includes(farmPick))
      next = [
        ...next.filter((p) => p !== farmPick),
        ...orchardsOf(farm ?? "").filter((o) => o !== tick),
      ];
    else next = next.includes(tick) ? next.filter((p) => p !== tick) : [...next, tick];
    if (farm && farmPick) {
      const all = orchardsOf(farm);
      if (all.length > 1 && all.every((o) => next.includes(o)))
        next = [...next.filter((p) => !all.includes(p)), farmPick];
    }
  }
  return next;
}
