/** The comparison page, and how each kind of thing is compared. */
import { imageFor } from "./traits";
import { ChevronDown } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { go, turn } from "../app/store";
import { Curve, sayAt, Scatter, ticks } from "../draw/charts";
import { Field, Key, SIDE_HUES } from "../draw/Field";
import { colorOf, Mark, Picture, sizeOf } from "../draw/Picture";
import { imageOf, meanOff, type Accession, type Capture, type Changed, changesOf, choicesFor, countSides, day, type Evaluation, foundIn, imageAt, index, isClose, labelsIn, learnsOf, type Method, type Model, nameOf, type Orchard, orchardName, personName, type Plant, type Program, type Ref, ref, resultOf, sayGap, sayValue, type Shape, shapesOn, type Side, sideOf, SIDES, sidesOf, type Subject, TASKS, type Trait, usedBy, whereOf, wrongOf, yearsMeasured, yearsOf, plotName } from "../program";
import { alike, type Half, judgedAlike, latestOf, methodsBeside, ofThing, pairIn, sideOf as sideOf_, type State, wordsOf } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Big, Head, Sized, Table, useHand, Docked } from "../ui/parts";
import { Name, Says } from "../ui/said";
import { count, upper } from "../words";
import { Section, useAll } from "./kit";
import { capturesOf, Found } from "./inference";
import { linesOf, sayMid } from "./results";
import { Both, SideBar } from "./training";

/** Two of one kind side by side: the same image, field or chart on each side, and what differs, counted. */

interface Beside { a: ReactNode; b: ReactNode; left: ReactNode; right: ReactNode; rows: [string, ReactNode, ReactNode][]; over?: ReactNode; rests?: ReturnType<typeof usedBy> }

/** An image with some shapes on it, one lit, or dimmed where it is gone. */
function Labeled({ p, s, shapes, id, lit, gone }: { p: Program; s: Subject; shapes: Shape[]; id: string; lit?: Shape; gone?: boolean }) {
  const px = sizeOf(p, id)[0] / 320;
  return <Picture id={id} wide={900}>{shapes.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line={x === lit && gone ? "proposal" : "label"} px={px} on={x === lit} />)}</Picture>;
}

/** Two labelings of an image side by side, or nothing where one is not known. */
function labelings(p: Program, a: Half, b: Half, at: number): Beside | null {
  const l = p.labelings.find((x) => x.id === a.id);
  if (!l) return null;
  const s = index(p).subject.get(l.subject) as Subject;
  const [one, two] = [Number(a.rest), Number(b.rest)];
  const all = l.versions.filter((x) => x.n > Math.min(one, two) && x.n <= Math.max(one, two)).flatMap((x) => changesOf(l, x.n));
  const c = all[at] ?? all[0];
  const tally = (what: Changed["what"]) => all.filter((x) => x.what === what).length;
  const person = (n: number) => { const v = l.versions.find((x) => x.n === n); return v ? `${personName(p, v.by)}, ${day(v.on)}` : ""; };
  const shapes = c ? shapesOn(p, index(p).capture.get(l.capture) as Capture, imageAt(p, index(p).capture.get(l.capture) as Capture, whereOf(c.id)[1]), s).labels : [];
  const lit = shapes[Math.floor((c?.at ?? 0) * shapes.length)];
  const other = lit && s.values.length > 1 ? { ...lit, value: s.values[(s.values.findIndex((v) => v.id === lit.value) + 1) % s.values.length].id } : lit;
  const earlier = !c || !lit ? shapes : c.what === "added" ? shapes.filter((x) => x !== lit) : c.what === "changed" ? shapes.map((x) => (x === lit ? (other as Shape) : x)) : shapes;
  const later = !c || !lit || c.what !== "removed" ? shapes : shapes.filter((x) => x !== lit);
  return {
    a: `Version ${one}`, b: `Version ${two}`,
    left: c && <Labeled p={p} s={s} id={c.id} shapes={c.what === "removed" ? earlier : later} lit={lit} gone={c.what === "removed"} />,
    right: c && <div className="change-of"><p><b>{upper(c.what)}</b>{` on ${nameOf(p, ref("image", c.id)).split(",")[0]}, version ${Math.max(one, two)}`}</p><p>{c.what === "changed" && lit ? `${s.values.find((v) => v.id === other?.value)?.name ?? ""} to ${s.values.find((v) => v.id === lit.value)?.name ?? ""}` : (s.values.find((v) => v.id === lit?.value)?.name ?? s.name)}</p><p className="soft">{c.what === "removed" ? "Shown where it was" : "Marked on the image"}</p></div>,
    rows: [["By", person(one), person(two)], ["Labels", count(labelsIn(p, l).n - tally("added") + tally("removed")), count(labelsIn(p, l).n)], ["Added", "", tally("added") || null], ["Removed", "", tally("removed") || null], ["Changed value", "", tally("changed") || null]],
    over: <div className="chips wrap">{all.map((x, i) => <button type="button" key={`${x.id}${i}`} aria-pressed={x === c} className={`chip ${x === c ? "on" : ""}`} onClick={() => turn({ find: String(i) }, true)}>{nameOf(p, ref("image", x.id)).split(",")[0]}<i className="count">{x.what}</i></button>)}</div>,
    rests: usedBy(p, ref("labeling", l.id)),
  };
}

/** Two training runs side by side, or nothing where one is not known. */
function runs(p: Program, a: Half, b: Half): Beside | null {
  const [one, two] = [index(p).run.get(a.id), index(p).run.get(b.id)];
  if (!one || !two) return null;
  const sides = (r: typeof one) => sidesOf(p, learnsOf(r));
  const field = (r: typeof one) => {
    const own = [...sides(r).keys()].map((id) => index(p).capture.get(whereOf(id)[0]) as Capture);
    const o = index(p).orchard.get(own[0]?.orchard ?? "");
    const seen = new Set(own.filter((c) => c.orchard === o?.id).flatMap((c) => c.plants));
    return o && <Field still orchard={o} color={(x: Plant) => (seen.has(x.id) ? SIDE_HUES[sideOf(p, r.subject, x, learnsOf(r).by)] : null)} />;
  };
  const choices = (r: typeof one) => choicesFor(p, r.subject, r);
  const [x, y] = [choices(one), choices(two)];
  const n = (r: typeof one) => countSides(sides(r));
  return {
    a: <Name of={ref("run", one.id)} />, b: <Name of={ref("run", two.id)} />,
    left: field(one), right: field(two),
    over: <><Key all={SIDES.map((s: Side) => [s, SIDE_HUES[s]])} />{one.curve.length > 0 && two.curve.length > 0 && <div className="both-curves"><Sized className="plot-in">{(w, h) => <Curve w={w} h={h} run={two.epochs >= one.epochs ? two : { ...two, epochs: one.epochs }} beside={one} />}</Sized></div>}</>,
    rows: [["Score", one.score.toFixed(2), two.score.toFixed(2)], ["Split", <SideBar key="a" sides={n(one)} />, <SideBar key="b" sides={n(two)} />], ...SIDES.map((s): [string, ReactNode, ReactNode] => [s, count(n(one)[s]), count(n(two)[s])]), ...x.map((c): [string, ReactNode, ReactNode] => [c.name, c.value, y.find((z) => z.id === c.id)?.value ?? ""]).filter(([, m, k]) => m !== k)],
    rests: [one, two].flatMap((r) => usedBy(p, ref("run", r.id))),
  };
}

/** Two models side by side, or nothing where one is not known. */
function models(p: Program, a: Half, b: Half): Beside | null {
  const [one, two] = [index(p).model.get(a.id), index(p).model.get(b.id)];
  if (!one || !two) return null;
  const worst = (m: Model) => wrongOf(p, m).filter((x) => x.seen);
  const id = (m: Model) => { const own = worst(m); return (own.find((x) => two.subject === one.subject && worst(two).some((y) => y.id === x.id)) ?? own[0])?.id; };
  const side = (m: Model, at?: string) => { const s = index(p).subject.get(m.subject) as Subject; return at && <Picture id={at} wide={900}><Both p={p} id={at} s={s} m={m} /></Picture>; };
  const shown = one.subject === two.subject ? id(one) : undefined;
  const errors = (m: Model) => { const own = worst(m); return count(own.reduce((n, x) => n + x.missed + x.turned, 0)); };
  return {
    a: <Name of={ref("model", one.id)} />, b: <Name of={ref("model", two.id)} />, left: side(one, shown ?? id(one)), right: side(two, shown ?? id(two)),
    rows: [["Score", one.score.toFixed(2), two.score.toFixed(2)], ["Task", upper(one.task), upper(two.task)], ["Errors on the holdout", errors(one), errors(two)], ["Model architecture", one.architecture, two.architecture], ["Created", day(one.on), day(two.on)], ["In use", one.inUse ? "Yes" : "No", two.inUse ? "Yes" : "No"]],
    over: <TasksApart one={one} two={two} />,
    rests: [one, two].flatMap((m) => usedBy(p, ref("model", m.id)).filter((r) => r.kind !== "inference")),
  };
}

/** Two inference runs side by side, or nothing where one is not known. */
function inferences(p: Program, a: Half, b: Half): Beside | null {
  const [one, two] = [index(p).inference.get(a.id), index(p).inference.get(b.id)];
  if (!one || !two) return null;
  const side = (x: typeof one) => { const m = index(p).model.get(x.model) as Model; const id = latestOf(p, x, 1)[0]; return id && <Found p={p} id={id} s={index(p).subject.get(m.subject) as Subject} m={m} wide={900} />; };
  const all = (x: typeof one) => foundIn(p, x.id);
  return {
    a: <Name of={ref("inference", one.id)} />, b: <Name of={ref("inference", two.id)} />, left: side(one), right: side(two),
    rows: [["Model", <Name key="a" of={ref("model", one.model)} />, <Name key="b" of={ref("model", two.model)} />], ["Captures", one.captures.length, two.captures.length], ["Images", count(all(one).images), count(all(two).images)], ["Predictions", count(all(one).shapes), count(all(two).shapes)], ["Per image", (all(one).shapes / Math.max(1, all(one).images)).toFixed(1), (all(two).shapes / Math.max(1, all(two).images)).toFixed(1)], ["Capture dates in both", "", capturesOf(p, one).filter((c) => two.captures.includes(c.id)).length || null]],
    rests: [one, two].flatMap((x) => usedBy(p, ref("inference", x.id))),
  };
}

/** Two methods side by side, or nothing where one is not known. */
function methods(p: Program, a: Half, b: Half): Beside | null {
  const [one, two] = [index(p).method.get(a.id), index(p).method.get(b.id)];
  if (!one || !two) return null;
  const steps = (m: typeof one, other: typeof one) => <ol className="plain-steps">{m.steps.map((x, i) => <li key={x} className={other.steps[i] === x ? "" : "differs"}><b>{i + 1}</b>{x}</li>)}</ol>;
  return {
    a: `Version ${one.version}`, b: `Version ${two.version}`, left: steps(one, two), right: steps(two, one),
    rows: [["Why", one.why, two.why], ["Confidence", one.threshold ?? null, two.threshold ?? null], ["Model", one.model ? <Name key="a" of={ref("model", one.model)} /> : null, two.model ? <Name key="b" of={ref("model", two.model)} /> : null], ["Created", `${personName(p, one.made.by)}, ${day(one.made.on)}`, `${personName(p, two.made.by)}, ${day(two.made.on)}`]],
    rests: [one, two].flatMap((m) => usedBy(p, ref("method", m.id))),
  };
}

/** Two orchards side by side, or nothing where one is not known. */
function orchards(p: Program, a: Half, b: Half): Beside | null {
  const [one, two] = [index(p).orchard.get(a.id), index(p).orchard.get(b.id)];
  if (!one || !two) return null;
  const plants = (id: string) => (index(p).plantsIn.get(id) ?? []).filter((x) => x.state !== "replaced");
  const own = (id: string) => new Set(plants(id).flatMap((x) => x.accession ?? []));
  const both = [...own(one.id)].filter((x) => own(two.id).has(x));
  const shared = new Set(both);
  const field = (o: typeof one) => <Field orchard={o} color={(x: Plant) => (x.accession && shared.has(x.accession) ? "#ffe08a" : "#62b6c8")} onPick={(x) => go({ page: "project/plant", of: x.id })} />;
  const row = (name: string, of: (o: Orchard) => ReactNode): [string, ReactNode, ReactNode] => [name, of(one), of(two)];
  return {
    a: <Name of={ref("orchard", one.id)} />, b: <Name of={ref("orchard", two.id)} />, left: field(one), right: field(two),
    over: <Key all={[["Accession in both", "#ffe08a", both.length], ["In one alone", "#62b6c8"]]} />,
    rows: [row("Crops", (o) => o.crops.map((c) => index(p).crop.get(c)?.name).join(", ")), row("Plants", (o) => count(plants(o.id).length)), row("Accessions", (o) => count(own(o.id).size)), row("Dead", (o) => plants(o.id).filter((x) => x.state === "dead").length), row("Planted", (o) => o.planted), row("Capture dates", (o) => p.captures.filter((c) => c.orchard === o.id).length), row("Images", (o) => count(p.captures.filter((c) => c.orchard === o.id).reduce((n, c) => n + c.count, 0)))],
  };
}

/** Two accessions, each on the field that holds most of it, and what was measured on their plants. */
function accessions(p: Program, a: Half, b: Half): Beside | null {
  const [one, two] = [index(p).accession.get(a.id), index(p).accession.get(b.id)];
  if (!one || !two) return null;
  const plants = (x: Accession) => index(p).plantsOf.get(x.id) ?? [];
  const fields = (x: Accession) => [...new Set(plants(x).map((y) => y.orchard))].sort((m, n) => plants(x).filter((y) => y.orchard === n).length - plants(x).filter((y) => y.orchard === m).length);
  const field = (x: Accession) => <Field orchard={index(p).orchard.get(fields(x)[0]) as Orchard} lit={new Set(plants(x).map((y) => y.id))} color={(y: Plant) => (y.accession === x.id ? "#ffe08a" : null)} onPick={(y) => go({ page: "project/plant", of: y.id })} />;
  const row = (name: string, of: (x: Accession) => ReactNode): [string, ReactNode, ReactNode] => [name, of(one), of(two)];
  const measured = p.traits.filter((t) => t.crop === one.crop).flatMap((t) => { const year = yearsOf(p).filter((y) => resultOf(p, t.id, y).measured).slice(-1)[0]; return year ? [{ t, year }] : []; });
  const middleOf = (x: Accession, t: Trait, year: number) => { const own = linesOf(p, t, resultOf(p, t.id, year).values.filter((v) => v.plant.accession === x.id), "accession")[0]; return own && own.mid !== null ? sayMid(p, t, own.mid, year) : ""; };
  return {
    a: <Name of={ref("accession", one.id)} />, b: <Name of={ref("accession", two.id)} />, left: field(one), right: field(two),
    rows: [row("Family", (x) => (x.family ? nameOf(p, ref("family", x.family)) : "None")), row("Orchards", (x) => fields(x).map((o) => orchardName(p, o)).join(", ")), row("Plants", (x) => count(plants(x).length)), ...measured.map(({ t, year }) => row(t.name, (x) => middleOf(x, t, year)))],
  };
}

/** The trait, year and orchard of a side of a comparison of results. */
const partOf = (s: Half) => { const [year, orchard] = (s.rest ?? "").split("@"); return { trait: s.id, year: Number(year), orchard }; };
/** The same accessions in two years or two orchards, one point each, or the families where no accession is in both. */
function Results({ p, a, b, states }: { p: Program; a: Half; b: Half; states: State[]}) {
  const [x, y] = [partOf(a), partOf(b)];
  const t = index(p).trait.get(x.trait) as Trait;
  const { one, two, both } = alike(p, x, y);
  const { here } = useAll();
  const named = (s: typeof x) => [s.orchard ? orchardName(p, s.orchard) : "", String(s.year)].filter((z, i) => z && (i === 0 || x.year !== y.year || !s.orchard)).join(", ");
  const families = (all: Map<string, number>) => { const of = new Map<string, number[]>(); for (const [id, n] of all) { const f = index(p).accession.get(id)?.family; if (f) of.set(f, [...(of.get(f) ?? []), n]); } return new Map([...of].map(([id, n]) => [id, n.reduce((s, z) => s + z, 0) / n.length])); };
  const byFamily = both.length < 3;
  const [left, right] = byFamily ? [families(one), families(two)] : [one, two];
  const kind = byFamily ? "family" : "accession";
  const all = [...left.keys()].filter((id) => right.has(id));
  const gap = (id: string) => (right.get(id) as number) - (left.get(id) as number);
  const moved = [...all].sort((m, n) => Math.abs(gap(n)) - Math.abs(gap(m)));
  const hand = all.includes(here.find ?? "") ? here.find : moved[0];
  const values = all.flatMap((id) => [left.get(id) as number, right.get(id) as number]);
  const say = (n: number, year: number) => (t.kind === "date" ? sayAt(p, t, Math.round(n), year) : sayValue(p, t, { n }));
  return (
    <div className="two">
      <div className="col">
        <Head states={states} title={<Name of={ref("result", t.id)} />}><Modes t={t} on={x.orchard ? "Orchards" : "Years"} /><Beside_ half={a} at="of" other={b} /><Beside_ half={b} at="at" other={a} /></Head>
        {all.length > 0 ? (
          <Sized className="scatter">{(w, h) => {
            const [l, r, top, base] = [62, 16, 12, 44];
            const [lo, hi] = [Math.min(...values), Math.max(...values)];
            const room = (hi - lo || 1) * 0.06;
            const px = (n: number) => l + ((n - lo + room) / (hi - lo + room * 2)) * (w - l - r);
            const py = (n: number) => top + (1 - (n - lo + room) / (hi - lo + room * 2)) * (h - top - base);
            return (
              <svg width={w} height={h} className="plot" aria-label={`${t.name}, ${named(x)} against ${named(y)}`}>
                <rect x={l} y={top} width={w - l - r} height={h - top - base} rx={6} className="well-fill" />
                {ticks(lo, hi, 5).map((n) => <g key={n}><line x1={px(n)} x2={px(n)} y1={top} y2={h - base} className="grid" /><line y1={py(n)} y2={py(n)} x1={l} x2={w - r} className="grid" /><text x={px(n)} y={h - base + 17} textAnchor="middle">{sayAt(p, t, n, x.year)}</text><text x={l - 8} y={py(n) + 4} textAnchor="end">{sayAt(p, t, n, y.year)}</text></g>)}
                <line x1={px(lo)} y1={py(lo)} x2={px(hi)} y2={py(hi)} className="one-line" />
                {all.map((id) => <circle key={id} cx={px(left.get(id) as number)} cy={py(right.get(id) as number)} r={id === hand ? 8 : 5} className={`ok ${id === hand ? "lit-line" : ""}`} style={{ cursor: "pointer" }} onClick={() => turn({ find: id }, true)} />)}
                <text x={w - r} y={h - 6} textAnchor="end" className="soft">{named(x)}</text><text x={l + 8} y={top + 18} className="soft">{named(y)}</text>
              </svg>
            );
          }}</Sized>
        ) : <div className="none-yet">No families in both</div>}
      </div>
      <Docked><aside className="panel" data-panel>
        <h2>{byFamily ? "Families" : "Accessions"} that changed most</h2>
        <Table<string> label="Changed most" rows={moved} keyOf={(id) => id} hand={hand} onHand={(id) => turn({ find: id }, true)} columns={[{ name: byFamily ? "Family" : "Accession", get: (id) => <Name of={ref(kind, id)} /> }, { name: named(x), n: true, get: (id) => say(left.get(id) as number, x.year) }, { name: named(y), n: true, get: (id) => say(right.get(id) as number, y.year) }]} />
        <div className="run-row"><span className="soft">Plants with a value</span><i>{[x, y].map((s) => count(resultOf(p, s.trait, s.year).values.filter((z) => z.n !== null && (!s.orchard || z.plant.orchard === s.orchard)).length)).join(" and ")}</i></div>
      </aside></Docked>
    </div>
  );
}

/** Two ways to measure one trait, held against the same plants: how far off each was, and the plants where they differ. */
function Answers({ p, a, b, judged: [one, two] }: { p: Program; a: Half; b: Half; judged: [Evaluation, Evaluation] }) {
  const { here } = useAll();
  const t = index(p).trait.get(one.trait) as Trait;
  const [m, k] = [a, b].map((x) => index(p).method.get(x.id) as Method);
  const at = new Map(two.plants.map((x) => [x.plant, x]));
  const both = one.plants.filter((x) => at.has(x.plant));
  const side = (e: Evaluation): Evaluation => ({ ...e, plants: both.map((x) => (e === one ? x : at.get(x.plant) as typeof x)) });
  const gap = (x: typeof both[number]) => Math.abs(x.value - (at.get(x.plant)?.value ?? 0));
  const rows = [...both].sort((x, y) => gap(y) - gap(x));
  const hand = rows.find((x) => x.plant === here.find) ?? rows[0];
  const close = (e: Evaluation) => side(e).plants.filter((x) => isClose(t, x)).length;
  const models = [m, k].map((x) => index(p).model.get(x.model ?? ""));
  const s = index(p).subject.get(t.subject ?? "");
  const plant = hand && index(p).plant.get(hand.plant);
  const id = plant && imageFor(p, t, plant, one.year);
  const say = (n: number) => sayValue(p, t, { n });
  const each = (x: Method, e: Evaluation, model?: Model) => (
    <figure key={x.id}>
      <figcaption><Beside_ half={x === m ? a : b} at={x === m ? "of" : "at"} other={x === m ? b : a} />{model && <span className="soft"><Name of={ref("model", model.id)} />{`, ${model.task}`}</span>}</figcaption>
      <div className="bigs">{t.allowed > 0 && <><Big n={meanOff(t, side(e).plants).size}>mean error, either way</Big><Big n={meanOff(t, side(e).plants).signed}>{`on average, ${meanOff(t, side(e).plants).way}`}</Big></>}<Big n={`${close(e)} of ${both.length}`}>{t.allowed ? `within ${sayGap(t, t.allowed)}` : "the same"}</Big></div>
      <Sized className="scatter short">{(w, h) => <Scatter w={w} h={h} p={p} t={t} e={side(e)} hand={hand?.plant} onHand={(y) => turn({ find: y }, true)} />}</Sized>
      {id && s && model && <Picture id={id} wide={700} subject={s.id}><Both p={p} id={id} s={s} m={model} /></Picture>}
    </figure>
  );
  return (
    <div className="two">
      <div className="col">
        <div className="head-row"><h1><Name of={ref("trait", t.id)} /></h1><Modes t={t} on="Methods" /></div>
        {models[0] && models[1] && <TasksApart one={models[0]} two={models[1]} />}
        <div className="beside">{each(m, one, models[0])}{each(k, two, models[1])}</div>
      </div>
      <Docked><aside className="panel" data-panel>
        <h2>Highest differences by plant</h2>
        <Table<typeof both[number]> label="Plants" rows={rows} keyOf={(x) => x.plant} hand={hand?.plant} onHand={(x) => turn({ find: x.plant }, true)} onOpen={(x) => go({ page: "project/plant", of: x.plant })} columns={[{ name: "Plant", get: (x) => <Name of={ref("plant", x.plant)}>{new Set(both.map((y) => index(p).plant.get(y.plant)?.orchard)).size > 1 ? undefined : plotName(index(p).plant.get(x.plant) as Plant)}</Name> }, { name: `Version ${m.version}`, n: true, get: (x) => say(x.value) }, { name: `Version ${k.version}`, n: true, get: (x) => say(at.get(x.plant)?.value ?? 0) }, { name: "Reference", n: true, get: (x) => say(x.truth) }]} />
        <Section name="Reference measurements">{p.references.some((r) => r.id === one.against) ? <div className="row"><Name of={ref("reference", one.against)} /></div> : <p>Labels by people on the holdout</p>}</Section>
      </aside></Docked>
    </div>
  );
}
/** That two models of different tasks are not scored alike. */
function TasksApart({ one, two }: { one: Model; two: Model }) {
  return one.task === two.task ? null : <p className="note-in" data-apart>{`The scores cannot be compared: ${one.task} is evaluated on ${TASKS[one.task].teaches}, ${two.task} on ${TASKS[two.task].teaches}. Compare the values of the trait.`}</p>;
}

/** The others of its kind a side can be changed for, the nearest first. */
function othersOf(p: Program, x: Half): { half: string; name: string }[] {
  const named = (kind: Ref["kind"], all: { id: string }[]) => all.map((y) => ({ half: `${kind}:${y.id}`, name: nameOf(p, ref(kind, y.id)) }));
  const near = <T extends { id: string; subject: string }>(all: T[]): T[] => { const own = all.find((y) => y.id === x.id)?.subject; return [...all].sort((y, z) => +(z.subject === own) - +(y.subject === own)); };
  if (x.kind === "labeling") return (p.labelings.find((l) => l.id === x.id)?.versions ?? []).map((y) => ({ half: `labeling:${x.id}/${y.n}`, name: `Version ${y.n}, ${personName(p, y.by)}` }));
  if (x.kind === "run") return named("run", near(p.runs));
  if (x.kind === "model") return named("model", near(p.models));
  if (x.kind === "inference") return named("inference", near(p.inferences.map((y) => ({ id: y.id, subject: index(p).model.get(y.model)?.subject ?? "" }))));
  if (x.kind === "method") { const of = index(p).method.get(x.id)?.trait; return p.methods.filter((m) => m.trait === of).map((m) => ({ half: `method:${m.id}`, name: `Version ${m.version}` })); }
  if (x.kind === "orchard") return named("orchard", p.orchards);
  if (x.kind === "accession") { const own = index(p).accession.get(x.id); return named("accession", p.accessions.filter((y) => y.crop === own?.crop).sort((y, z) => +(z.family === own?.family) - +(y.family === own?.family)).slice(0, 40)); }
  if (x.kind !== "result") return [];
  const [year, orchard] = (x.rest ?? "").split("@");
  return orchard ? orchardsWith(p, x.id, Number(year)).map((o) => ({ half: `result:${x.id}/${year}@${o}`, name: orchardName(p, o) })) : yearsMeasured(p, x.id, yearsOf(p)).map((y) => ({ half: `result:${x.id}/${y}`, name: String(y) }));
}
/** The orchards with a value of a trait in a year. */
const orchardsWith = (p: Program, trait: string, year: number): string[] => [...new Set(resultOf(p, trait, year).values.flatMap((v) => (v.n !== null ? [v.plant.orchard] : [])))];
/** The name of one side, which opens the others of its kind. */
function Beside_({ half, at, other, said = [] }: { half: Half; at: "of" | "at"; other: Half; said?: State[] }) {
  const { p } = useAll();
  const all = othersOf(p, half);
  const on = sideOf_(half);
  const name = all.find((x) => x.half === on)?.name ?? "";
  const same = said.find((s) => name === wordsOf(s) || name.startsWith(`${wordsOf(s)}, `));
  return <Menu label={at === "of" ? "First" : "Second"} className="chip" face={<>{same ? <span className="face-in"><span className="says" data-state={same.key}><span className="words">{wordsOf(same)}</span></span>{name.slice(wordsOf(same).length)}</span> : name}<ChevronDown className="i" /></>}>{(close) => all.map((x) => <MenuItem key={x.half} name={x.name} checked={x.half === on} why={x.half === sideOf_(other) && x.half !== on ? "Shown next to it" : null} onPick={() => { close(); turn({ [at]: x.half, find: undefined }, true); }} />)}</Menu>;
}
/** What of a trait is laid side by side: its years, its orchards or its methods. */
function Modes({ t, on }: { t: Trait; on: "Years" | "Orchards" | "Methods" }) {
  const { p } = useAll();
  const years = yearsMeasured(p, t.id, yearsOf(p));
  const where = years[0] ? orchardsWith(p, t.id, years[0]) : [];
  const ways = methodsBeside(p, t.id);
  const all: [typeof on, [string, string] | null][] = [["Years", years.length > 1 ? [`result:${t.id}/${years[1]}`, `result:${t.id}/${years[0]}`] : null], ["Orchards", where.length > 1 ? [`result:${t.id}/${years[0]}@${where[0]}`, `result:${t.id}/${years[0]}@${where[1]}`] : null], ["Methods", ways]];
  return <div className="chips">{all.flatMap(([name, to]) => (to ? [<button type="button" key={name} aria-pressed={name === on} className={`chip ${name === on ? "on" : ""}`} onClick={() => turn({ of: to[0], at: to[1], find: undefined }, true)}>{name}</button>] : []))}</div>;
}

/** A subject before its values were renamed, beside it now. */
function subjects(p: Program, a: Half): Beside | null {
  const s = index(p).subject.get(a.id);
  if (!s) return null;
  const list = (then: boolean) => <ul className="versus">{s.values.map((v) => <li key={v.id}><i className="key" style={{ background: v.color }}>{v.key}</i>{then ? (v.renamed?.from ?? v.name) : v.name}</li>)}</ul>;
  const when = s.values.find((v) => v.renamed)?.renamed;
  return {
    a: "Version 1", b: when ? `Version 2, ${day(when.on)}` : "Version 2", left: list(true), right: list(false),
    rows: s.values.filter((v) => v.renamed).map((v): [string, ReactNode, ReactNode] => [v.key, v.renamed?.from, v.name]),
  };
}
/** An image matched by its place in the capture, beside the plant a person matched it to. */
function matches(p: Program, a: Half): Beside | null {
  const x = imageOf(p, a.id);
  const now = x?.note.plant;
  if (!x || !now) return null;
  const plot = (id?: string) => { const y = index(p).plant.get(id ?? ""); return y ? <Name of={ref("plant", y.id)} /> : "None"; };
  return {
    a: `Matched by ${index(p).capture.get(x.capture)?.match ?? "file name"}`, b: now.by ? `By ${personName(p, now.by)}` : "Matched again", left: <figure className="versus"><Picture id={x.id} wide={600} /><figcaption>{plot(x.shows[0])}</figcaption></figure>, right: <figure className="versus"><Picture id={x.id} wide={600} /><figcaption>{plot(now.id)}</figcaption></figure>,
    rows: [["Plot", plot(x.shows[0]), plot(now.id)]],
  };
}
const KINDS: Record<string, (p: Program, a: Half, b: Half, at: number) => Beside | null> = { labeling: labelings, run: runs, model: models, inference: inferences, method: methods, orchard: orchards, accession: accessions, subject: subjects, match: matches };

/** The comparison page: two things of a kind side by side, and what differs. */
export function Compare() {
  const { p, here, states } = useAll();
  useHand(null);
  const [a, b] = pairIn(p, here);
  if (a?.kind === "result" && b) return <Results p={p} a={a} b={b} states={states} />;
  const pair = a?.kind === "method" && b ? judgedAlike(p, a.id, b.id) : null;
  if (a && b && pair) return <Answers p={p} a={a} b={b} judged={pair} />;
  const x = a && b && KINDS[a.kind]?.(p, a, b, Number(here.find ?? 0));
  if (!x || !a || !b) return <div className="empty"><div><h1>Nothing to compare yet</h1><p>Select labels, training runs, models, orchards or results to compare</p></div></div>;
  const title = ofThing(states, ref("page", "first"));
  return (
    <div className="two">
      <div className="col">
        {states.some((s) => !s.on) && <Head states={states} />}
        {a.kind === "labeling" && <div className="head-row"><h1><Name of={ref("labeling", a.id)} /></h1></div>}
        {a.kind === "method" && <div className="head-row"><h1><Name of={ref("trait", index(p).method.get(a.id)?.trait ?? "")} /></h1><Modes t={index(p).trait.get(index(p).method.get(a.id)?.trait ?? "") as Trait} on="Methods" /></div>}
        {x.over}
        <div className="beside">
          <figure><figcaption>{title.filter((s) => { const shown = othersOf(p, a).find((y) => y.half === sideOf_(a))?.name ?? ""; return shown !== wordsOf(s) && !shown.startsWith(`${wordsOf(s)}, `); }).map((s) => <Says key={s.key} s={s} plain />)}<Beside_ half={a} at="of" other={b} said={title} /></figcaption><div className="beside-in">{x.left}</div></figure>
          <figure><figcaption><Beside_ half={b} at="at" other={a} /></figcaption><div className="beside-in">{x.right}</div></figure>
        </div>
      </div>
      <Docked><aside className="panel" data-panel>
        <div className="against"><span /><b>{x.a}</b><b>{x.b}</b>{x.rows.filter(([, m, k]) => m !== null && k !== null).map(([name, m, k]) => <Fragment key={name}><span>{name}</span><span>{m}</span><span className={m !== "" && m !== k && typeof m !== "object" ? "differs" : ""}>{k}</span></Fragment>)}</div>
        {x.rests && x.rests.length > 0 && <Section name="Used by">{x.rests.slice(0, 8).map((r, i) => <div key={i} className="row"><Name of={r} /></div>)}</Section>}
      </aside></Docked>
    </div>
  );
}
