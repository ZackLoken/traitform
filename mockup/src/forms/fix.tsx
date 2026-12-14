import { useRef, useState } from "react";

import { act, withOne } from "../app/act";
import { versionOf } from "../app/here";

import { Field, HUES } from "../draw/Field";
import { Picture } from "../draw/Picture";
import { day, imageAt, imageId, imagesOfPlant, index, nameOf, orchardName, type Plant, plotName, type Program, type Raster, type Ref, ref, whereOf, byPlot } from "../program";
import { Asks, DayPick, Finder, Form, Ways } from "../ui/Form";
import { Command } from "../ui/said";
import { count, several } from "../words";
import { done, imagesFor, livingOf, useAbout } from "./kit";

/** The dialogs that mend what is missing or wrong. One that asks a single thing is done when it is answered. */

/** Point a dataset or a file that moved to where it is now. */
export function Relink() {
  const { on } = useAbout();
  return !on || on.kind === "dataset" ? <RelinkFolder /> : <RelinkFile />;
}
/** The dialog that links a folder of images that was moved. */
function RelinkFolder() {
  const { p, on } = useAbout();
  const d = index(p).dataset.get(on?.id ?? "") ?? p.datasets.find((x) => x.state !== "here");
  const name = d?.name ?? "";
  const n = d ? p.captures.filter((c) => c.dataset === d.id).reduce((k, c) => k + c.count, 0) : 0;
  const pick = (id: string) => done(() => {
    if (id === "other") return;
    if (d) act("Relinked", ref("dataset", d.id), (q) => ({ datasets: withOne(q.datasets, d.id, { state: "here", place: "Backup drive", folder: `Backup drive/${d.name}`, why: undefined, moved: undefined, read: q.today }) }));
  })();
  return (
    <Form title={`Relink ${name}`}>
      <Finder name="Folders" where="Backup drive" value={undefined} onPick={(id) => { if (id !== "other") pick(id); }} all={[{ id: "it", name, folder: true, about: `${count(n)} images, the same` }, { id: "other", name: "Old copies", folder: true, about: "Different images" }]} />
      <p className="note-in">Select the folder it is in now</p>
    </Form>
  );
}

/** The dialog that links a file that was moved. */
function RelinkFile() {
  const { p, on, here } = useAbout();
  const r = on?.kind === "raster" ? index(p).raster.get(on.id) : p.rasters.find((x) => x.id === here.of) ?? p.rasters.find((x) => !x.here);
  const f = on?.kind === "file" ? p.files.find((x) => x.id === on.id) : undefined;
  const m = on?.kind === "model" ? index(p).model.get(on.id) : undefined;
  const e = on?.kind === "export" ? p.exports.find((x) => x.id === on.id) : undefined;
  const name = f?.name ?? (m ? `${nameOf(p, ref("model", m.id))}.pt` : e ? `${e.name}.csv` : r ? `${r.kind}, ${day(r.day)}.${r.kind === "Point cloud" ? "laz" : "tif"}` : "");
  return (
    <Form title="Relink">
      <Finder name="Files" where="Backup drive" onPick={(id) => { if (id !== "it") return; done(() => act("Relinked", m ? ref("model", m.id) : f ? ref("file", f.id) : e ? ref("export", e.id) : ref("raster", r?.id ?? ""), (q) => (m ? { models: withOne(q.models, m.id, { state: "here" }) } : f ? { files: withOne(q.files, f.id, { here: true }) } : e ? { exports: withOne(q.exports, e.id, { state: "saved" }) } : { rasters: withOne(q.rasters, r?.id ?? "", { here: true }) })))(); }} all={[{ id: "it", name, about: "The same file" }, { id: "other", name: `Copy of ${name}`, about: "Differs from it" }]} />
    </Form>
  );
}

/** Change the notes of some images. */
const setNotes = (p: Program, ids: string[], more: (n: ReturnType<Program["notes"]["get"]>) => object) => { const notes = new Map(p.notes); for (const id of ids) notes.set(id, { ...notes.get(id), ...more(notes.get(id)) }); return { notes }; };
/** The image of one id, or the capture of several. */
const ofImages = (ids: string[]): Ref => ref(ids.length === 1 ? "image" : "capture", ids.length === 1 ? ids[0] : whereOf(ids[0])[0]);

/** Put a good file in the place of an image that will not open. */
export function ReplaceFile() {
  const { p, on } = useAbout();
  const id = on?.kind === "image" && p.notes.get(on.id)?.unreadable ? on.id : [...p.notes].find(([, n]) => n.unreadable)?.[0] ?? "";
  const name = nameOf(p, ref("image", id));
  return (
    <Form title={`Replace ${name}`}>
      <Finder name="Files" where="This computer, Camera card" onPick={() => done(() => act("Replaced the file of", ref("image", id), (q) => setNotes(q, [id], () => ({ unreadable: undefined }))))()} all={[{ id: "it", name, about: `4.1 MB, taken ${day(index(p).capture.get(whereOf(id)[0])?.day ?? p.today)}` }, { id: "copy", name: name.replace(".", " copy."), about: "4.1 MB" }]} />
    </Form>
  );
}

/** The date of images that state none. */
export function SetCaptureDate() {
  const { p, about } = useAbout();
  const asked = imagesFor(p, about.filter((x) => x.kind === "image"));
  const ids = asked.length ? asked : [...p.notes].filter(([, n]) => n.undated).map(([id]) => id);
  const c = index(p).capture.get(whereOf(ids[0] ?? "-0")[0]);
  return (
    <Form title="Set capture date">
      <DayPick name={several(ids.length, "image")} value={undefined} upTo={p.today} near={c?.day} onPick={(x) => done(() => act(`Set capture date of ${several(ids.length, "image")} on`, ofImages(ids), (q) => setNotes(q, ids, () => ({ undated: undefined, day: x }))))()} />
      {c && <p className="note-in">{`Others in this folder: ${day(c.day)}`}</p>}
    </Form>
  );
}

/** Choose one of a few, which is the whole of the dialog. */
function OneOf({ title, name, note, all, onPick }: { title: string; name: string; note?: string; all: { id: string; name: string }[]; onPick: (id: string) => void }) {
  return <Form title={title}><Ways name={name} all={all} value={undefined} onPick={(x) => done(() => onPick(x))()} />{note && <p className="note-in">{note}</p>}</Form>;
}
/** The institution a form of Settings sets, where it is asked of the institution. */
const institutionOf = (p: Program, on: Ref | undefined) => (on?.kind === "institution" ? p.institution : null);
const MAPS = ["WGS 84, UTM 15N", "WGS 84, UTM 16N", "NAD83, UTM 15N", "WGS 84, degrees"];
/** Set when a year of the institution starts, which every year of its results is counted from. */
export function SetYearStart() {
  const { p } = useAbout();
  return p.institution ? <OneOf title="Set year start" name="When a year starts" note="Each result is of the year its images are taken in, from this day on" all={["01-01", "03-01", "07-01", "10-01", "12-01"].map((id) => ({ id, name: day(`${p.today.slice(0, 4)}-${id}`) }))} onPick={(yearStarts) => act("Set the year start of", ref("institution", "institution"), (q) => ({ institution: q.institution && { ...q.institution, yearStarts } }))} /> : null;
}
/** The dialog that sets the unit of the institution or of a table of reference measurements. */
export function SetUnit() {
  const { p, on } = useAbout();
  if (institutionOf(p, on)) return <OneOf title="Set unit" name="Unit of the institution" all={[{ id: "metric", name: "m, mm, cm and degrees" }]} onPick={() => act("Set the unit of", ref("institution", "institution"), (q) => ({ institution: q.institution && { ...q.institution, units: "metric" } }))} />;
  const r = p.references.find((x) => x.id === on?.id) ?? p.references.find((x) => x.unit === null);
  const t = index(p).trait.get(r?.trait ?? "");
  const some = r?.rows.slice(0, 4).map((x) => x.value).join(", ");
  return r ? <OneOf title="Set unit" name={`Unit of ${r.name}`} note={some && `First values: ${some}. The unit of ${t?.name} is ${t?.unit || "not stated"}.`} all={["mm", "cm", "m", "%", "g"].map((id) => ({ id, name: id }))} onPick={(unit) => act("Set the unit of", ref("reference", r.id), (q) => ({ references: withOne(q.references, r.id, { unit }) }))} /> : null;
}
/** The rasters with no map system: the one asked for, or every one of the orchard asked for or of the institution. */
const bareMaps = (p: Program, on: Ref | undefined): Raster[] => { const one = p.rasters.filter((r) => r.id === on?.id && !r.map); return one.length ? one : p.rasters.filter((r) => !r.map && (on?.kind !== "orchard" || r.orchard === on.id)); };
/** The dialog that sets the map system of the institution or of a raster. */
export function SetMapSystem() {
  const { p, on } = useAbout();
  if (institutionOf(p, on)) return <OneOf title="Set coordinate system" name="Coordinate system of the institution" all={MAPS.map((id) => ({ id, name: id }))} onPick={(map) => act("Set the coordinate system of", ref("institution", "institution"), (q) => ({ institution: q.institution && { ...q.institution, map } }))} />;
  const all = bareMaps(p, on);
  const ids = new Set(all.map((r) => r.id));
  const here = p.orchards[0]?.map;
  return all.length ? <OneOf title="Set coordinate system" name={all.length === 1 ? nameOf(p, ref("raster", all[0].id)) : several(all.length, "layer")} note={`Orchards: ${here}`} all={MAPS.map((id) => ({ id, name: id }))} onPick={(map) => act("Set coordinate system of", ref("raster", all[0].id), (q) => ({ rasters: q.rasters.map((r) => (ids.has(r.id) ? { ...r, map } : r)) }))} /> : null;
}
/** The dialog that sets the heights of a raster that has none. */
export function SetHeights() {
  const { p, on } = useAbout();
  const r = p.rasters.find((x) => x.id === on?.id && !x.above) ?? p.rasters.find((x) => !x.above && x.kind !== "Orthomosaic" && (on?.kind !== "orchard" || x.orchard === on.id));
  return r ? <OneOf title="Set heights" name={"Heights above"} note="Lowest 211 m, highest 217 m" all={[{ id: "ground", name: "Ground" }, { id: "sea level", name: "Sea level" }]} onPick={(above) => act("Set heights of", ref("raster", r.id), (q) => ({ rasters: withOne(q.rasters, r.id, { above: above as Raster["above"] }) }))} /> : null;
}
/** The dialog that matches an orchard to one of a plant database. */
export function MatchOrchard() {
  const { p, on } = useAbout();
  const o = index(p).orchard.get(on?.kind === "orchard" ? on.id : "") ?? p.orchards.find((x) => !x.found);
  const d = p.databases.find((x) => o?.crops.some((c) => index(p).crop.get(c)?.database === x.id)) ?? p.databases[0];
  return o && d ? <OneOf title="Match orchard" name={`${orchardName(p, o.id)} in ${d.name}`} all={[{ id: "a", name: `${o.name} field` }, { id: "b", name: `${o.name} nursery` }, { id: "none", name: "None of them" }]} onPick={(x) => { if (x !== "none") act("Matched", ref("orchard", o.id), (q) => ({ orchards: withOne(q.orchards, o.id, { found: true }) })); }} /> : null;
}

/** Whether plants are dead or were replaced, and since when. */
export function SetStatus() {
  const { p, on } = useAbout();
  const plants = livingOf(p, on);
  const [state, setState] = useState<"dead" | "replaced" | "alive">(plants.length && plants.every((x) => x.state === "dead") ? "alive" : "dead");
  const ids = new Set(plants.map((x) => x.id));
  const set = (since?: string) => done(() => act(`${state === "alive" ? "Set alive" : state === "dead" ? "Set dead" : "Set replaced"}:`, on ?? null, (q) => {
    const by = { by: q.me ?? "", on: q.today };
    if (state !== "replaced") return { plants: q.plants.map((x) => (ids.has(x.id) ? { ...x, state, since, setBy: by } : x)) };
    return { plants: q.plants.flatMap((x): Plant[] => { if (!ids.has(x.id)) return [x]; const id = `${x.id}-new`; return [{ ...x, state: "replaced", since, next: id, setBy: by }, { ...x, id, accession: null, state: "alive", since: undefined, next: undefined, setBy: by }]; }) };
  }))();
  return (
    <Form title={`Set status of ${plants.length === 1 ? plotName(plants[0]) : several(plants.length, "plant")}`} main="Save" onMain={state === "alive" ? () => set() : undefined}>
      <Ways name="Status" all={[{ id: "dead", name: "Dead" }, { id: "replaced", name: "Replaced" }, { id: "alive", name: "Alive" }]} value={state} onPick={setState} />
      {state !== "alive" && <DayPick name="Since" upTo={p.today} value={undefined} onPick={(x) => set(x)} />}
      {state === "replaced" && <p className="note-in">The new plant has the same plot, no accession yet</p>}
    </Form>
  );
}

/** The ways plants can be matched: what each does, what it needs, which is its cost in version 4, and why these images cannot take it. */
const WAYS: { id: string; name: string; about: string; needs: string; can: (p: Program, ids: string[]) => string | null }[] = [
  { id: "file name", name: "By file name", about: "012a.jpg is plot 12", needs: "Needs plot numbers in the file names", can: (p, ids) => { const c = index(p).capture.get(whereOf(ids[0] ?? "-0")[0]); return c && (c.taken || c.match === "file name") ? null : "No plot numbers in the file names"; } },
  { id: "position", name: "By position", about: "The plant next to the camera", needs: "Needs plant positions", can: (p, ids) => { const o = index(p).orchard.get(index(p).capture.get(whereOf(ids[0] ?? "-0")[0])?.orchard ?? ""); return !o?.placed ? "No plant positions yet" : null; } },
  { id: "table", name: "By a table", about: "Columns: image, plot", needs: "Needs a table of images and plots", can: () => null },
  { id: "tag", name: "By a code in the image", about: "Shown next to the plant", needs: "Needs a code in each image", can: () => "No codes in these images" },
  { id: "field app", name: "By the field app", about: "Set there when the image was taken", needs: "Needs the field app signed in", can: (p) => (p.app?.signedIn ? null : "The field app is not connected") },
];
/** Tie images to their plants, one way for all of them, with ten to look at first. */
export function MatchPlants() {
  const { p, about, here } = useAbout();
  const named = about.filter((x) => ["image", "capture", "dataset"].includes(x.kind));
  const asked = imagesFor(p, named.length === 1 && named[0].kind === "image" ? [ref("capture", whereOf(named[0].id)[0])] : named).filter((id) => p.notes.get(id)?.unmatched);
  const open = asked.length ? asked : [...p.notes].filter(([, n]) => n.unmatched).map(([id]) => id);
  const ids = open.length ? open.filter((id) => whereOf(id)[0] === whereOf(open[0])[0]) : imagesFor(p, [ref("capture", (p.captures.find((c) => c.dataset === here.of || c.id === here.of) ?? p.captures[0]).id)]);
  const c = index(p).capture.get(whereOf(ids[0])[0]);
  const v = versionOf(here.version, p.agentReady);
  const all = WAYS.map((w) => ({ id: w.id, name: w.name, about: w.can(p, ids) ?? (v === 4 ? `${w.about}. ${w.needs}` : w.about), why: w.can(p, ids) }));
  const suggested = all.find((w) => !w.why);
  const ways = v === 5 ? all.filter((w) => w === suggested) : v === 4 ? all.filter((w) => !w.why).slice(0, 3) : all;
  const [way, setWay] = useState<string | undefined>(suggested?.id);
  const [orchard, setOrchard] = useState(c?.orchard || (p.orchards[0]?.id ?? ""));
  const o = index(p).orchard.get(orchard);
  const tied = c && o && c.taken ? byPlot(p, [c], o) : null;
  const then = tied ? { ...p, ...tied } : { ...p, notes: new Map() };
  const first = (id: string) => { const [of, i] = whereOf(id); const x = then.captures.find((y) => y.id === of); return x ? imageAt(then, x, i).plants : []; };
  const found = ids.filter((id) => first(id).length);
  const match = way === "table" || way === "tag" ? "table" : way;
  return (
    <Form title="Match plants" main={`Match ${several(found.length, "image")}`} wide={760} why={!p.orchards.length ? "Add an orchard first" : !way ? "Select one of these first" : !found.length ? "No plots of this orchard in the file names" : null} onMain={done(() => { if (!c) return; act(`Matched ${several(found.length, "image")} on`, ref("capture", c.id), (q) => (c.taken && o ? byPlot(q, [c], o, match as typeof c.match) : { ...setNotes(q, ids, () => ({ unmatched: undefined })), captures: withOne(q.captures, c.id, { match: match as typeof c.match }) })); })}>
      {c && !c.orchard && p.orchards.length > 1 && <Ways name="Orchard" all={p.orchards.map((x) => ({ id: x.id, name: orchardName(p, x.id) }))} value={orchard} onPick={setOrchard} />}
      {v !== here.version && <p className="note-in">Agent is not set up on this computer</p>}
      <Ways name="Match by" tall all={ways} value={way} onPick={setWay} />
      {(v === 2 || v === 5) && suggested && <p className="note-in">{`Suggested: ${suggested.name}, the first way these images allow`}</p>}
      {v === 5 && <div className="pair"><Command name="Return" on={ref("page", "param:match")} look="small" /></div>}
      {way && <Asks name="First 10"><div className="ten">{ids.slice(0, 10).map((id) => { const x = index(p).plant.get(first(id)[0] ?? ""); return <figure key={id}><Picture id={id} wide={160} opens={false} /><figcaption>{nameOf(p, ref("image", id))}<b>{x ? plotName(x) : "None"}</b></figcaption></figure>; })}</div></Asks>}
    </Form>
  );
}

/** The image whose plant would be set: the one in hand, the last of the plant in hand, or the first with no plant near it. */
export function imageToPlace(p: Program, on: Ref | null): string | undefined {
  if (on?.kind === "image") return on.id;
  const x = index(p).plant.get(on?.kind === "plant" ? on.id : "");
  const last = x && imagesOfPlant(p, x).slice(-1)[0];
  if (last) return imageId(last.capture.id, last.at[0]);
  const all = [...p.notes].filter(([, n]) => n.unmatched);
  return (all.find(([, n]) => n.unmatched === "none near") ?? all[0])?.[0];
}
/** Say which plant an image shows, by a click on the field. */
export function SetPlant() {
  const { p, on } = useAbout();
  const of = index(p).plant.get(on?.kind === "plant" ? on.id : "");
  const own = of ? imagesOfPlant(p, of).reverse().flatMap((g) => g.at.map((i) => imageId(g.capture.id, i))).slice(0, 8) : [];
  const [picked, setPicked] = useState<string>();
  const id = picked ?? imageToPlace(p, on ?? null) ?? "";
  const c = index(p).capture.get(whereOf(id)[0]);
  const o = index(p).orchard.get(c?.orchard ?? "");
  if (!c || !o) return null;
  const now = imageAt(p, c, whereOf(id)[1]).plants;
  return (
    <Form title={`Set the plant of ${nameOf(p, ref("image", id))}`} wide={860}>
      {own.length > 1 && <Ways name="Image" all={own.map((x) => ({ id: x, name: `${nameOf(p, ref("image", x))}, ${day(index(p).capture.get(whereOf(x)[0])?.day ?? p.today)}` }))} value={id} onPick={setPicked} />}
      <div className="set-plant"><Picture id={id} wide={420} opens={false} /><Field orchard={o} lit={new Set(now)} color={() => HUES[0]} tell={(x) => (x.accession ? nameOf(p, ref("accession", x.accession)) : "")} onPick={(x) => done(() => act(`Set ${plotName(x).toLowerCase()} on`, ref("image", id), (q) => setNotes(q, [id], () => ({ unmatched: undefined, plant: { id: x.id, by: q.me ?? "" } }))))()} /></div>
      <p className="note-in">{now.length === 1 ? `Now ${plotName(index(p).plant.get(now[0]) as Plant)}. Select the plant in this image.` : "Select the plant in this image"}</p>
    </Form>
  );
}

/** Move a map onto the plants it shows, by two points dragged to where they belong. */
export function Align() {
  const { p, on, here } = useAbout();
  const r = p.rasters.find((x) => x.off > 0.5 && (x.id === on?.id || x.orchard === on?.id || x.id === here.of || x.orchard === here.of));
  const o = index(p).orchard.get(r?.orchard ?? "");
  const [by, setBy] = useState<[number, number][]>([[0, 0], [0, 0]]);
  const hold = useRef<{ i: number; x: number; y: number; from: [number, number] } | null>(null);
  if (!r || !o) return null;
  const [W, H] = [660, 360];
  const k = 34;
  const off: [number, number] = [r.off * 0.8 * k, r.off * 0.6 * k];
  const moved = by.map(([x, y]) => Math.hypot(x, y) > 2);
  const shift: [number, number] = moved[0] && moved[1] ? [(by[0][0] + by[1][0]) / 2, (by[0][1] + by[1][1]) / 2] : moved[0] ? by[0] : moved[1] ? by[1] : [0, 0];
  const left = Math.hypot(off[0] + shift[0], off[1] + shift[1]) / k;
  const [ax, ay] = [Math.max(62, Math.min(120, o.apart[0] * k)), Math.max(74, Math.min(130, o.apart[1] * k))];
  const spots = Array.from({ length: 60 }, (_, i): [number, number] => [40 + (i % 10) * ax, 40 + Math.floor(i / 10) * ay]).filter(([x, y]) => x < W && y < H);
  const points = [spots[1], spots[spots.length - 2]];
  return (
    <Form title="Align" main="Save" wide={720} why={moved.every(Boolean) ? null : moved.some(Boolean) ? "Move the other circle to its plant" : "Move both circles to their plants"} onMain={done(() => act("Aligned", ref("raster", r.id), (q) => ({ rasters: q.rasters.map((x) => (x.flight === r.flight && x.orchard === r.orchard ? { ...x, off: Number(Math.max(0.02, left).toFixed(2)) } : x)) })))}>
      <p>{`${nameOf(p, ref("raster", r.id))}: ${left.toFixed(1)} m off the plant positions`}</p>
      <svg width={W} height={H} className="align" data-align onPointerMove={(e) => { const h = hold.current; if (h) setBy(by.map((x, i) => (i === h.i ? [h.from[0] + e.clientX - h.x, h.from[1] + e.clientY - h.y] : x))); }} onPointerUp={() => { hold.current = null; }}>
        <rect width={W} height={H} className="soil" />
        {spots.map(([x, y], i) => <circle key={i} cx={x + off[0] + shift[0]} cy={y + off[1] + shift[1]} r={Math.min(ax, ay) * 0.3} className="crown" />)}
        {spots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={5} className="stands" />)}
        {points.map(([x, y], i) => <g key={i} data-point={i} data-x={x + off[0] + by[i][0]} data-y={y + off[1] + by[i][1]} data-to-x={x} data-to-y={y} className={`pull ${moved[i] ? "set" : ""}`} onPointerDown={(e) => { (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId); hold.current = { i, x: e.clientX, y: e.clientY, from: by[i] }; }}><circle cx={x + off[0] + by[i][0]} cy={y + off[1] + by[i][1]} r={13} /><circle cx={x + off[0] + by[i][0]} cy={y + off[1] + by[i][1]} r={2.5} className="dot" /></g>)}
      </svg>
      <p className="note-in">Green: the canopy in the orthomosaic. Dots: plant positions.</p>
    </Form>
  );
}

/** What Retry would try again, of the thing in hand or else of the page: labels that did not load, a drive or a database that did not answer. */
export function toRetry(p: Program, on: Ref | null, { page, of }: { page: string; of?: string }): (() => void) | null {
  if (on?.kind === "image" && p.notes.get(on.id)?.labels) return () => act("Retried", on, (q) => setNotes(q, [on.id], () => ({ labels: undefined })));
  const image = page === "annotate/image" && of ? index(p).capture.get(whereOf(of)[0])?.dataset : undefined;
  const gone = p.datasets.filter((x) => x.state === "no drive");
  const d = p.databases.find((x) => !x.answers && x.id === on?.id) ?? (page === "home/settings" ? p.databases.find((x) => !x.answers) : undefined);
  if (d) return () => act("Retried", ref("database", d.id), (q) => ({ databases: withOne(q.databases, d.id, { answers: true, read: q.today }) }));
  if (page === "annotate/image" ? gone.some((x) => x.id === image) : gone.length > 0) return () => act("Retried", ref("dataset", gone[0].id), (q) => ({ datasets: q.datasets.map((x) => (x.state === "no drive" ? { ...x, state: "here", read: q.today } : x)) }));
  return null;
}
/** Link again a dataset or a raster that was moved. */
export function relink(p: Program, on: Ref | null): void {
  const d = index(p).dataset.get(on?.id ?? "");
  if (d?.moved) act("Relinked", ref("dataset", d.id), (q) => ({ datasets: withOne(q.datasets, d.id, { state: "here", folder: d.moved ?? d.folder, moved: undefined, read: q.today }) }));
}
