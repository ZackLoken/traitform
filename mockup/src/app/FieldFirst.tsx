/** Layout C: the window is the field, the farms, then a farm's orchards, then one orchard, then a plant, then its images; the view line over it says what is in view, its place part the path; the open page stands in one panel at the right. */
import { ChevronDown, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { pageRow } from "../design";
import { Field, FieldKey, HUES } from "../draw/Field";
import { Picture } from "../draw/Picture";
import { Next } from "../pages/kit";
import { Page } from "../pages";
import { imageId, imageOf, imagesOfPlant, index, nameOf, type Orchard, orchardName, plotName, type Program, ref } from "../program";
import { firstStep, viewKey, viewOf } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Command } from "../ui/said";
import { count } from "../words";
import { Acts } from "./Acts";
import { useTabs } from "./beside";
import { type Here, HOME } from "./here";
import { tabName } from "./Tree";
import { pagesOf, PLACES, placeOf } from "./places";
import { go, turn, useApp } from "./store";
import { openView, viewParts } from "./View";

interface Deep { plant?: string; image?: string }
/** The plant and the image the field has gone into, below the orchard the view holds. */
const useDeep = create<Deep>(() => ({}));

/** The page of each depth below the orchard, which opening a thing there shows in the panel. */
const PAGE_OF = { plant: "home/plant", image: "annotate/image" } as const;
/** The pages that are the field itself at its deepest: an image, or a plant's point cloud, drawn in its place. */
const DRAWN_WHOLE = ["annotate/image", "annotate/cloud"];

/** The orchards on the places selected, or every orchard where no place is selected. */
const onPlace = (p: Program, here: Here): Orchard[] => (here.farms.length || here.orchards.length || here.blocks.length ? p.orchards.filter((o) => here.orchards.includes(o.id) || here.farms.includes(o.farm) || here.blocks.some((b) => b.startsWith(`${o.id}/`))) : p.orchards);
/** The farms of the places selected: those selected, and those of the orchards selected. */
const farmsOn = (p: Program, here: Here): string[] => [...new Set([...here.farms, ...[...here.orchards, ...here.blocks.map((b) => b.slice(0, b.indexOf("/")))].flatMap((id) => index(p).orchard.get(id)?.farm ?? [])])];
/** Put a place alone in view, and leave the plant and the image the field had gone into. */
const placeOnly = (more: Pick<Here, "farms" | "orchards">): void => placeAlone({ ...more, blocks: [] });
/** Put the place picks given in view, the plant and the image the field had gone into let go of. */
const placeAlone = (more: Pick<Here, "farms" | "orchards" | "blocks">): void => { useDeep.setState({ plant: undefined, image: undefined }); if (DRAWN_WHOLE.includes(useApp.getState().here.page)) go({ page: "home/overview", ...more }); else turn(more); };

/** Follow the panel into the field: a plant or an image opened anywhere is where the field stands, below its orchard. */
function useFollow(): Deep {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  useEffect(() => {
    if (here.page === "home/plant" && here.of) useDeep.setState({ plant: here.of, image: undefined });
    if (here.page === "annotate/image" && here.of) { const plant = imageOf(p, here.of)?.plants[0]; useDeep.setState((s) => ({ plant: plant ?? s.plant, image: here.of })); }
  }, [here.page, here.of]);
  return useDeep();
}

/** The view line across the window: its place part the path, all farms first or the one farm there is, each step a way back, then the crops and the time in view, each opening the view's menu, and Clear view. */
function Line({ deep, menu }: { deep: Deep; menu: boolean }) {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const parts = viewParts(p, here);
  const farms = farmsOn(p, here);
  const own = onPlace(p, here);
  const one = (here.farms.length || here.orchards.length || here.blocks.length) && own.length === 1 ? own[0] : undefined;
  const x = deep.plant ? index(p).plant.get(deep.plant) : undefined;
  if (!p.institution) return menu ? <div className="field-line"><span className="grow" /><PageMenu byPage /></div> : null;
  const steps: [string, () => void][] = p.farms.length ? [[p.farms.length === 1 ? p.farms[0].name : "All farms", () => placeOnly({ farms: [], orchards: [] })]] : [];
  if (farms.length) steps.push([farms.length <= 2 ? farms.map((f) => nameOf(p, ref("farm", f))).join(" and ") : `${count(farms.length)} farms`, () => placeOnly({ farms, orchards: [] })]);
  if (one) steps.push([orchardName(p, one.id), () => { useDeep.setState({ plant: undefined, image: undefined }); go({ page: "home/orchard", of: one.id, farms: [], orchards: [one.id], blocks: [] }); }]);
  else if (!here.farms.length && here.orchards.length > 1) steps.push([here.orchards.length <= 2 ? here.orchards.map((o) => orchardName(p, o)).join(" and ") : `${count(here.orchards.length)} orchards`, () => placeOnly({ farms: [], orchards: here.orchards })]);
  if (x && own.some((o) => o.id === x.orchard)) steps.push([plotName(x), () => { useDeep.setState({ image: undefined }); go({ page: PAGE_OF.plant, of: x.id }); }]);
  if (deep.image && x) steps.push([nameOf(p, ref("image", deep.image)), () => go({ page: PAGE_OF.image, of: deep.image })]);
  return (
    <div className="field-line" data-view-line>
      <nav className="path">{steps.map(([name, back], i) => <span key={i} className="path-step">{i > 0 && <ChevronRight className="i" />}<button type="button" className={`chip ${i === steps.length - 1 ? "on" : ""}`} onClick={back}>{name}</button></span>)}</nav>
      <button type="button" className="name view-words" aria-label="Crops in view" onClick={() => openView("plants")}><span className="words">{parts.plants ?? "All crops"}</span><ChevronDown className="i" /></button>
      <button type="button" className="name view-time" aria-label="Years in view" onClick={() => openView("time")}><span className="words">{parts.time ?? "All years"}</span><ChevronDown className="i" /></button>
      <Command name="Clear view" look="icon" />
      <span className="grow" />
      {menu && <PageMenu byPage />}
    </div>
  );
}

/** The bar under the line: what can be done to the plant or image the field holds, while the panel shows it, and nothing else. */
function Bar({ deep }: { deep: Deep }) {
  const page = useApp((s) => s.here.page);
  return (deep.image && page === PAGE_OF.image) || (deep.plant && !deep.image && page === PAGE_OF.plant) ? <div className="field-bar"><Acts /></div> : null;
}

/** The menu of every page, by place, named for the thing the open page is of, or by its page where the path already names the thing. */
function PageMenu({ byPage = false }: { byPage?: boolean }) {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  return (
    <Menu label="Page" className="chip on" face={<>{byPage ? pageRow(here.page).name : tabName(p, here)}<ChevronDown className="i" /></>}>
      {(close) => (
        <>
          {p.institution ? <MenuItem name={pageRow("views").name} checked={here.page === "views"} onPick={() => { close(); go({ page: "views" }); }} /> : [<div key="home" className="menu-head">{placeOf(HOME)}</div>, <MenuItem key={HOME} name={pageRow(HOME).name} checked={here.page === HOME} onPick={() => { close(); go({ page: HOME }); }} />]}
          {p.institution && PLACES.map((place) => [<div key={place} className="menu-head">{place}</div>, ...pagesOf(place).map((id) => <MenuItem key={id} name={pageRow(id).name} checked={here.page === id} onPick={() => { close(); go({ page: id }); }} />)])}
        </>
      )}
    </Menu>
  );
}

/** An orchard drawn small, which puts it alone in view on a click. */
function OrchardCard({ p, o, n }: { p: Program; o: Orchard; n: number }) {
  return (
    <figure className="ground-orchard" data-orchard={o.id} onClick={() => placeOnly({ farms: [], orchards: [o.id] })}>
      <figcaption>{orchardName(p, o.id)}<span className="n">{count(n)}</span></figcaption>
      <Field orchard={o} still bare color={(z) => HUES[Math.max(0, o.crops.indexOf(z.crop))]} />
    </figure>
  );
}

/** The field at the depth the view and the path hold: the farms, a farm's orchards, one orchard, or a plant with its images. A program with no orchard is an empty ground with its first step. */
function Ground({ deep }: { deep: Deep }) {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const v = useMemo(() => viewOf(p, here), [p, viewKey(here)]);
  if (!p.orchards.length) return <div className="ground empty-ground"><Next step={firstStep(p)} look="main" /></div>;
  const plants = (o: Orchard) => (index(p).plantsIn.get(o.id) ?? []).filter((z) => z.state !== "replaced" && v.plantIn(z)).length;
  const own = onPlace(p, here).filter((o) => v.ids.has(o.id));
  const placed = here.farms.length + here.orchards.length + here.blocks.length > 0;
  const x = deep.plant ? index(p).plant.get(deep.plant) : undefined;
  if (x && own.some((o) => o.id === x.orchard)) {
    const groups = imagesOfPlant(p, x).filter(({ capture: c }) => v.captures.includes(c)).sort((a, b) => (a.capture.day < b.capture.day ? 1 : -1));
    const clouds = p.rasters.filter((r) => r.orchard === x.orchard && r.kind !== "Orthomosaic" && r.here);
    if (!groups.length && !clouds.length) return <div className="ground"><p className="soft">No images of this plant</p></div>;
    return (
      <div className="ground plant-ground">
        {clouds.length > 0 && <div className="chips wrap">{clouds.map((r) => <button type="button" key={r.id} className="chip" data-to="annotate/cloud" onClick={() => go({ page: "annotate/cloud", of: r.id, at: x.id })}>{nameOf(p, ref("raster", r.id))}</button>)}</div>}
        {groups.map(({ capture: c, at }) => (
          <figure key={c.id} className="ground-date">
            <figcaption>{nameOf(p, ref("capture", c.id))}</figcaption>
            <div className="ground-pictures">{at.slice(0, 4).map((i) => { const id = imageId(c.id, i); return <button type="button" key={id} className={`ground-picture ${deep.image === id ? "on" : ""}`} aria-label={nameOf(p, ref("image", id))} onClick={() => { useDeep.setState({ image: id }); go({ page: PAGE_OF.image, of: id }); }}>{imageOf(p, id) && <Picture id={id} wide={420} opens={false} />}</button>; })}</div>
          </figure>
        ))}
      </div>
    );
  }
  if (placed && own.length === 1) { const o = own[0]; return <div className="ground"><Field orchard={o} color={(y) => (v.plantIn(y) ? HUES[Math.max(0, o.crops.indexOf(y.crop))] : null)} tell={(y) => (y.accession ? nameOf(p, ref("accession", y.accession)) : plotName(y))} near={deep.plant} onPick={(y) => { useDeep.setState({ plant: y.id, image: undefined }); go({ page: PAGE_OF.plant, of: y.id }); }} /></div>; }
  if (placed) {
    const flights = p.flights.filter((f) => f.orchards.some((o) => own.some((y) => y.id === o)) && v.years.includes(Number(f.day.slice(0, 4))));
    return (
      <div className="ground orchards-ground">
        {flights.length > 0 && <div className="chips wrap">{flights.map((f) => <button type="button" key={f.id} className="chip" data-to="home/images" onClick={() => go({ page: "home/images", by: "flight", of: f.id })}>{nameOf(p, ref("flight", f.id))}</button>)}</div>}
        <div className="orchard-grid">{own.map((o) => <OrchardCard key={o.id} p={p} o={o} n={plants(o)} />)}</div>
        <FieldKey orchards={own} />
      </div>
    );
  }
  return (
    <div className="ground orchards-ground">
      <div className="farm-grid">
        {p.farms.map((f) => { const mine = own.filter((o) => o.farm === f.id); return (
          <figure key={f.id} className="ground-farm" data-farm={f.id} onClick={() => placeOnly({ farms: [f.id], orchards: [] })}>
            <figcaption>{f.name}<span className="n">{count(mine.reduce((k, o) => k + plants(o), 0))}</span></figcaption>
            <div className="farm-orchards">{mine.map((o) => <div key={o.id} className="farm-orchard"><span className="soft">{o.name}</span><Field orchard={o} still bare color={(z) => HUES[Math.max(0, o.crops.indexOf(z.crop))]} /></div>)}</div>
          </figure>
        ); })}
      </div>
      <FieldKey orchards={own} />
    </div>
  );
}

/** The panel at the right: a menu of every page by place at its head, the page's commands, and the page; it draws out to the whole window and back. */
function Side({ whole, acts }: { whole: boolean; acts: boolean }) {
  const page = useApp((s) => s.here.page);
  return (
    <div className="side-panel">
      <div className="thin side-head">
        <PageMenu />
        <button type="button" className="cmd icon" aria-label={whole ? "Beside the field" : "Whole window"} data-tip={whole ? "Beside the field" : "Whole window"} onClick={() => useTabs.setState({ drawnOut: !whole })}>{whole ? <Minimize2 className="i" /> : <Maximize2 className="i" />}</button>
        {acts ? <Acts /> : <span className="grow" />}
      </div>
      <main className="page" data-page={page} key={page}><Page /></main>
    </div>
  );
}

/** The middle of layout C: the view line across the window, the field with its bar, and the panel of the open page. */
export function FieldFirst() {
  const deep = useFollow();
  const whole = useTabs((s) => s.drawnOut);
  const page = useApp((s) => s.here.page);
  const own = !whole && ((deep.image && page === PAGE_OF.image) || (deep.plant && !deep.image && page === PAGE_OF.plant));
  if (DRAWN_WHOLE.includes(page)) return <div className="field-first column"><Line deep={deep} menu /><div className="field-bar"><Acts /></div><main className="page" data-page={page} key={page}><Page /></main></div>;
  return (
    <div className="field-first column">
      <Line deep={deep} menu={false} />
      <div className={`field-body ${whole ? "whole" : ""}`}>
        {!whole && <div className="field-col"><Bar deep={deep} /><Ground deep={deep} /></div>}
        <Side whole={whole} acts={!own} />
      </div>
    </div>
  );
}
