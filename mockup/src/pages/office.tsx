/** The pages of the institution's office: capture plans, the agent's plan, History, files and settings. */
import { Check, CircleDashed, CircleDot, CirclePause, CircleSlash, FileText, Image, Pencil, Table2, X } from "lucide-react";

import { ask, turn } from "../app/store";
import { Season } from "../draw/charts";
import { Field, HUES } from "../draw/Field";
import { Picture } from "../draw/Picture";
import {
  asItWas, type CapturePlan, day, ofDate, type Deed, imageId, index, isHere, later, nameOf, personName, type InstitutionFile, ref, resultOf, sayValue, type Step, yearOf, yearsMeasured, yearsOf,
} from "../program";
import { deedsIn, imagesIn, ofPage, ofThing, inView } from "../states";
import { Bar, Filtered, Head, List, needsFirst, Panel, Row, Sized, Table, useHand } from "../ui/parts";
import { Command, Name, Needs, Says, Who } from "../ui/said";
import { count, several } from "../words";
import { Crop, Empty, exampleOf, Section, useAll } from "./kit";

const FROM = { hand: "Handheld", "golf cart": "Cart", drone: "Drone", lab: "Bench" };

/** The line each visit is named on, the first of three where its name lies over no other, or none. */
function laid(rows: CapturePlan[], at: (day: string) => number, w: number): { y: CapturePlan; i: number; end: boolean }[] {
  const taken: [number, number][][] = [[], [], []];
  return rows.map((y) => {
    const x = at(y.day);
    const end = x > w - 190;
    const [from, to] = end ? [x - 170, x] : [x, x + 170];
    const i = taken.findIndex((line) => line.every(([a, b]) => to < a || from > b));
    if (i >= 0) taken[i].push([from, to]);
    return { y, i, end };
  });
}
/** The capture plans of the orchards in view. */
export function CapturePlans() {
  const { p, here, v, states } = useAll();
  const rows = needsFirst(p.capturePlans.filter((x) => inView(p, v, ref("plan", x.id))), states, (x) => ref("plan", x.id));
  const x = rows.find((y) => y.id === here.of) ?? rows.find((y) => y.traits.some((t) => !ofDate(p, t))) ?? rows[0];
  useHand(x ? ref("plan", x.id) : null);
  if (!rows.length) return <Empty states={ofPage(states)}>{!p.orchards.length && <div className="none-yet">Add an orchard first<Command name="Add orchard" look="small" /></div>}</Empty>;
  const days = rows.map((y) => y.day).sort();
  const [from, to] = [later(days[0] < p.today ? days[0] : p.today, -20), later(days[days.length - 1], 25)];
  const t = x.traits.map((id) => index(p).trait.get(id)).find((y) => y?.subject);
  const s = t?.subject ? index(p).subject.get(t.subject) : undefined;
  const found = s ? exampleOf(p, s, s.values.length ? s.values.length - 1 : -1) : null;
  const o = index(p).orchard.get(x.orchard);
  return (
    <div className="two">
      <div className="col">
        <Head states={states} />
        <Sized className="season">{(w, h) => (
          <Season w={w} h={h} from={from} to={to}>{(at, base) => (
            <>
              <line x1={at(p.today)} x2={at(p.today)} y1={4} y2={base} className="today" /><text x={at(p.today) + 6} y={16} className="soft">Today</text>
              {laid(rows, at, w).map(({ y, i, end }) => { return <g key={y.id} style={{ cursor: "pointer" }} onClick={() => turn({ of: y.id }, true)}><line x1={at(y.day)} x2={at(y.day)} y1={30 + Math.max(0, i) * 22} y2={base} className="grid" /><circle cx={at(y.day)} cy={base} r={y === x ? 8 : 5} className={y === x ? "gem" : "visit"} /><text x={at(y.day) + (end ? -7 : 7)} y={38 + i * 22} textAnchor={end ? "end" : "start"} className={y === x ? "strong" : "soft"}>{i < 0 ? "" : `${day(y.day)}, ${index(p).orchard.get(y.orchard)?.name}`}</text></g>; })}
            </>
          )}</Season>
        )}</Sized>
        <List<CapturePlan> label="Capture" rows={rows} refOf={(y) => ref("plan", y.id)} states={states} hand={x.id} columns={[{ name: "Traits", get: (y) => <span className="told">{y.traits.map((id) => <Name key={id} of={ref("trait", id)} />)}</span> }, { name: "Plants", n: true, get: (y) => count(y.plants) }]} />
        {found?.at && t && <Section name={`${s?.name} in the image`} className="far">{[[x.far / 2, "Best"], [x.far, "Longest planned"], [x.far * 2, "Outside the plan"]].map(([far, say], i) => <figure key={i}><Crop id={found.id} at={found.at as [number, number]} wide={found.size * 1.6 * 2 ** i} className={i > 1 ? "dim" : ""} /><figcaption><b>{`${far} m`}</b><span className="soft">{say}</span></figcaption></figure>)}</Section>}
      </div>
      <Panel of={ref("plan", x.id)} picture={o ? <Field still orchard={o} color={(y) => (index(p).trait.get(x.traits[0])?.crop === y.crop ? HUES[0] : null)} /> : undefined}>
        <Row name="From">{FROM[x.from]}</Row><Row name="Farthest">{`${x.far} m from the plant`}</Row><Row name="Plants">{count(x.plants)}</Row><Row name="Images">{`${count(x.plants * x.sides)}, ${x.sides} to a plant`}</Row><Row name="Planned by"><Who id={x.by} /></Row>
      </Panel>
    </div>
  );
}

const STEP: Record<Step["state"], typeof Check> = { done: Check, now: CircleDot, next: CircleDashed, skipped: CircleSlash, paused: CirclePause };
/** The agent's plan with its steps, its instructions and the rules it works under. */
export function Plan() {
  const { p, here, states, v } = useAll();
  const plans = p.agentPlans.filter((x) => inView(p, v, ref("agentplan", x.id)));
  const a = plans.find((x) => x.id === here.of) ?? plans[0];
  const step = a?.steps.find((x) => x.id === here.at);
  const told_ = p.instructions.find((x) => x.id === here.at);
  useHand(step ? ref("page", step.id) : told_ ? ref("instruction", told_.id) : a ? ref("agentplan", a.id) : null);
  const page = ofPage(states);
  const told = page.filter((s) => s.key.startsWith("Instruction/"));
  const now = a?.steps.find((s) => s.state === "now" || s.state === "paused");
  const seen = now?.on?.kind === "trait" ? index(p).trait.get(now.on.id) : undefined;
  return (
    <div className="two even">
      <div className="col scrolls">
        {a ? (
          <>
            <Head states={page.filter((s) => !s.key.startsWith("Instruction/") && s.key !== "Agent plan/many")} title={a.name} />
            <ol className="plan">
              {a.steps.map((s, i) => { const Icon = STEP[s.state]; return (
                <li key={s.id} className={`${s.state} ${s.id === here.at ? "on" : ""}`} data-step={s.id} onClick={() => turn({ at: s.id === here.at ? undefined : s.id }, true)}><Icon className="i" aria-label={{ done: "Completed", now: "Running", next: "Next", skipped: "Skipped", paused: "Interrupted" }[s.state]} /><div><b>{s.name}</b><span>{ofThing(states, ref("page", s.id)).map((z) => <Says key={z.key} s={z} />)}{!ofThing(states, ref("page", s.id)).length && s.needs}</span>{s.on && <Name of={s.on} />}</div><i className="n">{i + 1}</i></li>); })}
            </ol>
            <div className="pair"><Command name="Edit step" on={step ? ref("page", step.id) : undefined} /><Command name="Remove step" on={step ? ref("page", step.id) : undefined} /><Command name="Add step" /></div>
            {seen && <Evidence id={seen.id} />}
            {now?.on && !seen && <Section name="Why this step"><div className="row"><Name of={now.on} />{(now.why ?? now.needs) && <span className="soft">{now.why ?? now.needs}</span>}</div></Section>}
            <Section name="Agent memory">{[...plans.filter((x) => x !== a && x.steps.every((s) => s.state === "done")).map((x) => <div key={x.id} className="row"><Name of={ref("agentplan", x.id)} /><span className="n">{day(x.on)}</span></div>), ...p.files.filter((f) => f.folder === "Agent").map((f) => <div key={f.id} className="row"><Name of={ref("file", f.id)} /><span className="n">{day(f.on)}</span></div>)]}</Section>
            <Section name="Without you"><div className="rule">Propose labels</div><div className="rule">Run inference with the model in use</div><div className="rule">Make notes in its folder</div></Section>
            <Section name="Needs your yes"><div className="rule">Start a training run</div><div className="rule">Export results</div><div className="rule">Remove what was made</div></Section>
            {plans.length > 1 && <Section name={page.filter((s) => s.key === "Agent plan/many").map((s) => <Says key={s.key} s={s} plain />)}>{plans.map((x) => <div key={x.id} className={`row ${x === a ? "on" : ""}`}>{ofThing(states, ref("agentplan", x.id)).map((s) => <Says key={s.key} s={s} plain />)}<span className="n">{`${x.steps.filter((s) => ["done", "now", "paused", "skipped"].includes(s.state)).length} of ${x.steps.length}`}</span></div>)}</Section>}
          </>
        ) : <Empty states={page.filter((s) => s.key.startsWith("Agent plan/"))} />}
      </div>
      <div className="col panel-col">
        <div className="head-row"><h2>{told.length ? told.map((s) => <Says key={s.key} s={s} plain={s.key !== "Instruction/none"} bare={s.key === "Instruction/none"} />) : "Instructions"}</h2><span className="grow" /><Command name="Add instruction" /></div>
        {p.instructions.map((x) => <div key={x.id} className={`instruction ${here.at === x.id ? "on" : ""}`} data-instruction={x.id}><p>{ofThing(states, ref("instruction", x.id)).some((s) => s.title) ? ofThing(states, ref("instruction", x.id)).filter((s) => s.title).map((s) => <Says key={s.key} s={s} plain />) : x.text}</p><span className="told">{ofThing(states, ref("instruction", x.id)).filter((s) => !s.title).map((s) => <Says key={s.key} s={s} />)}{!x.edited && <span className="soft">{`${personName(p, x.by)}, ${day(x.on)}`}</span>}<span className="grow" /><button type="button" className="cmd icon" aria-label="Edit instruction" data-tip="Edit" onClick={() => ask("Edit instruction", [ref("instruction", x.id)])}><Pencil className="i" /></button><button type="button" className="cmd icon" aria-label="Remove instruction" data-tip="Remove" onClick={() => ask("Remove", [ref("instruction", x.id)])}><X className="i" /></button></span></div>)}
        {p.traits.some((t) => t.confirmed) && <Section name="Trait definitions"><div className="row"><Name of={ref("page", "home/traits")}>{`${p.traits.filter((t) => t.confirmed).length} confirmed`}</Name></div></Section>}
        {p.rules.length > 0 && <Section name={ofThing(states, ref("page", "rules")).length ? ofThing(states, ref("page", "rules")).map((s) => <Says key={s.key} s={s} plain />) : "Platform rules"}>{p.rules.map((r) => <div key={r} className="rule">{r}</div>)}</Section>}
      </div>
    </div>
  );
  function Evidence({ id }: { id: string }) {
    const t = index(p).trait.get(id) as never as import("../program").Trait;
    const y = yearsMeasured(p, id, yearsOf(p))[0];
    const r = y ? resultOf(p, id, y) : null;
    const last = r?.values.find((x) => x.n !== null);
    return last && r ? <Section name="Last results"><div className="row"><Name of={ref("result", id)}>{`${t.name}, ${y}`}</Name><span className="n">{`${count(r.measured)} plants`}</span></div><div className="row"><Name of={ref("plant", last.plant.id)} /><span className="n">{sayValue(p, t, last)}</span></div></Section> : null;
  }
}

/** History: every change, the newest first, each with what it can undo. */
export function History() {
  const { p, here, states } = useAll();
  useHand(null);
  const who = here.of && index(p).person.has(here.of) ? here.of : here.of === "agent" ? "agent" : undefined;
  const all = deedsIn(p, here);
  const page = ofPage(states);
  return (
    <div className="three">
      <nav className="side-list" aria-label="People">
        {page.filter((s) => s.key === "Person/many").map((s) => <h3 key={s.key}><Says s={s} plain /></h3>)}
        {p.people.map((x) => <button type="button" key={x.id} aria-pressed={who === x.id} className={`row ${who === x.id ? "on" : ""}`} onClick={() => turn({ of: who === x.id ? undefined : x.id })}>{ofThing(states, ref("person", x.id)).map((s) => <Says key={s.key} s={{ ...s, go: undefined }} plain />)}<span className="n">{p.done.filter((d) => d.by === x.id).length}</span></button>)}
        {p.done.some((d) => d.by === "agent") && <h3>Also</h3>}
        {p.done.some((d) => d.by === "agent") && <button type="button" aria-pressed={who === "agent"} className={`row ${who === "agent" ? "on" : ""}`} onClick={() => turn({ of: who === "agent" ? undefined : "agent" })}>Agent<span className="n">{p.done.filter((d) => d.by === "agent").length}</span></button>}
      </nav>
      <div className="col">
        <Head states={states.filter((s) => !s.key.startsWith("Person/") && s.key !== "History/not_found")}><span className="grow" /><input className="find" aria-label="Search the history" placeholder="Search by person, name or date" value={here.find ?? ""} onChange={(e) => turn({ find: e.target.value || undefined }, true)} /><Command name="Clear filter" look="icon" /></Head>
        {page.filter((s) => s.key === "History/not_found").map((s) => <div key={s.key} className="none-yet"><Says s={s} /></div>)}
        {all.length > 0 && <Table<Deed> label="History" rows={all} keyOf={(x) => x.id} columns={[{ name: "Day", get: (x) => day(x.on) }, { name: "Who", get: (x) => <Who id={x.by} /> }, { name: "What", get: (x) => <span className="told"><span className="soft">{x.what}</span>{x.of && (isHere(p, x.of) ? <Name of={x.of} /> : <span>{nameOf(asItWas(p), x.of) || nameOf(p, x.of)}</span>)}{x.of && x.what.startsWith("Removed") && <Command name="Restore" on={x.of} look="small" />}</span> }]} />}
      </div>
    </div>
  );
}

const ICON = { table: Table2, text: FileText, picture: Image, other: FileText };
/** The files the institution made and holds. */
export function Files() {
  const { p, here, states } = useAll();
  const rows = needsFirst(p.files, states, (f) => ref("file", f.id));
  const f = rows.find((x) => x.id === here.of) ?? rows.find((x) => x.kind === "table" && !ofDate(p, x.of?.kind === "export" ? p.exports.find((y) => y.id === x.of?.id)?.of.id : undefined)) ?? rows[0];
  useHand(f ? ref("file", f.id) : null);
  if (!p.files.length) return <Empty states={ofPage(states)} />;
  const source = f?.of ? nameOf(p, f.of) : "";
  return (
    <div className="two even">
      <div className="col">
        <Head states={states} title={p.files.length > 1 ? undefined : "Files"}><Filtered /></Head>
        <List<InstitutionFile> label="File" rows={rows} refOf={(x) => ref("file", x.id)} states={states} hand={f?.id} before={[{ name: " ", w: 18, get: (x) => { const I = ICON[x.kind]; return <I className="i soft" />; } }]} columns={[{ name: "Folder", get: (x) => x.folder }, { name: "Size", n: true, get: (x) => `${x.size} KB` }]} />
      </div>
      {f && (
        <div className="col panel-col">
          <h2>{f.name}</h2>
          <div className="facts low"><span className="fact">{day(f.on)}</span><span className="fact"><Who id={f.by} /></span>{f.of && <span className="fact"><Name of={f.of}>{source}</Name></span>}</div>
          <Reader f={f} />
        </div>
      )}
    </div>
  );
  function Reader({ f: x }: { f: InstitutionFile }) {
    const e = x.of?.kind === "export" ? p.exports.find((y) => y.id === x.of?.id) : undefined;
    const t = e && index(p).trait.get(e.of.id);
    if (!x.here) return <Needs all={ofThing(states, ref("file", x.id)).filter((s) => s.key === "File/not_found")} />;
    if (t) {
      const y = yearsMeasured(p, t.id, yearsOf(p)).find((z) => z <= yearOf(e.on)) ?? yearsOf(p)[0];
      const values = resultOf(p, t.id, y).values.filter((v) => v.n !== null);
      return <Table label={x.name} rows={values} keyOf={(v) => v.plant.id} columns={[{ name: "plant", get: (v) => nameOf(p, ref("plant", v.plant.id)) }, { name: "accession", get: (v) => nameOf(p, ref("accession", v.plant.accession ?? "")) }, { name: t.name.toLowerCase(), get: (v) => sayValue(p, t, v) }]} />;
    }
    const taken = x.of?.kind === "reference" ? p.references.find((y) => y.id === x.of?.id) : undefined;
    const measured = taken && index(p).trait.get(taken.trait);
    if (taken && measured) return <Table label={x.name} rows={taken.rows} keyOf={(v) => v.plant} columns={[{ name: "plant", get: (v) => nameOf(p, ref("plant", v.plant)) }, { name: measured.name.toLowerCase(), get: (v) => sayValue(p, measured, { n: v.value }) }]} />;
    if (x.kind === "picture") return <Picture id={imageId(p.labelings[0].capture, p.labelings[0].images[0])} wide={900} />;
    if (x.kind === "table") return <Table label={x.name} rows={p.plants} keyOf={(v) => v.id} columns={[{ name: "plot", get: (v) => nameOf(p, ref("plant", v.id)) }, { name: "row", n: true, get: (v) => v.row + 1 }, { name: "accession", get: (v) => (v.accession ? nameOf(p, ref("accession", v.accession)) : "") }]} />;
    if (x.kind === "other") return <div className="none-yet">No preview of this file</div>;
    return <div className="paper">{p.agentPlans[0] && <><h3>{p.agentPlans[0].name}</h3>{p.agentPlans[0].steps.map((s, i) => <p key={s.id}>{`${i + 1}. ${s.name}. ${s.needs}`}</p>)}</>}{p.traits.slice(0, 6).map((z) => <p key={z.id}>{`${z.name}: ${z.means}`}</p>)}</div>;
  }
}

/** The institution, as the things of Settings that set it are about it. */
const INSTITUTION = ref("institution", "institution");
/** The institution's settings and connections. */
export function SettingsPage() {
  const { p, states } = useAll();
  useHand(p.institution ? INSTITUTION : null);
  const page = ofPage(states);
  const home = p.institution;
  const of = (key: string) => page.filter((s) => s.key.startsWith(key));
  return (
    <div className="two">
    <div className="col sections">
      <Section name={of("Plant database/many").length ? of("Plant database/many").map((s) => <Says key={s.key} s={s} plain />) : "Plant database"}>
        <Needs all={of("Plant database/none")} />
        {p.databases.map((d) => <div key={d.id} className="system"><div><b>{d.name}</b><span className="soft">{d.system}</span></div><span className="soft">{d.address}</span><span>{d.crops.map((c) => index(p).crop.get(c)?.name ?? c).join(", ")}</span><span className="told">{ofThing(states, ref("database", d.id)).map((s) => <Says key={s.key} s={s} plain={s.key === "Plant database/one"} />)}</span></div>)}
      </Section>
      <Section name="Field app">
        <Needs all={of("Field app/none")} />
        {p.app && <div className="system"><div><b>{p.app.name}</b><span className="soft">{p.app.system}</span></div><span className="soft">{p.app.address}</span><span>{p.crops.filter((c) => c.inApp).map((c) => c.name).join(", ")}</span><span className="told">{ofThing(states, ref("app", "app")).map((s) => <Says key={s.key} s={s} plain={s.key === "Field app/one"} />)}</span></div>}
      </Section>
      {p.datasets.length > 0 && <Section name="Datasets">{p.datasets.map((d) => <div key={d.id} className="system"><div><b><Name of={ref("dataset", d.id)} /></b></div><span className="soft">{d.folder}</span><span className="soft">{(() => { const n = p.captures.filter((c) => c.dataset === d.id).reduce((k, c) => k + c.count, 0); return !n && d.state !== "here" ? "Images not known" : several(n, "image"); })()}</span><span className="soft">{`Imported ${day(d.read)}`}</span></div>)}</Section>}
    </div>
    <aside className="panel sections" data-panel>
      <Section name="Institution">
        <Row name="Name">{of("Institution/one").map((s) => <Says key={s.key} s={s} plain />)}</Row><Row name="Drive">{home?.place}</Row><Row name="Unit">{home?.units === "metric" ? "m, mm, cm and degrees" : <>{"Not set"}{home && <Command name="Set unit" on={INSTITUTION} look="small" beside />}</>}</Row>
        <Row name="Year starts">{home?.yearStarts ? day(`${p.today.slice(0, 4)}-${home.yearStarts}`) : <>{"Not set"}{home && <Command name="Set year start" on={INSTITUTION} look="small" beside />}</>}</Row>
        <Row name="Coordinate system">{home?.map ?? ([...new Set(p.orchards.map((o) => o.map))].filter(Boolean).join(", ") || <>{"Not set"}{home && <Command name="Set coordinate system" on={INSTITUTION} look="small" beside />}</>)}</Row>
        <Row name="Size">{`${several(imagesIn(p.captures), "image")}, ${several(p.files.length, "file")}`}</Row><Row name="Saved to another drive">{home?.copied ? day(home.copied) : "Not yet"}</Row></Section>
      {p.system.disk > 0 && <Section name="This computer"><Row name="Drive">{`${count(p.system.diskLeft)} of ${count(p.system.disk)} GB free`}</Row><Bar share={1 - p.system.diskLeft / p.system.disk} /><Row name="GPU">{p.system.gpu}</Row></Section>}
      <Section name="Sent from this computer"><div className="rule">What you export</div><div className="rule">What you ask Agent, and the page you have open</div></Section>
    </aside>
    </div>
  );
}
