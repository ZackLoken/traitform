import { DRAWN } from "./add";
import { sizeOf } from "../draw/Picture";
import { useState } from "react";

import { act, withOne } from "../app/act";
import { go } from "../app/store";
import { answerKey, useAnswered } from "../app/work";
import { Crop, exampleOf } from "../pages/kit";
import { type CapturePlan, index, lastStep, later, type Trait, type Method, methodNow, nameOf, orchardName, plotName, type Program, type Ref, ref, grows, type Drawn, DRAWS } from "../program";
import { Asks, DayPick, Form, Text, Ticks, Ways } from "../ui/Form";
import { Name } from "../ui/said";
import { several } from "../words";
import { done, livingOf, numberIn, useAbout } from "./kit";
import { sayView, selectedOf } from "../app/View";

/** The dialogs of what is planned, how a trait is measured, what the agent is told, and what changed. */

/** Why a plant is kept, crossed or dropped. */
export function MarkPlants() {
  const { p, here, on } = useAbout();
  const mark = here.ask as "Keep" | "Cross" | "Drop";
  const [why, setWhy] = useState("");
  const plants = livingOf(p, on);
  const traits = p.traits.filter((t) => t.crop === plants[0]?.crop);
  const [trait, setTrait] = useState((traits.find((t) => t.id === here.of || here.by === `trait:${t.id}`) ?? traits[0])?.id ?? "");
  const own = new Set(plants.map((x) => x.id));
  const save = done(() => act(({ Keep: "Kept", Cross: "Crossed", Drop: "Dropped" } as const)[mark], on ?? null, (q) => ({
    selections: [...plants.map((x, i) => ({ id: `z${q.selections.length + q.done.length + 1 + i}`, plant: x.id, mark, trait, why: why.trim(), by: q.me ?? "", on: q.today })), ...q.selections.filter((z) => !own.has(z.plant))],
  })));
  return (
    <Form title={mark} main={mark} why={why.trim() ? null : "Add a note first"} onMain={save}>
      <p>{plants.length === 1 ? plotName(plants[0]) : several(plants.length, "plant")}</p>
      <Text name="Note" value={why} onText={setWhy} first wide />
      {traits.length > 1 && <Ways name="Trait" all={traits.slice(0, 8).map((t) => ({ id: t.id, name: t.name }))} value={trait} onPick={setTrait} />}
    </Form>
  );
}

const FROM: { id: CapturePlan["from"]; name: string; far: number; sides: number }[] = [{ id: "hand", name: "Handheld", far: 1.4, sides: 1 }, { id: "golf cart", name: "Cart", far: 2.2, sides: 2 }, { id: "drone", name: "Drone", far: 20, sides: 1 }];
/** A capture to plan: where, which traits, how and on which day. */
export function PlanCapture() {
  const { p, on, here } = useAbout();
  const trait = index(p).trait.get(on?.kind === "trait" || on?.kind === "result" ? on.id : "");
  const start = trait ? p.orchards.find((o) => grows(o, trait.crop)) : (index(p).orchard.get(on?.kind === "picked" ? on.id.split("/")[0] : (index(p).plant.get(on?.id ?? "")?.orchard ?? on?.id ?? "")) ?? index(p).orchard.get(here.of ?? ""));
  const [orchard, setOrchard] = useState((start ?? p.orchards[0])?.id ?? "");
  const [traits, setTraits] = useState<string[]>(trait ? [trait.id] : p.traits.length === 1 ? [p.traits[0].id] : []);
  const [from, setFrom] = useState<CapturePlan["from"]>("hand");
  const [when, setWhen] = useState<string>();
  const o = index(p).orchard.get(orchard);
  const all = p.traits.filter((t) => grows(o, t.crop) && t.kind !== "from the field" && t.kind !== "from other traits");
  const plants = livingOf(p, on?.kind === "picked" && on.id.startsWith(`${orchard}/`) ? on : ref("orchard", orchard)).filter((x) => x.state === "alive").length;
  const way = FROM.find((x) => x.id === from) ?? FROM[0];
  const why = !all.length ? "No trait here uses images" : !traits.length ? "Select a trait first" : !when ? "Select a date first" : null;
  const save = done(() => {
    const one: CapturePlan = { id: `y${p.capturePlans.length + p.done.length + 1}`, orchard, day: when ?? p.today, traits, plants, sides: way.sides, far: way.far, from, by: p.me ?? "", on: p.today };
    act("Planned capture:", ref("plan", one.id), (q) => ({ capturePlans: [...q.capturePlans, one].sort((a, b) => a.day.localeCompare(b.day)) }));
    go({ page: "home/capture", of: one.id });
  });
  return (
    <Form title="Plan capture" main="Save" why={why} onMain={save} wide={700}>
      {p.orchards.length > 1 && <Ways name="Orchard" all={p.orchards.map((x) => ({ id: x.id, name: orchardName(p, x.id) }))} value={orchard} onPick={(x) => { setOrchard(x); setTraits([]); }} />}
      <div className="half">
        <div>
          {all.length > 0 && <Ticks name="Traits" all={all.map((t) => ({ id: t.id, name: t.name }))} on={traits} onTick={setTraits} most={7} />}
          <Ways name="Camera" all={FROM} value={from} onPick={setFrom} />
        </div>
        <DayPick name="Date" value={when} near={later(p.today, 1)} onPick={setWhen} />
      </div>
      <p className="note-in">{`${several(plants, "plant")}, from ${way.far} m, ${way.sides === 1 ? "one image per plant" : "2 images per plant"}`}</p>
    </Form>
  );
}

const HOWS: { id: Method["how"]; name: string }[] = [{ id: "people", name: "By people, from images" }, { id: "model", name: "With a model" }, { id: "points", name: "From a point cloud or height model" }, { id: "traits", name: "From other traits" }, { id: "custom", name: "Custom steps" }, { id: "field", name: "From the field" }];
/** The usual steps of each way a trait is measured. */
const usual = (t: Trait): Record<Method["how"], string[]> => ({
  people: ["Label the images", lastStep(t)], model: ["Predict it on the images", lastStep(t)], points: ["Separate the plant in the point cloud", "The height of the ground under the plant", "Measure the height from bottom to top"],
  traits: ["Use the plant's values", "Divide one by the next"], custom: ["What to do first"], field: ["Import from a table"],
});
/** Change how a trait is measured. What a person saves is confirmed in their name. */
export function EditMethod() {
  const { p, on, here } = useAbout();
  const t = index(p).trait.get(on?.kind === "trait" || on?.kind === "result" ? on.id : (here.of ?? ""));
  const m = t && (p.methods.find((x) => x.trait === t.id && x.state === "proposed") ?? methodNow(p, t.id));
  const models = p.models.filter((x) => x.subject === t?.subject && x.record && x.state === "here");
  const [how, setHow] = useState<Method["how"]>(m?.how ?? "people");
  const [steps, setSteps] = useState<string[]>(m?.steps ?? (t ? usual(t).people : []));
  const [shape, setShape] = useState<Drawn>(m?.shape ?? DRAWS[t?.kind ?? "count"] ?? "box");
  const [sure, setSure] = useState(m?.threshold ? String(m.threshold) : "");
  const [model, setModel] = useState(m?.model ?? (models.find((x) => x.inUse) ?? models[0])?.id ?? "");
  if (!t) return null;
  const looks = !!t.subject && ["people", "model", "custom"].includes(how);
  const list = steps.map((x) => x.trim()).filter(Boolean);
  const [n, by] = [numberIn(sure), { by: p.me ?? "", on: p.today }];
  const reads = how === "model" || how === "custom";
  const same = m && m.state !== "proposed" && how === m.how && list.join("|") === m.steps.join("|") && (!looks || shape === m.shape) && (!reads || ((m.model ?? "") === model && (n ?? 0) === (m.threshold ?? 0)));
  const why = !list.length ? "Add a step first" : sure.trim() && (n === null || n < 0 || n > 1) ? "Set it from 0 to 1" : same ? "Nothing is changed yet" : null;
  const save = done(() => act("Edited the method of", ref("trait", t.id), (q) => {
    const version = Math.max(0, ...q.methods.filter((x) => x.trait === t.id).map((x) => x.version)) + 1;
    const next: Method = { id: `${t.id}-m${version}`, trait: t.id, version, how, shape: looks ? shape : null, steps: list, model: (reads && model) || null, made: by, state: "in use", why: "", threshold: how === "model" ? n : null };
    const others = q.methods.filter((x) => x.trait !== t.id || x.state !== "proposed").map((x) => (x.trait === t.id && x.state === "in use" ? { ...x, state: "earlier" as const } : x));
    return { methods: [...others, next], traits: withOne(q.traits, t.id, { confirmed: by, revoked: undefined, missing: undefined }) };
  }));
  return (
    <Form title={`Edit method of ${t.name}`} main="Save" why={why} wide={580} onMain={save}>
      <Ways name="Method" all={HOWS.filter((x) => x.id === how || x.id !== "points" || t.kind === "height or volume" || p.flights.length > 0)} value={how} onPick={(x) => { setHow(x); setSteps(x === m?.how ? m.steps : usual(t)[x]); }} />
      <div className="q" role="group" aria-label="Steps">
        <span className="q-name">Steps</span>
        {steps.map((x, i) => (
          <div key={i} className="step-in"><b>{i + 1}</b><input className="typed wide" aria-label={`Step ${i + 1}`} value={x} onChange={(e) => setSteps(steps.map((y, k) => (k === i ? e.target.value : y)))} /><button type="button" className="cmd icon" aria-label={`Remove step ${i + 1}`} data-tip="Remove" onClick={() => setSteps(steps.filter((_, k) => k !== i))}>×</button></div>
        ))}
        <button type="button" className="chip" onClick={() => setSteps([...steps, ""])}>Add step</button>
      </div>
      {looks && <Ways name="Label as" all={DRAWN} value={shape} onPick={setShape} />}
      {reads && models.length > 0 && <Ways name="Model" all={models.map((x) => ({ id: x.id, name: `Model ${x.n}, ${x.task}` }))} value={model} onPick={setModel} />}
      {reads && !models.length && <p className="note-in">No models yet</p>}
      {how === "model" && models.length > 0 && <Text name="Confidence threshold" value={sure} onText={setSure} hint="0.38" />}
      <p className="note-in">{p.evaluations.some((e) => e.trait === t.id) ? "Save also confirms it. Update and evaluate its results next." : "Save also confirms it"}</p>
    </Form>
  );
}

/** Give a step of the agent's plan other words, add one, or give one back with what to change. */
export function StepForm() {
  const { on } = useAbout();
  return on?.kind === "page" && on.id.startsWith("param:") ? <ReturnParameter id={on.id.slice(6)} /> : <PlanStep />;
}
/** Give a parameter the agent proposed back to it, in version 5, with what to change. */
function ReturnParameter({ id }: { id: string }) {
  const { here } = useAbout();
  const [text, setText] = useState("");
  const said = text.trim();
  const save = done(() => useAnswered.setState({ [answerKey(here.page, here.of, id)]: { note: said } }));
  return <Form title="Return" main="Return" why={said ? null : "Add what to change first"} onMain={save}><Text name="What to change" value={text} onText={setText} first wide /></Form>;
}
/** A step of the agent's plan given other words, added, or given back. */
function PlanStep() {
  const { p, on, here } = useAbout();
  const a = p.agentPlans.find((x) => x.id === here.of) ?? p.agentPlans[0];
  const s = a?.steps.find((x) => x.id === on?.id) ?? a?.steps.find((x) => x.state !== "done");
  const what = here.ask as "Edit step" | "Add step" | "Return";
  const [text, setText] = useState(what === "Edit step" ? (s?.name ?? "") : "");
  if (!a) return null;
  const said = text.trim();
  const why = !said ? (what === "Return" ? "Add what to change first" : "Name the step first") : what === "Edit step" && said === s?.name ? "Nothing is changed yet" : null;
  const save = done(() => act({ Return: "Returned a step of", "Add step": "Added a step to", "Edit step": "Edited a step of" }[what], ref("agentplan", a.id), (q) => ({
    agentPlans: withOne(q.agentPlans, a.id, {
      edited: q.me ?? "",
      steps: what === "Add step" ? [...a.steps, { id: `s${a.steps.length + q.done.length}`, name: said, needs: "", state: "next" }] : a.steps.map((x) => (x.id !== s?.id ? x : what === "Return" ? { ...x, state: "paused", why: said, on: undefined } : { ...x, name: said, state: x.state === "skipped" || x.state === "paused" ? "next" : x.state, why: undefined })),
    }),
    chats: what === "Return" ? q.chats.map((c) => (c.id === a.chat ? { ...c, messages: [...c.messages, { from: "person" as const, text: [`${s?.name}: ${said}`] }] } : c)) : q.chats,
  })));
  return (
    <Form title={what} main={what === "Return" ? "Return" : "Save"} why={why} onMain={save}>
      {what === "Return" && <p>{s?.name}</p>}
      <Text name={what === "Return" ? "What to change" : "The step"} value={text} onText={setText} first wide />
    </Form>
  );
}
/** The dialog that keeps what is in view under a name, which the view's menu then puts in view in one click. */
export function SaveView() {
  const { p, here } = useAbout();
  const [text, setText] = useState(sayView(p, here));
  const said = text.trim();
  const id = `view${p.views.length + p.done.length + 1}`;
  const selected = selectedOf(here);
  const save = done(() => act("Saved the view", ref("view", id), (q) => ({ views: [...q.views, { id, name: said, selected, by: q.me ?? "", on: q.today }] })));
  return <Form title="Save view" main="Save" why={!said ? "Name the view first" : p.views.some((x) => x.name === said) ? "A saved view has this name" : null} onMain={save}><Text name="Name" value={text} onText={setText} first wide /></Form>;
}
/** The dialog that adds an instruction for the agent, or edits one. */
export function InstructionForm() {
  const { p, on } = useAbout();
  const x = p.instructions.find((y) => y.id === on?.id);
  const offered = on?.kind === "chat" && on.id.startsWith("offer ") ? on.id.slice(6) : "";
  const [text, setText] = useState(x?.text ?? offered);
  const id = x?.id ?? `i${p.instructions.length + p.done.length + 1}`;
  const said = text.trim();
  const save = done(() => act(x ? "Edited an instruction:" : "Added an instruction:", ref("instruction", id), (q) => ({
    instructions: x ? q.instructions.map((y) => (y.id === x.id ? { ...y, text: said, edited: { by: q.me ?? "", on: q.today }, against: undefined } : y.against === x.id ? { ...y, against: undefined } : y)) : [...q.instructions, { id, text: said, by: q.me ?? "", on: q.today }],
  })));
  return <Form title={x ? "Edit instruction" : "Add instruction"} main="Save" why={!said ? "Add the instruction first" : said === x?.text ? "Nothing is changed yet" : null} onMain={save}><Text name="Instruction" value={text} onText={setText} first wide /></Form>;
}

interface Other { name: string; of?: Ref; from?: string; to?: string }
/** What changed of a thing since it was last read or last said, one line for each. */
export function changedOf(p: Program, on: Ref | null | undefined): Other[] {
  const at = index(p);
  if (!on) return [];
  switch (on.kind) {
    case "database": return (p.databases.find((d) => d.id === on.id)?.changes ?? []).map((c) => ({ name: "", of: ref("plant", c.plant), to: c.what }));
    case "trait": case "result": { const t = at.trait.get(on.id); return t?.redefined ? [{ name: "Definition", from: t.redefined.from, to: t.means }] : []; }
    case "accession": { const a = at.accession.get(on.id); return a?.renamed ? [{ name: "Name", from: a.renamed.from, to: a.name }] : []; }
    case "family": { const f = at.family.get(on.id); return f?.changed ? [{ name: "Parents", from: f.changed.from, to: nameOf(p, on) }] : []; }
    case "subject": return (at.subject.get(on.id)?.values ?? []).flatMap((v) => (v.renamed ? [{ name: `Class ${v.key}`, from: v.renamed.from, to: v.name }] : []));
    case "dataset": { const d = at.dataset.get(on.id); return d?.changed ? [{ name: "Files", to: `${several(d.changed.files, "file")} changed since` }] : []; }
    case "reference": { const r = p.references.find((x) => x.id === on.id); return r?.changed ? r.rows.slice(0, r.changed.rows).map((x) => ({ name: "", of: ref("plant", x.plant), from: (x.value * 0.96).toFixed(1), to: String(x.value) })) : []; }
    case "raster": { const r = at.raster.get(on.id); return r?.redone ? [{ name: "File", to: "Reprocessed from the same images" }] : []; }
    case "image": { const m = p.notes.get(on.id)?.plant; return m && m.app !== undefined ? [{ name: "Plant", from: `Plot ${m.app}`, to: plotName(at.plant.get(m.id) as never) }] : []; }
    case "orchard": return at.orchard.get(on.id)?.changed ? [{ name: "Plant positions", to: "Measured again" }] : [];
    case "export": return (p.exports.find((x) => x.id === on.id)?.changed ?? []).map((x) => ({ name: x }));
    default: return [];
  }
}
/** The dialog that shows what changed in a thing, each change from what to what. */
export function Changes() {
  const { p, on } = useAbout();
  return <Form title="What changed" wide={560} reads>{on && <p><b>{nameOf(p, on)}</b></p>}<div className="was">{changedOf(p, on).map((x, i) => <div key={i}><span>{x.of ? <Name of={x.of} /> : x.name}</span><span>{x.from && <s>{x.from}</s>}{x.to && <b>{x.to}</b>}</span></div>)}</div></Form>;
}

/** Ask a person to label images by themselves, so that two people's answers can be laid beside each other. */
export function RequestLabels() {
  const { p, on, v } = useAbout();
  const own = p.labelings.filter((l) => !l.second && !l.asked && v.captures.some((c) => c.id === l.capture)).sort((a, b) => b.on.localeCompare(a.on));
  const [id, setId] = useState((own.find((l) => l.id === on?.id) ?? own[0])?.id ?? "");
  const l = own.find((x) => x.id === id);
  const others = p.people.filter((x) => x.id !== l?.by && x.id !== p.me);
  const [who, setWho] = useState(others[0]?.id ?? "new");
  const [name, setName] = useState("");
  const n = Math.min(60, l?.completed ?? 0);
  const why = !l ? "Label images first" : !n ? "Complete one image first" : who === "new" && !name.trim() ? "Name the person first" : null;
  const save = done(() => { if (l) act("Requested labels of", ref("labeling", l.id), (q) => {
    const by = who === "new" ? `p${q.people.length + 1}` : who;
    return { people: who === "new" ? [...q.people, { id: by, name: name.trim(), team: "", maySend: false }] : q.people, labelings: withOne(q.labelings, l.id, { asked: { by, on: q.today, images: n } }) };
  }); });
  return (
    <Form title="Request labels" main="Request" why={why} wide={560} onMain={save}>
      {own.length > 1 && <Ways name="Images" all={own.map((x) => ({ id: x.id, name: nameOf(p, ref("labeling", x.id)) }))} value={id} onPick={setId} />}
      {own.length === 1 && <Asks name="Images"><span>{nameOf(p, ref("labeling", own[0].id))}</span></Asks>}
      <Ways name="Person" all={[...others.map((x) => ({ id: x.id, name: nameOf(p, ref("person", x.id)) })), { id: "new", name: "Another person" }]} value={who} onPick={setWho} />
      {who === "new" && <Text name="Name" value={name} onText={setName} wide />}
      {l && <p className="note-in">{`${several(n, "image")}. Your labels are not shown to them.`}</p>}
    </Form>
  );
}

/** How near a thing has to be to show on an image, by a distance that drags. */
export function Distance({ trait }: { trait: string }) {
  const { p } = useAbout();
  const t = index(p).trait.get(trait);
  const s = index(p).subject.get(t?.subject ?? "");
  const [far, setFar] = useState(1.4);
  const seen = s && exampleOf(p, s, s.values.length ? s.values.length - 1 : -1);
  if (!seen) return null;
  const [w, h] = sizeOf(p, seen.id);
  const wide = seen.at ? Math.max(150, seen.size * 1.6) : Math.min(w, h);
  const dots = (wide * 1.4) / far;
  const most = Math.ceil((wide * 1.4) / 30);
  return (
    <div className="distance">
      <div className="distance-at"><Crop id={seen.id} at={seen.at ?? [w / 2, h / 2]} wide={wide} dots={dots} /></div>
      <p className="soft note-in">{`${s.name} at this camera distance: ${dots < 65 ? "too small to see" : dots < 100 ? "hard to see" : "clear to see"}`}</p>
      <label className="q"><span className="q-name">{`Camera distance, ${far.toFixed(1)} m`}</span><input type="range" aria-label="Distance" min={0.6} max={most} step={0.1} value={far} onChange={(e) => setFar(Number(e.target.value))} /></label>
    </div>
  );
}
