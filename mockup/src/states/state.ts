/** A state, the view the scope gives, and what the pages ask of both. */
import type { Here, Level, To } from "../app/here";
import { cellOf } from "../design";
import { type Capture, captureYear, type Dataset, index, type Orchard, type Plant, plantsOn, type Program, type Ref, ref, same, whereOf, yearOf, yearsOf, mapsIn } from "../program";
import { type Fills, say } from "../words";

/** One state of a thing as a page shows it: which words, what fills them, what it is true of and where a click on it leads. */
export interface State {
  key: string;
  fills: Fills;
  /** The thing it is true of. Without one it is true of the page. */
  on?: Ref;
  /** What the pointer on its words shows: the rule behind them. */
  tip?: string;
  /** Where its words lead: what a count counts, or what the state opens. */
  go?: To;
  /** It is the name the page or the row carries. */
  title?: boolean;
}
/** A state with its words' fills. */
export const st = (key: string, fills: Fills = {}, more: Omit<State, "key" | "fills"> = {}): State => ({ key, fills, ...more });
/** A state when it holds, and nothing when it does not. */
export const when = (holds: unknown, key: string, fills: Fills = {}, more: Omit<State, "key" | "fills"> = {}): State[] => (holds ? [st(key, fills, more)] : []);
/** A state of several things, with its count; nothing when there are none. */
export const many = (n: number, key: string, more: Omit<State, "key" | "fills"> = {}): State[] => when(n > 0, key, { n }, more);

/** The words of a state. */
export const wordsOf = (s: State): string => say(s.key, s.fills);
/** Where a state ends that has no step here: what would change it, and who does that. */
export const endOf = (s: State): string | undefined => { const { end } = cellOf(s.key); return end && `${end[0].toUpperCase()}${end.slice(1)}`; };
/** Whether something is wrong or waits on a person: its cell offers the step that mends it, or is a state of trouble. */
export const asksFor = (s: State): boolean => { const c = cellOf(s.key); return !!c.step || (c.in === "trouble" && !s.title); };

/** Steps that go on with the work, so their states are no trouble. */
const ONWARD = ["Stop", "Restore", "Reset", "Import", "Show changes", "Review", "Label", "Add trait", "Add crop", "Add orchard", "New training run", "Add subject", "Name institution", "Run inference", "Plan capture", "Build review queue", "Complete", "Switch person", "Ask Agent", "Compare", "Undo", "Connect", "Set status", "Add instruction"];
/** Whether a state is trouble, which is marked and comes first. */
export const isWrong = (s: State): boolean => asksFor(s) && !ONWARD.includes(cellOf(s.key).step ?? "");

/** The part of the program in view, by the rule that a thing is in view when it meets every ladder it touches. */
export interface View {
  /** The orchards in view: on a place selected and growing a crop in view. */
  orchards: Orchard[]; ids: Set<string>;
  /** The crops in view, those selected narrowed to those grown on the places selected, and the years in view. */
  crops: Set<string>; years: number[];
  /** The captures in view, and the orthomosaics as captures of their areas. */
  captures: Capture[]; maps: Capture[];
  /** Whether a plant is in view on the place and plants ladders. */
  plantIn: (x: Plant) => boolean;
  /** Whether anything is selected on each ladder, and on any. */
  place: boolean; plants: boolean; time: boolean; whole: boolean;
}
/** What is selected on every level, as one key. */
export const viewKey = (here: Pick<Here, Level>): string => [here.farms, here.orchards, here.blocks, here.crops, here.families, here.accessions, here.plants, here.years, here.dates].map((x) => x.join(",")).join("/");
/** What is in view: on one ladder what is selected adds up, and across ladders it narrows. */
export function viewOf(p: Program, here: Pick<Here, Level>): View {
  const at = index(p);
  const place = here.farms.length + here.orchards.length + here.blocks.length > 0;
  const blocked = new Set(here.blocks.map((b) => b.slice(0, b.indexOf("/"))));
  const plants = here.crops.length + here.families.length + here.accessions.length + here.plants.length > 0;
  const time = here.years.length + here.dates.length > 0;
  const crops = new Set(!plants ? p.crops.map((c) => c.id) : [
    ...here.crops,
    ...p.accessions.filter((a) => here.accessions.includes(a.id) || (!!a.family && here.families.includes(a.family))).map((a) => a.crop),
    ...here.plants.flatMap((id) => at.plant.get(id)?.crop ?? []),
  ]);
  const years = yearsOf(p).filter((y) => !time || here.years.includes(y) || here.dates.some((id) => { const c = at.capture.get(id); return !!c && captureYear(p, c) === y; }));
  const whole = (o: Orchard) => here.orchards.includes(o.id) || here.farms.includes(o.farm);
  const onPlace = (o: Orchard) => !place || whole(o) || blocked.has(o.id);
  if (place) { const grown = new Set(p.orchards.filter(onPlace).flatMap((o) => o.crops)); for (const c of [...crops]) if (!grown.has(c)) crops.delete(c); }
  const orchards = p.orchards.filter((o) => onPlace(o) && (!o.crops.length || o.crops.some((c) => crops.has(c))));
  const ids = new Set(orchards.map((o) => o.id));
  const onTime = (c: Capture) => !time || here.dates.includes(c.id) || here.years.includes(captureYear(p, c));
  const plantIn = (x: Plant) => {
    if (!ids.has(x.orchard)) return false;
    if (place && !whole(at.orchard.get(x.orchard) as Orchard) && !here.blocks.includes(`${x.orchard}/${x.block}`)) return false;
    if (!plants) return true;
    const a = at.accession.get(x.accession ?? "");
    return here.crops.includes(x.crop) || here.plants.includes(x.id) || (!!x.accession && here.accessions.includes(x.accession)) || (!!a?.family && here.families.includes(a.family));
  };
  return {
    orchards, ids, crops, years, plantIn, place, plants, time, whole: !place && !plants && !time,
    captures: p.captures.filter((c) => (c.orchard ? ids.has(c.orchard) : !place && !plants) && onTime(c)),
    maps: mapsIn(p).filter((c) => ids.has(c.orchard) && onTime(c)),
  };
}
/** Whether a thing is in view: it meets every ladder it touches, by its place, its plants, its crop and its time. */
export function inView(p: Program, v: View, r: Ref): boolean {
  const at = index(p);
  const crop = (c: string | null | undefined) => !c || v.crops.has(c);
  const subjectIn = (id: string) => crop(at.subject.get(id)?.crop);
  const captureIn = (id: string) => v.captures.some((c) => c.id === id) || v.maps.some((c) => c.id === id);
  switch (r.kind) {
    case "farm": return v.orchards.some((o) => o.farm === r.id);
    case "orchard": return v.ids.has(r.id);
    case "plant": { const x = at.plant.get(r.id); return !!x && v.plantIn(x); }
    case "accession": return p.plants.some((x) => x.accession === r.id && v.plantIn(x));
    case "family": return p.accessions.some((a) => a.family === r.id && inView(p, v, ref("accession", a.id)));
    case "crop": return v.crops.has(r.id);
    case "trait": case "result": return crop(at.trait.get(r.id)?.crop);
    case "method": { const m = at.method.get(r.id); return !m || crop(at.trait.get(m.trait)?.crop); }
    case "subject": return subjectIn(r.id);
    case "model": { const m = at.model.get(r.id); return !m || subjectIn(m.subject); }
    case "run": { const x = at.run.get(r.id); return !x || subjectIn(x.subject); }
    case "sweep": { const x = p.sweeps.find((w) => w.id === r.id); return !x || subjectIn(x.subject); }
    case "capture": return captureIn(r.id);
    case "image": return captureIn(whereOf(r.id)[0]);
    case "dataset": { const own = p.captures.filter((c) => c.dataset === r.id); return !own.length || own.some((c) => captureIn(c.id)); }
    case "labeling": { const l = p.labelings.find((x) => x.id === r.id); return !l || (captureIn(l.capture) && subjectIn(l.subject)); }
    case "proposals": { const q = p.proposals.find((x) => x.id === r.id); return !q || (captureIn(q.capture) && subjectIn(q.subject)); }
    case "inference": { const x = at.inference.get(r.id); return !x || (x.captures.some(captureIn) && inView(p, v, ref("model", x.model))); }
    case "reference": { const x = p.references.find((y) => y.id === r.id); return !x || (crop(at.trait.get(x.trait)?.crop) && v.years.includes(yearOf(x.on)) && x.rows.some((y) => inView(p, v, ref("plant", y.plant)))); }
    case "plan": { const x = p.capturePlans.find((y) => y.id === r.id); return !x || (v.ids.has(x.orchard) && (!x.traits.length || x.traits.some((t) => crop(at.trait.get(t)?.crop)))); }
    case "selection": { const x = p.selections.find((y) => y.id === r.id); return !x || inView(p, v, ref("plant", x.plant)); }
    case "export": { const x = p.exports.find((y) => y.id === r.id); return !x || (inView(p, v, x.of) && (!x.years.length || x.years.some((y) => v.years.includes(y))) && (!x.orchards.length || x.orchards.some((o) => v.ids.has(o)))); }
    case "evaluation": { const x = p.evaluations.find((y) => y.id === r.id); return !x || (crop(at.trait.get(x.trait)?.crop) && v.years.includes(x.year) && (!x.orchards.length || x.orchards.some((o) => v.ids.has(o)))); }
    case "raster": { const x = at.raster.get(r.id); return !x || (v.ids.has(x.orchard) && v.years.includes(yearOf(x.day))); }
    case "flight": { const x = p.flights.find((y) => y.id === r.id); return !x || (x.orchards.some((o) => v.ids.has(o)) && v.years.includes(yearOf(x.day))); }
    case "agentplan": { const a = p.agentPlans.find((x) => x.id === r.id); const on = (a?.steps ?? []).flatMap((s) => (s.on ? [s.on] : [])); return !on.length || on.some((x) => inView(p, v, x)); }
    case "file": { const f = p.files.find((x) => x.id === r.id); return !f?.of || inView(p, v, f.of); }
    default: return true;
  }
}
/** How many images some captures hold. */
export const imagesIn = (captures: Capture[]): number => captures.reduce((n, c) => n + c.count, 0);
/** Whether a plant has no image among some captures' plants: a living plant of its plot, not one found on an orthomosaic. */
export const unshot = (x: Plant, shot: Set<string>): boolean => x.state === "alive" && x.nth === 1 && !x.found && !shot.has(x.id);
/** How many images of a capture in view show a plant in view: all of them where no block and no plant is picked, else those whose plants as photographed include one in view. */
export function shownIn(p: Program, v: View, c: Capture, blocks: string[]): number {
  if (!v.plants && !blocks.length) return c.count;
  const at = index(p);
  let n = 0;
  for (let i = 0; i < c.count; i += 1) if (plantsOn(c, i).some((id) => { const x = at.plant.get(id); return !!x && v.plantIn(x); })) n += 1;
  return n;
}

/** Whether a capture's images can be opened: its dataset is found where it was. */
export const lost = (p: Program, captures: Capture[]): Capture[] => captures.filter((c) => ["no drive", "gone", "another", "unreadable"].includes(index(p).dataset.get(c.dataset)?.state ?? "") || index(p).raster.get(c.id)?.here === false);

/** What is wrong with where a dataset lies, besides its drive not being connected. */
export function misplaced(d: Dataset): State[] {
  const on = ref("dataset", d.id);
  return [
    ...when(d.state === "gone", "Dataset/its folder not found", {}, { on }), ...when(d.state === "moved", "Dataset/found in another place", { name: d.moved }, { on }),
    ...when(d.state === "another", "Dataset/another dataset stands in its place", {}, { on }), ...when(d.state === "unreadable", "Dataset/its record will not read", { why: d.why }, { on }),
  ];
}

/** The states of the page itself. */
export const ofPage = (all: State[]): State[] => all.filter((s) => !s.on);
/** The states of one thing. */
export const ofThing = (all: State[], r: Ref): State[] => all.filter((s) => same(s.on, r));
