import { Check, CircleHelp, Flag, ImageOff, Inbox, type LucideIcon, Map as MapIcon, Repeat, ScanSearch, Sprout } from "lucide-react";
import type { ReactNode } from "react";

import type { Content } from "../content/types";

import { I, Who } from "./bits";
import { HIGH, HOLE, Hole, PLOT, plotAt, Ruled, sprouts, standing, Stems, STEMS, WIDE } from "./mosaic";
import { Soon } from "./parts";
import { HELD, STOPPED } from "./project";
import { type Frame, PaneHead, Sized } from "./shell";

/** The row where inference stopped in the night, which is invented. */
const STOP = (HIGH * STOPPED) / 100;
const inHole = (x: number, y: number) => HOLE.reduce((odd, [ax, ay], i) => {
  const [bx, by] = HOLE[(i + 1) % HOLE.length];
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
}, false);
const lost = [...new Set(STEMS.filter((t) => inHole(t.x, t.y)).map((t) => t.plot))];
const counted = STEMS.filter((t) => t.y < STOP);
const plots = [...new Set(counted.map((t) => t.plot))];
const left = (plot: string) => counted.filter((t) => t.plot === plot && t.state === "standing").length;
const few = plots.filter((p) => left(p) < 3);
const resprouts = (plot: string) => sprouts.filter((t) => t.plot === plot).length;

function Night({ px }: { px: number }) {
  const text = 17 * px;
  return (
    <>
      <rect x={0} y={STOP} width={WIDE} height={HIGH - STOP} fill="#161616" fillOpacity={0.5} />
      <line x1={0} x2={WIDE} y1={STOP} y2={STOP} stroke="#fff" strokeWidth={1.5} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
      <Stems of={standing.filter((t) => t.y < STOP)} r={4 * px} />
      {plots.map((p) => {
        const n = counted.filter((t) => t.plot === p && t.state === "standing").length;
        const y = counted.find((t) => t.plot === p)?.y ?? 0;
        return n < 3 ? <g key={p}><rect x={plotAt(Number(p.slice(1))) + 4} y={y - 50} width={PLOT - 8} height={100} rx={18} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={1.5} vectorEffect="non-scaling-stroke" /></g> : null;
      })}
      <Hole />
      <text x={1805} y={1690} textAnchor="middle" fontSize={text} fontWeight={500} fill="#fff">No images</text>
        <text x={1805} y={1690 + text * 1.25} textAnchor="middle" fontSize={text * 0.8} fill="#a3a3a0">{lost.length} plots</text>
        <rect x={1805 - text * 3.4} y={STOP + 18} width={text * 6.8} height={text * 1.3} rx={16} fill="#161616" fillOpacity={0.85} /><text x={1805} textAnchor="middle" y={STOP + 18 + text * 0.92} fontSize={text * 0.8} fontWeight={500} fill="#fff">Not counted yet</text>
    </>
  );
}

const waits = (c: Content): [LucideIcon, string, ReactNode, string, boolean?][] => [
  [ScanSearch, `Inference stopped at ${STOPPED}%`, "The disk was full. 48 GB is free now.", "Resume", true],
  [ImageOff, "38 images would not open", `${lost.length} plots have none. Refly by Oct 20 if the card fails too.`, "Copy from card"],
  [CircleHelp, "Does a resprout count as standing?", `${sprouts.length} plants`, "Answer"],
  [Sprout, `Plot ${few[0]} has ${left(few[0])} of 5 trees`, `${left(few[0]) + resprouts(few[0])} if resprouts count`, "Open"],
  [Flag, "6 labels flagged", <span key="by" className="by"><Who name={c.person} />Yesterday</span>, "Review"],
];
const Waits = ({ c }: { c: Content }) => (
  <div className="waits">
    {waits(c).map(([icon, what, why, act, first]) => (
      <div key={what} className={`wait ${first ? "on" : ""}`}><I as={icon} /><div><b>{what}</b><span>{why}</span></div><button type="button" className={`go small ${first ? "" : "quiet"}`}>{act}</button></div>
    ))}
    <div className="row done-line"><I as={Check} cls="good" />Run 2 completed at 01:40</div>
  </div>
);

/** The days the field was captured, today, and the days the next capture can still be flown. */
function Captures({ w, h }: { w: number; h: number }) {
  const [lo, hi] = [100, 315];
  const x = (d: number) => 12 + ((d - lo) / (hi - lo)) * (w - 24);
  const y = 22;
  const months: [string, number][] = [["May", 121], ["Jul", 182], ["Sep", 244], ["Nov", 305]];
  const flown: [string, number, string][] = [["Apr 22", 112, "120 plots"], ["Jun 18", 169, "120 plots"], ["Sep 14", 257, `${120 - lost.length} of 120`]];
  return (
    <svg width={w} height={h} className="plot" aria-label="Captures">
      <line x1={x(lo)} x2={x(hi)} y1={y} y2={y} stroke="#4b4b49" />
      {months.map(([name, d]) => <text key={name} x={x(d)} y={y - 11} textAnchor="middle" className="quiet">{name}</text>)}
      <rect x={x(279)} y={y - 6} width={x(293) - x(279)} height={12} rx={6} fill="none" stroke="#b9dcbc" strokeWidth={1.5} strokeDasharray="4 3" />
      {flown.map(([name, d, n], i) => (
        <g key={name}>
          <circle cx={x(d)} cy={y} r={6} fill={i === 2 ? "#212121" : "#ededeb"} stroke="#ededeb" strokeWidth={2} />
          {i === 2 && <path d={`M${x(d)} ${y - 6}A6 6 0 0 0 ${x(d)} ${y + 6}Z`} fill="#ededeb" />}
          <text x={x(d)} y={y + 24} textAnchor="middle" className="ink">{name}</text><text x={x(d)} y={y + 40} textAnchor="middle">{n}</text>
        </g>
      ))}
    </svg>
  );
}
const Kept = () => (
  <>
    <div>
    <PaneHead name="Images" />
    <div className="kv wide"><span>{HELD.mosaic.dates.length} captures</span><span>{(HELD.mosaic.dates.length * (HELD.mosaic.perDate ?? 0)).toLocaleString("en-US")}</span></div>
    <div className="kv wide"><span>Would not open</span><span>38</span></div>
    </div><div>
    <PaneHead name="Kept on" />
    <div className="kv wide"><span>Lab share</span><span>3 people</span></div>
    <div className="kv wide"><span>Backup</span><span>Yesterday</span></div>
    <p className="soft kept-note">Sep 14 is not in the backup yet.</p>
    </div><div>
    <PaneHead name="Last year" />
    <div className="unsure pad"><I as={Repeat} /><div>2025 stand count<span className="soft">Same 6 steps, once Sep 14 is complete</span></div></div>
    <div className="acts pad"><button type="button" className="go quiet">Run again<Soon /></button></div>
    </div>
  </>
);

export function open(c: Content, layout: string): Frame {
  const frame = {
    place: "Project", path: ["Mosaic, Sep 14"], lit: "Sep 14", open: { under: "Dates", rows: ["Apr 22", "Jun 18", "Sep 14"] },
    tabs: [[{ icon: Inbox, name: "Open items" }], [{ icon: MapIcon, name: "Mosaic, Sep 14" }]], simulated: "Simulated mosaic and captures", soon: true,
  };
  const captures = <><div className="cap-head"><PaneHead name="Captures" /><span className="then soft"><Soon />Next Oct 6 to 20, before leaf drop</span></div><Sized className="captures">{(w, h) => <Captures w={w} h={h} />}</Sized></>;
  if (layout === "b")
    return {
      ...frame,
      share: [1, 1.6],
      body: (
        <div className="two">
          <div className="half"><Waits c={c} />{captures}<div className="trio"><Kept /></div></div>
          <div className="half bare col">
            <div className="canvas"><Ruled at={[700, 500, 2300, 1500]}>{(px) => <Night px={px} />}</Ruled></div>
          </div>
        </div>
      ),
    };
  if (layout === "c")
    return {
      ...frame,
      body: (
        <>
          <div className="deep"><div className="canvas"><Ruled at={[500, 330, 2700, 1660]}>{(px) => <Night px={px} />}</Ruled></div>{captures}</div>
          <div className="pane panel big-panel"><PaneHead name={<b>Open items</b>} n={HELD.mosaic.waiting} /><Waits c={c} /><div className="kept"><Kept /></div></div>
        </>
      ),
    };
  return {
    ...frame,
    body: (
      <>
        <div className="pane" style={{ width: 340 }}><PaneHead name={<b>Open items</b>} n={HELD.mosaic.waiting} /><Waits c={c} /></div>
        <div className="mid">{captures}<PaneHead name="Mosaic, Sep 14" /><div className="canvas"><Ruled>{(px) => <Night px={px} />}</Ruled></div></div>
        <div className="pane panel"><Kept /></div>
      </>
    ),
  };
}
