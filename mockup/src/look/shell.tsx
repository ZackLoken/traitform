import { Bell, BoxIcon, Bot, Calendar, CirclePause, ChevronDown, ChevronRight, CircleHelp, Database, Ellipsis, Hammer, Leaf, type LucideIcon, Play, Ruler, Search, Tag, X } from "lucide-react";
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from "react";

import type { Content, Photo } from "../content/types";

import { COLORS, I } from "./bits";
import type { Held } from "./project";

export const PLACES = ["Project", "Annotate", "Training", "Inference", "Results"];
export interface Tab { icon: LucideIcon; name: string; loose?: boolean }
export interface Frame {
  place: string;
  /** Layout C's path, from the field in. */
  path: string[];
  /** Layout B's tabs, one list for each half of the window. */
  tabs: Tab[][];
  /** The row of layout B's tree that is lit. */
  lit?: string;
  open?: { under: string; rows: string[] };
  agent?: ReactNode;
  /** What stands under layout B's tree. */
  under?: ReactNode;
  simulated?: string;
  /** Whether anything on the screen is drawn and not built. */
  soon?: boolean;
  /** Layout B's two columns, where they are not equal. */
  share?: [number, number];
  body: ReactNode;
}

/** Draw into a box whose size in pixels is known. */
export function Sized({ children, className = "" }: { children: (w: number, h: number) => ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = ref.current as HTMLDivElement;
    const watch = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return <div ref={ref} className={`sized ${className}`}>{size && children(...size)}</div>;
}

const Icons = ({ agent, held }: { agent: boolean; held: Held }) => (
  <>
    {held.job && (
      <button type="button" className="act" aria-label={held.job.name}>
        <svg className="ring" viewBox="0 0 26 26" aria-hidden>
          <circle cx="13" cy="13" r="11.5" fill="none" stroke="#3a3a3a" strokeWidth="2" />
          <circle cx="13" cy="13" r="11.5" fill="none" stroke={held.job.stopped ? "#ffffff" : "#8fb593"} strokeWidth="2" strokeDasharray={`${held.job.share * 72.3} 73`} />
        </svg>
        {held.job.stopped ? <CirclePause className="i" style={{ width: 13, height: 13 }} aria-hidden /> : <Play className="i" style={{ width: 11, height: 11 }} aria-hidden />}
      </button>
    )}
    <button type="button" className={`act ${agent ? "on" : ""}`} aria-label="TCIP Agent"><I as={Bot} /></button>
    <button type="button" className="act" aria-label={`Notifications, ${held.waiting}`}><I as={Bell} /><span className="badge">{held.waiting}</span></button>
    <button type="button" className="act" aria-label="Help"><I as={CircleHelp} /></button>
  </>
);
const Logo = () => <img className="logo" src="/assets/WHITE_SI_logo_SIDESTACKED.png" alt="Savanna Institute" />;
const Name = ({ c }: { c: Content }) => <button type="button" className="name">{c.about.name}<ChevronDown aria-hidden /></button>;

/** A pane's name, with its menu: dock, close and what else it offers. */
export const PaneHead = ({ name, n, children }: { name: ReactNode; n?: ReactNode; children?: ReactNode }) => (
  <div className="pane-head"><span>{name}</span>{n !== undefined && <span className="n">{n}</span>}{children}<button type="button" className="more" aria-label="Move or close"><I as={Ellipsis} /></button></div>
);

const upper = (w: string) => w[0].toUpperCase() + w.slice(1);
function Tree({ c, frame, held }: { c: Content; frame: Frame; held: Held }) {
  const rows: [LucideIcon, string, ReactNode][] = [
    [Calendar, "Dates", held.dates.length], [Leaf, c.about.plant === "plot" ? upper(c.about.plants) : "Plants", c.plants.length], [Tag, "Labels", held.labels.toLocaleString("en-US")], [Ruler, "Traits", c.traits.length],
    [Play, "Training runs", held.runs], [BoxIcon, "Models", held.models], [Database, "Results", held.results.length],
  ];
  return (
    <div className="pane tree">
      {rows.map(([icon, name, n]) => (
        <div key={name} style={{ display: "contents" }}>
          <div className={`row ${frame.lit === name ? "on" : ""}`}><I as={frame.open?.under === name ? ChevronDown : ChevronRight} cls="fold" /><I as={icon} />{name}<span className="n">{n}</span></div>
          {frame.open?.under === name && frame.open.rows.map((r) => <div key={r} className={`row deep ${r.startsWith(" ") ? "deeper" : ""} ${frame.lit === r.trim() ? "on" : ""}`}>{r.trim()}</div>)}
        </div>
      ))}
    </div>
  );
}

export function Shell({ c, layout, frame, held }: { c: Content; layout: string; frame: Frame; held: Held }) {
  const note = <span className="simulated">{frame.simulated}{frame.soon && <><Hammer className="soon" aria-hidden />Not built</>}</span>;
  if (layout === "b")
    return (
      <div className="win b">
        <div className="top two">
          <div className="side"><Logo /><Name c={c} /></div>
          <div className="side end"><button type="button" className="search"><I as={Search} />Search</button><Icons agent={!!frame.agent} held={held} /></div>
        </div>
        <div className="main">
          <div className="tree-col"><Tree c={c} frame={frame} held={held} />{frame.under && <div className="pane tree-under">{frame.under}</div>}</div>
          <div className="halves" style={{ "--one": `${frame.share?.[0] ?? 1}fr`, "--two": `${frame.share?.[1] ?? 1}fr` } as CSSProperties}>
            {frame.body}
            <div className="tabrow">
              {frame.tabs.map((half, i) => (
                <div className="tabs" key={half[0].name}>
                  {half.map((t, j) => (
                    <button type="button" key={t.name} className={`tab ${j === 0 ? "on" : ""} ${t.loose ? "loose" : ""}`}>
                      <I as={t.icon} />{t.name}{j === 0 && i === frame.tabs.length - 1 && <I as={X} cls="shut" />}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
          {frame.agent}
        </div>
        {note}
      </div>
    );
  if (layout === "c")
    return (
      <div className="win c">
        <div className="top">
          <div className="side">
            <Logo /><Name c={c} />
            {frame.path.map((p, i) => <span key={p} className="side"><span className="slash">/</span><button type="button" className={`name ${i < frame.path.length - 1 ? "crumb" : ""}`}>{p}</button></span>)}
          </div>
          <button type="button" className="search wide"><I as={Search} />Search, or ask TCIP Agent</button>
          <div className="side end"><Icons agent={!!frame.agent} held={held} /></div>
        </div>
        <div className="main">{frame.body}{frame.agent}</div>
        {note}
      </div>
    );
  return (
    <div className="win a">
      <div className="top">
        <div className="side"><Logo /><Name c={c} /></div>
        <div className="places">{PLACES.map((p) => <button type="button" key={p} className={`place ${p === frame.place ? "on" : ""}`}>{p}</button>)}</div>
        <div className="side end"><button type="button" className="search"><I as={Search} />Search</button><Icons agent={!!frame.agent} held={held} /></div>
      </div>
      <div className="main">{frame.body}{frame.agent}</div>
      {note}
    </div>
  );
}

/** A piece of a photo, filling its box, with marks in the photo's own pixels. */
export const Crop = ({ photo, at, children, className = "", fit = "slice" }: {
  photo: Photo; at?: [number, number, number, number]; children?: ReactNode; className?: string; fit?: "slice" | "meet";
}) => (
  <svg className={`crop ${className}`} viewBox={(at ?? [0, 0, photo.width, photo.height]).join(" ")} preserveAspectRatio={`xMidYMid ${fit}`} aria-label={photo.name}>
    <image href={photo.url} width={photo.width} height={photo.height} />
    {children}
  </svg>
);
export const colorOf = (c: Content, value: string | null) => COLORS[c.subjects[0].values.findIndex((v) => v.id === value)] ?? "#c7b299";
