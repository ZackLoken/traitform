import { turn } from "../app/store";
import { Picture } from "../draw/Picture";
import {
  type Capture, choicesFor, day, foundIn, type Image, imageAt, imageId, imageOf, index, type Inference, type Model, modelName, noise, once, orchardName, type Program, ref, seedOf, seenOn, shapesOn, sidesOf, standingOf, type Subject, whereOf, wholeValue,
} from "../program";
import { imagesIn, lost, ofPage } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Bar, Big, Head, List, needsFirst, Panel, Row, Table, useHand } from "../ui/parts";
import { Link, Name, Says, Who } from "../ui/said";
import { count } from "../words";
import { Empty, Marks, useAll } from "./kit";
import { Both, sayMinutes } from "./training";

/** Images a model reads in a minute. */
const PACE = 40;
export const capturesOf = (p: Program, x: Inference): Capture[] => x.captures.flatMap((id) => index(p).capture.get(id) ?? []);
const orchardsOf = (p: Program, x: Inference): string[] => [...new Set(capturesOf(p, x).map((c) => c.orchard))];
/** The last images a run has read that can be opened. */
export function latestOf(p: Program, x: Inference, n: number): string[] {
  let left = x.done;
  const read: string[] = [];
  for (const c of capturesOf(p, x)) {
    const k = Math.min(left, c.count);
    left -= k;
    if (lost(p, [c]).length) continue;
    for (let i = Math.max(0, k - n * 2); i < k; i += 1) { const { note } = imageAt(p, c, i); if (!note.unreadable && !note.removed) read.push(imageId(c.id, i)); }
  }
  return read.slice(-n).reverse();
}
/** An image with what a model found on it, and how much that is. */
export function Found({ p, id, s, m, wide }: { p: Program; id: string; s: Subject; m: Model; wide: number }) {
  const image = imageOf(p, id) as Image;
  const c = index(p).capture.get(whereOf(id)[0]) as Capture;
  const got = shapesOn(p, c, image, s).predictions.find((x) => x.model.id === m.id)?.shapes.length ?? 0;
  return <figure><Picture id={id} wide={wide}><Marks p={p} id={id} s={s} model /></Picture><figcaption><Name of={ref("image", id)} /><span>{s.drawn === "whole image" ? s.values[wholeValue(p, c, image, s, m)]?.name : `${got} found`}</span></figcaption></figure>;
}

export function Inferences() {
  const { p, here, v, states } = useAll();
  const rows = needsFirst(p.inferences.filter((x) => capturesOf(p, x).some((c) => v.captures.includes(c))).sort((a, b) => +(b.state === "running") - +(a.state === "running") || (a.on < b.on ? 1 : -1)), states, (x) => ref("inference", x.id));
  const x = rows.find((y) => y.id === here.of) ?? rows[0];
  useHand(x ? ref("inference", x.id) : null);
  if (!x) return <Empty states={ofPage(states)} />;
  const m = index(p).model.get(x.model) as Model;
  const s = index(p).subject.get(m.subject) as Subject;
  const late = latestOf(p, x, 3);
  return (
    <div className="two">
      <div className="col">
        <Head states={states.filter((y) => y.key !== "Inference run/one")} />
        <List<Inference> label="Inference run" rows={rows} refOf={(y) => ref("inference", y.id)} states={states} hand={x.id} wide="minmax(0, 1.8fr)" says="minmax(0, 1.5fr)" columns={[
          { name: "Orchards", w: "minmax(0, 1fr)", get: (y) => <span className="told">{orchardsOf(p, y).slice(0, 2).map((o) => <Name key={o} of={ref("orchard", o)}>{orchardName(p, o)}</Name>)}</span> }, { name: "Images", w: "150px", get: (y) => <span className="with-bar"><Bar share={y.done / y.of} /><i>{count(y.done)}</i></span> }, { name: "Found", n: true, w: "80px", get: (y) => count(foundIn(p, y.id).shapes) }, { name: " ", w: "16px", get: () => null },
        ]} />
      </div>
      <Panel of={ref("inference", x.id)} title={states.filter((y) => y.key === "Inference run/one").map((y) => <Says key={y.key} s={y} plain />)}>
        {x.state === "running" && <Row name="Time left">{sayMinutes((x.of - x.done) / PACE)}</Row>}
        {late.length > 0 && <div className="stack">{late.map((id) => <Found key={id} p={p} id={id} s={s} m={m} wide={420} />)}</div>}
        {!late.length && <p className="soft">Its images cannot be opened</p>}
        <Row name="By"><Who id={x.by} /></Row>
      </Panel>
    </div>
  );
}

/** What a model misses and what it finds that is not there, on one image. */
function offOn(p: Program, id: string, s: Subject, m: Model): { missed: number; extra: number; n: number } {
  const image = imageOf(p, id) as Image;
  const c = index(p).capture.get(whereOf(id)[0]) as Capture;
  const found = shapesOn(p, c, image, s).predictions.find((x) => x.model.id === m.id)?.shapes.length ?? 0;
  const { n } = seenOn(p, c, image, s);
  return { n, missed: Math.max(0, n - found), extra: Math.max(0, found - n) };
}

export function NewInference() {
  const { p, here, v, states } = useAll();
  const can = p.models.filter((m) => m.state === "here");
  const m = index(p).model.get(here.of ?? "") ?? can.find((x) => x.inUse);
  useHand(m ? ref("model", m.id) : null);
  if (!m) return <Empty states={states} />;
  const s = index(p).subject.get(m.subject) as Subject;
  const whole = s.drawn === "whole image";
  const captures = v.captures.filter((c) => c.scene === s.scene && index(p).plant.get(c.plants[0])?.crop === s.crop).slice().reverse();
  const read = once(p, `read by/${m.id}`, () => {
    const all = new Map<string, number>();
    for (const x of p.inferences.filter((y) => y.model === m.id)) { let left = x.done; for (const c of capturesOf(p, x)) { const k = Math.min(left, c.count); all.set(c.id, Math.max(all.get(c.id) ?? 0, k)); left -= k; } }
    return all;
  });
  const open = captures.filter((c) => !lost(p, [c]).length);
  const fresh = open.reduce((n, c) => n + c.count - (read.get(c.id) ?? 0), 0);
  const bad = [...p.notes].filter(([id, n]) => n.unreadable && open.some((c) => c.id === whereOf(id)[0])).length;
  const captureOf = (id: string) => index(p).capture.get(whereOf(id)[0]) as Capture;
  const val = [...sidesOf(p, p.labelings.filter((l) => l.subject === s.id))]
    .filter(([id, side]) => side === "Val" && !lost(p, [captureOf(id)]).length && (whole || seenOn(p, captureOf(id), imageOf(p, id) as Image, s).n > 3)).map(([id]) => id)
    .sort((a, b) => noise(seedOf(a)) - noise(seedOf(b))).slice(0, 3);
  const off = val.map((id) => offOn(p, id, s, m));
  const threshold = p.methods.find((x) => x.model === m.id && x.threshold)?.threshold ?? 0.5;
  return (
    <div className="two even">
      <div className="col">
        <header className="head"><div className="head-row">
          <h1>{states.filter((x) => x.title).map((x) => <Says key={x.key} s={x} plain />)}</h1>
          <Menu label="Model" className="chip" face={modelName(p, m)}>{(close) => can.map((x) => <MenuItem key={x.id} name={modelName(p, x)} checked={x === m} onPick={() => { close(); turn({ of: x.id }); }} />)}</Menu>
          <Name of={ref("trait", m.trait)} />
        </div></header>
        <Table<Capture> label="Dates" rows={captures} keyOf={(c) => c.id} columns={[
          { name: "Date", w: "110px", get: (c) => <Name of={ref("capture", c.id)}>{day(c.day)}</Name> }, { name: "Orchard", w: "minmax(0, 1.3fr)", get: (c) => <Name of={ref("orchard", c.orchard)}>{orchardName(p, c.orchard)}</Name> }, { name: "Read", w: "minmax(0, 1fr)", get: (c) => <span className="with-bar"><Bar share={(read.get(c.id) ?? 0) / c.count} /><i>{count(read.get(c.id) ?? 0)}</i></span> },
          { name: "New", n: true, w: "84px", get: (c) => (lost(p, [c]).length ? <span className="warn">Not found</span> : count(c.count - (read.get(c.id) ?? 0))) }, { name: " ", w: "16px", get: () => null },
        ]} />
        <div className="bigs"><Big n={count(fresh)}>{`new images of ${count(imagesIn(captures))}`}</Big><Big n={sayMinutes(fresh / PACE)}>to read them</Big>{bad > 0 && <Big n={<Link to={{ page: "project/images", by: "image", find: "unreadable" }}>{bad}</Link>}>cannot be read</Big>}</div>
      </div>
      <div className="col panel-col">
        <div className="head-row low"><h3>{whole ? "On three validation images" : `Confidence ${threshold}, on three validation images`}</h3>{!whole && <span className="keys"><span><i className="line" />Label</span><span><i className="line dashed" />Found</span></span>}</div>
        {!whole && <div className="bigs"><Big n={off.reduce((n, x) => n + x.missed, 0)}>{`missed of ${off.reduce((n, x) => n + x.n, 0)}`}</Big><Big n={off.reduce((n, x) => n + x.extra, 0)}>extra</Big></div>}
        <div className="stack grow-in">{val.map((id) => (whole ? <Found key={id} p={p} id={id} s={s} m={m} wide={640} /> : <figure key={id}><Picture id={id} wide={640}><Both p={p} id={id} s={s} m={m} /></Picture><figcaption><Name of={ref("image", id)} /></figcaption></figure>))}{!val.length && <div className="none-yet">No labeled image to try it on</div>}</div>
        {here.at === "all" && <div>{choicesFor(p, s.id).filter((c) => ["tile", "overlap", "batch"].includes(c.id)).map((c) => <Row key={c.id} name={c.name}>{c.value}</Row>)}</div>}
      </div>
    </div>
  );
}

export function Predictions() {
  const { p, here, v, states } = useAll();
  const rows = needsFirst(p.inferences.filter((x) => capturesOf(p, x).some((c) => v.captures.includes(c))).sort((a, b) => (a.on < b.on ? 1 : -1)), states, (x) => ref("inference", x.id));
  const x = rows.find((y) => y.id === here.of) ?? rows[0];
  useHand(x ? ref("inference", x.id) : null);
  if (!x) return <Empty states={ofPage(states)} />;
  const m = index(p).model.get(x.model) as Model;
  const s = index(p).subject.get(m.subject) as Subject;
  const late = latestOf(p, x, 6);
  const trust = (y: Inference) => orchardsOf(p, y).map((o) => { const k = standingOf(p, y.trait, o, v.years.slice(-1)[0]); return <span key={o} className="told"><Name of={ref("orchard", o)}>{orchardName(p, o)}</Name><Link to={k.evaluation ? { page: "results/evaluation", of: k.evaluation.id } : undefined} className={k.state === "validated" ? "good" : "faint"}>{k.state === "validated" ? "Validated" : "Not validated"}</Link></span>; });
  return (
    <div className="two even">
      <div className="col">
        <Head states={states} />
        <List<Inference> label="Predictions" rows={rows} refOf={(y) => ref("inference", y.id)} states={states} hand={x.id} wide="minmax(0, 1.6fr)" says="minmax(0, 1.1fr)" columns={[{ name: "Dates", n: true, w: "60px", get: (y) => y.captures.length }, { name: "Found", n: true, w: "76px", get: (y) => count(foundIn(p, y.id).shapes) }, { name: "To an image", n: true, w: "90px", get: (y) => { const f = foundIn(p, y.id); return f.images ? (f.shapes / f.images).toFixed(1) : ""; } }, { name: " ", w: "16px", get: () => null }]} />
      </div>
      <div className="col panel-col">
        <div className="head-row"><h2><Name of={ref("model", m.id)} /></h2><Name of={ref("trait", x.trait)} /></div>
        <div className="told">{trust(x)}</div>
        {late.length ? <div className="found">{late.map((id) => <Found key={id} p={p} id={id} s={s} m={m} wide={460} />)}</div> : <div className="none-yet">Its images cannot be opened</div>}
      </div>
    </div>
  );
}
