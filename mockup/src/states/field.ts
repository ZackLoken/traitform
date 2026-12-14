import type { Here } from "../app/here";
import { captureYear, cloudOf, day, type Deed, empties, farmName, index, methodNow, nameOf, noise, orchardName, type Orchard, personName, type Plant, plantImages, type Program, type Raster, ref, type SavedView, resultOf, seed, shared, TODAY, yearOf, yearsOf, staleOf } from "../program";
import { problemsOf } from "./problems";
import { imagesIn, inView, many, misplaced, st, type State, unshot, type View, viewOf, when } from "./state";

/** The states the pages of the field and of the images show. */

const dateOnly = (p: Program, orchards: string[]) => [...new Set(p.captures.filter((c) => orchards.includes(c.orchard)).map((c) => c.day))];

/** The names of what a saved view picks that is no longer found: a crop or an orchard the plant database no longer lists. */
export const lostPicks = (p: Program, x: SavedView): string[] => [
  ...x.selected.crops.flatMap((id) => { const c = index(p).crop.get(id); return c && !c.found ? [c.name] : []; }),
  ...x.selected.orchards.flatMap((id) => { const o = index(p).orchard.get(id); return o && !o.found ? [orchardName(p, id)] : []; }),
];
/** The states of the saved views page. */
export function views(p: Program): State[] {
  return [
    ...when(!p.views.length, "Saved view/none"),
    ...when(p.views.length > 1, "Saved view/many", { n: p.views.length }),
    ...p.views.flatMap((x): State[] => {
      const on = ref("view", x.id);
      const twin = shared(p.views.map((y) => y.name), x.name);
      return [
        st(twin ? "Saved view/same_name" : "Saved view/one", { name: twin ? [x.name, personName(p, x.by)] : x.name }, { on, title: true }),
        st("Saved view/changed", { date: day(x.on) }, { on }),
        ...lostPicks(p, x).map((name) => st("Saved view/not_found", { name }, { on })),
      ];
    }),
  ];
}

/** The first and the last month of some days, each with its year. */
function spanOf(days: string[]): string[] {
  const all = [...days].sort();
  return (all.length ? [all[0], all[all.length - 1]] : []).map((x) => { const [month] = day(x).split(" "); return `${month} ${yearOf(x)}`; });
}
/** The states of the overview. */
export function overview(p: Program, here: Here, v: View): State[] {
  const problems = problemsOf(p).length;
  return [
    ...when(!p.institution, "Institution/none"),
    ...when(p.me === null && here.ask === "Name institution", "Person/none"),
    ...when(p.people.length > 1, "Person/changed", { name: personName(p, p.me ?? "") }),
    ...when(v.years.length > 1, "Year/many", { n: v.years.length }),
    ...when(problems > 1, "Problem/the same on the way in", { n: problems }, { go: { page: "home/overview", panes: ["notifications"] } }),
    ...v.years.flatMap((y) => when(p.captures.some((c) => captureYear(p, c) === y && yearOf(c.day) < y && c.from !== "lab"), "Year/a year that crosses New Year", { n: spanOf(p.captures.filter((c) => captureYear(p, c) === y).map((c) => c.day)) }, { on: ref("page", `year-${y}`), title: true })),
    ...v.orchards.flatMap((o) => v.years.flatMap((y) => {
      const on = ref("page", `${o.id}/${y}`);
      const seen = v.captures.some((c) => c.orchard === o.id && captureYear(p, c) === y);
      if (seen) return [];
      const read = p.references.some((r) => yearOf(r.on) === y && r.rows.some((row) => index(p).plant.get(row.plant)?.orchard === o.id));
      return read ? [st("Year/values and no images", {}, { on, go: { page: "home/reference", years: [y] } })] : [st("Year/an orchard not captured that year", {}, { on })];
    })),
  ];
}

/** The states of the institution's settings. */
export function settings(p: Program): State[] {
  return [
    ...when(!!p.institution, "Institution/one", { name: p.institution?.name ?? "" }),
    ...when(!p.databases.length, "Plant database/none"),
    ...when(p.databases.length > 1, "Plant database/many", { n: p.databases.length }),
    ...p.databases.flatMap((d) => {
      const on = ref("database", d.id);
      return [
        ...when(d.answers, "Plant database/one", { date: day(d.read) }, { on }), ...when(!d.answers, "Plant database/not_found", { date: day(d.read) }, { on }),
        ...when(d.answers && d.changes.length, "Plant database/changed", { n: d.changes.length }, { on }),
      ];
    }),
    ...when(!p.app, "Field app/none"),
    ...when(p.app?.signedIn, "Field app/one", { n: p.app?.waiting ?? 0 }, { on: ref("app", "app") }),
    ...when(p.app && !p.app.signedIn, "Field app/not_found", {}, { on: ref("app", "app") }),
  ];
}

/** How many plants of an orchard changed: gone, replaced or new. */
const changedIn = (p: Program, o: Orchard): number => p.plants.filter((x) => x.orchard === o.id && (x.gone || x.state === "replaced" || (x.since && o.changed && x.since > "2026-04-01"))).length;

/** The states of the orchards in view. */
export function orchards(p: Program, here: Here, v: View): State[] {
  const plants = p.plants.filter((x) => x.state !== "replaced" && !x.found && v.plantIn(x));
  const { plantsOf } = index(p);
  const inView = p.accessions.filter((a) => plantsOf.get(a.id)?.some((x) => v.plantIn(x)));
  const families = p.families.filter((f) => inView.some((a) => a.family === f.id));
  const alone = inView.filter((a) => plantsOf.get(a.id)?.length === 1).length;
  const unnamed = plants.filter((x) => !x.accession).length;
  const by = (which: string) => ({ page: "home/orchards", by: which });
  const twice = p.orchards.filter((o) => shared(p.orchards.map((y) => y.name), o.name));
  return [
    ...when(!p.orchards.length, "Orchard/none"), ...when(!p.plants.length, "Plant/none"), ...when(!p.accessions.length, "Accession/none"),
    ...when(v.orchards.length === 1, "Orchard/one", { n: 1 }, { go: by("orchard") }), ...when(v.orchards.length > 1, "Orchard/many", { n: v.orchards.length }, { go: by("orchard") }),
    ...when(inView.length, "Accession/many", { n: inView.length }, { go: by("accession") }),
    ...when(families.length, "Family/many", { n: families.length }, { go: by("family") }),
    ...when(plants.length, "Plant/many", { n: [plants.length, new Set(plants.map((x) => `${x.orchard}/${x.plot}`)).size] }, { go: by("plant") }),
    ...many(alone, "Accession/one plant alone", { go: { ...by("accession"), find: "one plant" } }),
    ...many(unnamed, "Accession/not_found", { go: { ...by("plant"), filter: ["status:no accession"] } }),
    ...v.orchards.flatMap((o) => {
      const on = ref("orchard", o.id);
      return [
        ...when(twice.includes(o), "Orchard/same_name", { name: [o.name, farmName(p, o.farm)] }, { on, title: true, go: { page: "home/orchard", of: o.id } }),
        ...when(!o.found, "Orchard/not_found", {}, { on }),
        ...when(o.changed, "Orchard/changed", { n: changedIn(p, o), date: day(o.changed ?? TODAY) }, { on }),
        ...when(!p.captures.some((c) => c.orchard === o.id) && !p.rasters.some((r) => r.orchard === o.id), "Orchard/no images", {}, { on }),
        ...when(o.crops.length > 1, "Orchard/several crops in it", { name: o.crops.map((c) => index(p).crop.get(c)?.name ?? "") }, { on, go: { page: "home/orchard", of: o.id } }),
      ];
    }),
    ...(here.by === "accession" ? inView : []).flatMap((a) => {
      const on = ref("accession", a.id);
      const places = new Set(plantsOf.get(a.id)?.map((x) => x.orchard)).size;
      return [
        ...when(places > 1, "Accession/in several orchards", { n: places }, { on }),
        ...when(a.renamed, "Accession/changed", { name: a.renamed?.from }, { on, go: { page: "home/history", find: a.name } }),
        ...when(a.like, "Accession/same_name", { name: index(p).accession.get(a.like ?? "")?.name }, { on }),
      ];
    }),
    ...(here.by === "family" ? families : []).flatMap((f) => {
      const on = ref("family", f.id);
      return [
        ...when(!f.pollen, "Family/one parent known", { name: f.seed }, { on, title: true }),
        ...when(f.changed, "Family/changed", { date: day(f.changed?.on ?? TODAY) }, { on, go: { page: "home/history", find: f.seed } }),
      ];
    }),
    ...(here.by === "plant" ? v.orchards : []).flatMap((o) => Array.from({ length: o.blocks > 1 ? o.blocks : 0 }, (_, i) =>
      st("Block/same_name", { name: orchardName(p, o.id), n: String(i + 1) }, { on: ref("block", `${o.id}/${i + 1}`), title: true, go: { page: "home/orchard", of: o.id, by: "block" } }))),
  ];
}

/** The map system of another raster than this one. */
const other = (p: Program, r: Raster): string => p.rasters.find((x) => x.map && x.map !== r.map)?.map ?? "";
/** How a map laid over an orchard stands. */
export function rasterStates(p: Program, r: Raster): State[] {
  const on = ref("raster", r.id);
  const height = r.kind !== "Orthomosaic" && r.kind !== "Point cloud";
  const surface = r.kind === "Surface model";
  const home = index(p).orchard.get(r.orchard)?.map ?? "";
  if (height)
    return [
      ...when(r.kind === "Canopy height model", "Height model/one", { date: day(r.day) }, { on, title: true, go: { page: "annotate/cloud", of: r.id } }),
      ...when(surface && !r.here, "Height model/not_found", {}, { on }),
      ...when(surface && r.redone, "Height model/changed", { date: day(r.redone ?? TODAY) }, { on }),
      ...when(!r.above, "Height model/heights above what is not stated", {}, { on }),
      ...when(surface && r.map && r.off > 0.5, "Height model/laid off the plant positions", { n: r.off.toFixed(1) }, { on }),
      ...when(surface && !r.map, "Height model/no coordinate system", {}, { on }),
    ];
  if (r.kind === "Point cloud") return [];
  return [
    st("Orthomosaic/one", { date: day(r.day) }, { on, title: true, go: { page: "annotate/image", of: r.id } }),
    ...when(r.here, "Scale/read from the orthomosaic's file", { n: r.cm.toFixed(1) }, { on }),
    ...when(!r.here, "Orthomosaic/not_found", {}, { on }),
    ...when(r.redone, "Orthomosaic/changed", { date: day(r.redone ?? TODAY) }, { on }),
    ...many(r.gaps.length, "Orthomosaic/gaps in it", { on, go: { page: "home/orchard", of: r.orchard, filter: ["images:in a gap"] } }),
    ...when(r.map === home && r.off > 0.5, "Orthomosaic/laid off the plant positions", { n: r.off.toFixed(1) }, { on }),
    ...when(!r.map, "Orthomosaic/no coordinate system", {}, { on }),
    ...when(r.map && r.map !== home, "Orthomosaic/another coordinate system than the plants", { name: [r.map ?? other(p, r), home] }, { on }),
  ];
}

/** The states of an orchard. */
export function orchard(p: Program, here: Here, v: View): State[] {
  const o = index(p).orchard.get(here.of ?? "");
  if (!o) return [];
  const all = index(p).plantsIn.get(o.id) ?? [];
  const list = { page: "home/orchard", of: o.id };
  const days = dateOnly(p, [o.id]);
  const inYears = v.captures.filter((c) => c.orchard === o.id);
  const photographed = new Set(inYears.flatMap((c) => c.plants));
  const without = all.filter((x) => unshot(x, photographed)).length;
  return [
    ...when(o.trials.length > 1, "Orchard/several trials of the plant database", { n: o.trials.length }, { go: { ...list, at: "trials" } }),
    ...when(o.listed && !o.placed, "Orchard/no plant positions"), ...when(!o.listed, "Orchard/no plant list"),
    ...when(o.blocks > 1, "Block/many", { n: o.blocks }, { go: { ...list, by: "block" } }),
    ...when(days.length === 1, "Capture date/one", { date: day(days[0] ?? TODAY) }, { go: { page: "home/images" } }),
    ...many(all.filter((x) => x.gone).length, "Plant/not_found", { go: { ...list, filter: ["status:not in the database"] } }),
    ...many(o.listed ? empties(p, o).length : 0, "Plant/empty plot", { go: list }),
    ...many(o.listed ? without : 0, "Plant/no images", { go: { ...list, filter: ["images:no image"] } }),
    ...many(all.filter((x) => x.found && !x.found.reviewed).length, "Plant/found on an orthomosaic and not reviewed"),
    ...p.flights.filter((f) => f.orchards.includes(o.id) && v.years.includes(yearOf(f.day))).flatMap((f) => [
      st("Flight/one", { date: day(f.day) }, { on: ref("flight", f.id), title: true, go: { page: "home/images", by: "flight", of: f.id } }),
      ...many(f.outside.filter((x) => index(p).plant.get(x)?.orchard === o.id).length, "Flight/covers part of an orchard", { on: ref("flight", f.id), go: { ...list, filter: ["images:outside the flight"] } }),
    ]),
    ...p.rasters.filter((r) => r.orchard === o.id && v.years.includes(yearOf(r.day))).flatMap((r) => rasterStates(p, r)),
  ];
}

/** How an image came to be tied to the plant it shows. */
export function matchStates(p: Program, plant: Plant, id: string): State[] {
  const on = ref("image", id);
  const image = plantImages(p, plant).find((x) => x.id === id);
  const c = index(p).capture.get(id.slice(0, id.lastIndexOf("-")));
  const set = image?.note.plant;
  if (!image || !c) return [];
  if (set?.app) return [st("Plant match/set here against the field app", { n: String(set.app) }, { on })];
  if (set?.by) return [st("Plant match/set by a person", { name: personName(p, set.by) }, { on })];
  if (c.match === "file name") return [st("Plant match/one", {}, { on })];
  if (c.match === "field app") return [st("Plant match/named when it was taken", {}, { on })];
  if (c.match === "position") return [st("Plant match/by its position", { n: (0.2 + noise(seed(id), 4) * 1.6).toFixed(1) }, { on })];
  return [];
}

/** The states of a plant. */
export function plant(p: Program, here: Here): State[] {
  const x = index(p).plant.get(here.of ?? "");
  if (!x) return [];
  const on = ref("plant", x.id);
  const several = p.orchards.length > 1;
  const plot = String(x.plot);
  const { accession, family } = index(p);
  const a = x.accession ? accession.get(x.accession) : undefined;
  const f = a?.family ? family.get(a.family) : undefined;
  const samples = p.samples.filter((s) => s.plant === x.id);
  const images = plantImages(p, x);
  const unseen = images.find((i) => i.note.unseen === x.id);
  return [
    st(several ? "Plant/same_name" : "Plant/one", { n: plot, name: orchardName(p, x.orchard) }, { title: true }),
    ...when(x.state === "dead", "Plant/dead", { date: day(x.since ?? TODAY) }), ...when(x.state === "replaced", "Plant/changed", { date: day(x.since ?? TODAY) }, { go: { page: "home/plant", of: x.next } }),
    ...when(x.state === "alive" && !p.databases.length, "Plant/status set here"),
    ...when(x.of > 1 && x.state !== "replaced", "Plant/several plants in one plot", { n: [x.nth, x.of] }),
    ...when(unseen, "Plant/not seen in an image", { date: day(index(p).capture.get(unseen?.capture ?? "")?.day ?? TODAY) }, { go: { page: "annotate/image", of: unseen?.id } }),
    ...when(a, "Accession/one", { name: a?.name }, { on: ref("accession", a?.id ?? ""), title: true, go: { page: "home/orchards", by: "accession", of: a?.id } }),
    ...when(f?.pollen, "Family/one", { name: [f?.seed ?? "", f?.pollen ?? ""] }, { on: ref("family", f?.id ?? ""), title: true, go: { page: "home/orchards", by: "family", of: f?.id } }),
    ...when(samples.length === 1, "Sample/one", { date: day(samples[0]?.collected ?? TODAY) }, { on: ref("sample", samples[0]?.id ?? "") }),
    ...(samples.length > 1 ? samples : []).map((s) => st("Sample/same_name", { n: s.n, date: day(s.collected) }, { on: ref("sample", s.id) })),
    ...samples.flatMap((s) => { const c = index(p).capture.get(s.capture); return when(c && yearOf(c.day) > yearOf(s.collected), "Sample/collected in one year with images in the next", { date: [day(s.collected), day(c?.day ?? TODAY)] }, { on: ref("sample", s.id) }); }),
    ...images.flatMap((i) => matchStates(p, x, i.id)),
    ...p.references.flatMap((r) => { const row = r.rows.find((y) => y.plant === x.id); return row ? [st("Reference measurements/one", { n: `${row.value}${r.unit === "%" ? "%" : r.unit ? ` ${r.unit}` : ""}` }, { on: ref("reference", r.id), go: { page: "home/reference", of: r.id } })] : []; }),
    ...p.selections.filter((z) => z.plant === x.id && z.mark === "Keep").slice(0, 1).map((z) => st("Selection/one", { name: personName(p, z.by), why: z.why }, { on })),
  ];
}

/** The states of the images in view. */
export function images(p: Program, here: Here, v: View): State[] {
  const { camera } = index(p);
  const seen = new Set(v.captures.map((c) => c.id));
  const notes = [...p.notes].filter(([id]) => seen.has(id.slice(0, id.lastIndexOf("-"))));
  const n = (test: (x: (typeof notes)[number][1]) => unknown) => notes.filter(([, x]) => test(x)).length;
  const datasets = p.datasets.filter((d) => inView(p, v, ref("dataset", d.id)));
  const rasters = p.rasters.filter((r) => v.ids.has(r.orchard) && v.years.includes(yearOf(r.day)));
  const kind = (k: Raster["kind"][]) => rasters.filter((r) => k.includes(r.kind));
  const [mosaics, heights, clouds] = [kind(["Orthomosaic"]), kind(["Canopy height model", "Surface model", "Ground model"]), kind(["Point cloud"])];
  const flights = p.flights.filter((f) => f.orchards.some((o) => v.ids.has(o)) && v.years.includes(yearOf(f.day)));
  const cameras = p.cameras.filter((k) => k.known && v.captures.some((c) => c.camera === k.id));
  const samples = p.samples.filter((s) => seen.has(s.capture));
  const total = imagesIn(v.captures);
  const never = n((x) => x.unmatched === "never");
  const none = n((x) => x.unmatched === "none near");
  const scaled = v.captures.filter((c) => p.traits.some((t) => t.kind === "size" && index(p).subject.get(t.subject ?? "")?.scene === c.scene));
  const by = (which: string, find?: string) => ({ page: "home/images", by: which, find });
  /** The images of the images page that some chips of the filter keep. */
  const kept = (...filter: string[]) => ({ page: "home/images", by: "image", filter });
  const aYear = v.years.length === 1 && p.orchards.length === 1;
  const moved = p.orchards.filter((o) => v.ids.has(o.id) && o.changed && v.captures.some((c) => c.orchard === o.id && c.match === "position"));
  return [
    ...when(!p.datasets.length, "Dataset/none"),
    ...when(datasets.length === 1, "Dataset/one", { n: 1 }, { go: by("dataset") }), ...when(datasets.length > 1, "Dataset/many", { n: datasets.length }, { go: by("dataset") }),
    ...when(aYear, "Year/one", { n: String(v.years[0]) }),
    ...when(v.captures.length > 1, "Capture date/many", { n: v.captures.length }, { go: by("capture") }),
    ...when(flights.length > 1, "Flight/many", { n: flights.length }, { go: by("flight") }),
    ...when(total, "Image/many", { n: total }, { go: by("image") }),
    ...when(cameras.length === 1, "Camera/one", { name: cameras[0]?.name }, { go: by("camera") }), ...when(cameras.length > 1, "Camera/many", { n: cameras.length }, { go: by("camera") }),
    ...when(mosaics.length > 1, "Orthomosaic/many", { n: mosaics.length }, { go: by("orthomosaic") }),
    ...when(heights.length > 1, "Height model/many", { n: heights.length }, { go: by("height") }),
    ...when(clouds.length > 1, "Point cloud/many", { n: clouds.length }, { go: by("cloud") }),
    ...when(samples.length > 1, "Sample/many", { n: samples.length }, { go: by("sample") }),
    ...when(total - never - none, "Plant match/many", { n: total - never - none }, { go: kept("match:matched") }),
    ...when(scaled.length, "Scale/many", { n: imagesIn(scaled) - n((x) => x.scale === "none") }, { go: kept("scale:with") }),
    ...when(p.app?.signedIn && p.app.waiting, "Field app/changed", { n: p.app?.waiting ?? 0 }),
    ...many(never, "Plant match/none", { go: kept("match:never") }), ...many(none, "Plant match/not_found", { go: kept("match:none near") }),
    ...when(moved.length, "Plant match/changed", {}, { go: by("capture") }), ...many(n((x) => x.plant?.better), "Plant match/a row one place off", { go: kept("match:one along") }),
    ...many(n((x) => x.undated), "Capture date/images with no date", { go: kept("problem:no date") }),
    ...many(imagesIn(v.captures.filter((c) => !camera.get(c.camera)?.known)), "Camera/none", { go: kept(...[...new Set(v.captures.filter((c) => !camera.get(c.camera)?.known).map((c) => `camera:${c.camera}`))]) }),
    ...many(n((x) => x.unreadable), "Image/unreadable", { go: kept("problem:unreadable") }), ...many(n((x) => x.removed), "Image/removed", { go: kept("problem:removed") }), ...many(n((x) => x.blurred), "Image/too blurred or dark to use", { go: kept("problem:blurred") }),
    ...many(samples.filter((s) => !s.plant && s.accession).length, "Sample/of an accession and no one plant", { go: by("sample", "of an accession") }), ...many(samples.filter((s) => !s.plant && !s.accession).length, "Sample/names no plant", { go: by("sample", "no plant") }),
    ...many(clouds.filter((r) => !r.map).length, "Point cloud/no coordinate system", { go: by("cloud") }),
    ...many(n((x) => x.scale === "none"), "Scale/none", { go: kept("scale:none") }), ...many(n((x) => x.scale === "by agent"), "Scale/read by the agent and not reviewed", { go: kept("scale:by agent") }),
    ...datasets.flatMap((d) => {
      const on = ref("dataset", d.id);
      return [
        ...when(shared(p.datasets.map((y) => y.name), d.name), "Dataset/same_name", { name: [d.name, d.place] }, { on, title: true, go: { page: "home/images", of: d.id } }),
        ...when(d.state === "no drive", "Dataset/not_found", {}, { on }), ...when(d.changed, "Dataset/changed", { n: d.changed?.files ?? 0, date: day(d.changed?.on ?? TODAY) }, { on }),
        ...misplaced(d),
      ];
    }),
    ...(here.by === "capture" || here.of ? v.captures.filter((c) => !here.of || c.dataset === here.of || here.by === "capture") : []).flatMap((c) => {
      const on = ref("capture", c.id);
      const twin = v.captures.filter((y) => y.day === c.day).length > 1;
      return [
        ...when(twin, "Capture date/same_name", { date: day(c.day), name: orchardName(p, c.orchard) }, { on, title: true, go: { page: "home/images", by: "image", of: c.id } }),
        ...when(c.added, "Capture date/changed", { n: c.added?.images ?? 0, date: day(c.added?.on ?? TODAY) }, { on }),
      ];
    }),
    ...(here.by === "flight" ? flights : []).flatMap((f) => [
      st("Flight/same_name", { date: day(f.day), n: String(f.n) }, { on: ref("flight", f.id), title: true, go: { page: "home/images", by: "flight", of: f.id } }),
      ...when(f.orchards.length > 1, "Flight/over several orchards and crops", { n: f.orchards.length }, { on: ref("flight", f.id) }),
    ]),
    ...(here.by === "orthomosaic" ? mosaics : here.by === "height" ? heights.filter((r) => r.kind === "Surface model") : here.by === "cloud" ? clouds : []).map((r) =>
      st(here.by === "orthomosaic" ? "Orthomosaic/same_name" : here.by === "height" ? "Height model/same_name" : "Point cloud/same_name", { date: day(r.day), name: orchardName(p, r.orchard) }, { on: ref("raster", r.id), title: true, go: { page: here.by === "orthomosaic" ? "annotate/image" : "annotate/cloud", of: r.id } })),
  ];
}

/** The states of the list of traits. */
export function traits(p: Program, _: Here, v: View): State[] {
  const crops = p.crops.filter((c) => v.crops.has(c.id));
  const own = p.traits.filter((t) => inView(p, v, ref("trait", t.id)));
  return [
    ...when(!crops.length, "Crop/none"), ...when(!own.length, "Trait/none"),
    ...when(crops.length === 1, "Crop/one", { name: crops[0]?.name }), ...when(crops.length > 1, "Crop/many", { n: crops.length }),
    ...when(own.length > 1, "Trait/many", { n: own.length }),
    ...crops.flatMap((c) => when(!c.found, "Crop/not_found", { name: c.name }, { on: ref("crop", c.id) })),
    ...own.flatMap((t) => {
      const on = ref("trait", t.id);
      return [
        ...when(shared(own.map((y) => y.name), t.name), "Trait/same_name", { name: [t.name, index(p).crop.get(t.crop)?.name ?? ""] }, { on, title: true, go: { page: "home/trait", of: t.id } }),
        ...when(!t.confirmed && !t.revoked, "Trait/waits for a person", {}, { on }), ...when(p.databases.length && !t.inDatabase, "Trait/not_found", {}, { on }),
      ];
    }),
  ];
}

/** The states of a trait. */
export function trait(p: Program, here: Here): State[] {
  const t = index(p).trait.get(here.of ?? "");
  if (!t) return [];
  const own = p.methods.filter((m) => m.trait === t.id);
  const now = methodNow(p, t.id);
  const offered = own.find((m) => m.state === "proposed");
  const lastMade = own.map((m) => m.version).sort((a, b) => b - a)[0] ?? 0;
  const late = now && now.version === lastMade && staleOf(p, t.id);
  const model = now?.model ? index(p).model.get(now.model) : undefined;
  return [
    st("Trait/one", { name: t.name }, { title: true }),
    ...when(t.redefined, "Trait/changed", { date: day(t.redefined?.on ?? TODAY) }), ...when(t.missing, "Trait/one answer missing", { why: t.missing }),
    ...when(t.revoked, "Trait/confirmation taken back", { date: day(t.revoked ?? TODAY) }),
    ...when(t.subject && !p.labelings.some((l) => l.subject === t.subject), "Trait/confirmed and nothing labeled"),
    ...when(now?.how === "field", "Trait/no image can show it"), ...when(t.small, "Trait/too small to see in the images there are"),
    ...when(!own.length, "Method/none"), ...when(now?.how === "people", "Method/one"), ...when(own.length > 1, "Method/many", { n: own.length }, { go: { page: "home/trait", of: t.id, at: own[0]?.id } }),
    ...when(late && now, "Method/changed", { date: day(now?.made.on ?? TODAY), n: resultsOn(p, t.id) }), ...when(offered, "Method/proposed and not confirmed"),
    ...when(now?.how === "model" && model, "Method/with a model", { n: String(model?.n) }, { go: { page: "training/model", of: model?.id } }),
    ...when(now?.how === "points", "Method/by its points", {}, { go: { page: "annotate/cloud", of: cloudOf(p, t)?.id } }),
    ...when(now?.how === "traits", "Method/calculated from other traits", { name: t.of.map((x) => nameOf(p, ref("trait", x))) }),
    ...when((now ?? offered)?.how === "custom", "Method/custom steps", { n: (now ?? offered)?.steps.length ?? 0 }),
  ];
}
/** In how many years a trait has a value. */
const resultsOn = (p: Program, id: string): number => yearsOf(p).filter((y) => resultOf(p, id, y).measured).length;

/** The states of the tables of reference measurements in view. */
export function reference(p: Program, _: Here, v: View): State[] {
  const own = p.references.filter((r) => inView(p, v, ref("reference", r.id)));
  const rows = own.reduce((n, r) => n + r.rows.filter((x) => inView(p, v, ref("plant", x.plant))).length, 0);
  return [
    ...when(!p.references.length, "Reference measurements/none"), ...when(rows > 1, "Reference measurements/many", { n: rows }),
    ...own.flatMap((r) => {
      const on = ref("reference", r.id);
      return [
        st("Reference measurements/same_name", { name: r.name, date: day(r.on) }, { on, title: true, go: { page: "home/reference", of: r.id } }),
        ...many(r.unmatched.length, "Reference measurements/not_found", { on, go: { page: "home/reference", of: r.id, find: "no plant" } }),
        ...when(r.changed, "Reference measurements/changed", { n: r.changed?.rows ?? 0, date: day(r.changed?.on ?? TODAY) }, { on }),
        ...when(!r.unit, "Reference measurements/unit not stated", {}, { on }), ...when(r.source === "tray", "Reference measurements/measured on an image by the field app", {}, { on }),
      ];
    }),
  ];
}

/** The states of the capture plans in view. */
export function capture(p: Program, _: Here, v: View): State[] {
  const own = p.capturePlans.filter((x) => inView(p, v, ref("plan", x.id)));
  return [
    ...when(!own.length, "Capture plan/none"), ...when(own.length, "Capture plan/one", { date: day(own[0]?.day ?? TODAY) }, { title: true }), ...when(own.length > 1, "Capture plan/many", { n: own.length }),
    ...own.flatMap((x) => {
      const on = ref("plan", x.id);
      return [
        st("Capture plan/same_name", { date: day(x.day), name: orchardName(p, x.orchard) }, { on, title: true, go: { page: "home/capture", of: x.id } }),
        ...when(x.stale, "Capture plan/changed", {}, { on }), ...when(x.sent, "Capture plan/handed to the field app", { date: day(x.sent ?? TODAY) }, { on }),
      ];
    }),
  ];
}

/** The states of the agent's plan and its instructions. */
export function plan(p: Program, here: Here, v: View): State[] {
  const plans = p.agentPlans.filter((x) => inView(p, v, ref("agentplan", x.id)));
  const a = plans.find((x) => x.id === here.of) ?? plans[0];
  const at = a ? a.steps.filter((s) => s.state === "done" || s.state === "now" || s.state === "paused" || s.state === "skipped").length : 0;
  return [
    ...when(!a, "Agent plan/none"), ...when(a, "Agent plan/one", { n: [at, a?.steps.length ?? 0] }), ...when(plans.length > 1, "Agent plan/many", { n: plans.length }),
    ...when(a?.edited, "Agent plan/changed", { name: personName(p, a?.edited ?? "") }),
    ...plans.map((x) => st("Agent plan/same_name", { name: x.name, date: day(x.on) }, { on: ref("agentplan", x.id), title: true, go: { page: "home/plan", of: x.id } })),
    ...(a?.steps ?? []).flatMap((s) => [
      ...when(s.state === "skipped", "Agent plan/a step skipped", { why: s.why }, { on: ref("page", s.id) }),
      ...when(s.state === "paused", "Agent plan/a step that cannot go on", { why: s.why }, { on: ref("page", s.id), go: { page: "home/images", of: s.on?.id } }),
    ]),
    ...when(!p.instructions.length, "Instruction/none"), ...when(p.instructions.length > 1, "Instruction/many", { n: p.instructions.length }), ...when(p.instructions.length > 1, "Instruction/a platform rule", {}, { on: ref("page", "rules"), title: true }),
    ...p.instructions.flatMap((i) => [
      ...when(p.instructions.length === 1, "Instruction/one", { name: i.text }, { on: ref("instruction", i.id), title: true }),
      ...when(i.edited, "Instruction/changed", { name: personName(p, i.edited?.by ?? ""), date: day(i.edited?.on ?? TODAY) }, { on: ref("instruction", i.id) }),
      ...when(i.against, "Instruction/two that disagree", {}, { on: ref("instruction", i.id), go: { page: "home/plan", at: i.against } }),
    ]),
  ];
}

/** The changes the history lists: those about what is in view, one person's or the agent's where one is picked, and those that hold the words looked for. */
export function deedsIn(p: Program, here: Here): Deed[] {
  const who = here.of === "agent" || index(p).person.has(here.of ?? "") ? here.of : undefined;
  const v = viewOf(p, here);
  return p.done.filter((x) => (!x.of || inView(p, v, x.of)) && (!who || x.by === who) && (!here.find || `${x.what} ${x.of ? nameOf(p, x.of) : ""} ${personName(p, x.by)}`.toLowerCase().includes(here.find.toLowerCase())));
}
/** The states of History. */
export function history(p: Program, here: Here): State[] {
  const v = viewOf(p, here);
  const all = p.done.filter((x) => !x.of || inView(p, v, x.of));
  const left = deedsIn(p, here);
  return [
    ...when(all.length === 1, "History/one"), ...when(all.length > 1 && left.length, "History/many", { n: left.length }), ...when(!left.length, "History/not_found"),
    ...when(p.people.length > 1, "Person/many", { n: p.people.length }),
    ...p.people.map((x) => {
      const twin = shared(p.people.map((y) => y.name), x.name);
      return st(twin ? "Person/same_name" : "Person/one", { name: twin ? [x.name, x.team] : x.name }, { on: ref("person", x.id), title: true, go: { page: "home/history", of: x.id } });
    }),
  ];
}

/** The states of the institution's files. */
export function files(p: Program): State[] {
  return [
    ...when(!p.files.length, "File/none"), ...when(p.files.length > 1, "File/many", { n: p.files.length }),
    ...p.files.flatMap((f) => {
      const on = ref("file", f.id);
      const twin = shared(p.files.map((y) => y.name), f.name);
      return [
        st(twin ? "File/same_name" : "File/one", { name: twin ? [f.name, f.folder] : f.name }, { on, title: true, go: { page: "home/files", of: f.id } }),
        ...when(!f.here, "File/not_found", {}, { on }), ...when(f.edited, "File/changed", { date: day(f.edited ?? TODAY) }, { on }), ...when(f.kind === "other", "File/cannot be shown here", {}, { on }),
      ];
    }),
  ];
}
