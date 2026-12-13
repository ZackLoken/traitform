import { useState } from "react";

import { act, withOne } from "../app/act";
import { go } from "../app/store";
import { type Accession, type Crop, index, methodOf, newOrchard, orchardName, PALETTE, type Plant, plantsSeen, plotsOf, type Program, ref, type Scene, slug, type Subject, type Trait, type TraitKind } from "../program";
import { Asks, Finder, Form, Text, Ways } from "../ui/Form";
import { several } from "../words";
import { done, numberIn, useAbout } from "./kit";

/** The dialogs that add an orchard, an accession, a crop, a trait or a subject, and those that change one. */

const free = (all: { id: string }[], id: string): string => { let n = 2; let at = id; while (all.some((x) => x.id === at)) at = `${id}-${n++}`; return at; };
const cropsOf = (p: Program) => p.crops.filter((c) => c.found).map((c) => ({ id: c.id, name: c.name }));

export function AddOrchard() {
  const { p } = useAbout();
  const [name, setName] = useState("");
  const [from, setFrom] = useState<"rows" | "table" | "map">("rows");
  const [rows, setRows] = useState("");
  const [each, setEach] = useState("");
  const [crop, setCrop] = useState(p.crops[0]?.id ?? "");
  const [file, setFile] = useState<string>();
  const [r, n] = from === "rows" ? [numberIn(rows), numberIn(each)] : from === "table" && file ? [8, 15] : from === "map" ? [7, 18] : [null, null];
  const why = !name.trim() ? "Give it a name first" : p.orchards.some((o) => o.name === name.trim()) ? "An orchard has that name" : from === "table" && !file ? "Pick the table first" : !r || !n || r < 1 || n < 1 || r % 1 || n % 1 ? "Say how many rows and how many plants in a row" : r * n > 20000 ? "More than 20,000 plants" : null;
  const mosaic = p.rasters.some((x) => x.kind === "Orthomosaic" && !p.orchards.some((o) => o.id === x.orchard && o.listed));
  return (
    <Form title="Add orchard" why={why} onMain={() => { if (!r || !n) return; const more = newOrchard(p, { name: name.trim(), rows: r, perRow: n, crop, accessions: from === "table" ? 12 : 0 }); const o = more.orchards[more.orchards.length - 1]; act("Added", ref("orchard", o.id), () => more); go({ page: "project/orchard", of: o.id }); }}>
      <Text name="Name" value={name} onText={setName} first wide />
      <Ways name="Its plants" all={[{ id: "rows", name: "Rows of plants" }, { id: "table", name: "From a table" }, ...(p.rasters.some((x) => x.kind === "Orthomosaic") ? [{ id: "map", name: "From an orthomosaic", why: mosaic ? null : "No orthomosaic shows an orchard that is not here" }] : [])]} value={from} onPick={(x) => setFrom(x as typeof from)} />
      {from === "rows" && <div className="pair"><Text name="Rows" value={rows} onText={setRows} hint="8" /><Text name="Plants in a row" value={each} onText={setEach} hint="40" /></div>}
      {from === "rows" && r && n && !why ? <p className="note-in">{several(r * n, "plant")}</p> : null}
      {from === "table" && <Finder name="Tables" where="Laptop, Downloads" all={[{ id: "new", name: "new orchard.csv", about: "120 rows" }]} value={file} onPick={setFile} />}
      {p.crops.length > 1 && <Ways name="Crop" all={cropsOf(p)} value={crop} onPick={setCrop} />}
    </Form>
  );
}

export function AddAccession() {
  const { p, on } = useAbout();
  const [name, setName] = useState("");
  const here = on?.kind === "orchard" ? on.id : p.orchards[0]?.id;
  const [orchard, setOrchard] = useState(here);
  const [plots, setPlots] = useState("");
  const o = index(p).orchard.get(orchard ?? "");
  const own = new Set(plotsOf(plots));
  const plants = (index(p).plantsIn.get(orchard ?? "") ?? []).filter((x) => own.has(x.plot));
  const why = !name.trim() ? "Give it a name first" : p.accessions.some((a) => a.name === name.trim()) ? "An accession has that name" : plots.trim() && !plants.length ? "No plant stands at those plots" : null;
  return (
    <Form title="Add accession" why={why} onMain={() => { const one: Accession = { id: free(p.accessions, `a-${slug(name)}`), name: name.trim(), crop: o?.crops[0] ?? p.crops[0]?.id ?? "", family: null }; act("Added", ref("accession", one.id), (q) => ({ accessions: [...q.accessions, one], plants: q.plants.map((x) => (plants.some((y) => y.id === x.id) ? { ...x, accession: one.id } : x)) })); go({ page: "project/orchards", by: "accession", of: one.id }); }}>
      <Text name="Name" value={name} onText={setName} first wide />
      {p.orchards.length > 1 && <Ways name="Orchard" all={p.orchards.map((x) => ({ id: x.id, name: orchardName(p, x.id) }))} value={orchard} onPick={setOrchard} />}
      <Text name="Its plots" value={plots} onText={setPlots} hint="1-8, 41" note={plots.trim() ? several(plants.length, "plant") : "Can be left for later"} />
    </Form>
  );
}

export function AddCrop() {
  const { p } = useAbout();
  const [name, setName] = useState("");
  const [plant, setPlant] = useState<Crop["plant"]>("bush");
  const why = !name.trim() ? "Give it a name first" : p.crops.some((c) => c.name.toLowerCase() === name.trim().toLowerCase()) ? "It is here already" : null;
  return (
    <Form title="Add crop" why={why} onMain={done(() => { const id = free(p.crops, slug(name)); act("Added", ref("crop", id), (q) => ({ crops: [...q.crops, { id, name: name.trim(), plant, database: null, inApp: false, found: true }], ...(q.crops.length ? {} : { orchards: q.orchards.map((o) => (o.crops.length ? o : { ...o, crops: [id] })), plants: q.plants.map((x) => (x.crop ? x : { ...x, crop: id })), accessions: q.accessions.map((x) => (x.crop ? x : { ...x, crop: id })) }) })); })}>
      <Text name="Name" value={name} onText={setName} first wide />
      <Ways name="It grows as" all={[{ id: "bush", name: "A bush" }, { id: "tree", name: "A tree" }]} value={plant} onPick={setPlant} />
      {!p.crops.length && p.plants.length > 0 && <p className="note-in">{`Every plant here is of it: ${several(p.plants.length, "plant")}`}</p>}
    </Form>
  );
}

export const GIVES: [TraitKind, string][] = [["rating", "A level, as 1 to 5"], ["count", "A count"], ["size", "A size"], ["date", "A date"], ["percent", "A percent"], ["category", "A name, as a color"], ["presence", "Yes or no"], ["3D size", "A height or a volume"], ["from other traits", "Worked out from other traits"], ["not from images", "Measured in the field or the lab"], ["number", "Another number"]];
const HOW = [{ id: "later", name: "Decide later" }, { id: "people", name: "People rate or label images" }, { id: "model", name: "With a model" }, { id: "points", name: "From a flight" }, { id: "field", name: "From a table" }] as const;
type How = (typeof HOW)[number]["id"];
/** The ways a kind of trait can be measured. */
const waysFor = (kind: TraitKind) => HOW.filter((x) => (kind === "3D size" ? x.id !== "people" && x.id !== "model" : ["not from images", "from other traits"].includes(kind) ? ["later", "field"].includes(x.id) : x.id !== "points"));
/** What a plant of a made-up program gives for a trait added here: its middle, and how far accessions and then plants lie from it. */
const MIDDLE: Partial<Record<TraitKind, [number, number, number]>> = { rating: [3, 0.8, 0.5], count: [24, 6, 3], size: [18, 2.4, 1], percent: [50, 14, 6], "3D size": [2.4, 0.5, 0.2], number: [12, 2, 1], "not from images": [12, 2, 1], category: [1, 0.6, 0.2], presence: [0.5, 0.4, 0.1] };
const blank = (p: Program, id: string, crop: string, kind: TraitKind): Trait => ({ id, name: "", crop, kind, means: "", subject: null, unit: kind === "percent" ? "%" : "", value: null, level: kind === "date" ? 50 : 0, levels: kind === "rating" ? ["1", "2", "3", "4", "5"] : [], allowed: 0, of: [], mean: MIDDLE[kind]?.[0] ?? 0, between: MIDDLE[kind]?.[1] ?? 1, within: MIDDLE[kind]?.[2] ?? 0.5, confirmed: null, inDatabase: false, imageVersion: true, repeats: kind !== "date", examples: p.captures.length > 0 });

/** A trait as it is added, or as it is changed. */
export function TraitForm() {
  const { p, on, here } = useAbout();
  const old = here.ask === "Edit trait" ? index(p).trait.get(on?.id ?? "") : undefined;
  const [name, setName] = useState(old?.name ?? "");
  const [kind, setKind] = useState<TraitKind>(old?.kind ?? "rating");
  const [means, setMeans] = useState(old?.means ?? "");
  const [unit, setUnit] = useState(old?.unit ?? "");
  const [how, setHow] = useState<How>("later");
  const [crop, setCrop] = useState(old?.crop ?? p.crops[0]?.id ?? "");
  const [subject, setSubject] = useState(old?.subject ?? p.subjects.find((s) => s.crop === crop)?.id ?? "");
  const twin = p.traits.some((t) => t !== old && t.crop === crop && t.name.toLowerCase() === name.trim().toLowerCase());
  const needsUnit = ["size", "3D size"].includes(kind) && !unit.trim();
  const why = !name.trim() ? "Give it a name first" : twin ? "A trait of this crop has that name" : !means.trim() ? "Say what it means first" : needsUnit ? "Say its unit first" : old && name.trim() === old.name && kind === old.kind && means.trim() === old.means && unit.trim() === (old.unit ?? "") && subject === (old.subject ?? "") ? "Nothing is changed yet" : null;
  const save = () => {
    const id = old?.id ?? free(p.traits, slug(name));
    const of = subject || null;
    const s = index(p).subject.get(subject);
    const next: Trait = { ...(old ?? blank(p, id, crop, kind)), name: name.trim(), kind, means: means.trim(), unit: unit.trim() || (kind === "percent" ? "%" : ""), subject: of, value: s?.values[s.values.length - 1]?.id ?? null, levels: old?.levels ?? [] };
    const meant = old && old.means !== next.means;
    act(old ? "Edited" : "Added", ref("trait", id), (q) => ({
      traits: old ? withOne(q.traits, id, { ...next, ...(meant ? { confirmed: null, redefined: { from: old.means, on: q.today } } : {}) }) : [...q.traits, next],
      methods: old || how === "later" ? q.methods : [...q.methods, methodOf(next, { ...next, how, subject: of, of: [] } as never, [], q.subjects, null, 1, { by: q.me ?? "", on: q.today })],
    }));
    go({ page: "project/trait", of: id });
  };
  return (
    <Form title={old ? "Edit trait" : "Add trait"} main={old ? "Save" : "Add trait"} why={why} onMain={save} wide={600}>
      <Text name="Name" value={name} onText={setName} first wide />
      {p.crops.length > 1 && !old && <Ways name="Crop" all={cropsOf(p)} value={crop} onPick={setCrop} />}
      <Ways name="It gives" all={GIVES.map(([id, x]) => ({ id, name: x }))} value={kind} onPick={(x) => { setKind(x); if (!waysFor(x).some((y) => y.id === how)) setHow("later"); }} />
      <Text name="What it means, in the breeder's words" value={means} onText={setMeans} wide note={old && old.means !== means ? "A new meaning has to be confirmed again, and its results say what it was before" : undefined} />
      {["size", "3D size", "number", "not from images"].includes(kind) && <Text name="Unit" value={unit} onText={setUnit} hint={kind === "3D size" ? "m" : "mm"} />}
      {p.subjects.length > 0 && !["not from images", "from other traits", "3D size"].includes(kind) && <Ways name="Seen on images as" all={p.subjects.filter((s) => s.crop === crop || !s.crop).map((s) => ({ id: s.id, name: s.name }))} value={subject} onPick={setSubject} />}
      {!old && <Ways name="Measured" all={waysFor(kind)} value={how} onPick={setHow} />}
    </Form>
  );
}

const DRAWN: { id: Subject["drawn"]; name: string }[] = [{ id: "box", name: "Boxes" }, { id: "polygon", name: "Polygons" }, { id: "point", name: "Points" }, { id: "whole image", name: "The whole image" }];
const SEEN: [Scene, string][] = [["leaf", "Leaves"], ["branch", "Branches"], ["stems", "Stems"], ["tree", "Whole trees"], ["cluster", "Clusters"], ["fruit", "Fruit on a bench"], ["nuts", "Nuts on a bench"], ["row", "Rows"]];
/** What gets labeled, as it is added or changed. */
/** What a whole image is given for the kinds of trait a person says by looking at it. */
const WHOLE: Record<string, string> = { rating: "1, 2, 3, 4, 5", category: "", presence: "No, Yes" };
export function SubjectForm() {
  const { p, on, here } = useAbout();
  const old = here.ask === "Edit subject" ? index(p).subject.get(on?.id ?? "") : undefined;
  const bare = old ? undefined : p.traits.find((t) => t.subject === null && Object.keys(WHOLE).includes(t.kind));
  const [name, setName] = useState(old?.name ?? bare?.name ?? "");
  const [drawn, setDrawn] = useState<Subject["drawn"]>(old?.drawn ?? (bare ? "whole image" : "box"));
  const [values, setValues] = useState(old?.values.map((v) => v.name).join(", ") ?? WHOLE[bare?.kind ?? ""] ?? "");
  const scenes = SEEN.filter(([id]) => p.captures.some((c) => c.scene === id));
  const [scene, setScene] = useState<Scene>(old?.scene ?? [...p.captures].reverse().find((c) => c.scene !== "aerial")?.scene ?? "leaf");
  const crop = old?.crop ?? index(p).plant.get(p.captures.find((c) => c.scene === scene)?.plants[0] ?? "")?.crop ?? p.crops[0]?.id ?? "";
  const list = values.split(",").map((x) => x.trim()).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1));
  const held = old ? p.labelings.some((l) => l.subject === old.id) : false;
  const why = !name.trim() ? "Give it a name first" : p.subjects.some((s) => s !== old && s.crop === crop && s.name.toLowerCase() === name.trim().toLowerCase()) ? "A subject has that name" : new Set(list).size < list.length ? "Two values have one name" : list.length > 9 ? "Nine values at most, one for each key" : drawn === "whole image" && list.length < 2 ? "Say the levels or the names a whole image can have" : null;
  const save = () => {
    const id = old?.id ?? free(p.subjects, slug(name));
    const colors = list.length > 3 ? PALETTE.slice(3) : PALETTE;
    const next: Subject = { ...(old ?? { id, crop, color: PALETTE.find((x) => !p.subjects.some((y) => y.color === x)) ?? PALETTE[p.subjects.length % PALETTE.length], scene }), name: name.trim(), drawn, scene, values: list.map((x, i) => { const was = old && (old.values.find((v) => v.name === x) ?? (old.values.length === list.length ? old.values[i] : undefined)); return was ? { ...was, name: x, ...(was.name !== x ? { renamed: { from: was.name, on: p.today } } : {}) } : { id: `${id}-${slug(x)}`, name: x, key: /^\d$/.test(x) && list.every((y) => /^\d$/.test(y)) ? x : String(i + 1), color: colors[i % colors.length] }; }) };
    act(old ? "Edited" : "Added", ref("subject", id), (q) => ({ subjects: old ? q.subjects.map((s) => (s.id === id ? next : s)) : [...q.subjects, next], traits: old ? q.traits : q.traits.map((t) => (t.subject === null && t.crop === crop && !["not from images", "from other traits", "3D size"].includes(t.kind) && q.subjects.every((s) => s.crop !== crop) ? { ...t, subject: id, value: next.values[next.values.length - 1]?.id ?? null } : t)) }));
    go({ page: "annotate/subjects", of: id });
  };
  return (
    <Form title={old ? `Edit ${old.name.toLowerCase()}` : "New subject"} main="Save" why={why} onMain={save} wide={560}>
      <Text name="Name" value={name} onText={setName} first wide />
      <Ways name="Drawn with" all={DRAWN.map((x) => ({ ...x, why: held && x.id !== drawn ? "It has labels drawn the other way" : null }))} value={drawn} onPick={setDrawn} />
      <Text name="Values" value={values} onText={setValues} hint="Closed, open, spent" wide note={list.length ? `Keys 1 to ${list.length}` : drawn === "whole image" ? "With commas between them" : "With commas between them. Leave it empty where there is only one kind"} />
      {scenes.length > 1 && !old && <Ways name="On images of" all={scenes.map(([id, x]) => ({ id, name: x }))} value={scene} onPick={setScene} />}
    </Form>
  );
}

/** Find the plants of an orchard that has no list of them, on what was flown over it. */
export function FindPlants() {
  const { p, on } = useAbout();
  const o = index(p).orchard.get(on?.id ?? "") ?? p.orchards.find((x) => !x.listed);
  const all = o ? plantsSeen(p, o) : [];
  const r = p.rasters.find((x) => x.orchard === o?.id && x.here);
  const [most, setMost] = useState<"sure" | "all">("all");
  const n = all.length;
  const clear = all.filter((x) => x.plot % 14 !== 3).length;
  if (!o) return null;
  const taken = all.filter((x) => most === "all" || x.plot % 14 !== 3).map((x): Plant => (x.found ? { ...x, found: { ...x.found, reviewed: true } } : x));
  return (
    <Form title="Find plants" main={`Add ${several(taken.length, "plant")}`} onMain={done(() => act("Found the plants of", ref("orchard", o.id), (q) => ({
      orchards: withOne(q.orchards, o.id, { listed: true }),
      plants: [...q.plants.filter((x) => x.orchard !== o.id), ...taken],
      captures: q.captures.map((c) => (c.orchard === o.id && !c.plants.length ? { ...c, plants: taken.map((x) => x.id) } : c)),
    })))}>
      <Asks name="Seen on"><span>{r ? `${r.kind}, ${orchardName(p, o.id)}` : orchardName(p, o.id)}</span></Asks>
      <Ways name="Take" all={[{ id: "all", name: `All ${n} crowns` }, { id: "sure", name: `The ${clear} that are clear` }]} value={most} onPick={setMost} />
      <p className="note-in">Each gets a number along its row. They have no accession until one is given.</p>
    </Form>
  );
}

