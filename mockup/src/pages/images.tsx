/** The page of the images in view. */
import { useMemo } from "react";

import { go, turn } from "../app/store";
import { Field } from "../draw/Field";
import { Picture } from "../draw/Picture";
import { rematched, type Camera, type Capture, captureYear, type Dataset, day, type Flight, imageAt, imageId, imageOf, type ImageNote, index, nameOf, orchardName, personName, plotName, type Program, type Raster, ref, type Ref, type Sample, whereOf, yearOf, onSide } from "../program";
import { asksFor, imagesIn, lost, ofPage, ofThing, type State, firstStep } from "../states";
import { Filtered, List, needsFirst, Panel, Row, useHand, Gallery } from "../ui/parts";
import { Command, Link, Name, Says, Shot } from "../ui/said";
import { count, several } from "../words";
import { Empty, Next, useAll } from "./kit";

/** The notes a filter holds the images to, and what each says in its row. */
const FINDS: [string, (n: ImageNote) => unknown, string][] = [
  ["unreadable", (n) => n.unreadable, "Unreadable"], ["no date", (n) => n.undated, "No capture date"], ["not matched", (n) => n.unmatched === "never", "Not matched"], ["unmatched", (n) => n.unmatched === "none near", "Match no plant"], ["no scale", (n) => n.scale === "none", "No scale"],
  ["scale not reviewed", (n) => n.scale === "by agent", "Scale not reviewed"], ["one plant along", (n) => n.plant?.better, "Match is better one plant along"], ["blurred", (n) => n.blurred, "Blurred or dark"], ["removed", (n) => n.removed, "Removed"],
];
/** What is wrong with an image, in words. */
const saysOf = (n: ImageNote): string => FINDS.filter(([, test]) => test(n)).map(([, , words]) => words).join(", ");

/** Every image in view as its id, made as a row only when it is looked at. */
function idsIn(p: Program, captures: Capture[], find?: string): string[] {
  const test = FINDS.find(([name]) => name === find)?.[1];
  const held = new Set(captures.map((c) => c.id));
  const side = onSide(p, find);
  if (side) return [...side].filter((id) => held.has(whereOf(id)[0]));
  if (test) return [...p.notes].filter(([id, n]) => held.has(whereOf(id)[0]) && test(n)).map(([id]) => id);
  const some = find === "unknown camera" ? captures.filter((c) => !index(p).camera.get(c.camera)?.known) : captures;
  const out = find === "matched" ? (n: ImageNote) => n.unmatched : find === "with a scale" ? (n: ImageNote) => n.scale === "none" : null;
  const sized = find === "with a scale" ? some.filter((c) => p.traits.some((t) => t.kind === "size" && index(p).subject.get(t.subject ?? "")?.scene === c.scene)) : some;
  const all = sized.flatMap((c) => Array.from({ length: c.count }, (_, i) => imageId(c.id, i)));
  return out ? all.filter((id) => { const n = p.notes.get(id); return !n || !out(n); }) : all;
}

const KINDS: Record<string, Raster["kind"][]> = { orthomosaic: ["Orthomosaic"], height: ["Canopy height model", "Surface model", "Ground model"], cloud: ["Point cloud"]};

/** The images in view, by dataset, capture, orchard or image. */
export function Images() {
  const { p, here, v, states } = useAll();
  const dataset = !here.by && here.of ? here.of : undefined;
  const by = here.by === "dataset" ? "dataset" : (here.by ?? (dataset ? "capture" : "dataset"));
  const { capture, dataset: datasets, camera } = index(p);
  const only = by === "image" && here.of && capture.has(here.of) ? here.of : undefined;
  const captures = useMemo(() => v.captures.filter((c) => (!dataset || c.dataset === dataset) && (!only || c.id === only)), [v, dataset, only]);
  const rows = useMemo(() => {
    if (by === "dataset") return needsFirst(p.datasets.filter((d) => v.whole || v.captures.some((c) => c.dataset === d.id) || d.state === "unreadable"), states, (d) => ref("dataset", d.id));
    if (by === "capture") return needsFirst([...captures].reverse(), states, (c) => ref("capture", c.id));
    if (by === "flight") return p.flights.filter((f) => f.orchards.some((o) => v.ids.has(o)) && v.years.includes(yearOf(f.day)));
    if (by === "camera") return p.cameras.filter((k) => v.captures.some((c) => c.camera === k.id));
    if (by === "sample") { const seen = new Set(v.captures.map((c) => c.id)); return p.samples.filter((s) => seen.has(s.capture) && (here.find === "of an accession" ? !s.plant && s.accession : here.find === "no plant" ? !s.plant && !s.accession : true)); }
    return KINDS[by] ? p.rasters.filter((r) => KINDS[by].includes(r.kind) && v.ids.has(r.orchard) && v.years.includes(yearOf(r.day))) : [];
  }, [p, by, captures, states, v, here.find]);
  const ids = useMemo(() => (by === "image" ? idsIn(p, captures, here.find) : []), [p, by, captures, here.find]);
  const at = by === "image" ? (here.at && ids.includes(here.at) ? here.at : ids[0]) : undefined;
  const inHand = by === "image" ? undefined : ((rows as { id: string }[]).find((x) => x.id === here.of) ?? rows[0]);
  const kind = KINDS[by] ? "raster" : by;
  const hand: Ref | null = at ? ref("image", at) : inHand ? (dataset ? ref("capture", here.at && captures.some((c) => c.id === here.at) ? here.at : inHand.id) : ref(kind as "dataset", inHand.id)) : null;
  useHand(hand);
  const page = ofPage(states);
  if (!p.datasets.length) return <Empty states={page} />;
  const facts = page.filter((s) => !asksFor(s) && !(s.go && s.go.find));
  const lower = page.filter((s) => !asksFor(s) && s.go?.find);
  const asks = page.filter(asksFor);
  const on = (s: State) => (here.find ? s.go?.find === here.find && s.go?.by === by : s.go?.by === by && !s.go?.find);
  const line = (s: State, i: number) => <div key={`${s.key}${i}`} className={`row ${on(s) ? "on" : ""}`}><Says s={s} plain={!asksFor(s)} /></div>;
  const held = hand?.kind === "capture" ? capture.get(hand.id) : undefined;
  const pick = (id: string) => turn(dataset ? { at: id } : { of: id }, true);
  return (
    <div className="three">
      <nav className="side-list" aria-label="Images">
        {facts.map(line)}
        {lower.length > 0 && <div className="space" />}{lower.map(line)}
        {asks.length > 0 && <div className="space" />}{asks.map(line)}
        {firstStep(p) && <><div className="space" /><h2 className="small-head">Next</h2><Next step={firstStep(p)} /></>}
      </nav>
      <div className="col">
        {(dataset || only || here.find) && <div className="head-row low">{(dataset || only) && <h1>{nameOf(p, dataset ? ref("dataset", dataset) : ref("capture", only as string))}</h1>}<Filtered />{by === "image" && <span className="soft">{count(ids.length)}</span>}</div>}
        {by === "dataset" && <div className="rows sets">{(rows as Dataset[]).map((d) => <OneSet key={d.id} p={p} d={d} captures={v.captures.filter((c) => c.dataset === d.id)} states={ofThing(states, ref("dataset", d.id))} on={d.id === inHand?.id} />)}</div>}
        {by === "capture" && <List<Capture> label="Date" rows={rows as Capture[]} refOf={(c) => ref("capture", c.id)} states={states} hand={hand?.id} onHand={(c) => pick(c.id)} columns={[
          { name: "Camera", get: (c) => <Name of={ref("camera", c.camera)} /> }, { name: "From", get: (c) => (c.flight ? <Name of={ref("flight", c.flight)}>Drone</Name> : words(c.from)) }, { name: "Plants", n: true, get: (c) => count(c.plants.filter(Boolean).length) }, { name: "Images", n: true, get: (c) => <Link to={{ page: "project/images", by: "image", of: c.id }}>{count(c.count)}</Link> },
        ]} />}
        {by === "flight" && <List<Flight> label="Flight" rows={rows as Flight[]} refOf={(f) => ref("flight", f.id)} states={states} hand={inHand?.id} columns={[{ name: "Orchards", get: (f) => <span className="told">{f.orchards.map((o) => <Name key={o} of={ref("orchard", o)} />)}</span> }, { name: "Images", n: true, get: (f) => count(imagesIn(p.captures.filter((c) => c.flight === f.id))) }]} />}
        {by === "camera" && <List<Camera> label="Camera" rows={rows as Camera[]} refOf={(k) => ref("camera", k.id)} states={[]} hand={inHand?.id} columns={[{ name: "Image size", get: (k) => k.size.join(" × ") }, { name: "Images", n: true, get: (k) => count(imagesIn(v.captures.filter((c) => c.camera === k.id))) }]} />}
        {by === "sample" && <List<Sample> label="Sample" rows={rows as Sample[]} refOf={(s) => ref("sample", s.id)} states={[]} hand={inHand?.id} columns={[{ name: "Plant", get: (s) => (s.plant ? <Name of={ref("plant", s.plant)} /> : <span className="faint">None</span>) }, { name: "Accession", get: (s) => (s.accession ? <Name of={ref("accession", s.accession)} /> : <span className="faint">None</span>) }, { name: "Image", get: (s) => <Name of={ref("image", imageId(s.capture, s.i))} /> }]} />}
        {KINDS[by] && <List<Raster> label="Layer" rows={rows as Raster[]} refOf={(r) => ref("raster", r.id)} states={states} hand={inHand?.id} columns={[{ name: "Scale", get: (r) => `${r.cm} cm per pixel` }, { name: "Coordinate system", get: (r) => r.map ?? <span className="faint">Not stated</span> }, { name: "Flight", get: (r) => <Name of={ref("flight", r.flight)} /> }]} />}
        {by === "image" && <Gallery<string> label="Images" all={ids} keyOf={(x) => x} hand={at} onHand={(x) => turn({ at: x }, true)} onOpen={(x) => go({ page: "annotate/image", of: x })} card={(id) => <><Picture id={id} wide={320} /><OneImage p={p} id={id} /></>} />}
      </div>
      {hand && (
        <Panel of={hand} picture={hand.kind === "image" ? <Picture id={hand.id} wide={420} /> : held ? <Picture id={imageId(held.id, Math.min(6, held.count - 1))} wide={420} /> : hand.kind === "dataset" && p.captures.some((c) => c.dataset === hand.id) ? <Picture id={firstOf(p.captures.filter((c) => c.dataset === hand.id).slice(-1)[0])} wide={420} /> : hand.kind === "camera" ? <Picture id={firstOf(p.captures.filter((c) => c.camera === hand.id).slice(-1)[0])} wide={420} /> : hand.kind === "raster" || hand.kind === "flight" ? <Field still mosaic={by !== "height" && by !== "cloud"} orchard={index(p).orchard.get(hand.kind === "raster" ? (index(p).raster.get(hand.id) as Raster).orchard : (index(p).flight.get(hand.id) as Flight).orchards[0]) as never} /> : hand.kind === "sample" ? <Picture id={imageId((index(p).sample.get(hand.id) as Sample).capture, (index(p).sample.get(hand.id) as Sample).i)} wide={420} /> : undefined}>
          {hand.kind === "dataset" && <><Row name="Folder">{datasets.get(hand.id)?.folder}</Row><Row name="Crops">{datasets.get(hand.id)?.crops.map((c) => index(p).crop.get(c)?.name).join(", ")}</Row><Row name="Dates"><Link to={{ page: "project/images", of: hand.id }}>{p.captures.filter((c) => c.dataset === hand.id).length}</Link></Row><Row name="Imported">{day(datasets.get(hand.id)?.read ?? "")}</Row></>}
          {held && <><Row name="From">{words(held.from)}</Row><Row name="Taken by"><Name of={ref("person", held.by)} /></Row><Row name="Images"><Link to={{ page: "project/images", by: "image", of: held.id }}>{count(held.count)}</Link></Row><Row name="Year">{captureYear(p, held)}</Row></>}
          {hand.kind === "camera" && <Row name="Image size">{camera.get(hand.id)?.size.join(" × ")}</Row>}
          {hand.kind === "image" && <ImageRows p={p} id={hand.id} />}
          {hand.kind === "image" && rematched(p, hand.id) && <div className="acts-in"><Command name="Compare" on={hand} look="small" /></div>}
          {hand.kind === "raster" && (() => { const r = index(p).raster.get(hand.id) as Raster; return <><Row name="Scale">{`${r.cm} cm per pixel`}</Row><Row name="Heights">{r.above ? `Above ${r.above}` : null}</Row><Row name="Off the plant positions by">{`${r.off.toFixed(1)} m`}</Row></>; })()}
        </Panel>
      )}
    </div>
  );
}
/** The pictures a dataset is shown by: its dates and scenes spread over the width, the newest first. */
function shownOf(p: Program, captures: Capture[], most: number): string[] {
  const scenes = new Map<string, Capture[]>();
  for (const c of [...captures].sort((a, b) => (a.day < b.day ? 1 : -1))) if (!lost(p, [c]).length) scenes.set(`${c.orchard}/${c.scene}`, [...(scenes.get(`${c.orchard}/${c.scene}`) ?? []), c]);
  const all: string[] = [];
  for (let k = 0; all.length < most && k < 40; k += 1) for (const own of scenes.values()) { const c = own[k % own.length]; const i = 6 + Math.floor(k / own.length) * 29; if (all.length < most && i < c.count) all.push(imageId(c.id, i)); }
  return [...new Set(all)];
}
/** One dataset: its name, what it holds, what is true of it, and its pictures. */
function OneSet({ p, d, captures, states, on }: { p: Program; d: Dataset; captures: Capture[]; states: State[]; on: boolean }) {
  const shown = shownOf(p, captures, 12);
  return (
    <section className={`set ${on ? "on" : ""}`} data-row={d.id} onClick={() => turn({ of: d.id, by: "dataset" }, true)} onDoubleClick={() => go({ page: "project/images", of: d.id })}>
      <header><h2>{states.filter((s) => s.title).map((s) => <Says key={s.key} s={s} plain />)}{!states.some((s) => s.title) && <Name of={ref("dataset", d.id)} />}</h2><span className="soft">{spanOfDays(captures)}</span><span className="soft" data-images>{!imagesIn(captures) && d.state !== "here" ? "Images not known" : several(imagesIn(captures), "image")}</span><span className="told">{states.filter((s) => !s.title).map((s, i) => <Says key={i} s={s} short />)}</span></header>
      {shown.length > 0 && <div className="strip-of">{shown.map((id) => <Picture key={id} id={id} wide={320} />)}</div>}
    </section>
  );
}
/** The image that stands for a capture. */
const firstOf = (c: Capture): string => imageId(c.id, Math.min(6, c.count - 1));
/** How a capture was taken, in a word. */
const words = (from: Capture["from"]): string => ({ hand: "Handheld", "golf cart": "Cart", drone: "Drone", lab: "Bench" })[from];
/** The days of some captures, as one day or from one to another. */
function spanOfDays(all: Capture[]): string {
  const days = all.map((c) => c.day).sort();
  return !days.length ? "" : days.length === 1 || days[0] === days[days.length - 1] ? day(days[0]) : `${day(days[0])} to ${day(days[days.length - 1])}`;
}
/** What is under a picture: its name and date, the plant it is of, and what is wrong with it. */
function OneImage({ p, id }: { p: Program; id: string }) {
  const image = imageOf(p, id);
  const n = p.notes.get(id);
  const wrong = n ? saysOf(n) : "";
  return <div className="caption">{image && !n?.undated ? <Shot id={id} /> : <span className="pic-name"><Name of={ref("image", id)} /></span>}<span className={wrong ? (n?.unreadable || n?.unmatched || n?.undated ? "warn" : "soft") : ""}>{wrong || (image && (image.plants.length === 1 ? plotName(index(p).plant.get(image.plants[0]) as never) : image.plants.length ? several(image.plants.length, "plant") : "No plant"))}</span></div>;
}
/** The rows of one image: its file, capture, size and notes. */
function ImageRows({ p, id }: { p: Program; id: string }) {
  const image = imageAt(p, index(p).capture.get(whereOf(id)[0]) as Capture, whereOf(id)[1]);
  const c = index(p).capture.get(image.capture) as Capture;
  return (
    <>
      <Row name="Plants">{image.plants.slice(0, 4).map((x) => <Name key={x} of={ref("plant", x)}>{plotName(index(p).plant.get(x) as never)}</Name>)}{image.plants.length > 4 ? ` ${image.plants.length - 4} more` : ""}{!image.plants.length && "None"}</Row>
      <Row name="Orchard">{c.orchard ? <Name of={ref("orchard", c.orchard)}>{orchardName(p, c.orchard)}</Name> : "None yet"}</Row>
      <Row name="Status">{saysOf(image.note)}</Row>
      {image.note.removed && <Row name="Removed">{`${personName(p, image.note.removed.by)}, ${day(image.note.removed.on)}: ${image.note.removed.why}`}</Row>}
    </>
  );
}
