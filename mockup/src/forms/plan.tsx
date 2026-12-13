import { DRAWN } from "./add";
import { sizeOf } from "../draw/Picture";
import { useState } from "react";

import { act, withOne } from "../app/act";
import { go } from "../app/store";
import { Crop, exampleOf } from "../pages/kit";
import { type CapturePlan, index, later, type Method, methodNow, nameOf, orchardName, plotName, type Program, type Ref, ref, grows, type Drawn, DRAWS } from "../program";
import { Asks, DayPick, Form, Text, Ticks, Ways } from "../ui/Form";
import { Name } from "../ui/said";
import { several } from "../words";
import { done, livingOf, numberIn, useAbout } from "./kit";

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
  const save = done(() => act(`Marked ${mark.toLowerCase()}:`, on ?? null, (q) => ({
    selections: [...plants.map((x, i) => ({ id: `z${q.selections.length + q.done.length + 1 + i}`, plant: x.id, mark, trait, why: why.trim(), by: q.me ?? "", on: q.today })), ...q.selections.filter((z) => !own.has(z.plant))],
  })));
  return (
    <Form title={`${mark} ${plants.length === 1 ? plotName(plants[0]).toLowerCase() : several(plants.length, "plant")}`} main={mark} why={why.trim() ? null : "Say why first"} onMain={save}>
      <Text name="Why" value={why} onText={setWhy} first wide />
      {traits.length > 1 && <Ways name="For its" all={traits.slice(0, 8).map((t) => ({ id: t.id, name: t.name }))} value={trait} onPick={setTrait} />}
    </Form>
  );
}

const FROM: { id: CapturePlan["from"]; name: string; far: number; sides: number }[] = [{ id: "hand", name: "By hand", far: 1.4, sides: 1 }, { id: "golf cart", name: "From a golf cart", far: 2.2, sides: 2 }, { id: "drone", name: "By drone", far: 20, sides: 1 }];
/** A visit to photograph: where, which traits, how and on which day. */
export function PlanCapture() {
  const { p, on, here } = useAbout();
  const trait = index(p).trait.get(on?.kind === "trait" || on?.kind === "result" ? on.id : "");
  const start = trait ? p.orchards.find((o) => grows(o, trait.crop)) : (index(p).orchard.get(on?.kind === "picked" ? on.id.split("/")[0] : (index(p).plant.get(on?.id ?? "")?.orchard ?? on?.id ?? "")) ?? index(p).orchard.get(here.of ?? ""));
  const [orchard, setOrchard] = useState((start ?? p.orchards[0])?.id ?? "");
  const [traits, setTraits] = useState<string[]>(trait ? [trait.id] : p.traits.length === 1 ? [p.traits[0].id] : []);
  const [from, setFrom] = useState<CapturePlan["from"]>("hand");
  const [when, setWhen] = useState<string>();
  const o = index(p).orchard.get(orchard);
  const all = p.traits.filter((t) => grows(o, t.crop) && t.kind !== "not from images" && t.kind !== "from other traits");
  const plants = livingOf(p, on?.kind === "picked" && on.id.startsWith(`${orchard}/`) ? on : ref("orchard", orchard)).filter((x) => x.state === "alive").length;
  const way = FROM.find((x) => x.id === from) ?? FROM[0];
  const why = !all.length ? "No trait of this orchard is seen on images" : !traits.length ? "Pick a trait first" : !when ? "Pick the day first" : null;
  const save = done(() => {
    const one: CapturePlan = { id: `y${p.capturePlans.length + p.done.length + 1}`, orchard, day: when ?? p.today, traits, plants, sides: way.sides, far: way.far, from, by: p.me ?? "", on: p.today };
    act("Planned a visit:", ref("plan", one.id), (q) => ({ capturePlans: [...q.capturePlans, one].sort((a, b) => a.day.localeCompare(b.day)) }));
    go({ page: "project/capture", of: one.id });
  });
  return (
    <Form title="Plan capture" main="Save" why={why} onMain={save} wide={700}>
      {p.orchards.length > 1 && <Ways name="Where" all={p.orchards.map((x) => ({ id: x.id, name: orchardName(p, x.id) }))} value={orchard} onPick={(x) => { setOrchard(x); setTraits([]); }} />}
      <div className="half">
        <div>
          {all.length > 0 && <Ticks name="Traits" all={all.map((t) => ({ id: t.id, name: t.name }))} on={traits} onTick={setTraits} most={7} />}
          <Ways name="Taken" all={FROM} value={from} onPick={setFrom} />
        </div>
        <DayPick name="Day" value={when} near={later(p.today, 1)} onPick={setWhen} />
      </div>
      <p className="note-in">{`${several(plants, "plant")}, from ${way.far} m, ${way.sides === 1 ? "one side" : "both sides"}`}</p>
    </Form>
  );
}

const HOWS: { id: Method["how"]; name: string }[] = [{ id: "people", name: "People, from images" }, { id: "model", name: "A model" }, { id: "points", name: "Heights from a flight" }, { id: "traits", name: "Other traits" }, { id: "custom", name: "Steps of its own" }, { id: "field", name: "The field or a table" }];
const USUAL: Record<Method["how"], string[]> = {
  people: ["Label the images", "Take the middle of the plant's images"], model: ["Find it on the images", "Take the middle of the plant's images"], points: ["Cut the plant out of the cloud", "Find the ground under it", "Measure from the ground to the top"],
  traits: ["Take each plant's values", "Divide one by the other"], custom: ["Say what to do first"], field: ["Read from a table"],
};
/** Change how a trait is measured. What a person saves is confirmed in their name. */
export function EditMethod() {
  const { p, on, here } = useAbout();
  const t = index(p).trait.get(on?.kind === "trait" || on?.kind === "result" ? on.id : (here.of ?? ""));
  const m = t && (p.methods.find((x) => x.trait === t.id && x.state === "proposed") ?? methodNow(p, t.id));
  const models = p.models.filter((x) => x.subject === t?.subject && x.record && x.state === "here");
  const [how, setHow] = useState<Method["how"]>(m?.how ?? "people");
  const [steps, setSteps] = useState<string[]>(m?.steps ?? USUAL.people);
  const [shape, setShape] = useState<Drawn>(m?.shape ?? DRAWS[t?.kind ?? "count"] ?? "box");
  const [sure, setSure] = useState(m?.threshold ? String(m.threshold) : "");
  const [model, setModel] = useState(m?.model ?? (models.find((x) => x.inUse) ?? models[0])?.id ?? "");
  if (!t) return null;
  const looks = !!t.subject && ["people", "model", "custom"].includes(how);
  const list = steps.map((x) => x.trim()).filter(Boolean);
  const [n, by] = [numberIn(sure), { by: p.me ?? "", on: p.today }];
  const reads = how === "model" || how === "custom";
  const same = m && m.state !== "proposed" && how === m.how && list.join("|") === m.steps.join("|") && (!looks || shape === m.shape) && (!reads || ((m.model ?? "") === model && (n ?? 0) === (m.threshold ?? 0)));
  const why = !list.length ? "Say its steps first" : sure.trim() && (n === null || n < 0 || n > 1) ? "The threshold lies between 0 and 1" : same ? "Nothing is changed yet" : null;
  const save = done(() => act("Edited the method of", ref("trait", t.id), (q) => {
    const version = Math.max(0, ...q.methods.filter((x) => x.trait === t.id).map((x) => x.version)) + 1;
    const next: Method = { id: `${t.id}-m${version}`, trait: t.id, version, how, shape: looks ? shape : null, steps: list, model: (reads && model) || null, made: by, state: "in use", why: "", threshold: how === "model" ? n : null };
    const others = q.methods.filter((x) => x.trait !== t.id || x.state !== "proposed").map((x) => (x.trait === t.id && x.state === "in use" ? { ...x, state: "earlier" as const } : x));
    return { methods: [...others, next], traits: withOne(q.traits, t.id, { confirmed: by, revoked: undefined, missing: undefined }) };
  }));
  return (
    <Form title={`Edit method of ${t.name.toLowerCase()}`} main="Save" why={why} wide={580} onMain={save}>
      <Ways name="Measured with" all={HOWS.filter((x) => x.id === how || x.id !== "points" || t.kind === "3D size" || p.flights.length > 0)} value={how} onPick={(x) => { setHow(x); setSteps(x === m?.how ? m.steps : USUAL[x]); }} />
      <div className="q" role="group" aria-label="Steps">
        <span className="q-name">Steps</span>
        {steps.map((x, i) => (
          <div key={i} className="step-in"><b>{i + 1}</b><input className="typed wide" aria-label={`Step ${i + 1}`} value={x} onChange={(e) => setSteps(steps.map((y, k) => (k === i ? e.target.value : y)))} /><button type="button" className="cmd icon" aria-label={`Remove step ${i + 1}`} data-tip="Remove" onClick={() => setSteps(steps.filter((_, k) => k !== i))}>×</button></div>
        ))}
        <button type="button" className="chip" onClick={() => setSteps([...steps, ""])}>Add a step</button>
      </div>
      {looks && <Ways name="Labeled with" all={DRAWN} value={shape} onPick={setShape} />}
      {reads && models.length > 0 && <Ways name="Model" all={models.map((x) => ({ id: x.id, name: `Model ${x.n}, ${x.task}` }))} value={model} onPick={setModel} />}
      {reads && !models.length && <p className="note-in">No model reads this yet. New training run makes one.</p>}
      {how === "model" && models.length > 0 && <Text name="Confidence from" value={sure} onText={setSure} hint="0.38" />}
      <p className="note-in">{p.evaluations.some((e) => e.trait === t.id) ? "Saving it confirms it in your name. Its results have to be updated and evaluated again." : "Saving it confirms it in your name"}</p>
    </Form>
  );
}

/** Give a step of the agent's plan other words, add one, or give one back with what to change. */
export function StepForm() {
  const { p, on, here } = useAbout();
  const a = p.agentPlans.find((x) => x.id === here.of) ?? p.agentPlans[0];
  const s = a?.steps.find((x) => x.id === on?.id) ?? a?.steps.find((x) => x.state !== "done");
  const what = here.ask as "Edit step" | "Add step" | "Return";
  const [text, setText] = useState(what === "Edit step" ? (s?.name ?? "") : "");
  if (!a) return null;
  const said = text.trim();
  const why = !said ? (what === "Return" ? "Say what to change first" : "Say what the step is first") : what === "Edit step" && said === s?.name ? "Nothing is changed yet" : null;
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
  return <Form title={x ? "Edit instruction" : "Add instruction"} main="Save" why={!said ? "Write it first" : said === x?.text ? "Nothing is changed yet" : null} onMain={save}><Text name="TCIP Agent follows" value={text} onText={setText} first wide /></Form>;
}

interface Other { name: string; of?: Ref; from?: string; to?: string }
/** What changed of a thing since it was last read or last said, one line for each. */
export function changedOf(p: Program, on: Ref | null | undefined): Other[] {
  const at = index(p);
  if (!on) return [];
  switch (on.kind) {
    case "database": return (p.databases.find((d) => d.id === on.id)?.changes ?? []).map((c) => ({ name: "", of: ref("plant", c.plant), to: c.what }));
    case "trait": case "result": { const t = at.trait.get(on.id); return t?.redefined ? [{ name: "Its meaning", from: t.redefined.from, to: t.means }] : []; }
    case "accession": { const a = at.accession.get(on.id); return a?.renamed ? [{ name: "Its name", from: a.renamed.from, to: a.name }] : []; }
    case "family": { const f = at.family.get(on.id); return f?.changed ? [{ name: "Its parents", from: f.changed.from, to: nameOf(p, on) }] : []; }
    case "subject": return (at.subject.get(on.id)?.values ?? []).flatMap((v) => (v.renamed ? [{ name: `Value ${v.key}`, from: v.renamed.from, to: v.name }] : []));
    case "dataset": { const d = at.dataset.get(on.id); return d?.changed ? [{ name: "Its files", to: `${several(d.changed.files, "file")} other than when it was read` }] : []; }
    case "reference": { const r = p.references.find((x) => x.id === on.id); return r?.changed ? r.rows.slice(0, r.changed.rows).map((x) => ({ name: "", of: ref("plant", x.plant), from: (x.value * 0.96).toFixed(1), to: String(x.value) })) : []; }
    case "raster": { const r = at.raster.get(on.id); return r?.redone ? [{ name: "Its file", to: "Made again from the same images" }] : []; }
    case "image": { const m = p.notes.get(on.id)?.plant; return m && m.app !== undefined ? [{ name: "Its plant", from: `Plot ${m.app}`, to: plotName(at.plant.get(m.id) as never) }] : []; }
    case "orchard": return at.orchard.get(on.id)?.changed ? [{ name: "Where its plants stand", to: "Surveyed again" }] : [];
    case "export": return (p.exports.find((x) => x.id === on.id)?.changed ?? []).map((x) => ({ name: x }));
    default: return [];
  }
}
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
  const why = !l ? "Label some images first" : !n ? "Complete some of its images first" : who === "new" && !name.trim() ? "Say who first" : null;
  const save = done(() => { if (l) act("Asked for a second person's labels of", ref("labeling", l.id), (q) => {
    const by = who === "new" ? `p${q.people.length + 1}` : who;
    return { people: who === "new" ? [...q.people, { id: by, name: name.trim(), team: "", maySend: false }] : q.people, labelings: withOne(q.labelings, l.id, { asked: { by, on: q.today, images: n } }) };
  }); });
  return (
    <Form title="Request labels" main="Ask" why={why} wide={560} onMain={save}>
      {own.length > 1 && <Ways name="Of these images" all={own.map((x) => ({ id: x.id, name: nameOf(p, ref("labeling", x.id)) }))} value={id} onPick={setId} />}
      {own.length === 1 && <Asks name="Of these images"><span>{nameOf(p, ref("labeling", own[0].id))}</span></Asks>}
      <Ways name="Who" all={[...others.map((x) => ({ id: x.id, name: nameOf(p, ref("person", x.id)) })), { id: "new", name: "Someone else" }]} value={who} onPick={setWho} />
      {who === "new" && <Text name="Their name" value={name} onText={setName} wide />}
      {l && <p className="note-in">{`${several(n, "image")}. They do not see the labels there are until theirs are done.`}</p>}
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
      <label className="q"><span className="q-name">{`From ${far.toFixed(1)} m: ${dots < 65 ? "too small to tell" : dots < 100 ? "hard to tell" : "it shows"}`}</span><input type="range" aria-label="Distance" min={0.6} max={most} step={0.1} value={far} onChange={(e) => setFar(Number(e.target.value))} /></label>
    </div>
  );
}
