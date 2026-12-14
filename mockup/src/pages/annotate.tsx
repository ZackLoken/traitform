/** The pages of labeling: the review queue, the subjects and the labelings. */


import { turn } from "../app/store";
import { LABELS } from "../app/filter";
import { useFilter } from "../ui/Filter";
import { openWaiting } from "../canvas/view";

import { Picture } from "../draw/Picture";
import { day, heldBy, imageId, index, type Labeling, labelsIn, nameOf, personName, ref, type Subject, unreviewed, type Waiting, whereOf, isWhole, shapesIn, SHAPES, manyOf } from "../program";
import { labelingsIn, ofPage, ofThing, stepToSubject, queueInView, inView } from "../states";
import { Bar, Head, List, needsFirst, Panel, Row, useHand, Gallery, Docked } from "../ui/parts";
import { Command, Link, Name, Says, Shot, Who } from "../ui/said";
import { count, several } from "../words";

import { Colors } from "./image";
import { Empty, Next, Example, examplesOf, Marked, Marks, Section, useAll } from "./kit";

/** The review queue: the images that wait for a person, the most needed first. */
export function Queue() {
  const { p, here, v, states } = useAll();
  useHand(here.of ? ref("proposals", here.of) : null);
  const inView = queueInView(p, v);
  const set = p.proposals.find((q) => q.id === here.of);
  const all = inView.filter((w) => (!here.find || w.why === here.find) && (!set || (whereOf(w.image)[0] === set.capture && set.images.includes(whereOf(w.image)[1]))));
  const reasons = [...new Set(inView.map((w) => w.why))];
  const page = ofPage(states);
  if (!inView.length) return <Empty states={page.filter((s) => s.key === "Review queue/none")}>{page.filter((s) => s.key !== "Review queue/none").map((s) => <div key={s.key} className="none-yet"><Says s={s} /></div>)}</Empty>;
  return (
    <div className="two">
      <div className="col">
        <Head states={states} at={(s) => s.go?.find === here.find && !!here.find} />
        <div className="chips wrap"><span className="soft">Images</span><button type="button" aria-pressed={!here.find} className={`chip ${here.find ? "" : "on"}`} onClick={() => turn({ find: undefined })}>All<i className="count">{inView.length}</i></button>{reasons.map((x) => <button type="button" key={x} aria-pressed={here.find === x} className={`chip ${here.find === x ? "on" : ""}`} onClick={() => turn({ find: x })}>{x}<i className="count">{inView.filter((w) => w.why === x).length}</i></button>)}<span className="grow" />{ofThing(states, ref("page", "first")).map((s) => <span key={s.key} className="soft"><Says s={s} plain /></span>)}</div>
        <Gallery<Waiting> label="Review queue" all={all} keyOf={(w) => w.image} wide={240} card={(w) => { const s = index(p).subject.get(w.subject) as Subject; return <><Picture id={w.image} wide={320} onOpen={() => openWaiting(w, here.find)}><Marks p={p} id={w.image} s={s} model={w.why === "Lowest confidence"} /></Picture><div className="caption"><Shot id={w.image} /><span>{w.why === "Lowest confidence" ? w.sure.toFixed(2) : w.why}</span></div></>; }} />
      </div>
      <Docked><aside className="panel" data-panel>
        <Section name="Proposals">{p.proposals.filter((q) => v.captures.some((c) => c.id === q.capture)).map((q) => <div key={q.id} className={`over-it ${q.id === here.of ? "on" : ""}`}><span>{nameOf(p, ref("capture", q.capture))}</span><span className="soft"><Name of={ref("subject", q.subject)} />{`, ${several(q.images.length, "image")}, ${nameOf(p, ref("proposals", q.id))}`}</span>{ofThing(states, ref("proposals", q.id)).map((s) => <Says key={s.key} s={s} />)}</div>)}</Section>
        {p.flags.length > 0 && <Section name="Flags">{p.flags.filter((f) => v.captures.some((c) => c.id === whereOf(f.image)[0])).map((f) => <div key={f.id} className="over-it"><Name of={ref("flag", f.id)} /><span className="soft">{`${personName(p, f.by)}, ${day(f.on)}`}</span>{ofThing(states, ref("flag", f.id)).map((s) => <Says key={s.key} s={s} plain />)}</div>)}</Section>}
        {p.queue && <><Row name="Built with"><Name of={ref("model", p.queue.model)} /></Row><Row name="Built">{day(p.queue.on)}</Row></>}
      </aside></Docked>
    </div>
  );
}

/** The subjects: what is labeled, with its shape, values and labels. */
export function Subjects() {
  const { p, here, states, v } = useAll();
  const rows = needsFirst(p.subjects.filter((s) => inView(p, v, ref("subject", s.id))), states, (s) => ref("subject", s.id));
  const s = rows.find((x) => x.id === here.of) ?? rows.find((x) => x.lies === "polygon") ?? rows[0];
  useHand(s ? ref("subject", s.id) : null);
  if (!s) return <Empty states={ofPage(states)}><Next step={stepToSubject(p)} /></Empty>;
  const own = p.labelings.filter((l) => l.subject === s.id);
  const total = (x: Subject) => p.labelings.filter((l) => l.subject === x.id).reduce((n, l) => n + labelsIn(p, l).n, 0);
  const told = states.filter((x) => x.on?.kind === "subject");
  const whole = isWhole(p, s);
  const shapes = shapesIn(p, s);
  const first = examplesOf(p, s, s.values.length ? s.values.length - 1 : -1, 3)[0]?.id;
  return (
    <div className="three">
      <nav className="side-list wide" aria-label="Subjects">
        {ofPage(states).map((x) => <h3 key={x.key}><Says s={x} plain /></h3>)}
        {rows.map((x) => <button type="button" key={x.id} aria-pressed={x === s} className={`row ${x === s ? "on" : ""}`} onClick={() => turn({ of: x.id }, true)}><i className="mark" style={{ background: x.color }} />{ofThing(told, ref("subject", x.id)).filter((z) => z.key !== "Subject/the whole image").map((z) => <Says key={z.key} s={{ ...z, go: undefined }} plain />)}<span className="n">{count(total(x))}</span></button>)}
      </nav>
      <div className="col">
        <div className="head-row"><h1>{nameOf(p, ref("subject", s.id))}</h1>{s.values.some((v) => v.renamed) && <Command name="Compare" on={ref("subject", s.id)} look="small" />}<div className="facts">{shapes.map(([shape, n]) => <span key={shape} className="fact" data-shapes={shape}>{shape === "whole image" ? <>{count(n)} {ofThing(told, ref("subject", s.id)).filter((z) => z.key === "Subject/the whole image").map((z) => <Says key={z.key} s={z} plain />)}</> : n === 1 ? `1 ${SHAPES.find((x) => x.id === shape)?.one}` : `${count(n)} ${manyOf(shape)}`}</span>)}{!shapes.length && <span className="fact">No labels yet</span>}</div></div>
        <div className={`values-of ${whole ? "" : "beside"}`}>
          {!whole && first && <div className="on-image"><Marked id={first} s={s} wide={1000} /><div className="caption"><Shot id={first} /></div></div>}
          {(s.values.length ? s.values : [{ id: s.id, name: s.name, key: "", color: s.color }]).map((x, i) => { const z = ofThing(states, ref("page", x.id)); return (
            <figure key={x.id}><div className="some">{own.length > 0 && examplesOf(p, s, s.values.length ? i : -1, 3).length ? [0, 1, 2].map((nth) => <Example key={nth} s={s} value={s.values.length ? i : -1} nth={nth} of={3} />) : <span className="picture none-there"><i>None on an image yet</i></span>}</div><figcaption><i className="key" style={{ background: x.color }}>{x.key}</i><b>{x.name}</b><span className="grow" />{z.filter((y) => y.title).map((y) => <Says key={y.key} s={y} plain />)}<Colors s={s} value={s.values.length ? x.id : undefined} /></figcaption>{z.filter((y) => !y.title).map((y) => <div key={y.key} className="told"><Says s={y} />{y.key === "Subject/changed" && "renamed" in x && x.renamed && <span className="faint">{`from ${x.renamed.from}`}</span>}</div>)}</figure>); })}
        </div>
      </div>
      <Panel of={ref("subject", s.id)}>
      </Panel>
    </div>
  );
}

/** The labelings in view, the newest first. */
export function Labels() {
  const { p, here, states } = useAll();
  const filter = useFilter(p, here, LABELS, (w) => [...labelingsIn(p, w)].sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0)));
  const values = here.filter.filter((x) => x.startsWith("value:"));
  const value = values.length === 1 ? Number(values[0].slice(values[0].lastIndexOf("/") + 1)) : undefined;
  const valueName = values.length === 1 ? LABELS.fields.find((f) => f.id === "value")?.say(p, values[0].slice(6)) : undefined;
  const all = needsFirst(filter.shown, states, (l) => ref("labeling", l.id));
  const l = all.find((x) => x.id === here.of) ?? all[0];
  useHand(l ? ref("labeling", l.id) : null);
  if (!filter.all.length) return <Empty states={ofPage(states)} next={p.subjects.length && p.captures.length ? undefined : stepToSubject(p)} />;
  const s = l && index(p).subject.get(l.subject);
  const c = l && index(p).capture.get(l.capture);
  const people = new Map<string, number>();
  for (const x of l ? [l] : []) { const byAgent = x.byAgent.length; people.set(x.by, (people.get(x.by) ?? 0) + x.images.length - byAgent); if (byAgent) people.set("agent", (people.get("agent") ?? 0) + byAgent); }
  return (
    <div className="two">
      <div className="col">
        <Head states={states} at={(x) => !!here.filter.length && (x.go?.filter ?? []).join() === here.filter.join()} />
        {filter.bar}
        <List<Labeling> label="Labels" first="Subject" rows={all} refOf={(x) => ref("labeling", x.id)} states={states} hand={l?.id} before={[{ name: " ", w: 10, get: (x) => <i className="mark" style={{ background: index(p).subject.get(x.subject)?.color }} /> }]} columns={[
          { name: "Completed", head: <span data-tip="Images of this labeling">Completed</span>, get: (x) => <span className="with-bar"><Bar share={x.completed / heldBy(p, x).length} /><i>{`${count(x.completed)} of ${count(heldBy(p, x).length)}`}</i></span> }, { name: "By", get: (x) => <Who id={x.by} /> },
          { name: valueName ?? "Labels", n: true, get: (x: Labeling) => count(value !== undefined ? labelsIn(p, x).by[value] : labelsIn(p, x).n) }, { name: "Not reviewed", n: true, get: (x) => (x.byAgent.length ? <Link to={{ page: "annotate/queue" }}>{count(unreviewed(p, x))}</Link> : "") },
        ]} />
      </div>
      {l && s && c && (
        <Panel of={ref("labeling", l.id)} title={nameOf(p, ref("subject", s.id))} picture={<Picture id={imageId(c.id, l.images[0])} wide={420} subject={s.id}><Marks p={p} id={imageId(c.id, l.images[0])} s={s} /></Picture>}>
          {s.values.length > 0 && <div className="counts">{s.values.map((x, i) => { const n = labelsIn(p, l).by[i]; return <div key={x.id} className="run-row"><span><i className="key" style={{ background: x.color }}>{x.key}</i>{x.name}</span><i>{count(n)}</i><Bar share={n / Math.max(1, ...labelsIn(p, l).by)} tone={x.color} /></div>; })}</div>}
          {l.second && <Row name="Second person"><Who id={l.second.by} />{`, ${l.second.images - l.second.differ} of ${l.second.images} the same`}</Row>}
          {l.asked && <Row name="Requested from"><Who id={l.asked.by} />{`, ${several(l.asked.images, "image")}, ${day(l.asked.on)}`}</Row>}
          {l.strange > 0 && <Row name="Not matched">{`${l.strange} table rows match no image`}</Row>}
          {people.size > 1 && <Section name="Images labeled by">{[...people].sort((a, b) => b[1] - a[1]).map(([id, n]) => <div key={id} className="row"><Who id={id} /><span className="n">{count(n)}</span></div>)}</Section>}
        </Panel>
      )}
    </div>
  );
}
