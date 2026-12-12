import {
  ArrowUp, BoxIcon, Check, CheckCheck, ChevronLeft, ChevronRight, CircleCheck, EyeOff, Flag, Hand, Image, ListFilter, ListX, type LucideIcon,
  Minus, MousePointer2, MoveHorizontal, MoveVertical, Pencil, Pentagon, Plus, Redo2, Sparkles, Square, Undo2, X,
} from "lucide-react";
import type { ReactNode } from "react";

import { bounds } from "../content/outline";
import { type Content, isLabel, type Photo, type Shape } from "../content/types";

import { I, Key, Who } from "./bits";
import { counted, Marks } from "./parts";
import { colorOf, Crop, type Frame, PaneHead, Sized } from "./shell";

const AT: [number, number, number, number] = [1130, 930, 860, 640];
const PLANT = "B07";
const within = (s: Shape) => {
  const [x, y, w, h] = bounds(s);
  return x > AT[0] && x + w < AT[0] + AT[2] && y > AT[1] && y + h < AT[1] + AT[3];
};

/** The marks of one photo sorted into a person's labels, the agent's proposals and a model's predictions. The sorting is invented,
 *  and so is the model's other reading of the item in hand. */
function sorted(photo: Photo) {
  const all = photo.shapes.filter(isLabel);
  const here = all.filter(within).filter((s) => s.value);
  const offered = here.filter((_, i) => i % 3 === 1);
  const found = here.filter((_, i) => i % 4 === 0);
  const item = offered.reduce((a, b) => (Math.abs(bounds(b)[0] - 1500) < Math.abs(bounds(a)[0] - 1500) ? b : a));
  const labels = all.filter((s) => !offered.includes(s));
  return { labels, inView: labels.filter(within).length, offered, found: [...found.filter((s) => s !== item), item], item, at: offered.indexOf(item) + 1 };
}

function Corners({ s, color }: { s: Shape; color: string }) {
  const [x, y, w, h] = bounds(s);
  const a = Math.min(w, h) * 0.45;
  const [r, b] = [x + w, y + h];
  const d = `M${x} ${y + a}V${y}H${x + a}M${r - a} ${y}H${r}V${y + a}M${r} ${b - a}V${b}H${r - a}M${x + a} ${b}H${x}V${b - a}`;
  const line = { d, fill: "none", vectorEffect: "non-scaling-stroke" as const };
  return <><path {...line} stroke="#000" strokeOpacity={0.55} strokeWidth={4.5} /><path {...line} stroke={color} strokeWidth={2.5} /></>;
}

/** Why the agent gave the value, and what the model read instead. */
const SURE = "0.61";
const other = (c: Content) => c.subjects[0].values[1];
function Canvas({ c, photo, children, why }: { c: Content; photo: Photo; children?: ReactNode; why?: boolean }) {
  const { labels, offered, found, item } = sorted(photo);
  const [x, y, w, h] = bounds(item);
  return (
    <div className="canvas">
      <Sized>{(w0, h0) => (
      <Crop photo={photo} at={AT}>
        <Marks c={c} photo={{ ...photo, shapes: labels }} width={2} />
        {found.map((s) => { const [a, b, e, f] = bounds(s); const color = colorOf(c, s === item ? other(c).id : s.value); const line = { x: a - 9, y: b - 8, width: e + 18, height: f + 16, rx: 3, fill: "none", vectorEffect: "non-scaling-stroke" as const }; return <g key={s.id}><rect {...line} stroke="#000" strokeOpacity={0.5} strokeWidth={4} /><rect {...line} stroke={color} strokeWidth={2} /></g>; })}
        {offered.map((s) => <Corners key={s.id} s={s} color={colorOf(c, s.value)} />)}
        <rect x={x - 20} y={y - 19} width={w + 40} height={h + 38} rx={8} fill="none" stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <foreignObject x={0} y={0} width={160} height={100} className="item-card-at" transform={`translate(${x + w + 30} ${y - 19}) scale(${1 / Math.max(w0 / AT[2], h0 / AT[3])})`}>
          <div className="item-card">
            {c.subjects[0].values.map((v, i) => <button type="button" key={v.id} className={v.id === item.value ? "on" : ""}><Key i={i} />{v.name}{v.id === item.value && <Who />}{v === other(c) && <span className="read"><I as={BoxIcon} />{SURE}</span>}</button>)}
            {why && <p>Loose along its whole length</p>}
          </div>
        </foreignObject>
      </Crop>)}</Sized>
      {children}
    </div>
  );
}

const TOOLS: [LucideIcon, string][] = [[MousePointer2, "Select"], [Hand, "Pan"], [Square, "Box"], [Pentagon, "Polygon"], [Sparkles, "Auto-annotate"]];
const Tools = ({ over }: { over?: boolean }) => (
  <div className={`tools ${over ? "over" : ""}`}>
    {TOOLS.map(([icon, name], i) => <button type="button" key={name} aria-label={name} className={`act ${i === 0 ? "on" : ""}`}><I as={icon} /></button>)}
    <span className="gap" />
    <button type="button" aria-label="Undo" className="act"><I as={Undo2} /></button>
    <button type="button" aria-label="Redo" className="act off"><I as={Redo2} /></button>
  </div>
);

const Icon = ({ as, name, cls = "" }: { as: LucideIcon; name: string; cls?: string }) => <button type="button" className={`act ${cls}`} aria-label={name}><I as={as} /></button>;
function Foot({ c, photo }: { c: Content; photo: Photo }) {
  const { offered, at } = sorted(photo);
  return (
    <div className="foot">
      <div className="side">
        <Icon as={ChevronLeft} name="Previous image" /><span className="count"><b>{PLANT}, Mar 18</b></span><Icon as={ChevronRight} name="Next image" />
        <span className="count of">{c.photos.indexOf(photo) + 1} of {c.photos.length}</span>
      </div>
      <div className="side">
        <Icon as={ChevronLeft} name="Previous item" /><span className="count">Item <b>{at}</b> of {offered.length}</span><Icon as={ChevronRight} name="Next item" />
        <button type="button" className="act wide on" aria-label="Filter, not reviewed"><I as={ListFilter} /><span className="word">Not reviewed</span></button>
        <Icon as={Flag} name="Flag" />
        <span className="rule-set">
          <button type="button" className="act wide yes"><I as={Check} />Accept</button><Icon as={Pencil} name="Edit" /><Icon as={X} name="Reject" />
        </span>
        <button type="button" className="act wide" aria-label={`Accept all ${offered.length} from TCIP Agent`}><I as={CheckCheck} /><span className="word">Accept all</span>{offered.length}</button>
        <Icon as={ListX} name={`Reject all ${offered.length} from TCIP Agent`} />
      </div>
      <div className="side end">
        <span className="spare side"><Icon as={MoveVertical} name="Fit Height" /><Icon as={MoveHorizontal} name="Fit Width" /></span>
        <Icon as={Minus} name="Zoom out" cls="spare" /><span className="count">100%</span><Icon as={Plus} name="Zoom in" cls="spare" />
        <button type="button" className="act wide off" aria-label={`Mark complete, ${offered.length} left to review`}><I as={CircleCheck} /><span className="word">Mark complete</span></button>
      </div>
    </div>
  );
}

function Layers({ c, photo }: { c: Content; photo: Photo }) {
  const { labels, inView, offered, found } = sorted(photo);
  const unset = labels.filter((s) => !s.value).length;
  return (
    <>
      <PaneHead name={<><span className="mark fill" />Labels</>} n={`${inView} of ${labels.length} in view`} />
      {c.subjects[0].values.map((v, i) => <div key={v.id} className="row"><Key i={i} />{v.name}<span className="n">{labels.filter((s) => s.value === v.id).length}</span></div>)}
      <div className="row"><i className="box1 unset-mark" />No state<span className="n">{unset}</span></div>
      <PaneHead name={<><span className="mark corner" />Proposals</>} />
      <div className="row on"><Who />TCIP Agent<span className="n">{offered.length}</span></div>
      <PaneHead name={<><span className="mark line" />Predictions</>} />
      <div className="row"><I as={BoxIcon} />Model 2<span className="n">{found.length}</span></div>
      <div className="row hid"><I as={BoxIcon} />Model 1<span className="n"><I as={EyeOff} /></span></div>
      <div className="row add"><I as={Plus} />Add layer</div>
    </>
  );
}

const Before = ({ c }: { c: Content }) => (
  <figure className="day-photo">
    <figcaption><span>{PLANT}, Feb 11</span><span><i>{counted(c, c.photos[0]).all} {c.subjects[0].values[0].name}</i></span></figcaption>
    <Crop photo={c.photos[0]} at={[540, 1000, 700, 640]}><Marks c={c} photo={c.photos[0]} width={1.5} /></Crop>
  </figure>
);
const Said = ({ c, photo }: { c: Content; photo: Photo }) => {
  const { item } = sorted(photo);
  const name = c.subjects[0].values.find((v) => v.id === item.value)?.name;
  return <p>It hangs loose along its whole length, so {name}. Model 2 reads it as {other(c).name}, {SURE}.</p>;
};

export function review(c: Content, layout: string): Frame {
  const photo = c.photos[5];
  const { labels, offered, found, at } = sorted(photo);
  const here = `${PLANT}, Mar 18`;
  const frame = {
    place: "Annotate", path: [PLANT, "Mar 18"], lit: PLANT, open: { under: "Dates", rows: ["Feb 11", "Mar 2", "Mar 9", "Mar 18", "  B01", `  ${PLANT}`, "Mar 24"] },
    tabs: [[{ icon: Image, name: here }, { icon: Image, name: "B01, Mar 18", loose: true }], [{ icon: Image, name: `${PLANT}, Feb 11` }]], simulated: "Simulated proposals and predictions",
  };
  if (layout === "b")
    return {
      ...frame,
      share: [1.5, 1],
      under: <Layers c={c} photo={photo} />,
      body: (
        <div className="stack">
          <div className="two" style={{ flex: 1 }}>
            <div className="half bare with-tools"><Tools /><Canvas c={c} photo={photo} why /></div>
            <div className="half bare"><Before c={c} /></div>
          </div>
          <Foot c={c} photo={photo} />
        </div>
      ),
    };
  if (layout === "c") {
    const chips: [ReactNode, string, number | null][] = [
      ...c.subjects[0].values.map((v, i): [ReactNode, string, number] => [<Key i={i} key="k" />, v.name, labels.filter((s) => s.value === v.id).length]),
      [<span key="m" className="mark corner" />, "TCIP Agent", offered.length], [<span key="m" className="mark line" />, "Model 2", found.length], [<span key="m" className="mark line" />, "Model 1", null],
    ];
    return {
      ...frame,
      body: (
        <div className="stack">
          <div className="fill">
            <Canvas c={c} photo={photo} why>
              <div className="float chips">
                {chips.map(([mark, name, n]) => <button type="button" key={name} className={`chip ${n === null ? "" : "on"}`}>{mark}{name}<span className="n">{n ?? <I as={EyeOff} />}</span></button>)}
                <button type="button" className="chip" aria-label="Add layer"><I as={Plus} /></button>
              </div>
              <div className="float before"><Before c={c} /></div>
            </Canvas>
            <Tools over />
          </div>
          <Foot c={c} photo={photo} />
        </div>
      ),
    };
  }
  return {
    ...frame,
    body: (
      <>
        <div className="pane" style={{ width: 200 }}><Layers c={c} photo={photo} /></div>
        <Tools />
        <div className="stack"><Canvas c={c} photo={photo} /><Foot c={c} photo={photo} /></div>
        <div className="pane panel">
          <div className="peek before-day"><Before c={c} /></div>
          <PaneHead name="TCIP Agent" />
          <div className="agent narrow">
            <div className="talk"><p className="mine">Find the ones I missed.</p><p>I added {offered.length} proposals. This is <a>item {at}</a>.</p><Said c={c} photo={photo} /></div>
            <div className="ask"><span>Ask TCIP Agent</span><button type="button" className="send" aria-label="Send"><I as={ArrowUp} /></button></div>
          </div>
        </div>
      </>
    ),
  };
}
