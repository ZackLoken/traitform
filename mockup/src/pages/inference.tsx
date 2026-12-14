/** The pages of inference: the runs, a new run and the predictions. */

import { behind } from "../commands/do";
import { ChevronDown } from "lucide-react";

import { turn } from "../app/store";
import { PREDICTIONS } from "../app/filter";
import { useFilter } from "../ui/Filter";
import { chooseRead } from "../app/work";
import { Picture } from "../draw/Picture";
import { type Capture, choicesFor, day, isChanged, readChoicesFor, finds, foundIn, type Image, imageOf, index, type Inference, learnsBy, learnsOf, type Model, modelName, noise, orchardName, PACE, type Program, ref, seedOf, seenOn, sidesOf, standingOf, type Subject, trainable, whereOf, wholeValue, foundBy, methodNow, toldOn } from "../program";
import { imagesIn, latest, lost, passesIn, ofPage, readerIn, readingNow, stepToModel, latestOf, neverSaw } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Bar, Big, Head, List, needsFirst, Panel, Row, Table, useHand } from "../ui/parts";
import { Link, Name, Says, Shot, Who, TraitOf, Command } from "../ui/said";
import { count, several } from "../words";
import { Empty, Marks, useAll } from "./kit";
import { Both, Choose, Params, sayMinutes, ModelTrust, Reason } from "./training";
import { Trust } from "./traits";

/** The captures an inference run reads. */
export const capturesOf = (p: Program, x: Inference): Capture[] => x.captures.flatMap((id) => index(p).capture.get(id) ?? []);
/** The orchards an inference run reads. */
const orchardsOf = (p: Program, x: Inference): string[] => [...new Set(capturesOf(p, x).map((c) => c.orchard))];
/** An image with what a model found on it, and how much that is. */
export function Found({ p, id, s, m, wide }: { p: Program; id: string; s: Subject; m: Model; wide: number }) {
  const image = imageOf(p, id) as Image;
  const c = index(p).capture.get(whereOf(id)[0]) as Capture;
  const got = foundBy(p, c, image, s, m).length;
  return <figure><Picture id={id} wide={wide} subject={s.id}><Marks p={p} id={id} s={s} model /></Picture><figcaption><Shot id={id} /><span>{!finds(m.task) ? s.values[wholeValue(p, c, image, s, m)]?.name : several(got, "prediction")}</span></figcaption></figure>;
}

/** The inference runs in view, the running ones first. */
export function Inferences() {
  const { p, here, v, states } = useAll();
  const rows = needsFirst(passesIn(p, v).sort((a, b) => (a.on < b.on ? 1 : -1)), states, (x) => ref("inference", x.id)).sort((a, b) => +(b.state === "running") - +(a.state === "running"));
  const x = latest(p, v, here.of);
  useHand(x ? ref("inference", x.id) : null);
  if (!x) return <Empty states={ofPage(states)} next={p.models.length || trainable(p).length ? undefined : stepToModel(p)} />;
  const m = index(p).model.get(x.model) as Model;
  const s = index(p).subject.get(m.subject) as Subject;
  const late = latestOf(p, x, 3);
  return (
    <div className="two">
      <div className="col">
        <Head states={states.filter((y) => y.key !== "Inference run/one")} />
        <List<Inference> label="Inference run" rows={rows} refOf={(y) => ref("inference", y.id)} states={states} hand={x.id} columns={[
          { name: "Orchards", get: (y) => <span className="told">{orchardsOf(p, y).slice(0, 2).map((o) => <Name key={o} of={ref("orchard", o)}>{orchardName(p, o)}</Name>)}</span> }, { name: "Images", get: (y) => <span className="with-bar"><Bar share={y.done / y.of} /><i>{count(y.done)}</i></span> }, { name: "Predictions", n: true, get: (y) => <Link to={{ page: "inference/predictions", of: y.id }}>{count(foundIn(p, y.id).shapes)}</Link> },
        ]} />
      </div>
      <Panel of={ref("inference", x.id)} title={states.filter((y) => y.key === "Inference run/one").map((y) => <Says key={y.key} s={y} plain />)}>
        {x.state === "running" && <Row name="Time left">{sayMinutes((x.of - x.done) / PACE)}</Row>}
        {late.length > 0 && <div className="stack">{late.map((id) => <Found key={id} p={p} id={id} s={s} m={m} wide={420} />)}</div>}
        {!late.length && <p className="soft">{x.done ? "Its images are not found" : "No images completed yet"}</p>}
        {x.state === "completed" && p.traits.filter((t) => methodNow(p, t.id)?.model === m.id && behind(p, ref("trait", t.id)).length).slice(0, 1).map((t) => <div key={t.id} className="acts-in"><Command name="Update results" on={ref("trait", t.id)} /></div>)}
        <Row name="By"><Who id={x.by} /></Row>
      </Panel>
    </div>
  );
}

/** What a model misses and what it finds that is not there, on one image, counting its predictions at a confidence of `least` or more. */
function offOn(p: Program, id: string, s: Subject, m: Model, least: number): { missed: number; extra: number; n: number } {
  const image = imageOf(p, id) as Image;
  const c = index(p).capture.get(whereOf(id)[0]) as Capture;
  const found = foundBy(p, c, image, s, m).filter((x) => (x.sure ?? 1) >= least).length;
  const { n } = toldOn(p, c, image, s);
  return { n, missed: Math.max(0, n - found), extra: Math.max(0, found - n) };
}

/** The page that starts an inference run: the model, the dates it reads, its parameters, and its predictions on three validation images. */
export function NewInference() {
  const { p, here, v, states } = useAll();
  const can = p.models.filter((m) => m.state === "here");
  const m = readerIn(p, here, v);
  useHand(m ? ref("model", m.id) : null);
  if (!m) return <Empty states={states} next={trainable(p).length ? undefined : stepToModel(p)} />;
  const s = index(p).subject.get(m.subject) as Subject;
  const whole = !finds(m.task);
  const { all, captures: taken, fresh: left } = readingNow(p, here, v) as NonNullable<ReturnType<typeof readingNow>>;
  const out = (here.find ?? "").split(",").filter(Boolean);
  const open = all.filter((c) => !lost(p, [c]).length);
  const fresh = taken.reduce((n, c) => n + left(c), 0);
  const r = index(p).run.get(m.run ?? "");
  const method = p.methods.find((x) => x.model === m.id && x.state === "in use") ?? p.methods.find((x) => x.model === m.id);
  const bad = [...p.notes].filter(([id, n]) => n.unreadable && open.some((c) => c.id === whereOf(id)[0])).length;
  const captureOf = (id: string) => index(p).capture.get(whereOf(id)[0]) as Capture;
  const val = [...sidesOf(p, r ? learnsOf(r) : learnsBy(choicesFor(p, s.id)))]
    .filter(([id, side]) => side === "Validation" && !lost(p, [captureOf(id)]).length && (whole || seenOn(p, captureOf(id), imageOf(p, id) as Image, s).n > 3)).map(([id]) => id)
    .sort((a, b) => noise(seedOf(a)) - noise(seedOf(b))).slice(0, 3);
  const choices = readChoicesFor(p, m);
  const threshold = Number(choices.find((c) => c.id === "threshold")?.now ?? 0);
  const off = val.map((id) => offOn(p, id, s, m, threshold));
  const tick = (c: Capture) => turn({ find: (out.includes(c.id) ? out.filter((x) => x !== c.id) : [...out, c.id]).join() || undefined }, true);
  return (
    <div className="two even">
      <div className="col scrolls">
        <header className="head"><div className="head-row">
          <h1>{states.filter((x) => x.title).map((x) => <Says key={x.key} s={x} plain />)}</h1>
          <span className="soft">Model</span><Menu label="Model" className="chip" face={<>{modelName(p, m)}<ChevronDown className="i" /></>}>{(close) => can.map((x) => <MenuItem key={x.id} name={modelName(p, x)} checked={x === m} onPick={() => { close(); turn({ of: x.id }); }} />)}</Menu>
          <TraitOf id={m.trait} /><ModelTrust p={p} m={m} />
        </div>{(() => { const shown = new Set(all.map((c) => orchardName(p, c.orchard))); const unseen = neverSaw(p, m.id).filter((x) => shown.has(x) || !p.orchards.some((o) => orchardName(p, o.id) === x)); return unseen.length > 0 && <div className="facts"><span className="fact warn">{`Not trained on ${unseen.join(", ")}`}</span></div>; })()}</header>
        <div className="short-list" style={{ height: 30 + all.length * 34 }}><Table<Capture> label="Dates" rows={all} keyOf={(c) => c.id} columns={[
          { name: " ", get: (c) => { const can = left(c) > 0 && !lost(p, [c]).length; const on = can && !out.includes(c.id); return can ? <button type="button" role="checkbox" aria-checked={on} aria-label={`Include ${day(c.day)}, ${orchardName(p, c.orchard)}`} className="tick" onClick={(e) => { e.stopPropagation(); tick(c); }}><span className="box" /></button> : null; } },
          { name: "Date", get: (c) => <Name of={ref("capture", c.id)}>{day(c.day)}</Name> }, { name: "Orchard", get: (c) => <Name of={ref("orchard", c.orchard)}>{orchardName(p, c.orchard)}</Name> }, { name: "Completed", get: (c) => <span className="with-bar"><Bar share={(c.count - left(c)) / c.count} /><i>{count(c.count - left(c))}</i></span> },
          { name: "New", n: true, get: (c) => (lost(p, [c]).length ? <span className="warn">Not found</span> : count(left(c))) },
        ]} /></div>
        <Params choices={choices} pick={(id, value) => chooseRead(m.id, id, value)} costFrom="Missed and extra objects on the 3 validation images beside" cost={(c, value) => { if (c.id !== "threshold" || whole) return null; const at = val.map((id) => offOn(p, id, s, m, Number(value))); return `${at.reduce((n, x) => n + x.missed, 0)} missed, ${at.reduce((n, x) => n + x.extra, 0)} extra`; }} row={(c) => (
          <li key={c.id} className="choice" data-choice={c.id}>
            <span className="what">{c.name}</span>
            <Choose c={c} pick={(id, value) => chooseRead(m.id, id, value)} />
            <Reason c={c}>{isChanged(c) && <span className="tagged">{`Was ${c.was}`}</span>}</Reason>
          </li>
        )} />
        <div className="pair"><Command name="All parameters" look="small" /><Command name="Reset" look="small" /></div>
        <div className="bigs"><Big n={count(fresh)}>{`new images of ${count(imagesIn(all))}`}</Big><Big n={sayMinutes(fresh / PACE)}>for all of them</Big>{bad > 0 && <Big n={<Link to={{ page: "home/images", by: "image", filter: ["problem:unreadable"] }}>{bad}</Link>}>unreadable</Big>}</div>
      </div>
      <div className="col panel-col">
        <div className="head-row low"><h3>{whole ? "On 3 validation images" : <>{method ? <Name of={ref("method", method.id)}>{`Confidence ${threshold.toFixed(2)}`}</Name> : `Confidence ${threshold.toFixed(2)}`}, on 3 validation images</>}</h3></div>
        {!whole && <div className="bigs"><Big n={off.reduce((n, x) => n + x.missed, 0)}>{`missed of ${off.reduce((n, x) => n + x.n, 0)}`}</Big><Big n={off.reduce((n, x) => n + x.extra, 0)}>extra</Big></div>}
        <div className="stack grow-in">{val.map((id) => (whole ? <Found key={id} p={p} id={id} s={s} m={m} wide={640} /> : <figure key={id}><Picture id={id} wide={640} subject={s.id}><Both p={p} id={id} s={s} m={m} least={threshold} /></Picture><figcaption><Shot id={id} /></figcaption></figure>))}{!val.length && <div className="none-yet">No labeled images for a preview</div>}</div>
      </div>
    </div>
  );
}

/** The predictions of the inference runs in view. */
export function Predictions() {
  const { p, here, v, states } = useAll();
  const filter = useFilter(p, here, PREDICTIONS, (w) => passesIn(p, w));
  const rows = needsFirst([...filter.shown].sort((a, b) => (a.on < b.on ? 1 : -1)), states, (x) => ref("inference", x.id));
  const x = rows.find((y) => y.id === here.of) ?? rows[0];
  useHand(x ? ref("inference", x.id) : null);
  if (!x && filter.narrows) return <div className="col"><Head states={states} />{filter.bar}</div>;
  if (!x) return <Empty states={ofPage(states)} next={p.models.length || trainable(p).length ? undefined : stepToModel(p)} />;
  const m = index(p).model.get(x.model) as Model;
  const s = index(p).subject.get(m.subject) as Subject;
  const late = latestOf(p, x, 6);
  const trust = (y: Inference) => orchardsOf(p, y).map((o) => { const t = index(p).trait.get(y.trait); const k = standingOf(p, y.trait, o, v.years.slice(-1)[0]); return <span key={o} className="told">{t && k.evaluation ? <Trust p={p} t={t} orchard={o} year={v.years.slice(-1)[0]} /> : <><Name of={ref("orchard", o)}>{orchardName(p, o)}</Name><span className="faint">Not validated</span></>}</span>; });
  return (
    <div className="two even">
      <div className="col">
        <Head states={states} />
        {filter.bar}
        <List<Inference> label="Predictions" first="Inference run" rows={rows} refOf={(y) => ref("inference", y.id)} states={states} hand={x.id} columns={[{ name: "Dates", n: true, get: (y) => y.captures.length }, { name: "Predictions", n: true, get: (y) => count(foundIn(p, y.id).shapes) }, { name: "Per image", n: true, get: (y) => { const f = foundIn(p, y.id); return f.images ? (f.shapes / f.images).toFixed(1) : ""; } }]} />
      </div>
      <div className="col panel-col">
        <div className="head-row"><h2><Name of={ref("model", m.id)} /></h2><TraitOf id={x.trait} /><Name of={ref("subject", m.subject)} /></div>
        <div className="told">{trust(x)}</div>
        {late.length ? <div className="found">{late.map((id) => <Found key={id} p={p} id={id} s={s} m={m} wide={460} />)}</div> : <div className="none-yet">Its images are not found</div>}
      </div>
    </div>
  );
}
