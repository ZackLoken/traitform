/** What stands under each row of the tree, and what a list page says when the view holds none of its kind. */
import { day, imageId, index, labelCount, nameOf, orchardName, plotName, type Program, type Ref, ref } from "../program";
import { inView, labelingsIn, passesIn, queueInView, type View, viewOf } from "../states";
import { type Here, type Level, NO_VIEW, type To } from "./here";

/** A thing that stands under a row of the tree: its name, where it opens, what it is, how many it holds, and what stands under it. */
export interface Thing { key: string; name: string; to: To; of?: Ref; n?: number; kids?: () => Thing[] }

/** The images of a capture, each opening on the canvas. */
const imagesOf = (p: Program, capture: string, subject?: string): Thing[] => {
  const c = index(p).capture.get(capture);
  return c ? Array.from({ length: c.count }, (_, i) => { const id = imageId(c.id, i); return { key: id, name: nameOf(p, ref("image", id)), to: { page: "annotate/image", of: id, subject }, of: ref("image", id) }; }) : [];
};

/** The things in view that stand under each row of the tree. */
export function thingsOf(p: Program, v: View, page: string): Thing[] {
  return held(p, v, everyThingOf(p, v, page));
}
/** The things in view among these, each with only its own things in view when it unfolds. */
function held(p: Program, v: View, all: Thing[]): Thing[] {
  return all.filter((x) => !x.of || inView(p, v, x.of)).map((x) => { const kids = x.kids; return kids ? { ...x, kids: () => held(p, v, kids()) } : x; });
}
/** Every thing that stands under a row of the tree, before the view. */
function everyThingOf(p: Program, v: View, page: string): Thing[] {
  const at = index(p);
  switch (page) {
    case "project/orchards": return v.orchards.map((o) => { const plants = (at.plantsIn.get(o.id) ?? []).filter((x) => x.state !== "replaced" && v.plantIn(x)); return { key: o.id, name: orchardName(p, o.id), to: { page: "project/orchard", of: o.id }, of: ref("orchard", o.id), n: plants.length, kids: () => plants.map((x) => ({ key: x.id, name: plotName(x), to: { page: "project/plant", of: x.id }, of: ref("plant", x.id) })) }; });
    case "project/images": return [
      ...p.datasets.filter((d) => inView(p, v, ref("dataset", d.id))).map((d) => { const own = v.captures.filter((c) => c.dataset === d.id); return { key: d.id, name: nameOf(p, ref("dataset", d.id)), to: { page: "project/images", of: d.id }, of: ref("dataset", d.id), n: own.length, kids: () => own.map((c) => ({ key: c.id, name: nameOf(p, ref("capture", c.id)), to: { page: "project/images", of: d.id, at: c.id }, of: ref("capture", c.id), n: c.count, kids: () => imagesOf(p, c.id) })) }; }),
      ...p.rasters.filter((r) => r.kind !== "Orthomosaic" && v.ids.has(r.orchard)).map((r) => ({ key: r.id, name: nameOf(p, ref("raster", r.id)), to: { page: "annotate/cloud", of: r.id }, of: ref("raster", r.id) })),
    ];
    case "project/traits": return p.traits.map((t) => ({ key: t.id, name: nameOf(p, ref("trait", t.id)), to: { page: "project/trait", of: t.id }, of: ref("trait", t.id) }));
    case "project/reference": return p.references.map((r) => ({ key: r.id, name: nameOf(p, ref("reference", r.id)), to: { page: "project/reference", of: r.id }, of: ref("reference", r.id), n: r.rows.length }));
    case "project/capture": return p.capturePlans.filter((x) => inView(p, v, ref("plan", x.id))).map((x) => ({ key: x.id, name: nameOf(p, ref("plan", x.id)), to: { page: "project/capture", of: x.id }, of: ref("plan", x.id) }));
    case "project/plan": return p.agentPlans.map((a) => ({ key: a.id, name: a.name, to: { page: "project/plan", of: a.id }, of: ref("agentplan", a.id), n: a.steps.length }));
    case "annotate/queue": return queueInView(p, v).map((w) => ({ key: `${w.image}/${w.subject}`, name: nameOf(p, ref("image", w.image)), to: { page: "annotate/image", of: w.image, subject: w.subject }, of: ref("image", w.image) }));
    case "annotate/subjects": return p.subjects.map((s) => ({ key: s.id, name: s.name, to: { page: "annotate/subjects", of: s.id }, of: ref("subject", s.id) }));
    case "annotate/labels": return labelingsIn(p, v).map((l) => ({ key: l.id, name: nameOf(p, ref("labeling", l.id)), to: { page: "annotate/labels", of: l.id }, of: ref("labeling", l.id), n: l.images.length, kids: () => l.images.map((i) => { const id = imageId(l.capture, i); return { key: id, name: nameOf(p, ref("image", id)), to: { page: "annotate/image", of: id, subject: l.subject }, of: ref("image", id) }; }) }));
    case "training/runs": return [...p.runs.map((r) => ({ key: r.id, name: nameOf(p, ref("run", r.id)), to: { page: "training/run", of: r.id }, of: ref("run", r.id) })), ...p.sweeps.map((w) => ({ key: w.id, name: nameOf(p, ref("sweep", w.id)), to: { page: "training/run", of: w.id }, of: ref("sweep", w.id) }))];
    case "training/models": return p.models.map((m) => ({ key: m.id, name: nameOf(p, ref("model", m.id)), to: { page: "training/model", of: m.id }, of: ref("model", m.id) }));
    case "inference/runs": return passesIn(p, v).map((x) => ({ key: x.id, name: nameOf(p, ref("inference", x.id)), to: { page: "inference/runs", of: x.id }, of: ref("inference", x.id) }));
    case "inference/predictions": return passesIn(p, v).map((x) => ({ key: x.id, name: nameOf(p, ref("inference", x.id)), to: { page: "inference/predictions", of: x.id }, of: ref("inference", x.id) }));
    case "results/traits": return p.traits.filter((t) => v.orchards.some((o) => o.crops.includes(t.crop))).map((t) => { const own = p.evaluations.filter((e) => e.trait === t.id && inView(p, v, ref("evaluation", e.id))); return { key: t.id, name: nameOf(p, ref("trait", t.id)), to: { page: "results/trait", of: t.id }, of: ref("result", t.id), n: own.length || undefined, kids: own.length ? () => own.map((e) => ({ key: e.id, name: `${e.year}, ${day(e.on)}`, to: { page: "results/evaluation", of: e.id }, of: ref("evaluation", e.id) })) : undefined }; });
    case "results/selections": return p.selections.filter((z) => v.ids.has(at.plant.get(z.plant)?.orchard ?? "")).map((z) => ({ key: z.id, name: nameOf(p, ref("plant", z.plant)), to: { page: "results/selections", of: z.id }, of: ref("selection", z.id) }));
    case "results/exports": return p.exports.map((x) => ({ key: x.id, name: nameOf(p, ref("export", x.id)), to: { page: "results/exports", of: x.id }, of: ref("export", x.id) }));
    default: return [];
  }
}

/** The number a row of the tree shows for its page, the one its page's heading counts: training runs without the sweeps, reference measurements and labels rather than their tables and labelings. */
export function countOf(p: Program, v: View, page: string, things: Thing[]): number {
  switch (page) {
    case "training/runs": return things.filter((x) => x.of?.kind === "run").length;
    case "project/reference": return things.reduce((n, x) => n + (x.n ?? 0), 0);
    case "annotate/labels": return labelCount(p, labelingsIn(p, v));
    default: return things.length;
  }
}

/** The kind each list page lists, as the tree has it, and its plural in a sentence. The overview lists the orchards. */
const LISTS: Record<string, [string, string]> = {
  "project/overview": ["project/orchards", "orchards"], "project/orchards": ["project/orchards", "orchards"], "project/images": ["project/images", "images"],
  "project/traits": ["project/traits", "traits"], "project/reference": ["project/reference", "reference measurements"], "project/capture": ["project/capture", "capture plans"],
  "annotate/queue": ["annotate/queue", "images to review"], "annotate/subjects": ["annotate/subjects", "subjects"], "annotate/labels": ["annotate/labels", "labels"],
  "training/runs": ["training/runs", "training runs"], "training/models": ["training/models", "models"], "inference/runs": ["inference/runs", "inference runs"],
  "inference/predictions": ["inference/predictions", "predictions"], "results/traits": ["results/traits", "results"], "results/selections": ["results/selections", "selections"],
  "results/exports": ["results/exports", "exports"],
};
/** What a list page says where the view holds none of its kind and the program has some outside the view, or null where it holds some or the program has none. */
export function noneInView(p: Program, here: Pick<Here, Level>, at: string): string | null {
  const list = LISTS[at];
  if (!list || !p.open) return null;
  const [page, kind] = list;
  if (thingsOf(p, viewOf(p, here), page).length || !thingsOf(p, viewOf(p, NO_VIEW), page).length) return null;
  return `No ${kind} in this view`;
}
