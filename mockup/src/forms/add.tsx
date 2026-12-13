import { useState } from "react";

import { act, withOne } from "../app/act";
import { go } from "../app/store";
import { type Accession, byPlot, cropOn, DRAWS, index, levelsOf, methodOf, MIDDLE, newOrchard, orchardName, type Plant, plantsSeen, plotsOf, type Program, ref, type Scene, slug, type Subject, subjectFor, type Trait, type TraitKind, valuesOf, waiting, withCrop, mapsIn, type Drawn, isWhole } from "../program";
import { imagesIn } from "../states";
import { Asks, Finder, Form, Text, Ways } from "../ui/Form";
import { several, upper } from "../words";
import { done, numberIn, useAbout } from "./kit";

/** The dialogs that add an orchard, an accession, a crop, a trait or a subject, and those that change one. */

const free = (all: { id: string }[], id: string): string => { let n = 2; let at = id; while (all.some((x) => x.id === at)) at = `${id}-${n++}`; return at; };
/** The crops found, as choices. */
const cropsOf = (p: Program) => p.crops.filter((c) => c.found).map((c) => ({ id: c.id, name: c.name }));

/** The dialog that adds an orchard. */
export function AddOrchard() {
  const { p } = useAbout();
  const [name, setName] = useState("");
  const [from, setFrom] = useState<"rows" | "table" | "map">("rows");
  const [rows, setRows] = useState("");
  const [each, setEach] = useState("");
  const [crop, setCrop] = useState(p.crops[0]?.id ?? "");
  const [file, setFile] = useState<string>();
  const [r, n] = from === "rows" ? [numberIn(rows), numberIn(each)] : from === "table" && file ? [8, 15] : from === "map" ? [7, 18] : [null, null];
  const why = !name.trim() ? "Name it first" : p.orchards.some((o) => o.name === name.trim()) ? "Another orchard has this name" : from === "table" && !file ? "Select the table first" : !r || !n || r < 1 || n < 1 || r % 1 || n % 1 ? "Set both, from 1 up" : r * n > 20000 ? "Only 20,000 plants or less" : null;
  const images = waiting(p);
  const [match, setMatch] = useState<"yes" | "no">("yes");
  const mosaic = p.rasters.some((x) => x.kind === "Orthomosaic" && !p.orchards.some((o) => o.id === x.orchard && o.listed));
  return (
    <Form title="Add orchard" why={why} onMain={() => { if (!r || !n) return; const more = newOrchard(p, { name: name.trim(), rows: r, perRow: n, crop, accessions: from === "table" ? 12 : 0 }); const o = more.orchards[more.orchards.length - 1]; act("Added", ref("orchard", o.id), () => (match === "yes" && images.length ? { ...more, ...byPlot({ ...p, ...more }, images, o) } : more)); go({ page: "project/orchard", of: o.id }); }}>
      <Text name="Name" value={name} onText={setName} first wide />
      <Ways name="Plants" all={[{ id: "rows", name: "Rows" }, { id: "table", name: "From a table" }, ...(p.rasters.some((x) => x.kind === "Orthomosaic") ? [{ id: "map", name: "From an orthomosaic", why: mosaic ? null : "No orthomosaic of a new orchard" }] : [])]} value={from} onPick={(x) => setFrom(x as typeof from)} />
      {from === "rows" && <div className="pair"><Text name="Rows" value={rows} onText={setRows} hint="8" /><Text name="Columns" value={each} onText={setEach} hint="40" /></div>}
      {from === "rows" && r && n && !why ? <p className="note-in">{several(r * n, "plant")}</p> : null}
      {from === "table" && <Finder name="Tables" where="This computer, Downloads" all={[{ id: "new", name: "new orchard.csv", about: "120 plants" }]} value={file} onPick={setFile} />}
      {p.crops.length > 1 && <Ways name="Crop" all={cropsOf(p)} value={crop} onPick={setCrop} />}
      {images.length > 0 && <Ways name={`${several(imagesIn(images), "image")} with plot numbers in the file ${imagesIn(images) === 1 ? "name" : "names"}`} all={[{ id: "yes", name: "Match to this orchard" }, { id: "no", name: "Do not match" }]} value={match} onPick={setMatch} />}
    </Form>
  );
}

/** The dialog that adds an accession. */
export function AddAccession() {
  const { p, on } = useAbout();
  const [name, setName] = useState("");
  const here = on?.kind === "orchard" ? on.id : p.orchards[0]?.id;
  const [orchard, setOrchard] = useState(here);
  const [plots, setPlots] = useState("");
  const o = index(p).orchard.get(orchard ?? "");
  const own = new Set(plotsOf(plots));
  const plants = (index(p).plantsIn.get(orchard ?? "") ?? []).filter((x) => own.has(x.plot));
  const why = !name.trim() ? "Name it first" : p.accessions.some((a) => a.name === name.trim()) ? "Another accession has this name" : plots.trim() && !plants.length ? "No plants in these plots" : null;
  return (
    <Form title="Add accession" why={why} onMain={() => { const one: Accession = { id: free(p.accessions, `a-${slug(name)}`), name: name.trim(), crop: o?.crops[0] ?? p.crops[0]?.id ?? "", family: null }; act("Added", ref("accession", one.id), (q) => ({ accessions: [...q.accessions, one], plants: q.plants.map((x) => (plants.some((y) => y.id === x.id) ? { ...x, accession: one.id } : x)) })); go({ page: "project/orchards", by: "accession", of: one.id }); }}>
      <Text name="Name" value={name} onText={setName} first wide />
      {p.orchards.length > 1 && <Ways name="Orchard" all={p.orchards.map((x) => ({ id: x.id, name: orchardName(p, x.id) }))} value={orchard} onPick={setOrchard} />}
      <Text name="Plots" value={plots} onText={setPlots} hint="1-8, 41" note={plots.trim() ? several(plants.length, "plant") : "Not needed yet"} />
    </Form>
  );
}

/** The dialog that adds a crop. */
export function AddCrop() {
  const { p } = useAbout();
  const [name, setName] = useState("");
  const why = !name.trim() ? "Name it first" : p.crops.some((c) => c.name.toLowerCase() === name.trim().toLowerCase()) ? "Another crop has this name" : null;
  return (
    <Form title="Add crop" why={why} onMain={done(() => { const id = free(p.crops, slug(name)); act("Added", ref("crop", id), (q) => ({ crops: [...q.crops, { id, name: name.trim(), database: null, inApp: false, found: true }], ...(q.crops.length ? {} : { orchards: q.orchards.map((o) => (o.crops.length ? o : { ...o, crops: [id] })), plants: q.plants.map((x) => (x.crop ? x : { ...x, crop: id })), accessions: q.accessions.map((x) => (x.crop ? x : { ...x, crop: id })), traits: q.traits.map((x) => (x.crop ? x : { ...x, crop: id })), subjects: q.subjects.map((x) => (x.crop ? x : { ...x, crop: id })) }) })); })}>
      <Text name="Name" value={name} onText={setName} first wide />
      {!p.crops.length && p.plants.length > 0 && <p className="note-in">{`Set for all ${several(p.plants.length, "plant")}`}</p>}
    </Form>
  );
}

export const KINDS: [TraitKind, string][] = [["rating", "A level"], ["count", "A count"], ["size", "A size"], ["date", "A date"], ["percent", "A percent"], ["category", "A class"], ["presence", "Yes or no"], ["height or volume", "A height or volume"], ["from other traits", "From other traits"], ["from the field", "From the field"], ["number", "A number"]];
const HOW = [{ id: "people", name: "By people, from images" }, { id: "model", name: "With a model" }, { id: "points", name: "From a point cloud or height model" }, { id: "traits", name: "From other traits" }, { id: "field", name: "From the field" }, { id: "later", name: "Not yet" }] as const;
type How = (typeof HOW)[number]["id"];
/** The ways a kind of trait can be measured, the usual one first. */
const waysFor = (kind: TraitKind): How[] => (kind === "height or volume" ? ["points", "field", "later"] : kind === "from other traits" ? ["traits"] : kind === "from the field" || kind === "number" ? ["field", "later"] : ["people", "model", "field", "later"]);
/** A new trait of a crop and kind, with nothing yet set. */
const blank = (id: string, crop: string, kind: TraitKind): Trait => { const [mean, between, within] = MIDDLE[kind as keyof typeof MIDDLE] ?? [0, 1, 0.5]; return { id, name: "", crop, kind, means: "", subject: null, unit: "", value: null, level: kind === "date" ? 50 : 0, allowed: 0, of: [], mean, between, within, confirmed: null, inDatabase: false, imageVersion: true, repeats: kind !== "date", examples: false }; };
/** The names in a comma-separated list, each starting with a capital. */
const listed = (x: string) => x.split(",").map((y) => upper(y.trim())).filter(Boolean);
/** A subject's values under other names, each the value it was where it can be told. */
const renamed = (p: Program, old: Subject, named: string[]): Subject["values"] => valuesOf(old.id, named).map((v, i) => { const was = old.values.find((x) => x.name === v.name) ?? (old.values.length === named.length ? old.values[i] : undefined); return was ? { ...was, name: v.name, key: v.key, ...(was.name !== v.name ? { renamed: { from: was.name, on: p.today } } : {}) } : v; });
/** What a trait of a few names asks for, and what an empty box shows. */
const NAMED: Partial<Record<TraitKind, [string, string]>> = { category: ["Classes", "Upright, spreading, drooping"], date: ["Levels, from first to last", "Closed, open"], percent: ["Classes, the one measured last", "Green, yellow"] };

/** A trait as it is added, or as it is changed, with what is labeled for it. */
export function TraitForm() {
  const { p, on, here } = useAbout();
  const old = here.ask === "Edit trait" ? index(p).trait.get(on?.id ?? "") : undefined;
  const had = index(p).subject.get(old?.subject ?? "");
  const [name, setName] = useState(old?.name ?? "");
  const [kind, setKind] = useState<TraitKind>(old?.kind ?? "rating");
  const [means, setMeans] = useState(old?.means ?? "");
  const [unit, setUnit] = useState(old?.unit ?? "");
  const [picked, setHow] = useState<How>();
  const [crop, setCrop] = useState(old?.crop ?? p.crops[0]?.id ?? "");
  const [levels, setLevels] = useState<string[]>(old?.kind === "rating" ? levelsOf(p, old).map((v) => (v.name === v.key ? "" : v.name)) : Array.from({ length: 5 }, () => ""));
  const [names, setNames] = useState(had && old?.kind !== "rating" ? had.values.map((v) => v.name).join(", ") : "");
  const [seen, setSeen] = useState(had?.id ?? "new");
  const [thing, setThing] = useState(had?.name ?? "");
  const [way, setWay] = useState<Drawn>();
  const [of, setOf] = useState<string[]>(old?.of ?? []);
  const draws = DRAWS[kind];
  const whole = draws === "whole image";
  const drawn = whole ? draws : (way ?? draws);
  const how = picked && waysFor(kind).includes(picked) ? picked : waysFor(kind)[0];
  const fits = whole || !draws ? [] : p.subjects.filter((s) => s.crop === crop && !isWhole(p, s) && (NAMED[kind] ? s.values.length > 1 : true));
  const own = old && draws && had && isWhole(p, had) === whole ? had : fits.find((s) => s.id === seen);
  const asks = NAMED[kind];
  const values = kind === "rating" ? levels.map((x, i) => upper(x.trim()) || String(i + 1)) : kind === "presence" ? ["No", "Yes"] : asks && (!own || own === had) ? listed(names) : (own?.values.map((v) => v.name) ?? []);
  const others = p.traits.filter((t) => t !== old && t.crop === crop && !["date", "rating", "category", "presence", "from other traits"].includes(t.kind));
  const twin = p.traits.some((t) => t !== old && t.crop === crop && t.name.toLowerCase() === name.trim().toLowerCase());
  const id = old?.id ?? free(p.traits, slug(name));
  const what = upper((whole ? "" : thing.trim()) || name.trim());
  const subject: Subject | null = !draws || how === "field" ? null : own ? { ...own, values: values.length ? renamed(p, own, values) : own.values } : subjectFor(p.subjects, { id: free(p.subjects, slug(what)), name: what, crop, lies: drawn as Drawn, values, scene: [...p.captures].reverse().find((c) => c.scene !== "aerial" && cropOn(p, c) === crop)?.scene ?? "leaf" });
  const [first, second] = of.map((x) => index(p).trait.get(x));
  const next: Trait = { ...(old ?? blank(id, crop, kind)), name: name.trim(), kind, means: means.trim(), unit: kind === "percent" ? "%" : unit.trim(), subject: subject?.id ?? null, value: asks && subject ? (subject.values[subject.values.length - 1]?.id ?? null) : null, of: kind === "from other traits" ? of : [], ...(old ? {} : { confirmed: { by: p.me ?? "", on: p.today } }), ...(kind === "from other traits" && first && second ? { mean: first.mean / second.mean, between: first.mean / second.mean / 5, within: first.mean / second.mean / 12 } : {}) };
  const why = !name.trim() ? "Name it first" : twin ? "Another trait of this crop has this name" : !means.trim() ? "Add its definition first" : ["size", "height or volume"].includes(kind) && !unit.trim() ? "Set its unit first"
    : kind === "rating" && new Set(values.map((x) => x.toLowerCase())).size < values.length ? "Use different words for each level" : asks && how !== "field" && values.length < 2 ? `Add its ${asks[0].split(",")[0].toLowerCase()} first` : values.length > 9 ? "9 or less, one key for each"
    : kind === "from other traits" && others.length < 2 ? "Add the traits it uses first" : kind === "from other traits" && of.filter(Boolean).length < 2 ? "Select both traits first"
    : old && JSON.stringify([next, subject]) === JSON.stringify([old, had ?? null]) ? "Nothing is changed yet" : null;
  const labeled = !!had && p.labelings.some((l) => l.subject === had.id);
  const save = () => {
    const meant = old && old.means !== next.means;
    act(old ? "Edited" : "Added", ref("trait", id), (q) => ({
      traits: old ? withOne(q.traits, id, { ...next, ...(meant ? { confirmed: null, redefined: { from: old.means, on: q.today } } : {}) }) : [...q.traits, next],
      subjects: !subject ? q.subjects : q.subjects.some((s) => s.id === subject.id) ? q.subjects.map((s) => (s.id === subject.id ? subject : s)) : [...q.subjects, subject],
      methods: old || how === "later" ? q.methods : [...q.methods, { ...methodOf(next, { ...next, how } as never, of.map((x) => index(p).trait.get(x)?.name ?? ""), [...q.subjects, ...(subject ? [subject] : [])], null, 1, { by: q.me ?? "", on: q.today }, true, drawn), ...(how === "field" ? { steps: ["Import from a table"] } : {}) }],
    }));
    go({ page: "project/trait", of: id });
  };
  return (
    <Form title={old ? "Edit trait" : "Add trait"} main={old ? "Save" : "Add trait"} why={why} onMain={save} wide={600}>
      <Text name="Name" value={name} onText={setName} first wide hint="Leaf spot" />
      {p.crops.length > 1 && !old && <Ways name="Crop" all={cropsOf(p)} value={crop} onPick={setCrop} />}
      <Ways name="Value of a plant" all={KINDS.map(([x, words]) => ({ id: x, name: words, why: labeled && x !== kind ? "It has labels" : null }))} value={kind} onPick={setKind} />
      <Text name="Definition" value={means} onText={setMeans} wide hint="Percent of the leaf with spots" note={old && old.means !== means ? "Confirm the new definition before results use it" : undefined} />
      {kind === "rating" && <Asks name="Levels" note="Not needed yet">{levels.map((x, i) => <div key={i} className="step-in"><b>{i + 1}</b><input className="typed wide" aria-label={`Level ${i + 1}`} value={x} placeholder={i === 0 ? "Lowest" : i === levels.length - 1 ? "Highest" : ""} autoComplete="off" spellCheck={false} onChange={(e) => setLevels(levels.map((y, k) => (k === i ? e.target.value : y)))} /></div>)}{!labeled && <div className="chips"><button type="button" className="chip" aria-disabled={levels.length > 8 ? true : undefined} onClick={() => { if (levels.length < 9) setLevels([...levels, ""]); }}>Add level</button><button type="button" className="chip" aria-disabled={levels.length < 3 ? true : undefined} onClick={() => { if (levels.length > 2) setLevels(levels.slice(0, -1)); }}>Remove level</button></div>}</Asks>}
      {["size", "height or volume", "number", "from the field", "from other traits"].includes(kind) && <Text name="Unit" value={unit} onText={setUnit} hint={kind === "height or volume" ? "m" : "mm"} />}
      {draws && !whole && how !== "field" && (fits.length > 0 && <Ways name="Subject" all={[...fits.map((s) => ({ id: s.id, name: withCrop(p, s) })), { id: "new", name: "A new subject" }]} value={own?.id ?? "new"} onPick={setSeen} />)}
      {draws && !whole && how !== "field" && <div className="pair">{!own && <Text name="Subject" value={thing} onText={setThing} hint={name.trim() || "Leaf"} />}<Ways name="Label as" all={DRAWN.filter((x) => x.id !== "whole image" && (kind !== "size" || x.id !== "point"))} value={drawn as "box"} onPick={setWay} /></div>}
      {asks && how !== "field" && (!own || own === had) && <Text name={asks[0]} value={names} onText={setNames} wide hint={asks[1]} note="Use a comma between names" />}
      {kind === "from other traits" && others.length > 1 && <><Ways name="Divide" all={others.map((t) => ({ id: t.id, name: t.name, why: of[1] === t.id ? "In use below" : null }))} value={of[0]} onPick={(x) => setOf([x, of[1] ?? ""])} /><Ways name="By" all={others.map((t) => ({ id: t.id, name: t.name, why: of[0] === t.id ? "In use above" : null }))} value={of[1]} onPick={(x) => setOf([of[0] ?? "", x])} /></>}
      {!old && waysFor(kind).length > 1 && <Ways name="Method" all={HOW.filter((x) => waysFor(kind).includes(x.id)).map((x) => ({ id: x.id, name: x.name }))} value={how} onPick={setHow} />}
    </Form>
  );
}

export const DRAWN: { id: Drawn; name: string }[] = [{ id: "box", name: "Boxes" }, { id: "polygon", name: "Polygons" }, { id: "point", name: "Points" }, { id: "whole image", name: "The whole image" }];
const SEEN: [Scene, string][] = [["leaf", "Leaves"], ["branch", "Branches"], ["stems", "Stems"], ["tree", "Whole plants"], ["cluster", "Clusters"], ["fruit", "Fruit on a bench"], ["nuts", "Nut samples on a bench"], ["row", "Rows"], ["mosaic", "Orthomosaics"]];
/** What gets labeled, as it is added or changed. */
export function SubjectForm() {
  const { p, on, here } = useAbout();
  const old = here.ask === "Edit subject" ? index(p).subject.get(on?.id ?? "") : undefined;
  const [name, setName] = useState(old?.name ?? "");
  const [values, setValues] = useState(old?.values.map((v) => v.name).join(", ") ?? "");
  const [keys, setKeys] = useState(old?.points?.join(", ") ?? "");
  const every = [...p.captures, ...mapsIn(p)];
  const scenes = SEEN.filter(([id]) => every.some((c) => c.scene === id));
  const [scene, setScene] = useState<Scene>(old?.scene ?? [...p.captures].reverse().find((c) => c.scene !== "aerial")?.scene ?? "leaf");
  const from = every.find((c) => c.scene === scene);
  const crop = old?.crop ?? (from ? cropOn(p, from) : p.crops[0]?.id ?? "");
  const list = listed(values);
  const named = listed(keys);
  const why = !name.trim() ? "Name it first" : p.subjects.some((s) => s !== old && s.crop === crop && s.name.toLowerCase() === name.trim().toLowerCase()) ? "Another subject has this name" : new Set(list).size < list.length ? "Use a different name for each class" : new Set(named).size < named.length ? "Use a different name for each keypoint" : list.length > 9 ? "9 or less, one key for each" : null;
  const save = () => {
    const id = old?.id ?? free(p.subjects, slug(name));
    const made: Subject = old ? { ...old, name: name.trim(), scene, values: renamed(p, old, list) } : subjectFor(p.subjects, { id, name: name.trim(), crop, lies: "box", values: list, scene });
    const next: Subject = { ...made, points: named.length ? named : undefined };
    act(old ? "Edited" : "Added", ref("subject", id), (q) => ({ subjects: old ? q.subjects.map((s) => (s.id === id ? next : s)) : [...q.subjects, next] }));
    go({ page: "annotate/subjects", of: id });
  };
  return (
    <Form title={old ? `Edit ${old.name}` : "Add subject"} main="Save" why={why} onMain={save} wide={560}>
      <Text name="Name" value={name} onText={setName} first wide />
      <Text name="Classes" value={values} onText={setValues} hint="Closed, open, spent" wide note={list.length ? `Keys 1 to ${list.length}` : "Use a comma between names. Not needed for one class"} />
      <Text name="Keypoints" value={keys} onText={setKeys} hint="Base, tip" wide note={named.length ? `Marked in this order: ${named.join(", ").toLowerCase()}` : "Not needed. Use a comma between names"} />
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
    <Form title="Propose plants" main={`Add ${several(taken.length, "plant")}`} onMain={done(() => act("Proposed plants of", ref("orchard", o.id), (q) => ({
      orchards: withOne(q.orchards, o.id, { listed: true }),
      plants: [...q.plants.filter((x) => x.orchard !== o.id), ...taken],
      captures: q.captures.map((c) => (c.orchard === o.id && !c.plants.length ? { ...c, plants: taken.map((x) => x.id) } : c)),
    })))}>
      <Asks name="Seen on"><span>{r ? `${r.kind}, ${orchardName(p, o.id)}` : orchardName(p, o.id)}</span></Asks>
      <Ways name="Add" all={[{ id: "all", name: `All ${n}` }, { id: "sure", name: `Only the ${clear} that are clear` }]} value={most} onPick={setMost} />
      <p className="note-in">No accessions yet. Match them in a table or plot by plot.</p>
    </Form>
  );
}

