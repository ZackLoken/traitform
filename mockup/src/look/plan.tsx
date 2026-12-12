import { ArrowUp, Check, ChevronLeft, ChevronRight, Circle, CircleDot, Image, ListChecks, Lock, type LucideIcon, Pencil, Plus, X } from "lucide-react";

import type { Content } from "../content/types";

import { I, Who } from "./bits";
import { GROWN } from "./field";
import { Asked, Field, Soon } from "./parts";
import { Crop, type Frame, PaneHead, Sized } from "./shell";

const OTHER = "Lee Park";
const APART = 14;
/** How far two invented people's ratings of each plant lie apart. */
const gap = new Map(GROWN.map((b, i) => [b.id, i % 9 === 4 && i < 9 * APART ? 2 : i % 5 < 2 ? 1 : 0]));
const far = GROWN.filter((b) => gap.get(b.id) === 2).length;
const FIRST = GROWN.find((b) => gap.get(b.id) === 2)?.id;
const near = GROWN.filter((b) => gap.get(b.id) === 1).length;
const share = (n: number) => `${Math.round((n / GROWN.length) * 100)}%`;

/** Same, 1 apart and 2 apart, from dim to white. */
const APARTS = ["#444442", "#8f8f8b", "#ffffff"];

type State = "done" | "now" | "next";
const STEPS: [State, string, string][] = [
  ["done", "Read the images", "240 images, both sides of 120 plants"],
  ["done", "Compare the two raters", `Same on ${share(GROWN.length - far - near)}, 1 apart on ${share(near)}`],
  ["now", `Settle ${far} plants rated 2 apart`, "Awaiting your answer"],
  ["next", "Train on the ratings", "About 1 h. Both ratings count where 1 apart"],
  ["next", "Evaluate on 30 holdout plants", "No accession on both sides"],
  ["next", "Rate all 120 plants", ""],
  ["next", "Export the ratings and their error", ""],
];
const MARK: Record<State, LucideIcon> = { done: Check, now: CircleDot, next: Circle };
const Steps = () => (
  <div className="steps">
    {STEPS.map(([state, name, why]) => (
      <div key={name} className={`step ${state}`}>
        <I as={MARK[state]} cls={state === "done" ? "good" : ""} />
        <div><b>{name}</b>{why && <span>{why}</span>}</div>
        {state === "done" ? <button type="button" className="link">Evidence</button> : state === "next" ? <span className="edit"><button type="button" className="act" aria-label="Edit step"><I as={Pencil} /></button><button type="button" className="act" aria-label="Remove step"><I as={X} /></button></span> : null}
      </div>
    ))}
    <div className="row add"><I as={Plus} />Add step</div>
  </div>
);

/** The five ratings on one line, with who gave which, and the three that nobody has described. */
const Scale5 = ({ c }: { c: Content }) => (
  <div className="rate">
    <div className="rate-line filled">
      {[1, 2, 3, 4, 5].map((n) => (
        <div key={n}><span className="rate-who">{n === 2 && <><Who name={c.person} />{c.person}</>}{n === 4 && <><Who name={OTHER} />{OTHER}</>}</span><i /><b>{n}</b></div>
      ))}
    </div>
    <div className="rate-foot"><span>Least</span><span>2, 3 and 4 have no description yet. <button type="button" className="link">Describe them</button></span><span>Most</span></div>
  </div>
);
const Question = ({ c }: { c: Content }) => (
  <div className="question">
    <div className="q-head"><Asked /><b>Whose rating counts for these {far}?</b></div>
    <p>{OTHER} rated from both sides of the plant, {c.person} from one. I would use {OTHER}'s.</p>
    <div className="acts"><button type="button" className="go">{OTHER}'s for all {far}</button><button type="button" className="go quiet">{c.person}'s</button><button type="button" className="go quiet">Leave {far} out</button></div>
  </div>
);
const Photo = ({ c, tall }: { c: Content; tall?: boolean }) => (
  <figure className="day-photo plan-fig">
    <figcaption><span><b>{FIRST}</b><span className="seg"><button type="button" className="on">East</button><button type="button">West</button></span></span><span><button type="button" className="act" aria-label="Previous plant"><I as={ChevronLeft} /></button>1 of {far}<button type="button" className="act" aria-label="Next plant"><I as={ChevronRight} /></button></span></figcaption>
    <Crop photo={c.photos[2]} at={tall ? [120, 420, 2160, 2780] : [120, 620, 2160, 1900]} />
  </figure>
);
const Told = () => (
  <>
    <PaneHead name="Your instructions" />
    <div className="told"><span>Rate from both sides of a plant.</span><button type="button" className="act" aria-label="Edit"><I as={Pencil} /></button></div>
    <div className="told"><span>Ask before any run over 2 hours.</span><button type="button" className="act" aria-label="Edit"><I as={Pencil} /></button></div>
    <div className="row add"><I as={Plus} />Add instruction</div>
    <PaneHead name="Platform rules" />
    <div className="told fixed"><I as={Lock} /><span>Holdout plants never train a model.</span></div>
    <div className="told fixed"><I as={Lock} /><span>Only you say what a trait means.</span></div>
  </>
);
const Ask = () => <div className="ask"><span>Ask TCIP Agent</span><button type="button" className="send" aria-label="Send"><I as={ArrowUp} /></button></div>;
const Stop = () => <button type="button" className="go quiet small stop"><I as={X} />Cancel plan</button>;
const Asked4 = ({ c }: { c: Content }) => <p className="mine">Rate {c.traits[0].name.toLowerCase()} on every plant from the March images.</p>;

const Talk = ({ c }: { c: Content }) => (
  <div className="talk"><Asked4 c={c} /><p>One rating from 1 to 5 for each plant, as your trait says. I wrote a plan of {STEPS.length} steps and two are done.</p><p>The raters are 2 apart on <a>{far} plants</a>. I need your answer before I train.</p></div>
);

export function plan(c: Content, layout: string): Frame {
  const name = c.traits[0].name;
  const frame = {
    place: "Project", path: ["Field", "Plan"], lit: name, open: { under: "Traits", rows: [name] },
    tabs: [[{ icon: ListChecks, name: "Plan" }], [{ icon: Image, name: FIRST ?? "" }]], simulated: "Simulated ratings and plan", soon: true,
  };
  const head = <div className="title"><h1>{name}</h1><span className="soft then">Plan<Soon /></span><Stop /></div>;
  if (layout === "b")
    return {
      ...frame,
      share: [1.15, 1],
      body: (
        <div className="two">
          <div className="half">{head}<div className="duo plan-duo"><div><Steps /></div><div><Told /></div></div><div className="agent in-half"><Talk c={c} /><Ask /></div></div>
          <div className="half bare col"><Photo c={c} /><Scale5 c={c} /><Question c={c} /></div>
        </div>
      ),
    };
  if (layout === "c")
    return {
      ...frame,
      body: (
        <>
          <div className="deep">
            <div className="beside">
              <Sized>{(w, h) => <Field w={w} h={h} size={Math.min(17, w / 62)} color={(b) => APARTS[gap.get(b.id) ?? 0]} scale={(b) => [0.7, 0.85, 1.15][gap.get(b.id) ?? 0]} lit={(b) => b.id === FIRST} />}</Sized>
              <Photo c={c} tall />
            </div>
            <div className="keys under-keys">{["Same rating", "1 apart", "2 apart"].map((t, i) => <span key={t}><i className="dot1 filled" style={{ background: APARTS[i] }} />{t}</span>)}</div>
          </div>
          <div className="pane panel big-panel">{head}<div className="talk quoted"><Asked4 c={c} /></div><Steps /><button type="button" className="row told-row"><I as={ListChecks} />2 instructions, 2 platform rules<I as={ChevronRight} cls="fold" /></button><Scale5 c={c} /><Question c={c} /></div>
        </>
      ),
    };
  return {
    ...frame,
    body: (
      <>
        <div className="pane" style={{ width: 392 }}>{head}<Steps /><div className="space" /><div className="told-block"><Told /></div></div>
        <div className="mid"><Photo c={c} tall /><Scale5 c={c} /><Question c={c} /></div>
        <div className="pane panel">
          <PaneHead name="TCIP Agent" />
          <div className="agent narrow">
            <Talk c={c} />
            <Ask />
          </div>
        </div>
      </>
    ),
  };
}
