import { methodMade, readOfYear } from "./results";
import type { To } from "../app/here";
import { day } from "./dates";
import { plantsFor } from "./picked";
import { whereOf } from "./images";
import { index, shared, imageOf } from "./look-up";
import { once } from "./memo";
import { manyOf } from "./tasks";
import type { Accession, Family, Kind, Model, Plant, Program, Ref, Run, Subject, Sweep, Trait } from "./types";
import { ref } from "./types";

/** What a thing is called, where it opens, and what it rests on. Each link is stated once, on the side that rests on the other. */

const familyName = (f: Family): string => (f.pollen ? `${f.seed} × ${f.pollen}` : `${f.seed}, open pollinated`);
/** A trait or a subject with its crop after it where two crops have one of the same name. */
export const withCrop = (p: Program, x: Trait | Subject): string => {
  const all: { name: string }[] = "means" in x ? p.traits : p.subjects;
  return shared(all.map((y) => y.name), x.name) ? `${x.name}, ${index(p).crop.get(x.crop)?.name}` : x.name;
};
/** A subject as it stands behind a model's or a run's number. */
export const subjectName = (p: Program, id: string): string => {
  const s = index(p).subject.get(id) as Subject;
  return shared(p.subjects.map((y) => y.name), s.name) ? `${index(p).crop.get(s.crop)?.name} ${s.name.toLowerCase()}` : s.name;
};
/** The name of a plant's plot, with its place in the plot where it shares one. */
export const plotName = (x: Plant): string => `Plot ${x.plot}${x.of > 1 ? `.${x.nth}` : ""}`;
/** The name of a farm. */
export const farmName = (p: Program, id: string): string => p.farms.find((f) => f.id === id)?.name ?? "";
/** The name of an orchard, with its farm where another orchard has the same name. */
export const orchardName = (p: Program, id: string): string => {
  const o = index(p).orchard.get(id);
  return o ? `${o.name}${p.orchards.some((x) => x !== o && x.name === o.name) ? `, ${farmName(p, o.farm)}` : ""}` : "";
};
/** The name of a person, of the agent or of SAM. */
export const personName = (p: Program, id: string): string => (id === "agent" ? "Agent" : id === "sam" ? "SAM" : (index(p).person.get(id)?.name ?? ""));
/** The name of a run or a sweep. */
const runName = (p: Program, x: Run | Sweep): string => `${"trials" in x ? "Sweep" : "Run"} ${x.n}, ${subjectName(p, x.subject)}`;
/** The name of a model. */
export const modelName = (p: Program, m: Model): string => `Model ${m.n}, ${subjectName(p, m.subject)}`;
/** A thing by its id. */
const find = <T extends { id: string }>(all: T[], id: string): T | undefined => all.find((x) => x.id === id);

/** The name of a thing, and of one that was taken out, the name it had. */
export const nameOf = (p: Program, r: Ref): string => called(p, r) || (p.removed.find((x) => x.of.kind === r.kind && x.of.id === r.id)?.name ?? "");
/** Whether a thing can still be opened by its name. */
export const isHere = (p: Program, r: Ref): boolean => !!called(p, r);
/** The name of a thing, by its kind. */
function called(p: Program, { kind, id }: Ref): string {
  const at = index(p);
  switch (kind) {
    case "institution": return p.institution?.name ?? "";
    case "view": return find(p.views, id)?.name ?? "";
    case "database": return find(p.databases, id)?.name ?? "";
    case "app": return p.app?.name ?? "";
    case "crop": return at.crop.get(id)?.name ?? "";
    case "farm": return farmName(p, id);
    case "orchard": return orchardName(p, id);
    case "block": return `${orchardName(p, id.split("/")[0])}, block ${id.split("/")[1]}`;
    case "plant": { const x = at.plant.get(id); return x ? (p.orchards.length > 1 ? `${plotName(x)}, ${orchardName(p, x.orchard)}` : plotName(x)) : ""; }
    case "accession": return at.accession.get(id)?.name ?? "";
    case "family": { const f = at.family.get(id); return f ? familyName(f) : ""; }
    case "person": { const x = at.person.get(id); return x ? (shared(p.people.map((y) => y.name), x.name) ? `${x.name}, ${x.team}` : x.name) : personName(p, id); }
    case "dataset": { const d = at.dataset.get(id); return d ? (shared(p.datasets.map((y) => y.name), d.name) ? `${d.name}, in ${d.place}` : d.name) : ""; }
    case "capture": { const c = at.capture.get(id); return c?.within ? nameOf(p, ref("raster", id)) : c ? `${day(c.day)}, ${c.orchard ? orchardName(p, c.orchard) : "no orchard yet"}` : ""; }
    case "flight": { const f = at.flight.get(id); return f ? `${day(f.day)}, flight ${f.n}` : ""; }
    case "camera": return at.camera.get(id)?.name || "Unknown camera";
    case "image": return imageOf(p, id)?.name ?? "";
    case "raster": { const r = at.raster.get(id); return r ? `${r.kind}, ${day(r.day)}, ${orchardName(p, r.orchard)}` : ""; }
    case "sample": { const s = at.sample.get(id); return s ? `Sample ${s.n}, collected ${day(s.collected)}` : ""; }
    case "plan": { const x = find(p.capturePlans, id); return x ? `${day(x.day)}, ${orchardName(p, x.orchard)}` : ""; }
    case "subject": { const s = at.subject.get(id); return s ? withCrop(p, s) : ""; }
    case "trait": case "result": { const t = at.trait.get(id); return t ? withCrop(p, t) : ""; }
    case "method": { const m = at.method.get(id); return m ? `Method ${m.version}, ${nameOf(p, ref("trait", m.trait))}` : ""; }
    case "labeling": {
      const l = find(p.labelings, id);
      if (!l) return "";
      const twins = p.labelings.filter((x) => x.subject === l.subject && x.capture === l.capture);
      const apart = twins.length < 2 ? "" : new Set(twins.map((x) => x.shape)).size > 1 ? `, ${manyOf(l.shape)}` : new Set(twins.map((x) => x.on)).size > 1 ? `, labeled ${day(l.on)}` : `, ${twins.indexOf(l) + 1} of ${twins.length}`;
      return `${nameOf(p, ref("subject", l.subject))} on ${nameOf(p, ref("capture", l.capture))}${apart}`;
    }
    case "proposals": { const q = find(p.proposals, id); return q ? `${personName(p, q.by)}, ${day(q.on)}` : ""; }
    case "run": { const r = at.run.get(id); return r ? runName(p, r) : ""; }
    case "sweep": { const w = find(p.sweeps, id); return w ? runName(p, w) : ""; }
    case "model": { const m = at.model.get(id); return m ? modelName(p, m) : ""; }
    case "inference": { const x = at.inference.get(id); const m = x && at.model.get(x.model); if (!x || !m) return ""; return `${modelName(p, m)}, ${day(x.on)}`; }
    case "evaluation": { const e = find(p.evaluations, id); return e ? `${nameOf(p, ref("trait", e.trait))}, ${day(e.on)}` : ""; }
    case "reference": { const r = find(p.references, id); return r ? `${r.name}, ${day(r.on)}` : ""; }
    case "export": { const x = find(p.exports, id); return x ? `${x.name}, ${day(x.on)}` : ""; }
    case "selection": { const z = find(p.selections, id); return z ? `${z.mark}, ${nameOf(p, ref("plant", z.plant))}` : ""; }
    case "agentplan": { const a = find(p.agentPlans, id); return a ? `${a.name}, ${day(a.on)}` : ""; }
    case "chat": { const h = find(p.chats, id); return h ? `${h.name}, ${day(h.on)}` : ""; }
    case "instruction": return find(p.instructions, id)?.text ?? "";
    case "file": { const f = find(p.files, id); return f ? (shared(p.files.map((y) => y.name), f.name) ? `${f.name}, in ${f.folder}` : f.name) : ""; }
    case "report": { const n = find(p.reports, id); return n ? `Problem report, ${day(n.on)}` : ""; }
    case "picked": { const [o, words] = id.split("/"); const n = plantsFor(p, { kind, id }).length; return n === 1 ? `Plot ${words}${p.orchards.length > 1 ? `, ${orchardName(p, o)}` : ""}` : `${n.toLocaleString("en-US")} plants${p.orchards.length > 1 ? `, ${orchardName(p, o)}` : ""}`; }
    case "removed": return find(p.removed, id)?.name ?? "";
    case "flag": return find(p.flags, id)?.text ?? "";
    default: return id;
  }
}

/** The page a thing opens on. */
export function pageOf(p: Program, { kind, id }: Ref): To {
  const at = index(p);
  switch (kind) {
    case "institution": return { page: "home/settings" };
    case "view": return { page: "views", of: id };
    case "database": case "app": return { page: "home/settings", of: id };
    case "crop": return { page: "home/traits", crops: [id] };
    case "farm": return { page: "home/orchards", farms: [id] };
    case "orchard": return { page: "home/orchard", of: id };
    case "block": return { page: "home/orchard", of: id.split("/")[0], by: "block" };
    case "plant": return { page: "home/plant", of: id };
    case "accession": return { page: "home/orchards", by: "accession", of: id };
    case "family": return { page: "home/orchards", by: "family", of: id };
    case "person": return { page: "home/history", filter: [`by:${id}`] };
    case "dataset": return { page: "home/images", of: id };
    case "capture": return at.capture.get(id)?.within ? { page: "annotate/image", of: id } : { page: "home/images", by: "image", of: id };
    case "flight": return { page: "home/images", by: "flight", of: id };
    case "camera": return { page: "home/images", by: "camera", of: id };
    case "image": return { page: "annotate/image", of: id };
    case "raster": return at.raster.get(id)?.kind === "Orthomosaic" ? { page: "annotate/image", of: id } : { page: "annotate/cloud", of: id };
    case "sample": { const s = at.sample.get(id); return s?.plant ? { page: "home/plant", of: s.plant } : { page: "home/images", by: "sample", of: id }; }
    case "plan": return { page: "home/capture", of: id };
    case "subject": return { page: "annotate/subjects", of: id };
    case "trait": return { page: "home/trait", of: id };
    case "method": { const m = at.method.get(id); return { page: "home/trait", of: m?.trait, at: id }; }
    case "labeling": return { page: "annotate/labels", of: id };
    case "proposals": return { page: "annotate/queue", of: id };
    case "run": case "sweep": return { page: "training/run", of: id };
    case "model": return { page: "training/model", of: id };
    case "inference": return { page: "inference/runs", of: id };
    case "evaluation": return { page: "results/evaluation", of: id };
    case "reference": return { page: "home/reference", of: id };
    case "result": return { page: "results/trait", of: id };
    case "export": return { page: "results/exports", of: id };
    case "selection": return { page: "results/selections", of: id };
    case "agentplan": return { page: "home/plan", of: id };
    case "instruction": return { page: "home/plan", at: id };
    case "chat": return { page: "home/plan", panes: ["agent"] };
    case "file": return { page: "home/files", of: id };
    case "flag": { const f = find(p.flags, id); return { page: "annotate/image", of: f?.image, subject: f?.subject, at: f?.shape ?? undefined }; }
    default: return { page: id };
  }
}

/** The plant database of a crop. */
const databaseOf = (p: Program, crop?: string): Ref | null => { const db = index(p).crop.get(crop ?? "")?.database; return db ? ref("database", db) : null; };
/** What each kind of thing rests on. A thing there are tens of thousands of is counted, never listed. */
const RESTS: Partial<Record<Kind, (p: Program, id: string) => (Ref | null | undefined)[]>> = {
  orchard: (p, id) => { const o = index(p).orchard.get(id); return [databaseOf(p, o?.crops[0])]; },
  plant: (p, id) => { const x = index(p).plant.get(id); return x ? [ref("orchard", x.orchard), x.accession ? ref("accession", x.accession) : null, databaseOf(p, x.crop)] : []; },
  accession: (p, id) => { const a = index(p).accession.get(id) as Accession | undefined; return a ? [ref("crop", a.crop), a.family ? ref("family", a.family) : null, databaseOf(p, a.crop)] : []; },
  capture: (p, id) => { const c = index(p).capture.get(id); return c ? [ref("dataset", c.dataset), c.orchard ? ref("orchard", c.orchard) : null, ref("camera", c.camera), c.flight ? ref("flight", c.flight) : null] : []; },
  flight: (p, id) => { const f = index(p).flight.get(id); return f ? [ref("dataset", f.dataset), ...f.orchards.map((o) => ref("orchard", o))] : []; },
  image: (_, id) => [ref("capture", whereOf(id)[0])],
  raster: (p, id) => { const r = index(p).raster.get(id); return r ? [ref("flight", r.flight), ref("orchard", r.orchard)] : []; },
  plan: (p, id) => { const x = find(p.capturePlans, id); return x ? [ref("orchard", x.orchard), ...x.traits.map((t) => ref("trait", t))] : []; },
  crop: (p, id) => [databaseOf(p, id)],
  trait: (p, id) => { const t = index(p).trait.get(id); return t ? [ref("crop", t.crop), t.subject ? ref("subject", t.subject) : null, ...t.of.map((o) => ref("trait", o))] : []; },
  method: (p, id) => { const m = index(p).method.get(id); const s = m?.shape ? index(p).trait.get(m.trait)?.subject : null; return m ? [ref("trait", m.trait), m.model ? ref("model", m.model) : null, s ? ref("subject", s) : null] : []; },
  labeling: (p, id) => { const l = find(p.labelings, id); return l ? [ref("capture", l.capture), ref("subject", l.subject)] : []; },
  proposals: (p, id) => { const q = find(p.proposals, id); return q ? [ref("capture", q.capture), ref("subject", q.subject)] : []; },
  run: (p, id) => { const r = index(p).run.get(id); return r ? [ref("trait", r.trait), ref("subject", r.subject), ...r.labelings.map((l) => ref("labeling", l))] : []; },
  sweep: (p, id) => { const w = find(p.sweeps, id); return w ? [ref("trait", w.trait)] : []; },
  model: (p, id) => { const m = index(p).model.get(id); return m?.run ? [ref("run", m.run)] : []; },
  inference: (p, id) => { const x = index(p).inference.get(id); return x ? [ref("model", x.model), ref("subject", index(p).model.get(x.model)?.subject ?? ""), ...x.captures.map((c) => ref("capture", c))] : []; },
  evaluation: (p, id) => { const e = find(p.evaluations, id); return e ? [ref("method", e.method), p.references.some((r) => r.id === e.against) ? ref("reference", e.against) : null] : []; },
  reference: (p, id) => { const r = find(p.references, id); return r ? [ref("trait", r.trait)] : []; },
  result: (p, id) => { const m = methodMade(p, id); return [m ? ref("method", m.id) : ref("trait", id), ...(m?.model ? p.inferences.filter((x) => x.model === m.model).map((x) => ref("inference", x.id)) : [])]; },
  export: (p, id) => { const x = find(p.exports, id); if (!x) return []; const m = x.of.kind === "result" ? methodMade(p, x.of.id) : undefined; const read = x.of.kind === "result" && x.years.length ? readOfYear(p, x.of.id, Math.max(...x.years)) : undefined; return [x.of, m ? ref("method", m.id) : null, read ? ref("inference", read.id) : null]; },
  selection: (p, id) => { const z = find(p.selections, id); return z ? [ref("plant", z.plant)] : []; },
  agentplan: (p, id) => { const a = find(p.agentPlans, id); return a ? [ref("chat", a.chat), ...a.steps.map((s) => s.on)] : []; },
  file: (p, id) => [find(p.files, id)?.of],
};
/** The key of a thing: its kind and its id. */
export const keyOf = (r: Ref): string => `${r.kind}:${r.id}`;
/** Whether two references name the same thing. */
export const same = (a?: Ref | null, b?: Ref | null): boolean => !!a && !!b && keyOf(a) === keyOf(b);

/** What a thing was made from, the nearest first. */
export const sourceOf = (p: Program, r: Ref): Ref[] => {
  const all = (RESTS[r.kind]?.(p, r.id) ?? []).filter((x): x is Ref => !!x?.id);
  return [...new Map(all.map((x) => [keyOf(x), x])).values()];
};
/** The links of a part to the whole it is a part of, which are no use of the whole: a capture of its dataset, labels of their subject, a file of its export. */
const PARTS: Partial<Record<Kind, Kind[]>> = { capture: ["dataset"], labeling: ["subject", "capture"], proposals: ["subject", "capture"], file: ["export"] };
/** What was made from a thing and uses it, its own parts left out; a dataset is used by what uses its dates. */
export const usedBy = (p: Program, r: Ref): Ref[] =>
  r.kind === "dataset" ? [...new Map(p.captures.filter((c) => c.dataset === r.id).flatMap((c) => usedBy(p, ref("capture", c.id))).map((x) => [keyOf(x), x])).values()] : once(p, "used by", () => {
    const used = new Map<string, Ref[]>();
    const listed: [Kind, { id: string }[]][] = [
      ["orchard", p.orchards], ["accession", p.accessions], ["capture", p.captures], ["flight", p.flights], ["raster", p.rasters], ["plan", p.capturePlans], ["trait", p.traits], ["method", p.methods], ["labeling", p.labelings], ["proposals", p.proposals],
      ["run", p.runs], ["sweep", p.sweeps], ["model", p.models], ["inference", p.inferences], ["evaluation", p.evaluations], ["reference", p.references], ["result", p.traits.filter((t) => p.methods.some((m) => m.trait === t.id))], ["export", p.exports], ["selection", p.selections], ["agentplan", p.agentPlans], ["file", p.files],
    ];
    for (const [kind, all] of listed)
      for (const x of all) for (const on of sourceOf(p, ref(kind, x.id))) if (!PARTS[kind]?.includes(on.kind)) used.set(keyOf(on), [...(used.get(keyOf(on)) ?? []), ref(kind, x.id)]);
    return used;
  }).get(keyOf(r)) ?? [];
