import { turn } from "../app/store";
import { painter, sayAt, Share, Spread } from "../draw/charts";
import { Field } from "../draw/Field";
import {
  between, type Capture, type Day, day, type Evaluation, imageAt, imageId, imagesOfPlant, index, judged, measure, type Method, methodNow, modelName, type Plant, type PlantValue, type Program, ref, type Reference, resultOf, sayValue, standingOf, type Trait, yearOf, yearsMeasured, yearsOf,
} from "../program";
import { ofPage, ofThing } from "../states";
import { Big, Filtered, Head, List, needsFirst, Panel, Row, Sized, Table, useHand } from "../ui/parts";
import { Link, Name, Needs, Says } from "../ui/said";
import { count } from "../words";
import { Empty, Example, exampleOf, Marked, Section, useAll } from "./kit";

export const GIVES: Record<Trait["kind"], string> = { date: "A day", percent: "A percent", size: "A size", count: "A count", rating: "A level", category: "A name", presence: "Yes or no", "3D size": "A 3D size", "from other traits": "A ratio", "not from images": "A field value", number: "A number" };
const HOW: Record<Method["how"], string> = { people: "By people, from images", model: "With a model", points: "From points or heights", traits: "From other traits", custom: "Custom steps", field: "From the field" };
export const howOf = (p: Program, t: Trait) => { const m = methodNow(p, t.id); return m ? HOW[m.how] : "No method yet"; };
/** How far a trait's numbers can be trusted, in one or two words. */
export function Trust({ p, t, orchard, year }: { p: Program; t: Trait; orchard?: string; year?: number }) {
  const s = standingOf(p, t.id, orchard, year);
  const words = { validated: "Validated", "not validated": "Not validated", "not evaluated": "Not evaluated", "by people": "By people", reference: "Reference", none: "" }[s.state];
  const cls = { validated: "good", "not validated": "warn", "not evaluated": "soft", "by people": "soft", reference: "soft", none: "" }[s.state];
  return <Link to={s.evaluation ? { page: "results/evaluation", of: s.evaluation.id } : undefined} className={cls}>{words}</Link>;
}

export function Traits() {
  const { p, here, states } = useAll();
  const { crop, subject } = index(p);
  const only = here.of && crop.has(here.of) ? here.of : here.by;
  const rows = needsFirst(p.traits.filter((t) => !only || t.crop === only), states, (t) => ref("trait", t.id));
  const t = rows.find((x) => x.id === here.of) ?? rows[0];
  useHand(t ? ref("trait", t.id) : null);
  if (!p.traits.length) return <Empty states={ofPage(states)} />;
  const s = t?.subject ? subject.get(t.subject) : undefined;
  const unused = p.databases.flatMap((d) => d.unused.map((x) => ({ ...x, from: d.name })));
  const spare = here.at === "unused" && unused.length > 0;
  return (
    <div className="two">
      <div className="col">
        <Head states={states.filter((x) => x.key !== "Crop/many" && x.key !== "Crop/one")} />
        {p.crops.length > 0 && <div className="chips wrap">{ofPage(states).filter((x) => x.key.startsWith("Crop/")).map((x) => <span key={x.key} className="fact lead"><Says s={x} plain /></span>)}{p.crops.length > 1 && p.crops.map((c) => <button type="button" key={c.id} aria-pressed={only === c.id} className={`chip ${only === c.id ? "on" : ""}`} onClick={() => turn({ of: undefined, by: only === c.id ? undefined : c.id })}>{c.name}</button>)}<span className="grow" />{unused.length > 0 && <button type="button" aria-pressed={spare} className={`chip ${spare ? "on" : ""}`} onClick={() => turn({ at: spare ? undefined : "unused" })}>{`${unused.length} more in the plant databases`}</button>}</div>}
        <Needs all={p.crops.flatMap((c) => ofThing(states, ref("crop", c.id)))} />
        {spare && <Table<(typeof unused)[number]> label="In the plant database" rows={unused.filter((x) => !only || x.crop === only)} keyOf={(x) => `${x.crop}/${x.name}`} columns={[{ name: "Trait", w: "minmax(0, 1.5fr)", get: (x) => x.name }, { name: "Crop", w: "minmax(0, .8fr)", get: (x) => crop.get(x.crop)?.name }, { name: "Plant database", w: "minmax(0, 2fr)", get: (x) => x.from }]} />}
        {!spare && <List<Trait> label="Trait" rows={rows} refOf={(x) => ref("trait", x.id)} states={states} hand={t?.id} onHand={(x) => turn({ of: x.id, by: only }, true)} says="minmax(0, 1.1fr)" columns={[
          ...(p.crops.length > 1 ? [{ name: "Crop", w: "minmax(0, .8fr)", get: (x: Trait) => crop.get(x.crop)?.name }] : []), { name: "Gives", w: "minmax(0, .8fr)", get: (x) => GIVES[x.kind] }, { name: "Measured", w: "minmax(0, 1.2fr)", get: (x) => howOf(p, x) }, { name: "Result", w: "110px", get: (x) => <Trust p={p} t={x} /> },
        ]} />}
      </div>
      {t && !spare && (
        <Panel of={ref("trait", t.id)} title={<Name of={ref("trait", t.id)} />}>
          <p className="means">{t.means}</p>
          {s && <div className="examples small">{(s.values.length ? s.values : [{ id: "", name: s.name }]).slice(0, 5).map((x, i) => <figure key={x.id}><Example s={s} value={s.values.length ? i : -1} /><figcaption>{x.name}</figcaption></figure>)}</div>}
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
  return imagesOfPlant(p, plant).filter(({ capture }) => capture.scene === scene && (captureYearOf(p, capture) === year)).flatMap(({ capture, at }) => { const n = measure(p, t, capture, imageAt(p, capture, at[0]), model); return n === null ? [] : [[capture.day, n] as [string, number]]; });
}
const captureYearOf = (p: Program, c: Capture): number => { const s = p.samples.find((x) => x.capture === c.id); return s ? yearOf(s.picked) : yearOf(c.day) + (Number(c.day.slice(5, 7)) >= 11 ? 1 : 0); };

/** A plant that shows a trait well: one with a value and images, in the last year measured. */
export function shownPlant(p: Program, t: Trait): { v: PlantValue; year: number } | null {
  for (const year of yearsMeasured(p, t.id, yearsOf(p))) { const v = resultOf(p, t.id, year).values.filter((x) => x.n !== null && !x.beyond); if (v.length) return { v: v[Math.floor(v.length / 3)], year }; }
  return null;
}
/** The image of a plant that a trait was measured on. */
export function imageFor(p: Program, t: Trait, plant: Plant, year: number, on?: Day): string | null {
  const scene = index(p).subject.get(t.subject ?? "")?.scene;
  const own = imagesOfPlant(p, plant).filter((g) => g.capture.scene === scene && captureYearOf(p, g.capture) === year);
  const g = on ? own.reduce((a, b) => (Math.abs(between(b.capture.day, on)) < Math.abs(between(a.capture.day, on)) ? b : a), own[0]) : own[own.length - 1];
  return g ? imageId(g.capture.id, g.at[0]) : null;
}

/** What goes in and what comes out of each step of a method, on one plant of this project. */
function Steps({ p, t, m }: { p: Program; t: Trait; m: Method }) {
  const s = index(p).subject.get(t.subject ?? "");
  const shown = shownPlant(p, t);
  const image = shown && s ? imageFor(p, t, shown.v.plant, shown.year, shown.v.day) : null;
  const some = s ? exampleOf(p, s, -1)?.id : null;
  const at = image ?? some;
  const values = shown ? resultOf(p, t.id, shown.year).values : [];
  const from = t.of.map((id) => index(p).trait.get(id) as Trait);
  const picture = (i: number) => {
    const last = i === m.steps.length - 1;
    if (t.kind === "date" && last && shown) return <Sized>{(w, h) => <Share w={w} h={h} all={shareOf(p, t, shown.v.plant, shown.year)} level={t.level} on={shown.v.day} />}</Sized>;
    if (from.length && shown) { const x = i === 0 ? from : [t]; return <div className="outs">{x.map((y) => { const v = resultOf(p, y.id, shown.year).values.find((z) => z.plant.id === shown.v.plant.id); return <Big key={y.id} n={v ? sayValue(p, y, v) : ""}>{y.name}</Big>; })}</div>; }
    if (last && shown) return <div className="outs"><Big n={sayValue(p, t, shown.v)}><Name of={ref("plant", shown.v.plant.id)} /></Big></div>;
    if (at && s) return i === 0 ? <Marked id={at} s={s} model={!!m.model} wide={560} /> : <Crop2 p={p} id={at} t={t} m={m} />;
    if (!s && shown) return <Field still orchard={index(p).orchard.get(shown.v.plant.orchard) as never} lit={new Set([shown.v.plant.id])} color={colorsOf(p, t, values)} />;
    return null;
  };
  return <ol className="steps" style={{ gridTemplateColumns: `repeat(${m.steps.length}, minmax(0, 1fr))` }}>{m.steps.map((x, i) => <li key={x}><span className="step-name"><b>{i + 1}</b>{x}</span><div className="step-picture">{picture(i)}</div></li>)}</ol>;
}
const colorsOf = (p: Program, t: Trait, values: PlantValue[]) => { const of = new Map(values.map((v) => [v.plant.id, v])); const paint = painter(p, t, values); return (x: Plant) => paint(of.get(x.id)); };
/** What one image gave, in the middle step of a method. */
function Crop2({ p, id, t, m }: { p: Program; id: string; t: Trait; m: Method }) {
  const c = index(p).capture.get(id.slice(0, id.lastIndexOf("-"))) as Capture;
  const n = measure(p, t, c, imageAt(p, c, Number(id.slice(id.lastIndexOf("-") + 1)) - 1), m.model ? (index(p).model.get(m.model) ?? null) : null);
  return <div className="outs"><Big n={n === null ? "None" : t.kind === "date" ? `${Math.round(n)}%` : sayValue(p, t, { n })}>on this image</Big></div>;
}

export function Trait_() {
  const { p, here, states } = useAll();
  const t = index(p).trait.get(here.of ?? "") ?? p.traits[0];
  useHand(t ? ref("trait", t.id) : null);
  if (!t) return <Empty states={[]} />;
  const own = p.methods.filter((m) => m.trait === t.id).sort((a, b) => b.version - a.version);
  const m = own.find((x) => x.id === here.at) ?? own.find((x) => x.state === "in use") ?? own[0];
  const s = index(p).subject.get(t.subject ?? "");
  const years = yearsMeasured(p, t.id, yearsOf(p));
  const tested = p.evaluations.filter((e) => e.trait === t.id);
  const page = ofPage(states);
  const isMethod = (k: string) => k.startsWith("Method/");
  const how = page.filter((x) => isMethod(x.key));
  const sides = s ? (s.values.length ? s.values.map((x, i) => [x.name, i] as const) : [[s.name, -1] as const]) : [];
  return (
    <div className="two">
      <div className="col">
        <Head states={page.filter((x) => !isMethod(x.key))}><span className="soft">{`${GIVES[t.kind]}${t.unit && t.unit !== "%" ? ` in ${t.unit}` : ""}, ${index(p).crop.get(t.crop)?.name}`}</span></Head>
        <p className="means large">{t.means}</p>
        <div className="head-row low"><h3>How it is measured</h3><div className="facts">{how.filter((x) => !["Method/none", "Method/changed", "Method/proposed and not confirmed"].includes(x.key)).map((x, i) => <span key={i} className="fact"><Says s={x} plain /></span>)}</div></div>
        <Needs all={how.filter((x) => ["Method/none", "Method/changed", "Method/proposed and not confirmed"].includes(x.key))} />
        {m && <Steps p={p} t={t} m={m} />}
        {sides.length > 0 && <div className="examples">{sides.map(([name, i]) => <figure key={name}><Example s={s as never} value={i} /><figcaption>{name}{t.levels[i] && t.levels[i] !== name ? <i>{t.levels[i]}</i> : null}</figcaption></figure>)}</div>}
      </div>
      <Panel of={ref("trait", t.id)} title="Results">
        {years.map((y) => { const r = resultOf(p, t.id, y); return <div key={y} className="year-line"><div className="run-row"><Link to={{ page: "results/trait", of: t.id, years: yearsOf(p).length > 1 ? [y] : [] }}>{y}</Link><i>{count(r.measured)} plants</i></div><Sized className="spread tiny">{(w, h) => <Spread w={w} h={h} p={p} t={t} values={r.values} year={y} />}</Sized></div>; })}
        {!years.length && <p className="soft">None yet</p>}
        {own.length > 1 && <Section name="Versions">{own.map((x) => <button type="button" key={x.id} aria-pressed={x === m} className={`row ${x === m ? "on" : ""}`} onClick={() => turn({ at: x.id }, true)}>{`Version ${x.version}`}<span className="n">{x.state === "in use" ? "In use" : day(x.made.on)}</span></button>)}</Section>}
        {tested.length > 0 && <Section name="Evaluations">{tested.map((e) => <EvaluationRow key={e.id} p={p} e={e} />)}</Section>}
        <Row name="Confirmed">{t.confirmed ? <><Name of={ref("person", t.confirmed.by)} />{`, ${day(t.confirmed.on)}`}</> : null}</Row>
        <Row name="Within">{t.allowed ? `${t.allowed}${t.unit === "%" ? " points" : t.kind === "date" ? " d" : t.unit ? ` ${t.unit}` : ""} of the reference` : null}</Row>
        <Row name="Model">{m?.model ? <Name of={ref("model", m.model)}>{modelName(p, index(p).model.get(m.model) as never)}</Name> : null}</Row>
      </Panel>
    </div>
  );
}
const EvaluationRow = ({ p, e }: { p: Program; e: Evaluation }) => { const j = judged(p, e); return <div className="row"><Name of={ref("evaluation", e.id)}>{day(e.on)}</Name><span className={`n ${j.validated ? "good" : ""}`}>{`${j.within} of ${j.of}`}</span></div>; };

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
        <List<Reference> label="Table" rows={rows} refOf={(x) => ref("reference", x.id)} states={states} hand={r?.id} wide="minmax(0, 1.5fr)" columns={[{ name: "By", get: (x) => <Name of={ref("person", x.by)} /> }, { name: "Unit", w: "60px", get: (x) => x.unit ?? "" }, { name: "Plants", n: true, w: "60px", get: (x) => count(x.rows.length) }, { name: "", w: "16px", get: () => null }]} />
      </div>
      {r && t && (
        <div className="col panel-col">
          <h2><Says s={ofThing(states, ref("reference", r.id)).find((s) => s.title) as never} plain /></h2>
          <div className="facts low"><span className="fact"><Name of={ref("trait", t.id)} /></span><span className="fact"><Name of={ref("person", r.by)} /></span><span className="fact">{{ "field app": "From the field app", table: "From a table", tray: "From tray images" }[r.source]}</span></div>
          <Sized className="spread">{(w, h) => <Spread w={w} h={h} p={p} t={t} values={own.map((x) => ({ plant: index(p).plant.get(x.plant) as Plant, n: x.value, images: 0 }))} year={yearOf(r.on)} />}</Sized>
          <Filtered />
          {here.find === "no plant" ? <Table label="Rows that match no plant" rows={r.unmatched} keyOf={(x) => x} columns={[{ name: "Row", get: (x) => x }]} /> : (
            <Table label="Measurements" rows={own} keyOf={(x) => x.plant} columns={[{ name: "Plant", w: "minmax(0, 1.4fr)", get: (x) => <Name of={ref("plant", x.plant)} /> }, { name: "Reference", n: true, w: "100px", get: (x) => (t.kind === "date" ? sayAt(p, t, x.value, yearOf(r.on)) : sayValue(p, t, { n: x.value })) }, ...(beside.size ? [{ name: "From images", n: true, w: "120px", get: (x: { plant: string }) => { const y = beside.get(x.plant); return y && y.n !== null ? sayValue(p, t, y) : <span className="faint">{y?.blank ?? ""}</span>; } }] : []), { name: "", w: "20px", get: () => null }]} />
          )}
        </div>
      )}
    </div>
  );
}
