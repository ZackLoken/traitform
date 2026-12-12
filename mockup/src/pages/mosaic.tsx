import { ChevronLeft, ChevronRight, Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { turn } from "../app/store";
import { mosaicNow } from "../canvas/edit";
import { Field } from "../draw/Field";
import { index, plotName, type Raster, ref } from "../program";
import { ofPage, type State } from "../states";
import { Row } from "../ui/parts";
import { Command, Facts, Name, Says } from "../ui/said";
import { count } from "../words";
import { Tools } from "./image";
import { useAll } from "./kit";

/** An orthomosaic on the canvas: the orchard it covers, with the plants as a layer. */
export function Mosaic({ r, states }: { r: Raster; states: State[]}) {
  const { p, here } = useAll();
  const [plants, setPlants] = useState(true);
  const o = index(p).orchard.get(r.orchard);
  if (!o) return null;
  const x = index(p).plant.get(here.at ?? "");
  const page = ofPage(states);
  const on = mosaicNow();
  if (!on) return null;
  const near = turnBy(on);
  const props = states.find((y) => y.key === "Window layout/one");
  return (
    <div className="canvas-page">
      <div className="canvas-col">
        <div className="well"><Tools />{r.here ? <Field orchard={o} mosaic color={plants ? () => null : undefined} lit={new Set(x ? [x.id] : r.gaps)} onPick={(y) => turn({ at: y.id }, true)} areas={{ all: on.all, done: r.done, on: on.area.n, onArea: (n) => turn({ at: `area-${n}` }, true) }} /> : <span className="shut-picture">Orthomosaic not found</span>}</div>
        <div className="foot"><div className="side" /><div className="rule-set"><Command name="Flag" look="icon" /><Command name="Accept all" look="icon" /><Command name="Accept" /><Command name="Edit" /><Command name="Reject" /></div><div className="side end"><button type="button" className="cmd icon" aria-label="Previous area" data-tip="Previous area" onClick={() => near(-1)}><ChevronLeft className="i" /></button><span className="soft">{`Area ${on.area.n} of ${on.all.length}`}</span><button type="button" className="cmd icon" aria-label="Next area" data-tip="Next area" onClick={() => near(1)}><ChevronRight className="i" /></button></div></div>
      </div>
      <aside className="panel" data-panel>
        <h1 className="image-name">{page.filter((s) => s.title).map((s) => <Says key={s.key} s={s} plain />)}</h1>
        <Facts all={page.filter((s) => !s.title)} />
        <section className="layers" aria-label="Layers"><div className="pane-head"><b>Layers</b><span className="grow" /><Command name="Add layer" look="icon" /></div><div className="row"><button type="button" className="eye" aria-label={plants ? "Hide plants" : "Show plants"} aria-pressed={plants} onClick={() => setPlants(!plants)}>{plants ? <Eye className="i" /> : <EyeOff className="i" />}</button>Plants<span className="n">{count((index(p).plantsIn.get(o.id) ?? []).length)}</span></div><div className="row"><Eye className="i soft" />Image<span className="n">{`${r.cm} cm`}</span></div></section>
        <section className="props">{props && <h3><Says s={props} plain /></h3>}
          {x ? <><Row name="Plant"><Name of={ref("plant", x.id)}>{plotName(x)}</Name></Row><Row name="Accession">{x.accession ? <Name of={ref("accession", x.accession)} /> : "None"}</Row></> : <><Row name="Orchard"><Name of={ref("orchard", o.id)} /></Row><Row name="Flight"><Name of={ref("flight", r.flight)} /></Row><Row name="Map system">{r.map ?? "Not stated"}</Row><Row name="In gaps">{r.gaps.length || null}</Row></>}
        </section>
      </aside>
    </div>
  );
}

/** Step from the area in hand to another. */
const turnBy = ({ all, area }: NonNullable<ReturnType<typeof mosaicNow>>) => (by: number): void => turn({ at: `area-${((area.n - 1 + by + all.length) % all.length) + 1}` }, true);
