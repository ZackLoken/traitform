import type { Content, Kind, Photo, Ref, Shape, ShapeSet, Words } from "./content/types";
import { ref } from "./content/types";
import { type Named, type Need, type Thing, THINGS } from "./things";

/** Reads the table of things: each link it states, both ways, and what each thing is called. */

const keyOf = (r: Ref) => `${r.kind}:${r.id}`;
export const same = (a: Ref | null | undefined, b: Ref | null | undefined) =>
  !!a && !!b && keyOf(a) === keyOf(b);

interface Index {
  records: Map<string, Named>;
  used: Map<string, Ref[]>;
}
const indexes = new WeakMap<Content, Index>();
const KINDS = Object.keys(THINGS) as Kind[];
const thingOf = (kind: Kind) => THINGS[kind] as unknown as Thing<Named>;

/** Every thing by its key and every link read backward, worked out once for each state of the
 *  content. */
function indexOf(c: Content): Index {
  const had = indexes.get(c);
  if (had) return had;
  const made: Index = { records: new Map(), used: new Map() };
  indexes.set(c, made);
  const all = KINDS.flatMap((kind) =>
    thingOf(kind)
      .all(c)
      .map((record) => ({ of: ref(kind, record.id), record })),
  );
  for (const { of, record } of all) made.records.set(keyOf(of), record);
  for (const { of } of all)
    for (const on of restsOn(c, of)) {
      const users = made.used.get(keyOf(on));
      if (users) users.push(of);
      else made.used.set(keyOf(on), [of]);
    }
  return made;
}

const recordOf = (c: Content, r: Ref) => indexOf(c).records.get(keyOf(r));

export const allOf = (c: Content, kind: Kind): Ref[] =>
  thingOf(kind)
    .all(c)
    .map((x) => ref(kind, x.id));

/** What a thing rests on, the nearest first. */
export function restsOn(c: Content, r: Ref): Ref[] {
  const record = recordOf(c, r);
  if (!record) return [];
  const found = (thingOf(r.kind).rests ?? []).flatMap((link) =>
    "refs" in link
      ? link.refs(c, record).map((x) => ref(x.kind, x.id))
      : link.ids(c, record).flatMap((id) => (id ? [ref(link.to, id)] : [])),
  );
  return [...new Map(found.map((x) => [keyOf(x), x])).values()];
}

/** What rests on a thing. */
export const usedIn = (c: Content, r: Ref): Ref[] => indexOf(c).used.get(keyOf(r)) ?? [];

/** What is wrong with a thing or left it out of date, and the one step that mends it. */
export function needOf(c: Content, r: Ref): Need | null {
  const record = recordOf(c, r);
  return (record && thingOf(r.kind).need?.(c, record, (x) => needOf(c, x))) ?? null;
}

/** The word for a kind of thing, for one and for several. */
export function kindWord(c: Content, r: Ref, several = false): string {
  const { words } = thingOf(r.kind);
  return (typeof words === "function" ? words(c, recordOf(c, r)) : words)[several ? 1 : 0];
}

/** The name a thing has everywhere. */
export function nameOf(c: Content, r: Ref): string {
  const record = recordOf(c, r);
  return record ? thingOf(r.kind).name(c, record) : `${kindWord(c, r)} since deleted`;
}

/** One or two words on a thing, said after its name in the quieter tone. */
export function aboutOf(c: Content, r: Ref): string {
  const record = recordOf(c, r);
  return (record && thingOf(r.kind).about?.(c, record)) ?? "";
}

/** What is told of a thing over its links: a word, and what it says. */
export function factsOf(c: Content, r: Ref): [string, Words][] {
  const record = recordOf(c, r);
  const told = (record && thingOf(r.kind).facts?.(c, record)) ?? [];
  return told.flatMap(([word, said]): [string, Words][] =>
    said?.length ? [[word, typeof said === "string" ? [said] : said]] : [],
  );
}

export const shapeAt = (c: Content, id: string) =>
  recordOf(c, ref("shape", id)) as { id: string; shape: Shape; photo: Photo } | undefined;

export const setOf = (c: Content, id: string | null): ShapeSet | undefined =>
  id === null ? undefined : (recordOf(c, ref("set", id)) as ShapeSet | undefined);
