import { ChevronDown, Image, RotateCcw, Tag } from "lucide-react";
import type { ReactNode } from "react";

import type { Content, Photo, Point, Shape } from "../content/types";

import { I, Who } from "./bits";
import { Soon } from "./parts";
import { Crop, type Frame, PaneHead } from "./shell";
import { across, CALIPERS_MM, capless, centerOf, LINES, outlines, path, PER_MM, SHOWN, whole } from "./sizes";

type Box = [number, number, number, number];
type Kind = "same" | "added" | "removed" | "changed";
const OLD = "#d9a441";
const NEW = "#8fb593";
const line = { vectorEffect: "non-scaling-stroke" as const, strokeWidth: 2.5 };

/** One photo's outlines as they were and as they are. The change of the one that left the cap out is made from the photo;
 *  which was added and which removed is invented. */
function changes(photo: Photo): { s: Shape; kind: Kind; was: Point[]; now: Point[] }[] {
  const all = outlines(photo);
  const cut = capless(photo);
  const [cx, cy] = centerOf(cut.polygon ?? []);
  const away = (s: Shape) => { const [x, y] = centerOf(s.polygon ?? []); return s === cut ? Infinity : Math.hypot(x - cx, y - cy); };
  const beside = all.reduce((a, b) => (away(b) < away(a) ? b : a));
  return all.map((s) => {
    const was = s.polygon ?? [];
    return { s, kind: s === cut ? "changed" : s === beside ? "added" : "same", was, now: s === cut ? whole(was) : was };
  });
}

const Sign = ({ x, y, text }: { x: number; y: number; text: string }) => <g><circle cx={x} cy={y} r={30} fill="#fff" /><text x={x} y={y + 15} textAnchor="middle" fontSize={46} fontWeight={700} fill="#161616">{text}</text></g>;
function Then({ photo, side }: { photo: Photo; side: "old" | "new" | "both" }) {
  return (
    <>
      {changes(photo).map(({ s, kind, was, now }) => {
        const right = Math.max(...now.map((p) => p[0]));
        const [, cy] = centerOf(now);
        if (kind === "same") return <polygon key={s.id} points={path(now)} fill="none" stroke="#fff" strokeOpacity={0.55} {...line} strokeWidth={1.25} />;
        if (side === "old") return kind === "added" ? null : <polygon key={s.id} points={path(was)} fill={OLD} fillOpacity={0.22} stroke={OLD} {...line} />;
        if (side === "new" || kind === "added") return <g key={s.id}><polygon points={path(now)} fill={NEW} fillOpacity={0.22} stroke={NEW} {...line} />{side === "both" && <Sign x={right} y={cy - 130} text="+" />}</g>;
        return <g key={s.id}><path d={`M${path(now)}ZM${path(was)}Z`} fillRule="evenodd" fill={NEW} fillOpacity={0.6} /><polygon points={path(was)} fill="none" stroke={OLD} {...line} /><polygon points={path(now)} fill="none" stroke={NEW} {...line} /></g>;
      })}
    </>
  );
}

const Between = () => (
  <div className="pick2"><button type="button" className="pick"><span><i className="dot1 filled" style={{ background: OLD }} />Version 1, Oct 2</span><I as={ChevronDown} /></button><button type="button" className="pick"><span><i className="dot1 filled" style={{ background: NEW }} />Version 2, today</span><I as={ChevronDown} /></button></div>
);
/** The plant's size from each version's outlines, measured on them with the photo's own scale. */
function sizes(photo: Photo) {
  const all = changes(photo);
  const mean = (p: Point[][]) => p.reduce((s, q) => s + across(q), 0) / p.length / PER_MM;
  const [was, now] = [mean(all.filter((x) => x.kind !== "added").map((x) => x.was)), mean(all.map((x) => x.now))];
  if (Math.abs(now - CALIPERS_MM) > 0.05) throw new Error(`${SHOWN} measures ${now.toFixed(2)} mm by its labels, and ${CALIPERS_MM} by calipers`);
  return { was, now };
}
function List({ c }: { c: Content }) {
  const s = sizes(c.photos[0]);
  const rows: [ReactNode, string, ReactNode, boolean?][] = [
    [<span key="a" className="two-tone filled" />, "1 outline changed", <><Who key="w" name={c.person} />Cap included</>, true],
    [<span key="b" className="sign">+</span>, "1 outline added", <><Who key="w" />Accepted by<Who name={c.person} /></>],
    [<span key="c" className="sign off">=</span>, "6 not changed", <><Who key="w" name="Lee Park" />Drawn Oct 2</>],
  ];
  return (
    <div className="changes">
      {rows.map(([mark, name, who, on], i) => (
        <div key={name} className={`change ${on ? "on" : ""}`}>{mark}<div><b>{name}</b><span className="by">{who}</span></div>{i < 2 && <button type="button" className="act" aria-label="Undo this change"><I as={RotateCcw} /></button>}</div>
      ))}
      <div className="kv wide"><span>{SHOWN} by its labels</span><span>{s.was.toFixed(1)} to {s.now.toFixed(1)} mm</span></div>
      <div className="kv wide"><span>{SHOWN} by calipers</span><span>{CALIPERS_MM.toFixed(1)} mm</span></div>
      <div className="kv wide apart"><span>Two people, same outlines</span><span>0.6 mm apart</span></div>
    </div>
  );
}
/** What was made from the first version. */
const Uses = ({ c }: { c: Content }) => (
  <div className="uses">
    <div className="use"><b>Model 2</b><span>Trained on version 1</span></div>
    <div className="use"><b>{c.traits[0].name}, {LINES.length} accessions</b><span>Measured by Model 2</span></div>
    <div className="use"><b>Export, Oct 9</b><span className="by"><Who name={c.person} />Sent with version 1</span></div>
  </div>
);
const Acts = () => (
  <div className="acts pad"><button type="button" className="go"><I as={Tag} />Train on version 2</button><button type="button" className="go quiet"><I as={RotateCcw} />Restore version 1<Soon /></button><p className="soft">{SHOWN} is a holdout plant and stays out of training.</p></div>
);
const CHANGED = [SHOWN, "A16", "B09", "B12", "C02", "D11", "E05"];
const Where = () => <div className="chips changed">{CHANGED.map((id) => <button type="button" key={id} className={`chip ${id === SHOWN ? "on" : ""}`}>{id}</button>)}</div>;

export function versions(c: Content, layout: string): Frame {
  const photo = c.photos[0];
  const frame = {
    place: "Annotate", path: [SHOWN, "Labels"], lit: "Version 2, today", open: { under: "Labels", rows: ["Version 1, Oct 2", "Version 2, today"] },
    tabs: [[{ icon: Tag, name: "Version 1, Oct 2" }], [{ icon: Tag, name: "Version 2, today" }, { icon: Image, name: SHOWN, loose: true }]], simulated: "Simulated versions and sizes", soon: true,
  };
  const wide: Box = [250, 600, 1960, 1500];
  const made = "Out of date, made from version 1";
  const both = changes(photo).filter((x) => x.kind !== "same").map((x) => centerOf(x.now));
  const split: Box = [both[0][0] / 2 + both[1][0] / 2 - 816, both[0][1] / 2 + both[1][1] / 2 - 650, 1700, 1300];
  if (layout === "b")
    return {
      ...frame,
      body: (
        <div className="stack">
          <div className="two" style={{ flex: 1.6 }}>
            <div className="half bare"><Crop photo={photo} at={[250, 600, 1960, 1300]}><Then photo={photo} side="old" /></Crop></div>
            <div className="half bare"><Crop photo={photo} at={[250, 600, 1960, 1300]}><Then photo={photo} side="new" /></Crop></div>
          </div>
          <div className="half foot-panel"><div className="foot-three"><List c={c} /><div className="uses-row"><PaneHead name={made} /><Uses c={c} /></div><div><Acts /><PaneHead name="Changed on 7 plants" /><Where /></div></div></div>
        </div>
      ),
    };
  if (layout === "c")
    return {
      ...frame,
      body: (
        <>
          <div className="fill">
            <div className="canvas"><Crop photo={photo} at={split}><Then photo={photo} side="new" /></Crop></div>
            <div className="canvas swipe"><Crop photo={photo} at={split}><Then photo={photo} side="old" /></Crop></div>
            <span className="knife"><i /></span><span className="float side-name left"><i className="dot1 filled" style={{ background: OLD }} />Version 1</span><span className="float side-name right"><i className="dot1 filled" style={{ background: NEW }} />Version 2</span>
          </div>
          <div className="pane panel big-panel">
            <PaneHead name={<b>Labels</b>} /><Between /><List c={c} /><PaneHead name={made} /><Uses c={c} /><Acts />
            <PaneHead name="Changed on 7 plants" /><Where />
          </div>
        </>
      ),
    };
  return {
    ...frame,
    body: (
      <>
        <div className="pane" style={{ width: 282 }}><PaneHead name={<b>Labels</b>} /><Between /><List c={c} /><PaneHead name="Changed on 7 plants" /><Where /></div>
        <div className="canvas"><Crop photo={photo} at={wide}><Then photo={photo} side="both" /></Crop></div>
        <div className="pane panel"><PaneHead name={made} /><Uses c={c} /><Acts /></div>
      </>
    ),
  };
}
