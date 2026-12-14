/** Layout C: the window is the field, the orchards, then an orchard, then a plant, then its images, with the path over it; the open page stands in one panel at the right. */
import { ChevronDown, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import { useEffect } from "react";
import { create } from "zustand";

import { pageRow } from "../design";
import { Field, FieldKey, HUES } from "../draw/Field";
import { Picture } from "../draw/Picture";
import { Next } from "../pages/kit";
import { Page } from "../pages";
import { imageId, imageOf, imagesOfPlant, index, nameOf, orchardName, plotName, ref, whereOf } from "../program";
import { firstStep } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { count } from "../words";
import { Acts } from "./Acts";
import { useTabs } from "./beside";
import { tabName } from "./Tree";
import { pagesOf, PLACES } from "./places";
import { go, useApp } from "./store";

interface Deep { orchard?: string; plant?: string; image?: string }
/** How deep the field is, kept while the panel shows a page about no place. */
const useDeep = create<Deep>(() => ({}));

/** The page of each depth of the field, which opening a thing there shows in the panel. */
const PAGE_OF = { orchard: "project/orchard", plant: "project/plant", image: "annotate/image" } as const;
/** The pages that are the field itself at its deepest: an image, or a plant's point cloud, drawn in its place. */
const DRAWN_WHOLE = ["annotate/image", "annotate/cloud"];
/** How deep the field stands, or null where it shows every orchard. */
const depthOf = (deep: Deep): keyof typeof PAGE_OF | null => (deep.image ? "image" : deep.plant ? "plant" : deep.orchard ? "orchard" : null);

/** Follow the panel into the field: an orchard, a plant or an image opened anywhere is where the field stands. */
function useFollow(): Deep {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  useEffect(() => {
    if (here.page === "project/orchard" && here.of) useDeep.setState({ orchard: here.of, plant: undefined, image: undefined });
    if (here.page === "project/plant" && here.of) useDeep.setState({ orchard: index(p).plant.get(here.of)?.orchard, plant: here.of, image: undefined });
    if (here.page === "annotate/image" && here.of) { const c = index(p).capture.get(whereOf(here.of)[0]); const plant = imageOf(p, here.of)?.plants[0]; useDeep.setState((s) => ({ orchard: c?.orchard ?? s.orchard, plant: plant ?? s.plant, image: here.of })); }
  }, [here.page, here.of]);
  return useDeep();
}

/** The path over the field: each step a way back out. */
function Path({ deep }: { deep: Deep }) {
  const p = useApp((s) => s.program);
  const x = deep.plant ? index(p).plant.get(deep.plant) : undefined;
  const steps: [string, () => void][] = [[`${count(p.orchards.length)} orchards`, () => { useDeep.setState({ orchard: undefined, plant: undefined, image: undefined }); if (DRAWN_WHOLE.includes(useApp.getState().here.page)) go({ page: "project/overview" }); }]];
  if (deep.orchard) steps.push([orchardName(p, deep.orchard), () => { useDeep.setState({ plant: undefined, image: undefined }); go({ page: PAGE_OF.orchard, of: deep.orchard }); }]);
  if (x) steps.push([plotName(x), () => { useDeep.setState({ image: undefined }); go({ page: PAGE_OF.plant, of: x.id }); }]);
  if (deep.image) steps.push([nameOf(p, ref("image", deep.image)), () => go({ page: PAGE_OF.image, of: deep.image })]);
  return <nav className="path">{steps.map(([name, back], i) => <span key={i} className="path-step">{i > 0 && <ChevronRight className="i" />}<button type="button" className={`chip ${i === steps.length - 1 ? "on" : ""}`} onClick={back}>{name}</button></span>)}</nav>;
}

/** The bar under the path: what can be done to what the field holds, while the panel shows it, and nothing else. */
function Bar({ deep }: { deep: Deep }) {
  const page = useApp((s) => s.here.page);
  const depth = depthOf(deep);
  return depth && PAGE_OF[depth] === page ? <div className="field-bar"><Acts /></div> : null;
}

/** The menu of every page, by place, named for the thing the open page is of, or by its page where the path already names the thing. */
function PageMenu({ byPage = false }: { byPage?: boolean }) {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  return (
    <Menu label="Page" className="chip on" face={<>{byPage ? pageRow(here.page).name : tabName(p, here)}<ChevronDown className="i" /></>}>
      {(close) => (
        <>
          <MenuItem name={pageRow("projects").name} checked={here.page === "projects"} onPick={() => { close(); go({ page: "projects" }); }} />
          {p.open && PLACES.map((place) => [<div key={place} className="menu-head">{place}</div>, ...pagesOf(place).map((id) => <MenuItem key={id} name={pageRow(id).name} checked={here.page === id} onPick={() => { close(); go({ page: id }); }} />)])}
        </>
      )}
    </Menu>
  );
}

/** The field at its depth: every orchard, one orchard, or a plant with its images. A program with no orchard is an empty ground with its first step. */
function Ground({ deep }: { deep: Deep }) {
  const p = useApp((s) => s.program);
  if (!p.orchards.length) return <div className="ground empty-ground"><Next step={firstStep(p)} look="main" /></div>;
  const o = deep.orchard ? index(p).orchard.get(deep.orchard) : undefined;
  const x = deep.plant ? index(p).plant.get(deep.plant) : undefined;
  if (x && o) {
    const groups = imagesOfPlant(p, x).sort((a, b) => (a.capture.day < b.capture.day ? 1 : -1));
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
  if (o) return <div className="ground"><Field orchard={o} color={(y) => HUES[Math.max(0, o.crops.indexOf(y.crop))]} tell={(y) => (y.accession ? nameOf(p, ref("accession", y.accession)) : plotName(y))} near={deep.plant} onPick={(y) => { useDeep.setState({ plant: y.id, image: undefined }); go({ page: PAGE_OF.plant, of: y.id }); }} /></div>;
  return (
    <div className="ground orchards-ground">
      <div className="orchard-grid">
      {p.orchards.map((y) => (
        <figure key={y.id} className="ground-orchard" data-orchard={y.id} onClick={() => { useDeep.setState({ orchard: y.id, plant: undefined, image: undefined }); go({ page: PAGE_OF.orchard, of: y.id }); }}>
          <figcaption>{orchardName(p, y.id)}<span className="n">{count((index(p).plantsIn.get(y.id) ?? []).filter((z) => z.state !== "replaced").length)}</span></figcaption>
          <Field orchard={y} still bare color={(z) => HUES[Math.max(0, y.crops.indexOf(z.crop))]} />
        </figure>
      ))}
      </div>
      <FieldKey orchards={p.orchards} />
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

/** The middle of layout C: the field with its path and bar, and the panel of the open page. */
export function FieldFirst() {
  const deep = useFollow();
  const whole = useTabs((s) => s.drawnOut);
  const page = useApp((s) => s.here.page);
  const depth = depthOf(deep);
  const own = !whole && !!depth && PAGE_OF[depth] === page;
  if (DRAWN_WHOLE.includes(page)) return <div className="field-first"><div className="field-col"><div className="path-row"><Path deep={deep} /><PageMenu byPage /></div><div className="field-bar"><Acts /></div><main className="page" data-page={page} key={page}><Page /></main></div></div>;
  return (
    <div className={`field-first ${whole ? "whole" : ""}`}>
      {!whole && <div className="field-col"><Path deep={deep} /><Bar deep={deep} /><Ground deep={deep} /></div>}
      <Side whole={whole} acts={!own} />
    </div>
  );
}
