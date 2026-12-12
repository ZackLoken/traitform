import { ChevronDown, Download, Play } from "lucide-react";

import { seeded } from "../content/build";
import { bounds } from "../content/outline";
import { type Content, datesOf, isLabel, shortDate } from "../content/types";

import { COLORS, Facts, I, small } from "./bits";

const Pick = ({ children, wide }: { children: string; wide?: boolean }) => (
  <button type="button" className="pick" style={wide ? { minWidth: 190 } : undefined}>{children}<ChevronDown aria-hidden /></button>
);
const Chips = ({ all, off = [] }: { all: string[]; off?: string[] }) => (
  <div className="chips">
    {all.map((x) => <button type="button" key={x} className={`chip ${off.includes(x) ? "" : "on"}`}>{x}</button>)}
  </div>
);

/** A new training run: each parameter one line, and what it was measured from drawn beside it. */
export function NewRun({ c }: { c: Content }) {
  const photo = c.photos[6];
  const long = c.photos.flatMap((p) => p.shapes.filter(isLabel)).map((s) => Math.max(bounds(s)[2], bounds(s)[3])).filter((n) => n < 600);
  const bins = Array.from({ length: 24 }, (_, i) => long.filter((n) => Math.min(23, Math.floor(n / 10)) === i).length);
  const most = Math.max(...bins);
  const tile = 1024;
  const step = tile - 128;
  return (
    <div className="page">
      <div className="form">
        <h1>New training run</h1>
        <div className="f"><span>Dates</span><Chips all={datesOf(c).map((d) => shortDate(d))} /></div>
        <div className="f"><span>Labels</span><Chips all={["Reviewed", "Agent", "Predictions"]} off={["Agent", "Predictions"]} /></div>
        <div className="f">
          <span>Split</span>
          <div className="split">
            <div className="bar3"><i style={{ flex: 5 }} /><i style={{ flex: 2 }} /><i style={{ flex: 1 }} /></div>
            <div className="split-words"><span>Train <b>5</b></span><span>Validation <b>2</b></span><span>Holdout <b>1</b></span></div>
          </div>
        </div>
        <div className="f on"><span>Tile size</span><Pick>1024 px</Pick></div>
        <div className="f"><span>Tile overlap</span><Pick>128 px</Pick></div>
        <div className="f"><span>Augmentation</span><Chips all={["Horizontal flip", "Brightness", "Scale jitter", "Blur", "Vertical flip", "Color jitter"]} off={["Vertical flip", "Color jitter"]} /></div>
        <div className="f"><span>Model</span><Pick wide>Faster R-CNN</Pick></div>
        <div className="f"><span>Backbone</span><Pick wide>ResNet-50</Pick></div>
        <div className="f"><span>Learning rate</span><input className="num" defaultValue="0.002" /></div>
        <div className="f"><span>Max epochs</span><input className="num" defaultValue="30" /></div>
        <div className="f"><span>Patience</span><input className="num" defaultValue="5" /></div>
        <div className="f"><span /><button type="button" className="go"><Play className="i" aria-hidden />Start training</button></div>
      </div>
      <div className="proof">
        <div className="proof-photo">
          <img src={photo.url} alt="" />
          <svg viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden>
            {[0, step, 2 * step, 3 * step].flatMap((y) => [0, step, 2 * step].map((x) => (
              <rect key={`${x}-${y}`} x={x} y={y} width={tile} height={tile} fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            )))}
            <rect x={step} y={2 * step - 220} width={tile} height={tile} fill="#8fb593" fillOpacity={0.14} stroke="#b9dcbc" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <div className="proof-side">
          <h2>Label length</h2>
          <svg className="hist" viewBox="0 0 240 92" aria-hidden>
            {bins.map((n, i) => <rect key={i} x={i * 10} y={76 - (n / most) * 72} width={8} height={(n / most) * 72} rx={1.5} fill="#8fb593" />)}
            <text x="0" y="90">0</text><text x="240" y="90" textAnchor="end">240 px</text>
          </svg>
          <p>The longest label is {Math.round(Math.max(...long))} px, so it fits one tile.</p>
        </div>
      </div>
    </div>
  );
}

interface Line { name: string; at: number[]; day: number }
const DAYS = [0, 19, 26, 35, 41];

/** Invented shares for every plant, one of them late against its neighbors. */
function plantLines(c: Content): Line[] {
  const rand = seeded(5);
  return c.plants.map((p, i) => {
    const mid = i === 20 ? 47 : 33 + (rand() - 0.5) * 7;
    const at = DAYS.map((d) => Math.min(100, 100 / (1 + Math.exp(-(d - mid) / 3.1))));
    return { name: p.name, at, day: mid - 3.1 * Math.log(19) };
  });
}
const START = Date.UTC(2026, 1, 11);
const dayName = (d: number) => shortDate(new Date(START + Math.round(d) * 864e5).toISOString());

/** A result: every plant's line, the table beside it, and the chosen plant's images under both. */
export function Result({ c }: { c: Content }) {
  const lines = plantLines(c);
  const late = lines[20];
  const [W, H] = [760, 300];
  const x = (d: number) => 34 + (d / 41) * (W - 44);
  const y = (v: number) => 10 + (1 - v / 100) * (H - 36);
  const path = (l: Line) => l.at.map((v, i) => `${i ? "L" : "M"}${x(DAYS[i]).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const rows = lines.slice(14, 27);
  const pictures = [0, 2, 3, 4, 6].map((i) => c.photos[i]);
  return (
    <div className="result">
      <div className="result-main">
        <div className="title"><h1>{c.traits[0].name}</h1><button type="button" className="go quiet"><Download className="i" aria-hidden />Export</button></div>
        <div className="chart-box">
        {[100, 50, 0].map((v) => <span key={v} className="y" style={{ top: `${(y(v) / H) * 100}%` }}>{v}%</span>)}
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          <line x1={34} x2={W - 10} y1={y(5)} y2={y(5)} stroke="#6f6f6c" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          {lines.map((l) => <path key={l.name} d={path(l)} fill="none" stroke="#8b8b88" strokeOpacity={0.22} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          <path d={path(late)} fill="none" stroke={COLORS[2]} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        </svg>
        </div>
        <div className="axis">{DAYS.map((d) => <span key={d} style={{ left: `${(x(d) / W) * 100}%` }}>{dayName(d)}</span>)}</div>
        <div className="seen">
          {pictures.map((p, i) => (
            <figure key={p.id} className={i === 3 ? "wrong" : ""}>
              <img src={small(p)} alt={p.name} />
              <figcaption><span>{shortDate(p.date)}</span><b>{["0.6 m", "0.4 m", "0.7 m", "5.8 m", "0.5 m"][i]}</b></figcaption>
            </figure>
          ))}
        </div>
      </div>
      <div className="table">
        <div className="tr th"><span>Plant</span><span>Date</span><span>Images</span></div>
        {rows.map((l) => (
          <div key={l.name} className={`tr ${l === late ? "on" : ""}`}><span>{l.name}</span><span>{dayName(l.day)}</span><span>5</span></div>
        ))}
        <div style={{ height: 22 }} />
        <Facts
          title={<><span className="mark" style={{ background: COLORS[2] }} />Plant {late.name}</>}
          rows={[["Date", dayName(late.day)], ["Row median", dayName(24)], ["Mapping", "Mar 18 is 5.8 m away"], ["Source", "Model 2, Mar 24", true], ["Evaluation", "Passed", true]]}
        />
        <button type="button" className="go quiet" style={{ margin: "10px 8px" }}><I as={Play} cls="none" />Change plant</button>
      </div>
    </div>
  );
}
