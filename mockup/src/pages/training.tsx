/** The pages of training: the runs, a run, a new run, the models and a model, with the parts they share. */
import { numberIn } from "../forms/kit";
import { answerKey, choose, useAnswered } from "../app/work";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";

import { versionOf } from "../app/here";
import { go, turn } from "../app/store";
import { MODELS, RUNS } from "../app/filter";
import { useFilter } from "../ui/Filter";
import { Curve, Trials } from "../draw/charts";
import { Field, SIDE_HUES } from "../draw/Field";
import { Mark, Picture, colorOf, sizeOf } from "../draw/Picture";
import { MEASURE, boxesAndPolygons, methodNow, personName, imageAt, keypointsOff, scaleOf, type Choice, choicesFor, type Trait, wayFor, countSides, day, finds, freeMemory, imageId, imageOf, index, isChanged, isJudged, isSweeping, type Learns, learnsBy, learnsOf, memoryOf, minutesFor, type Model, nameOf, noise, nowOf, once, orchardName, type Program, ref, rightOn, type Run, seedOf, shapesOn, type Side, sideOf, SIDES, sidesOf, judged, type Subject, subjectName, type Sweep, type Task, trainable, VARIED, whereOf, wholeValue, type Wrong, wrongOf, foundBy, sideFilter, type Ref, toldOn } from "../program";
import { neverSaw, ofPage, ofThing, type State, taught, stepToModel } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Bar, Big, Head, List, needsFirst, Panel, Row, Sized, useHand } from "../ui/parts";
import { Link, Name, Needs, Says, Shot, Who, TraitOf, Command } from "../ui/said";
import { count, MEANS, several, upper } from "../words";
import { Crop, Empty, Marks, Section, useAll } from "./kit";
import { coversOf } from "./traits";

/** The parameter a sweep varies, as a run names it. */
const idOf = (w: Sweep): string => Object.keys(VARIED).find((x) => VARIED[x].name === w.over) ?? "rate";
/** The time a run takes as a person reads it. */
export const sayMinutes = (n: number): string => (n < 60 ? `${Math.round(n)} min` : `${(n / 60).toFixed(1)} h`);
/** A bar of how many images go to training, validation and holdout. */
export const SideBar = ({ sides }: { sides: Record<Side, number> }) => {
  const all = SIDES.reduce((n, s) => n + sides[s], 0) || 1;
  return <span className="side-bar">{SIDES.map((s) => <i key={s} style={{ width: `${(sides[s] / all) * 100}%`, background: SIDE_HUES[s]}} />)}</span>;
};

type Tried = Run | Sweep;
/** Whether a tried thing is a sweep. */
const isSweep = (x: Tried): x is Sweep => "trials" in x;
/** The address of a run or a sweep. */
const refFor = (x: Tried) => ref(isSweep(x) ? "sweep" : "run", x.id);
/** Whether a run is running or stopping. */
const isGoing = (r: Run): boolean => r.state === "running" || r.state === "stopping";
/** The best score of a run, or of any trial of a sweep. */
const bestOf = (x: Tried): number => (isSweep(x) ? Math.max(0, ...x.trials.map((t) => t.score)) : x.score);
/** What a list of runs or models says where their tasks differ. */
const MIXED = "Each score is the measure of its task; the scores of one task and another are not the same score";
/** How many images a run learned from. */
const learned = (p: Program, r: Run): number => countSides(sidesOf(p, learnsOf(r))).Training;

/** The training runs and sweeps, the going ones first. */
export function Runs() {
  const { p, here, states } = useAll();
  const filter = useFilter(p, here, RUNS, (w) => RUNS.rows(p, w));
  const rows = useMemo(() => needsFirst([...filter.shown].sort((a, b) => (+(isSweep(b) ? isSweeping(b) : isGoing(b)) - +(isSweep(a) ? isSweeping(a) : isGoing(a)) || (a.on < b.on ? 1 : -1))), states, refFor), [filter.shown, states]);
  const x = rows.find((r) => r.id === here.of) ?? rows[0];
  useHand(x ? refFor(x) : null);
  if (!x && filter.narrows) return <div className="col"><Head states={states} />{filter.bar}</div>;
  if (!x) return <Empty states={ofPage(states).filter((s) => s.key === "Training run/none")} next={trainable(p).length ? undefined : stepToModel(p)}>{ofPage(states).filter((s) => s.key !== "Training run/none").map((s) => <p key={s.key}><Says s={s} plain /></p>)}</Empty>;
  return (
    <div className="two">
      <div className="col">
        <Head states={states} />
        {filter.bar}
        {new Set(rows.filter((r) => !isSweep(r)).map((r) => (r as Run).task)).size > 1 && <p className="soft note-in">{MIXED}</p>}
        <List<Tried> label="Run" rows={rows} refOf={refFor} states={states} hand={x.id} columns={[
          { name: "Trait", get: (r) => <TraitOf id={r.trait} /> }, { name: "Task", get: (r) => (isSweep(r) ? "" : upper(r.task)) }, { name: "Score", get: (r) => ((isSweep(r) ? !r.trials.length : !r.curve.length) ? "" : <span className="with-bar" data-tip={isSweep(r) ? undefined : MEASURE[r.task]}><Bar share={bestOf(r)} /><i>{bestOf(r).toFixed(2)}</i></span>) },
          { name: "Time", n: true, get: (r) => (isSweep(r) ? `${r.trials.length} runs` : sayMinutes((r.minutes * r.epoch) / r.epochs)) }, { name: "By", get: (r) => <Who id={r.by} /> }, { name: "Day", get: (r) => day(r.on) },
        ]} />
      </div>
      <Panel of={refFor(x)} picture={<Sized className="plot-in">{(w, h) => (isSweep(x) ? x.trials.length > 0 && <Trials w={w} h={h} sweep={x} /> : <Curve w={w} h={h} run={x} />)}</Sized>}>
        {!isSweep(x) && x.state === "running" && <Row name="Time left">{sayMinutes(((x.epochs - x.epoch) * x.minutes) / x.epochs)}</Row>}
        {isSweep(x) && <Row name="Tried">{`${x.over}, ${x.trials.length} values`}</Row>}
        {!isSweep(x) && <Row name="Trained on">{several(learned(p, x), "image")}</Row>}
      </Panel>
    </div>
  );
}

/** How many images lie on a side of a split, which opens them. */
const OfSide = ({ p, side, of, n }: { p: Program; side: Side; of: Ref; n: number }) => <Link to={n ? { page: "home/images", by: "image", find: sideFilter(p, side, of) } : undefined}>{count(n)}</Link>;

/** One validation image as the run read it after some of its epochs: it finds more as it learns. */
function AtEpoch({ p, run, epoch, id, s }: { p: Program; run: Run; epoch: number; id: string; s: Subject }) {
  const image = imageOf(p, id);
  const c = index(p).capture.get(whereOf(id)[0]);
  if (!image || !c) return null;
  const score = run.curve[epoch - 1] ?? 0;
  const all = shapesOn(p, c, image, s).labels;
  const found = all.filter((x, i) => noise(seedOf(x.id), i) < score);
  const real = wholeValue(p, c, image, s, null);
  const read = noise(seedOf(id), 3) < score ? real : Math.max(0, real + (epoch % 2 ? 1 : -1));
  const whole = !finds(run.task);
  return (
    <figure>
      <Picture id={id} wide={520} subject={s.id}>{!whole && <>{found.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line="prediction" px={sizeOf(p, id)[0] / 320} />)}</>}</Picture>
      <figcaption className="epoch-cap"><b>{`Epoch ${epoch}`}</b><span>{whole ? `Predicted ${s.values[read]?.name ?? ""}, labeled ${s.values[real]?.name ?? ""}` : `${found.length} of ${all.length} predicted`}</span></figcaption>
    </figure>
  );
}

/** The page of one training run or sweep: its parameters, its scores and its model. */
export function Run_() {
  const { p, here, states } = useAll();
  const w = p.sweeps.find((x) => x.id === here.of);
  const r = index(p).run.get(here.of as string) as Run;
  useHand(w ? ref("sweep", w.id) : ref("run", r.id));
  if (w) {
    const top = [...w.trials].sort((a, b) => b.score - a.score)[0];
    return (
      <div className="two">
        <div className="col"><Head states={states}><span className="soft">{subjectName(p, w.subject)}</span></Head>{w.trials.length > 0 ? <Sized className="plot-in tall">{(a, b) => <Trials w={a} h={b} sweep={w} />}</Sized> : <div className="none-yet">First one running</div>}</div>
        <Panel of={ref("sweep", w.id)} title={w.over}>
          {top && <Big n={`${top.value.toLocaleString("en-US", { maximumFractionDigits: 5 })}${w.unit ? ` ${w.unit}` : ""}`}>{`best${isSweeping(w) ? " so far" : ""}, ${top.score.toFixed(2)}`}</Big>}
          {top && !isSweeping(w) && Number(nowOf(choicesFor(p, w.subject), idOf(w))) !== top.value && <button type="button" className="chip" data-to="training/new" onClick={() => { choose(w.subject, idOf(w), String(top.value)); go({ page: "training/new", of: w.trait }); }}>{`Use ${w.over.toLowerCase()} ${top.value.toLocaleString("en-US", { maximumFractionDigits: 5 })}`}</button>}
          {[...w.trials].sort((a, b) => b.score - a.score).map((t) => <div key={t.value} className="run-row"><span>{t.value.toLocaleString("en-US", { maximumFractionDigits: 5 })}</span><i>{t.score.toFixed(2)}</i><Bar share={t.score} /></div>)}
        </Panel>
      </div>
    );
  }
  const s = index(p).subject.get(r.subject) as Subject;
  const sides = sidesOf(p, learnsOf(r));
  const m = index(p).model.get(r.model ?? "");
  const turns = (id: string) => { const n = noise(seedOf(id), 3); return +(!finds(r.task) && n > (r.curve[0] ?? 0) && n < (r.curve[r.best - 1] ?? 0)); };
  const val = [...sides].filter(([id, side]) => side === "Validation" && shapesOn(p, index(p).capture.get(whereOf(id)[0]) as never, imageOf(p, id) as never, s).labels.length >= (!finds(r.task) ? 0 : 3)).map(([id]) => id).sort((a, b) => turns(b) - turns(a))[0];
  const last = Math.max(1, r.curve.length);
  const epochs = [...new Set([1, Math.max(1, Math.round(Math.min(r.best || last, last) / 6)), Math.min(r.best || last, last)])];
  return (
    <div className="two">
      <div className="col">
        <Head states={states}><span className="soft">{subjectName(p, r.subject)}</span></Head>
        <Needs all={ofThing(states, ref("page", "split"))} />
        {r.curve.length > 0 && <p className="soft note-in">{`${upper(MEASURE[r.task])} on the validation images, by epoch`}</p>}
        {r.curve.length > 0 && <Sized className="plot-in tall">{(a, b) => <Curve w={a} h={b} run={r} />}</Sized>}
        {val && r.curve.length > 0 && <div className="epochs">{epochs.map((e) => <AtEpoch key={e} p={p} run={r} epoch={e} id={val} s={s} />)}</div>}
        {!r.curve.length && <div className="none-yet">{isGoing(r) ? "First epoch running" : "Stopped before the first epoch"}</div>}
      </div>
      <Panel of={ref("run", r.id)} title={m ? <Name of={ref("model", m.id)} /> : isGoing(r) ? "Running" : "No model"}>
        {r.state === "running" && <Big n={sayMinutes(((r.epochs - r.epoch) * r.minutes) / r.epochs)}>or less to go</Big>}
        <Row name="Plants">{(() => { const n = new Set([...sidesOf(p, learnsOf(r)).keys()].flatMap((id) => { const c = index(p).capture.get(whereOf(id)[0]); return c ? imageAt(p, c, whereOf(id)[1]).plants : []; })).size; return n ? <Link to={{ page: "home/orchards", by: "plant" }}>{count(n)}</Link> : null; })()}</Row>
        {m && m.state === "here" && <div className="acts-in">{!m.inUse && <Command name="Use this model" on={ref("model", m.id)} />}<Command name="Run inference" on={ref("model", m.id)} /></div>}
        {r.score > 0 && <Row name="Best score">{`${r.score.toFixed(2)} ${MEASURE[r.task]}, epoch ${r.best}`}</Row>}<Row name="Trait"><TraitOf id={r.trait} /></Row><Row name="By"><Who id={r.by} />{`, ${day(r.on)}`}</Row><Row name={isGoing(r) ? "Running for" : "Time"}>{sayMinutes((r.minutes * r.epoch) / r.epochs)}</Row>
        <Section name="Split"><SideBar sides={countSides(sides)} />{SIDES.map((x) => <div key={x} className="run-row"><span><i className="dot1" style={{ background: SIDE_HUES[x] }} />{x}</span><OfSide p={p} side={x} of={ref("run", r.id)} n={countSides(sides)[x]} /></div>)}</Section>
        <Section name="Parameters">{choicesFor(p, r.subject, r).filter((c) => (c.main || isChanged(c)) && c.id !== "split").map((c) => <Row key={c.id} name={c.name}><span className="two-line"><b>{c.value}</b><i>{c.set ? `Set by ${personName(p, c.set.by)}, ${day(c.set.on)}, was ${c.was}` : c.why}</i></span></Row>)}</Section>
      </Panel>
    </div>
  );
}

/** What lies on each side of a split: its images, plants and accessions, and how many of each value. */
function sidesTold(p: Program, s: Subject, learns: Learns) {
  return once(p, `sides told/${s.id}/${JSON.stringify(learns)}`, () => {
    const told = Object.fromEntries(SIDES.map((x) => [x, { images: 0, plants: new Set<string>(), accessions: new Set<string>(), by: s.values.map(() => 0) }])) as Record<Side, { images: number; plants: Set<string>; accessions: Set<string>; by: number[]}>;
    for (const [id, side] of sidesOf(p, learns)) {
      const image = imageOf(p, id);
      const c = index(p).capture.get(whereOf(id)[0]);
      if (!image || !c) continue;
      const t = told[side];
      t.images += 1;
      for (const x of image.plants) { t.plants.add(x); const a = index(p).plant.get(x)?.accession; if (a) t.accessions.add(a); }
      toldOn(p, c, image, s).by.forEach((n, i) => { t.by[i] += n; });
    }
    return told;
  });
}

/** A choice's reason in one short clause, and under it, each on a line of its own, the data its value comes from and who set it and when. */
export function Reason({ c, children }: { c: Choice; children?: ReactNode }) {
  const { p } = useAll();
  return (
    <span className="why">
      <span>{c.why}{children}</span>
      {c.from && <span className="source">{"From "}{typeof c.from === "string" ? c.from : <Name of={c.from} />}</span>}
      {c.set && <span className="source">{`Set by ${personName(p, c.set.by)}, ${day(c.set.on)}`}</span>}
    </span>
  );
}
/** A parameter's value, which opens the other ways it can go, and a number typed where it is one; `pick` sets a value, or takes the suggestion again with null. */
export function Choose({ c, pick }: { c: Choice; pick: (id: string, value: string | null) => void }) {
  const { here } = useAll();
  const [typed, setTyped] = useState("");
  const value = <>{c.value}</>;
  if (!c.ways.some((x) => x.id !== c.now) && c.unit === undefined) return <span className="val">{value}</span>;
  const held = c.now.split(",").filter(Boolean);
  const number = numberIn(typed);
  return (
    <Menu label={c.name} className="val" face={<>{value}<ChevronDown className="i" /></>} key={here.of}>
      {(close) => (
        <>
          {c.ways.map((x) => { const on = c.many ? held.includes(x.id) : x.id === c.now; return <MenuItem key={x.id} name={x.name} note={x.note} why={on ? null : x.why} checked={on} onPick={() => { if (!c.many) { close(); pick(c.id, x.id); return; } pick(c.id, c.ways.map((y) => y.id).filter((y) => (y === x.id ? !on : held.includes(y))).join()); }} />; })}
          {c.unit !== undefined && <label className="menu-type"><input className="menu-field" aria-label={`${c.name}, another`} placeholder="Another" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && number !== null) { e.stopPropagation(); close(); setTyped(""); pick(c.id, String(number)); } }} />{c.unit && <i>{c.unit}</i>}</label>}
        </>
      )}
    </Menu>
  );
}


/** What a page says of one parameter beside its value, the same in every version: its name, a word beside its reason, and lines under it. */
export interface Told { name?: ReactNode; tag?: ReactNode; below?: ReactNode }
/** A page's parameters, met as the version in use says. 2: every field, with its suggestion and reason. 3: the main ones and those changed or refused, the rest under All parameters. 4: two or three options for each, with what each costs and gains. 5: the one proposed, with its reason, to approve or to return with a note. Where 4 or 5 is asked for and the agent is not set up, they are met as in 3, and one line says why. Only the value differs; `told` gives what the page says of a parameter in every version. `cost` says what an option costs, where its page can work that out, and `costFrom` where those costs come from. */
export function Params({ choices, pick, told, cost, costFrom }: { choices: Choice[]; pick: (id: string, value: string | null) => void; told: (c: Choice) => Told; cost: (c: Choice, value: string) => string | null; costFrom: string }) {
  const { p, here } = useAll();
  const answered = useAnswered();
  const v = versionOf(here.version, p.agentReady);
  const open = here.at === "all";
  const shown = choices.filter((c) => v === 2 || c.main || open || isChanged(c) || c.bad);
  return (
    <>
      {v !== here.version && <p className="soft note-in">Agent is not set up on this computer</p>}
      <ul className="choices">
        {shown.map((c) => {
          const t = told(c);
          const options = [c.ways.find((x) => x.id === c.given), ...c.ways.filter((x) => x.id !== c.given && !x.why)].filter((x): x is NonNullable<typeof x> => !!x).slice(0, 3);
          const offered = v === 4 && !c.many && options.length > 1;
          const said = answered[answerKey(here.page, here.of, c.id)];
          return (
            <li key={c.id} className={`choice ${offered ? "offered" : v === 5 ? "proposed" : ""}`} data-choice={c.id}>
              <span className="what">{t.name ?? c.name}</span>
              {offered ? (
                <span className="options">{options.map((x) => (
                  <button type="button" key={x.id} className={`option ${x.id === c.now ? "on" : ""}`} aria-pressed={x.id === c.now} onClick={() => pick(c.id, x.id === c.given ? null : x.id)}>
                    <b>{x.name}</b>{x.id === c.given && <span className="soft">Suggested</span>}
                    {x.note && <span className="soft">{x.note}</span>}
                    {cost(c, x.id) && <span className="soft">{cost(c, x.id)}</span>}
                  </button>
                ))}</span>
              ) : v === 5 ? <span className="val">{c.value}</span> : <Choose c={c} pick={pick} />}
              <Reason c={c}>{t.tag}</Reason>
              {v === 5 && <span className="pair">{said?.note ? <span className="soft">{`Returned: ${said.note}`}</span> : <><Command name="Approve" on={ref("page", `param:${c.id}`)} look="small" /><Command name="Return" on={ref("page", `param:${c.id}`)} look="small" /></>}</span>}
              {t.below}
            </li>
          );
        })}
      </ul>
      {v === 4 && shown.some((c) => c.ways.some((x) => cost(c, x.id))) && <p className="soft note-in">{costFrom}</p>}
    </>
  );
}

/** Labels of the subject that are partly boxes and partly polygons: the two ways to train on them, the one offered first, and the polygons proposed inside boxes while they wait for review. */
function Mixed({ p, t, states }: { p: Program; t: Trait; states: State[] }) {
  const both = ofThing(states, ref("page", "mixed"));
  const waits = states.find((x) => x.key === "Proposal/many" && x.on?.kind === "proposals");
  if (!both.length) return null;
  const first = wayFor(p, t);
  const { boxes } = boxesAndPolygons(p, t.subject ?? "");
  const other = first === "Make polygons" ? "Use boxes" : "Make polygons";
  return (
    <div className="needs mixed">
      {both.map((x) => <Says key={x.key} s={x} bare />)}
      {waits ? <div className="pair"><Says s={waits} bare /><Command name="Review" on={waits.on} /><Command name="Accept all" on={waits.on} look="main" /></div> : <div className="pair">{([first, other] as const).map((x, i) => <Command key={x} name={x} look={i ? "chip" : "main"}>{x === "Make polygons" ? <>{x}<i className="count">{count(boxes)}</i></> : undefined}</Command>)}</div>}
    </div>
  );
}

/** The page that starts a training run: the trait, its parameters with their reasons, and how the images split. */
export function NewRun() {
  const { p, here, states } = useAll();
  const t = taught(p, here.of);
  useHand(t ? ref("trait", t.id) : null);
  const s = t && index(p).subject.get(t.subject ?? "");
  if (!t || !s) return <Empty states={[]} next={stepToModel(p)}><div><h1>No trait is measured with a model</h1></div></Empty>;
  const some = trainable(p).length ? trainable(p) : [s];
  const heading = <div className="head-row"><h1><Name of={ref("trait", t.id)} /></h1>{some.length > 1 && <span className="soft">Subject</span>}{some.length > 1 && <Menu label="Subject" className="chip" face={<>{nameOf(p, ref("subject", s.id))}<ChevronDown className="i" /></>}>{(close) => some.map((x) => <MenuItem key={x.id} name={nameOf(p, ref("subject", x.id))} checked={x === s} onPick={() => { close(); turn({ of: p.traits.find((y) => y.subject === x.id && taught(p, y.id) === y)?.id }); }} />)}</Menu>}</div>;
  const short = states.filter((x) => x.key === "Split/none");
  if (short.length) return <div className="col">{heading}<Empty states={short} /></div>;
  const choices = choicesFor(p, s.id);
  const learns = learnsBy(choices, p);
  const sides = sidesOf(p, learns);
  const told = sidesTold(p, s, learns);
  const open = here.at === "all";
  const whole = !finds(nowOf(choices, "task") as Task);
  const own = p.labelings.filter((l) => l.subject === s.id);
  const picked = own.filter((l) => learns.labelings.includes(l.id));
  const captures = (picked.length ? picked : own).flatMap((l) => index(p).capture.get(l.capture) ?? []);
  const orchards = [...new Set(captures.map((c) => c.orchard))];
  const shown = index(p).orchard.get(here.by && orchards.includes(here.by) ? here.by : orchards[0]);
  const moved = here.find === "moved" ? new Set(p.runs.filter((r) => r.subject === s.id).flatMap((r) => r.moved ?? [])) : undefined;
  const first = [...sides].find(([, side]) => side === "Training")?.[0] ?? imageId(captures[0].id, 0);
  const [W, H] = sizeOf(p, first);
  const tile = Math.max(64, Number(nowOf(choices, "tile")) || 64);
  const pictured = new Set([...sides.keys()].flatMap((id) => { const c = index(p).capture.get(whereOf(id)[0]); return c && c.orchard === shown?.id ? imageAt(p, c, whereOf(id)[1]).plants : []; }));
  const about = (id: string) => ofThing(states, ref("page", id));
  const need = memoryOf(choices);
  const loose = ofPage(states).filter((x) => x.key !== "Parameter/many");
  const inSplit: [ReactNode, (x: Side) => number][] = [["Images", (x) => told[x].images], ["Plants", (x) => told[x].plants.size]];
  if (p.accessions.length) inSplit.push(["Accessions", (x) => told[x].accessions.size]);
  s.values.forEach((y, i) => inSplit.push([<><i className="dot1" style={{ background: y.color }} />{y.name}</>, (x) => told[x].by[i]]));
  return (
    <div className="two even">
      <div className="col">
        {heading}
        <Mixed p={p} t={t} states={states} />
        <Needs all={loose} />
        <Params choices={choices} pick={(id, value) => choose(s.id, id, value)} costFrom="Time and GPU memory as this page works them out from the run's images" cost={(c, value) => { const alt = choices.map((x) => (x.id === c.id ? { ...x, now: value } : x)); return `${sayMinutes(minutesFor(p, alt))}, ${memoryOf(alt).toFixed(1)} GB of the GPU`; }} told={(c) => { const all = about(c.id); const named = all.find((x) => x.key === "Parameter/one"); return {
          name: named ? <Says s={named} plain /> : undefined,
          tag: all.filter((x) => x.key === "Parameter/suggested with its reason").map((x) => <span key={x.key} className="tagged"><Says s={x} plain /></span>),
          below: <>{all.filter((x) => x.key === "Parameter/changed" || x.key === "Parameter/not allowed").map((x) => <div key={x.key} className="needs"><Says s={x} plain={x.key === "Parameter/changed"} />{x.key === "Parameter/not allowed" && c.id === "task" && <Command name="Label" on={ref("trait", t.id)} look="small" />}</div>)}{c.id === "split" && <div className="needs">{all.map((x) => <Says key={x.key} s={x} plain={x.key === "Split/one"} />)}</div>}</>,
        }; }} />
        <div className="told">{ofPage(states).filter((x) => x.key === "Parameter/many").map((x) => <button type="button" key={x.key} className="chip" aria-pressed={open} data-command="All parameters" onClick={() => turn({ at: open ? undefined : "all" })}><Says s={{ ...x, go: undefined }} plain /></button>)}</div>
        <div className="bigs"><Big n={sayMinutes(minutesFor(p, choices))}>or less</Big>{p.system.gpu ? <Big n={`${need.toFixed(1)} GB`}>{`of the GPU, ${freeMemory(p).toFixed(1)} free`}</Big> : <Big n="No GPU">so training will be slow</Big>}</div>
      </div>
      <div className="col panel-col">
        <div className="head-row low"><h3>{`Split ${{ accession: "by accession", plant: "by plant", orchard: "by orchard", area: "by plot" }[nowOf(choices, "split")] ?? ""}`}</h3>{orchards.length > 1 && <div className="chips">{orchards.map((o) => <button type="button" key={o} aria-pressed={o === shown?.id} className={`chip ${o === shown?.id ? "on" : ""}`} onClick={() => turn({ by: o }, true)}>{orchardName(p, o)}</button>)}</div>}</div>
        {shown && <Field orchard={shown} className="large" open="No image in this run" lit={moved} color={(x) => (pictured.has(x.id) && x.state === "alive" ? SIDE_HUES[sideOf(p, s.id, x, learns.by)] : null)} tell={(x) => (pictured.has(x.id) ? sideOf(p, s.id, x, learns.by) : "No image")} onPick={(x) => go({ page: "home/plant", of: x.id })} />}
        <table className="sides"><thead><tr><th />{SIDES.map((x) => <th key={x}><i className="dot1" style={{ background: SIDE_HUES[x] }} />{x}</th>)}</tr></thead>
          <tbody>{inSplit.map(([name, n], i) => <tr key={i}><th>{name}</th>{SIDES.map((x) => <td key={x}>{i === 0 ? <OfSide p={p} side={x} of={ref("subject", s.id)} n={n(x)} /> : count(n(x))}</td>)}</tr>)}</tbody></table>
        <div className="pair-in">
          <figure><Picture id={first} wide={420}>{!whole && W > tile && <rect x={(W - tile) / 2} y={Math.max(0, (H - tile) / 2)} width={tile} height={Math.min(H, tile)} className="tile-edge" style={{ strokeWidth: W / 160 }} />}</Picture><figcaption>The image</figcaption></figure>
          <figure><Crop id={first} at={[W / 2, H / 2]} wide={whole ? Math.min(W, H) : Math.min(W, H, tile)}><Marks p={p} id={first} s={s} /></Crop><figcaption>{whole ? "Tiles and augmentation" : `One tile, of ${Math.ceil(W / tile) * Math.ceil(H / tile)}`}</figcaption></figure>
        </div>
      </div>
    </div>
  );
}

/** The errors on an image, in words. */
const kindsOf = (x: Wrong, whole: boolean): string => [x.missed ? `${x.missed} missed` : "", x.turned ? (whole ? "Wrong" : `${x.turned} wrong`) : ""].filter(Boolean).join(", ") || "No errors";
/** How often two people agreed on a subject, which is as much as can be asked of a model. */
export function peopleAgree(p: Program, subject: string): number | null {
  const pairs = p.labelings.filter((l) => l.subject === subject && l.second);
  const n = pairs.reduce((k, l) => k + (l.second?.images ?? 0), 0);
  return n ? 1 - pairs.reduce((k, l) => k + (l.second?.differ ?? 0), 0) / n : null;
}


/** The models, the one in use first. */
export function Models() {
  const { p, here, states } = useAll();
  const models = useFilter(p, here, MODELS, (w) => MODELS.rows(p, w));
  const rows = needsFirst([...models.shown].sort((a, b) => +b.inUse - +a.inUse || (a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : b.n - a.n)), states, (m) => ref("model", m.id));
  const m = rows.find((x) => x.id === here.of) ?? rows[0];
  useHand(m ? ref("model", m.id) : null);
  if (!m && models.narrows) return <div className="col"><Head states={states} />{models.bar}</div>;
  if (!m) return <Empty states={ofPage(states)} next={trainable(p).length ? undefined : stepToModel(p)} />;
  const s = index(p).subject.get(m.subject) as Subject;
  const worst = m.state === "here" ? wrongOf(p, m).filter((x) => x.seen)[0] : undefined;
  return (
    <div className="two">
      <div className="col">
        <Head states={states} />
        {models.bar}
        {new Set(rows.map((x) => x.task)).size > 1 && <p className="soft note-in">{MIXED}</p>}
        <List<Model> label="Model" tall={52} rows={rows} refOf={(x) => ref("model", x.id)} states={states} hand={m.id} columns={[
          { name: "Trait", get: (x) => <TraitOf id={x.trait} /> }, { name: "Task", get: (x) => upper(x.task) }, { name: "Score", get: (x) => <span className="with-bar" data-tip={MEASURE[x.task]}><Bar share={x.score} /><i>{x.score.toFixed(2)}</i></span> }, { name: "Trained on", n: true, get: (x) => { const r = index(p).run.get(x.run ?? ""); return r ? count(learned(p, r)) : ""; } }, { name: "In use", get: (x) => (x.inUse ? "Yes" : "") }, { name: "Evaluation", get: (x) => <ModelTrust p={p} m={x} /> },
        ]} />
      </div>
      <Panel of={ref("model", m.id)} picture={worst && <Picture id={worst.id} wide={420} subject={s.id}><Both p={p} id={worst.id} s={s} m={m} /></Picture>}>
        {worst && <p className="means">{`Highest error: ${kindsOf(worst, !finds(m.task)).toLowerCase()}`}</p>}
        <Row name="Score">{`${m.score.toFixed(2)} ${MEASURE[m.task]}, on validation images`}</Row><Row name="Model architecture">{m.architecture}</Row><Row name="Created">{day(m.on)}</Row><Row name="In use">{m.inUse ? "Yes" : "No"}</Row>{neverSaw(p, m.id).length > 0 && <Row name="Not trained on">{neverSaw(p, m.id).join(", ")}</Row>}
      </Panel>
    </div>
  );
}
/** Whether what a model measures can be trusted, by the last evaluation of a method with it. */
export function ModelTrust({ p, m }: { p: Program; m: Model }) {
  const e = p.evaluations.filter((x) => index(p).method.get(x.method)?.model === m.id).sort((a, b) => b.year - a.year || (a.on < b.on ? 1 : -1))[0];
  if (!e) return <span className="soft">{m.record ? "Not evaluated" : ""}</span>;
  const { validated } = judged(p, e);
  return <Link to={{ page: "results/evaluation", of: e.id }} className={validated ? "good" : "warn"} say={MEANS.Validated}>{`${validated ? "Validated" : "Not validated"} for ${coversOf(p, e)}`}</Link>;
}
/** A model's predictions over the labels on one image, each prediction at a confidence of `least` or more. */
export const Both = ({ p, id, s, m, least = 0 }: { p: Program; id: string; s: Subject; m: Model; least?: number }) => {
  const image = imageOf(p, id);
  const c = index(p).capture.get(whereOf(id)[0]);
  if (!image || !c || !finds(m.task)) return null;
  const on = shapesOn(p, c, image, s);
  const px = sizeOf(p, id)[0] / 320;
  const found = foundBy(p, c, image, s, m).filter((x) => (x.sure ?? 1) >= least);
  return <>{on.labels.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line="label" px={px} />)}{found.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line="prediction" px={px} />)}</>;
};

/** The errors of a model by kind, as a person holds the page to one of them. */
const ERRORS = [{ id: "all", name: "All errors", is: () => true }, { id: "missed", name: "Missed", is: (x: Wrong) => x.missed > 0 }, { id: "wrong", name: "Wrong", is: (x: Wrong) => x.turned > 0 }];

/** The page of one model: its scores, its errors and where it is used. */
export function Model_() {
  const { p, here, states } = useAll();
  const m = index(p).model.get(here.of as string) as Model;
  useHand(ref("model", m.id));
  const s = index(p).subject.get(m.subject) as Subject;
  const whole = !finds(m.task);
  const all = m.state === "here" ? wrongOf(p, m) : [];
  const held = all.filter((x) => x.seen && x.missed + x.turned > 0);
  const agree = peopleAgree(p, m.subject);
  const r = index(p).run.get(m.run ?? "");
  const share = (key: (x: Wrong) => string) => { const n = new Map<string, number>(); for (const x of held) n.set(key(x), (n.get(key(x)) ?? 0) + x.missed + x.turned); return [...n].sort((a, b) => b[1] - a[1]); };
  const errors = held.reduce((n, x) => n + x.missed + x.turned, 0);
  const orchardOf = (x: Wrong) => index(p).capture.get(whereOf(x.id)[0])?.orchard ?? "";
  const dayOf = (x: Wrong) => index(p).capture.get(whereOf(x.id)[0])?.day ?? "";
  const groups: [string, string, number][] = [...(new Set(held.map(orchardOf)).size > 1 ? share(orchardOf).map(([id, n]): [string, string, number] => [id, orchardName(p, id), n]) : []), ...(new Set(held.map(dayOf)).size > 1 ? share(dayOf).slice(0, 4).map(([on, n]): [string, string, number] => [on, day(on), n]) : [])];
  const every = here.at === "errors";
  const keyed = m.task === "keypoints" && !!s.points?.length && r ? [...sidesOf(p, learnsOf(r))].filter(([, side]) => side === "Validation").slice(0, 24).map(([id]) => { const c = index(p).capture.get(whereOf(id)[0])!; const image = imageOf(p, id)!; const off = keypointsOff(p, c, image, s, m); return { id, mm: off.px / scaleOf(image, c), n: off.n }; }).filter((x) => x.n).sort((a, b) => b.mm - a.mm) : [];
  const keyedMean = keyed.length ? keyed.reduce((k, x) => k + x.mm * x.n, 0) / keyed.reduce((k, x) => k + x.n, 0) : 0;
  const [kind, where] = (here.by ?? "all/").split("/");
  const kinds = ERRORS.filter((x) => x.id === "all" || held.some(x.is));
  const shown = held.filter((x) => (ERRORS.find((y) => y.id === kind) ?? ERRORS[0]).is(x) && (!where || orchardOf(x) === where || dayOf(x) === where)).slice(0, every ? 60 : 6);
  const card = (x: Wrong) => <figure key={x.id} data-wrong={x.missed + x.turned} data-side={x.side} className={here.find === x.id ? "on" : ""} onClick={() => turn({ find: here.find === x.id ? undefined : x.id }, true)}><Picture id={x.id} wide={460} subject={s.id}><Both p={p} id={x.id} s={s} m={m} /></Picture><figcaption><Shot id={x.id} /><span className="warn">{kindsOf(x, whole)}</span></figcaption></figure>;
  const sides = SIDES.filter((x) => all.some((y) => y.side === x));
  return (
    <div className="two">
      <div className="col">
        <Head states={states}><span className="soft">{subjectName(p, m.subject)}</span></Head>
        {held.length > 0 ? (
          <>
            <div className="head-row low"><h3>{every ? `${several(held.length, "image")} with an error` : "Highest errors"}</h3></div>
            {every && <div className="chips wrap">{kinds.length > 2 && kinds.map((x) => <button type="button" key={x.id} aria-pressed={x.id === kind} className={`chip ${x.id === kind ? "on" : ""}`} onClick={() => turn({ by: `${x.id}/${where}` }, true)}>{x.name}</button>)}{groups.map(([id, name]) => <button type="button" key={id} aria-pressed={id === where} className={`chip ${id === where ? "on" : ""}`} onClick={() => turn({ by: `${kind}/${id === where ? "" : id}` }, true)}>{name}</button>)}</div>}
            <div className={every ? "worst every" : "worst"}>{shown.map(card)}</div>
          </>
        ) : <div className="none-yet">{m.state !== "here" ? "File not found: it was moved or deleted" : all.length ? "No errors on the validation images" : "No labeled images to evaluate it on"}</div>}
      </div>
      <Panel of={ref("model", m.id)} title={<TraitOf id={m.trait} />}>
        {here.find && <div className="acts-in"><Command name="Find similar" on={ref("image", here.find)} /></div>}
        <div className="told col-told">{ofThing(states, ref("page", "data")).map((x) => <Says key={x.fills.name as string} s={x} plain />)}</div>
        {all.length > 0 && <Section name="Evaluated on">{sides.map((x) => { const own = all.filter((y) => y.side === x); return x === "Holdout" && !isJudged(p, m.id) ? <div key={x} className="run-row"><span>{x}</span><i className="faint">Not evaluated</i></div> : <div key={x} className="run-row"><span>{x}</span><i>{rightOn(own).toFixed(2)}</i><Bar share={rightOn(own)} tone={SIDE_HUES[x]} /></div>; })}{agree !== null && <div className="run-row"><span>Two people</span><i>{agree.toFixed(2)}</i><Bar share={agree} tone="#a3a3a0" /></div>}</Section>}
        {groups.length > 0 && <Section name={`Where its ${count(errors)} errors are`}>{groups.map(([id, name, n]) => <div key={id} className="run-row"><button type="button" className="link" data-to="training/model" onClick={() => turn({ at: "errors", by: `all/${id}` })}>{name}</button><i>{count(n)}</i><Bar share={n / errors} /></div>)}</Section>}
        {keyed.length > 0 && <Row name="Keypoints off">{`${keyedMean.toFixed(1)} mm on average, ${count(keyed.reduce((k, x) => k + x.n, 0))} keypoints on validation images`}</Row>}
        {keyed.length > 0 && <Section name="Keypoints furthest off">{keyed.slice(0, 3).map((x) => <figure key={x.id}><Picture id={x.id} wide={320} subject={s.id} /><figcaption><Shot id={x.id} /><span>{`${x.mm.toFixed(1)} mm off`}</span></figcaption></figure>)}</Section>}
        <Row name="Evaluation"><ModelTrust p={p} m={m} /></Row><Row name="Task">{upper(m.task)}</Row><Row name="Score">{`${m.score.toFixed(2)} ${MEASURE[m.task]}, on validation images`}</Row><Row name="Model architecture">{m.architecture}</Row>{(() => { const used = methodNow(p, m.trait); return used?.threshold != null ? <Row name="Confidence threshold">{`${used.threshold.toFixed(2)}, `}<Name of={ref("method", used.id)} /></Row> : null; })()}<Row name="Trained on">{r ? `${several(learned(p, r), "image")} of ${several(r.labelings.length, "capture")}` : null}</Row>
      </Panel>
    </div>
  );
}
