/** The page of a point cloud or a height model. */
import { type ReactNode, useMemo, useState } from "react";

import { turn, useApp } from "../app/store";
import { classify, cutOff, notRead, reviewedIn, setLines } from "../canvas/heights";
import { paint } from "../canvas/view";
import { Above, CLASSES, MINE, Points, Slice, Surface, useStand } from "../draw/Cloud";
import { Field, HUES, Key } from "../draw/Field";
import { day, index, methodNow, nameOf, type Orchard, type Raster, ref, resultOf, sayValue, yearOf } from "../program";
import { asksFor, cloudInHand, ofPage, tooFew, treeIn } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Big, Row, Sized, useHand, Docked } from "../ui/parts";
import { Command, Facts, Name, Needs, Who } from "../ui/said";
import { count } from "../words";
import { Section, useAll } from "./kit";

/** One plant in a point cloud or a height model, seen four ways, with its top and its ground to drag. */

const HINTS: Record<string, string> = { "Move top": "Drag the top line in the slice", "Move ground": "Drag the lower line in the slice", Cut: "Drag a line between both plants, from above", "Classify points": "Drag over the part of the plant to classify" };

/** What the page shows where there is no point cloud and no height model. */
const NONE = <div className="empty"><div><h1>No point cloud and no height model</h1></div></div>;
/** The page of a point cloud or a height model, at the plant in hand. */
export function CloudPage() {
  const { p, here, v } = useAll();
  const r = cloudInHand(p, here, v);
  const o = index(p).orchard.get(r?.orchard ?? "");
  return r && o ? <Plant r={r} o={o} /> : NONE;
}
/** A plant of a raster, seen from a round about it, with its height to accept, reject or set. */
function Plant({ r, o }: { r: Raster; o: Orchard }) {
  const { p, here, states } = useAll();
  const tool = useApp((s) => s.canvas.tool);
  const kind = useApp((s) => s.canvas.kind);
  const refused = useApp((s) => s.refused);
  const [lines, setDrag] = useState<{ top: number; ground: number } | null>(null);
  const id = treeIn(p, r, here.at);
  const thin = tooFew(p, id);
  const year = yearOf(r.day);
  const set = p.heights.get(`${id}/${year}`);
  const s = useStand(p, r, o, id, thin, set);
  const lit = useMemo(() => new Set([id]), [id]);
  useHand(ref("plant", id));
  if (!s) return NONE;
  const x = index(p).plant.get(id);
  const traits = p.traits.filter((t) => t.kind === "height or volume" && t.crop === x?.crop);
  const unseen = states.find((z) => z.key === "Height model/no ground under the canopy");
  const page = ofPage(states);
  const value = (t: (typeof traits)[number]) => resultOf(p, t.id, year).values.find((z) => z.plant.id === id);
  const unread = !set && traits.some((t) => value(t)?.blank === "No value yet");
  const points = r.kind === "Point cloud";
  const now = lines ?? { top: set?.top ?? s.high, ground: set?.ground ?? 0 };
  const said = `${(now.top - now.ground).toFixed(1)} m`;
  const measured = new Set(p.traits.filter((t) => methodNow(p, t.id)?.how === "points").map((t) => t.crop));
  const all = (index(p).plantsIn.get(o.id) ?? []).filter((y) => y.state === "alive" && y.nth === 1 && measured.has(y.crop)).length;
  const view = (name: string, n: ReactNode, children: (w: number, h: number) => ReactNode) => <figure className="view" data-view={name}><figcaption><span>{name}</span><span>{n}</span></figcaption><Sized className="well">{children}</Sized></figure>;
  const boxed = (from: "slice" | "above") => (tool === "Classify points" ? (box: [number, number, number, number]) => classify({ kind, from, box }) : undefined);
  return (
    <div className="two">
      <div className="quad">
        {view(points ? "Points" : "Surface", x ? <Name of={ref("plant", x.id)} /> : null, (w, h) => <>{r.here ? (points ? <Points w={w} h={h} s={s} /> : <Surface w={w} h={h} s={s} bare={r.kind === "Ground model"} ground={r.kind !== "Canopy height model"} />) : <span className="shut-picture">File not found: it was moved or deleted</span>}
          <div className="tools" data-tools><div>
            <Command name="Move top" look="icon" /><Command name="Move ground" look="icon" />{points && <Command name="Cut" look="icon" />}
            {points && r.here && <Menu label="Classify points" command="Classify points">{(close) => [...CLASSES, ["This plant", MINE, ""] as const].map(([name, k]) => <MenuItem key={name} name={name} checked={tool === "Classify points" && kind === k} onPick={() => { close(); paint({ tool: "Classify points", kind: k }); }} />)}</Menu>}
          </div></div>{(refused || HINTS[tool]) && <span className="hint" role="status">{refused || HINTS[tool]}</span>}</>)}
        {view("Slice", null, (w, h) => (r.here ? <Slice w={w} h={h} s={s} lines={now} said={thin && !set && !lines ? "No height" : unread && !lines ? `Proposed ${said}` : said} unseen={unseen ? "Ground not seen here" : null} put={tool === "Move top" ? "top" : tool === "Move ground" ? "ground" : null} onDrag={setDrag} onDrop={(to) => { setDrag(null); setLines(to.top, to.ground); if (tool.startsWith("Move")) paint({ tool: "Select" }); }} onBox={boxed("slice")} /> : null))}
        {view("From above", null, (w, h) => (r.here ? <Above w={w} h={h} s={s} cut={set?.cut} onCut={tool === "Cut" ? cutOff : undefined} onBox={boxed("above")} /> : null))}
        {view("Orchard", <Name of={ref("orchard", o.id)} />, () => <Field orchard={o} lit={lit} color={(y) => (y.id === id ? "#fff" : p.heights.has(`${y.id}/${year}`) ? HUES[2] : HUES[0])} onPick={(y) => turn({ at: y.id }, true)} />)}
      </div>
      <Docked><aside className="panel" data-panel>
        <div className="head-row"><h1>{x && <Name of={ref("plant", x.id)} />}</h1><span className="grow" /><Command name="Previous plant" look="icon" /><Command name="Next plant" look="icon" /></div>
        <Facts all={page.filter((z) => !asksFor(z))} /><Needs all={page.filter(asksFor)} />
        {traits.map((t) => { const q = value(t); const g = p.references.find((z) => z.trait === t.id && yearOf(z.on) === year)?.rows.find((z) => z.plant === id); const n = lines && t.unit === "m" ? said : q && q.n !== null ? sayValue(p, t, q) : q?.blank === "No value yet" && t.unit === "m" ? `Proposed ${said}` : q?.blank ?? "None"; return <div key={t.id} className="measure"><Name of={ref("trait", t.id)} /><Big n={n} />{q?.blank === "No value yet" && !lines && <Command name="Update results" look="small" on={ref("trait", t.id)} />}<p>{t.means}</p>{g && <Row name="Reference">{sayValue(p, t, { n: g.value })}</Row>}</div>; })}
        {!traits.length && <div className="measure"><span>Height</span><Big n={said} /></div>}
        <div className="measure"><span>Canopy width</span><Big n={`${(s.wide * 2).toFixed(1)} m`} /><p>Across the canopy, seen from above</p></div>
        {set ? <Row name={set.rejected ? "Rejected by" : "Reviewed by"}><Who id={set.by} />{`, ${day(set.on)}`}</Row> : <Row name="Reviewed">{notRead() ?? "Not yet"}</Row>}
        <Row name="Plants reviewed">{`${count(reviewedIn(p, r))} of ${count(all)}`}</Row>
        <div className="pair"><Command name="Accept" /><Command name="Reject" /></div>
        {points && <Section name="Points"><Key all={[["This plant", "#84c688", s.counts[MINE] ?? 0] as [string, string, number], ...CLASSES.map(([name, k, color]): [string, string, number] => [name, color, s.counts[k] ?? 0])]} /></Section>}
        {index(p).crop.get(x?.crop ?? "") && <Row name="Accession">{x?.accession ? <Name of={ref("accession", x.accession)}>{nameOf(p, ref("accession", x.accession))}</Name> : "None"}</Row>}
      </aside></Docked>
    </div>
  );
}
