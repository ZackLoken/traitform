import { pointsCounted } from "../draw/Cloud";
import { MEANS, several } from "../words";
import type { Here } from "../app/here";
import { type Orchard, yearsMeasured, boxedIn, boxesAndPolygons, completedOnce, NOT_COMPLETED, openOf, owedBy, sayTolerance, type Capture, captureYear, countSides, day, foundIn, freeMemory, imageId, type Image, imageOf, index, isClose, itemAt, itemsIn, judged, type Labeling, labelCount, labelingOn, labelsIn, layersOn, methodNow, middle, type Model, modelName, nameOf, offeredIn, orchardName, personName, type Program, queueOf, type Raster, ref, resultOf, scaleOf, shapesOn, shared, sidesOf, standingOf, subjectName, TODAY, touching, type Trait, unreviewed, whereOf, answersOn, askedOf, toldTo, yearOf, yearsOf, cropOn, valueName, grows, isApart, showing, imagesOf, shapesIn, shapeOn, NEEDED, choicesFor, isChanged, learnsBy, memoryOf, oldOf, readOf, staleOf, type Evaluation, finds, nowOf, type Task, type Inference, spansOf, imageAt, trainable, type Waiting } from "../program";
import { imagesIn, inView, lost, many, misplaced, st, type State, type View, when } from "./state";

/** The states the pages of the labels, the models and the results show. */

/** The labelings of the captures in view. */
export const labelingsIn = (p: Program, v: View): Labeling[] => p.labelings.filter((l) => inView(p, v, ref("labeling", l.id)));
/** The captures among some that are not found. */
const missing = (p: Program, captures: string[]): Capture[] => lost(p, captures.flatMap((id) => index(p).capture.get(id) ?? []));
const toLost = { page: "home/images", by: "dataset", find: "not found" };

/** The subject in hand on an image: the one asked for, or the first one labeled or read there. */
export function subjectOn(p: Program, image: Image | null, asked?: string) {
  const c = image && index(p).capture.get(image.capture);
  const all = p.subjects.filter((s) => c && s.scene === c.scene && (index(p).plant.get(image.plants[0] ?? "")?.crop ?? cropOn(p, c)) === s.crop);
  return all.find((s) => s.id === asked) ?? all[0] ?? null;
}

/** The image a person comes to when none is asked for: one with proposals to review, else the first image not completed, else the first image. */
export function firstImage(p: Program, v: View): string | undefined {
  const flagged = queueOf(p).find((w) => w.why === "Proposals" && inView(p, v, ref("capture", whereOf(w.image)[0])));
  const all = labelingsIn(p, v);
  const open = all.find((x) => owedBy(p, x).length);
  const l = all[0];
  return flagged?.image ?? (open ? imageId(open.capture, owedBy(p, open)[0]) : l ? imageId(l.capture, l.images[0]) : v.captures[0] && imageId(v.captures[0].id, 0));
}

/** The states of the image in front. */
export function canvas(p: Program, here: Here, v: View): State[] {
  const image = imageOf(p, here.of ?? firstImage(p, v) ?? "");
  if (!image) return when(!p.captures.length, "Image/none");
  const c = index(p).capture.get(image.capture) as Capture;
  const from = index(p).dataset.get(c.dataset);
  const s = subjectOn(p, image, here.subject);
  const where = { page: "annotate/image", of: image.id, subject: s?.id };
  const all: State[] = [
    ...when(c.within, "Orthomosaic/same_name", { date: day(c.day), name: orchardName(p, c.orchard) }, { title: true }), ...many(c.within ? p.labelings.filter((x) => x.capture === c.id).reduce((n, x) => n + x.completed, 0) : 0, "Completed/one area of an orthomosaic"),
    ...when(!c.within && p.orchards.length < 2, "Image/one", { name: image.name }, { title: true }), ...when(!c.within && p.orchards.length > 1, "Image/same_name", { name: image.name, date: day(c.day) }, { title: true }),
    ...when(from?.state === "no drive", "Image/not_found"), ...(from ? misplaced(from) : []), ...when(image.note.changed, "Image/changed"), ...when(image.note.labels === "not loaded", "Image/its labels have not loaded"),
    ...when(image.note.labels === "not saved", "Label/not saved", { why: "the drive is full" }), ...when(image.plants.length > 1, "Image/several plants on it", { n: image.plants.length }, { go: { ...where, at: "plants" } }),
    st("Window layout/one", {}, { on: ref("page", "properties"), title: true }),
  ];
  if (!s) return [...all.filter((x) => !x.key.startsWith("Window layout/")), ...when(!p.subjects.length, "Subject/none")];
  const l = labelingOn(p, image.id, s.id);
  const at = l ? l.images.indexOf(image.i) : -1;
  const own = p.labelings.filter((x) => x.subject === s.id && x.capture === c.id);
  const done = own.reduce((n, x) => n + x.completed, 0);
  const { labels, proposals, predictions } = shapesOn(p, c, image, s);
  const whole = shapeOn(p, image.id, s) === "whole image";
  const rated = whole && l ? toldTo(p, c, image, s) : -1;
  const n = whole ? Number(rated >= 0) : labels.length;
  const mine = askedOf(p, image, s);
  const said = !!mine && (whole ? rated >= 0 : !!mine.done?.includes(image.i));
  const layers = layersOn(p, c, image, s);
  const drawn = new Set(layers.map((x) => x.id));
  const item = itemAt(itemsIn(layers), here.at)?.x;
  const open = proposals.reduce((k, x) => k + x.shapes.filter((y) => !y.review).length, 0);
  const others = p.proposals.filter((q) => !q.removed && q.subject === s.id && q.capture === c.id && !q.images.includes(image.i)).reduce((k, q) => k + q.images.length, 0);
  const sized = p.traits.some((t) => t.subject === s.id && t.kind === "size");
  const pair = l && answersOn(p, l, image.i);
  const drew = l && !mine && !whole && isApart(l, image.i) ? [labels, layers.find((x) => x.by)?.shapes ?? []].map((x) => several(x.length, "label")) : null;
  const named = (id: string) => { const v = s.values.find((x) => x.id === id); return v ? valueName(p, s, v) : ""; };
  return [
    ...all, st("Capture date/how many are completed", { n: [done, imagesOf(p, c, s)] }, { tip: "Images of this date" }),
    ...when(n, n > 1 ? "Label/many" : "Label/one", { n }), ...when(l && at < l.completed && l.changedSince?.includes(image.i), "Completed/changed"),
    ...when(mine ? said : l && at >= 0 && at < l.completed && !l.changedSince?.includes(image.i), "Completed/one"), ...when(!said && (mine || !l || at < 0 || at >= l.completed), "Completed/none"),
    ...when(open === 1, "Proposal/one", { n: 1 }), ...when(!proposals.length && others, "Proposal/not_found", { n: others }, { go: { page: "annotate/queue" } }),
    ...proposals.map((q) => { const set = p.proposals.find((x) => x.id === q.id); return st("Proposal/same_name", { name: personName(p, set?.by ?? ""), date: day(set?.on ?? TODAY) }, { on: ref("proposals", q.id), title: true }); }),
    ...many(p.flags.filter((f) => f.image === image.id && !f.resolved).length, "Flag/one"),
    ...when(item?.edited, "Label/changed", { name: personName(p, item?.edited?.by ?? ""), date: day(item?.edited?.on ?? TODAY) }, { on: ref("label", item?.id ?? "") }),
    ...when(item && !item.review && item.by === "agent", "Review/none", {}, { on: ref("label", item?.id ?? "") }),
    ...when(item?.review?.what === "Accepted", "Review/one", { name: personName(p, item?.review?.by ?? "") }, { on: ref("label", item?.id ?? "") }),
    ...when(item?.review?.what === "Rejected", "Review/changed", { name: personName(p, item?.review?.by ?? ""), date: day(item?.review?.on ?? TODAY) }, { on: ref("label", item?.id ?? "") }),
    ...when(drew, "Review/one image two people differ on", { name: [personName(p, l?.by ?? ""), drew?.[0] ?? "", personName(p, l?.second?.by ?? ""), drew?.[1] ?? ""] }),
    ...when(pair, "Review/one image two people differ on", { name: [personName(p, l?.by ?? ""), named(pair?.[0] ?? ""), personName(p, l?.second?.by ?? ""), named(pair?.[1] ?? "")] }),
    ...[...predictions].sort((a, b) => Number(drawn.has(b.model.id)) - Number(drawn.has(a.model.id))).flatMap(({ model, shapes, ran }) => {
      const on = ref("model", model.id);
      const fill = { n: [String(model.n), shapes.length] };
      return ran ? when(whole || shapes.length, "Prediction/one", whole ? { n: [String(model.n), 1] } : fill, { on, title: true }).concat(when(!whole && !shapes.length, "Prediction/nothing found on an image", { n: String(model.n) }, { on })) : [st("Prediction/the image was not in the run", { n: String(model.n) }, { on })];
    }),
    ...when(sized && !["none", "by agent"].includes(image.note.scale ?? ""), "Scale/one", { n: (1 / scaleOf(image, c)).toFixed(2) }),
    ...s.values.map((x) => st(s.values.length === 1 || p.subjects.length < 4 ? "Colors/one" : "Colors/many", { name: x.name }, { on: ref("page", x.id), title: true })),
    ...when(p.subjects.length > 3 && !s.values.length, "Colors/many", { name: s.name }, { on: ref("subject", s.id), title: true }),
    ...when(p.subjects.length > 3, "Colors/changed", { name: s.name }, { on: ref("page", "color"), title: true }),
  ];
}

/** The plant in a cloud that is in hand: the one asked for, or one that touches its neighbor. */
export function treeIn(p: Program, r: Raster, asked?: string): string {
  const own = index(p).plantsIn.get(r.orchard)?.filter((x) => x.nth === 1 && x.state === "alive") ?? [];
  const late = own.slice(Math.floor(own.length / 2));
  return (own.find((x) => x.id === asked) ?? late.find((x) => touching(p, x)) ?? late[0])?.id ?? "";
}
/** The point cloud or height model in hand, or the newest one in view. */
export const cloudInHand = (p: Program, here: Here, v: View): Raster | undefined =>
  index(p).raster.get(here.of ?? "") ?? p.rasters.filter((r) => r.kind === "Point cloud" && v.ids.has(r.orchard)).slice(-1)[0] ?? p.rasters.filter((r) => r.kind !== "Orthomosaic" && v.ids.has(r.orchard))[0];
/** Whether a plant has too few points in a point cloud for its height. */
export const tooFew = (p: Program, plant: string): boolean => p.traits.some((t) => methodNow(p, t.id)?.how === "points" && yearsOf(p).some((y) => resultOf(p, t.id, y).values.some((v) => v.plant.id === plant && v.blank === "Too few points in the cloud to measure")));

/** The states of the point cloud in hand. */
export function cloud(p: Program, here: Here, v: View): State[] {
  const r = cloudInHand(p, here, v);
  if (!r) return [];
  const id = treeIn(p, r, here.at);
  const x = index(p).plant.get(id);
  const beside = x && touching(p, x);
  const ground = p.rasters.find((g) => g.kind === "Ground model" && g.orchard === r.orchard);
  const points = r.kind === "Point cloud";
  const set = p.heights.get(`${id}/${yearOf(r.day)}`);
  return [
    ...when(points && r.here && !tooFew(p, id) && !set?.cut && !set?.marks, "Point cloud/one", { n: pointsCounted(p, r, index(p).orchard.get(r.orchard) as Orchard, id, tooFew(p, id)) }), ...when(points && !r.here, "Point cloud/not_found"), ...when(points && r.redone, "Point cloud/changed", { date: day(r.redone ?? TODAY) }),
    ...when(beside && r.here && !set?.cut, "Point cloud/two canopies that touch", { n: String(beside?.plot) }, { go: { page: "annotate/cloud", of: r.id, at: beside?.id } }),
    ...when(points && tooFew(p, id), "Point cloud/too few points"), ...when(points && r.off > 0.5, "Point cloud/laid off the plant positions", { n: r.off.toFixed(1) }),
    ...when(!points && ground && r.kind !== "Ground model", "Height model/the ground from another flight", { date: day(ground?.day ?? TODAY) }), ...when(ground?.gaps.includes(id), "Height model/no ground under the canopy"),
  ];
}

/** The images that wait in the review queue in view: by their place and date, and by their subject's crop. */
export const queueInView = (p: Program, v: View): Waiting[] => queueOf(p).filter((w) => inView(p, v, ref("image", w.image)) && inView(p, v, ref("subject", w.subject)));
/** The states of the review queue. */
export function queue(p: Program, _: Here, v: View): State[] {
  const all = queueInView(p, v);
  const sets = p.proposals.filter((q) => inView(p, v, ref("proposals", q.id)));
  const open = sets.reduce((n, q) => n + offeredIn(p, q.id).open, 0);
  const ruled = sets.reduce((n, q) => n + offeredIn(p, q.id).ruled, 0);
  const flags = p.flags.filter((f) => inView(p, v, ref("capture", whereOf(f.image)[0])));
  const newest = p.models.filter((m) => m.subject === p.queue?.subject && m.run).sort((a, b) => b.n - a.n)[0];
  const built = p.queue && index(p).model.get(p.queue.model);
  const gone = sets.filter((q) => q.removed);
  return [
    ...when(!all.length, "Review queue/none"), ...when(all.length, "Review queue/many", { n: all.length }, { title: true }), ...when(all.length, "Review queue/one", { n: all.length }, { on: ref("page", "first"), title: true }),
    ...when(open, "Proposal/many", { n: open }, { go: { page: "annotate/queue", filter: ["kind:Proposals"] } }), ...many(flags.filter((f) => !f.resolved).length, "Flag/many", { go: { page: "annotate/queue", filter: ["kind:Flagged"] } }),
    ...many(labelingsIn(p, v).reduce((n, l) => n + (l.second?.open ?? 0), 0), "Review/two people differ", { go: { page: "annotate/queue", filter: ["kind:Disagreements"] } }),
    ...many(ruled, "Review/many"),
    ...when(built && newest && newest.n > built.n, "Review queue/changed", { n: [String(built?.n), String(newest?.n)] }),
    ...gone.map((q) => st("Proposal/changed", { n: q.images.length, date: day(q.removed?.on ?? TODAY) }, { on: ref("proposals", q.id) })),
    ...flags.filter((f) => f.resolved).map((f) => st("Flag/changed", { name: personName(p, f.resolved?.by ?? "") }, { on: ref("flag", f.id) })),
  ];
}

/** The states of the subjects. */
export function subjects(p: Program, _: Here, v: View): State[] {
  const own_ = p.subjects.filter((s) => inView(p, v, ref("subject", s.id)));
  return [
    ...when(!own_.length, "Subject/none"), ...when(own_.length > 1, "Subject/many", { n: own_.length }),
    ...own_.flatMap((s) => {
      const on = ref("subject", s.id);
      const twin = shared(own_.map((y) => y.name), s.name);
      const own = p.labelings.filter((l) => l.subject === s.id);
      const go = { page: "annotate/subjects", of: s.id };
      return [
        st(twin ? "Subject/same_name" : "Subject/one", { name: twin ? [s.name, index(p).crop.get(s.crop)?.name ?? ""] : s.name }, { on, title: true, go }),
        ...when(shapesIn(p, s).some(([x]) => x === "whole image"), "Subject/the whole image", {}, { on, title: true }),
        ...s.values.flatMap((x, i) => [
          st("Subject/a value no label holds", { n: own.reduce((n, l) => n + labelsIn(p, l).by[i], 0) }, { on: ref("page", x.id), title: true, go: { page: "annotate/labels", filter: [`subject:${s.id}`, `value:${s.id}/${i}`] } }),
          ...when(x.renamed, "Subject/changed", { date: day(x.renamed?.on ?? TODAY) }, { on: ref("page", x.id) }),
        ]),
      ];
    }),
  ];
}

/** The states of the labelings in view. */
export function labels(p: Program, _: Here, v: View): State[] {
  const own = labelingsIn(p, v);
  const shown = own.reduce((n, l) => n + l.images.length, 0);
  const seconds = own.reduce((n, l) => n + l.images.length * l.seconds, 0);
  const pairs = own.filter((l) => l.second);
  const both = pairs.reduce((n, l) => n + (l.second?.images ?? 0), 0);
  const same = pairs.reduce((n, l) => n + (l.second?.images ?? 0) - (l.second?.differ ?? 0), 0);
  const away = own.filter((l) => missing(p, [l.capture]).length);
  return [
    ...when(!own.length, "Label/none"), ...when(own.length, "Label/many", { n: labelCount(p, own) }, { title: true }),
    ...when(own.length > 1, "Completed/many", { n: completedOnce(p, own) }, { tip: "Each image once, completed where every labeling that holds it is completed" }),
    ...when(both, "Review/how often two people agree", { n: [Math.round((same / Math.max(1, both)) * 100), both] }),
    ...when(own.length === 1 || p.people.length === 1 ? own.length : 0, "Labeling time/one", { n: Math.round((shown / Math.max(1, seconds)) * 3600) }), ...when(own.length > 1 && p.people.length > 1, "Labeling time/many", { n: Math.round((shown / Math.max(1, seconds)) * 3600) }),
    ...many(own.reduce((n, l) => n + unreviewed(p, l), 0), "Label/made by the agent and not reviewed", { go: { page: "annotate/labels", filter: ["made:agent"] } }),
    ...many(away.reduce((n, l) => n + labelsIn(p, l).n, 0), "Label/not_found", { go: toLost }), ...many(own.reduce((n, l) => n + l.strange, 0), "Label/file from another tool does not fit", { go: { page: "annotate/labels", filter: ["problem:strange"] } }),
    ...own.flatMap((l) => when(l.versions.length > 1, "Label history/many", { n: l.versions.length }, { on: ref("labeling", l.id), go: { page: "compare", of: `labeling:${l.id}/1`, at: `labeling:${l.id}/${l.versions.length}` } })),
  ];
}

/** The states of the training runs. */
export function runs(p: Program, _: Here, v: View): State[] {
  const runs_ = p.runs.filter((r) => inView(p, v, ref("run", r.id)));
  const sweeps = p.sweeps.filter((w) => inView(p, v, ref("sweep", w.id)));
  const twinned = new Set(runs_.filter((r) => runs_.some((x) => x !== r && x.n === r.n)).map((r) => r.id));
  return [
    ...when(!runs_.length, "Training run/none"), ...when(runs_.length > 1, "Training run/many", { n: runs_.length }), ...when(sweeps.length > 1, "Sweep/many", { n: sweeps.length }),
    ...when(!p.system.gpu && runs_.length, "This computer/none"), ...when(p.system.gpu, "This computer/one", { n: [freeMemory(p).toFixed(1), p.system.memory] }),
    ...runs_.flatMap((r) => {
      const on = ref("run", r.id);
      return [
        ...when(twinned.has(r.id), "Training run/same_name", { n: String(r.n), name: subjectName(p, r.subject) }, { on, title: true, go: { page: "training/run", of: r.id } }),
        ...when(r.state === "running", "Training run/running", { n: [r.epoch, r.epochs] }, { on }), ...when(r.state === "completed", "Training run/completed", {}, { on }), ...when(r.state === "stopping", "Training run/stopping", {}, { on }),
        ...when(r.state === "canceled", "Training run/stopped", { name: personName(p, r.stopped ?? "") }, { on }), ...when(r.state === "stopped early", "Training run/stopped early", { n: r.best }, { on }),
        ...when(r.state === "failed", "Training run/failed", { why: r.why }, { on }), ...when(r.state === "interrupted", "Training run/interrupted", { n: r.epoch }, { on }),
      ];
    }),
    ...sweeps.map((w) => st("Sweep/same_name", { n: String(w.n), name: subjectName(p, w.subject) }, { on: ref("sweep", w.id), title: true, go: { page: "training/run", of: w.id } })),
  ];
}

/** The states of a training run or sweep. */
export function run(p: Program, here: Here): State[] {
  const w = p.sweeps.find((x) => x.id === here.of);
  if (w) {
    const top = w.trials.reduce((a, b) => (b.score > a.score ? b : a), { value: 0, score: 0 });
    return [
      st("Sweep/one", { n: String(w.n) }, { title: true }), st("Sweep/runs done", { n: [w.trials.length, w.of] }),
      ...when(w.trials.length > 1 && w.trials.length === w.of && top.value === Math.max(...w.trials.map((x) => x.value)), "Sweep/best value at the edge"),
    ];
  }
  const r = index(p).run.get(here.of as string);
  if (!r) return [];
  const captures = r.labelings.flatMap((id) => p.labelings.find((l) => l.id === id)?.capture ?? []);
  return [
    st("Training run/one", { n: String(r.n) }, { title: true }),
    ...when(missing(p, captures).length, "Training run/not_found", {}, { go: toLost }), ...when(r.changed, "Training run/changed", { n: r.changed }), ...when(r.changed, "Split/changed", { n: r.changed }, { on: ref("page", "split") }),
    ...when(r.state === "running", "Training run/running", { n: [r.epoch, r.epochs] }), ...when(r.state === "stopping", "Training run/stopping"), ...when(r.state === "completed", "Training run/completed"),
    ...when(r.state === "canceled", "Training run/stopped", { name: personName(p, r.stopped ?? "") }), ...when(r.state === "stopped early", "Training run/stopped early", { n: r.best }),
    ...when(r.state === "failed", "Training run/failed", { why: r.why }), ...when(r.state === "interrupted", "Training run/interrupted", { n: r.epoch }),
    ...when(r.skipped?.length, "Training run/boxes left", { n: r.skipped?.length }, { go: { page: "annotate/image", of: r.skipped?.[0], subject: r.subject } }),
  ];
}

/** The trait a new run or an inference run is for: the one asked for, or the first whose method could have a model. */
export const taught = (p: Program, asked?: string): Trait | undefined => {
  const open = new Set(trainable(p).map((s) => s.id));
  const can = p.traits.filter((t) => t.subject && (open.has(t.subject) || methodNow(p, t.id)) && ((methodNow(p, t.id)?.how ?? "model") === "model" || !p.models.length));
  return can.find((t) => t.id === asked) ?? can.find((t) => p.models.some((m) => m.subject === t.subject && (m.task === "keypoints" || m.task === "segmentation"))) ?? can.find((t) => p.models.some((m) => m.subject === t.subject)) ?? can.find((t) => methodNow(p, t.id)?.how === "model") ?? can[0];
};
/** The states of a new training run. */
export function newRun(p: Program, here: Here): State[] {
  const t = taught(p, here.of);
  if (!t) return [];
  const own = p.labelings.filter((l) => l.subject === t.subject);
  const choices = choicesFor(p, t.subject ?? "");
  const split = sidesOf(p, learnsBy(choices, p));
  const sides = countSides(split);
  const total = sides.Training + sides.Validation + sides.Holdout;
  const taken = learnsBy(choices, p).labelings.reduce((n, id) => n + (p.labelings.find((l) => l.id === id)?.completed ?? 0), 0);
  const away = imagesIn(missing(p, own.map((l) => l.capture)));
  const running = p.runs.find((r) => r.state === "running") ?? p.runs.find((r) => r.state === "stopping");
  const orchardsHeld = new Set([...split].filter(([, side]) => side === "Holdout").map(([id]) => index(p).capture.get(whereOf(id)[0])?.orchard));
  const pictured = new Set(p.captures.filter((c) => c.scene === index(p).subject.get(t.subject ?? "")?.scene).map((c) => c.orchard));
  const unheld = p.orchards.find((o) => grows(o, t.crop) && pictured.has(o.id) && !orchardsHeld.has(o.id));
  const labeledBy = new Set(own.map((l) => index(p).capture.get(l.capture)?.camera));
  const strange = p.captures.filter((c) => c.scene === index(p).subject.get(t.subject ?? "")?.scene && !labeledBy.has(c.camera));
  const moved = p.runs.filter((r) => r.subject === t.subject).reduce((n, r) => n + (r.moved?.length ?? 0), 0);
  if (total < NEEDED && (!total || !choices.some(isChanged))) return [st("Split/none", { n: NEEDED - total })];
  const both = boxesAndPolygons(p, t.subject ?? "");
  const waiting = p.proposals.filter((q) => q.inBoxes && q.subject === t.subject && !q.removed && boxedIn(p, p.labelings.find((l) => l.capture === q.capture && l.subject === q.subject && l.shape === "box") ?? own[0]).length);
  return [
    ...when(both.boxes > 0 && both.polygons > 0, "Label/boxes and polygons of one subject", { n: [both.boxes, both.polygons] }, { on: ref("page", "mixed") }),
    ...(waiting.length ? [st("Proposal/many", { n: both.boxes }, { on: ref("proposals", waiting[0].id) })] : []),
    st("Split/one", { n: [sides.Training, sides.Validation, sides.Holdout] }, { on: ref("page", "split") }),
    ...when(taken > split.size, "Plant match/not_found", { n: taken - split.size }, { on: ref("page", "split") }),
    ...when(away, "Split/not_found", { n: away }, { on: ref("page", "split"), go: toLost }), ...many(moved, "Split/one plant in two parts", { on: ref("page", "split"), go: { page: "training/new", of: t.id, find: "moved" } }),
    ...when(total && unheld, "Split/a year or an orchard in one part alone", { name: unheld ? orchardName(p, unheld.id) : "" }, { on: ref("page", "split") }), ...many(imagesIn(strange), "Camera/changed", { on: ref("page", "split") }),
    ...when(finds(nowOf(choices, "task") as Task), "Parameter/one", {}, { on: ref("page", "tile"), title: true }), st("Parameter/many", {}, { go: { page: "training/new", of: t.id, at: "all" } }), ...choices.flatMap((c) => [...when(isChanged(c) && !c.bad, "Parameter/changed", { n: c.was }, { on: ref("page", c.id) }), ...when(c.bad, "Parameter/not allowed", { why: c.bad ?? "" }, { on: ref("page", c.id) })]),
    ...when(!isChanged(choices[0]), "Parameter/suggested with its reason", {}, { on: ref("page", choices[0].id) }),
    ...when(p.system.gpu && running && memoryOf(choices) > freeMemory(p), "This computer/changed", { n: String(running?.n) }),
  ];
}

/** The states of the models. */
export function models(p: Program, _: Here, v: View): State[] {
  const own = p.models.filter((m) => inView(p, v, ref("model", m.id)));
  return [
    ...when(!own.length, "Model/none"), ...when(own.length > 1, "Model/many", { n: own.length }),
    ...own.flatMap((m) => {
      const on = ref("model", m.id);
      return [
        st("Model/same_name", { n: String(m.n), name: subjectName(p, m.subject) }, { on, title: true, go: { page: "training/model", of: m.id } }),
        ...when(m.state === "gone", "Model/not_found", {}, { on }), ...when(m.state === "changed", "Model/changed", {}, { on }),
        ...when(m.from && m.record, "Model/from another institution with its record", { name: m.from ?? "" }, { on }), ...when(m.from && !m.record, "Model/from outside with no record", {}, { on }),
      ];
    }),
  ];
}

/** What a model never saw: the orchards of its crop and the cameras of its scene that none of its training images came from. */
export function neverSaw(p: Program, id: string): string[] {
  const m = index(p).model.get(id);
  const s = m && index(p).subject.get(m.subject);
  const r = m?.run ? index(p).run.get(m.run) : undefined;
  if (!s || !r) return [];
  const from = r.labelings.flatMap((l) => index(p).capture.get(p.labelings.find((x) => x.id === l)?.capture ?? "") ?? []);
  return p.orchards.filter((o) => o.listed && grows(o, s.crop) && !from.some((c) => c.orchard === o.id)).map((o) => orchardName(p, o.id));
}
/** The states of a model. */
export function model(p: Program, here: Here): State[] {
  const m = index(p).model.get(here.of as string);
  if (!m) return [];
  return [
    st("Model/one", { n: String(m.n) }, { title: true }), ...when(m.state === "gone", "Model/not_found"), ...when(m.state === "changed", "Model/changed"),
    ...when(m.from && m.record, "Model/from another institution with its record", { name: m.from ?? "" }), ...when(m.from && !m.record, "Model/from outside with no record"),
    ...neverSaw(p, m.id).map((name) => st("Model/was not trained on this orchard or camera", { name }, { on: ref("page", "data") })),
  ];
}

/** The inference runs over images in view. */
export const passesIn = (p: Program, v: View) => p.inferences.filter((x) => inView(p, v, ref("inference", x.id)));
/** The inference run in hand, or the one under way, or the last one. */
export const latest = (p: Program, v: View, hand?: string) => { const all = passesIn(p, v); return all.find((x) => x.id === hand) ?? all.find((x) => x.state === "running") ?? all[0]; };
/** The last images a run has read that can be opened. */
export function latestOf(p: Program, x: Inference, n: number): string[] {
  const read: string[] = [];
  for (const { capture, from, to } of spansOf(p, x)) {
    const c = index(p).capture.get(capture);
    if (!c || lost(p, [c]).length) continue;
    for (let i = Math.max(from, to - n * 2); i < to; i += 1) { const { note } = imageAt(p, c, i); if (!note.unreadable && !note.removed) read.push(imageId(c.id, i)); }
  }
  return read.slice(-n).reverse();
}
/** The state that names an inference run by its model. */
const passName = (p: Program, id: string): State => {
  const x = index(p).inference.get(id);
  const m = x && index(p).model.get(x.model);
  return st("Inference run/same_name", { n: String(m?.n), name: subjectName(p, m?.subject ?? ""), date: day(x?.on ?? TODAY) }, { on: ref("inference", id), title: true, go: { page: "inference/runs", of: id } });
};
/** The states of the inference runs in view. */
export function inferences(p: Program, here: Here, v: View): State[] {
  const own = passesIn(p, v);
  const hand = latest(p, v, here.of);
  const m = hand && index(p).model.get(hand.model);
  return [
    ...when(!own.length, "Inference run/none"), ...when(own.length > 1, "Inference run/many", { n: own.length }),
    ...when(hand && m, "Inference run/one", { name: m ? modelName(p, m) : "", date: day(hand?.on ?? TODAY) }, { title: true }),
    ...own.flatMap((x) => {
      const on = ref("inference", x.id);
      const out = foundIn(p, x.id).left.length;
      return [
        passName(p, x.id), ...when(x.state === "running", "Inference run/running", { n: [x.done, x.of] }, { on }), ...when(x.state === "interrupted", "Inference run/interrupted", { n: [x.done, x.of] }, { on }), ...when(x.state === "paused", "Inference run/not_found", {}, { on }),
        ...many(out, "Inference run/left some out", { on, go: { page: "home/images", by: "image", filter: ["problem:unreadable"] } }),
      ];
    }),
  ];
}
/** The visits in view whose images show what a model looks for. */
export const visitsFor = (p: Program, v: View, m: Model): Capture[] => { const s = index(p).subject.get(m.subject); return s ? showing(p, s).filter((c) => v.captures.includes(c) || v.maps.includes(c)) : []; };
/** The model asked for, or the one in use with the most images it has not read. */
export const readerIn = (p: Program, here: Here, v: View): Model | undefined => {
  const unread = (m: Model) => { const read = readOf(p, m.id); return visitsFor(p, v, m).filter((c) => !lost(p, [c]).length).reduce((n, c) => n + c.count - (read.get(c.id) ?? 0), 0); };
  return index(p).model.get(here.of ?? "") ?? p.models.filter((m) => m.inUse && m.state === "here").sort((a, b) => unread(b) - unread(a))[0];
};
/** The model in hand, the visits a run would read with it, and how many images of each are new. What a person left out is named in the address. */
export function readingNow(p: Program, here: Here, v: View): { m: Model; all: Capture[]; captures: Capture[]; fresh: (c: Capture) => number } | null {
  const m = readerIn(p, here, v);
  if (!m) return null;
  const read = readOf(p, m.id);
  const out = new Set((here.find ?? "").split(","));
  const fresh = (c: Capture) => c.count - (read.get(c.id) ?? 0);
  const all = visitsFor(p, v, m).sort((a, b) => +(fresh(b) > 0) - +(fresh(a) > 0) || (a.day < b.day ? 1 : -1));
  return { m, all, captures: all.filter((c) => fresh(c) > 0 && !lost(p, [c]).length && !out.has(c.id)), fresh };
}
/** The states of a new inference run. */
export const newInference = (p: Program, here: Here, v: View): State[] => {
  const m = readerIn(p, here, v);
  return [...when(!m, "Model/none"), ...when(m, "Model/one", { n: String(m?.n) }, { title: true })];
};
/** The states of the predictions in view. */
export function predictions(p: Program, _: Here, v: View): State[] {
  const own = passesIn(p, v);
  return [
    ...when(!own.length, "Prediction/none"), ...when(own.length > 1, "Prediction/many", { n: own.length }),
    ...own.flatMap((x) => {
      const on = ref("inference", x.id);
      const name = passName(p, x.id);
      return [
        { ...name, key: "Prediction/same_name" }, ...when(missing(p, x.captures).length, "Prediction/not_found", {}, { on, go: toLost }), ...many(x.added, "Prediction/changed", { on }),
      ];
    }),
  ];
}

/** How many values of a trait the orchards and years in view hold. */
export const measuredIn = (p: Program, t: Trait, v: View): number => v.years.reduce((n, y) => n + resultOf(p, t.id, y).values.filter((x) => x.n !== null && v.plantIn(x.plant)).length, 0);

/** The traits whose results are in view: of a crop in view, grown in an orchard in view. */
export const resultTraitsIn = (p: Program, v: View): Trait[] => p.traits.filter((t) => v.crops.has(t.crop) && v.orchards.some((o) => grows(o, t.crop)));

/** The states of the list of results. */
export function results(p: Program, _: Here, v: View): State[] {
  const here = resultTraitsIn(p, v);
  const measured = here.filter((t) => measuredIn(p, t, v));
  return [
    ...when(!measured.length, "Result/none"), ...when(measured.length, "Result/many", { n: [measured.length, here.length] }),
    ...here.flatMap((t) => when(shared(p.traits.map((y) => y.name), t.name), "Result/same_name", { name: [t.name, index(p).crop.get(t.crop)?.name ?? ""] }, { on: ref("result", t.id), title: true, go: { page: "results/trait", of: t.id } })),
  ];
}

/** The year a trait's result is read in: the last one in view that has any. */
export const yearOfResult = (p: Program, t: Trait, v: View): number =>
  [...v.years].reverse().find((y) => resultOf(p, t.id, y).values.some((x) => x.n !== null && v.plantIn(x.plant))) ?? v.years[v.years.length - 1] ?? yearOf(TODAY);

/** How many of the first accessions cannot be told apart, as their medians are within the tolerance of the first one's. None where the first stands clear. */
export function tooClose(p: Program, t: Trait, v: View): number {
  const own = new Map<string, number[]>();
  for (const x of resultOf(p, t.id, yearOfResult(p, t, v)).values) if (x.n !== null && x.plant.accession && v.plantIn(x.plant)) own.set(x.plant.accession, [...(own.get(x.plant.accession) ?? []), x.n]);
  const top = [...own.values()].filter((x) => x.length > 1).map(middle).sort((x, y) => (t.kind === "date" ? x - y : y - x));
  const n = top.filter((x) => Math.abs(top[0] - x) <= (t.allowed ?? 1)).length;
  return n > 1 ? n : 0;
}

/** The states of a trait's results. */
export function result(p: Program, here: Here, v: View): State[] {
  const t = index(p).trait.get(here.of ?? "");
  if (!t) return [];
  const year = yearOfResult(p, t, v);
  const r = resultOf(p, t.id, year);
  const own = r.values.filter((x) => v.plantIn(x.plant));
  const measured = own.filter((x) => x.n !== null);
  const where = [...new Set(measured.map((x) => x.plant.orchard))];
  const stand = standingOf(p, t.id, where.length === 1 ? where[0] : undefined, year);
  const judgedIn = new Set(p.evaluations.filter((e) => e.trait === t.id && e.year === year).flatMap((e) => e.orchards));
  const uncovered = stand.state === "validated" || stand.state === "not validated" ? where.filter((o) => !judgedIn.has(o)) : [];
  const stale = staleOf(p, t.id);
  const days = own.filter((x) => x.beyond);
  const visits = v.captures.filter((c) => c.scene === index(p).subject.get(t.subject ?? "")?.scene && captureYear(p, c) === year).map((c) => c.day).sort();
  const away = missing(p, v.captures.filter((c) => c.scene === index(p).subject.get(t.subject ?? "")?.scene && captureYear(p, c) === year).map((c) => c.id)).flatMap((c) => c.plants);
  const open = [...openOf(p, t.subject)].filter((id) => captureYear(p, index(p).capture.get(whereOf(id)[0]) as Capture) === year);
  const scaled = t.kind === "size" ? [...p.notes].filter(([id, n]) => n.scale === "changed" && index(p).capture.get(whereOf(id)[0])?.scene === index(p).subject.get(t.subject ?? "")?.scene).length : 0;
  return [
    ...when(measured.length, "Result/one", { n: measured.length }),
    ...when(stale, "Result/changed", { why: stale ?? "" }), ...many(new Set(away).size, "Result/not_found", { go: toLost }), ...many(scaled, "Scale/changed"),
    ...when(stand.state === "validated" && !uncovered.length, "Result/validated", { name: (stand.evaluation?.orchards ?? []).map((o) => orchardName(p, o)).join(" and "), n: String(year) }, { tip: MEANS.Validated, go: { page: "results/evaluation", of: stand.evaluation?.id } }),
    ...when(stand.state === "not validated", "Result/not validated", { why: stand.why }, { tip: MEANS.Validated, go: stand.evaluation ? { page: "results/evaluation", of: stand.evaluation.id } : undefined }),
    ...when(stand.state === "not evaluated", "Evaluation/none"), ...uncovered.map((o) => st("Evaluation/does not cover an orchard or a year", { name: orchardName(p, o) })),
    ...when(stand.state === "by people", "Result/by people alone"), ...many(own.length - measured.length, "Result/a plant with no value", { go: { page: "results/trait", of: t.id, filter: ["value:none"] } }),
    ...many(own.filter((x) => x.blank === NOT_COMPLETED).length, "Result/images not completed", { go: open[0] ? { page: "annotate/image", of: open[0], subject: t.subject ?? undefined } : undefined }),
    ...when(days.some((x) => x.beyond === "before"), "Result/a day outside the captures", { date: day(visits[0] ?? TODAY) }), ...when(days.some((x) => x.beyond === "after"), "Result/a day after the last capture", { date: day(visits[visits.length - 1] ?? TODAY) }),
    ...many(measured.length ? tooClose(p, t, v) : 0, "Result/too few plants to tell two accessions apart", { tip: `Each median is within the tolerance of the first, ${sayTolerance(t).toLowerCase()}, so the trait does not rank them` }),
    ...when(r.method?.how === "custom", "Result/a plain number of a method of its own", { n: r.method?.steps.length ?? 0 }, { go: { page: "home/trait", of: t.id } }),
  ];
}

/** The states of an evaluation. */
export function evaluation(p: Program, here: Here): State[] {
  const e = p.evaluations.find((x) => x.id === here.of) ?? p.evaluations[0];
  if (!e) return [];
  const t = index(p).trait.get(e.trait) as Trait;
  const own = p.evaluations.filter((x) => x.trait === e.trait);
  const j = judged(p, e);
  const few = e.plants.length < e.needPlants;
  const old = oldOf(p, e);
  return [
    ...when(j.validated, "Evaluation/one", { name: e.orchards.map((o) => orchardName(p, o)).join(" and "), n: String(e.year) }, { title: true, tip: MEANS.Validated }),
    ...when(e.gone, "Evaluation/not_found", {}, { go: toLost }), ...when(old, "Evaluation/changed", { why: old ?? "" }), ...when(!few && !j.validated, "Evaluation/failed", { why: j.why }, { title: true }),
    ...when(few, "Evaluation/too few to evaluate", { n: [e.plants.length, e.needPlants] }), ...when(own.length > 1, "Evaluation/many", { n: own.length }),
    ...own.map((x) => st("Evaluation/same_name", { name: nameOf(p, ref("trait", t.id)), date: day(x.on) }, { on: ref("evaluation", x.id), title: true, go: { page: "results/evaluation", of: x.id } })),
  ];
}
/** The plants of an evaluation that are beyond the tolerance, the farthest first. */
export const missesOf = (p: Program, id: string) => {
  const e = p.evaluations.find((x) => x.id === id);
  const t = e && index(p).trait.get(e.trait);
  return e && t ? e.plants.filter((x) => !isClose(t, x)).sort((a, b) => Math.abs(b.value - b.truth) - Math.abs(a.value - a.truth)) : [];
};

/** The orchards and the accessions two results share, and how alike they rank them. */
export function alike(p: Program, a: { trait: string; year: number; orchard?: string }, b: { trait: string; year: number; orchard?: string }) {
  const means = (x: typeof a) => {
    const all = new Map<string, number[]>();
    for (const r of resultOf(p, x.trait, x.year).values) if (r.n !== null && r.plant.accession && (!x.orchard || r.plant.orchard === x.orchard)) all.set(r.plant.accession, [...(all.get(r.plant.accession) ?? []), r.n]);
    return new Map([...all].map(([id, n]) => [id, n.reduce((s, y) => s + y, 0) / n.length]));
  };
  const [one, two] = [means(a), means(b)];
  const both = [...one.keys()].filter((id) => two.has(id));
  const rank = (m: Map<string, number>) => new Map([...both].sort((x, y) => (m.get(x) ?? 0) - (m.get(y) ?? 0)).map((id, i) => [id, i]));
  const [ra, rb] = [rank(one), rank(two)];
  const n = both.length;
  const rho = n > 2 ? 1 - (6 * both.reduce((s, id) => s + ((ra.get(id) ?? 0) - (rb.get(id) ?? 0)) ** 2, 0)) / (n * (n * n - 1)) : 0;
  return { one, two, both, rho };
}
/** Two versions of how a trait is measured, as a comparison names them: the last two judged on the same reference and year where there are such, else the first and the last. */
export function methodsBeside(p: Program, trait: string): [string, string] | null {
  const own = p.methods.filter((m) => m.trait === trait && m.state !== "proposed");
  if (own.length < 2) return null;
  const last = own[own.length - 1];
  const other = [...own].reverse().find((m) => m !== last && judgedAlike(p, m.id, last.id)) ?? own[0];
  return [`method:${other.id}`, `method:${last.id}`];
}
/** The evaluations of two methods that can be laid side by side: of one year, against one reference. */
export function judgedAlike(p: Program, a: string, b: string): [Evaluation, Evaluation] | null {
  for (const x of p.evaluations.filter((e) => e.method === a)) { const y = p.evaluations.find((e) => e.method === b && e.year === x.year && e.against === x.against); if (y) return [x, y]; }
  return null;
}
export interface Half { kind: string; id: string; rest?: string }
/** A side of a comparison, as the address writes it: its kind, its id, and what of it. */
export const sideIn = (text?: string): Half | null => { const m = /^([a-z]+):([^/]+)(?:\/(.+))?$/.exec(text ?? ""); return m ? { kind: m[1], id: m[2], rest: m[3] } : null; };

/** A side of a comparison as it is written in the address. */
export const sideOf = (s: Half | null): string | undefined => (s ? `${s.kind}:${s.id}${s.rest ? `/${s.rest}` : ""}` : undefined);
/** The two things compared: the ones in the address, or two versions of the first labels that have them, or two models. */
export function pairIn(p: Program, here: Here): [Half | null, Half | null] {
  if (here.of || here.at) return [sideIn(here.of), sideIn(here.at)];
  const l = p.labelings.find((x) => x.versions.length > 1 && index(p).subject.get(x.subject)?.lies === "polygon") ?? p.labelings.find((x) => x.versions.length > 1);
  if (l) return [{ kind: "labeling", id: l.id, rest: "1" }, { kind: "labeling", id: l.id, rest: String(l.versions.length) }];
  const [one, two] = p.models;
  return one && two ? [{ kind: "model", id: one.id }, { kind: "model", id: two.id }] : [null, null];
}
/** The states of a comparison. */
export function compare(p: Program, here: Here): State[] {
  const [a, b] = pairIn(p, here);
  if (!a || !b) return [];
  if (a.kind === "labeling") return [st("Label history/one", {}, { on: ref("page", "first"), title: true })];
  if (a.kind === "run") return [st("Split/many", { n: 2 })];
  if (a.kind !== "result" || b.kind !== "result") return [];
  const part = (s: Half) => { const [year, orchard] = (s.rest ?? "").split("@"); return { trait: s.id, year: Number(year), orchard }; };
  const { both, rho } = alike(p, part(a), part(b));
  return both.length > 2 ? [st("Result/compared with another year or orchard", { n: [rho.toFixed(2), both.length] })] : [st("Result/no accession in both", {}, { go: { page: "home/orchards", by: "family" } })];
}

/** The states of the exports and of the dialog that exports. */
export function exports(p: Program, here: Here, v: View): State[] {
  const sent = p.exports.filter((x) => inView(p, v, ref("export", x.id)));
  const picked = here.ask === "Export" ? p.traits.filter((t) => (here.about ?? "").split(",").includes(`result:${t.id}`)) : [];
  const held = (t: Trait): State[] => {
    const on = ref("result", t.id);
    const years = yearsMeasured(p, t.id, v.years);
    const s = years.map((y) => standingOf(p, t.id, undefined, y)).find((x) => x.state === "not validated" || x.state === "not evaluated") ?? standingOf(p, t.id);
    const weak = t.of.find((x) => !["validated", "by people"].includes(standingOf(p, x).state));
    return [
      ...when(weak, "Export/calculated from a trait that cannot be sent", { name: nameOf(p, ref("trait", weak ?? "")) }, { on }), ...when(!weak && (s.state === "not validated" || s.state === "not evaluated"), "Export/cannot be sent", {}, { on }),
      ...when(!t.repeats && yearsOf(p).filter((y) => resultOf(p, t.id, y).measured).length > 1 && t.kind !== "date", "Export/the database keeps one value for each plant", {}, { on }), ...when(!t.imageVersion, "Trait/no place in the database for a value from images", {}, { on }),
    ];
  };
  return [
    ...when(!sent.length, "Export/none"), ...when(sent.length > 1, "Export/many", { n: sent.length }), ...when(p.app && p.people[0] && !p.people[0].maySend, "Person/may not send to the plant database"),
    ...sent.flatMap((x) => {
      const on = ref("export", x.id);
      const twin = shared(sent.map((y) => y.name), x.name);
      return [
        st(twin ? "Export/same_name" : "Export/one", { name: x.name, date: day(x.on) }, { on, title: true, go: { page: "results/exports", of: x.id } }),
        ...when(x.state === "awaiting", "Export/waits for review on its way to the database", {}, { on }), ...when(x.to === "upload table", "Export/a crop the field app does not have", {}, { on }), ...when(x.state === "accepted", "Export/in the database", { date: day(x.accepted ?? x.on) }, { on }),
        ...when(x.state === "returned", "Export/sent back", { why: x.why }, { on, go: { page: "results/trait", of: x.of.id } }), ...when(x.state === "gone", "Export/not_found", {}, { on }), ...when(x.changed, "Export/changed", { n: x.changed?.length ?? 0 }, { on }),
        ...when(methodNow(p, x.of.id)?.how === "people", "Export/made by people", {}, { on }),
        ...(() => { const f = p.files.find((y) => y.of?.kind === "export" && y.of.id === x.id); return when(x.to === "file" && x.state === "saved" && !!f, "Export/saved to a file", { name: f?.name ?? "" }, { on, go: { page: "home/files", of: f?.id } }); })(),
      ];
    }),
    ...picked.filter((t) => methodNow(p, t.id)?.how !== "field" && measuredIn(p, t, v)).flatMap(held),
  ];
}

/** The states of the selections in view. */
export function selections(p: Program, _: Here, v: View): State[] {
  const field = p.traits.filter((t) => methodNow(p, t.id)?.how === "field");
  const own = p.selections.filter((z) => inView(p, v, ref("plant", z.plant)));
  const died = own.filter((z) => index(p).plant.get(z.plant)?.state === "dead");
  return [
    ...when(!own.length, "Selection/none"), ...when(own.length, "Selection/many", { n: own.length }), ...many(died.length, "Selection/not_found", { go: { page: "home/plant", of: died[0]?.plant } }), ...many(own.filter((z) => z.moved).length, "Selection/changed"),
    ...field.flatMap((t) => when(own.some((z) => index(p).plant.get(z.plant)?.crop === t.crop), "Result/no field value for this plant", {}, { on: ref("result", t.id) })),
  ];
}
