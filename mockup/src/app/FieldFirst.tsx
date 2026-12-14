/** Layout C: the window is the field, the orchards, then an orchard, then a plant, then its images, with the path over it; the open page stands in one panel at the right. */
import { ChevronDown, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import { useEffect } from "react";
import { create } from "zustand";

import { type CommandName, isCommand } from "../commands/registry";
import { pageRow } from "../design";
import { Field, HUES } from "../draw/Field";
import { Picture } from "../draw/Picture";
import { Next } from "../pages/kit";
import { Page } from "../pages";
import { imageId, imageOf, imagesOfPlant, index, nameOf, orchardName, plotName, ref, whereOf } from "../program";
import { firstStep } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Command } from "../ui/said";
import { count } from "../words";
import { Acts } from "./Acts";
import { ON_PAGE, pagesOf, PLACES } from "./places";
import { go, useApp } from "./store";

interface Deep { orchard?: string; plant?: string; image?: string; whole: boolean }
/** How deep the field is, kept while the panel shows a page about no place; and whether the panel is drawn out to the whole window. */
const useDeep = create<Deep>(() => ({ whole: false }));

/** The page of each depth of the field, which opening a thing there shows in the panel. */
const PAGE_OF = { orchard: "project/orchard", plant: "project/plant", image: "annotate/image" } as const;
/** How deep the field stands, or null where it shows every orchard. */
const depthOf = (deep: Deep): keyof typeof PAGE_OF | null => (deep.image ? "image" : deep.plant ? "plant" : deep.orchard ? "orchard" : null);

/** Follow the panel into the field: an orchard, a plant or an image opened anywhere is where the field stands. */
function useFollow(): Deep {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  useEffect(() => {
    if (here.page === "project/orchard" && here.of) useDeep.setState({ orchard: here.of, plant: undefined, image: undefined });
    if (here.page === "project/plant" && here.of) useDeep.setState({ orchard: index(p).plant.get(here.of)?.orchard, plant: here.of, image: undefined });
    if (here.page === "annotate/image" && here.of) { const c = index(p).capture.get(whereOf(here.of)[0]); useDeep.setState((s) => ({ orchard: c?.orchard ?? s.orchard, image: here.of })); }
  }, [here.page, here.of]);
  return useDeep();
}

/** The path over the field: each step a way back out. */
function Path({ deep }: { deep: Deep }) {
  const p = useApp((s) => s.program);
  const x = deep.plant ? index(p).plant.get(deep.plant) : undefined;
  const steps: [string, () => void][] = [[`${count(p.orchards.length)} orchards`, () => useDeep.setState({ orchard: undefined, plant: undefined, image: undefined })]];
  if (deep.orchard) steps.push([orchardName(p, deep.orchard), () => { useDeep.setState({ plant: undefined, image: undefined }); go({ page: PAGE_OF.orchard, of: deep.orchard }); }]);
  if (x) steps.push([plotName(x), () => { useDeep.setState({ image: undefined }); go({ page: PAGE_OF.plant, of: x.id }); }]);
  if (deep.image) steps.push([nameOf(p, ref("image", deep.image)), () => go({ page: PAGE_OF.image, of: deep.image })]);
  return <nav className="path">{steps.map(([name, back], i) => <span key={i} className="path-step">{i > 0 && <ChevronRight className="i" />}<button type="button" className={`chip ${i === steps.length - 1 ? "on" : ""}`} onClick={back}>{name}</button></span>)}</nav>;
}

/** The bar under the path: what can be done to what the field holds, and nothing else. */
function Bar({ deep }: { deep: Deep }) {
  const here = useApp((s) => s.here);
  const depth = depthOf(deep);
  if (!depth) return <div className="field-bar" />;
  const page = PAGE_OF[depth];
  if (here.page === page) return <div className="field-bar"><Acts /></div>;
  const on = depth === "image" ? ref("image", deep.image as string) : depth === "plant" ? ref("plant", deep.plant as string) : ref("orchard", deep.orchard as string);
  const acts = pageRow(page).acts.filter((x): x is CommandName => isCommand(x) && !(ON_PAGE[page] ?? []).includes(x));
  return <div className="field-bar"><div className="acts">{acts.map((x) => <Command key={x} name={x} on={on} />)}</div></div>;
}

/** The field at its depth: every orchard, one orchard, or a plant with its images. A program with no orchard is an empty ground with its first step. */
function Ground({ deep }: { deep: Deep }) {
  const p = useApp((s) => s.program);
  if (!p.orchards.length) return <div className="ground empty-ground"><Next step={firstStep(p)} look="main" /></div>;
  const o = deep.orchard ? index(p).orchard.get(deep.orchard) : undefined;
  const x = deep.plant ? index(p).plant.get(deep.plant) : undefined;
  if (x && o) {
    const groups = imagesOfPlant(p, x).sort((a, b) => (a.capture.day < b.capture.day ? 1 : -1));
    if (!groups.length) return <div className="ground"><p className="soft">No images of this plant</p></div>;
    return (
      <div className="ground plant-ground">
        {groups.map(({ capture: c, at }) => (
          <figure key={c.id} className="ground-date">
            <figcaption>{nameOf(p, ref("capture", c.id))}</figcaption>
            <div className="ground-pictures">{at.slice(0, 4).map((i) => { const id = imageId(c.id, i); return <button type="button" key={id} className={`ground-picture ${deep.image === id ? "on" : ""}`} aria-label={nameOf(p, ref("image", id))} onClick={() => go({ page: PAGE_OF.image, of: id })}>{imageOf(p, id) && <Picture id={id} wide={420} opens={false} />}</button>; })}</div>
          </figure>
        ))}
      </div>
    );
  }
  if (o) return <div className="ground"><Field orchard={o} color={(y) => HUES[Math.max(0, o.crops.indexOf(y.crop))]} tell={(y) => (y.accession ? nameOf(p, ref("accession", y.accession)) : plotName(y))} near={deep.plant} onPick={(y) => go({ page: PAGE_OF.plant, of: y.id })} /></div>;
  return (
    <div className="ground orchards-ground">
      {p.orchards.map((y) => (
        <figure key={y.id} className="ground-orchard" data-orchard={y.id} onClick={() => go({ page: PAGE_OF.orchard, of: y.id })}>
          <figcaption>{orchardName(p, y.id)}<span className="n">{count((index(p).plantsIn.get(y.id) ?? []).filter((z) => z.state !== "replaced").length)}</span></figcaption>
          <Field orchard={y} still color={(z) => HUES[Math.max(0, y.crops.indexOf(z.crop))]} />
        </figure>
      ))}
    </div>
  );
}

/** The panel at the right: a menu of every page by place at its head, the page's commands, and the page; it draws out to the whole window and back. */
function Side({ whole, acts }: { whole: boolean; acts: boolean }) {
  const p = useApp((s) => s.program);
  const page = useApp((s) => s.here.page);
  return (
    <div className="side-panel">
      <div className="thin side-head">
        <Menu label="Page" className="chip on" face={<>{pageRow(page).name}<ChevronDown className="i" /></>}>
          {(close) => (
            <>
              <MenuItem name={pageRow("projects").name} checked={page === "projects"} onPick={() => { close(); go({ page: "projects" }); }} />
              {p.open && PLACES.map((place) => [<div key={place} className="menu-head">{place}</div>, ...pagesOf(place).map((id) => <MenuItem key={id} name={pageRow(id).name} checked={page === id} onPick={() => { close(); go({ page: id }); }} />)])}
            </>
          )}
        </Menu>
        <button type="button" className="cmd icon" aria-label={whole ? "Beside the field" : "Whole window"} data-tip={whole ? "Beside the field" : "Whole window"} onClick={() => useDeep.setState({ whole: !whole })}>{whole ? <Minimize2 className="i" /> : <Maximize2 className="i" />}</button>
        {acts ? <Acts /> : <span className="grow" />}
      </div>
      <main className="page" data-page={page} key={page}><Page /></main>
    </div>
  );
}

/** The middle of layout C: the field with its path and bar, and the panel of the open page. */
export function FieldFirst() {
  const deep = useFollow();
  const page = useApp((s) => s.here.page);
  const depth = depthOf(deep);
  const own = !deep.whole && !!depth && PAGE_OF[depth] === page;
  return (
    <div className={`field-first ${deep.whole ? "whole" : ""}`}>
      {!deep.whole && <div className="field-col"><Path deep={deep} /><Bar deep={deep} /><Ground deep={deep} /></div>}
      <Side whole={deep.whole} acts={!own} />
    </div>
  );
}
