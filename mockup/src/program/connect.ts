import { newOrchard } from "./grow";
import { index } from "./look-up";
import { methodOf, slug, subjectsOf, traitsOf } from "./meaning";
import type { Names, TraitName } from "./names";
import type { Day } from "./dates";
import type { Program } from "./types";

/** What a connected system brings into a program. */

/** A plant database brings its crops, its plants and the traits to pick from; a field app, what waits in it. */
export function connected(p: Program, names: Names, what: "database" | "app", address: string): Partial<Program> {
  if (what === "app") {
    const [name, system] = names.systems.app;
    return { app: { name, system, address, signedIn: true, read: p.today, waiting: p.orchards.length ? 212 : 0 }, crops: p.crops.map((c) => ({ ...c, inApp: true })) };
  }
  const id = "db1";
  const [name, system] = names.systems.databases[0];
  const held = names.crops.filter((c) => c.id.startsWith("nut"));
  const nameIn = (x: string) => held.find((c) => c.name.toLowerCase() === x.toLowerCase());
  const own = p.crops.map((c) => (nameIn(c.name) ? { ...c, database: id } : c));
  const fresh = held.filter((c) => !p.crops.some((x) => x.name.toLowerCase() === c.name.toLowerCase())).map((c) => ({ ...c, database: id, inApp: !!p.app, found: true }));
  const crops = [...own, ...fresh];
  const ids = crops.filter((c) => c.database === id);
  const field = p.orchards.length ? {} : newOrchard({ ...p, crops }, { name: names.orchards.large[0], rows: 12, perRow: 30, crop: ids[0].id, accessions: 40 });
  const unused = ids.flatMap((c) => names.traits.filter((t) => t.crop === nameIn(c.name)?.id && !p.traits.some((y) => y.name === t.name && y.crop === c.id)).map((t) => ({ name: t.name, crop: c.id })));
  return { ...field, crops, databases: [{ id, name, system, address, crops: ids.map((c) => c.id), read: p.today, answers: true, changes: [], unused }] };
}
/** Take a connection away. What was read from it stays. */
export const disconnected = (p: Program, what: "database" | "app", id: string): Partial<Program> =>
  what === "app" ? { app: null, crops: p.crops.map((c) => ({ ...c, inApp: false })) } : { databases: p.databases.filter((d) => d.id !== id), crops: p.crops.map((c) => (c.database === id ? { ...c, database: null } : c)) };

/** Put a trait the plant database holds to use here. It waits to be confirmed. */
export function withTrait(p: Program, names: Names, x: { name: string; crop: string }, on: Day): { id: string; more: Partial<Program> } {
  const crop = index(p).crop.get(x.crop);
  const known = names.traits.find((t) => t.name === x.name && names.crops.find((c) => c.id === t.crop)?.name === crop?.name);
  const base = known?.id ?? slug(x.name);
  const id = p.traits.some((t) => t.id === base) ? `${base}-${p.traits.length}` : base;
  const named: TraitName = { ...(known ?? { kind: "number", how: null, means: `${x.name}, as the plant database says it`, subject: null }), id, name: x.name, crop: x.crop };
  const subjects = subjectsOf(names.subjects.filter((s) => s.id === known?.subject)).map((s) => ({ ...s, crop: x.crop }));
  const t = { ...traitsOf([named], subjects, "", on, true)[0], confirmed: null };
  return {
    id,
    more: {
      traits: [...p.traits, t], subjects: [...p.subjects, ...subjects.filter((s) => !index(p).subject.has(s.id))], databases: p.databases.map((d) => ({ ...d, unused: d.unused.filter((y) => !(y.name === x.name && y.crop === x.crop)) })),
      methods: named.how === "field" ? [...p.methods, methodOf(t, named, [], subjects, null, 1, { by: p.me ?? "", on })] : p.methods,
    },
  };
}
