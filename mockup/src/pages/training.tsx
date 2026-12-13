import { ChevronDown } from "lucide-react";
import { type ReactNode, useMemo } from "react";

import { go, turn } from "../app/store";
import { Curve, Trials } from "../draw/charts";
import { Field, Key, SIDE_HUES } from "../draw/Field";
import { Mark, Picture, colorOf, sizeOf } from "../draw/Picture";
import {
  choicesFor, countSides, day, foundOn, freeMemory, imageAt, imageId, imageOf, index, type Labeling, labelsIn, type Model, nameOf, noise, once, orchardName, type Program, ref, type Run, seedOf, seenOn, shapesOn, type Side, SIDES, sideOf, sidesOf, standingOf, type Subject, subjectName, type Sweep, trainable, USUAL, whereOf, wholeValue,
} from "../program";
import { neverSaw, ofPage, ofThing, taught, stepToModel } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Bar, Big, Head, List, needsFirst, Panel, Row, Sized, useHand } from "../ui/parts";
import { Link, Name, Needs, Says, Shot, Who } from "../ui/said";
import { count } from "../words";
import { Crop, Empty, Marks, Section, useAll } from "./kit";
import { coversOf } from "./traits";

/** The time a run takes as a person reads it. */
export const sayMinutes = (n: number): string => (n < 60 ? `${Math.round(n)} min` : `${(n / 60).toFixed(1)} h`);
const labelingsOf = (p: Program, ids: string[]): Labeling[] => ids.flatMap((id) => p.labelings.find((l) => l.id === id) ?? []);
export const SideBar = ({ sides }: { sides: Record<Side, number> }) => {
  const all = SIDES.reduce((n, s) => n + sides[s], 0) || 1;
  return <span className="side-bar">{SIDES.map((s) => <i key={s} style={{ width: `${(sides[s] / all) * 100}%`, background: SIDE_HUES[s]}} />)}</span>;
};

type Tried = Run | Sweep;
const isSweep = (x: Tried): x is Sweep => "trials" in x;
const refFor = (x: Tried) => ref(isSweep(x) ? "sweep" : "run", x.id);
const isGoing = (r: Run): boolean => r.state === "running" || r.state === "stopping";
const bestOf = (x: Tried): number => (isSweep(x) ? Math.max(...x.trials.map((t) => t.score)) : x.score);

export function Runs() {
  const { p, here, states } = useAll();
  const rows = useMemo(() => needsFirst([...p.runs, ...p.sweeps].sort((a, b) => ((isSweep(b) ? 0 : +(b.state === "running")) - (isSweep(a) ? 0 : +(a.state === "running")) || (a.on < b.on ? 1 : -1))), states, refFor), [p, states]);
  const x = rows.find((r) => r.id === here.of) ?? rows[0];
  useHand(x ? refFor(x) : null);
  if (!x) return <Empty states={ofPage(states).filter((s) => s.key === "Training run/none")} next={trainable(p).length ? undefined : stepToModel(p)}>{ofPage(states).filter((s) => s.key !== "Training run/none").map((s) => <p key={s.key}><Says s={s} plain /></p>)}</Empty>;
  return (
    <div className="two">
      <div className="col">
        <Head states={states} />
        <List<Tried> label="Run" rows={rows} refOf={refFor} states={states} hand={x.id} columns={[
          { name: "Trait", get: (r) => <Name of={ref("trait", r.trait)} /> }, { name: "Score", get: (r) => (!isSweep(r) && !r.curve.length ? "" : <span className="with-bar"><Bar share={bestOf(r)} /><i>{bestOf(r).toFixed(2)}</i></span>) },
          { name: "Took", n: true, get: (r) => (isSweep(r) ? `${r.trials.length} runs` : sayMinutes((r.minutes * r.epoch) / r.epochs)) }, { name: "By", get: (r) => <Who id={r.by} /> }, { name: "Day", get: (r) => day(r.on) },
        ]} />
      </div>
      <Panel of={refFor(x)} picture={<Sized className="plot-in">{(w, h) => (isSweep(x) ? <Trials w={w} h={h} sweep={x} /> : <Curve w={w} h={h} run={x} />)}</Sized>}>
        {!isSweep(x) && x.state === "running" && <Row name="Time left">{sayMinutes(((x.epochs - x.epoch) * x.minutes) / x.epochs)}</Row>}
        {isSweep(x) && <Row name="Tried">{`${x.over}, ${x.trials.length} values`}</Row>}
        {!isSweep(x) && <Row name="Learns from">{`${count([...sidesOf(p, labelingsOf(p, x.labelings)).values()].filter((s) => s === "Train").length)} images`}</Row>}
      </Panel>
    </div>
  );
}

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
  const whole = s.drawn === "whole image";
  return (
    <figure>
      <Picture id={id} wide={520} subject={s.id}>{!whole && <>{found.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line="label" px={sizeOf(p, id)[0] / 320} />)}</>}</Picture>
      <figcaption><b>{`Epoch ${epoch}`}</b><span>{whole ? `Read as ${s.values[read]?.name ?? s.values[real]?.name}` : `${found.length} of ${all.length} found`}</span></figcaption>
    </figure>
  );
}

export function Run_() {
  const { p, here, states } = useAll();
  const w = p.sweeps.find((x) => x.id === here.of);
  const r = index(p).run.get(here.of as string) as Run;
  useHand(w ? ref("sweep", w.id) : ref("run", r.id));
  if (w) {
    const top = w.trials.reduce((a, b) => (b.score > a.score ? b : a));
    return (
      <div className="two">
        <div className="col"><Head states={states}><span className="soft">{subjectName(p, w.subject)}</span></Head><Sized className="plot-in tall">{(a, b) => <Trials w={a} h={b} sweep={w} />}</Sized></div>
        <Panel of={ref("sweep", w.id)} title={w.over}>
          <Big n={`${top.value.toLocaleString("en-US", { maximumFractionDigits: 5 })}${w.unit ? ` ${w.unit}` : ""}`}>{`best, ${top.score.toFixed(2)}`}</Big>
          {[...w.trials].sort((a, b) => b.score - a.score).map((t) => <div key={t.value} className="run-row"><span>{t.value.toLocaleString("en-US", { maximumFractionDigits: 5 })}</span><i>{t.score.toFixed(2)}</i><Bar share={t.score} /></div>)}
        </Panel>
      </div>
    );
  }
  const s = index(p).subject.get(r.subject) as Subject;
  const sides = sidesOf(p, labelingsOf(p, r.labelings));
  const turns = (id: string) => { const n = noise(seedOf(id), 3); return +(s.drawn === "whole image" && n > (r.curve[0] ?? 0) && n < (r.curve[r.best - 1] ?? 0)); };
  const val = [...sides].filter(([id, side]) => side === "Val" && shapesOn(p, index(p).capture.get(whereOf(id)[0]) as never, imageOf(p, id) as never, s).labels.length >= (s.drawn === "whole image" ? 0 : 3)).map(([id]) => id).sort((a, b) => turns(b) - turns(a))[0];
  const last = Math.max(1, r.curve.length);
  const epochs = [...new Set([1, Math.max(1, Math.round(Math.min(r.best || last, last) / 6)), Math.min(r.best || last, last)])];
  return (
    <div className="two">
      <div className="col">
        <Head states={states}><span className="soft">{subjectName(p, r.subject)}</span></Head>
        <Needs all={ofThing(states, ref("page", "split"))} />
        {r.curve.length > 0 && <Sized className="plot-in tall">{(a, b) => <Curve w={a} h={b} run={r} />}</Sized>}
        {val && r.curve.length > 0 && <div className="epochs">{epochs.map((e) => <AtEpoch key={e} p={p} run={r} epoch={e} id={val} s={s} />)}</div>}
        {!r.curve.length && <div className="none-yet">It stopped before its first epoch</div>}
      </div>
      <Panel of={ref("run", r.id)} title={r.model ? <Name of={ref("model", r.model)} /> : isGoing(r) ? "Its model comes when it ends" : "It made no model"}>
        {r.state === "running" && <Big n={sayMinutes(((r.epochs - r.epoch) * r.minutes) / r.epochs)}>left</Big>}
        <Row name="Trait"><Name of={ref("trait", r.trait)} /></Row><Row name="By"><Who id={r.by} />{`, ${day(r.on)}`}</Row><Row name={isGoing(r) ? "So far" : "Took"}>{sayMinutes((r.minutes * r.epoch) / r.epochs)}</Row>
        <Section name="Split"><SideBar sides={countSides(sides)} /><Key all={SIDES.map((x) => [x, SIDE_HUES[x], countSides(sides)[x]])} /></Section>
        <Section name="Parameters">{choicesFor(p, r.subject, r).filter((c) => c.main).map((c) => <Row key={c.id} name={c.name}>{c.value}</Row>)}</Section>
      </Panel>
    </div>
  );
}

/** What lies on each side of a split: its images, plants and accessions, and how many of each value. */
function sidesTold(p: Program, s: Subject) {
  return once(p, `sides told/${s.id}`, () => {
    const own = p.labelings.filter((l) => l.subject === s.id);
    const told = Object.fromEntries(SIDES.map((x) => [x, { images: 0, plants: new Set<string>(), accessions: new Set<string>(), by: s.values.map(() => 0) }])) as Record<Side, { images: number; plants: Set<string>; accessions: Set<string>; by: number[]}>;
    for (const [id, side] of sidesOf(p, own)) {
      const image = imageOf(p, id);
      const c = index(p).capture.get(whereOf(id)[0]);
      if (!image || !c) continue;
      const t = told[side];
      t.images += 1;
      for (const x of image.plants) { t.plants.add(x); const a = index(p).plant.get(x)?.accession; if (a) t.accessions.add(a); }
      seenOn(p, c, image, s).by.forEach((n, i) => { t.by[i] += n; });
    }
    return told;
  });
}

export function NewRun() {
  const { p, here, states } = useAll();
  const t = taught(p, here.of);
  useHand(t ? ref("trait", t.id) : null);
  const s = t && index(p).subject.get(t.subject ?? "");
  if (!t || !s) return <Empty states={[]} next={stepToModel(p)}><div><h1>No trait is measured with a model</h1></div></Empty>;
  const own = p.labelings.filter((l) => l.subject === s.id);
  const sides = sidesOf(p, own);
  const some = trainable(p).length ? trainable(p) : [s];
  const heading = <div className="head-row"><h1><Name of={ref("trait", t.id)} /></h1>{some.length > 1 && <Menu label="Subject" className="chip" face={<>{nameOf(p, ref("subject", s.id))}<ChevronDown className="i" /></>}>{(close) => some.map((x) => <MenuItem key={x.id} name={nameOf(p, ref("subject", x.id))} checked={x === s} onPick={() => { close(); turn({ of: p.traits.find((y) => y.subject === x.id && taught(p, y.id) === y)?.id }); }} />)}</Menu>}</div>;
  const short = states.filter((x) => x.key === "Split/none");
  if (short.length) return <div className="col">{heading}<Empty states={short} /></div>;
  const told = sidesTold(p, s);
  const choices = choicesFor(p, s.id);
  const open = here.at === "all";
  const captures = own.flatMap((l) => index(p).capture.get(l.capture) ?? []);
  const orchards = [...new Set(captures.map((c) => c.orchard))];
  const shown = index(p).orchard.get(here.by && orchards.includes(here.by) ? here.by : orchards[0]);
  const moved = here.find === "moved" ? new Set(p.runs.filter((r) => r.subject === s.id).flatMap((r) => r.moved ?? [])) : undefined;
  const first = [...sides].find(([, side]) => side === "Train")?.[0] ?? imageId(captures[0].id, 0);
  const [W, H] = sizeOf(p, first);
  const tile = Number.parseInt(choices[0].value, 10);
  const pictured = new Set(captures.filter((c) => c.orchard === shown?.id).flatMap((c) => c.plants));
  const about = (id: string) => ofThing(states, ref("page", id));
  const minutes = Math.round((countSides(sides).Train * 60 * 0.12) / 10);
  const loose = ofPage(states).filter((x) => x.key !== "Parameter/many");
  const inSplit: [ReactNode, (x: Side) => number][] = [["Images", (x) => told[x].images], ["Plants", (x) => told[x].plants.size]];
  if (p.accessions.length) inSplit.push(["Accessions", (x) => told[x].accessions.size]);
  s.values.forEach((y, i) => inSplit.push([<><i className="dot1" style={{ background: y.color }} />{y.name}</>, (x) => told[x].by[i]]));
  return (
    <div className="two even">
      <div className="col">
        {heading}
        <Needs all={loose} />
        <ul className="choices">
          <li className="choice">
            <span className="what">Split</span><span className="val">{about("split").filter((x) => x.key === "Split/one").map((x) => <Says key={x.key} s={x} plain />)}</span><span className="why">Every plant of an accession on one side</span>
            <Needs all={about("split").filter((x) => x.key !== "Split/one")} />
          </li>
          {choices.filter((c) => c.main || open).map((c) => { const all = about(c.id); return (
            <li key={c.id} className="choice" data-choice={c.id}>
              <span className="what">{all.some((x) => x.key === "Parameter/one") && c.name === "Tile size" ? all.filter((x) => x.key === "Parameter/one").map((x) => <Says key={x.key} s={x} plain />) : c.name}</span><button type="button" className="val" aria-disabled data-tip={c.name} data-why="Not built yet">{c.value}</button><span className="why">{c.why}{all.filter((x) => x.key === "Parameter/suggested with its reason").map((x) => <span key={x.key} className="tagged"><Says s={x} plain /></span>)}</span>
              {all.filter((x) => x.key === "Parameter/changed" || x.key === "Parameter/not allowed").map((x) => <div key={x.key} className="needs"><Says s={x} plain={x.key === "Parameter/changed"} /></div>)}
            </li>); })}
        </ul>
        <div className="told">{ofPage(states).filter((x) => x.key === "Parameter/many").map((x) => <button type="button" key={x.key} className="chip" aria-pressed={open} data-command="All parameters" onClick={() => turn({ at: open ? undefined : "all" })}><Says s={{ ...x, go: undefined }} plain /></button>)}</div>
        <div className="bigs"><Big n={sayMinutes(minutes)}>to train</Big>{p.system.gpu ? <Big n={`${freeMemory(p).toFixed(1)} GB`}>{`free, needs ${USUAL.memory}`}</Big> : !states.some((x) => x.key === "System/changed") && <Big n="No GPU">on this computer</Big>}</div>
      </div>
      <div className="col panel-col">
        <div className="head-row low"><h3>Where the split lies</h3>{orchards.length > 1 && <div className="chips">{orchards.map((o) => <button type="button" key={o} aria-pressed={o === shown?.id} className={`chip ${o === shown?.id ? "on" : ""}`} onClick={() => turn({ by: o }, true)}>{orchardName(p, o)}</button>)}</div>}</div>
        {shown && <Field orchard={shown} className="large" lit={moved} color={(x) => (pictured.has(x.id) && x.state === "alive" ? SIDE_HUES[sideOf(s.id, x)] : null)} tell={(x) => (pictured.has(x.id) ? sideOf(s.id, x) : "No image")} onPick={(x) => go({ page: "project/plant", of: x.id })} />}
        <table className="sides"><thead><tr><th />{SIDES.map((x) => <th key={x}><i className="dot1" style={{ background: SIDE_HUES[x] }} />{x}</th>)}</tr></thead>
          <tbody>{inSplit.map(([name, n], i) => <tr key={i}><th>{name}</th>{SIDES.map((x) => <td key={x}>{count(n(x))}</td>)}</tr>)}</tbody></table>
        <div className="pair-in">
          <figure><Picture id={first} wide={420}>{s.drawn !== "whole image" && W > tile && <rect x={(W - tile) / 2} y={Math.max(0, (H - tile) / 2)} width={tile} height={Math.min(H, tile)} className="tile-edge" style={{ strokeWidth: W / 160 }} />}</Picture><figcaption>The image</figcaption></figure>
          <figure><Crop id={first} at={[W / 2, H / 2]} wide={s.drawn === "whole image" ? Math.min(W, H) : Math.min(W, H, tile)}><Marks p={p} id={first} s={s} /></Crop><figcaption>{s.drawn === "whole image" ? "As the model gets it" : `One tile, of ${Math.ceil(W / tile) * Math.ceil(H / tile)}`}</figcaption></figure>
        </div>
      </div>
    </div>
  );
}

/** The images people labeled that a model did not learn from, with what it got wrong on each, the worst first. */
interface Wrong { id: string; missed: number; turned: number; n: number; side: Side }
export function wrongOf(p: Program, m: Model): Wrong[] {
  return once(p, `wrong/${m.id}`, () => {
    const s = index(p).subject.get(m.subject) as Subject;
    const own = labelingsOf(p, m.run ? (index(p).run.get(m.run)?.labelings ?? []) : p.labelings.filter((l) => l.subject === m.subject).map((l) => l.id));
    return [...sidesOf(p, own)].flatMap(([id, side]): Wrong[] => {
      const [cid, i] = whereOf(id);
      const c = index(p).capture.get(cid);
      if (!c) return [];
      const image = imageAt(p, c, i);
      const got = foundOn(p, c, image, s, m);
      const n = seenOn(p, c, image, s).n;
      return [{ id, side, n, missed: got.missed, turned: got.turned }];
    }).sort((a, b) => (b.missed + b.turned) / Math.max(1, b.n) - (a.missed + a.turned) / Math.max(1, a.n));
  });
}
const rightOn = (all: Wrong[]): number => { const n = all.reduce((k, x) => k + x.n, 0); return n ? 1 - all.reduce((k, x) => k + x.missed + x.turned, 0) / n : 0; };
const kindsOf = (x: Wrong, whole: boolean): string => [x.missed ? `${x.missed} missed` : "", x.turned ? (whole ? "Read wrong" : `${x.turned} wrong`) : ""].filter(Boolean).join(", ") || "All right";
/** How often two people agreed on a subject, which is as much as can be asked of a model. */
export function peopleAgree(p: Program, subject: string): number | null {
  const pairs = p.labelings.filter((l) => l.subject === subject && l.second);
  const n = pairs.reduce((k, l) => k + (l.second?.images ?? 0), 0);
  return n ? 1 - pairs.reduce((k, l) => k + (l.second?.differ ?? 0), 0) / n : null;
}

const standing = (p: Program, m: Model) => { const t = p.traits.find((x) => x.id === m.trait); const s = t ? standingOf(p, t.id) : null; return s && m.inUse && s.evaluation ? <Link to={{ page: "results/evaluation", of: s.evaluation.id }} className={s.state === "validated" ? "good" : "warn"}>{`${s.state === "validated" ? "Validated" : "Not validated"} for ${coversOf(p, s.evaluation)}`}</Link> : <span className="faint">{m.inUse ? "Not evaluated" : ""}</span>; };

export function Models() {
  const { p, here, states } = useAll();
  const rows = needsFirst([...p.models].sort((a, b) => +b.inUse - +a.inUse || (a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : b.n - a.n)), states, (m) => ref("model", m.id));
  const m = rows.find((x) => x.id === here.of) ?? rows[0];
  useHand(m ? ref("model", m.id) : null);
  if (!m) return <Empty states={ofPage(states)} next={trainable(p).length ? undefined : stepToModel(p)} />;
  const s = index(p).subject.get(m.subject) as Subject;
  const worst = m.state === "here" ? wrongOf(p, m).filter((x) => x.side !== "Train")[0] : undefined;
  const learned = (x: Model) => (x.run ? [...sidesOf(p, labelingsOf(p, index(p).run.get(x.run)?.labelings ?? [])).values()].filter((y) => y === "Train").length : null);
  return (
    <div className="two">
      <div className="col">
        <Head states={states} />
        <List<Model> label="Model" rows={rows} refOf={(x) => ref("model", x.id)} states={states} hand={m.id} columns={[
          { name: "Trait", get: (x) => <Name of={ref("trait", x.trait)} /> }, { name: "Score", get: (x) => <span className="with-bar"><Bar share={x.score} /><i>{x.score.toFixed(2)}</i></span> }, { name: "Learned from", n: true, get: (x) => { const n = learned(x); return n === null ? "" : count(n); } }, { name: "In use", get: (x) => (x.inUse ? "Yes" : "") }, { name: "Evaluation", get: (x) => standing(p, x) },
        ]} />
      </div>
      <Panel of={ref("model", m.id)} picture={worst && <Picture id={worst.id} wide={420} subject={s.id}><Both p={p} id={worst.id} s={s} m={m} /></Picture>}>
        {worst && <p className="means">{`Worst image: ${kindsOf(worst, s.drawn === "whole image").toLowerCase()}`}</p>}
        <Row name="Kind">{m.architecture}</Row><Row name="Made">{day(m.on)}</Row>{neverSaw(p, m.id).length > 0 && <Row name="Never saw">{neverSaw(p, m.id).join(", ")}</Row>}
      </Panel>
    </div>
  );
}
/** What people drew on an image and what a model found there, one over the other. */
export const Both = ({ p, id, s, m }: { p: Program; id: string; s: Subject; m: Model }) => {
  const image = imageOf(p, id);
  const c = index(p).capture.get(whereOf(id)[0]);
  if (!image || !c || s.drawn === "whole image") return null;
  const on = shapesOn(p, c, image, s);
  const px = sizeOf(p, id)[0] / 320;
  const found = on.predictions.find((x) => x.model.id === m.id)?.shapes ?? [];
  return <>{on.labels.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line="label" px={px} />)}{found.map((x) => <Mark key={x.id} x={x} color={colorOf(s, x.value)} line="prediction" px={px} />)}</>;
};

export function Model_() {
  const { p, here, states } = useAll();
  const m = index(p).model.get(here.of as string) as Model;
  useHand(ref("model", m.id));
  const s = index(p).subject.get(m.subject) as Subject;
  const whole = s.drawn === "whole image";
  const all = m.state === "here" ? wrongOf(p, m) : [];
  const held = all.filter((x) => x.side !== "Train" && x.missed + x.turned > 0);
  const agree = peopleAgree(p, m.subject);
  const r = m.run ? index(p).run.get(m.run) : undefined;
  const share = (key: (x: Wrong) => string) => { const n = new Map<string, number>(); for (const x of held) n.set(key(x), (n.get(key(x)) ?? 0) + x.missed + x.turned); return [...n].sort((a, b) => b[1] - a[1]); };
  const errors = held.reduce((n, x) => n + x.missed + x.turned, 0);
  const where = share((x) => index(p).capture.get(whereOf(x.id)[0])?.orchard ?? "");
  const when = share((x) => index(p).capture.get(whereOf(x.id)[0])?.day ?? "");
  const groups: [string, [string, number, ReturnType<typeof ref>][]][] = [["Orchard", where.map(([id, n]) => [orchardName(p, id), n, ref("orchard", id)])], ["Date", when.slice(0, 4).map(([on, n]) => [day(on), n, ref("capture", whereOf(held.find((x) => index(p).capture.get(whereOf(x.id)[0])?.day === on)?.id ?? "")[0])])]];
  return (
    <div className="two">
      <div className="col">
        <Head states={states}><span className="soft">{subjectName(p, m.subject)}</span></Head>
        {held.length > 0 ? (
          <>
            <div className="head-row low"><h3>Worst unseen images</h3>{!whole && <span className="keys"><span><i className="line" />Label</span><span><i className="line dashed" />Found</span></span>}</div>
            <div className="worst">{held.slice(0, 6).map((x) => <figure key={x.id} data-wrong={x.missed + x.turned}><Picture id={x.id} wide={460} subject={s.id}><Both p={p} id={x.id} s={s} m={m} /></Picture><figcaption><Shot id={x.id} /><span className="warn">{kindsOf(x, whole)}</span></figcaption></figure>)}</div>
          </>
        ) : <div className="none-yet">{m.state === "here" ? "No labeled image to judge it on" : "Its file cannot be read, so it cannot be judged"}</div>}
      </div>
      <Panel of={ref("model", m.id)} title={<Name of={ref("trait", m.trait)} />}>
        <div className="told col-told">{ofThing(states, ref("page", "data")).map((x) => <Says key={x.fills.name as string} s={x} plain />)}</div>
        {all.length > 0 && <Section name="Right on">{SIDES.map((x) => { const own = all.filter((y) => y.side === x); return own.length ? <div key={x} className="run-row"><span>{x}</span><i>{`${Math.round(rightOn(own) * 100)}%`}</i><Bar share={rightOn(own)} tone={SIDE_HUES[x]} /></div> : null; })}{agree !== null && <div className="run-row"><span>Two people</span><i>{`${Math.round(agree * 100)}%`}</i><Bar share={agree} tone="#a3a3a0" /></div>}</Section>}
        {errors > 0 && <Section name={`Where its ${count(errors)} errors are`}>{groups.filter(([, x]) => x.length > 1).flatMap(([, x]) => x).map(([name, n, of]) => <div key={`${of.kind}${of.id}`} className="run-row"><Name of={of}>{name}</Name><i>{count(n)}</i><Bar share={n / errors} /></div>)}</Section>}
        <Row name="Kind">{m.architecture}</Row><Row name="Learned from">{r ? `${count([...sidesOf(p, labelingsOf(p, r.labelings)).values()].filter((x) => x === "Train").length)} images, ${count(labelingsOf(p, r.labelings).reduce((n, l) => n + labelsIn(p, l).n, 0))} labels` : null}</Row>
      </Panel>
    </div>
  );
}
