/** The pages of Home: the saved views, the overview, the orchards, an orchard and a plant. */
import { Check } from "lucide-react";
import { Fragment, useMemo } from "react";

import { useStepsShown } from "../app/Acts";
import { go, showView, turn, useApp } from "../app/store";
import { sayView, viewShown } from "../app/View";
import { cellOf, pageRow } from "../design";
import { endsOf, hasNames, namesOf, painter, sayAt } from "../draw/charts";
import { Field, HUES, Key, Ramp, SIDE_HUES } from "../draw/Field";
import { Marks as LabelMarks, Next } from "./kit";
import { Picture } from "../draw/Picture";
import { NO_FIELD_VALUE, NOT_IN_TABLE, methodNow, plotsNote, sidesOf, sourceOf, whereOf, type Accession, type Capture, captureYear, day, empties, type Family, imageAt, imageId, imagesOfPlant, index, nameOf, personName, type Orchard, orchardName, type Plant, plantImages, plantsFor, plotName, type Program, ref, type SavedView, type Selected, resultOf, runsOf, sayValue, sideOf, SIDES, someOf, type Trait, yearOf, yearsOf, grows, learnsOf, spansOf } from "../program";
import { imagesIn, lost, ofThing, problemsOf, rasterStates, type State, statesOn, yearOfResult, firstStep, viewOf, type View } from "../states";
import { Bar, Chain, type Column, Filtered, Head, List, needsFirst, Panel, Row, Table, useHand, Docked } from "../ui/parts";
import { Command, Link, Name, Says } from "../ui/said";
import { Menu, MenuItem } from "../ui/Menu";
import { count, say, several } from "../words";
import { Empty, Section, useAll } from "./kit";
import { NO_VIEW } from "../app/here";

/** The saved views, each with its picks in words, its people and what it holds; one opens on the overview with its picks in view. */
export function Views() {
  const { p, here, states } = useAll();
  useHand(p.views.some((x) => x.id === here.of) ? ref("view", here.of ?? "") : null);
  if (!p.views.length) return <Empty states={states.filter((s) => s.key === "Saved view/none")} />;
  return (
    <div className="col">
      <Head states={states} title={p.views.length > 1 ? undefined : pageRow("views").name} />
      <div className="view-cards">
        {p.views.map((x) => { const on = ref("view", x.id); const v = viewOf(p, x.selected); const cover = coverOf(p, v); const plants = p.plants.filter((y) => y.state !== "replaced" && v.plantIn(y)).length; const told = ofThing(states, on).filter((s) => !s.title); return (
          <article key={x.id} data-row={x.id} data-to="home/overview" className={`view-card ${x.id === here.of ? "on" : ""}`} onClick={() => showView(x.id)}>
            {cover ? <Picture id={cover} wide={420} opens={false} /> : <span className="picture none-there" />}
            <h2>{ofThing(states, on).filter((s) => s.title).map((s) => <Says key={s.key} s={{ ...s, go: undefined }} onOpen={() => showView(x.id)} plain />)}</h2>
            <p>{sayView(p, x.selected)}</p>
            <p className="soft">{peopleOf(p, x, v).map((id) => personName(p, id)).join(", ")}</p>
            <p className="soft">{[several(plants, "plant"), several(v.orchards.length, "orchard"), several(imagesIn(v.captures), "image")].join(", ")}</p>
            <div className="told col-told">{told.map((s) => <Says key={s.key} s={s} />)}<span className="grow" /><Command name="Rename" on={on} look="small" />{!told.some((s) => cellOf(s.key).step === "Remove") && <Command name="Remove" on={on} look="small" />}</div>
          </article>); })}
      </div>
    </div>
  );
}

/** Who works in a saved view: who saved it, then whoever labeled images in it. */
const peopleOf = (p: Program, x: SavedView, v: View): string[] => [...new Set([x.by, ...p.labelings.filter((l) => v.captures.some((c) => c.id === l.capture)).map((l) => l.by)])];

/** A picture for a saved view: one of the images in it, where this computer has any. */
function coverOf(p: Program, v: View): string | undefined {
  const shows = (id: string | undefined) => { const x = id ? index(p).plant.get(id) : undefined; return !x || v.plantIn(x); };
  for (const c of v.captures.filter((y) => !lost(p, [y]).length)) { const i = [4, c.count - 5].find((k) => k >= 0 && shows(imageAt(p, c, k).plants[0])); if (i !== undefined) return imageId(c.id, i); }
  return undefined;
}

/** How many images of a capture are labeled or read by a model, each counted once. */
function readIn(p: Program, c: Capture): number {
  const fed = !!c.flight && p.traits.some((t) => methodNow(p, t.id)?.how === "points" && resultOf(p, t.id, captureYear(p, c)).values.some((x) => x.n !== null && x.plant.orchard === c.orchard));
  if (fed) return c.count;
  let read = 0;
  for (const x of p.inferences) for (const s of spansOf(p, x)) if (s.capture === c.id) read = Math.max(read, s.to);
  const labeled = new Set(p.labelings.filter((l) => l.capture === c.id).flatMap((l) => l.images.slice(0, l.completed)));
  return Math.min(c.count, read + [...labeled].filter((i) => i >= read).length);
}

/** The overview's heading: the institution's name with nothing selected, a saved view's name when exactly its picks are in view, and otherwise what is in view as one sentence. */
const headOf = (p: Program, here: Selected): string => (viewOf(p, here).whole ? (p.institution?.name ?? "") : (viewShown(p, here)?.name ?? sayView(p, here)));

/** The overview: what is in view, and what waits. */
export function Overview() {
  const { p, v, here, states } = useAll();
  useHand(null);
  const { orchard } = index(p);
  const pictures = p.captures.length > 0 || p.rasters.length > 0;
  const starting = !pictures && (!p.orchards.length || !p.traits.length);
  const starts = ([["Import", "A folder of images, a flight, or a table of plants", ""], ["Add trait", "What to measure on a plant", p.traits.map((t) => t.name).join(", ")], ["Add orchard", "Plots and positions. Not needed for images", p.orchards.map((o) => o.name).join(", ")]] as const);
  useStepsShown(starting && p.institution ? starts.filter(([, , had]) => !had).map(([name]) => name) : []);
  if (!p.institution) return <Empty states={states.filter((s) => s.key === "Institution/none")} />;
  if (starting)
    return (
      <div className="empty">
        <div><h1>{p.institution.name}</h1></div>
        <ol className="starts">{starts.map(([name, about, had]) => <li key={name}>{had ? <span className="had"><Check className="i" />{had}</span> : <Command name={name} look={name === "Import" ? "main" : "chip"} />}<span>{had ? "" : about}</span></li>)}</ol>
      </div>
    );
  const loose = v.captures.filter((c) => !c.orchard);
  const page = states.filter((s) => !s.on);
  const places: { id: string; crops: string[] }[] = [...v.orchards, ...(loose.length ? [{ id: "", crops: [] }] : [])];
  const seen = (c: string) => v.captures.some((x) => x.id === c) || v.maps.some((x) => x.id === c);
  const running = [...p.runs.filter((r) => r.state === "running" && r.labelings.some((l) => seen(p.labelings.find((x) => x.id === l)?.capture ?? ""))).map((r) => ({ of: ref("run", r.id), share: r.epoch / r.epochs })), ...p.inferences.filter((x) => x.state === "running" && x.captures.some(seen)).map((x) => ({ of: ref("inference", x.id), share: x.done / x.of }))];
  const fresh = p.events.filter((e) => e.isNew && e.text.every((x) => typeof x === "string" || (x.kind === "capture" ? seen(x.id) : x.kind === "orchard" ? v.ids.has(x.id) : true)));
  const next = p.capturePlans.find((x) => v.ids.has(x.orchard));
  const wrong = problemsOf(p).length;
  return (
    <div className="two">
      <div className="col has-matrix">
        <Head states={page.filter((s) => s.key !== "Person/changed")} title={headOf(p, here)} />
        <p className="soft note-in">The percent under each capture is of its images with labels, predictions or results</p>
        <div className="matrix" style={{ gridTemplateColumns: `minmax(110px, 150px) ${v.years.map((y) => v.captures.some((c) => captureYear(p, c) === y) ? "minmax(0, 1fr)" : "92px").join(" ")}`, gridTemplateRows: `auto repeat(${places.length}, minmax(64px, 1fr))` }}>
          <span />
          {v.years.map((y) => { const s = ofThing(states, ref("page", `year-${y}`))[0]; return <span key={y} className="year"><b>{y}</b>{s && <i><Says s={s} plain /></i>}</span>; })}
          {places.map((o) => (
            <Fragment key={o.id}>
              <span className="orchard">{o.id ? <Name of={ref("orchard", o.id)} /> : <><b>No orchard yet</b><Command name="Add orchard" look="small" /></>}<i>{o.crops.map((c) => index(p).crop.get(c)?.name).join(", ")}</i></span>
              {v.years.map((y) => {
                const own = v.captures.filter((c) => c.orchard === o.id && captureYear(p, c) === y);
                const told = ofThing(states, ref("page", `${o.id}/${y}`));
                if (!own.length) return <span key={y} className="cell none">{told.map((s) => <Says key={s.key} s={s} plain />)}</span>;
                const scenes = [...new Map(own.map((c) => [c.scene, c])).values()].sort((a, b) => b.count - a.count).slice(0, v.years.length > 2 ? 2 : 4);
                const alone = v.years.length === 1 && places.length === 1 && scenes.length < 4;
                const shown = alone ? Array.from({ length: 6 }, (_, i) => { const c = scenes[i % scenes.length]; return imageId(c.id, Math.floor(((i + 0.5) * c.count) / 6)); }) : scenes.map((c) => imageId(c.id, Math.min(6, c.count - 1)));
                const n = imagesIn(own);
                const share = own.reduce((k, c) => k + readIn(p, c), 0) / n;
                return (
                  <button type="button" key={y} className="cell" aria-label={`${orchardName(p, o.id) || "No orchard yet"}, ${y}: ${count(n)} images`} data-cell={`${o.id}/${y}`} data-to="home/images" onClick={() => go({ page: "home/images", by: "capture", orchards: p.orchards.length > 1 && o.id ? [o.id] : [], years: yearsOf(p).length > 1 ? [y] : []})}>
                    <span className={`pictures ${alone ? "grid" : ""}`}>{shown.map((id) => <Picture key={id} id={id} wide={v.years.length > 1 ? 260 : alone ? 420 : 900} opens={false} />)}</span>
                    <span className="foot-line"><b>{count(n)}</b> images<span className="grow" /><i data-tip="Images with labels, predictions or results">{`${Math.round(share * 100)}%`}</i></span>
                    <Bar share={share} />
                  </button>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
      <Docked><aside className="panel">
        {firstStep(p) && <Section name="Next"><Next step={firstStep(p)} /></Section>}
        {page.filter((s) => s.key === "Person/changed").map((s) => <div key={s.key} className="row quiet-row"><Says s={s} plain /></div>)}
        {wrong === 1 && <div className="row quiet-row"><Link to={{ ...here, panes: here.panes.includes("notifications") ? here.panes : [...here.panes, "notifications"] }} className="warn">{say("Problem/one", { n: 1 })}</Link></div>}
        {running.length > 0 && <Section name="Running">{running.map((x) => <div key={x.of.id} className="run-row"><Name of={x.of} /><i>{Math.round(x.share * 100)}%</i><Bar share={x.share} /></div>)}</Section>}
        {fresh.length > 0 && <Section name="Completed">{fresh.map((e) => <div key={e.id} className="event"><span>{e.text.map((x, i) => (typeof x === "string" ? x : <Name key={i} of={x} />))}</span><i>{day(e.on)}</i></div>)}</Section>}
        {next && <Section name="Next capture"><div className="run-row"><Name of={ref("plan", next.id)}>{orchard.get(next.orchard)?.name}</Name><i>{day(next.day)}</i></div></Section>}
        {!p.capturePlans.length && p.traits.length > 0 && <Section name="Traits">{p.traits.map((t) => { const told = statesOn(p, { ...here, page: "results/trait", of: t.id }); const one = told.find((s) => s.key === "Result/one"); const open = told.find((s) => s.key === "Result/images not completed"); return <div key={t.id} className="run-row"><Name of={ref("trait", t.id)} /><i>{one ? <Says s={one} plain /> : "No results"}</i>{open && <span className="run-under"><Says s={open} plain /></span>}</div>; })}</Section>}
      </aside></Docked>
    </div>
  );
}

/** How many images of an orchard some captures hold. */
const imagesAt = (p: Program, orchard: string, ids: Set<Capture>): number => imagesIn(p.captures.filter((c) => c.orchard === orchard && ids.has(c)));
const FINDS: Record<string, (p: Program, x: Plant) => boolean> = { "no accession": (_, x) => !x.accession, "not in the database": (_, x) => !!x.gone, dead: (_, x) => x.state === "dead" };

/** The orchards in view, by orchard, plant, accession or family. */
export function Orchards() {
  const { p, here, v, states } = useAll();
  const by = here.by ?? "orchard";
  const ids = useMemo(() => new Set(v.captures), [v]);
  const { plantsOf, plantsIn, accession, family, crop } = index(p);
  const inView = (x: Plant) => v.ids.has(x.orchard) && x.state !== "replaced";
  const at = (s: State) => (s.go?.by ?? "") === by && !s.go?.find;
  const of = here.of;
  const orchard = by === "orchard" ? (v.orchards.find((o) => o.id === of) ?? needsFirst(v.orchards, states, (o) => ref("orchard", o.id))[0]) : undefined;
  const accessions = useMemo(() => (by === "accession" ? needsFirst(p.accessions.filter((a) => { const own = (plantsOf.get(a.id) ?? []).filter(inView); return own.length && (here.find !== "one plant" || plantsOf.get(a.id)?.length === 1); }), states, (a) => ref("accession", a.id)) : []), [p, by, v, here.find, states]);
  const families = useMemo(() => (by === "family" ? needsFirst(p.families.filter((f) => p.accessions.some((a) => a.family === f.id && plantsOf.get(a.id)?.some(inView))), states, (f) => ref("family", f.id)) : []), [p, by, v, states]);
  const plants = useMemo(() => (by === "plant" ? p.plants.filter((x) => inView(x) && !x.found && (!here.find || (FINDS[here.find] ? FINDS[here.find](p, x) : true))) : []), [p, by, v, here.find]);
  const held: Accession | Family | Plant | Orchard | undefined = by === "orchard" ? orchard : by === "accession" ? (accessions.find((a) => a.id === of) ?? accessions[0]) : by === "family" ? (families.find((f) => f.id === of) ?? families[0]) : (plants.find((x) => x.id === of) ?? plants[0]);
  const hand = held ? ref(by as "orchard", held.id) : null;
  useHand(hand);
  if (!p.orchards.length) return <Empty states={states.filter((s) => !s.on)} />;
  const own = !held ? [] : by === "accession" ? (plantsOf.get(held.id) ?? []) : by === "family" ? p.accessions.filter((a) => a.family === held.id).flatMap((a) => plantsOf.get(a.id) ?? []) : by === "plant" ? [held as Plant] : [];
  const where = by === "orchard" ? orchard : p.orchards.find((o) => o.id === own.find(inView)?.orchard);
  const places = new Set(own.map((x) => x.orchard));
  const list = states.filter((s) => s.on);
  const blocks = list.filter((s) => s.key === "Block/same_name");
  return (
    <div className="two">
      <div className="col">
        <Head states={states} at={at}><Filtered /></Head>
        {blocks.length > 0 && <div className="facts low">{blocks.map((s, i) => <span key={i} className="fact"><Says s={s} plain /></span>)}</div>}
        {by === "orchard" && (
          <><div className="short-list" style={{ height: 30 + v.orchards.length * 34 }}><List<Orchard> label="Orchard" rows={needsFirst(v.orchards, states, (o) => ref("orchard", o.id))} refOf={(o) => ref("orchard", o.id)} states={list.filter((s) => s.key !== "Orchard/several crops in it")} hand={held?.id} columns={[
            { name: "Crops", get: (o) => { const s = ofThing(list, ref("orchard", o.id)).find((x) => x.key === "Orchard/several crops in it"); return s ? <Says s={s} plain /> : crop.get(o.crops[0])?.name; } },
            { name: "Plots", n: true, get: (o) => count(o.rows * o.perRow) }, { name: "Plants", n: true, get: (o) => count((plantsIn.get(o.id) ?? []).filter((x) => x.state !== "replaced" && !x.found).length) }, { name: "Images", n: true, get: (o) => count(imagesAt(p, o.id, ids)) },
            { name: "Dead", n: true, get: (o) => (plantsIn.get(o.id) ?? []).filter((x) => x.state === "dead").length }, { name: "Empty", n: true, get: (o) => (o.listed ? empties(p, o).length : "") },
          ]} /></div>{orchard && <Field orchard={orchard} color={(x) => HUES[Math.max(0, orchard.crops.indexOf(x.crop))]} tell={(x) => (x.accession ? nameOf(p, ref("accession", x.accession)) : "No accession")} onPick={(x) => go({ page: "home/plant", of: x.id })} />}</>
        )}
        {by === "accession" && (
          <List<Accession> label="Accession" rows={accessions} refOf={(a) => ref("accession", a.id)} states={list} hand={held?.id} columns={[
            { name: "Crop", get: (a) => crop.get(a.crop)?.name }, ...(families.length ? [{ name: "Family", get: (a: Accession) => (a.family ? <Name of={ref("family", a.family)} /> : "") }] : []), { name: "Plants", n: true, get: (a) => plantsOf.get(a.id)?.filter(inView).length },
          ]} />
        )}
        {by === "family" && (
          <List<Family> label="Family" rows={families} refOf={(f) => ref("family", f.id)} states={list} hand={held?.id} columns={[
            { name: "Accessions", n: true, get: (f) => p.accessions.filter((a) => a.family === f.id).length }, { name: "Plants", n: true, get: (f) => p.accessions.filter((a) => a.family === f.id).reduce((n, a) => n + (plantsOf.get(a.id)?.filter(inView).length ?? 0), 0) },
          ]} />
        )}
        {by === "plant" && <p className="soft note-in">{plotsNote(plants)}</p>}
        {by === "plant" && (
          <Table<Plant> label="Plants" rows={plants} keyOf={(x) => x.id} hand={held?.id} onHand={(x) => turn({ of: x.id }, true)} onOpen={(x) => go({ page: "home/plant", of: x.id })} columns={[
            { name: "Plant", get: (x) => <Name of={ref("plant", x.id)}>{plotName(x)}</Name> }, { name: "Orchard", get: (x) => <Name of={ref("orchard", x.orchard)} /> }, { name: "Row", n: true, get: (x) => x.row + 1 },
            { name: "Accession", get: (x) => (x.accession ? <Name of={ref("accession", x.accession)} /> : <span className="faint">None</span>) }, { name: "Status", get: (x) => (x.state === "dead" ? `Dead since ${day(x.since ?? "")}` : "") }, { name: "Images", n: true, get: (x) => plantImages(p, x).length },
          ]} />
        )}
      </div>
      {held && hand && (
        <Panel of={hand} picture={where && by !== "orchard" && <div className="fields">{p.orchards.filter((o) => places.has(o.id) || (!own.length && o === where)).map((o) => <figure key={o.id}><figcaption><Name of={ref("orchard", o.id)} /></figcaption><Field orchard={o} still lit={new Set(own.map((x) => x.id))} color={(x) => (own.length ? (own.includes(x) ? HUES[0] : null) : HUES[Math.max(0, o.crops.indexOf(x.crop))])} /></figure>)}</div>} links={by !== "orchard"}>
          {by === "orchard" && orchard && (
            <>
              <Row name="Crops">{orchard.crops.length > 1 ? <Key all={orchard.crops.map((c, i) => [crop.get(c)?.name ?? "", HUES[i]])} /> : crop.get(orchard.crops[0])?.name}</Row>
              <Row name="Rows">{`${orchard.rows}, ${orchard.perRow} plots each`}</Row><Row name="Spacing">{`${orchard.apart[0]} m × ${orchard.apart[1]} m`}</Row><Row name="Accessions">{count(new Set((plantsIn.get(orchard.id) ?? []).flatMap((x) => x.accession ?? [])).size)}</Row>
              <Row name="Captures">{p.captures.filter((c) => c.orchard === orchard.id && ids.has(c)).length || null}</Row>
            </>
          )}
          {by === "accession" && <><Row name="Crop"><Name of={ref("crop", (held as Accession).crop)} /></Row><Row name="Plants">{own.length}</Row><Row name="Orchards">{places.size > 1 ? [...places].map((o) => <Name key={o} of={ref("orchard", o)} />) : places.size === 1 ? <Name of={ref("orchard", [...places][0])} /> : null}</Row></>}
          {by === "family" && <><Row name="Seed parent">{(held as Family).seed}</Row><Row name="Pollen parent">{(held as Family).pollen ?? "Open"}</Row><Row name="Plants">{own.length}</Row>{p.accessions.filter((a) => a.family === held.id).slice(0, 8).map((a) => <div key={a.id} className="row"><Name of={ref("accession", a.id)} /></div>)}</>}
          {by === "plant" && <><Row name="Accession">{(held as Plant).accession ? <Name of={ref("accession", (held as Plant).accession as string)} /> : "None"}</Row><Row name="Family">{familyOf(p, held as Plant)}</Row></>}
        </Panel>
      )}
    </div>
  );
  function familyOf(q: Program, x: Plant) { const f = accession.get(x.accession ?? "")?.family; return f && family.has(f) ? <Name of={ref("family", f)}>{nameOf(q, ref("family", f))}</Name> : null; }
}

/** What an orchard's plants can be colored by, with the key to it. */
interface Coloring { color: (x: Plant) => string | null; tell: (x: Plant) => string; write?: (x: Plant) => string; key: React.ReactNode }
/** The colors of an orchard's plants by a choice: their accession, family, trait value or state. */
function coloring(p: Program, o: Orchard, by: string, year?: number): Coloring {
  const plants = index(p).plantsIn.get(o.id) ?? [];
  const [kind, id] = by.split(":");
  if (kind === "trait") {
    const t = index(p).trait.get(id) as Trait;
    const y = year ?? yearOfResult(p, t, viewOf(p, { ...NO_VIEW, orchards: [o.id] }));
    const values = resultOf(p, id, y).values.filter((v) => v.plant.orchard === o.id);
    const of = new Map(values.map((v) => [v.plant.id, v]));
    const paint = painter(p, t, values);
    const [from, to] = endsOf(p, t, values, y);
    const names = hasNames(t) ? namesOf(p, t) : null;
    return { color: (x) => paint(of.get(x.id)), tell: (x) => { const v = of.get(x.id); return v ? (v.n === null ? (v.blank ?? "No value") : sayValue(p, t, v)) : "No value"; }, write: (x) => { const v = of.get(x.id); return v && v.n !== null && (!names || t.kind === "rating") ? (t.kind === "date" ? sayAt(p, t, v.n, y).replace(/^\w+ /, "") : sayValue(p, t, { n: v.n }, true)) : String(x.plot); }, key: names ? <Key all={names} /> : <Ramp from={from} to={to} /> };
  }
  if (kind === "accession" || kind === "family" || kind === "crop") {
    const of = (x: Plant) => (kind === "crop" ? x.crop : kind === "accession" ? x.accession : index(p).accession.get(x.accession ?? "")?.family);
    const all = [...new Set(plants.flatMap((x) => of(x) ?? []))];
    const at = new Map(all.map((x, i) => [x, HUES[i % HUES.length]]));
    return { color: (x) => at.get(of(x) ?? "") ?? null, tell: (x) => { const f = of(x); return f ? nameOf(p, ref(kind as "family", f)) : "None"; }, key: <span className="soft">{`${all.length} ${kind === "accession" ? "accessions" : kind === "family" ? "families" : "crops"}`}</span> };
  }
  if (kind === "block") return { color: (x) => HUES[x.block % HUES.length], tell: (x) => `Block ${x.block}`, key: <Key all={Array.from({ length: o.blocks }, (_, i) => [`Block ${i + 1}`, HUES[(i + 1) % HUES.length], plants.filter((x) => x.block === i + 1).length])} /> };
  if (kind === "split") {
    const r = index(p).run.get(id);
    const s = r?.subject ?? id;
    const by = r && learnsOf(r).by;
    const pictured = new Set(r ? [...sidesOf(p, learnsOf(r)).keys()].flatMap((im) => { const c = index(p).capture.get(whereOf(im)[0]); return c ? imageAt(p, c, whereOf(im)[1]).plants : []; }) : []);
    const drawn = (x: Plant) => x.state !== "dead" && pictured.has(x.id);
    return { color: (x) => (drawn(x) ? SIDE_HUES[sideOf(p, s, x, by)] : null), tell: (x) => (drawn(x) ? sideOf(p, s, x, by) : "No image in this run"), key: <span className="told">{r && <Name of={ref("run", r.id)} />}<Key all={SIDES.map((side) => [side, SIDE_HUES[side], plants.filter((x) => drawn(x) && sideOf(p, s, x, by) === side).length])} /></span> };
  }
  const n = new Map<string, number>();
  const ids = p.captures.filter((c) => c.orchard === o.id && (!year || captureYear(p, c) === year));
  for (const c of ids) if (c.from !== "drone") c.plants.forEach((x) => n.set(x, (n.get(x) ?? 0) + c.sides)); else c.plants.forEach((x) => n.set(x, (n.get(x) ?? 0) + Math.max(1, Math.round((c.count * c.each) / c.plants.length))));
  const most = Math.max(1, ...n.values());
  const paint = painter(p, { kind: "count" } as Trait, [...n.values(), 0].map((k) => ({ n: k }) as never));
  return { color: (x) => (n.get(x.id) ? paint({ n: n.get(x.id) } as never) : null), tell: (x) => several(n.get(x.id) ?? 0, "image"), write: (x) => String(n.get(x.id) ?? 0), key: n.size ? <Ramp from="1" to={several(most, "image")} /> : <span className="soft">No plants with images</span> };
}

/** The plots of an orchard that lie in a gap of its orthomosaics. */
const inGap = (p: Program, o: string) => new Set(p.rasters.filter((r) => r.orchard === o && r.kind === "Orthomosaic").flatMap((r) => r.gaps));
/** The page of one orchard: its map, its plants and its rasters. */
export function Orchard_() {
  const { p, here, v, states } = useAll();
  const o = index(p).orchard.get(here.of as string) as Orchard;
  const plots = here.at?.startsWith("plots:") ? here.at.slice(6) : undefined;
  const picking = useApp((s) => s.picking);
  const by = here.by && ["images", "trait", "split", "accession", "family", "block", "crop"].includes(here.by.split(":")[0]) ? here.by : "images";
  const year = v.years.length === 1 ? v.years[0] : undefined;
  const paint = useMemo(() => coloring(p, o, by, year), [p, o, by, year]);
  const all = index(p).plantsIn.get(o.id) ?? [];
  const shot = useMemo(() => new Set(v.captures.filter((c) => c.orchard === o.id).flatMap((c) => c.plants)), [v, o]);
  const lit = useMemo(() => {
    const f = here.find;
    const pick = !f ? null : f === "no image" ? (x: Plant) => x.state === "alive" && x.nth === 1 && !x.found && !shot.has(x.id) : f === "not in the database" ? (x: Plant) => !!x.gone : f === "in a gap" ? (x: Plant) => inGap(p, o.id).has(x.id) : f === "outside the flight" ? (x: Plant) => p.flights.some((y) => y.outside.includes(x.id)) : f === "empty" ? () => false : (x: Plant) => [x.accession ? index(p).accession.get(x.accession)?.name : "", nameOf(p, ref("family", index(p).accession.get(x.accession ?? "")?.family ?? ""))].includes(f);
    const some = pick ? all.filter(pick).map((x) => x.id) : [];
    if (plots) return new Set(plantsFor(p, ref("picked", `${o.id}/${plots}`)).map((x) => x.id));
    return new Set(here.at && here.at !== "table" && here.at !== "trials" ? [...some, here.at] : some);
  }, [p, o, here.find, here.at, all, shot]);
  const picked = here.at ? index(p).plant.get(here.at) : undefined;
  const held = plots ? plantsFor(p, ref("picked", `${o.id}/${plots}`)) : here.find && !picked ? all.filter((x) => lit.has(x.id)) : [];
  const some = held.length ? someOf(o.id, held.map((x) => x.plot)) : null;
  useHand(picked ? ref("plant", picked.id) : some ?? ref("orchard", o.id));
  const crops = p.traits.filter((t) => grows(o, t.crop) && yearsOf(p).some((y) => resultOf(p, t.id, y).values.some((x) => x.plant.orchard === o.id && x.n !== null)));
  const taught = p.runs.filter((r) => r.state === "completed" && grows(o, index(p).subject.get(r.subject)?.crop ?? "") && [...sidesOf(p, learnsOf(r)).keys()].some((im) => index(p).capture.get(whereOf(im)[0])?.orchard === o.id));
  const mosaic = p.rasters.some((r) => r.orchard === o.id && r.kind === "Orthomosaic" && r.here && v.years.includes(yearOf(r.day)));
  const rasters = p.rasters.filter((r) => r.orchard === o.id && v.years.includes(yearOf(r.day)) && r.kind !== "Point cloud" && rasterStates(p, r).length);
  const clouds = p.rasters.filter((r) => r.orchard === o.id && v.years.includes(yearOf(r.day)) && r.kind === "Point cloud");
  const flights = p.flights.filter((f) => f.orchards.includes(o.id) && v.years.includes(yearOf(f.day)));
  const mode = (id: string, name: string) => <button type="button" key={id} aria-pressed={by === id} className={`chip ${by === id ? "on" : ""}`} onClick={() => turn({ by: id })}>{name}</button>;
  const seen = here.find ? all.filter((x) => lit?.has(x.id)) : all.filter((x) => x.state !== "replaced");
  const visits = v.captures.filter((c) => c.orchard === o.id && c.from !== "drone");
  const table = here.at === "table" || (!!here.find && here.find !== "empty");
  return (
    <div className="two">
      <div className="col">
        <Head states={states} title={nameOf(p, ref("orchard", o.id))}><Filtered /></Head>
        <div className="chips wrap">
          {mode("images", "Images")}
          {crops.length > 0 && (
            <Menu label="Trait" className={`chip ${by.startsWith("trait") ? "on" : ""}`} face={by.startsWith("trait") ? nameOf(p, ref("trait", by.slice(6))) : "Trait"}>{(close) => crops.map((t) => <MenuItem key={t.id} name={t.name} onPick={() => { close(); turn({ by: `trait:${t.id}` }); }} />)}</Menu>
          )}
          {taught.length > 0 && mode(`split:${taught[taught.length - 1].id}`, "Split")}
          {p.accessions.length > 0 && mode("accession", "Accession")}{p.families.length > 0 && mode("family", "Family")}{o.blocks > 1 && mode("block", "Block")}{o.crops.length > 1 && mode("crop", "Crop")}
          <span className="grow" /><span className="key-at">{paint.key}</span>
          <button type="button" className={`chip ${table ? "on" : ""}`} aria-pressed={table} onClick={() => turn({ at: here.at === "table" ? undefined : "table", find: table ? undefined : here.find })}>Table</button>
        </div>
        <Field orchard={o} mosaic={mosaic} color={o.listed ? paint.color : undefined} tell={paint.tell} write={o.listed ? paint.write : () => ""} lit={lit} near={picked && here.find === undefined ? picked.id : undefined} onPick={(x) => turn({ at: x.id }, true)} picking={picking} onSome={(all_) => { useApp.setState({ picking: false }); turn({ at: `plots:${runsOf(all_)}`, find: undefined }, true); }} className="large" />
        {table && <div className="under-map"><Table<Plant> label="Plants" rows={seen} keyOf={(x) => x.id} hand={here.at} onHand={(x) => turn({ at: x.id }, true)} onOpen={(x) => go({ page: "home/plant", of: x.id })} columns={[{ name: "Plant", get: (x) => <Name of={ref("plant", x.id)}>{plotName(x)}</Name> }, { name: "Row", n: true, get: (x) => x.row + 1 }, { name: "Accession", get: (x) => (x.accession ? <Name of={ref("accession", x.accession)} /> : "None") }, { name: by.startsWith("trait") ? nameOf(p, ref("trait", by.slice(6))) : "Shown", get: (x) => paint.tell(x) }, { name: "Status", get: (x) => (x.state === "dead" ? `Dead since ${day(x.since ?? "")}` : "") }]} /></div>}
      </div>
      <Docked><aside className="panel" data-panel>
        {firstStep(p) && <Section name="Next"><Next step={firstStep(p)} /></Section>}
        {some && <div className="held"><div className="head-row"><h2>{several(held.length, "plant")}</h2><span className="grow" /><button type="button" className="chip" onClick={() => turn({ at: undefined, find: undefined }, true)}>Clear</button></div><p className="soft">{`Plots ${runsOf(held.map((x) => x.plot)).replace(/,/g, ", ")}`}</p><div className="pair">{(["Keep", "Cross", "Drop"] as const).map((x) => <Command key={x} name={x} on={some} />)}</div></div>}
        {picked && <><h2><Name of={ref("plant", picked.id)} /></h2><Row name="Shown">{paint.tell(picked)}</Row><Row name="Accession">{picked.accession ? <Name of={ref("accession", picked.accession)} /> : "None"}</Row>{plantImages(p, picked)[0] && <div className="peek wide"><Picture id={plantImages(p, picked).slice(-1)[0].id} /></div>}</>}
        {here.at === "trials" && <Section name="Trials">{o.trials.map((t) => <div key={t.name} className="row">{t.name}<span className="n">{t.year}</span></div>)}</Section>}
        {flights.length + rasters.length + clouds.length > 0 && <Section name="Flights">
        {flights.map((f) => <div key={f.id} className="over-it">{ofThing(states, ref("flight", f.id)).map((s, i) => <Says key={i} s={s} plain={s.title} />)}</div>)}
        {rasters.map((r) => <div key={r.id} className="over-it">{ofThing(states, ref("raster", r.id)).some((s) => s.title) ? null : <Name of={ref("raster", r.id)}>{`${r.kind}, ${day(r.day)}`}</Name>}{ofThing(states, ref("raster", r.id)).map((s, i) => <Says key={i} s={s} plain={s.title} />)}</div>)}
        {clouds.map((r) => <div key={r.id} className="over-it"><Name of={ref("raster", r.id)}>{`Point cloud, ${day(r.day)}`}</Name></div>)}
        </Section>}
        <Chain name="Source" all={sourceOf(p, ref("orchard", o.id))} p={p} />
        {visits.length > 0 && <Section name="Captures">{visits.sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 14).map((c) => <div key={c.id} className="row"><Name of={ref("capture", c.id)}>{day(c.day)}</Name><span className="n">{count(c.count)}</span></div>)}</Section>}
      </aside></Docked>
    </div>
  );
}

/** The page of one plant: where it stands, its accession and its values. */
export function Plant_() {
  const { p, here, states } = useAll();
  const x = index(p).plant.get(here.of as string) as Plant;
  useHand(ref("plant", x.id));
  const o = index(p).orchard.get(x.orchard) as Orchard;
  const groups = imagesOfPlant(p, x).sort((a, b) => (a.capture.day < b.capture.day ? 1 : -1));
  const traits = p.traits.filter((t) => t.crop === x.crop);
  const years = yearsOf(p).filter((y) => traits.some((t) => resultOf(p, t.id, y).values.some((v) => v.plant.id === x.id)) || groups.some((g) => captureYear(p, g.capture) === y));
  const refs = (t: Trait, y: number) => p.references.find((r) => r.trait === t.id && yearOf(r.on) === y)?.rows.find((r) => r.plant === x.id);
  const same = x.accession ? (index(p).plantsOf.get(x.accession) ?? []).filter((y) => y.id !== x.id && y.state !== "replaced") : [];
  const beside = (index(p).plantsIn.get(x.orchard) ?? []).filter((y) => y.row === x.row && Math.abs(y.col - x.col) === 1 && y.nth === 1 && y.state !== "replaced");
  const samples = p.samples.filter((s) => s.plant === x.id);
  const said = (key: string) => states.filter((s) => s.key === key);
  const valued = traits.filter((t) => years.some((y) => resultOf(p, t.id, y).values.some((v) => v.plant.id === x.id) || refs(t, y)));
  const cols: Column<Trait>[] = [
    { name: "Trait", get: (t) => <Name of={ref("result", t.id)}>{t.name}</Name> },
    ...years.map((y): Column<Trait> => ({ name: String(y), get: (t) => { const v = resultOf(p, t.id, y).values.find((z) => z.plant.id === x.id); const r = refs(t, y); if (!v && !r) return ""; if (r && t.kind === "from the field") return <b>{sayValue(p, t, { n: r.value })}</b>; return <span className="value">{v && v.n !== null ? <b>{sayValue(p, t, v)}</b> : <i>{v?.blank === NO_FIELD_VALUE ? `${v.blank}: ${NOT_IN_TABLE.toLowerCase()}` : (v?.blank ?? "")}</i>}{r && <i data-tip="Reference">{`Reference ${sayValue(p, t, { n: r.value })}`}</i>}</span>; } })),
  ];
  const large = groups.length < 4;
  return (
    <div className="two">
      <div className="col has-dates scrolls">
        <Head states={states.filter((s) => !s.on)} />
        {groups.length > 4 && <p className="soft note-in">{`4 of ${groups.length} dates in view; ${groups.length - 4} more to the right`}</p>}
        <div className={`dates ${large ? "large" : ""}`}>
          {groups.map(({ capture: c, at }) => (
            <figure key={c.id} className="date">
              <figcaption><Name of={ref("capture", c.id)}>{day(c.day)}</Name>{samples.filter((s) => s.capture === c.id).slice(0, 1).map((s) => <span key={s.id} className="told">{ofThing(states, ref("sample", s.id)).filter((z) => z.key !== "Sample/one" && z.key !== "Sample/same_name").map((z) => <Says key={z.key} s={z} plain />)}</span>)}</figcaption>
              <div className="pictures">{at.slice(0, c.from === "drone" ? 1 : 3).map((i) => { const id = imageId(c.id, i); const s = p.subjects.find((y) => y.scene === c.scene && y.crop === x.crop && p.models.some((m) => m.subject === y.id)) ?? p.subjects.find((y) => y.scene === c.scene && y.crop === x.crop); return <Picture key={id} id={id} wide={large ? 620 : 320} subject={s?.id}>{s && <LabelMarks p={p} id={id} s={s} />}</Picture>; })}</div>
              {at.slice(0, 1).map((i) => <div key={i} className="told">{ofThing(states, ref("image", imageId(c.id, i))).map((s) => <Says key={s.key} s={s} plain={!s.key.includes("against")} />)}</div>)}
            </figure>
          ))}
          {!groups.length && <div className="none-yet">No image of this plant</div>}
        </div>
        {valued.length > 0 && <div className="values" style={{ height: 34 + valued.length * 34 }}><Table label="Values" rows={valued} columns={cols} keyOf={(t) => t.id} /></div>}
      </div>
      <Panel of={ref("plant", x.id)} picture={<Field orchard={o} still lit={new Set([x.id])} color={(y) => (y.id === x.id ? "#fff" : y.accession && y.accession === x.accession ? HUES[0] : null)} />}>
        <div className="told col-told">{said("Accession/one").map((s) => <Says key={s.key} s={s} plain />)}{said("Family/one").map((s) => <Says key={s.key} s={s} plain />)}</div>
        <Row name="Row"><Link to={{ page: "home/orchard", of: o.id, at: x.id }}>{x.row + 1}</Link></Row><Row name="Column">{x.col + 1}</Row>
        {(() => { const last = imagesOfPlant(p, x).slice(-1)[0]; return last ? <Row name="Last image"><Name of={ref("image", imageId(last.capture.id, last.at[last.at.length - 1]))} /></Row> : null; })()}
        {p.selections.filter((z) => z.plant === x.id).map((z) => <Row key={z.id} name={z.mark}><Name of={ref("selection", z.id)}>{z.why || personName(p, z.by)}</Name></Row>)}
        {samples.length > 0 && <div className="told col-told">{samples.flatMap((s) => ofThing(states, ref("sample", s.id)).filter((z) => z.key === "Sample/one" || z.key === "Sample/same_name")).map((s, i) => <Says key={i} s={s} plain />)}</div>}
        {p.references.map((r) => ofThing(states, ref("reference", r.id)).map((s) => <Row key={r.id} name={index(p).trait.get(r.trait)?.name ?? ""}><Says s={s} plain /> <span className="soft">{yearOf(r.on)}</span></Row>))}
        {ofThing(states, ref("plant", x.id)).map((s) => <div key={s.key} className="note"><Says s={s} plain /></div>)}
        {beside.length > 0 && <Section name="Next to it">{beside.map((y) => <div key={y.id} className="row"><Name of={ref("plant", y.id)}>{plotName(y)}</Name><span className="n">{y.accession ? nameOf(p, ref("accession", y.accession)) : ""}</span></div>)}</Section>}
        {same.length > 0 && <Section name="Same accession">{same.slice(0, 8).map((y) => <div key={y.id} className="row"><Name of={ref("plant", y.id)} /></div>)}{same.length > 8 && <div className="row"><Link to={{ page: "home/orchards", by: "accession", of: x.accession ?? "" }}>{same.length - 8} more</Link></div>}</Section>}
      </Panel>
    </div>
  );
}
