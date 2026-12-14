/** The pages of results: the list, a trait's results, an evaluation, the selections and the exports. */
import { useMemo } from "react";

import { X } from "lucide-react";
import type { Here } from "../app/here";
import { NO_VIEW } from "../app/here";
import { SELECTIONS } from "../app/filter";
import { useFilter } from "../ui/Filter";
import { go, turn, useApp } from "../app/store";
import { behind } from "../commands/do";
import { Axis, endsOf, hasNames, namesOf, painter, Plants, sayAt, Scatter, Share, spanFor, Spread } from "../draw/charts";
import { Field, Key, Ramp } from "../draw/Field";
import { NO_FIELD_VALUE, NOT_IN_TABLE, captureYear, day, ofDate, readOfYear, yearsOf, meanOff, plotsNote, sayOff, levelsOf, methodNow, sayLevel, sayRated, sayTolerance, shareNeeded, type Evaluation, type Export, index, isClose, judged, middle, nameOf, orchardName, personName, type Plant, type PlantValue, plotName, type Program, ref, type Reference, resultOf, sayGap, sayValue, type Selection, standingOf, type Trait, usedBy, yearOf, yearsMeasured, cropOn, plantsFor, runsOf, staleOf } from "../program";
import { asksFor, lost, measuredIn, resultTraitsIn, missesOf, ofPage, ofThing, type View, yearOfResult, firstStep, stepOf, inView, viewOf } from "../states";
import { Bar, type Column, Filtered, Head, List, needsFirst, Panel, Row, Sized, Table, useHand, Docked } from "../ui/parts";
import { Command, Link, Name, Needs, Says, Who } from "../ui/said";
import { count, several } from "../words";
import { Empty, Marked, Next, Section, useAll, NoneInView } from "./kit";
import { coversOf, howOf, imageFor, kindLine, shareOf, Trust, TRUST } from "./traits";
import { capturesOf } from "./inference";
import { peopleAgree } from "./training";

/** The values of a trait in a year, of the plants in view. */
const valuesInView = (p: Program, t: Trait, v: View, year: number): PlantValue[] => resultOf(p, t.id, year).values.filter((x) => v.plantIn(x.plant));
/** The mean of some numbers, or 0 where there are none. */
const meanOf = (all: number[]): number => all.reduce((n, x) => n + x, 0) / Math.max(1, all.length);

/** A trait's result of one year, as a row of the list of results; a trait with none in view has a row with no year. */
interface Yearly_ { t: Trait; year: number | null; own: PlantValue[]; n: number }
/** The list of results: each trait grown in view, by year, the measured first. */
export function Traits_() {
  const { p, here, v, states } = useAll();
  const rows = resultTraitsIn(p, v).sort((a, b) => +(measuredIn(p, b, v) > 0) - +(measuredIn(p, a, v) > 0));
  const hand = rows.find((t) => t.id === here.of);
  useHand(hand ? ref("result", hand.id) : null);
  if (!rows.some((t) => measuredIn(p, t, v))) return p.traits.some((t) => measuredIn(p, t, viewOf(p, NO_VIEW))) ? <NoneInView says="No results in this view" /> : <Empty states={ofPage(states)} next={firstStep(p)} />;
  const lines: Yearly_[] = rows.flatMap((t): Yearly_[] => { const years = yearsMeasured(p, t.id, v.years); return years.length ? years.map((year) => { const own = valuesInView(p, t, v, year); return { t, year, own, n: own.filter((x) => x.n !== null).length }; }) : [{ t, year: null, own: [], n: 0 }]; });
  return (
    <div className="col">
      <Head states={states} />
      <Table<Yearly_> label="Traits" rows={lines} keyOf={(l) => `${l.t.id}/${l.year}`} hand={hand ? `${hand.id}/${lines.find((l) => l.t === hand)?.year}` : undefined} tall={64} onHand={(l) => turn({ of: l.t.id }, true)} onOpen={(l) => go({ page: "results/trait", of: l.t.id, years: l.year && yearsOf(p).length > 1 ? [l.year] : [] })} columns={[
        { name: "Trait", get: ({ t, year }) => { const s = ofThing(states, ref("result", t.id)); return <span className="two-line"><b>{s.length ? s.map((x) => <Says key={x.key} s={x} plain />) : <Name of={ref("result", t.id)}>{t.name}</Name>}</b><i>{[p.crops.length > 1 ? index(p).crop.get(t.crop)?.name : "", year ?? kindLine(p, t)].filter(Boolean).join(", ")}</i></span>; } },
        { name: "Spread over the plants", w: 240, grows: true, get: (l) => (l.n && l.year ? <Sized className="spread tiny">{(w, h) => <Spread w={w} h={h} p={p} t={l.t} values={l.own} year={l.year as number} />}</Sized> : <Next step={stepOf(p, l.t)} />) },
        { name: "Plants with a value", get: (l) => (l.own.length ? <span className="with-bar"><Bar share={l.n / l.own.length} /><i>{`${count(l.n)} of ${count(l.own.length)}`}</i></span> : "") },
        { name: "Measured", get: (l) => howOf(p, l.t) },
        { name: "Evaluation", get: ({ t, year }) => { if (!year) return ""; const s = standingOf(p, t.id, undefined, year); return s.state === "by people" ? "" : <span className="two-line"><Trust p={p} t={t} year={year} />{staleOf(p, t.id) ? <i className="warn" data-tip={staleOf(p, t.id)}>Out of date</i> : s.why && s.state !== "validated" && <i data-tip={s.why}>{s.why}</i>}</span>; } },
      ]} />
    </div>
  );
}

/** The plants of a result gathered by what they share, in the order of their middle value: the earliest day first, or the largest. */
interface Line { id: string; kind: "accession" | "family" | "plant"; values: PlantValue[]; mid: number | null }
/** The lines of a chart of a trait's values, one for each accession or family. */
export function linesOf(p: Program, t: Trait, values: PlantValue[], by: Line["kind"]): Line[] {
  const { accession } = index(p);
  const all = new Map<string, PlantValue[]>();
  for (const x of values) {
    const key = by === "plant" ? x.plant.id : by === "accession" ? x.plant.accession : accession.get(x.plant.accession ?? "")?.family;
    if (key) { const own = all.get(key); if (own) own.push(x); else all.set(key, [x]); }
  }
  const lines = [...all].map(([id, own]): Line => { const n = own.flatMap((x) => (x.n === null ? [] : [x.n])); return { id, kind: by, values: own, mid: n.length ? (t.kind === "presence" ? meanOf(n) : middle(n)) : null }; });
  return lines.filter((l) => l.mid !== null).sort((a, b) => (t.kind === "date" ? 1 : -1) * ((a.mid as number) - (b.mid as number)) || (a.id < b.id ? -1 : 1));
}
/** How the plants of a trait are best gathered: by accession where most have several plants, and by family where each is one. */
function gathers(p: Program, t: Trait): Line["kind"][] {
  const own = p.accessions.filter((a) => a.crop === t.crop);
  if (!own.length) return ["plant"];
  const single = own.filter((a) => (index(p).plantsOf.get(a.id)?.length ?? 0) < 2).length;
  const families = p.families.length > 0 && own.some((a) => a.family);
  return single > own.length / 2 && families ? ["family", "accession", "plant"] : families ? ["accession", "family", "plant"] : ["accession", "plant"];
}
/** A middle value of a trait as a person reads it: a day, a share or a number with its unit. */
export const sayMid = (p: Program, t: Trait, n: number, year: number): string => (t.kind === "date" ? sayAt(p, t, Math.round(n), year) : t.kind === "presence" ? `${Math.round(n * 100)}%` : sayValue(p, t, { n }));
const BY = { accession: "Accessions", family: "Families", plant: "Plants" };

/** A plant's value with the year it is of. */
type Yearly = PlantValue & { year: number };
/** What a result's export carries beside each value: whether its method is validated for the plant's orchard and year, the tolerance, and the evaluation behind it. */
function trustColumns(p: Program, t: Trait): Column<Yearly>[] {
  const of = (y: Yearly) => standingOf(p, t.id, y.plant.orchard, y.year);
  return [
    { name: "Validated", get: (y) => TRUST[of(y).state] },
    { name: "Tolerance", get: () => sayTolerance(t) },
    { name: "Evaluation", get: (y) => { const e = of(y).evaluation; if (!e) return ""; const j = judged(p, e); return <Name of={ref("evaluation", e.id)}>{`${j.within} of ${j.of} plants within tolerance, ${coversOf(p, e)}`}</Name>; } },
    { name: "Error", n: true, get: (y) => { const d = of(y).evaluation?.plants.find((z) => z.plant === y.plant.id); return d ? sayOff(t, d.value - d.truth) : ""; } },
  ];
}

/** The page of one trait's results: its values, how far they are trusted, and how they were made. */
export function Result_() {
  const { p, here, v, states } = useAll();
  const t = index(p).trait.get(here.of as string) as Trait;
  const picking = useApp((s) => s.picking);
  const some = here.at?.startsWith("plots:") ? ref("picked", here.at.slice(6)) : null;
  useHand(some ?? (index(p).plant.has(here.at ?? "") ? ref("plant", here.at as string) : index(p).accession.has(here.at ?? "") ? ref("accession", here.at as string) : index(p).family.has(here.at ?? "") ? ref("family", here.at as string) : ref("result", t.id)));
  const year = yearOfResult(p, t, v);
  const own = useMemo(() => valuesInView(p, t, v, year), [p, t, v, year]);
  const ways = gathers(p, t);
  const by = ways.find((x) => x === here.by) ?? ways[0];
  const typed = here.find && here.find !== "no value" ? here.find.toLowerCase() : "";
  const lines = useMemo(() => linesOf(p, t, own, by).filter((l) => !typed || l.kind !== "plant" || `${plotName(index(p).plant.get(l.id) as Plant)} ${nameOf(p, ref("accession", index(p).plant.get(l.id)?.accession ?? ""))}`.toLowerCase().includes(typed)), [p, t, own, by, typed]);
  const measured = own.filter((x) => x.n !== null);
  const line = lines.find((l) => l.id === here.at || l.values.some((x) => x.plant.id === here.at)) ?? lines[0];
  const held = own.find((x) => x.plant.id === here.at) ?? line?.values.find((x) => x.n !== null);
  const picked = some ? plantsFor(p, some) : [];
  const scene = index(p).subject.get(t.subject ?? "")?.scene;
  const visits = t.kind === "date" ? v.captures.filter((c) => c.scene === scene && captureYear(p, c) === year).map((c) => c.day) : [];
  const where = v.orchards.filter((o) => own.some((x) => x.plant.orchard === o.id));
  const o = where.find((x) => x.id === (picked[0]?.orchard ?? held?.plant.orchard)) ?? where[0];
  const page = ofPage(states);
  if (!measured.length) return <div className="two"><div className="col"><Head states={states} title={nameOf(p, ref("trait", t.id))} /><div className="empty"><div><h1>No result yet</h1>{behind(p, ref("trait", t.id)).length > 0 ? <Command name="Update results" on={ref("trait", t.id)} look="main" /> : stepOf(p, t) ? <Next step={stepOf(p, t)} look="main" /> : <><p>None in the selected orchards and years</p><button type="button" className="cmd main" data-to="results/trait" onClick={() => turn({ orchards: [], years: [] })}><span>Show all of them</span></button></>}</div></div></div><Panel of={ref("result", t.id)} /></div>;
  const of = new Map(own.map((x) => [x.plant.id, x]));
  const paint = painter(p, t, own);
  const [from, to] = endsOf(p, t, own, year);
  const names = hasNames(t) ? namesOf(p, t) : null;
  const blanks = here.find === "no value";
  const reasons = new Map<string, PlantValue[]>();
  for (const x of own) if (x.n === null) reasons.set(x.blank ?? "", [...(reasons.get(x.blank ?? "") ?? []), x]);
  const span = spanFor(own);
  const cols: Column<Line>[] = [
    { name: " ", n: true, get: (l) => <span className="faint">{lines.indexOf(l) + 1}</span> },
    { name: BY[by].replace(/ies$/, "y").replace(/s$/, ""), get: (l) => <Name of={ref(l.kind, l.id)}>{l.kind === "plant" ? `${plotName(index(p).plant.get(l.id) as Plant)}` : undefined}</Name> },
    ...(by === "plant" ? [] : [{ name: "Plants", n: true, get: (l: Line) => l.values.length }, { name: "No value", n: true, get: (l: Line) => { const n = l.values.filter((x) => x.n === null).length; return n || <span className="faint">0</span>; } }]),
    { name: t.kind === "presence" ? "With it" : by === "plant" ? "Value" : "Median", n: true, get: (l) => <b>{by === "plant" ? sayValue(p, t, l.values[0]) : sayMid(p, t, l.mid as number, year)}</b> },
    { name: "Values", head: <Sized className="line-in">{(w) => <Axis w={w} p={p} t={t} span={span} year={year} />}</Sized>, w: 260, grows: true, get: (l) => <Sized className="line-in">{(w) => <Plants w={w} p={p} t={t} values={l.values} span={span} allowed={by === "plant" ? 0 : t.allowed} />}</Sized> },
  ];
  return (
    <div className="two">
      <div className="col">
        <Head states={states.filter((s) => s.key !== "Result/a plant with no value")} title={nameOf(p, ref("trait", t.id))} />
        <Sized className="spread over">{(w, h) => <Spread w={w} h={h} p={p} t={t} values={own} year={year} visits={visits} hand={held && held.n !== null ? [held.n] : []} />}</Sized>
        <div className="chips wrap">
          {ways.length > 1 && ways.map((x) => <button type="button" key={x} aria-pressed={!blanks && by === x} className={`chip ${!blanks && by === x ? "on" : ""}`} onClick={() => turn({ by: x, find: undefined, at: held?.plant.id ?? here.at })}>{BY[x]}</button>)}
          {page.filter((s) => s.key === "Result/a plant with no value").map((s) => <span key={s.key} className={`chip-in ${blanks ? "on" : ""}`}><Says s={s} plain /></span>)}
          {by === "plant" && <span className="soft">{plotsNote(own.map((x) => x.plant))}</span>}
          {by === "plant" && <input className="find" aria-label="Find a plot or accession" placeholder="Find a plot or accession" value={typed ? here.find : ""} onChange={(e) => turn({ find: e.target.value || undefined }, true)} />}
          {!(by === "plant" && typed) && <Filtered />}<span className="grow" />
        </div>
        {blanks ? (
          <div className="blanks">
            <div className="reasons">{[...reasons].sort((a, b) => b[1].length - a[1].length).map(([why, all]) => <div key={why} className="run-row"><span>{why}</span><i>{count(all.length)}</i><Bar share={all.length / (own.length - measured.length)} /></div>)}</div>
            <Table<PlantValue> label="Plants with no value" rows={[...reasons.values()].flat()} keyOf={(x) => x.plant.id} hand={here.at} onHand={(x) => turn({ at: x.plant.id }, true)} onOpen={(x) => go({ page: "home/plant", of: x.plant.id })} columns={[{ name: "Plant", get: (x) => <Name of={ref("plant", x.plant.id)} /> }, { name: "Accession", get: (x) => (x.plant.accession ? <Name of={ref("accession", x.plant.accession)} /> : "None") }, { name: "Why", get: (x) => x.blank }]} />
          </div>
        ) : (
          by === "plant" && typed && !lines.length ? <div className="empty-find">{(() => { const blank = own.filter((x) => x.n === null && `${plotName(x.plant)} ${nameOf(p, ref("accession", x.plant.accession ?? ""))}`.toLowerCase().includes(typed)); return blank.length ? blank.slice(0, 6).map((x) => <p key={x.plant.id} className="note-in"><Name of={ref("plant", x.plant.id)}>{plotName(x.plant)}</Name>{`: no value, ${(x.blank ?? "").toLowerCase()}`}</p>) : <p className="soft note-in">No plot or accession matches</p>; })()}</div> :
          <Table<Line> label={BY[by]} rows={lines} columns={cols} keyOf={(l) => l.id} hand={line?.id} onHand={(l) => turn({ at: l.id }, true)} onOpen={(l) => go(l.kind === "plant" ? { page: "home/plant", of: l.id } : { page: "home/orchards", by: l.kind, of: l.id })} />
        )}
      </div>
      <Docked><aside className="panel" data-panel>
        {o && <div className="peek map"><Field orchard={o} color={(x) => paint(of.get(x.id))} tell={(x) => { const y = of.get(x.id); return y ? (y.n === null ? (y.blank ?? "") : sayValue(p, t, y)) : "No value"; }} lit={some ? new Set(picked.map((x) => x.id)) : line ? new Set(line.values.map((x) => x.plant.id)) : undefined} onPick={(x) => turn({ at: x.id }, true)} picking={picking} onSome={(plots) => { useApp.setState({ picking: false }); turn({ at: `plots:${o.id}/${runsOf(plots)}` }, true); }} /></div>}
        <div className="key-at">{names ? <Key all={names} /> : <Ramp from={from} to={to} />}</div>
        {(() => { const x = readOfYear(p, t.id, year); return x ? <Row name="Predictions"><Link to={{ page: "inference/predictions", of: x.id }}>{nameOf(p, ref("inference", x.id))}</Link>{lost(p, capturesOf(p, x)).length > 0 && <span className="warn">{" Its images are not found"}</span>}</Row> : null; })()}
        {o && where.length > 1 && <p className="soft"><Name of={ref("orchard", o.id)}>{orchardName(p, o.id)}</Name></p>}
        {some ? <section className="held"><div className="head-row"><h2>{several(picked.length, "plant")}</h2><span className="grow" /><button type="button" className="chip" onClick={() => turn({ at: undefined }, true)}>Clear</button></div><div className="pair">{(["Keep", "Cross", "Drop"] as const).map((x) => <Command key={x} name={x} on={some} />)}</div></section> : held && <Held p={p} t={t} x={held} year={year} />}
        <Made p={p} t={t} />
      </aside></Docked>
    </div>
  );
}

/** One plant of a result: its number beside its reference, and the image it was measured on. */
function Held({ p, t, x, year }: { p: Program; t: Trait; x: PlantValue; year: number }) {
  const s = index(p).subject.get(t.subject ?? "");
  const id = imageFor(p, t, x.plant, year, x.day);
  const g = p.references.find((r) => r.trait === t.id && yearOf(r.on) === year)?.rows.find((r) => r.plant === x.plant.id);
  const shares = t.kind === "date" ? shareOf(p, t, x.plant, year) : [];
  return (
    <section className="held">
      <div className="head-row"><h2><Name of={ref("plant", x.plant.id)} /></h2><span className="soft">{x.plant.accession ? nameOf(p, ref("accession", x.plant.accession)) : ""}</span></div>
      <div className="held-value"><b className="val-in">{x.n === null ? x.blank : sayRated(p, t, x)}</b><span className="soft">{year}</span></div>
      <div className="pair"><Command name="Keep" on={ref("plant", x.plant.id)} look="small" /><Command name="Exclude" on={ref("plant", x.plant.id)} look="small" /><Command name="Include" on={ref("plant", x.plant.id)} look="small" /></div>
      {g && <Row name="Reference">{sayValue(p, t, { n: g.value })}</Row>}
      {shares.length > 1 && <Sized className="plot-in short">{(w, h) => <Share w={w} h={h} all={shares} level={t.level} on={x.day} />}</Sized>}
      {id && s && <div className="peek wide"><Marked id={id} s={s} model={resultOf(p, t.id, year).method?.how !== "people"} wide={420} /></div>}
    </section>
  );
}

/** What a result was made from, one line to a step, back to its images. */
function Made({ p, t }: { p: Program; t: Trait }) {
  const m = p.methods.find((x) => x.trait === t.id && x.state === "in use");
  const model = m?.model ? index(p).model.get(m.model) : undefined;
  const out = usedBy(p, ref("result", t.id));
  const scene = index(p).subject.get(t.subject ?? "")?.scene;
  return (
    <>
      <section className="chain">
        <h3>Source</h3>
        {m && <div className="row"><Name of={ref("method", m.id)}>{`Method, version ${m.version}`}</Name></div>}
        {t.of.map((id) => <div key={id} className="row"><Name of={ref("result", id)} /></div>)}
        {model && <div className="row"><Name of={ref("model", model.id)} /></div>}
        {model?.run && <div className="row"><Name of={ref("run", model.run)} /></div>}
        {t.subject && <div className="row"><Link to={{ page: "annotate/labels", filter: [`subject:${t.subject}`] }}>Labels</Link></div>}
        {scene && <div className="row"><Link to={{ page: "home/images", by: "capture" }}>{several(p.captures.filter((c) => c.scene === scene && cropOn(p, c) === t.crop).length, "capture")}</Link></div>}
      </section>
      {out.length > 0 && <section className="chain"><h3>Used by</h3>{out.map((r) => <div key={`${r.kind}${r.id}`} className="row"><Name of={r} /></div>)}</section>}
    </>
  );
}

/** The table of reference measurements an evaluation was judged against. */
const againstOf = (p: Program, e: Evaluation): Reference | undefined => p.references.find((r) => r.id === e.against);
/** The page of one evaluation: how the method agreed with its reference, plant by plant. */
export function Evaluation_() {
  const { p, here, states } = useAll();
  const e = p.evaluations.find((x) => x.id === here.of) ?? p.evaluations[0];
  useHand(e ? ref("evaluation", e.id) : null);
  if (!e) return <div className="empty"><div><h1>Nothing to evaluate yet</h1><div className="next small"><p>A result by people is not evaluated</p><Command name="New training run" look="small" /></div></div></div>;
  const t = index(p).trait.get(e.trait) as Trait;
  const j = judged(p, e);
  const s = index(p).subject.get(t.subject ?? "");
  const missed = missesOf(p, e.id);
  const far = [...e.plants].sort((x, y) => +isClose(t, x) - +isClose(t, y) || Math.abs(y.value - y.truth) - Math.abs(x.value - x.truth));
  const agree = peopleAgree(p, t.subject ?? "");
  const against = againstOf(p, e);
  const hand = here.at ?? missed[0]?.plant;
  const page = ofPage(states);
  return (
    <div className="two">
      <div className="col">
        <Head states={page.filter((x) => x.key !== "Evaluation/many")} title={page.some((x) => x.title) ? undefined : nameOf(p, ref("trait", t.id))}>{page.some((x) => x.title) && <span className="soft"><Name of={ref("trait", t.id)} /></span>}</Head>
        <Sized className="scatter">{(w, h) => <Scatter w={w} h={h} p={p} t={t} e={e} hand={hand} onHand={(id) => turn({ at: id }, true)} />}</Sized>
        <div className="bigs">
          <div className="big"><b className={j.validated ? "good" : ""}>{`${j.within} of ${j.of}`}</b><span>{t.allowed ? `within ${sayGap(t, t.allowed)}` : "the same"}</span></div><div className="big"><b>{`${e.need} of ${j.of}`}</b><span>{`needed, ${shareNeeded(t) * 100}%`}</span></div>
          {t.allowed > 0 && <><div className="big"><b>{meanOff(t, e.plants).size}</b><span>mean error, either way</span></div><div className="big"><b>{meanOff(t, e.plants).signed}</b><span>{`on average, ${meanOff(t, e.plants).way}`}</span></div></>}
          {agree !== null && <div className="big"><b>{`${Math.round(agree * 100)}%`}</b><span>agreement of both people</span></div>}
        </div>
      </div>
      <Panel of={ref("evaluation", e.id)} title={missed.length || t.allowed ? "Highest errors" : "No errors"}>
        <div className="stack">{!missed.length && !t.allowed ? null : (here.at && !far.slice(0, 3).some((x) => x.plant === here.at) ? [...e.plants.filter((x) => x.plant === here.at), ...far] : far).slice(0, 3).map((x) => { const plant = index(p).plant.get(x.plant) as Plant; const id = s ? imageFor(p, t, plant, e.year) : null; return (
          <figure key={x.plant} className={x.plant === hand ? "on" : ""}>{id && s && <Marked id={id} s={s} model wide={420} />}<figcaption><Name of={ref("plant", x.plant)} /><span className={isClose(t, x) ? "" : "warn"}>{`${sayValue(p, t, { n: x.value, ...(t.kind === "date" ? { day: undefined } : {}) }, true)}, reference ${sayValue(p, t, { n: x.truth })}`}</span></figcaption></figure>); })}</div>
        <Row name="Reference">{against ? <Name of={ref("reference", against.id)} /> : "Labels by people on the holdout"}</Row><Row name="By"><Who id={e.by} />{`, ${day(e.on)}`}</Row><Row name="Year">{e.year}</Row>
        {p.evaluations.filter((x) => x.trait === t.id).length > 1 && <Section name={page.filter((x) => x.key === "Evaluation/many").map((x) => <Says key={x.key} s={x} plain />)}>{p.evaluations.filter((x) => x.trait === t.id).map((x) => <div key={x.id} className={`row ${x === e ? "on" : ""}`}>{ofThing(states, ref("evaluation", x.id)).map((y) => <Says key={y.key} s={y} plain />)}</div>)}</Section>}
      </Panel>
    </div>
  );
}

/** The traits the selections are read by: those asked for, or the one they were picked by and the next few. */
export const columnsOf = (p: Program, here: Here, lead: Trait, year: number): string[] => here.subject?.split(",") ?? [lead, ...p.traits.filter((t) => t.crop === lead.crop && t !== lead && resultOf(p, t.id, year).measured)].slice(0, 4).map((t) => t.id);
const MARK = { Keep: "good", Cross: "cross", Drop: "faint" };
/** The plants selected in view, with why each was. */
export function Selections() {
  const { p, here, v, states } = useAll();
  const filter = useFilter(p, here, SELECTIONS, (w) => p.selections.filter((z) => inView(p, w, ref("selection", z.id))));
  const own = filter.shown;
  const first = own.find((z) => z.id === here.of) ?? own[0];
  const crops = [...new Set(own.map((z) => index(p).plant.get(z.plant)?.crop ?? ""))];
  const leads = crops.flatMap((c) => { const id = own.find((z) => index(p).plant.get(z.plant)?.crop === c)?.trait; const lead = index(p).trait.get(id ?? ""); return lead ? [{ crop: c, lead }] : []; });
  useHand(first ? ref("plant", here.at ?? first.plant) : null);
  if (!filter.all.length) {
    const measured = p.traits.find((t) => measuredIn(p, t, v) > 0);
    return <Empty states={ofPage(states)} next={measured ? null : undefined}>{measured && <div><p>Select plants in Results to keep or drop them</p><button type="button" className="cmd main" data-to="results/trait" onClick={() => go({ page: "results/trait", of: measured.id })}><span>{`Open ${measured.name}`}</span></button></div>}</Empty>;
  }
  return (
    <div className="col">
      <Head states={states} />
      {filter.bar}
      {leads.map((x) => <CropSelections key={x.crop} crop={x.crop} lead={x.lead} own={own} named={leads.length > 1} />)}
    </div>
  );
}

/** The selections of one crop in view, ranked within the crop by its lead trait, with the plants near the last one kept. */
function CropSelections({ crop, lead, own, named }: { crop: string; lead: Trait; own: Selection[]; named: boolean }) {
  const { p, here, v: view, states } = useAll();
  const first = own.find((z) => z.id === here.of) ?? own[0];
  const year = yearOfResult(p, lead, view);
  const columns = columnsOf(p, here, lead, year);
  const traits = columns.flatMap((id) => index(p).trait.get(id) ?? []);
  const values = new Map(traits.map((t) => { const all = valuesInView(p, t, view, year); return [t.id, { all: new Map(all.map((x) => [x.plant.id, x])), paint: painter(p, t, all) }]; }));
  const marks = new Map(own.map((z) => [z.plant, z]));
  const ranked = [...(values.get(lead.id)?.all.values() ?? [])].filter((x) => x.n !== null && !x.beyond).sort((a, b) => (b.n as number) - (a.n as number));
  const kept = ranked.filter((x) => ["Keep", "Cross"].includes(marks.get(x.plant.id)?.mark ?? ""));
  const cut = kept[kept.length - 1]?.n ?? null;
  const near = (x: PlantValue) => cut !== null && x.n !== null && Math.abs(x.n - cut) <= lead.allowed && !marks.has(x.plant.id);
  const gone = own.filter((z) => index(p).plant.get(z.plant)?.crop === crop && !ranked.some((x) => x.plant.id === z.plant));
  const rows: PlantValue[] = [...gone.map((z): PlantValue => ({ plant: index(p).plant.get(z.plant) as Plant, n: null, images: 0 })), ...ranked];
  const of = (x: PlantValue): Selection | undefined => marks.get(x.plant.id);
  return (
    <section className="crop-selections">
      {named && <h2>{index(p).crop.get(crop)?.name}</h2>}
      <p className="soft note-in">{`${several(rows.length, "plant")} of ${index(p).crop.get(crop ?? "")?.name ?? ""}, highest value first, with ${count(rows.filter((x) => marks.has(x.plant.id)).length)} of the ${count(p.selections.length)} selections. The color before each value is its color on Results`}</p>
      <Table<PlantValue> label="Selections" rows={rows} keyOf={(x) => x.plant.id} hand={here.at ?? first?.plant} onHand={(x) => turn({ at: x.plant.id, of: of(x)?.id }, true)} onOpen={(x) => go({ page: "home/plant", of: x.plant.id })} columns={[
        { name: "Plant", get: (x) => <Name of={ref("plant", x.plant.id)} /> }, { name: "Accession", get: (x) => (x.plant.accession ? <Name of={ref("accession", x.plant.accession)} /> : "") },
        ...traits.map((t): Column<PlantValue> => ({ name: t.name, head: t === lead ? undefined : <span className="told">{t.name}<button type="button" className="bare" aria-label={`Hide ${t.name.toLowerCase()}`} data-tip="Hide" onClick={() => turn({ subject: columns.filter((x) => x !== t.id).join() }, true)}><X className="i" /></button></span>, get: (x) => { const y = values.get(t.id)?.all.get(x.plant.id); return y && y.n !== null ? <span className="swatch"><i style={{ background: values.get(t.id)?.paint(y) ?? undefined }} />{t.kind === "rating" && levelsOf(p, t)[Math.round(y.n) - 1] ? sayLevel(levelsOf(p, t)[Math.round(y.n) - 1]) : sayValue(p, t, y)}</span> : <span className="faint">{y?.blank === NO_FIELD_VALUE ? <>{ofThing(states, ref("result", t.id)).filter((s) => s.key === "Result/no field value for this plant").map((s) => <Says key={s.key} s={s} plain />)}<span className="soft">{`, ${NOT_IN_TABLE.toLowerCase()}`}</span></> : y?.blank ?? ""}</span>; } })),
        { name: "Mark", get: (x) => { const z = of(x); return z ? <b className={MARK[z.mark]}>{z.mark}</b> : ""; } },
        { name: "Note", get: (x) => of(x)?.why ?? (near(x) ? <span className="faint" data-tip={`Within ${sayGap(lead, lead.allowed)} of the last one kept`}>Close to the selection threshold</span> : "") }, { name: "By", get: (x) => { const z = of(x); return z ? <span data-tip={day(z.on)}>{personName(p, z.by)}</span> : ""; } },
      ]} />
    </section>
  );
}

const TO: Record<Export["to"], string> = { file: "A file", "field app": "The field app", "upload table": "An upload table", "plant database": "The plant database" };
/** The exports, the newest first. */
export function Exports() {
  const { p, here, states, v } = useAll();
  const rows = needsFirst(p.exports.filter((x) => inView(p, v, ref("export", x.id))).sort((a, b) => (a.on < b.on ? 1 : -1)), states, (x) => ref("export", x.id));
  const x = rows.find((y) => y.id === here.of) ?? rows.find((y) => !ofDate(p, y.of.id)) ?? rows[0];
  useHand(x ? ref("export", x.id) : null);
  if (!p.exports.length) return <Empty states={ofPage(states).filter((s) => s.key === "Export/none")}><Needs all={ofPage(states).filter((s) => s.key !== "Export/none" && asksFor(s))} /></Empty>;
  const t = x && index(p).trait.get(x.of.id);
  const values: Yearly[] = t ? x.years.flatMap((year) => resultOf(p, t.id, year).values.filter((y) => y.n !== null && x.orchards.includes(y.plant.orchard)).map((y) => ({ ...y, year }))) : [];
  return (
    <div className="two">
      <div className="col">
        <Head states={states.filter((s) => s.on?.kind !== "result")} />
        <List<Export> label="Export" rows={rows} refOf={(y) => ref("export", y.id)} states={states} hand={x?.id} columns={[{ name: "To", get: (y) => TO[y.to]}, { name: "Plants", n: true, get: (y) => count(y.rows) }, { name: "By", get: (y) => <Who id={y.by} /> }]} />
        {x && t && <><h2>{`What ${x.name} holds`}</h2>
          <div className="sheet"><Table<Yearly> label={x.name} rows={values} keyOf={(y) => `${y.plant.id}-${y.year}`} columns={[{ name: "Plant", get: (y) => <Name of={ref("plant", y.plant.id)} /> }, ...(x.years.length > 1 ? [{ name: "Year", get: (y: Yearly) => String(y.year) }] : []), { name: t.name, n: true, get: (y) => <span className={x.changed?.includes(y.plant.id) ? "warn" : ""}>{sayValue(p, t, y)}</span> },
            ...trustColumns(p, t)]} /></div></>}
      </div>
      {x && t && (
        <Panel of={ref("export", x.id)}>
          <Row name="By"><Who id={x.by} /></Row><Row name="To">{TO[x.to]}</Row>
          {(() => { const m = t && methodNow(p, t.id); const model = m?.model ? index(p).model.get(m.model) : undefined; const read = t ? readOfYear(p, t.id, Math.max(...x.years)) : undefined; return <>
            {model && <Row name="Model"><Name of={ref("model", model.id)} /></Row>}
            {read && <Row name="Predictions"><Link to={{ page: "inference/predictions", of: read.id }}>{nameOf(p, ref("inference", read.id))}</Link></Row>}
            {t?.subject && <Row name="Labels"><Link to={{ page: "annotate/labels", filter: [`subject:${t.subject}`] }}>{nameOf(p, ref("subject", t.subject))}</Link></Row>}
          </>; })()}
        </Panel>
      )}
    </div>
  );
}
