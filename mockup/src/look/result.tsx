import { CircleAlert, Image, Map as MapIcon, Star, Table2 } from "lucide-react";

import type { Content, Photo } from "../content/types";

import { I, Made, Who } from "./bits";
import { Field, Soon } from "./parts";
import { Crop, type Frame, PaneHead, Sized } from "./shell";
import { across, ALLOWED, byCalipers, centerOf, inside, type Line, LINES, NEEDED, outlines, path, TESTS, TREES } from "./sizes";

/** Small to large in one hue, dark to light, so the largest stands out on the dark ground. */
export const RAMP = ["#21485a", "#2a6678", "#3b8da5", "#5fb3ca", "#94d3e4", "#c9edf6"];
const [LO, HI] = [30, 54];
const [SMALL, LARGE] = [32, 53];
export const tone = (v: number) => RAMP[Math.min(RAMP.length - 1, Math.max(0, Math.floor(((v - SMALL) / (LARGE - SMALL)) * RAMP.length)))];
const FIRST = LINES[0];
const near = LINES.filter((l) => FIRST.mid - l.mid <= ALLOWED);
const close = near.length;
const spread = (l: Line) => Math.max(...l.plants.map((p) => p.v)) - Math.min(...l.plants.map((p) => p.v));
/** The most even of the accessions that cannot be told from the largest. */
const CHOSEN = near.slice(1).filter((l) => l.none === 0).reduce((a, b) => (spread(b) < spread(a) ? b : a));
/** The plant of it whose photo is shown, one that no test of a model uses. */
const SEEN = CHOSEN.plants.find((p) => !TESTS.some((t) => t.id === p.id)) as { id: string; v: number };
/** The plants of it that calipers measured too, and what they gave. */
const HAND = CHOSEN.plants.flatMap((p) => byCalipers(p) ?? []);
const mm = (v: number) => `${v.toFixed(1)} mm`;

/** The accessions in order, each plant a point, with how far a size can be off as a band around the middle one. */
function Ranking({ w, h, take = 24 }: { w: number; h: number; take?: number }) {
  const [l, r, t] = [66, 10, 22];
  const x = (d: number) => l + ((d - LO) / (HI - LO)) * (w - l - r);
  const rows = LINES.slice(0, take);
  const step = (h - t - 4) / take;
  return (
    <svg width={w} height={h} className="plot" aria-label="Accessions by size">
      <text x={0} y={13}>Accession</text>
      {[35, 40, 45, 50].map((d) => <g key={d}><line x1={x(d)} x2={x(d)} y1={t - 4} y2={h} stroke="#2e2e2e" /><text x={x(d)} y={13} textAnchor="middle">{d === 50 ? "50 mm" : d}</text></g>)}
      <rect x={0} y={t} width={w} height={step * close} rx={8} fill="#ffffff" fillOpacity={0.05} />
      {rows.map((k: Line, i) => {
        const y = t + step * (i + 0.5);
        return (
          <g key={k.accession}>
            {k === CHOSEN && <rect x={0} y={y - step / 2 + 1} width={w} height={step - 2} rx={7} fill="#2c3a2e" />}
            <text x={30} y={y + 4} textAnchor="end" className={k === CHOSEN ? "strong" : "soft"}>{k.accession}</text>
            <rect x={x(k.mid - ALLOWED)} y={y - 5} width={x(ALLOWED * 2) - x(0)} height={10} rx={5} fill="#ffffff" fillOpacity={0.1} />
            {k.plants.map((b) => <circle key={b.id} cx={x(b.v)} cy={y} r={4} fill={tone(b.v)} stroke="#212121" />)}
            <rect x={x(k.mid) - 1} y={y - 8} width={2.5} height={16} rx={1} fill="#ededeb" />
            {Array.from({ length: k.none }, (_, j) => <circle key={j} cx={x(LO) - 8 - j * 13} cy={y} r={4} fill="none" stroke="#6f6f6c" strokeWidth={1.25} strokeDasharray="2 2" />)}
          </g>
        );
      })}
      <path d={`M${x(LO) + 14} ${t + 8}H${x(LO) + 8}V${t + step * close - 8}H${x(LO) + 14}`} fill="none" stroke="#a3a3a0" strokeWidth={1.25} />
      <text x={x(LO) + 20} y={t + (step * close) / 2 + 4} className="soft">{close} within {ALLOWED} mm of the largest</text>
    </svg>
  );
}
const Stars = ({ take = 24 }: { take?: number }) => (
  <div className="stars">{LINES.slice(0, take).map((l, i) => <button type="button" key={l.accession} aria-label={`Select accession ${l.accession}`} className={i === 0 || l === CHOSEN ? "on" : ""}><Star /></button>)}</div>
);

const Planting = ({ w, h, big }: { w: number; h: number; big?: boolean }) => {
  const size = new Map(TREES.map((b) => [b.id, b.mm]));
  return <Field w={w} h={h} number={big ? (b) => size.get(b.id) ?? null : undefined} scale={(b) => { const v = size.get(b.id); return v ? 0.62 + ((v - SMALL) / (LARGE - SMALL)) * 0.6 : 0.7; }} color={(b) => { const v = size.get(b.id); return v === null || v === undefined ? null : tone(v); }} lit={(b) => CHOSEN.plants.some((p) => p.id === b.id)} />;
};
const Scale = () => (
  <div className="ramp"><span>{SMALL}</span>{RAMP.map((r) => <i key={r} className="filled" style={{ background: r }} />)}<span>{LARGE} mm</span><span className="open-dot filled" /><span>No size</span><span className="open-dot lit filled" /><span>Accession {CHOSEN.accession}</span></div>
);

/** One plant's photo with the size written on each thing measured. The sizes are scaled so that their mean is the plant's. */
export function Measured({ photo, at, plant, show = true }: { photo: Photo; at: [number, number, number, number]; plant: number; show?: boolean }) {
  const all = outlines(photo).map((s) => s.polygon ?? []);
  const mean = all.reduce((s, p) => s + across(p), 0) / all.length;
  return (
    <Crop photo={photo} at={at}>
      {all.map((p) => {
        const [x, y] = centerOf(p);
        return (
          <g key={x}>
            <polygon points={path(p)} fill="#000" fillOpacity={0.12} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            {show && <><rect x={x - 62} y={y - 34} width={124} height={62} rx={14} fill="#161616" fillOpacity={0.82} /><text x={x} y={y + 14} textAnchor="middle" fontSize={44} fontWeight={600} fill="#fff">{((across(p) / mean) * plant).toFixed(1)}</text></>}
          </g>
        );
      })}
    </Crop>
  );
}
/** What each mark of the ranking is. */
const Marks = () => (
  <div className="keys"><span><i className="dot1 filled" style={{ background: RAMP[3] }} />Plant</span><span><i className="tick1 filled" />Median</span><span><i className="bar1 filled" />{ALLOWED} mm either way</span></div>
);
/** What is not validated says so where it would leave the project. */
const Export = () => <button type="button" className="go quiet small warn"><I as={CircleAlert} />Export, not validated</button>;
const One = ({ c, low }: { c: Content; low?: boolean }) => (
  <figure className="day-photo">
    <figcaption><span>{SEEN.id}</span><span><i>Mean of {outlines(c.photos[2]).length}</i><b>{mm(SEEN.v)}</b></span></figcaption>
    <Measured photo={c.photos[2]} at={low ? [360, 1180, 1840, 460] : [360, 690, 1840, 1350]} plant={SEEN.v} />
  </figure>
);

const Chosen = ({ c }: { c: Content }) => (
  <div className="why">
    <span className="soft of">{c.traits[0].name}</span>
    <div className="big"><b>{mm(CHOSEN.mid)}</b><span>median of {CHOSEN.plants.length} plants</span></div>
    <p>{mm(FIRST.mid - CHOSEN.mid)} below the largest, and the allowed error is {ALLOWED} mm.</p>
    <div className="kv wide"><span>Calipers, {HAND.length} plants</span><span>{mm(HAND.reduce((s, v) => s + v, 0) / HAND.length)}</span></div>
    <div className="unsure"><I as={CircleAlert} /><div>Not validated<span className="soft">{inside("two")} of {TESTS.length} holdout plants within {ALLOWED} mm, needs {NEEDED}</span></div></div>
    <div className="note"><Star className="i" /><span>Large and even</span><Who name={c.person} /><Soon /></div>
    <Made model="Model 2" labels="Version 1" by={c.person} />
  </div>
);
const none = TREES.filter((b) => b.none);
const Gone = () => <div className="blanks">{none.map((b) => <span key={b.id}><b>{b.id}</b> {b.none}</span>)}</div>;
const Blank = () => (
  <>
    <PaneHead name="No size" n={none.length} />
    {none.map((b) => <div key={b.id} className="tr4 open"><span>{b.id}</span><span className="reason">{b.none}</span></div>)}
  </>
);

export function result(c: Content, layout: string): Frame {
  const name = c.traits[0].name;
  const frame = {
    place: "Results", path: ["Field"], lit: name, open: { under: "Results", rows: [name] },
    tabs: [[{ icon: Table2, name }], [{ icon: MapIcon, name: "Field" }, { icon: Image, name: SEEN.id }]],
    simulated: "Simulated plants and sizes", soon: true,
  };
  if (layout === "b")
    return {
      ...frame,
      body: (
        <div className="two">
          <div className="half"><div className="title"><Marks /><Export /></div><div className="with-stars"><Sized>{(w, h) => <Ranking w={w} h={h} />}</Sized><Stars /></div></div>
          <div className="half">
            <Sized className="field-tab">{(w, h) => <Planting w={w} h={h} />}</Sized><Scale /><Gone />
            <div className="duo"><div className="named"><PaneHead name={<b>Accession {CHOSEN.accession}</b>} /><Chosen c={c} /></div><div className="peek"><One c={c} /></div></div>
          </div>
        </div>
      ),
    };
  if (layout === "c")
    return {
      ...frame,
      body: (
        <>
          <div className="deep"><Sized>{(w, h) => <Planting w={w} h={h} big />}</Sized><div className="under-field"><Scale /><Gone /></div></div>
          <div className="pane panel big-panel">
            <div className="title"><h1>{name}</h1><Export /></div>
            <PaneHead name="Largest 12 of 24" /><Marks />
            <div className="with-stars"><Sized>{(w, h) => <Ranking w={w} h={h} take={12} />}</Sized><Stars take={12} /></div>
            <PaneHead name={<b>Accession {CHOSEN.accession}</b>} /><Chosen c={c} />
            <div className="peek short"><One c={c} low /></div>
          </div>
        </>
      ),
    };
  return {
    ...frame,
    body: (
      <>
        <div className="mid">
          <div className="title"><h1>{name}</h1><span className="soft">24 accessions</span><Marks /><Export /></div>
          <div className="with-stars"><Sized>{(w, h) => <Ranking w={w} h={h} />}</Sized><Stars /></div>
        </div>
        <div className="pane panel wide-panel">
          <div className="duo"><div className="named"><PaneHead name={<b>Accession {CHOSEN.accession}</b>} /><Chosen c={c} /></div><div className="named"><Blank /></div></div>
          <div className="peek"><One c={c} /></div>
          <PaneHead name="Field" /><Sized className="map short">{(w, h) => <Planting w={w} h={h} />}</Sized><Scale />
        </div>
      </>
    ),
  };
}
