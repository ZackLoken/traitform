/** The pages of traits: the list, one trait, and the tables of reference measurements. */
import { act } from "../app/act";
import { waitingFlights } from "../commands/do";
import { go, namesNow, turn } from "../app/store";
import { KINDS } from "../forms/add";
import { Distance } from "../forms/plan";
import { painter, sayAt, Share, Spread } from "../draw/charts";
import { Points, Slice, useStand } from "../draw/Cloud";
import { Field } from "../draw/Field";
import { between, levelsOf, sayTolerance, type Capture, type Day, day, type Evaluation, imageAt, imageId, imagesOfPlant, index, judged, measure, type Method, methodNow, modelName, orchardName, type Plant, type PlantValue, type Program, type Raster, ref, type Reference, resultOf, sayValue, standingOf, type Trait, whereOf, withTrait, yearOf, yearsMeasured, yearsOf, grows, cropOn } from "../program";
import { ofPage, ofThing, stepOf, yearOfResult } from "../states";
import { Big, Filtered, Head, List, needsFirst, Panel, Row, Sized, Table, useHand } from "../ui/parts";
import { Command, Link, Name, Needs, Says } from "../ui/said";
import { count, MEANS, say } from "../words";
import { Empty, exampleOf, Marked, Next, Section, useAll, Values } from "./kit";

export const GIVES: Record<Trait["kind"], string> = Object.fromEntries(KINDS) as Record<Trait["kind"], string>;
const HOW: Record<Method["how"], string> = { people: "By people, from images", model: "With a model", points: "From a point cloud or height model", traits: "From other traits", custom: "Custom steps", field: "From the field" };
/** How a trait is measured, in words. */
export const howOf = (p: Program, t: Trait) => { const m = methodNow(p, t.id); return !m ? "No method yet" : m.how === "points" ? say("Method/by its points") : HOW[m.how]; };
/** The orchards and the year an evaluation is of. */
export const coversOf = (p: Program, e: Evaluation): string => `${e.orchards.map((o) => orchardName(p, o)).join(" and ")}, ${e.year}`;
/** A trait's own kind and unit, as its page names them under its name. */
export function kindLine(p: Program, t: Trait): string {
  const unit = t.unit && t.unit !== "%" ? `, ${t.unit}` : "";
  switch (t.kind) {
    case "rating": return `Level, 1 to ${levelsOf(p, t).length}`;
    case "height or volume": return `${t.unit === "m" ? "Height" : "Volume"}${unit}`;
    case "size": return `Size${unit}`;
    case "count": return `Count${unit}`;
    case "percent": return "Percent";
    case "date": return "Date";
    case "category": return "Class";
    case "presence": return "Yes or no";
    case "number": return t.range ? `Number, ${t.range[0]} to ${t.range[1]}` : `Number${unit}`;
    case "from the field": case "from other traits": return t.unit === "%" ? "Percent" : `Number${unit}`;
    default: return `${GIVES[t.kind]}${unit}`;
  }
}
/** How far a trait's numbers can be trusted, in a word or two for each standing. */
export const TRUST = { validated: "Validated", "not validated": "Not validated", "not evaluated": "Not evaluated", "by people": "By people", reference: "Reference", none: "" } as const;
/** How far a trait's numbers can be trusted, with the orchards and the year of the evaluation it rests on where there is one. */
export function Trust({ p, t, orchard, year }: { p: Program; t: Trait; orchard?: string; year?: number }) {
  const s = standingOf(p, t.id, orchard, year);
  const words = TRUST[s.state];
  const cls = { validated: "good", "not validated": "warn", "not evaluated": "soft", "by people": "soft", reference: "soft", none: "" }[s.state];
  return <Link to={s.evaluation ? { page: "results/evaluation", of: s.evaluation.id } : undefined} className={cls} say={MEANS[words]}>{s.evaluation ? `${words} for ${coversOf(p, s.evaluation)}` : words}</Link>;
}

/** The traits of the crops grown in view, with how each is measured and trusted. */
export function Traits() {
  const { p, here, states, v } = useAll();
  const { crop, subject } = index(p);
  const only = here.of && crop.has(here.of) ? here.of : here.by;
  const rows = needsFirst(p.traits.filter((t) => !only || t.crop === only), states, (t) => ref("trait", t.id));
  const t = rows.find((x) => x.id === here.of) ?? rows[0];
  useHand(t ? ref("trait", t.id) : null);
  const s = t?.subject ? subject.get(t.subject) : undefined;
  const unused = p.databases.flatMap((d) => d.unused.map((x) => ({ ...x, from: d.name })));
  if (!p.traits.length && !unused.length) return <Empty states={ofPage(states)} />;
  const spare = unused.length > 0 && (here.at === "unused" || !p.traits.length);
  return (
    <div className="two">
      <div className="col">
        <Head states={states.filter((x) => x.key !== "Crop/many" && x.key !== "Crop/one")} />
        {p.crops.length > 0 && <div className="chips wrap">{ofPage(states).filter((x) => x.key.startsWith("Crop/")).map((x) => <span key={x.key} className="fact lead"><Says s={x} plain /></span>)}{p.crops.length > 1 && p.crops.map((c) => <button type="button" key={c.id} aria-pressed={only === c.id} className={`chip ${only === c.id ? "on" : ""}`} onClick={() => turn({ of: undefined, by: only === c.id ? undefined : c.id })}>{c.name}</button>)}<span className="grow" />{unused.length > 0 && p.traits.length > 0 && <button type="button" aria-pressed={spare} className={`chip ${spare ? "on" : ""}`} onClick={() => turn({ at: spare ? undefined : "unused" })}>{`${unused.length} more in the plant databases`}</button>}</div>}
        <Needs all={p.crops.flatMap((c) => ofThing(states, ref("crop", c.id)))} />
        {spare && <Table<(typeof unused)[number]> label="In the plant database" rows={unused.filter((x) => !only || x.crop === only)} keyOf={(x) => `${x.crop}/${x.name}`} columns={[{ name: "Trait", get: (x) => x.name }, { name: "Crop", get: (x) => crop.get(x.crop)?.name }, { name: "Plant database", get: (x) => x.from }, { name: " ", get: (x) => <button type="button" className="cmd small" onClick={() => { const got = withTrait(p, namesNow(), x, p.today); act("Added", ref("trait", got.id), () => got.more); go({ page: "project/trait", of: got.id }); }}>Use it here</button> }]} />}
        {!spare && <List<Trait> label="Trait" rows={rows} refOf={(x) => ref("trait", x.id)} states={states} hand={t?.id} onHand={(x) => turn({ of: x.id, by: only }, true)} columns={[
          ...(p.crops.length > 1 ? [{ name: "Crop", get: (x: Trait) => crop.get(x.crop)?.name }] : []), { name: "Gives", get: (x) => kindLine(p, x) }, { name: "Measured", get: (x) => howOf(p, x) }, { name: "Result", get: (x) => <Trust p={p} t={x} year={yearOfResult(p, x, v)} /> },
        ]} />}
      </div>
      {t && !spare && (
        <Panel of={ref("trait", t.id)} title={<Name of={ref("trait", t.id)} />}>
          {(() => { const c = crop.get(t.crop); return c ? <><Row name="Crop"><Name of={ref("crop", c.id)} /></Row>{c.database && <Row name="Plant database"><Name of={ref("database", c.database)} /></Row>}</> : null; })()}
          <p className="means">{t.means}</p>
          <Next step={stepOf(p, t)} />
          {s && <Values s={s} most={10} className="small" />}
        </Panel>
      )}
    </div>
  );
}

/** The share of a date trait on each visit to a plant, as its method reads it. */
export function shareOf(p: Program, t: Trait, plant: Plant, year: number): [string, number][] {
  const m = methodNow(p, t.id);
  const model = m?.model ? (index(p).model.get(m.model) ?? null) : null;
  const scene = index(p).subject.get(t.subject ?? "")?.scene;
  return imagesOfPlant(p, plant, scene, year).flatMap(({ capture, at }) => { const n = measure(p, t, capture, imageAt(p, capture, at[0]), model); return n === null ? [] : [[capture.day, n] as [string, number]]; });
}

/** A plant that shows a trait well: one with a value and images, in the last year measured. */
function shownPlant(p: Program, t: Trait): { v: PlantValue; year: number } | null {
  for (const year of yearsMeasured(p, t.id, yearsOf(p))) { const v = resultOf(p, t.id, year).values.filter((x) => x.n !== null && !x.beyond); if (v.length) return { v: v[Math.floor(v.length / 3)], year }; }
  return null;
}
/** The image of a plant that a trait was measured on. */
export function imageFor(p: Program, t: Trait, plant: Plant, year: number, on?: Day): string | null {
  const scene = index(p).subject.get(t.subject ?? "")?.scene;
  const own = imagesOfPlant(p, plant, scene, year);
  const g = on ? own.reduce((a, b) => (Math.abs(between(b.capture.day, on)) < Math.abs(between(a.capture.day, on)) ? b : a), own[0]) : own[own.length - 1];
  return g ? imageId(g.capture.id, g.at[0]) : null;
}

/** What goes in and what comes out of each step of a method, on one plant of this project. */
function Steps({ p, t, m }: { p: Program; t: Trait; m: Method }) {
  const s = index(p).subject.get(t.subject ?? "");
  const shown = shownPlant(p, t);
  const image = shown && s ? imageFor(p, t, shown.v.plant, shown.year, shown.v.day) : null;
  const seen = s && p.captures.find((c) => c.scene === s.scene && cropOn(p, c) === s.crop);
  const some = s && (exampleOf(p, s, -1)?.id ?? (seen && imageId(seen.id, 0)));
  const at = image ?? some;
  const values = shown ? resultOf(p, t.id, shown.year).values : [];
  const from = t.of.map((id) => index(p).trait.get(id) as Trait);
  const clouds = m.how === "points" ? p.rasters.filter((y) => y.kind === "Point cloud" && y.here) : [];
  const cloud = (shown && clouds.find((y) => y.orchard === shown.v.plant.orchard && yearOf(y.day) === shown.year)) ?? clouds.find((y) => grows(index(p).orchard.get(y.orchard), t.crop));
  const inIt = shown && cloud?.orchard === shown.v.plant.orchard ? shown.v.plant : p.plants.find((x) => x.orchard === cloud?.orchard && x.crop === t.crop && x.state === "alive");
  const picture = (i: number) => {
    const last = i === m.steps.length - 1;
    if (t.kind === "date" && last && shown) return <Sized>{(w, h) => <Share w={w} h={h} all={shareOf(p, t, shown.v.plant, shown.year)} level={t.level} on={shown.v.day} />}</Sized>;
    if (from.length && shown) { const x = i === 0 ? from : [t]; return <div className="outs">{x.map((y) => { const v = resultOf(p, y.id, shown.year).values.find((z) => z.plant.id === shown.v.plant.id); return <Big key={y.id} n={v ? sayValue(p, y, v) : ""}>{y.name}</Big>; })}</div>; }
    if (last && shown) return <div className="outs"><Big n={sayValue(p, t, shown.v)}><Name of={ref("plant", shown.v.plant.id)} /></Big></div>;
    if (at && s) return i === 0 ? <Marked id={at} s={s} model={!!m.model} wide={760} /> : <Counted p={p} id={at} t={t} m={m} all={shown ? imagesOfPlant(p, shown.v.plant, s.scene, shown.year).flatMap((g) => g.at.map((k) => imageId(g.capture.id, k))).slice(0, 5) : [at]} />;
    if (cloud && inIt && !last) return <InCloud p={p} r={cloud} id={inIt.id} slice={i > 0} />;
    if (!s && shown) return <Field still orchard={index(p).orchard.get(shown.v.plant.orchard) as never} lit={new Set([shown.v.plant.id])} color={colorsOf(p, t, values)} />;
    return null;
  };
  const large = (i: number) => i === 0 ? !from.length : (i === m.steps.length - 1 && t.kind === "date") || (!s && i < m.steps.length - 1);
  const pictures = m.steps.map((_, i) => picture(i));
  return <ol className={`steps ${pictures.some((x) => x) ? "" : "told"}`}>{m.steps.map((x, i) => <li key={x} className={large(i) && pictures[i] ? "" : "small"}><span className="step-name"><b>{i + 1}</b>{x}</span>{pictures[i] && <div className="step-picture">{pictures[i]}</div>}</li>)}</ol>;
}
/** The color of each plant by its value of a trait. */
const colorsOf = (p: Program, t: Trait, values: PlantValue[]) => { const of = new Map(values.map((v) => [v.plant.id, v])); const paint = painter(p, t, values); return (x: Plant) => paint(of.get(x.id)); };
/** A plant as its point cloud holds it, or a slice through it with the ground under it. */
function InCloud({ p, r, id, slice }: { p: Program; r: Raster; id: string; slice: boolean }) {
  const s = useStand(p, r, index(p).orchard.get(r.orchard) as never, id, false);
  return s && <Sized>{(w, h) => (slice ? <Slice w={w} h={h} s={s} said="" unseen={null} /> : <Points w={w} h={h} s={s} />)}</Sized>;
}
/** What each image of the plant gave, in the middle step of a method, the one that is drawn beside it first. */
function Counted({ p, id, t, m, all }: { p: Program; id: string; t: Trait; m: Method; all: string[] }) {
  const gave = (x: string) => { const [of, i] = whereOf(x); const c = index(p).capture.get(of) as Capture; const n = measure(p, t, c, imageAt(p, c, i), m.model ? (index(p).model.get(m.model) ?? null) : null); return n === null ? "None" : t.kind === "date" ? `${Math.round(n)}%` : sayValue(p, t, { n }); };
  return <div className="outs"><Big n={gave(id)}>on this image</Big>{all.filter((x) => x !== id).map((x) => <div key={x} className="run-row"><Name of={ref("image", x)}>{day(index(p).capture.get(whereOf(x)[0])?.day as Day)}</Name><i>{gave(x)}</i></div>)}</div>;
}

/** The page of one trait: its definition, its method and its evaluations. */
export function Trait_() {
  const { p, here, states } = useAll();
  const t = index(p).trait.get(here.of as string) as Trait;
  useHand(ref("trait", t.id));
  const own = p.methods.filter((m) => m.trait === t.id).sort((a, b) => b.version - a.version);
  const m = own.find((x) => x.id === here.at) ?? own.find((x) => x.state === "in use") ?? own[0];
  const s = index(p).subject.get(t.subject ?? "");
  const years = yearsMeasured(p, t.id, yearsOf(p));
  const tested = p.evaluations.filter((e) => e.trait === t.id);
  const model = index(p).model.get(m?.model ?? "");
  const page = ofPage(states);
  const isMethod = (k: string) => k.startsWith("Method/");
  const how = page.filter((x) => isMethod(x.key));
  return (
    <div className="two">
      <div className="col">
        <Head states={page.filter((x) => !isMethod(x.key))}><span className="facts">{[kindLine(p, t), p.crops.length > 1 ? (index(p).crop.get(t.crop)?.name ?? "") : ""].filter(Boolean).map((x) => <span key={x} className="fact">{x}</span>)}</span></Head>
        <p className="means large">{t.means}</p>
        <div className="head-row low"><h3>Method</h3><div className="facts">{how.filter((x) => !["Method/none", "Method/changed", "Method/proposed and not confirmed"].includes(x.key)).map((x, i) => <span key={i} className="fact"><Says s={x} plain /></span>)}</div></div>
        <Needs all={how.filter((x) => ["Method/none", "Method/changed", "Method/proposed and not confirmed"].includes(x.key))} />
        {how.some((x) => x.key === "Method/none") && <div className="ways-on">
          <div className="run-row"><span>People measure it on images</span><Command name="Edit method" on={ref("trait", t.id)} look="small" /></div>
          <div className="run-row"><span>Values come from a table</span><Command name="Import" look="small" /></div>
          <div className="run-row"><span>Agent proposes a method, and you confirm it</span><Command name="Ask Agent" look="small" /></div>
        </div>}
        {m && <Steps p={p} t={t} m={m} />}
        {s && s.values.length > 0 && <Values s={s} />}
      </div>
      <Panel of={ref("trait", t.id)} picture={s && s.scene !== "aerial" ? <Distance trait={t.id} /> : undefined} title={<Link to={{ page: "results/traits", of: t.id }}>Results</Link>}>
        {[...new Set(waitingFlights(p, t.id).map((r) => yearOf(r.day)))].map((y) => <div key={`waits${y}`} className="year-line"><div className="run-row"><span>{y}</span><i>Its new images have no values yet</i></div><Command name="Update results" look="small" on={ref("trait", t.id)} /></div>)}
        {years.map((y) => { const r = resultOf(p, t.id, y); return <div key={y} className="year-line"><div className="run-row"><Link to={{ page: "results/trait", of: t.id, years: yearsOf(p).length > 1 ? [y] : []}}>{y}</Link><i>{count(r.measured)} plants</i></div><Sized className="spread tiny">{(w, h) => <Spread w={w} h={h} p={p} t={t} values={r.values} year={y} />}</Sized></div>; })}
        {!years.length && (stepOf(p, t) ? <Next step={stepOf(p, t)} /> : <p className="soft">None yet</p>)}
        {own.length > 1 && <Section name="Versions">{own.map((x) => <button type="button" key={x.id} aria-pressed={x === m} className={`row ${x === m ? "on" : ""}`} onClick={() => turn({ at: x.id }, true)}>{`Version ${x.version}`}<span className="n">{x.state === "in use" ? "In use" : day(x.made.on)}</span></button>)}</Section>}
        {tested.length > 0 && <Section name="Evaluations">{tested.map((e) => <EvaluationRow key={e.id} p={p} e={e} />)}</Section>}
        <Row name="Confirmed">{t.confirmed ? <>{"Definition and method, "}<span className="nowrap"><Name of={ref("person", t.confirmed.by)} />{`, ${day(t.confirmed.on)}`}</span></> : null}</Row>
        <Row name="Tolerance">{sayTolerance(t)}</Row>
        <Row name="Model">{model ? <Name of={ref("model", model.id)}>{modelName(p, model)}</Name> : null}</Row>
      </Panel>
    </div>
  );
}
/** One evaluation of a trait as a row: its year, its day and how it agreed. */
const EvaluationRow = ({ p, e }: { p: Program; e: Evaluation }) => { const j = judged(p, e); return <div className="row"><Name of={ref("evaluation", e.id)}>{`${e.year}, evaluated ${day(e.on)}`}</Name><span className={`n ${j.validated ? "good" : ""}`}>{`${j.within} of ${j.of}`}</span></div>; };

/** The tables of reference measurements in view. */
export function References() {
  const { p, here, v, states } = useAll();
  const rows = needsFirst(p.references.filter((r) => v.years.includes(yearOf(r.on)) && r.rows.some((x) => v.ids.has(index(p).plant.get(x.plant)?.orchard ?? ""))), states, (r) => ref("reference", r.id));
  const r = rows.find((x) => x.id === here.of) ?? rows[0];
  useHand(r ? ref("reference", r.id) : null);
  if (!p.references.length) return <Empty states={ofPage(states)} />;
  const t = r && index(p).trait.get(r.trait);
  const own = r ? r.rows.filter((x) => v.ids.has(index(p).plant.get(x.plant)?.orchard ?? "")) : [];
  const mine = t && r ? resultOf(p, t.id, yearOf(r.on)) : null;
  const beside = new Map(mine && mine.method?.how !== "field" ? mine.values.map((x) => [x.plant.id, x]) : []);
  return (
    <div className="two even">
      <div className="col">
        <Head states={states} />
        <List<Reference> label="Table" rows={rows} refOf={(x) => ref("reference", x.id)} states={states} hand={r?.id} columns={[{ name: "By", get: (x) => <Name of={ref("person", x.by)} /> }, { name: "Unit", get: (x) => x.unit ?? "" }, { name: "Plants", n: true, get: (x) => count(x.rows.length) }]} />
      </div>
      {r && t && (
        <div className="col panel-col">
          <h2><Says s={ofThing(states, ref("reference", r.id)).find((s) => s.title) as never} plain /></h2>
          <div className="facts low"><span className="fact"><Name of={ref("trait", t.id)} /></span><span className="fact"><Name of={ref("person", r.by)} /></span><span className="fact">{{ "field app": "From the field app", table: "From a table", tray: "From bench images" }[r.source]}</span></div>
          <Sized className="spread">{(w, h) => <Spread w={w} h={h} p={p} t={t} values={own.map((x) => ({ plant: index(p).plant.get(x.plant) as Plant, n: x.value, images: 0 }))} year={yearOf(r.on)} />}</Sized>
          <Filtered />
          {here.find === "no plant" ? <Table label="Not matched" rows={r.unmatched} keyOf={(x) => x} columns={[{ name: "Row", get: (x) => x }]} /> : (
            <Table label="Measurements" rows={own} keyOf={(x) => x.plant} columns={[{ name: "Plant", get: (x) => <Name of={ref("plant", x.plant)} /> }, { name: "Reference", n: true, get: (x) => (t.kind === "date" ? sayAt(p, t, x.value, yearOf(r.on)) : sayValue(p, t, { n: x.value })) }, ...(beside.size ? [{ name: "From images", n: true, get: (x: { plant: string }) => { const y = beside.get(x.plant); return y && y.n !== null ? sayValue(p, t, y) : <span className="faint">{y?.blank ?? ""}</span>; } }] : [])]} />
          )}
        </div>
      )}
    </div>
  );
}
