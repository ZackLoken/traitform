import { ChevronDown, ChevronRight, Map as MapIcon, Play, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";

import type { Content } from "../content/types";

import { I } from "./bits";
import { LAP, Ortho, Ruled, SIDES, Split, sprouts, standing, type Stem, Stems, TILE, Tiles, tilesOf, treesIn, widest } from "./mosaic";
import { Asked } from "./parts";
import { type Frame, PaneHead } from "./shell";

const LIT = 20;
const all = tilesOf(1, 6);
const [TX, TY] = all[LIT];
const seen = standing.filter((t) => t.x > TX && t.x < TX + TILE && t.y > TY && t.y < TY + TILE);
/** The crowns that an edge of the tile cuts, each whole in a tile beside it. */
const over = (t: Stem) => t.x - t.r < TX || t.x + t.r > TX + TILE || t.y - t.r < TY || t.y + t.r > TY + TILE;
const touches = (t: Stem) => t.x + t.r > TX && t.x - t.r < TX + TILE && t.y + t.r > TY && t.y - t.r < TY + TILE;
const cut = standing.filter((t) => touches(t) && over(t));
const small = sprouts.filter((t) => touches(t) && !over(t));

const Pick = ({ children }: { children: ReactNode }) => <button type="button" className="pick">{children}<ChevronDown aria-hidden /></button>;
const Chips = ({ on, off }: { on: string[]; off: string[] }) => (
  <div className="chips">{[...on, ...off].map((x) => <button type="button" key={x} className={`chip ${on.includes(x) ? "on" : ""}`}>{x}</button>)}</div>
);
const Bar = () => (
  <div className="split">
    <div className="bar3">{SIDES.map((s) => <i key={s.name} className="filled" style={{ flex: treesIn(s.from, s.to), background: s.color }} />)}</div>
    <div className="split-words">{SIDES.map((s) => <span key={s.name}>{s.name} <b>{treesIn(s.from, s.to)}</b></span>)}</div>
  </div>
);

/** Every setting on one line: its value, and what it was worked out from. */
function Form({ c, narrow }: { c: Content; narrow?: boolean }) {
  const rows: [string, ReactNode, string, boolean?][] = [
    ["Labels", <Pick key="a">{c.subjects[0].name}</Pick>, `${treesIn(1, 10)} reviewed, 6 of them flagged`],
    ["Split", <Bar key="b" />, `${treesIn(1, 10) - treesIn(1, 6) - treesIn(8, 8) - treesIn(10, 10)} left out between, one tile wide`],
    ["Tile size", <Pick key="c">{TILE} px</Pick>, `About ${Math.round(seen.length)} trees to a tile`, true],
    ["Tile overlap", <Pick key="d">{LAP} px</Pick>, `Widest crown is ${widest} px`],
    ["Augmentation", <Chips key="e" on={["Rotation", "Flips", "Brightness"]} off={["Scale jitter"]} />, "From above, no side is up"],
    ["Model", <Pick key="f">Faster R-CNN</Pick>, "Boxes each tree, then counts them by plot"],
    ["Max epochs", <Pick key="g">30</Pick>, "Stops after 5 with no gain. Run 2 was best at 14"],
  ];
  return (
    <div className={`sheet ${narrow ? "narrow" : ""}`}>
      {rows.map(([name, control, why, on]) => (
        <div key={name} className={`g ${on ? "on" : ""}`}>
          <span>{name}</span><div className="ctl">{control}{on && <button type="button" className="act" aria-label="Reset to suggested"><I as={RotateCcw} /></button>}</div><span className="from">{why}</span>
        </div>
      ))}
      <button type="button" className="row more-set"><I as={SlidersHorizontal} />All settings<I as={ChevronRight} cls="fold" /></button>
      <div className="start"><button type="button" className="go"><Play className="i" aria-hidden />Start training</button><span className="soft">About 40 min, 5.2 of 8 GB GPU memory. Saved after each epoch.</span></div>
      <div className="since"><PaneHead name="Changed from Run 2" /><div className="kv wide"><span>Labels</span><span>412 to {treesIn(1, 10)}</span></div><div className="kv wide"><span>Tile size</span><span>512 to {TILE} px</span></div><div className="kv wide"><span>Tile overlap</span><span>64 to {LAP} px</span></div></div>
    </div>
  );
}

const Tile = () => (
  <figure className="day-photo tile-fig">
    <figcaption><span>Tile {LIT + 1} of {all.length}</span><span><b>{seen.length}</b>&nbsp;trees{small.length > 0 && <>,<Asked />{small.length} resprout</>}</span></figcaption>
    <Ortho at={[TX, TY, TILE, TILE]} fit="meet">
      <Stems of={seen.filter((t) => !over(t))} ring />
      {cut.map((t) => <rect key={`${t.x}-${t.y}`} x={t.x - t.r - 5} y={t.y - t.r - 5} width={t.r * 2 + 10} height={t.r * 2 + 10} rx={3} fill="none" stroke="#b9dcbc" strokeWidth={1.75} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />)}
      {small.map((t) => <rect key={`${t.x}-${t.y}`} x={t.x - t.r - 6} y={t.y - t.r - 6} width={t.r * 2 + 12} height={t.r * 2 + 12} rx={3} fill="none" stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
    </Ortho>
  </figure>
);
const Why = () => (
  <div className="why">
    <span className="soft of">Tile size</span>
    <div className="big"><b>{TILE} px</b><span>{((TILE * 2.5) / 100).toFixed(1)} m of field</span></div>
    <p>A dashed crown is cut here and whole in the next tile, since tiles share {LAP} px. The resprout is not labeled, and whether it counts is still open.</p>
    <div className="kv wide"><span>Training tiles</span><span>{all.length}</span></div>
    <div className="kv wide"><span>Pixel size</span><span>2.5 cm</span></div>
    <div className="kv wide"><span>Crown width</span><span>{Math.min(...standing.map((t) => t.r * 2))} to {widest} px</span></div>
  </div>
);

const Whole = () => <Ruled at={[-100, -100, 4100, 2100]} text={11}>{(px, left, top) => <><Split text={14 * px} left={left} top={top} /><Tiles lit={LIT} /><Stems r={2.5 * px} /></>}</Ruled>;

export function setup(c: Content, layout: string): Frame {
  const frame = {
    place: "Training", path: ["New training run"], lit: "New training run", open: { under: "Training runs", rows: ["Run 1", "Run 2", "New training run"] },
    tabs: [[{ icon: Play, name: "New training run" }], [{ icon: MapIcon, name: "Mosaic, Jun 18" }]], simulated: "Simulated mosaic",
  };
  if (layout === "b")
    return {
      ...frame,
      share: [1, 1.25],
      body: (
        <div className="two">
          <div className="half"><Form c={c} /></div>
          <div className="half bare col">
            <div className="canvas wide-mosaic"><Whole /></div>
            <div className="two under-half"><Tile /><div className="half plain"><Why /></div></div>
          </div>
        </div>
      ),
    };
  if (layout === "c")
    return {
      ...frame,
      body: (
        <>
          <div className="fill">
            <div className="canvas"><Ruled at={[1040, 0, 2960, 2000]}>{(px, left, top) => <><Split text={15 * px} left={left} top={top} /><Tiles lit={LIT} /><Stems r={3 * px} /></>}</Ruled></div>
            <div className="float inset ruled-inset"><Tile /></div>
          </div>
          <div className="pane panel big-panel"><PaneHead name={<b>New training run</b>} /><Form c={c} narrow /></div>
        </>
      ),
    };
  return {
    ...frame,
    body: (
      <>
        <div className="pane" style={{ width: 560 }}><div className="title"><h1>New training run</h1></div><Form c={c} /></div>
        <div className="mid">
          <div className="canvas wide-mosaic"><Whole /></div>
          <div className="two" style={{ flex: 1, minHeight: 0 }}><Tile /><div className="half plain"><Why /></div></div>
        </div>
      </>
    ),
  };
}
