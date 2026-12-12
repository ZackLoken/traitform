import { CircleCheck, Eye, EyeOff, Flag as FlagIcon } from "lucide-react";
import { type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { turn, useApp, WHOLE } from "../app/store";
import { type CommandName } from "../commands/registry";
import { Above, CLASSES, Points, Slice, Surface, useStand } from "../draw/Cloud";
import { Field, HUES, Key } from "../draw/Field";
import { cannotOpen, colorOf, type Line, Mark, Picture, Drawing, sizeOf, topOf } from "../draw/Picture";
import {
  type Capture, day, imageAt, imageId, imageOf, index, type Labeling, labelingOn, labelsIn, nameOf, orchardName, personName, plotName, type Program, queueOf, type Raster, ref, resultOf, sayValue, type Shape, shapesOn, subjectName, type Subject, unreviewed, type Waiting, whereOf, wholeValue, yearOf,
} from "../program";
import { asksFor, cloudInHand, firstImage, labelingsIn, ofPage, ofThing, type State, subjectOn, tooFew, treeIn } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Bar, Big, Filtered, Head, List, needsFirst, Panel, Row, Sized, useHand } from "../ui/parts";
import { Command, Facts, Link, Name, Needs, Says, Shot, Who } from "../ui/said";
import { count, several } from "../words";
import { Empty, Example, examplesOf, Marked, Marks, Section, useAll } from "./kit";

const TOOLS: CommandName[][] = [["Select", "Pan"], ["Box", "Polygon", "Point", "Freehand", "Snap", "Cut", "Add point", "Remove point", "Merge boxes"], ["Delete"]];
const Tools = ({ of }: { of: CommandName[][]}) => <div className="tools" data-tools>{of.map((group, i) => <div key={i}>{group.map((x) => <Command key={x} name={x} look="icon" />)}</div>)}</div>;

/** The images of the date in hand, drawn as they come into view, with the ones that are completed marked. */
function Film({ c, at, s }: { c: Capture; at: number; s: Subject | null }) {
  const p = useApp((x) => x.program);
  const box = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState(0);
  const tall = 70;
  const l = s ? p.labelings.find((x) => x.capture === c.id && x.subject === s.id) : undefined;
  useEffect(() => { const el = box.current as HTMLDivElement; if (at * tall < el.scrollTop || (at + 1) * tall > el.scrollTop + el.clientHeight) el.scrollTop = at * tall - el.clientHeight / 2 + tall / 2; }, [at, c.id]);
  return (
    <div ref={box} className="film" onScroll={(e) => setFrom(Math.max(0, Math.floor(e.currentTarget.scrollTop / tall) - 2))}>
      <div style={{ height: c.count * tall, position: "relative" }}>
        {Array.from({ length: Math.min(18, c.count - from) }, (_, k) => from + k).map((i) => {
          const image = imageAt(p, c, i);
          const done = l ? l.images.indexOf(i) >= 0 && l.images.indexOf(i) < l.completed : false;
          return (
            <button type="button" key={i} aria-label={`${image.name}${done ? ", completed" : ""}`} aria-current={i === at ? "true" : undefined} className={`shot ${i === at ? "on" : ""}`} style={{ top: i * tall }} onClick={() => turn({ of: image.id, at: undefined })}>
              <Picture id={image.id} wide={110} opens={false} />
              <span>{image.name.replace(".jpg", "")}{done && <CircleCheck className="i good" />}{p.flags.some((f) => f.image === image.id && !f.resolved) && <FlagIcon className="i" />}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface Layer { id: string; name: ReactNode; shapes: Shape[]; line: (x: Shape) => Line; n?: ReactNode }

/** The image as large as it goes, with every layer that is on drawn over it. */
function Stage({ id, s, layers, at, whole }: { id: string; s: Subject | null; layers: Layer[]; at: number; whole: string | null }) {
  const p = useApp((x) => x.program);
  const look = useApp((x) => x.look);
  const tool = useApp((x) => x.tool);
  const image = imageOf(p, id);
  const shut = cannotOpen(p, index(p).capture.get(image?.capture ?? ""), image?.note);
  const [W, H] = sizeOf(p, id);
  const drag = useRef<[number, number] | null>(null);
  return (
    <Sized className={`stage ${tool === "Pan" ? "pans" : ""}`}>
      {(w, h) => {
        const fit = look.fit === "height" ? h / H : look.fit === "width" ? w / W : Math.min(w / W, h / H);
        const k = fit * look.zoom;
        const keep = (c: number, size: number, room: number) => { const half = room / 2 / k / size; return half >= 0.5 ? 0.5 : Math.max(half, Math.min(1 - half, c)); };
        const [cx, cy] = [keep(look.x, W, w), keep(look.y, H, h)];
        const [left, top] = [w / 2 - cx * W * k, h / 2 - cy * H * k];
        const move = (e: PointerEvent) => { if (!drag.current) return; const [x, y] = drag.current; drag.current = [e.clientX, e.clientY]; useApp.setState({ look: { ...look, x: keep(cx - (e.clientX - x) / (W * k), W, w), y: keep(cy - (e.clientY - y) / (H * k), H, h) } }); };
        const all = layers.flatMap((l) => l.shapes.map((x) => ({ x, line: l.line(x) })));
        return (
          <div
            className="stage-in" data-zoom={Math.round(k * 100)} data-left={left} data-top={top} data-scale={k}
            onPointerDown={(e) => { if (tool !== "Pan" && e.button !== 1) return; drag.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onPointerUp={() => { drag.current = null; }}
            onWheel={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const zoom = Math.max(1, Math.min(24, look.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
              const next = fit * zoom;
              const [mx, my] = [e.clientX - box.left, e.clientY - box.top];
              const [ix, iy] = [(mx - left) / k, (my - top) / k];
              useApp.setState({ look: zoom === 1 ? { ...WHOLE, fit: look.fit } : { ...look, zoom, x: (ix - (mx - w / 2) / next) / W, y: (iy - (my - h / 2) / next) / H } });
            }}
          >
            <div className="photo" style={{ left, top, width: W * k, height: H * k }}>
              {shut ? <span className="shut-picture">{shut}</span> : image?.photo ? <img src={image.photo.url} alt="" draggable={false} /> : <Drawing id={id} wide={1600} />}
              {!shut && s && <svg viewBox={`0 0 ${W} ${H}`}>{all.sort((a, b) => areaOf(b.x) - areaOf(a.x)).map(({ x, line }) => <Mark key={`${x.layer}${x.id}`} x={x} color={colorOf(s, x.value)} line={line} px={1 / k} on={at > 0 && itemNo(layers, x) === at} held={at > 0 && itemNo(layers, x) === at} onPick={() => { const n = itemNo(layers, x); if (n) turn({ at: String(n) }, true); }} />)}</svg>}
            </div>
            {!shut && s && all.filter(({ x, line }) => line !== "prediction" && x.value && (itemNo(layers, x) === at || widthOf(x) * k > 34)).map(({ x }) => { const [a, b] = topOf(x); const on = itemNo(layers, x) === at; const [tx, ty] = [left + a * k, top + b * k]; return tx > 20 && tx < w - 20 && ty > 24 && ty < h ? <span key={x.id} className={`tag ${on ? "on" : ""}`} style={{ left: tx, top: ty }}>{s.values.find((v) => v.id === x.value)?.name}</span> : null; })}
            {!shut && whole && <span className="tag whole" style={{ left: Math.max(12, left + 12), top: Math.max(12, top + 12) }}>{whole}</span>}
          </div>
        );
      }}
    </Sized>
  );
}
const widthOf = ({ at }: Shape): number => at.box?.[2] ?? (at.polygon ? Math.max(...at.polygon.map((q) => q[0])) - Math.min(...at.polygon.map((q) => q[0])) : 0);
const areaOf = (x: Shape): number => widthOf(x) ** 2;
/** The number of a shape on the strip: the labels first and then the proposals. */
const itemNo = (layers: Layer[], x: Shape): number => { let n = 0; for (const l of layers) { if (l.id.startsWith("m-")) continue; for (const y of l.shapes) { n += 1; if (y.id === x.id) return n; } } return 0; };

export function Canvas() {
  const { p, here, v, states } = useAll();
  const [off, setOff] = useState<Set<string>>(new Set());
  const raster = index(p).raster.get(here.of ?? "");
  const id = here.of && !raster ? here.of : firstImage(p, v);
  const image = !raster && id ? imageOf(p, id) : null;
  useHand(raster ? ref("raster", raster.id) : image ? ref("image", image.id) : null);
  const look = useApp((s) => s.look);
  if (raster) return <Mosaic r={raster} states={states} />;
  if (!image) return <Empty states={ofPage(states).filter((s) => !s.title)} />;
  const c = index(p).capture.get(image.capture) as Capture;
  const s = subjectOn(p, image, here.subject);
  const on = s ? shapesOn(p, c, image, s) : { labels: [], proposals: [], predictions: [], things: []};
  const whole = s?.drawn === "whole image";
  const l = s && labelingOn(p, image.id, s.id);
  const shut = image.note.labels === "not loaded";
  const layers: Layer[] = [
    { id: "labels", name: "Labels", shapes: shut ? [] : on.labels, line: (x) => (x.by === "agent" && !x.review ? "unreviewed" : "label") },
    ...on.proposals.map((q): Layer => ({ id: q.id, name: "", shapes: q.shapes, line: () => "proposal" })),
    ...on.predictions.map((q): Layer => ({ id: q.model.id, name: "", shapes: q.shapes, line: () => "prediction" })),
  ];
  const hides = (layer: Layer) => off.has(layer.id) || (layer.id.startsWith("q") && off.has("proposals")) || (layer.id.startsWith("m-") && (off.has("predictions") || (!off.has(`+${layer.id}`) && layer.id !== on.predictions.filter((q) => q.ran).slice(-1)[0]?.model.id)));
  const at = Number(here.at ?? (layers[0].shapes.length + (layers[1]?.id.startsWith("q") ? layers[1].shapes.length : 0) ? 1 : 0));
  const items = layers.filter((x) => !x.id.startsWith("m-")).flatMap((x) => x.shapes);
  const item = items[at - 1];
  const shown = layers.filter((x) => !hides(x) || x.shapes.some((y) => y.id === item?.id)).map((x) => (hides(x) ? { ...x, shapes: x.shapes } : { ...x, shapes: x.shapes.filter((y) => !off.has(y.value ?? "") || y.id === item?.id) }));
  const rating = whole && s && l && !shut ? wholeValue(p, c, image, s, null) : -1;
  const flip = (key: string) => setOff((was) => { const next = new Set(was); if (!next.delete(key)) next.add(key); return next; });
  const EyeAt = ({ of, name, hid = off.has(of), key_ = of }: { of: string; name: string; hid?: boolean; key_?: string }) => <button type="button" className="eye" aria-label={`${hid ? "Show" : "Hide"} ${name}`} aria-pressed={!hid} onClick={() => flip(key_)}>{hid ? <EyeOff className="i" /> : <Eye className="i" />}</button>;
  const page = ofPage(states);
  const title = page.filter((x) => x.title);
  const said = page.filter((x) => !x.title);
  const pull = (key: string) => said.filter((x) => x.key === key);
  const told = ["Label/one", "Capture date/how many are completed", "Completed/one", "Completed/none", "Proposal/one"];
  const subjects = p.subjects.filter((x) => x.scene === c.scene && x.crop === s?.crop);
  const props = states.find((x) => x.key === "Window layout/one");
  const color = states.find((x) => x.key === "Colors/changed");
  return (
    <div className="canvas-page">
      <div className="film-col"><Name of={ref("capture", c.id)} className="strong">{day(c.day)}</Name>{pull("Capture date/how many are completed").map((x) => <span key={x.key} className="soft small-note"><Says s={x} plain /></span>)}<Film c={c} at={image.i} s={s} /></div>
      <div className="canvas-col">
        <div className="well"><Tools of={TOOLS} /><Stage id={image.id} s={s} layers={shown} at={at} whole={rating >= 0 && s ? `${s.name}: ${s.values[rating].name}` : null} /></div>
        <div className="foot" data-strip-foot>
          <div className="side"><Command name="Previous item" look="icon" /><Command name="Next item" look="icon" /><span className="count-of"><b>{items.length ? at : 0}</b> of {items.length}</span><Command name="Previous flag" look="icon" /><Command name="Next flag" look="icon" /></div>
          <div className="rule-set"><Command name="Flag" look="icon" /><Command name="Resolve flag" look="icon" /><Command name="Accept all" look="icon" /><Command name="Accept" /><Command name="Edit" /><Command name="Reject" /></div>
          <div className="side end"><Command name="Previous image" look="icon" /><Command name="Next image" look="icon" /><Command name="Fit Height" look="icon" /><Command name="Fit Width" look="icon" /><Command name="Zoom to item" look="icon" /><span className="zoom">{Math.round(look.zoom * 100)}%</span></div>
        </div>
      </div>
      <aside className="panel" data-panel>
        <h1 className="image-name">{title.map((x) => <Says key={x.key} s={x} plain />)}</h1>
        <Facts all={said.filter((x) => !asksFor(x) && !told.includes(x.key))} />
        <Needs all={said.filter((x) => asksFor(x) && x.key !== "Completed/none")} />
        <div className="facts low">{pull("Completed/one").concat(pull("Completed/none")).map((x) => <span key={x.key} className={`fact ${x.key === "Completed/one" ? "good" : ""}`}><Says s={x} plain bare /></span>)}</div>
        {s && (
          <section className="layers" aria-label="Layers">
            <div className="pane-head" data-state={color?.key}>
              <Menu label="Subject" className="name lead" face={<b className="words">{s.name}</b>}>{(close) => subjects.map((x) => <MenuItem key={x.id} name={x.name} checked={x === s} onPick={() => { close(); turn({ subject: x.id, at: undefined }); }} />)}</Menu>
              <span className="grow" /><Command name="Change color" look="icon" /><Command name="Add layer" look="icon" /><Command name="Remove layer" look="icon" />
            </div>
            {(on.labels.length > 0 || l || s.values.length > 0) && <div className="row group"><EyeAt of="labels" name="labels" />{pull("Label/one").length ? pull("Label/one").map((x) => <Says key={x.key} s={x} plain />) : "Labels"}</div>}
            {s.values.map((x, i) => { const z = states.find((y) => y.on?.id === x.id && y.key.startsWith("Colors/")); const n = on.labels.filter((y) => y.value === x.id).length; return <div key={x.id} className={`row deep ${rating === i ? "on" : ""}`}>{!whole && <EyeAt of={x.id} name={x.name} />}<i className="key" style={{ background: x.color }}>{x.key}</i>{z ? <Says s={z} plain bare /> : x.name}{!whole && <span className="n">{n}</span>}</div>; })}
            {!s.values.length && <div className="row deep"><i className="key" style={{ background: s.color }} />{s.name}<span className="n">{on.labels.length}</span></div>}
            {on.proposals.length > 0 && <div className="row group"><EyeAt of="proposals" name="proposals" />{pull("Proposal/one").length ? pull("Proposal/one").map((x) => <Says key={x.key} s={x} plain />) : "Proposals"}</div>}
            {on.proposals.map((q) => <div key={q.id} className="row deep"><EyeAt of={q.id} name="these proposals" /><i className="line dashed" />{ofThing(states, ref("proposals", q.id)).map((x) => <Says key={x.key} s={x} plain />)}<span className="n">{q.shapes.filter((y) => !y.review).length}</span></div>)}
            {on.predictions.length > 0 && <div className="row group"><EyeAt of="predictions" name="predictions" />Predictions</div>}
            {on.predictions.map((q) => { const layer = layers.find((x) => x.id === q.model.id) as Layer; const first = q.model.id === on.predictions.filter((z) => z.ran).slice(-1)[0]?.model.id; return <div key={q.model.id} className="row deep">{q.ran && q.shapes.length > 0 && <EyeAt of={q.model.id} key_={first ? q.model.id : `+${q.model.id}`} hid={hides(layer)} name={`Model ${q.model.n}`} />}<i className="line" />{ofThing(states, ref("model", q.model.id)).map((x) => <Says key={x.key} s={x} plain />)}{whole && q.ran && <span className="n">{s.values[wholeValue(p, c, image, s, q.model)]?.name}</span>}</div>; })}
          </section>
        )}
        <section className="props">
          {props && <h3><Says s={props} plain /></h3>}
          {item && s ? <Item p={p} s={s} x={item} n={at} states={ofThing(states, ref("label", item.id))} /> : <ImageProps p={p} c={c} id={image.id} />}
        </section>
      </aside>
    </div>
  );
}
function Item({ p, s, x, n, states }: { p: Program; s: Subject; x: Shape; n: number; states: State[]}) {
  return (
    <>
      <Row name="Item">{`${n}, ${s.values.find((v) => v.id === x.value)?.name ?? s.name}`}</Row>
      <Row name="By"><Who id={x.by} />{`, ${day(x.on)}`}</Row>
      {x.sure !== null && <Row name="Confidence">{x.sure.toFixed(2)}</Row>}
      {x.flag && <Row name="Flag">{p.flags.find((f) => f.id === x.flag)?.text}</Row>}
      <div className="told col-told">{states.map((z) => <Says key={z.key} s={z} />)}</div>
    </>
  );
}
function ImageProps({ p, c, id }: { p: Program; c: Capture; id: string }) {
  const image = imageOf(p, id);
  return (
    <>
      <Row name="Plants">{image?.plants.slice(0, 4).map((x) => <Name key={x} of={ref("plant", x)}>{plotName(index(p).plant.get(x) as never)}</Name>)}</Row>
      <Row name="Orchard"><Name of={ref("orchard", c.orchard)}>{orchardName(p, c.orchard)}</Name></Row><Row name="Camera"><Name of={ref("camera", c.camera)} /></Row><Row name="Taken by"><Name of={ref("person", c.by)} /></Row>
    </>
  );
}

/** An orthomosaic on the canvas: the orchard it covers, with the plants as a layer. */
function Mosaic({ r, states }: { r: Raster; states: State[]}) {
  const { p, here } = useAll();
  const [plants, setPlants] = useState(true);
  const o = index(p).orchard.get(r.orchard);
  if (!o) return null;
  const x = index(p).plant.get(here.at ?? "");
  const page = ofPage(states);
  const props = states.find((y) => y.key === "Window layout/one");
  return (
    <div className="canvas-page">
      <div className="canvas-col">
        <div className="well"><Tools of={TOOLS} />{r.here ? <Field orchard={o} mosaic color={plants ? () => null : undefined} lit={new Set(here.at ? [here.at] : r.gaps)} onPick={(y) => turn({ at: y.id }, true)} near={here.at} /> : <span className="shut-picture">Orthomosaic not found</span>}</div>
        <div className="foot"><div className="side" /><div className="rule-set"><Command name="Flag" look="icon" /><Command name="Accept all" look="icon" /><Command name="Accept" /><Command name="Edit" /><Command name="Reject" /></div><div className="side end" /></div>
      </div>
      <aside className="panel" data-panel>
        <h1 className="image-name">{page.filter((s) => s.title).map((s) => <Says key={s.key} s={s} plain />)}</h1>
        <Facts all={page.filter((s) => !s.title)} />
        <section className="layers" aria-label="Layers"><div className="pane-head"><b>Layers</b><span className="grow" /><Command name="Add layer" look="icon" /></div><div className="row"><button type="button" className="eye" aria-label={plants ? "Hide plants" : "Show plants"} aria-pressed={plants} onClick={() => setPlants(!plants)}>{plants ? <Eye className="i" /> : <EyeOff className="i" />}</button>Plants<span className="n">{count((index(p).plantsIn.get(o.id) ?? []).length)}</span></div><div className="row"><Eye className="i soft" />Image<span className="n">{`${r.cm} cm`}</span></div></section>
        <section className="props">{props && <h3><Says s={props} plain /></h3>}
          {x ? <><Row name="Plant"><Name of={ref("plant", x.id)}>{plotName(x)}</Name></Row><Row name="Accession">{x.accession ? <Name of={ref("accession", x.accession)} /> : "None"}</Row></> : <><Row name="Orchard"><Name of={ref("orchard", o.id)} /></Row><Row name="Flight"><Name of={ref("flight", r.flight)} /></Row><Row name="Map system">{r.map ?? "Not stated"}</Row><Row name="In gaps">{r.gaps.length || null}</Row></>}
        </section>
      </aside>
    </div>
  );
}

export function CloudPage() {
  const { p, here, v, states } = useAll();
  const r = cloudInHand(p, here, v);
  const id = r ? treeIn(p, r, here.at) : "";
  const o = index(p).orchard.get(r?.orchard ?? "");
  const thin = r ? tooFew(p, id) : false;
  const s = useStand(p, (r ?? p.rasters[0]) as Raster, (o ?? p.orchards[0]) as never, id, thin);
  const lit = useMemo(() => new Set([id]), [id]);
  useHand(r ? ref("raster", r.id) : null);
  if (!r || !o || !s) return <div className="empty"><div><h1>No point cloud and no height model</h1></div></div>;
  const x = index(p).plant.get(id);
  const year = yearOf(r.day);
  const traits = p.traits.filter((t) => t.kind === "3D size" && t.crop === x?.crop);
  const high = traits.find((t) => t.unit === "m") ?? p.traits.find((t) => t.kind === "3D size" && t.unit === "m");
  const unseen = states.find((z) => z.key === "Height model/no ground under the canopy");
  const page = ofPage(states);
  const value = (t: (typeof traits)[number]) => resultOf(p, t.id, year).values.find((z) => z.plant.id === id);
  const points = r.kind === "Point cloud";
  const said = high && value(high)?.n ? sayValue(p, high, value(high) as never) : `${s.high.toFixed(2)} m`;
  const view = (name: string, n: ReactNode, children: (w: number, h: number) => ReactNode) => <figure className="view"><figcaption><span>{name}</span><span>{n}</span></figcaption><Sized className="well">{children}</Sized></figure>;
  return (
    <div className="two">
      <div className="quad">
        {view(points ? "Points" : "Surface", x ? <Name of={ref("plant", x.id)}>{plotName(x)}</Name> : null, (w, h) => <>{r.here ? (points ? <Points w={w} h={h} s={s} /> : <Surface w={w} h={h} s={s} bare={r.kind === "Ground model"} ground={r.kind !== "Canopy height model"} />) : <span className="shut-picture">File not found</span>}<Tools of={[["Move top", "Move ground", "Cut", "Classify points"]]} /></>)}
        {view("Slice", null, (w, h) => (r.here ? <Slice w={w} h={h} s={s} said={thin ? "No height" : said} unseen={unseen ? "Ground read from around it" : null} /> : null))}
        {view("From above", `${(s.wide * 2).toFixed(1)} m wide`, (w, h) => (r.here ? <Above w={w} h={h} s={s} /> : null))}
        {view("Orchard", <Name of={ref("orchard", o.id)} />, () => <Field orchard={o} lit={lit} color={(y) => (y.id === id ? "#fff" : HUES[0])} onPick={(y) => turn({ at: y.id }, true)} />)}
      </div>
      <aside className="panel" data-panel>
        <div className="head-row"><h1>{x && <Name of={ref("plant", x.id)}>{plotName(x)}</Name>}</h1><span className="grow" /><Command name="Previous plant" look="icon" /><Command name="Next plant" look="icon" /></div>
        <p className="soft">{`${r.kind}, ${day(r.day)}`}</p>
        <Facts all={page.filter((z) => !asksFor(z))} /><Needs all={page.filter(asksFor)} />
        {traits.map((t) => { const q = value(t); const g = p.references.find((z) => z.trait === t.id && yearOf(z.on) === year)?.rows.find((z) => z.plant === id); return <div key={t.id} className="measure"><Name of={ref("trait", t.id)} /><Big n={q && q.n !== null ? sayValue(p, t, q) : "None"}>{q?.blank}</Big><p>{t.means}</p>{g && <Row name="Reference">{sayValue(p, t, { n: g.value })}</Row>}</div>; })}
        {!traits.length && <div className="measure"><span>Height</span><Big n={`${s.high.toFixed(1)} m`} /></div>}
        {points && <Section name="Points on and by it"><Key all={CLASSES.map(([name, kind, color]) => [name, color, s.counts[kind] ?? 0])} /></Section>}
      </aside>
    </div>
  );
}

/** Pictures in rows that fill the width, made as they come into view. */
function Gallery<T>({ all, keyOf, card, wide = 250, ratio = 0.75, foot = 46 }: { all: T[]; keyOf: (x: T) => string; card: (x: T) => ReactNode; wide?: number; ratio?: number; foot?: number }) {
  const [top, setTop] = useState(0);
  return (
    <Sized className="gallery">
      {(w, h) => {
        const across = Math.max(2, Math.floor((w + 12) / (wide + 12)));
        const each = (w - 10 - (across - 1) * 12) / across;
        const tall = each * ratio + foot;
        const from = Math.max(0, Math.floor(top / tall) - 1);
        const some = all.slice(from * across, (from + Math.ceil(h / tall) + 2) * across);
        return <div className="gallery-in" onScroll={(e) => setTop(e.currentTarget.scrollTop)} tabIndex={0}><div style={{ height: Math.ceil(all.length / across) * tall, position: "relative" }}>{some.map((x, i) => { const n = from * across + i; return <div key={keyOf(x)} className="card" style={{ left: (n % across) * (each + 12), top: Math.floor(n / across) * tall, width: each, height: tall - 12 }}>{card(x)}</div>; })}</div></div>;
      }}
    </Sized>
  );
}

export function Queue() {
  const { p, here, v, states } = useAll();
  useHand(here.of ? ref("proposals", here.of) : null);
  const inView = queueOf(p).filter((w) => v.captures.some((c) => c.id === whereOf(w.image)[0]));
  const set = p.proposals.find((q) => q.id === here.of);
  const all = inView.filter((w) => (!here.find || w.why === here.find) && (!set || (whereOf(w.image)[0] === set.capture && set.images.includes(whereOf(w.image)[1]))));
  const reasons = [...new Set(inView.map((w) => w.why))];
  const page = ofPage(states);
  if (!inView.length) return <Empty states={page.filter((s) => s.key === "Review queue/none")}>{page.filter((s) => s.key !== "Review queue/none").map((s) => <div key={s.key} className="none-yet"><Says s={s} /></div>)}</Empty>;
  return (
    <div className="two">
      <div className="col">
        <Head states={states} at={(s) => s.go?.find === here.find && !!here.find} />
        <div className="chips wrap"><button type="button" aria-pressed={!here.find} className={`chip ${here.find ? "" : "on"}`} onClick={() => turn({ find: undefined })}>All<i className="count">{inView.length}</i></button>{reasons.map((x) => <button type="button" key={x} aria-pressed={here.find === x} className={`chip ${here.find === x ? "on" : ""}`} onClick={() => turn({ find: x })}>{x}<i className="count">{inView.filter((w) => w.why === x).length}</i></button>)}<span className="grow" />{ofThing(states, ref("page", "first")).map((s) => <span key={s.key} className="soft"><Says s={s} plain /></span>)}</div>
        <Gallery<Waiting> all={all} keyOf={(w) => w.image} wide={240} card={(w) => { const s = index(p).subject.get(w.subject) as Subject; return <><Picture id={w.image} wide={320}><Marks p={p} id={w.image} s={s} model={w.why === "Least certain"} /></Picture><div className="caption"><Shot id={w.image} /><span>{w.why === "Least certain" ? w.sure.toFixed(2) : w.why}</span></div></>; }} />
      </div>
      <aside className="panel" data-panel>
        <Section name="Proposals">{p.proposals.filter((q) => v.captures.some((c) => c.id === q.capture)).map((q) => <div key={q.id} className={`over-it ${q.id === here.of ? "on" : ""}`}><span>{nameOf(p, ref("capture", q.capture))}</span><span className="soft">{`${subjectName(p, q.subject)}, ${several(q.images.length, "image")}`}</span>{ofThing(states, ref("proposals", q.id)).map((s) => <Says key={s.key} s={s} />)}</div>)}</Section>
        {p.flags.length > 0 && <Section name="Flags">{p.flags.filter((f) => v.captures.some((c) => c.id === whereOf(f.image)[0])).map((f) => <div key={f.id} className="over-it"><Name of={ref("flag", f.id)} /><span className="soft">{`${personName(p, f.by)}, ${day(f.on)}`}</span>{ofThing(states, ref("flag", f.id)).map((s) => <Says key={s.key} s={s} plain />)}</div>)}</Section>}
        {p.queue && <><Row name="Built with"><Name of={ref("model", p.queue.model)} /></Row><Row name="Built">{day(p.queue.on)}</Row></>}
      </aside>
    </div>
  );
}

const DRAWN = { box: "With boxes", polygon: "With polygons", point: "With points", "whole image": "The whole image" };
export function Subjects() {
  const { p, here, states } = useAll();
  const rows = needsFirst(p.subjects, states, (s) => ref("subject", s.id));
  const s = rows.find((x) => x.id === here.of) ?? rows[0];
  useHand(s ? ref("subject", s.id) : null);
  if (!s) return <Empty states={ofPage(states)} />;
  const own = p.labelings.filter((l) => l.subject === s.id);
  const total = (x: Subject) => p.labelings.filter((l) => l.subject === x.id).reduce((n, l) => n + labelsIn(p, l).n, 0);
  const told = states.filter((x) => x.on?.kind === "subject");
  const whole = s.drawn === "whole image";
  const levels = p.traits.find((t) => t.subject === s.id && t.levels.length === s.values.length)?.levels ?? [];
  const first = examplesOf(p, s, s.values.length ? s.values.length - 1 : -1, 3)[0]?.id;
  return (
    <div className="three">
      <nav className="side-list wide" aria-label="Subjects">
        {ofPage(states).map((x) => <h3 key={x.key}><Says s={x} plain /></h3>)}
        {rows.map((x) => <button type="button" key={x.id} aria-pressed={x === s} className={`row ${x === s ? "on" : ""}`} onClick={() => turn({ of: x.id }, true)}><i className="mark" style={{ background: x.color }} />{ofThing(told, ref("subject", x.id)).filter((z) => z.key !== "Subject/the whole image").map((z) => <Says key={z.key} s={{ ...z, go: undefined }} plain />)}<span className="n">{count(total(x))}</span></button>)}
      </nav>
      <div className="col">
        <div className="head-row"><h1>{nameOf(p, ref("subject", s.id))}</h1><div className="facts"><span className="fact">{ofThing(told, ref("subject", s.id)).some((z) => z.key === "Subject/the whole image") ? ofThing(told, ref("subject", s.id)).filter((z) => z.key === "Subject/the whole image").map((z) => <Says key={z.key} s={z} plain />) : DRAWN[s.drawn]}</span>{own.length > 0 && <span className="fact">{several(total(s), "label")}</span>}</div></div>
        <div className={`values-of ${whole ? "" : "beside"}`}>
          {!whole && first && <div className="on-image"><Marked id={first} s={s} wide={1000} /><div className="caption"><Shot id={first} /></div></div>}
          {(s.values.length ? s.values : [{ id: s.id, name: s.name, key: "", color: s.color }]).map((x, i) => { const z = ofThing(states, ref("page", x.id)); return (
            <figure key={x.id}><div className="some">{examplesOf(p, s, s.values.length ? i : -1, 3).length ? [0, 1, 2].map((nth) => <Example key={nth} s={s} value={s.values.length ? i : -1} nth={nth} of={3} />) : <span className="picture none-there"><i>None on an image yet</i></span>}</div><figcaption><i className="key" style={{ background: x.color }}>{x.key}</i><b>{levels[i] && levels[i] !== x.name ? levels[i] : x.name}</b><span className="grow" />{z.filter((y) => y.title).map((y) => <Says key={y.key} s={y} plain />)}<Command name="Change color" on={ref("subject", s.id)} look="icon" /></figcaption>{z.filter((y) => !y.title).map((y) => <div key={y.key} className="told"><Says s={y} /></div>)}</figure>); })}
        </div>
      </div>
      <Panel of={ref("subject", s.id)} />
    </div>
  );
}

export function Labels() {
  const { p, here, v, states } = useAll();
  const every = labelingsIn(p, v);
  const value = here.subject && here.find ? index(p).subject.get(here.subject)?.values.findIndex((x) => x.name === here.find) : undefined;
  const all = needsFirst(every.filter((l) => (!here.subject || l.subject === here.subject) && (here.find !== "TCIP Agent" || l.byAgent > 0) && (here.find !== "no image" || l.strange > 0)), states, (l) => ref("labeling", l.id));
  const l = all.find((x) => x.id === here.of) ?? all[0];
  useHand(l ? ref("labeling", l.id) : null);
  if (!every.length) return <Empty states={ofPage(states)} />;
  const s = l && index(p).subject.get(l.subject);
  const c = l && index(p).capture.get(l.capture);
  const people = new Map<string, number>();
  for (const x of every) { const byAgent = Math.min(x.byAgent, x.images.length); people.set(x.by, (people.get(x.by) ?? 0) + x.images.length - byAgent); if (byAgent) people.set("agent", (people.get("agent") ?? 0) + byAgent); }
  return (
    <div className="two">
      <div className="col">
        <Head states={states} at={(x) => x.go?.find === here.find && !!here.find}><Filtered /></Head>
        <List<Labeling> label="Labels" first="Subject" rows={all} refOf={(x) => ref("labeling", x.id)} states={states} hand={l?.id} before={[{ name: " ", w: 10, get: (x) => <i className="mark" style={{ background: index(p).subject.get(x.subject)?.color }} /> }]} columns={[
          { name: "Completed", get: (x) => <span className="with-bar"><Bar share={x.completed / x.images.length} /><i>{`${count(x.completed)} of ${count(x.images.length)}`}</i></span> }, { name: "By", get: (x) => <Who id={x.by} /> },
          { name: value !== undefined && value >= 0 ? (here.find as string) : "Labels", n: true, get: (x: Labeling) => count(value !== undefined && value >= 0 ? labelsIn(p, x).by[value] : labelsIn(p, x).n) }, { name: "Not reviewed", n: true, get: (x) => (x.byAgent ? <Link to={{ page: "annotate/queue" }}>{count(unreviewed(p, x))}</Link> : "") },
        ]} />
      </div>
      {l && s && c && (
        <Panel of={ref("labeling", l.id)} title={nameOf(p, ref("subject", s.id))} picture={<Picture id={imageId(c.id, l.images[0])} wide={420}><Marks p={p} id={imageId(c.id, l.images[0])} s={s} /></Picture>}>
          {s.values.length > 0 && <div className="counts">{s.values.map((x, i) => { const n = labelsIn(p, l).by[i]; return <div key={x.id} className="run-row"><span><i className="key" style={{ background: x.color }}>{x.key}</i>{x.name}</span><i>{count(n)}</i><Bar share={n / Math.max(1, ...labelsIn(p, l).by)} tone={x.color} /></div>; })}</div>}
          {l.second && <Row name="Also by"><Who id={l.second.by} />{`, ${l.second.images - l.second.differ} of ${l.second.images} the same`}</Row>}
          {l.strange > 0 && <Row name="No image">{`${l.strange} rows of its file`}</Row>}
          {people.size > 1 && <Section name="Images labeled by">{[...people].sort((a, b) => b[1] - a[1]).map(([id, n]) => <div key={id} className="row"><Who id={id} /><span className="n">{count(n)}</span></div>)}</Section>}
        </Panel>
      )}
    </div>
  );
}
