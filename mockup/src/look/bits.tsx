import {
  ArrowUp, Bell, Bot, BoxIcon, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleHelp, EyeOff,
  Flag, Hand, type LucideIcon, MousePointer2, MoveHorizontal, MoveVertical, Pencil, Pentagon, Play, Plus, Redo2,
  Search, Sparkles, Square, Tag, Undo2, X,
} from "lucide-react";
import type { ReactNode } from "react";

import { bounds } from "../content/outline";
import { type Content, datesOf, isLabel, type Photo, type Shape, shortDate } from "../content/types";

/** The values' colors: the Savanna Institute's Lake Blue, Yellow and Orange, moved until each pair is told apart by the
 *  color-vision check of the chart skill. */
export const COLORS = ["#3aa7cc", "#bd9a14", "#cc5236"];
export const small = (p: Photo) => p.url.replace("/photos/", "/thumbs/");

export const I = ({ as: As, cls = "" }: { as: LucideIcon; cls?: string }) => <As className={`i ${cls}`} aria-hidden />;
export const Act = ({ as, on, off, text, name }: { as: LucideIcon; on?: boolean; off?: boolean; text?: string; name: string }) => (
  <button type="button" aria-label={name} className={`act ${on ? "on" : ""} ${off ? "off" : ""} ${text ? "wide" : ""}`}>
    <I as={as} />
    {text}
  </button>
);
/** Who did a thing: a person's initials, or the agent. */
export const Who = ({ name }: { name?: string }) => (
  name ? <span className="who" aria-label={name}>{name.split(" ").map((w) => w[0]).join("")}</span> : <span className="who" aria-label="TCIP Agent"><Bot aria-hidden /></span>
);
/** What a number was made from: the model, the labels and who reviewed them. */
export const Made = ({ model, labels, by }: { model: string; labels: string; by: string }) => (
  <div className="made"><I as={BoxIcon} />{model}<I as={Tag} />{labels}<Who name={by} /></div>
);
export const Key = ({ i }: { i: number }) => <span className="key" style={{ background: COLORS[i] }}>{i + 1}</span>;

function Outline({ s, color, proposal, on }: { s: Shape; color: string; proposal: boolean; on: boolean }) {
  const [x, y, w, h] = bounds(s);
  const line = { fill: "none", vectorEffect: "non-scaling-stroke" as const };
  if (proposal) {
    const a = Math.min(w, h) * 0.4;
    const [r, b] = [x + w, y + h];
    const d = `M${x} ${y + a}V${y}H${x + a}M${r - a} ${y}H${r}V${y + a}M${r} ${b - a}V${b}H${r - a}M${x + a} ${b}H${x}V${b - a}`;
    return (
      <>
        <path d={d} {...line} stroke="#000" strokeOpacity={0.6} strokeWidth={4} />
        <path d={d} {...line} stroke={color} strokeWidth={2} />
      </>
    );
  }
  const draw = (props: object) =>
    s.polygon
      ? <polygon points={s.polygon.map((p) => p.join(",")).join(" ")} {...line} {...props} />
      : <rect x={x} y={y} width={w} height={h} rx={4} {...line} {...props} />;
  return (
    <>
      {on && <rect x={x - 14} y={y - 14} width={w + 28} height={h + 28} rx={10} {...line} stroke="#fff" strokeWidth={2} />}
      {draw({ stroke: "#000", strokeOpacity: 0.55, strokeWidth: 3.5 })}
      {draw({ stroke: color, strokeWidth: 1.75, fill: color, fillOpacity: 0.22 })}
    </>
  );
}

const valueOf = (c: Content, s: Shape) => c.subjects[0].values.findIndex((v) => v.id === s.value);
export const proposalsOn = (c: Content, p: Photo) =>
  p.shapes.filter((s) => !isLabel(s) && !s.ruled && c.sets.find((z) => z.id === s.set)?.kind === "proposals");
/** The topmost label of a photo, the one the pictures hold selected. */
export const topmost = (p: Photo) => p.shapes.filter(isLabel).sort((a, b) => bounds(a)[1] - bounds(b)[1])[0];

export function Stage({ c, photo, item }: { c: Content; photo: Photo; item: Shape }) {
  const color = (s: Shape) => COLORS[valueOf(c, s)] ?? "#c7b299";
  const [x, y, w] = bounds(item);
  return (
    <div className="well">
      <div className="stage">
        <div className="photo">
          <img src={photo.url} alt="" />
          <svg viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden>
            {photo.shapes.filter(isLabel).map((s) => <Outline key={s.id} s={s} color={color(s)} proposal={false} on={s === item} />)}
            {proposalsOn(c, photo).map((s) => <Outline key={s.id} s={s} color={color(s)} proposal on={false} />)}
          </svg>
          <span className="tag" style={{ left: `${((x + w / 2) / photo.width) * 100}%`, top: `${(y / photo.height) * 100}%`, color: color(item) }}>
            {c.subjects[0].values[valueOf(c, item)]?.name}
          </span>
        </div>
      </div>
    </div>
  );
}

const DRAW: [LucideIcon, string][] = [[MousePointer2, "Select"], [Hand, "Pan"], [Square, "Box"], [Pentagon, "Polygon"]];
export const Tools = () => (
  <>
    {DRAW.map(([icon, name], i) => <Act key={name} as={icon} name={name} on={i === 0} />)}
    <span className="gap" />
    <Act as={Sparkles} name="Auto-annotate" />
    <span className="gap" />
    <Act as={Undo2} name="Undo" />
    <Act as={Redo2} name="Redo" off />
  </>
);

export function Foot({ c, photo }: { c: Content; photo: Photo }) {
  const offered = proposalsOn(c, photo).length;
  return (
    <div className="foot">
      <div className="side">
        <Act as={ChevronLeft} name="Previous image" />
        <span className="count"><b>{c.photos.indexOf(photo) + 1}</b> of {c.photos.length}</span>
        <Act as={ChevronRight} name="Next image" />
      </div>
      <div className="side">
        <Act as={ChevronLeft} name="Previous item" />
        <span className="count"><b>2</b> of {photo.shapes.filter(isLabel).length + offered}</span>
        <Act as={ChevronRight} name="Next item" />
        <span className="gap" />
        <Act as={Flag} name="Flag" />
        <Act as={CheckCheck} name="Accept all" text={String(offered)} />
        <Act as={Check} name="Accept" />
        <Act as={Pencil} name="Edit" />
        <Act as={X} name="Reject" />
      </div>
      <div className="side end">
        <Act as={MoveVertical} name="Fit Height" on />
        <Act as={MoveHorizontal} name="Fit Width" />
        <span className="count zoom">19%</span>
        <span className="gap" />
        <button type="button" className="act wide done" aria-label="Complete"><I as={CircleCheck} /><span className="word">Complete</span></button>
      </div>
    </div>
  );
}

export function Layers({ c, photo, item }: { c: Content; photo: Photo; item: Shape }) {
  const labels = photo.shapes.filter(isLabel);
  return (
    <>
      <div className="row head">Labels<span className="n">{labels.length}</span></div>
      {c.subjects[0].values.map((v, i) => (
        <div key={v.id} className={`row ${v.id === item.value ? "on" : ""}`}>
          <Key i={i} />{v.name}<span className="n">{labels.filter((s) => s.value === v.id).length}</span>
        </div>
      ))}
      <div className="row head">Proposals</div>
      <div className="row"><span className="mark corner" />TCIP Agent<span className="n">{proposalsOn(c, photo).length}</span></div>
      <div className="row head">Predictions</div>
      {c.sets.filter((s) => s.kind === "predictions").map((m) => (
        <div key={m.id} className="row hid">
          <span className="mark line" />{c.models.find((x) => x.id === m.model)?.name}
          <span className="n"><I as={EyeOff} /></span>
        </div>
      ))}
      <div className="row add"><I as={Plus} />Add layer</div>
    </>
  );
}

export const Facts = ({ title, rows }: { title: ReactNode; rows: [string, ReactNode, boolean?][] }) => (
  <div className="props">
    <h2>{title}</h2>
    {rows.map(([k, v, link]) => (
      <div className="kv" key={k}><span>{k}</span><span className={link ? "link" : ""}>{v}</span></div>
    ))}
  </div>
);
export const ShapeFacts = ({ c, photo }: { c: Content; photo: Photo }) => (
  <Facts
    title={<><span className="mark" style={{ background: COLORS[1] }} />{c.subjects[0].values[1].name}</>}
    rows={[
      ["Size", "20 × 135 px"], ["Reviewed", `${c.person}, Mar 27`], ["Source", "Model 1, 0.87", true],
      ["Image", photo.name, true], ["Plant", "A01", true], ["Used by", "Run 2, Run 3", true],
    ]}
  />
);

export const Film = ({ c, at }: { c: Content; at: Photo }) => (
  <div className="film">
    {datesOf(c).slice().reverse().map((d) => (
      <div key={d} style={{ display: "contents" }}>
        <span className="day">{shortDate(d)}</span>
        {c.photos.filter((p) => p.date === d).map((p) => (
          <button type="button" key={p.id} className={`shot ${p === at ? "on" : ""}`}>
            <img src={small(p)} alt={p.name} />
            {p.finished && <I as={Check} />}
          </button>
        ))}
      </div>
    ))}
  </div>
);

export const Agent = ({ said }: { said: ReactNode[] }) => (
  <div className="agent">
    <div className="talk">{said}</div>
    <div className="ask"><span>Ask TCIP Agent</span><button type="button" className="send" aria-label="Send"><I as={ArrowUp} /></button></div>
  </div>
);

export const Right = ({ agent }: { agent: boolean }) => (
  <div className="side end">
    <div className="search"><I as={Search} />Search</div>
    <button type="button" className="act" aria-label="Run 3, epoch 22 of 30">
      <svg className="ring" viewBox="0 0 26 26" aria-hidden>
        <circle cx="13" cy="13" r="11.5" fill="none" stroke="#3a3a3a" strokeWidth="2" />
        <circle cx="13" cy="13" r="11.5" fill="none" stroke="#8fb593" strokeWidth="2" strokeDasharray="53 73" />
      </svg>
      <Play className="i" style={{ width: 11, height: 11 }} aria-hidden />
    </button>
    <Act as={Bot} name="TCIP Agent" on={agent} />
    <button type="button" className="act" aria-label="Notifications, 2 new"><I as={Bell} /><span className="dot" /></button>
    <Act as={CircleHelp} name="Help" />
  </div>
);
export const Project = ({ c }: { c: Content }) => (
  <>
    <img className="logo" src="/assets/WHITE_SI_logo_SIDESTACKED.png" alt="Savanna Institute" />
    <button type="button" className="name">{c.about.name}<ChevronDown aria-hidden /></button>
  </>
);
