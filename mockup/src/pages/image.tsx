import { ChevronDown, CircleCheck, Eye, EyeOff, Flag as FlagIcon } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { go, turn, useApp } from "../app/store";
import { acceptAll, answersOn, nextLayer, reshape, sayFlag, setColor, setValue } from "../canvas/edit";
import { plantOf } from "../canvas/hand";
import { Stage } from "../canvas/Stage";
import { filtersOf, type Front, frontOf, heldTo, isOff, paint, tintsOf } from "../canvas/view";
import { type CommandName } from "../commands/registry";
import { Picture } from "../draw/Picture";
import {
  type Capture, day, imageAt, imageOf, index, type Item, labelingOn, type Layer, nameOf, notShown, openFlag, orchardName, PALETTE, personName, plantImages, plotName, type Program, ref, type Subject, whereOf, wholeValue,
} from "../program";
import { asksFor, firstImage, ofPage, ofThing, type State } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Row, useHand } from "../ui/parts";
import { Command, Facts, Name, Needs, Says, Who } from "../ui/said";
import { several } from "../words";
import { Empty, useAll } from "./kit";
import { Mosaic } from "./mosaic";

/** One image on the canvas, with its tools, its layers and the strip that goes through what is drawn on it. */

const TOOLS: CommandName[][] = [["Select", "Pan"], ["Box", "Polygon", "Point", "Freehand", "Snap", "Cut", "Add point", "Remove point", "Merge boxes"], ["Delete"]];
export const Tools = ({ of = TOOLS }: { of?: CommandName[][]}) => <div className="tools" data-tools>{of.map((group, i) => <div key={i}>{group.map((x) => <Command key={x} name={x} look="icon" />)}</div>)}</div>;

/** The images of the date in hand, drawn as they come into view, with the ones that are completed marked. */
function Film({ c, at, s }: { c: Capture; at: number; s: Subject | null }) {
  const p = useApp((x) => x.program);
  const box = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState(0);
  const tall = 70;
  const l = s ? p.labelings.find((x) => x.capture === c.id && x.subject === s.id) : undefined;
  const done = new Set(l?.images.slice(0, l.completed));
  useEffect(() => { const el = box.current as HTMLDivElement; if (at * tall < el.scrollTop || (at + 1) * tall > el.scrollTop + el.clientHeight) el.scrollTop = at * tall - el.clientHeight / 2 + tall / 2; }, [at, c.id]);
  return (
    <div ref={box} className="film" onScroll={(e) => setFrom(Math.max(0, Math.floor(e.currentTarget.scrollTop / tall) - 2))}>
      <div style={{ height: c.count * tall, position: "relative" }}>
        {Array.from({ length: Math.min(18, c.count - from) }, (_, k) => from + k).map((i) => {
          const image = imageAt(p, c, i);
          return (
            <button type="button" key={i} aria-label={`${image.name}${done.has(i) ? ", completed" : ""}`} aria-current={i === at ? "true" : undefined} className={`shot ${i === at ? "on" : ""}`} style={{ top: i * tall }} onClick={() => turn({ of: image.id, at: undefined })}>
              <Picture id={image.id} wide={110} opens={false} />
              <span>{image.name.replace(".jpg", "")}{done.has(i) && <CircleCheck className="i good" />}{p.flags.some((f) => f.image === image.id && !f.resolved) && <FlagIcon className="i" />}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
/** The date in hand, and the others its orchard was photographed the same way on. */
function Dates({ p, c, s }: { p: Program; c: Capture; s: Subject | null }) {
  const all = p.captures.filter((x) => x.orchard === c.orchard && x.scene === c.scene);
  const done = (x: Capture) => p.labelings.filter((l) => l.capture === x.id && l.subject === s?.id).reduce((n, l) => n + l.completed, 0);
  return (
    <Menu label="Date" className="name strong" face={<><span className="words">{day(c.day)}</span><ChevronDown className="i" /></>}>
      {(close) => all.map((x) => <MenuItem key={x.id} name={day(x.day)} keys={`${done(x)} of ${x.count} completed`} checked={x === c} onPick={() => { close(); go({ page: "annotate/image", of: `${x.id}-1`, subject: s?.id }); }} />)}
    </Menu>
  );
}

const EyeAt = ({ of, name }: { of: string; name: string }) => {
  const off = useApp((x) => x.canvas.off);
  const hid = off.includes(of);
  return <button type="button" className="eye" aria-label={`${hid ? "Show" : "Hide"} ${name}`} aria-pressed={!hid} onClick={() => paint({ off: hid ? off.filter((x) => x !== of) : [...off, of] })}>{hid ? <EyeOff className="i" /> : <Eye className="i" />}</button>;
};
/** The colors a value or a subject can have, each a click. */
export function Colors({ s, value }: { s: Subject; value?: string }) {
  const rows = s.values.length ? s.values.filter((v) => !value || v.id === value) : [{ id: "", name: s.name, color: s.color }];
  return (
    <Menu label="Change color" command="Change color" dialog right>
      {(close) => <div className="colors">{rows.map((v) => <div key={v.id}><span>{v.name}</span><div>{PALETTE.map((x) => <button type="button" key={x} aria-label={`${v.name} ${x}`} aria-pressed={x === v.color} style={{ background: x }} onClick={() => { setColor(s.id, v.id || null, x); if (rows.length === 1) close(); }} />)}</div></div>)}</div>}
    </Menu>
  );
}
/** What else there is for this image: models, versions and proposals that are not among its layers. */
function AddLayer({ f }: { f: Front }) {
  const { canvas } = useApp.getState();
  const l = labelingOn(f.p, f.image.id, f.s.id);
  const models = notShown(f.p, f.c, f.image, f.s, f.layers);
  const out = f.p.proposals.filter((q) => canvas.out.includes(q.id) && !q.removed && q.subject === f.s.id && q.capture === f.c.id && q.images.includes(f.image.i));
  const versions = (l?.versions ?? []).slice(0, -1).filter((v) => !canvas.added.includes(`v:${l?.id}/${v.n}`));
  const add = (id: string, close: () => void) => { close(); const { added, out: gone } = useApp.getState().canvas; paint({ out: gone.filter((x) => x !== id), added: gone.includes(id) ? added : [...added, id] }); };
  return (
    <Menu label="Add layer" command="Add layer" right>
      {(close) => (
        <>
          {models.map((m) => <MenuItem key={m.id} name={`Model ${m.n}`} keys="Predictions" onPick={() => add(m.id, close)} />)}
          {out.map((q) => <MenuItem key={q.id} name={nameOf(f.p, ref("proposals", q.id))} keys="Proposals" onPick={() => add(q.id, close)} />)}
          {[...versions].reverse().map((v) => <MenuItem key={v.n} name={`Version ${v.n}, ${personName(f.p, v.by)}, ${day(v.on)}`} keys="Labels" onPick={() => add(`v:${l?.id}/${v.n}`, close)} />)}
          {models.length + out.length + versions.length === 0 && <p className="menu-none">Every layer of this image is here</p>}
        </>
      )}
    </Menu>
  );
}

/** The layers of an image in their groups, which are the key to its colors and turn on and off. */
function LayerList({ f, states }: { f: Front; states: State[] }) {
  const { p, c, s, image, whole, layers, item } = f;
  const { off, next, sure } = useApp((x) => x.canvas);
  const at = useApp((x) => x.here.at);
  const page = ofPage(states).filter((x) => !x.title);
  const pull = (key: string) => page.filter((x) => x.key === key);
  const l = labelingOn(p, image.id, s.id);
  const tints = tintsOf(f, off);
  const rating = whole && l ? s.values[wholeValue(p, c, image, s, null)]?.id : undefined;
  const now = whole ? rating : (item ? item.x.value : (next[s.id] ?? s.values[0]?.id));
  const subjects = p.subjects.filter((x) => x.scene === c.scene && x.crop === s.crop);
  const color = states.find((x) => x.key === "Colors/changed");
  const [labels, ...rest] = layers;
  const row = (x: Layer, title: ReactNode) => (
    <div key={x.id} className="row deep">
      {!whole && (x.shapes.length > 0 || isOff(x, off)) && <EyeAt of={x.id} name={x.model ? `Model ${x.model.n}` : "these"} />}<i className={`line ${x.kind === "proposals" ? "dashed" : ""}`} style={tints.has(x.id) ? { borderColor: tints.get(x.id) } : undefined} />{title}
      <span className="n">{whole ? s.values.find((v) => v.id === x.shapes[0]?.value)?.name : x.ran === false ? "" : x.shapes.filter((y) => !y.review || x.kind === "earlier").length}</span><Command name="Remove layer" on={ref(x.kind === "proposals" ? "proposals" : "model", x.id)} look="icon" />
    </div>
  );
  const of = (kind: Layer["kind"]) => rest.filter((x) => x.kind === kind);
  return (
    <section className="layers" aria-label="Layers">
      <div className="pane-head" data-state={color?.key}>
        <Menu label="Subject" className="name lead" face={<><b className="words">{s.name}</b>{subjects.length > 1 && <ChevronDown className="i" />}</>}>{(close) => subjects.map((x) => <MenuItem key={x.id} name={x.name} checked={x === s} onPick={() => { close(); paint({ also: [], editing: null, only: null }); turn({ subject: x.id, at: undefined }); }} />)}</Menu>
        <span className="grow" /><Colors s={s} /><AddLayer f={f} />
      </div>
      <div className="row group">{!whole && <EyeAt of="labels" name="labels" />}{pull("Label/one").concat(pull("Label/many")).map((x) => <Says key={x.key} s={x} plain />)}{!pull("Label/one").length && !pull("Label/many").length && "Labels"}</div>
      {s.values.map((x) => {
        const z = states.find((y) => y.on?.id === x.id && y.key.startsWith("Colors/"));
        return (
          <div key={x.id} className={`row deep value ${now === x.id ? "on" : ""}`}>
            {!whole && <EyeAt of={x.id} name={x.name} />}
            <button type="button" className="give" aria-pressed={now === x.id} data-set={x.key} data-tip={`${x.name}  ${x.key}`} onClick={() => setValue(x.id)}><i className="key" style={{ background: x.color }}>{x.key}</i>{z ? <Says s={z} plain bare /> : x.name}</button>
            {!whole && <span className="n">{labels.shapes.filter((y) => y.value === x.id).length}</span>}
          </div>
        );
      })}
      {!s.values.length && <div className="row deep"><i className="key" style={{ background: s.color }} />{s.name}<span className="n">{labels.shapes.length}</span></div>}
      {of("earlier").map((x) => row(x, <span className="words">{`Version ${x.version?.n}, ${day(x.version?.on ?? p.today)}`}</span>))}
      {of("proposals").length > 0 && <div className="row group">{!whole && <EyeAt of="proposals" name="proposals" />}{pull("Proposal/one").length ? pull("Proposal/one").map((x) => <Says key={x.key} s={x} plain />) : "Proposals"}</div>}
      {of("proposals").map((x) => row(x, ofThing(states, ref("proposals", x.id)).map((z) => <Says key={z.key} s={z} plain />)))}
      {of("predictions").length > 0 && <div className="row group">{!whole && <EyeAt of="predictions" name="predictions" />}Predictions</div>}
      {of("predictions").map((x) => row(x, ofThing(states, ref("model", x.id)).slice(0, 1).map((z) => <Says key={z.key} s={z} plain />)))}
      {!whole && of("predictions").some((x) => x.ran) && <label className="row deep sure"><span>{`From ${sure.toFixed(2)}`}</span><input type="range" min={0.5} max={0.95} step={0.05} value={sure} aria-label="Lowest confidence shown" onChange={(e) => paint({ sure: Number(e.target.value) })} /></label>}
      {image.plants.length > 1 && <div className={`row group ${at === "plants" ? "on" : ""}`}><button type="button" className="give" aria-pressed={at === "plants"} onClick={() => turn({ at: at === "plants" ? undefined : "plants" }, true)}>Plants</button><span className="n">{image.plants.length}</span></div>}
    </section>
  );
}

/** The answers two people gave, each with the button that takes it. */
function Answers({ f, states }: { f: Front; states: State[] }) {
  const all = useApp((x) => x.canvas.all);
  const l = labelingOn(f.p, f.image.id, f.s.id);
  const pair = l && answersOn(f.p, l, f.image.i);
  if (!l?.second || !pair) return null;
  return (
    <section className="answers" aria-label="Two answers">
      {ofPage(states).filter((x) => x.key === "Review/one image two people differ on").map((x) => <Says key={x.key} s={x} bare />)}
      {[l.by, l.second.by].map((id, i) => { const v = f.s.values.find((x) => x.id === pair[i]); return <div key={id} className="row"><i className="key" style={{ background: v?.color }}>{v?.key}</i><Who id={id} /><span className="grow" /><Command name="Use this" on={ref("person", id)} look="small" /></div>; })}
      {l.second.open > 1 && <button type="button" role="checkbox" aria-checked={all} className="tick" onClick={() => paint({ all: !all })}><i className="box" /><span>{`For all ${l.second.open} left`}</span></button>}
    </section>
  );
}

function ItemProps({ f, item, states }: { f: Front; item: Item; states: State[] }) {
  const { p, s, image } = f;
  const { x, n } = item;
  const one = openFlag(p, x.id);
  const on = plantOf(f, x);
  const plot = (id: string) => plotName(index(p).plant.get(id) as never);
  return (
    <>
      <Row name="Item">{`${n}, ${s.values.find((v) => v.id === x.value)?.name ?? s.name}`}</Row>
      <Row name="By">{index(p).model.get(x.by) ? <Name of={ref("model", x.by)} /> : <><Who id={x.by} />{`, ${day(x.on)}`}</>}</Row>
      {x.sure !== null && <Row name="Confidence">{x.sure.toFixed(2)}</Row>}
      {image.plants.length > 1 && on && <Row name="Plant">{item.layer.kind === "labels" ? <Menu label="Plant" className="name" face={<>{plot(on)}<ChevronDown className="i" /></>}>{(close) => image.plants.map((id) => <MenuItem key={id} name={plot(id)} checked={id === on} onPick={() => { close(); reshape(x.id, { plant: id }); }} />)}</Menu> : plot(on)}</Row>}
      {one && <FlagText id={one.id} text={one.text} by={personName(p, one.by)} />}
      <div className="told col-told">{states.map((z) => <Says key={z.key} s={z} />)}</div>
    </>
  );
}
/** A flag's own words, which can be written and changed. */
function FlagText({ id, text, by }: { id: string; text: string; by: string }) {
  const [now, setNow] = useState(text);
  useEffect(() => setNow(text), [id, text]);
  return <div className="flag-text"><FlagIcon className="i" /><input className="typed" aria-label="What is the question" placeholder={`${by} flagged it. Why?`} value={now} onChange={(e) => setNow(e.target.value)} onBlur={() => { if (now !== text) sayFlag(id, now); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></div>;
}
function ImageProps({ f }: { f: Front }) {
  const { p, c, image } = f;
  const own = p.flags.find((x) => x.image === image.id && !x.shape && !x.resolved);
  return (
    <>
      <Row name="Plants">{image.plants.length ? image.plants.slice(0, 4).map((x) => <Name key={x} of={ref("plant", x)}>{plotName(index(p).plant.get(x) as never)}</Name>) : "None"}</Row>
      <Row name="Orchard"><Name of={ref("orchard", c.orchard)}>{orchardName(p, c.orchard)}</Name></Row><Row name="Camera"><Name of={ref("camera", c.camera)} /></Row><Row name="Taken by"><Name of={ref("person", c.by)} /></Row>
      {own && <FlagText id={own.id} text={own.text} by={personName(p, own.by)} />}
    </>
  );
}
/** The same plant on its other dates, a picture each, those nearest in time. */
function OtherDates({ f }: { f: Front }) {
  const plant = f.image.plants.length === 1 ? index(f.p).plant.get(f.image.plants[0]) : undefined;
  if (!plant) return null;
  const dayOf = (id: string) => index(f.p).capture.get(whereOf(id)[0])?.day ?? "";
  const far = (id: string) => Math.abs(Date.parse(dayOf(id)) - Date.parse(f.c.day));
  const seen = new Set<string>([f.c.id]);
  const all = plantImages(f.p, plant).filter((x) => { if (seen.has(x.capture) || index(f.p).capture.get(x.capture)?.scene !== f.c.scene) return false; seen.add(x.capture); return true; });
  const near = [...all].sort((a, b) => far(a.id) - far(b.id)).slice(0, 6).sort((a, b) => (dayOf(a.id) < dayOf(b.id) ? -1 : 1));
  if (!near.length) return null;
  return <section className="others"><h3>{`${plotName(plant)} on other dates`}</h3><div>{near.map((x) => <button type="button" key={x.id} data-other={x.id} onClick={() => go({ page: "annotate/image", of: x.id, subject: f.s.id })}><Picture id={x.id} wide={160} opens={false} /><span>{day(dayOf(x.id))}</span></button>)}</div></section>;
}

/** The strip at the foot: which item is in hand, what is made of it, and how the image is seen. */
function Strip({ f }: { f: Front }) {
  const only = useApp((s) => s.canvas.only);
  const look = useApp((s) => s.look);
  const filters = filtersOf(f);
  const layer = nextLayer(f);
  const saved = f.image.note.labels === "not saved" ? "Not saved" : f.p.edited.has(`${f.image.id}/${f.s.id}`) ? "Saved" : "";
  const all: { id: string | null; name: string; has: (y: Item) => boolean }[] = [{ id: null, name: "All", has: () => true }, ...filters];
  return (
    <div className="foot" data-strip-foot>
      <div className="side">
        <Command name="Previous item" look="icon" /><Command name="Next item" look="icon" />
        <span className="count-of" data-count-of>{f.item ? <><b>{f.item.n}</b>{` of ${f.items.length}`}</> : several(heldTo(f, only).length, "item")}</span>
        <Menu label="Items to step through" className="name" tip="Items to step through" face={<>{filters.find((x) => x.id === only)?.name ?? "All"}<ChevronDown className="i" /></>}>
          {(close) => all.map((x) => <MenuItem key={x.id ?? "all"} name={x.name} keys={String(f.items.filter(x.has).length)} checked={x.id === only} onPick={() => { close(); paint({ only: x.id }); const first = f.items.find(x.has); if (x.id && first && !(f.item && x.has(f.item))) turn({ at: first.x.id }, true); }} />)}
        </Menu>
        <Command name="Previous flag" look="icon" /><Command name="Next flag" look="icon" />
      </div>
      <div className="rule-set">
        <Command name="Flag" look="icon" /><Command name="Resolve flag" look="icon" />
        {!f.whole && layer ? <Menu label="Accept all" command="Accept all" tip={layer.name} dialog>{(close) => <div className="sure-of"><p>{`Accept ${several(layer.open.length, "item")} of ${layer.name}?`}</p><button type="button" className="cmd main" onClick={() => { close(); acceptAll(); }}><span>Accept all</span></button></div>}</Menu> : <Command name="Accept all" look="icon" />}
        <Command name="Accept" /><Command name="Edit" /><Command name="Reject" />
      </div>
      <div className="side end"><span className="saved">{saved}</span><Command name="Previous image" look="icon" /><Command name="Next image" look="icon" /><Command name="Fit Height" look="icon" /><Command name="Fit Width" look="icon" /><Command name="Zoom to item" look="icon" /><span className="zoom">{Math.round(look.zoom * 100)}%</span></div>
    </div>
  );
}

export function Canvas() {
  const { p, here, v, states } = useAll();
  const { added, out, sure } = useApp((s) => s.canvas);
  const raster = index(p).raster.get(here.of ?? "");
  const id = here.of && !raster ? here.of : firstImage(p, v);
  const image = !raster && id ? imageOf(p, id) : null;
  useHand(raster ? ref("raster", raster.id) : image ? ref("image", image.id) : null);
  const f = useMemo(() => (raster ? null : frontOf(p, here, { added, out, sure })), [p, here, added, out, sure, raster]);
  if (raster) return <Mosaic r={raster} states={states} />;
  if (!image) return <Empty states={ofPage(states).filter((s) => !s.title)} />;
  const c = index(p).capture.get(image.capture) as Capture;
  const page = ofPage(states);
  const said = page.filter((x) => !x.title);
  const pull = (key: string) => said.filter((x) => x.key === key);
  const told = ["Label/one", "Label/many", "Capture date/how many are completed", "Completed/one", "Completed/none", "Proposal/one", "Review/one image two people differ on"];
  const props = states.find((x) => x.key === "Window layout/one");
  const l = f && labelingOn(p, image.id, f.s.id);
  const rating = f?.whole && l && image.note.labels !== "not loaded" ? f.s.values[wholeValue(p, c, image, f.s, null)] : undefined;
  return (
    <div className="canvas-page">
      <div className="film-col"><Dates p={p} c={c} s={f?.s ?? null} />{pull("Capture date/how many are completed").map((x) => <span key={x.key} className="soft small-note"><Says s={x} plain /></span>)}<Film c={c} at={image.i} s={f?.s ?? null} /></div>
      <div className="canvas-col">
        <div className="well"><Tools />{f ? <Stage f={f} whole={rating ? `${f.s.name}: ${rating.name}` : null} /> : <Picture id={image.id} wide={1600} opens={false} whole />}</div>
        {f && <Strip f={f} />}
      </div>
      <aside className="panel" data-panel>
        <h1 className="image-name">{page.filter((x) => x.title).map((x) => <Says key={x.key} s={x} plain />)}</h1>
        <Facts all={said.filter((x) => !asksFor(x) && !told.includes(x.key))} />
        <Needs all={said.filter((x) => asksFor(x) && !told.includes(x.key))} />
        <div className="facts low">{pull("Completed/one").concat(pull("Completed/none")).map((x) => <span key={x.key} className={`fact ${x.key === "Completed/one" ? "good" : ""}`}><Says s={x} plain bare /></span>)}</div>
        {f && <Answers f={f} states={states} />}
        {f && <LayerList f={f} states={states} />}
        <section className="props">
          {props && <h3><Says s={props} plain /></h3>}
          {f?.item ? <ItemProps f={f} item={f.item} states={ofThing(states, ref("label", f.item.x.id))} /> : f && <ImageProps f={f} />}
        </section>
        {f && <OtherDates f={f} />}
      </aside>
    </div>
  );
}
