/** Every command: its icon and keys, what it does, when it is hidden, and why it cannot act. */
import { analyze, choose, chooseAll, chooseAllRead, clearRuns, empties, findSimilar, goingOn, heldUp, judgedTrait, putToUse, resume, startReading, startTraining, stopIt, unread } from "../app/work";
import {
  Archive, ArchiveRestore, ArrowDownToLine, ArrowLeft, ArrowLeftRight, ArrowUp, ArrowUpRight, ArrowUpToLine, BadgeCheck, BadgeX, Ban, Bell, Bot, Calendar, CalendarPlus, CalendarRange, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleAlert,
  CircleCheck, CircleDashed, CircleCheckBig, CircleHelp, CircleMinus, CircleOff, CirclePlus, CircleSlash, Columns2, Columns3, Combine, CornerUpLeft, Download, FileInput, FileUp, FilterX, Flag, FlagOff, FlagTriangleLeft, FlagTriangleRight,
  FolderOpen, FolderSearch, Gauge, GitCompare, Globe, Grid3x3, Hand, HeartPulse, History, Images, Landmark, Lasso, Layers, ListFilter, LayoutPanelLeft, Leaf, Link, ListChecks, ListOrdered, ListPlus, ListTree, Locate, LogIn, type LucideIcon, Magnet, Map, MapPin,
  MessageSquare, MessageSquarePlus, MessageSquareWarning, Minus, Mountain, MousePointer2, Move, MoveHorizontal, MoveVertical, Palette, Pencil, PencilLine, Pentagon, PenTool, Play, Plug, Plus, Radar, Redo2, RefreshCcwDot, RefreshCw, RotateCcw, Ruler,
  RulerDimensionLine, Scan, ScanSearch, Scissors, Search, Settings, Shapes, Shuffle, SkipForward, SlidersHorizontal, Sparkles, Sprout, Square, SquareDashed, SquareStop, Star, StepForward, Tags, TextCursorInput, Trash2, Trees, Undo2, VectorSquare, Unplug, UserCheck, UserPlus, UserRound, X, Bookmark, Focus,
} from "lucide-react";

import { imagesKept, ofKinds, queueKinds } from "../app/filter";
import { answerKey, useAnswered } from "../app/work";
import { openView } from "../app/View";
import type { Here, To } from "../app/here";
import { NO_VIEW } from "../app/here";
import { act, redo, undo } from "../app/act";
import { answer, isWorking, newChat, stopAgent, tell } from "../app/agent";
import { ask, back, go, pane, PANE, turn, useApp } from "../app/store";
import { accept, acceptAll, acceptInBoxes, complete, completedNow, makePolygons, skipKeypoint, toggleOccluded, flag, flagHere, merge, nextLayer, picked, reject, remove, resolveFlag, settle, unruled } from "../canvas/edit";
import { boundsOf } from "../canvas/geometry";
import { canMove } from "../canvas/hand";
import { acceptHeight, notRead, rejectHeight } from "../canvas/heights";
import type { Tool } from "../canvas/state";
import { front, goToItem, heldTo, openWaiting, paint, pickTool } from "../canvas/view";
import { relink, toRetry, imageToPlace } from "../forms/fix";
import { changedOf } from "../forms/plan";
import { allBack, canRestore, restored, takenOut } from "../forms/institution";
import { boxedImages, boxesAndPolygons, cloudOf, readKey, drawnAs, imageOf, ratedByPeople, rematched, imageId, index, owedBy, measuresFromPolygon, isOpen, offeredIn, pageOf, type Method, type Program, queueOf, ref, type Ref, resultOf, same, sizeOfImage, trainable, whereOf, yearsOf, grows, isApart, toldTo, labelingOn, type Raster, cannotStart, methodNow, wrongOf, type Model, plantsFor, type Inference, type Selected } from "../program";
import { cloudInHand, firstImage, firstStep, readerIn, yearOfResult, measuredIn, pairIn, sideOf, taught, treeIn, viewOf, readingNow, methodsBeside, latestOf } from "../states";
import { approveStep, behind, buildQueue, cancelPlan, confirmTrait, disconnect, exclude, include, isExcluded, queueModel, removeStep, revokeTrait, stepNow, updateResults } from "./do";
import { MEANS, say, several } from "../words";

/** Every command, once: its name, its icon, its key, where it can never apply, and why it cannot act now. */

interface At { p: Program; here: Here; on: Ref | null; /** It stands beside the thing it is of. */ beside?: boolean }
export interface Command {
  icon: LucideIcon;
  keys?: string[];
  /** Whether it can never apply to this program or this thing. */
  hidden?: (at: At) => boolean;
  /** Why it cannot act, or null when it can. */
  why?: (at: At) => string | null;
  run: (at: At) => void;
  /** Whether it is the one of its kind that is on, such as the tool in hand. */
  isOn?: () => boolean;
  /** What its tip adds to its name. */
  tip?: () => string | null;
}

/** Whether the program has no plant database. */
const noDatabase = ({ p }: At) => !p.databases.length;
/** Whether the program has a plant database. */
const hasDatabase = (at: At) => !noDatabase(at);
/** Whether the program has traits and no subject a model can be trained on. */
const noModels = ({ p }: At) => p.traits.length > 0 && !trainable(p).length;
/** Why a command that acts on a thing cannot: nothing is selected. */
const needsThing = ({ on }: At) => (on ? null : "Nothing is selected");
/** Why a command that acts on plants cannot: no plant or accession is selected. */
const needsPlants = ({ p, on }: At) => (plantsFor(p, on).length ? null : "Select a plant or an accession first");
/** Go to an address, where there is one. */
const open = (to: To | undefined) => to && go(to);
/** What View only this puts alone in view on its ladder: the farm, orchard, crop or accession in hand or that the page is of, or a trait's crop. */
function alone({ p, on, here }: At): Partial<Selected> | null {
  const of = on ?? (here.of ? pageThing(p, here) : null);
  if (!of) return null;
  const at = index(p);
  const crop = (id: string): Partial<Selected> => ({ crops: [id], families: [], accessions: [], plants: [] });
  if (of.kind === "farm") return { farms: [of.id], orchards: [], blocks: [] };
  if (of.kind === "orchard") return { farms: [], orchards: [of.id], blocks: [] };
  if (of.kind === "crop") return crop(of.id);
  if (of.kind === "accession") return { crops: [], families: [], accessions: [of.id], plants: [] };
  if (of.kind === "trait" || of.kind === "result") { const t = at.trait.get(of.id); return t ? crop(t.crop) : null; }
  return null;
}
/** The thing a page of one thing is of, where it is a farm, an orchard, a crop or a trait. */
const pageThing = (p: Program, here: At["here"]): Ref | null => {
  const of = here.of ?? "";
  if (index(p).orchard.has(of)) return ref("orchard", of);
  if (index(p).trait.has(of)) return ref("trait", of);
  if (index(p).crop.has(of)) return ref("crop", of);
  return null;
};
/** Whether a page is of a raster: its own, that of its orchard, or that of one of its areas. */
const isHere = (r: Raster, of = ""): boolean => [r.orchard, r.id].includes(of) || whereOf(of)[0] === r.id;
/** The maps in question: those of the orchard whose page it is, or all. */
const rastersHere = ({ p, here }: At) => p.rasters.filter((r) => here.page !== "home/orchard" || r.orchard === here.of);
/** Open a command's dialog on the thing it acts on. */
const asks = (name: string) => ({ on }: At): void => ask(name, on ? [on] : []);
/** The trait in hand, or the one the page is of. */
const trait = ({ p, on, here }: At) => index(p).trait.get(on?.kind === "trait" || on?.kind === "result" ? on.id : (here.of ?? ""));
/** The name of the last step of History. */
const lastStep = (): string | null => { const { past } = useApp.getState(); return past[past.length - 1]?.name ?? null; };
/** The capture and number of the image in front, or of the first image in view. */
const images = ({ p, here }: At) => { const c = index(p).capture.get(whereOf(here.of ?? firstImage(p, viewOf(p, here)) ?? "")[0]); return { c, i: whereOf(here.of ?? firstImage(p, viewOf(p, here)) ?? "-0")[1] }; };
/** Step a number of images on from the one in front, round the images of its capture that the filter keeps. */
const step = (by: number) => (at: At) => {
  const { c, i } = images(at);
  if (!c) return;
  const ids = imagesKept(at.p, at.here, viewOf(at.p, at.here), c.id);
  const k = ids.findIndex((id) => whereOf(id)[1] === i);
  const next = k >= 0 ? ids[(k + by + ids.length) % ids.length] : by > 0 ? (ids.find((id) => whereOf(id)[1] > i) ?? ids[0]) : ([...ids].reverse().find((id) => whereOf(id)[1] < i) ?? ids[ids.length - 1]);
  if (next) turn({ of: next, at: undefined });
};
/** Why the image cannot be said to be done: nothing is looked for on it, or it is a whole image that nobody gave a value. */
const unrated = ({ p }: At): string | null => { const f = front(); return !f ? "Add a subject first" : f.whole && (!labelingOn(p, f.image.id, f.s.id) || toldTo(p, f.c, f.image, f.s) < 0) && !unruled(f).length ? "Label it first" : null; };
/** Whether a thing is a parameter the agent proposed, in version 5. */
const proposed = (on: Ref | null | undefined): boolean => on?.kind === "page" && on.id.startsWith("param:");
/** Why a command that acts on an image cannot: no image is open. */
const oneImage = (at: At) => (images(at).c ? null : "No image is open");
/** Step to the next item that the strip is held to, from the one in hand. */
const item = (by: number) => () => {
  const f = front();
  const all = f ? heldTo(f, useApp.getState().here) : [];
  if (!f || !all.length) return;
  const now = f.item?.n ?? (by > 0 ? 0 : f.items.length + 1);
  const next = by > 0 ? (all.find((y) => y.n > now) ?? all[0]) : ([...all].reverse().find((y) => y.n < now) ?? all[all.length - 1]);
  paint({ editing: null, also: [] });
  turn({ at: next.x.id }, true);
};
/** Step to the next or previous image with an open flag. */
const flagged = (by: number) => () => {
  const f = front();
  if (!f) return;
  const all = f.p.flags.filter((x) => !x.resolved).map((x) => ({ x, n: f.items.find((y) => y.x.id === x.shape)?.n ?? 0 })).sort((a, b) => a.x.image.localeCompare(b.x.image, "en", { numeric: true }) || a.n - b.n);
  const now = all.findIndex(({ x }) => x.image === f.image.id && (x.shape ?? undefined) === (f.item?.x.id ?? useApp.getState().here.at));
  const near = now < 0 ? all.findIndex(({ x }) => x.image === f.image.id) : -1;
  const next = all[near >= 0 ? near : (now + by + all.length) % all.length]?.x;
  if (next) go({ page: "annotate/image", of: next.image, subject: next.subject, at: next.shape ?? undefined });
};
/** The image others are to be like on a model's page: the one picked, or the one it got most wrong. */
const alikeTo = (p: Program, here: Here): string | undefined => here.find ?? (index(p).model.has(here.of ?? "") ? wrongOf(p, index(p).model.get(here.of ?? "") as Model).find((x) => x.seen)?.id : undefined);
/** Whether no flag is open. */
const noFlag = ({ p }: At) => !p.flags.some((f) => !f.resolved);
/** Why a command that acts on items cannot: nothing is drawn on the image. */
const noItems = () => { const f = front(); return f && heldTo(f, useApp.getState().here).length ? null : "Nothing is drawn on this image"; };
/** Why the labels of the image in front cannot be changed: they did not load. */
const shut = () => (front()?.image.note.labels === "not loaded" ? "Labels not loaded" : null);
/** A drawing tool's command: it takes the tool in hand or puts it down, and says why it cannot. */
const drawing = (tool: Tool, on?: "polygon"): Pick<Command, "run" | "why" | "isOn"> => ({
  isOn: () => useApp.getState().canvas.tool === tool, run: () => pickTool(useApp.getState().canvas.tool === tool ? "Select" : tool),
  why: () => shut() ?? (on && !handed()?.x.at.polygon ? "Select a polygon first" : null),
});
/** The item in hand where a person can change its shape. */
const handed = () => { const f = front(); return f && canMove(f, f.item) ? f.item : undefined; };
/** Why the item in hand cannot be ruled on. */
const ruled = (what: "Accepted" | "Rejected"): string | null => {
  const one = front()?.item;
  if (!one) return "Nothing is selected";
  if (one.x.review?.what === what && one.layer.kind !== "labels") return `Already ${what.toLowerCase()}`;
  return one.layer.kind !== "labels" || isOpen(one) ? null : what === "Rejected" ? "Use Delete for a label" : one.x.by === "agent" ? "Accepted" : "Added by a person";
};
/** Step a number of plants on from the one in hand, in a point cloud or on the image in front. */
const plants = (by: number) => ({ p, here }: At) => {
  if (here.page === "annotate/cloud") {
    const r = cloudInHand(p, here, viewOf(p, here));
    const own = r ? (index(p).plantsIn.get(r.orchard) ?? []).filter((x) => x.state === "alive" && x.nth === 1) : [];
    const at = own.findIndex((x) => x.id === (r && treeIn(p, r, here.at)));
    if (own.length) turn({ at: own[(at + by + own.length) % own.length].id }, true);
    return;
  }
  const x = index(p).plant.get(here.of ?? "");
  const own = x ? (index(p).plantsIn.get(x.orchard) ?? []) : [];
  if (x) turn({ of: own[(own.indexOf(x) + by + own.length) % own.length].id });
};
/** Where a thing's plants stand. */
function inField({ p, on }: At): void {
  if (!on) return;
  if (on.kind === "plant") { const x = index(p).plant.get(on.id); if (x) go({ page: "home/orchard", of: x.orchard, at: x.id }); return; }
  if (on.kind === "result" || on.kind === "trait") { const t = index(p).trait.get(on.id); const o = p.orchards.find((y) => grows(y, t?.crop ?? "")); if (o) go({ page: "home/orchard", of: o.id, by: `trait:${on.id}` }); return; }
  const own = on.kind === "accession" ? index(p).plantsOf.get(on.id) : on.kind === "family" ? p.accessions.filter((a) => a.family === on.id).flatMap((a) => index(p).plantsOf.get(a.id) ?? []) : undefined;
  if (own?.[0]) go({ page: "home/orchard", of: own[0].orchard, by: on.kind, ...(on.kind === "accession" ? { accessions: [on.id] } : { families: [on.id] }) });
  else if (on.kind === "orchard") go({ page: "home/orchard", of: on.id });
}
/** Two of one kind to lay beside each other: the thing in hand and the nearest other one. */
function pairOf({ p, here, on }: At): To | null {
  const years = (id: string) => yearsOf(p).filter((y) => resultOf(p, id, y).measured);
  const pair = (a: string, b: string): To => ({ page: "compare", of: a, at: b });
  const labeling = p.labelings.find((l) => l.id === on?.id && l.versions.length > 1) ?? (here.page === "annotate/labels" ? p.labelings.find((l) => l.versions.length > 1) : undefined);
  if (labeling) return pair(`labeling:${labeling.id}/1`, `labeling:${labeling.id}/${labeling.versions.length}`);
  if (on?.kind === "subject" && index(p).subject.get(on.id)?.values.some((v) => v.renamed)) return pair(`subject:${on.id}/1`, `subject:${on.id}/2`);
  if (on?.kind === "image" && rematched(p, on.id)) return pair(`match:${on.id}/1`, `match:${on.id}/2`);
  const next = (kind: "run" | "model" | "inference", all: { id: string; subject?: string }[]): To | null => {
    const one = all.find((x) => x.id === on?.id) ?? all.find((x) => all.some((y) => y !== x && y.subject === x.subject));
    const two = one && all.find((x) => x !== one && x.subject === one.subject);
    return one && two ? pair(`${kind}:${two.id}`, `${kind}:${one.id}`) : null;
  };
  if (here.page.startsWith("training/run")) return next("run", p.runs);
  if (here.page.startsWith("training")) return next("model", p.models.filter((m) => m.run));
  if (here.page.startsWith("inference")) return next("inference", p.inferences.map((x) => ({ id: x.id, subject: index(p).model.get(x.model)?.subject })));
  const named = on?.kind === "accession" ? index(p).accession.get(on.id) : undefined;
  if (named && here.page !== "results/trait") { const other = named.like ?? p.accessions.find((x) => x.id !== named.id && x.family === named.family)?.id; return other ? pair(`accession:${named.id}`, `accession:${other}`) : null; }
  if (here.page === "home/orchards") return on?.kind === "orchard" && p.orchards.length > 1 ? pair(`orchard:${on.id}`, `orchard:${(p.orchards.find((o) => o.id !== on.id) ?? p.orchards[0]).id}`) : null;
  const t = p.traits.find((x) => x.id === on?.id || x.id === here.of || x.id === p.evaluations.find((e) => e.id === here.of || e.id === on?.id)?.trait);
  const ways = t ? methodsBeside(p, t.id) : null;
  if (here.page === "results/evaluation" && ways) return pair(...ways);
  if (here.page === "home/trait" && t) return ways && pair(...ways);
  if (!t) return null;
  const ys = years(t.id);
  if (ys.length > 1) return pair(`result:${t.id}/${ys[ys.length - 2]}`, `result:${t.id}/${ys[ys.length - 1]}`);
  const here_ = p.orchards.filter((o) => grows(o, t.crop) && ys.some((y) => resultOf(p, t.id, y).values.some((v) => v.n !== null && v.plant.orchard === o.id)));
  return here_.length > 1 ? pair(`result:${t.id}/${ys[0]}@${here_[0].id}`, `result:${t.id}/${ys[0]}@${here_[1].id}`) : ways && pair(...ways);
}
/** The first trait in view that has a result. */
function firstResult(p: Program, here: Here): Ref {
  const v = viewOf(p, here);
  return ref("result", (p.traits.find((t) => measuredIn(p, t, v)) ?? p.traits[0])?.id ?? "");
}
/** The first image to label for what is in hand. */
function annotate({ p, here, on }: At): void {
  const v = viewOf(p, here);
  const subject = on?.kind === "subject" ? on.id : on?.kind === "trait" || on?.kind === "result" ? index(p).trait.get(on.id)?.subject : on?.kind === "labeling" ? p.labelings.find((l) => l.id === on.id)?.subject : undefined;
  const scene = index(p).subject.get(subject ?? "")?.scene;
  const l = p.labelings.find((x) => x.subject === subject);
  const c = l ? index(p).capture.get(l.capture) : v.captures.find((x) => !scene || x.scene === scene);
  if (!c) { go({ page: "annotate/image" }); return; }
  const left = l ? owedBy(p, l)[0] : undefined;
  go({ page: "annotate/image", of: imageId(c.id, left ?? l?.images[0] ?? 0), subject: subject ?? undefined });
}
/** Whether the canvas draws polygons and Polygon, or one of the tools that edit them, is the tool in hand. */
const polygonTool = (): boolean => shapeNow() === "polygon" && ["Polygon", "Freehand", "Cut", "Add vertex", "Remove vertex"].includes(useApp.getState().canvas.tool);
/** Whether a thing has changes to show: another version of it, a change marked on it, or a line of History about it. */
const hasChanges = (p: Program, on: Ref): boolean => changedOf(p, on).length > 0 || on.kind === "labeling" || !!(on.kind === "image" && imageOf(p, on.id)?.note.changed) || !!(on.kind === "raster" && index(p).raster.get(on.id)?.redone) || p.done.some((d) => d.of?.kind === on.kind && d.of.id === on.id);
/** Whether a command of Settings acts on the institution: on its page, or beside one of its rows. */
const ofInstitution = (here: Here, on: Ref | null | undefined): boolean => here.page === "home/settings" || on?.kind === "institution";
/** The model of the subject on the canvas: the one in use, else its latest. */
const modelOfCanvas = (p: Program): string | undefined => { const s = front()?.s.id; const own = p.models.filter((m) => m.subject === s); return (own.find((m) => m.inUse) ?? own[own.length - 1])?.id; };
/** Whether the subject in hand on the canvas is rated by people alone. */
const ratedNow = (p: Program): boolean => { const f = front(); return !!f && ratedByPeople(p, f.s); };
/** Open what waits for review of the thing in hand: the queue, an image or a point cloud. */
function review({ p, here, on }: At): void {
  const t = here.page === "home/trait" ? index(p).trait.get(here.of ?? "") : undefined;
  if (t && methodNow(p, t.id)?.how === "points") { go({ page: "annotate/cloud", of: cloudOf(p, t)?.id }); return; }
  const q = on?.kind === "proposals" ? offeredIn(p, on.id).images[0] : undefined;
  const w = queueOf(p).find((x) => (here.of ? x.image === here.of : true) && ofKinds(queueKinds(here), x));
  const x = index(p).inference.get(on?.id ?? "");
  if (x) {
    const [id] = latestOf(p, x, 1);
    if (id) { go({ page: "annotate/image", of: id, subject: index(p).model.get(x.model)?.subject }); paint({ added: [x.model] }); }
    return;
  }
  if (q) goToItem({ page: "annotate/image", of: q, subject: w?.subject });
  else if (here.page === "annotate/queue" && w) openWaiting(w, queueKinds(here));
  else go({ page: "annotate/queue" });
}
/** Show the changes of the thing in hand, or open the comparison of a labeling with its twin. */
function changes({ p, here, on }: At): void {
  if (changedOf(p, on).length) ask("Show changes", on ? [on] : []);
  else if (on?.kind === "labeling") open(pairOf({ p, here, on }) ?? undefined);
  else go({ page: "home/history", filter: on ? [`thing:${on.kind}:${on.id}`] : [] });
}
/** The runs that left nothing: the one a command stands beside, the one whose page it is, or every one. */
const emptyHere = (p: Program, here: Here, on: Ref | null | undefined, beside?: boolean) => empties(p).filter((r) => (beside ? r.id === on?.id : here.page === "training/run" ? r.id === here.of : here.page === "training/runs"));
/** What Relink acts on: the thing it stands beside where that moved, or else the cloud whose page it is. */
const linkOf = ({ p, on, here }: At): Ref | null => (movedOf(p, on) || here.page !== "annotate/cloud" || !here.of ? (on ?? null) : ref("raster", here.of));
/** Whether a subject's labels are both boxes and polygons. */
const isMixed = (p: Program, subject: string): boolean => { const n = boxesAndPolygons(p, subject); return n.boxes > 0 && n.polygons > 0; };
/** The boxes Make polygons would propose in: on the image in hand, or on every image of the subject of the trait in hand. */
function boxedFor(p: Program, here: Here): { boxes: number }[] {
  if (here.page === "annotate/image") { const f = front(); return f && !f.whole ? [{ boxes: f.layers.find((l) => l.kind === "labels")?.shapes.filter((x) => drawnAs(x.at) === "box").length ?? 0 }].filter((x) => x.boxes) : []; }
  const s = here.page === "training/new" ? taught(p, here.of)?.subject : undefined;
  const waits = p.proposals.some((q) => q.inBoxes && q.subject === s && openInBoxes(q.id));
  return s && isMixed(p, s) && !waits ? [{ boxes: boxesAndPolygons(p, s).boxes }] : [];
}
/** Whether a set of polygons proposed inside boxes still waits for review. */
const openInBoxes = (id: string): boolean => { const { program } = useApp.getState(); return !!program.proposals.find((x) => x.id === id && x.inBoxes) && boxedImages(program, program.proposals.find((x) => x.id === id)?.subject ?? "").length > 0; };
/** Whether a thing is not where it was, so that it can be linked to its new place. */
function movedOf(p: Program, on: Ref | null | undefined): boolean {
  switch (on?.kind) {
    case "dataset": return (index(p).dataset.get(on.id)?.state ?? "here") !== "here";
    case "raster": return index(p).raster.get(on.id)?.here === false;
    case "model": return index(p).model.get(on.id)?.state === "gone";
    case "file": return p.files.find((x) => x.id === on.id)?.here === false;
    case "export": return p.exports.find((x) => x.id === on.id)?.state === "gone";
    default: return false;
  }
}

export const COMMANDS = {
  Select: { icon: MousePointer2, keys: ["v"], isOn: () => useApp.getState().canvas.tool === "Select", run: () => pickTool("Select") },
  Pan: { icon: Hand, keys: [" "], isOn: () => useApp.getState().canvas.tool === "Pan", run: () => pickTool(useApp.getState().canvas.tool === "Pan" ? "Select" : "Pan") },
  Box: { icon: Square, keys: ["b"], hidden: () => shapeNow() !== "box", ...drawing("Box") },
  Polygon: { icon: Pentagon, keys: ["p"], hidden: ({ p }) => shapeNow() !== "polygon" && !(shapeNow() === "box" && boxesAndPolygons(p, front()?.s.id ?? "").polygons > 0), ...drawing("Polygon") },
  Point: { icon: MapPin, keys: ["o"], hidden: () => shapeNow() !== "point" && !front()?.s.points, ...drawing("Point") },
  "Mark occluded": { icon: CircleDashed, keys: ["h"], hidden: () => !front()?.s.points || useApp.getState().canvas.tool !== "Point", isOn: () => !!useApp.getState().canvas.occluded, run: () => toggleOccluded() },
  "Skip keypoint": { icon: SkipForward, keys: ["n"], hidden: () => !front()?.s.points || useApp.getState().canvas.tool !== "Point", run: () => skipKeypoint() },
  Freehand: { icon: Pencil, hidden: () => !polygonTool(), ...drawing("Freehand") },
  Snap: { icon: Magnet, hidden: () => !polygonTool(), isOn: () => useApp.getState().canvas.snap, run: () => paint({ snap: !useApp.getState().canvas.snap }) },
  Cut: { icon: Scissors, hidden: ({ here }) => here.page !== "annotate/cloud" && !polygonTool(), ...drawing("Cut"), why: ({ here }) => (here.page === "annotate/cloud" ? notRead() : (shut() ?? (handed()?.x.at.polygon ? null : "Select a polygon first"))) },
  "Add vertex": { icon: CirclePlus, hidden: () => !polygonTool(), ...drawing("Add vertex", "polygon") },
  "Remove vertex": { icon: CircleMinus, hidden: () => !polygonTool(), ...drawing("Remove vertex", "polygon") },
  "Merge boxes": { icon: Combine, keys: ["m"], hidden: () => picked(front()).length < 2 || front()?.shape !== "box", run: merge },
  "Auto-label": { icon: Sparkles, hidden: ({ p, here }) => !p.subjects.some((s) => !ratedByPeople(p, s)) || (here.page === "annotate/image" && ratedNow(p)), run: asks("Auto-label") },
  Undo: { icon: Undo2, keys: ["ctrl+z"], tip: lastStep, why: ({ on, beside }) => { const { past } = useApp.getState(); const at = past.findIndex((x) => x.of && on && same(x.of, on)); return !past.length ? "Nothing to undo" : beside && at >= 0 && at < past.length - 1 ? "Undo the newer changes first" : null; }, run: undo },
  Redo: { icon: Redo2, keys: ["ctrl+y"], tip: () => useApp.getState().ahead[0]?.name ?? null, why: () => (useApp.getState().ahead.length ? null : "Nothing to redo"), run: redo },
  "Fit Height": { icon: MoveVertical, keys: ["f"], why: oneImage, run: () => useApp.setState({ look: { fit: "height", zoom: 1, x: 0.5, y: 0.5 } }) },
  "Fit Width": { icon: MoveHorizontal, keys: ["w"], why: oneImage, run: () => useApp.setState({ look: { fit: "width", zoom: 1, x: 0.5, y: 0.5 } }) },
  "Zoom to item": { icon: ScanSearch, keys: ["z"], why: () => (front()?.item ? null : "Nothing is selected"), run: zoomTo },
  "Previous image": { icon: ChevronLeft, keys: ["arrowleft"], why: oneImage, run: step(-1) },
  "Next image": { icon: ChevronRight, keys: ["arrowright"], why: oneImage, run: step(1) },
  "Previous item": { icon: ChevronUp, keys: ["arrowup"], why: noItems, run: item(-1) },
  "Next item": { icon: ChevronDown, keys: ["arrowdown"], why: noItems, run: item(1) },
  Complete: { icon: CircleCheck, keys: ["enter"], tip: () => (completedNow() ? "Set this image back to not completed" : null), why: (at) => ((oneImage(at) ?? shut() ?? (unrated(at)))), run: () => complete() },
  Flag: { icon: Flag, keys: ["c"], why: (at) => oneImage(at) ?? (flagHere(front()) ? "It has a flag" : null), run: flag },
  "Resolve flag": { icon: FlagOff, hidden: noFlag, why: () => (flagHere(front()) ? null : "The selected item has no flag"), run: resolveFlag },
  "Previous flag": { icon: FlagTriangleLeft, hidden: noFlag, run: flagged(-1) },
  "Next flag": { icon: FlagTriangleRight, hidden: noFlag, run: flagged(1) },
  Accept: { icon: Check, keys: ["a"], why: ({ here }) => (here.page === "annotate/cloud" ? notRead() : ruled("Accepted")), run: ({ here }) => (here.page === "annotate/cloud" ? acceptHeight() : accept()) },
  Edit: { icon: PencilLine, keys: ["e"], isOn: () => !!useApp.getState().canvas.editing, why: ({ here }) => { if (here.page === "annotate/subjects") return null; const f = front(); return !f?.item ? "Nothing is selected" : f.whole ? "Select another class" : f.item.layer.kind === "labels" ? "A label needs no Edit" : null; }, run: ({ on, here }) => { if (here.page === "annotate/subjects") { ask("Edit subject", on ? [on] : []); return; } const id = front()?.item?.x.id; paint({ editing: useApp.getState().canvas.editing === id ? null : (id ?? null), tool: "Select" }); } },
  Reject: { icon: X, keys: ["r"], why: ({ here }) => (here.page === "annotate/cloud" ? notRead() : ruled("Rejected")), run: ({ here }) => (here.page === "annotate/cloud" ? rejectHeight() : reject()) },
  "Accept all": { icon: CheckCheck, hidden: ({ on }) => (on?.kind === "proposals" ? !openInBoxes(on.id) : !!front()?.whole), why: ({ on }) => (on?.kind === "proposals" || nextLayer(front()) ? null : "Nothing to review"), tip: () => { const l = nextLayer(front()); return l ? `${several(l.open.length, "item")} of ${l.name}` : null; }, run: ({ on }) => { if (on?.kind === "proposals") acceptInBoxes(on.id); else acceptAll(); } },
  "Use this answer": { icon: UserCheck, hidden: ({ p, here }) => !p.labelings.some((l) => whereOf(here.of ?? "-0")[0] === l.capture && isApart(l, whereOf(here.of ?? "-0")[1])), run: ({ p, here, on }) => { const l = p.labelings.find((x) => x.capture === whereOf(here.of ?? "-0")[0] && x.second?.open); settle(on?.id === l?.second?.by ? "second" : "first", useApp.getState().canvas.all); } },
  Delete: { icon: Trash2, keys: ["delete"], hidden: ({ p, here, on, beside }) => here.page !== "annotate/image" && !emptyHere(p, here, on, beside).length, why: ({ here }) => (here.page !== "annotate/image" || picked(front()).length ? null : front()?.item ? "Use Reject for a proposal" : "Nothing is selected"), tip: () => { const { program, here } = useApp.getState(); const n = here.page === "annotate/image" ? 0 : empties(program).length; return n > 1 ? `${n} empty runs` : null; }, run: ({ p, here, on, beside }) => { if (here.page === "annotate/image") remove(); else clearRuns(p, emptyHere(p, here, on, beside).map((r) => r.id)); } },
  "Add layer": { icon: Layers, run: openBeside("Add layer") },
  "Remove layer": { icon: Minus, run: ({ on }) => { const { added, out } = useApp.getState().canvas; if (on) paint({ added: added.filter((x) => x !== on.id), out: added.includes(on.id) ? out : [...out, on.id] }); } },
  "Change color": { icon: Palette, run: openBeside("Change color") },
  "Set scale": { icon: Ruler, keys: ["s"], hidden: ({ p, here }) => !p.traits.some((t) => t.kind === "size" && (here.page !== "annotate/image" || t.subject === front()?.s.id)), isOn: () => useApp.getState().canvas.tool === "Set scale", run: ({ p, here, on }) => { if (here.page !== "annotate/image") go({ page: "annotate/image", of: on?.kind === "image" ? on.id : scaleless(p, here) }); pickTool(useApp.getState().canvas.tool === "Set scale" ? "Select" : "Set scale"); } },
  "Move top": { icon: ArrowUpToLine, why: notRead, isOn: () => useApp.getState().canvas.tool === "Move top", run: () => pickTool(useApp.getState().canvas.tool === "Move top" ? "Select" : "Move top") },
  "Move ground": { icon: ArrowDownToLine, why: notRead, isOn: () => useApp.getState().canvas.tool === "Move ground", run: () => pickTool(useApp.getState().canvas.tool === "Move ground" ? "Select" : "Move ground") },
  "Classify points": { icon: Tags, why: notRead, run: openBeside("Classify points") },
  "Previous plant": { icon: ChevronLeft, keys: ["arrowleft"], run: plants(-1) },
  "Next plant": { icon: ChevronRight, keys: ["arrowright"], run: plants(1) },
  Import: { icon: FileInput, run: asks("Import") },
  Export: { icon: Download, why: ({ p, here }) => (here.page.startsWith("results") && firstStep(p) ? "No results yet" : null), run: ({ p, here, on }) => {
    const t = on?.kind === "export" ? p.exports.find((x) => x.id === on.id)?.of : on?.kind === "trait" ? ref("result", on.id) : on;
    const own = here.page === "results/evaluation" ? p.evaluations.find((x) => x.id === here.of)?.trait : ["results/trait", "home/trait"].includes(here.page) ? here.of : undefined;
    const trait = own ? index(p).trait.get(own) : undefined;
    if (trait) { ask("Export", [ref("result", trait.id)], [`year:${yearOfResult(p, trait, viewOf(p, here))}`]); return; }
    ask("Export", t && ["result", "plan"].includes(t.kind) ? [t] : here.page.startsWith("results/") && here.page !== "results/selections" ? [firstResult(p, here)] : []);
  } },
  Retry: { icon: RefreshCw, hidden: ({ p, here, on }) => !toRetry(p, on, here), run: ({ p, here, on }) => toRetry(p, on, here)?.() },
  Relink: { icon: FolderSearch, hidden: (at) => !movedOf(at.p, linkOf(at)), run: (at) => { const on = linkOf(at); if (on && index(at.p).dataset.get(on.id)?.moved) relink(at.p, on); else ask("Relink", on ? [on] : []); } },
  "Match plants": { icon: Locate, why: ({ p }) => (!p.captures.length ? "No images added" : !p.plants.length ? "No plants added" : null), run: asks("Match plants") },
  "Set plant": { icon: MapPin, why: ({ p, on }) => (imageToPlace(p, on) ? null : "Select an image first"), run: asks("Set plant") },
  "Set capture date": { icon: Calendar, hidden: ({ p }) => ![...p.notes.values()].some((n) => n.undated), run: asks("Set capture date") },
  "Set unit": { icon: RulerDimensionLine, hidden: ({ p, here, on }) => !ofInstitution(here, on) && p.references.every((r) => r.unit), run: asks("Set unit") },
  "Set coordinate system": { icon: Globe, hidden: (at) => !ofInstitution(at.here, at.on) && rastersHere(at).every((r) => r.map), run: asks("Set coordinate system") },
  "Set year start": { icon: CalendarRange, hidden: ({ p, here, on }) => !ofInstitution(here, on) && !!p.institution?.yearStarts, run: asks("Set year start") },
  "Set heights": { icon: Mountain, hidden: (at) => rastersHere(at).every((r) => r.above || r.kind === "Orthomosaic"), run: asks("Set heights") },
  Align: { icon: Move, hidden: ({ p, here }) => !p.rasters.some((r) => r.map && isHere(r, here.of)), why: ({ p, here }) => (p.rasters.some((r) => r.off > 0.5 && isHere(r, here.of)) ? null : "It matches the plant positions"), run: asks("Align") },
  "Replace file": { icon: FileUp, hidden: ({ p }) => ![...p.notes.values()].some((n) => n.unreadable), run: asks("Replace file") },
  "Add orchard": { icon: Trees, hidden: hasDatabase, run: asks("Add orchard") },
  "Add accession": { icon: Sprout, hidden: hasDatabase, why: ({ p }) => (p.orchards.length ? null : "No orchard yet"), run: asks("Add accession") },
  "Add crop": { icon: Leaf, hidden: hasDatabase, run: asks("Add crop") },
  "Add trait": { icon: ListPlus, hidden: hasDatabase, run: asks("Add trait") },
  "Propose plants": { icon: Radar, hidden: ({ p, here, on }) => index(p).orchard.get(on?.kind === "orchard" ? on.id : (here.of ?? ""))?.listed !== false, run: asks("Propose plants") },
  "Set status": { icon: HeartPulse, hidden: hasDatabase, why: ({ p }) => (p.plants.length ? null : "No plants added"), run: asks("Set status") },
  "Match orchard": { icon: Link, hidden: ({ p }) => noDatabase({ p } as At) || p.orchards.every((o) => o.found), run: asks("Match orchard") },
  "Select plants": { icon: Lasso, isOn: () => useApp.getState().picking, run: () => useApp.setState(({ picking }) => ({ picking: !picking })) },
  "Show in orchard": { icon: Map, why: needsThing, run: inField },
  Open: { icon: ArrowUpRight, keys: ["enter"], hidden: ({ p, here, on }) => { const to = on && pageOf(p, on); return !!to && to.page === here.page && to.of === here.of; }, why: needsThing, run: ({ p, on }) => { if (on) go(pageOf(p, on)); } },
  Keep: { icon: Star, tip: () => "Keep this plant for the next selection", why: needsPlants, run: asks("Keep") },
  Cross: { icon: Shuffle, tip: () => "Use this plant as a parent", why: needsPlants, run: asks("Cross") },
  Drop: { icon: CircleOff, tip: () => "Leave this plant out of the next selection", why: needsPlants, run: asks("Drop") },
  "Add column": { icon: Columns3, run: asks("Add column") },
  "Plan capture": { icon: CalendarPlus, why: ({ p }) => (!p.orchards.length ? "No orchard yet" : !p.traits.some((t) => t.kind !== "from the field" && t.kind !== "from other traits") ? "No trait is seen on images yet" : null), run: asks("Plan capture") },
  "Add subject": { icon: Shapes, run: asks("Add subject") },
  "Edit trait": { icon: Pencil, hidden: hasDatabase, run: asks("Edit trait") },
  "Edit method": { icon: ListTree, run: asks("Edit method") },
  Confirm: { icon: BadgeCheck, hidden: ({ p, here, on }) => { const t = index(p).trait.get(on?.id ?? here.of ?? ""); return !!t?.confirmed && !p.methods.some((m) => m.trait === t.id && m.state === "proposed"); }, why: ({ p, here, on }) => (index(p).trait.get(on?.id ?? here.of ?? "") ? null : "Nothing is selected"), run: ({ p, on, here }) => confirmTrait(p, on, here.of) },
  "Revoke confirmation": { icon: BadgeX, hidden: (at) => !trait(at)?.confirmed, run: ({ p, on, here }) => revokeTrait(p, on, here.of) },
  Label: { icon: PenTool, run: annotate },
  Review: { icon: ListChecks, why: ({ p, on }) => (on?.kind === "inference" ? (latestOf(p, index(p).inference.get(on.id) as Inference, 1).length ? null : "Its images are not found") : queueOf(p).length ? null : "Nothing to review"), run: review },
  "Build review queue": { icon: ListOrdered, hidden: noModels, why: ({ p }) => (p.models.length ? null : "No models yet"), tip: () => { const { program } = useApp.getState(); const m = queueModel(program); return m ? `lowest confidence of Model ${m.n} first` : null; }, run: ({ p }) => buildQueue(p) },
  "Request labels": { icon: UserPlus, why: ({ p }) => (p.captures.length ? null : "No images added"), run: asks("Request labels") },
  "Find similar": { icon: Images, why: ({ p, here }) => (alikeTo(p, here) ? null : "Select an image first"), run: ({ p, here }) => { const id = alikeTo(p, here); if (id) findSimilar(p, here.of ?? "", id); } },
  "New training run": { icon: Plus, hidden: noModels, why: ({ p }) => (p.traits.length ? null : "No trait yet"), run: ({ p, here, on }) => go({ page: "training/new", of: taught(p, index(p).model.get(on?.id ?? "")?.trait ?? index(p).run.get(on?.id ?? here.of ?? "")?.trait ?? p.sweeps.find((x) => x.id === (on?.id ?? here.of))?.trait ?? on?.id)?.id }) },
  "Make polygons": { icon: VectorSquare, hidden: ({ p, here }) => !boxedFor(p, here).length, tip: () => { const { program, here } = useApp.getState(); const n = boxedFor(program, here).reduce((k, x) => k + x.boxes, 0); return n ? `${n.toLocaleString("en-US")} ${n === 1 ? "box" : "boxes"}` : null; }, run: ({ p, here }) => { const s = here.page === "annotate/image" ? front()?.s.id : taught(p, here.of)?.subject; const f = front(); if (!s) return; if (here.page === "annotate/image" && f) makePolygons(s, { capture: f.c.id, images: [f.image.i] }); else makePolygons(s); } },
  "Use boxes": { icon: SquareDashed, hidden: ({ p, here }) => { const t = taught(p, here.of); return here.page !== "training/new" || !t?.subject || !isMixed(p, t.subject); }, tip: () => { const { program: p, here } = useApp.getState(); const t = taught(p, here.of); return t && measuresFromPolygon(p, t) ? `${t.name} is measured from the polygons` : null; }, run: ({ p, here }) => { const s = taught(p, here.of)?.subject; if (s) choose(s, "task", index(p).subject.get(s)?.points?.length ? "keypoints" : "detection"); } },
  "New sweep": { icon: Grid3x3, hidden: ({ p }) => !p.runs.length, run: asks("New sweep") },
  "Start training": { icon: Play, why: ({ p, here }) => { const s = taught(p, here.of)?.subject; return s ? cannotStart(p, s) : "No trait uses a model"; }, run: ({ p, here }) => { const s = taught(p, here.of)?.subject; if (s) startTraining(p, s); } },
  "All parameters": { icon: SlidersHorizontal, run: ({ here }) => turn({ at: here.at === "all" ? undefined : "all" }) },
  Reset: { icon: RotateCcw, hidden: ({ p, here }) => (here.page === "inference/new" ? !p.drafts.has(readKey(readerIn(p, here, viewOf(p, here))?.id ?? "")) : !p.drafts.has(taught(p, here.of)?.subject ?? "")), run: ({ p, here, on, beside }) => {
    if (here.page === "inference/new") { const m = readerIn(p, here, viewOf(p, here)); if (m) chooseAllRead(m.id); return; }
    const s = taught(p, here.of)?.subject; if (s) { if (beside && on) choose(s, on.id, null); else chooseAll(s); }
  } },
  Stop: { icon: SquareStop, hidden: ({ p, here, on, beside }) => (!beside && ["training/new", "training/run"].includes(here.page)) || (!here.panes.includes("agent") && !goingOn(p, [on?.id, here.of], here.page)), why: ({ p, here, on }) => (goingOn(p, [on?.id, here.of], here.page) || (here.panes.includes("agent") && isWorking(p, useApp.getState().chat)) ? null : "Nothing is running"), run: ({ p, here, on }) => { const x = goingOn(p, [on?.id, here.of], here.page); if (x && !(on?.kind === "chat")) { stopIt(p, x.id); if (here.page === "inference/runs") turn({ of: x.id }, true); } else stopAgent(); } },
  Resume: { icon: StepForward, hidden: ({ p, here, on }) => !heldUp(p, [on?.id, here.of], here.page), run: ({ p, here, on }) => { const x = heldUp(p, [on?.id, here.of], here.page); if (x) resume(p, x.id); } },
  Evaluate: { icon: Gauge, tip: () => MEANS.Evaluate ?? null, hidden: ({ p, here, on }) => { const m = methodNow(p, judgedTrait(p, [on?.id, here.of, here.at]) ?? ""); return !m || m.how === "people" || m.how === "field" || m.how === "traits"; }, why: ({ p, here, on }) => { const own = index(p).model.get(on?.id ?? "") ?? index(p).model.get(here.of ?? ""); const m = methodNow(p, judgedTrait(p, [on?.id, here.of, here.at]) ?? ""); return own && !own.record ? "It has no record, so it is view only" : own && !own.inUse ? "Use this model first" : m?.how === "model" && !m.model ? "No models yet" : null; }, run: asks("Evaluate") },
  "Analyze errors": { icon: CircleAlert, isOn: () => useApp.getState().here.page === "training/model" && useApp.getState().here.at === "errors", why: ({ p, here }) => (here.page !== "training/model" && !p.evaluations.length ? "Nothing is evaluated yet" : null), run: ({ p, here, on }) => analyze(p, [on?.id, here.of], here) },
  "Use this model": { icon: CircleCheckBig, hidden: ({ p }) => !p.models.length, why: ({ p, here, on }) => { const m = index(p).model.get(on?.id ?? "") ?? index(p).model.get(here.of ?? ""); return !m ? "Select a model first" : m.inUse ? "In use now" : !m.record ? "It has no record, so it is view only" : m.state !== "here" ? "File not found: it was moved or deleted" : null; }, run: ({ p, here, on }) => { const m = index(p).model.get(on?.id ?? "") ?? index(p).model.get(here.of ?? ""); if (m) putToUse(m.id); } },
  "Run inference": { icon: Scan, hidden: (at) => noModels(at) || (at.here.page === "annotate/image" && ratedNow(at.p)), why: ({ p, here }) => { if (!p.models.length) return say("Inference run/none"); if (here.page !== "inference/new") return null; const r = readingNow(p, here, viewOf(p, here)); return !r ? "Its model is not here" : !r.captures.length ? "No new images" : r.m.record ? null : "It has no record, so it is view only"; }, run: ({ p, here, on }) => { const r = here.page === "inference/new" ? readingNow(p, here, viewOf(p, here)) : null; if (r) startReading(p, r.m.id, r.captures.map((c) => c.id)); else go({ page: "inference/new", of: index(p).model.get(on?.id ?? "")?.id ?? index(p).inference.get(on?.id ?? "")?.model ?? (here.page === "training/model" ? here.of : here.page === "annotate/image" ? modelOfCanvas(p) : undefined) }); } },
  Compare: { icon: Columns2, why: (at) => (pairOf(at) ? null : "Nothing to compare it with"), run: (at) => open(pairOf(at) ?? undefined) },
  Swap: { icon: ArrowLeftRight, why: ({ p, here }) => (pairIn(p, here)[1] ? null : "Nothing to compare yet"), run: ({ p, here }) => { const [a, b] = pairIn(p, here).map(sideOf); turn({ of: b, at: a }); } },
  "Update results": { icon: RefreshCcwDot, tip: () => "Calculate the values again from new images", hidden: ({ p }) => !behind(p, null).length, why: ({ p, on, here }) => { const own = behind(p, on, here.of); const m = own.map((x) => unread(p, x)).find(Boolean); return !own.length ? "Nothing in it is out of date" : own.every((x) => unread(p, x)) ? `Model ${m?.n} has no predictions for it yet` : null; }, run: ({ p, on, here }) => updateResults(p, on, here.of) },
  Exclude: { icon: CircleSlash, tip: () => "Leave this value out of results", hidden: ({ p, on, here }) => isExcluded(p, on, here.of), why: ({ on }) => (on && ["plant", "picked", "image"].includes(on.kind) ? null : "Select a plant first"), run: ({ p, on, here }) => exclude(p, on, here.of) },
  Include: { icon: CirclePlus, hidden: ({ p, on, here }) => !isExcluded(p, on, here.of), run: ({ p, on, here }) => include(p, on, here.of) },
  Remove: { icon: Archive, hidden: ({ p, on }) => on?.kind === "orchard" && p.databases.length > 0 && !!index(p).orchard.get(on.id)?.found, why: needsThing, run: asks("Remove") },
  Restore: { icon: ArchiveRestore, hidden: ({ p, here, on }) => here.page !== "compare" && !canRestore(p, on) && !(here.page === "home/images" && takenOut(p).length), run: ({ p, here, on }) => { if (restored(p, on)) return; if (here.page === "home/images") allBack(); else ask("Restore"); } },
  "Name institution": { icon: Landmark, hidden: ({ p }) => !!p.institution, run: asks("Name institution") },
  Connect: { icon: Plug, hidden: ({ p }) => p.databases.length > 0 && p.app !== null, run: asks("Connect") },
  Disconnect: { icon: Unplug, hidden: ({ p }) => !p.databases.length && !p.app, run: ({ p, on }) => disconnect(p, on) },
  "Sign in": { icon: LogIn, hidden: ({ p }) => !p.app || p.app.signedIn, run: asks("Sign in") },
  Rename: { icon: TextCursorInput, why: needsThing, run: asks("Rename") },
  "Switch person": { icon: UserRound, hidden: ({ p }) => p.people.length < 1, run: () => document.getElementById("person")?.click() },
  "Show changes": { icon: GitCompare, hidden: ({ p, on, here }) => p.done.length < 2 || !on || !(hasChanges(p, on) || (here.page === "annotate/cloud" && !!cloudInHand(p, here, viewOf(p, here))?.redone)), run: changes },
  "Clear filter": { icon: FilterX, hidden: ({ here }) => !here.find && !here.filter.length && !here.carry, run: () => turn({ find: undefined, filter: [], carry: undefined }) },
  Filter: { icon: ListFilter, keys: ["/"], run: () => document.querySelector<HTMLInputElement>("[data-filter] input")?.focus() },
  "Save view": { icon: Bookmark, hidden: ({ p, here }) => viewOf(p, here).whole && here.page !== "views", run: ({ p, here, on }) => { if (viewOf(p, here).whole) openView("place"); else ask("Save view", on ? [on] : []); } },
  "Clear view": { icon: X, hidden: ({ p, here }) => viewOf(p, here).whole, run: () => turn(NO_VIEW) },
  "View only this": { icon: Focus, hidden: (at) => { const x = alone(at); return !x || Object.entries(x).every(([k, v]) => JSON.stringify(at.here[k as keyof Selected]) === JSON.stringify(v)); }, run: (at) => { const x = alone(at); if (x) turn(x); } },
  "View only these": { icon: Scan, hidden: ({ p, on, here }) => { const ids = on?.kind === "picked" ? plantsFor(p, on).map((x) => x.id) : []; return !ids.length || JSON.stringify(ids) === JSON.stringify(here.plants); }, run: ({ p, on }) => { if (on?.kind === "picked") turn({ plants: plantsFor(p, on).map((x) => x.id), crops: [], families: [], accessions: [] }); } },
  Approve: { icon: Check, hidden: ({ p, on }) => on?.kind !== "chat" && !proposed(on) && !p.agentPlans.some((a) => a.steps.some((s) => s.state === "next")), why: ({ p, on, here }) => (on?.kind === "chat" ? null : proposed(on) ? (useAnswered.getState()[answerKey(here.page, here.of, (on as Ref).id.slice(6))]?.approved ? "Approved" : null) : (stepNow(p, on, here.of) ?? { needs: "Approved" }).needs === "Approved" ? "Approved" : null), run: ({ p, on, here }) => { if (on?.kind === "chat") answer("Yes"); else if (proposed(on)) useAnswered.setState({ [answerKey(here.page, here.of, (on as Ref).id.slice(6))]: { approved: true } }); else approveStep(p, on, here.of); } },
  Return: { icon: CornerUpLeft, hidden: ({ p, on }) => on?.kind !== "chat" && !proposed(on) && !p.agentPlans.some((a) => a.steps.some((s) => s.state === "next")), run: ({ on }) => { if (on?.kind === "chat") answer("No"); else ask("Return", on ? [on] : []); } },
  "Edit step": { icon: Pencil, hidden: ({ p }) => !p.agentPlans.length, run: asks("Edit step") },
  "Add step": { icon: Plus, hidden: ({ p }) => !p.agentPlans.length, run: asks("Add step") },
  "Remove step": { icon: X, hidden: ({ p }) => !p.agentPlans.length, run: ({ p, on, here }) => removeStep(p, on, here.of) },
  "Stop plan": { icon: Ban, hidden: ({ p }) => !p.agentPlans.length, run: ({ here }) => cancelPlan(here.of) },
  "Add instruction": { icon: MessageSquarePlus, run: asks("Add instruction") },
  Agent: { icon: Bot, keys: ["ctrl+j"], run: () => pane("agent") },
  Notifications: { icon: Bell, run: () => pane("notifications") },
  Help: { icon: CircleHelp, keys: ["f1"], run: () => pane("help") },
  Search: { icon: Search, keys: ["ctrl+k"], run: () => turn({ search: "" }, true) },
  "Ask Agent": { icon: ArrowUp, why: ({ p, here }) => (!p.agentReady ? "Agent is not set up on this computer" : here.panes.includes("agent") && !useApp.getState().asking.trim() ? "Ask something first" : null), run: ({ here }) => { if (!here.panes.includes("agent")) { pane("agent"); return; } tell(useApp.getState().asking, Object.keys(COMMANDS) as CommandName[]); useApp.setState({ asking: "" }); } },
  "New chat": { icon: MessageSquare, run: newChat },
  "Earlier chats": { icon: History, hidden: ({ p }) => p.chats.length < 2, run: openBeside("Earlier chats") },
  "Set up": { icon: Settings, hidden: ({ p }) => p.agentReady, run: () => act("Set up Agent", null, () => ({ agentReady: true })) },
  "Report problem": { icon: MessageSquareWarning, run: asks("Report problem") },
  "Open folder": { icon: FolderOpen, run: asks("Open folder") },
  Dismiss: { icon: X, run: ({ on }) => on && pane(on.id) },
  Collapse: { icon: ChevronUp, run: ({ on }) => on && useApp.setState(({ folded }) => ({ folded: [...folded, on.id] })) },
  Expand: { icon: ChevronDown, run: ({ on }) => on && useApp.setState(({ folded }) => ({ folded: folded.filter((x) => x !== on.id) })) },
  "Reset window layout": { icon: LayoutPanelLeft, why: () => { const { heights, folded, wide } = useApp.getState(); return folded.length || Object.keys(heights).length || wide !== PANE ? null : "Nothing was moved"; }, run: () => useApp.setState({ heights: {}, folded: [], wide: PANE }) },
  Back: { icon: ArrowLeft, keys: ["alt+arrowleft"], hidden: () => useApp.getState().depth < 1, run: back },
} satisfies Record<string, Command>;

export type CommandName = keyof typeof COMMANDS;
/** Whether a name is the name of a command. */
export const isCommand = (name: string): name is CommandName => name in COMMANDS;

/** The shape the canvas labels in now. */
const shapeNow = (): string | undefined => front()?.shape;
/** Bring the item in hand near, with some of what is round it. */
function zoomTo(): void {
  const f = front();
  if (!f?.item) return;
  const [W, H] = sizeOfImage(f.p, f.image);
  const [x, y, w, h] = boundsOf(f.item.x.at);
  const share = Math.max(w / W, h / H, 0.03);
  const zoom = Math.max(1, Math.min(14, (share < 0.25 ? 0.32 : 0.9) / share));
  useApp.setState({ look: { fit: "all", zoom, x: (x + w / 2) / W, y: (y + h / 2) / H } });
}
/** The first image in view that states no scale, or the first that has one. */
function scaleless(p: Program, here: Here): string | undefined {
  const v = viewOf(p, here);
  const own = v.captures.filter((c) => p.traits.some((t) => t.kind === "size" && index(p).subject.get(t.subject ?? "")?.scene === c.scene));
  return [...p.notes].find(([id, n]) => ["none", "by agent"].includes(n.scale ?? "") && own.some((c) => c.id === whereOf(id)[0]))?.[0] ?? (own[0] && imageId(own[0].id, 0));
}
/** Open what a command asks beside its own button. */
function openBeside(name: string): () => void { return () => document.querySelector<HTMLElement>(`[data-command="${name}"][aria-haspopup]`)?.click(); }

/** Why a command cannot act now, or null when it can. */
export const whyNot = (name: CommandName, at: At): string | null => (COMMANDS[name] as Command).why?.(at) ?? null;
/** The commands a trait's method decides, and those each method shows, as the sheet's table of methods has them. */
const BY_METHOD: CommandName[] = ["Label", "Review", "Evaluate", "Plan capture", "New training run", "Run inference", "Auto-label"];
const METHOD_SHOWS: Record<Method["how"] | "none", CommandName[]> = {
  people: ["Label", "Review", "Plan capture"], model: BY_METHOD, points: ["Review", "Evaluate", "Plan capture"], traits: [], custom: ["Label", "Evaluate", "Plan capture"], field: [], none: [],
};
/** Whether a trait's method keeps a command off its pages. */
const offByMethod = (name: CommandName, { p, here }: At): boolean => {
  if (!BY_METHOD.includes(name) || !["home/trait", "results/trait"].includes(here.page)) return false;
  const t = index(p).trait.get(here.of ?? "");
  return !!t && !METHOD_SHOWS[methodNow(p, t.id)?.how ?? "none"].includes(name);
};
/** Whether a command is hidden where the window is, by the method of its trait or by its own rule. */
export const isHidden = (name: CommandName, at: At): boolean => offByMethod(name, at) || ((COMMANDS[name] as Command).hidden?.(at) ?? false);
/** Whether a command is there and can act on what it would be given. */
export const canAct = (name: CommandName, at: At): boolean => !isHidden(name, at) && !whyNot(name, at);
/** Where a command acts: on the thing it stands beside, or on the one the page has in hand. */
export const atNow = (on?: Ref | null, beside = !!on): At => { const { program: p, here, hand } = useApp.getState(); return { p, here, on: on ?? hand, beside }; };
