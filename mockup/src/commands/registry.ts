import {
  Archive, ArchiveRestore, ArrowDownToLine, ArrowLeft, ArrowLeftRight, ArrowUp, ArrowUpRight, ArrowUpToLine, BadgeCheck, BadgeX, Ban, Bell, Bot, Calendar, CalendarPlus, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleAlert,
  CircleCheck, CircleCheckBig, CircleHelp, CircleMinus, CircleOff, CirclePlus, CircleSlash, Columns2, Columns3, Combine, CornerUpLeft, Download, FileInput, FileSearch, FileUp, FilterX, Flag, FlagOff, FlagTriangleLeft, FlagTriangleRight, FolderCheck,
  FolderOpen, FolderPlus, FolderSearch, Gauge, GitCompare, Globe, Grid3x3, Hand, HeartPulse, History, Images, Lasso, Layers, LayoutPanelLeft, Leaf, Link, ListChecks, ListOrdered, ListPlus, ListTree, ListX, Locate, LogIn, type LucideIcon, Magnet, Map, MapPin,
  MessageSquare, MessageSquarePlus, MessageSquareWarning, Minus, Mountain, MousePointer2, Move, MoveHorizontal, MoveVertical, Palette, PanelRight, Pencil, PencilLine, Pentagon, PenTool, Play, Plug, Plus, Radar, Redo2, RefreshCcwDot, RefreshCw, RotateCcw, Ruler,
  RulerDimensionLine, Scan, ScanSearch, Scissors, Search, Settings, Shapes, Shuffle, SlidersHorizontal, Sparkles, Sprout, Square, SquareStop, Star, StepForward, Tags, TextCursorInput, Trash2, Trees, Undo2, Unplug, UserCheck, UserPlus, UserRound, X,
} from "lucide-react";

import type { Here, To } from "../app/here";
import { redo, undo } from "../app/act";
import { ask, back, go, pane, PANE, turn, useApp } from "../app/store";
import { imageAt, imageId, index, nameOf, offeredIn, pageOf, type Program, queueOf, ref, type Ref, resultOf, same, shapesOn, trainable, whereOf, yearsOf } from "../program";
import { cloudInHand, firstImage, measuredIn, pairIn, sideOf, subjectOn, taught, treeIn, viewOf } from "../states";

/** Every command, once: its name, its icon, its key, where it can never apply, and why it cannot act now. */

interface At { p: Program; here: Here; on: Ref | null }
export interface Command {
  icon: LucideIcon;
  keys?: string[];
  /** Whether it can never apply to this program or this thing. */
  hidden?: (at: At) => boolean;
  /** Why it cannot act, or null when it can. */
  why?: (at: At) => string | null;
  run?: (at: At) => void;
  /** What its tip adds to its name. */
  tip?: () => string | null;
}
const NOT_BUILT = "Not built yet";

const noDatabase = ({ p }: At) => !p.databases.length;
const hasDatabase = (at: At) => !noDatabase(at);
const noModels = ({ p }: At) => p.traits.length > 0 && !trainable(p).length;
const needsThing = ({ on }: At) => (on ? null : "Nothing is picked");
const open = (to: To | undefined) => to && go(to);
const lastStep = (): string | null => { const { past } = useApp.getState(); return past[past.length - 1]?.name ?? null; };
const images = ({ p, here }: At) => { const c = index(p).capture.get(whereOf(here.of ?? firstImage(p, viewOf(p, here)) ?? "")[0]); return { c, i: whereOf(here.of ?? firstImage(p, viewOf(p, here)) ?? "-0")[1] }; };
const step = (by: number) => (at: At) => { const { c, i } = images(at); if (c) turn({ of: imageId(c.id, (i + by + c.count) % c.count), at: undefined }); };
const oneImage = (at: At) => (images(at).c ? null : "No image is open");
/** The numbered items on the image in hand: its labels, then its proposals. */
function itemsOn({ p, here }: Pick<At, "p" | "here">) {
  const id = here.of ?? firstImage(p, viewOf(p, here));
  const [of, i] = whereOf(id ?? "-0");
  const c = index(p).capture.get(of);
  const image = c && imageAt(p, c, i);
  const s = image && subjectOn(p, image, here.subject);
  if (!c || !image || !s) return [];
  const { labels, proposals } = shapesOn(p, c, image, s);
  return [...labels, ...proposals.flatMap((x) => x.shapes)];
}
const item = (by: number) => (at: At) => { const n = itemsOn(at).length; if (n) turn({ at: String(((Number(at.here.at ?? 1) - 1 + by + n) % n) + 1) }, true); };
const flagged = (by: number) => ({ p, here }: At) => {
  const own = p.flags.filter((f) => f.image === here.of && !f.resolved).map((f) => f.item).sort((a, b) => a - b);
  const now = Number(here.at ?? 1);
  const next = by > 0 ? (own.find((x) => x > now) ?? own[0]) : ([...own].reverse().find((x) => x < now) ?? own[own.length - 1]);
  if (next) turn({ at: String(next) }, true);
};
const noFlag = ({ p, here }: At) => !p.flags.some((f) => f.image === (here.of ?? firstImage(p, viewOf(p, here))) && !f.resolved);
const noItems = (at: At) => (itemsOn(at).length ? null : "Nothing is drawn on this image");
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
  if (on.kind === "plant") { const x = index(p).plant.get(on.id); if (x) go({ page: "project/orchard", of: x.orchard, at: x.id }); return; }
  if (on.kind === "result" || on.kind === "trait") { const t = index(p).trait.get(on.id); const o = p.orchards.find((y) => y.crops.includes(t?.crop ?? "")); if (o) go({ page: "project/orchard", of: o.id, by: `trait:${on.id}` }); return; }
  const own = on.kind === "accession" ? index(p).plantsOf.get(on.id) : on.kind === "family" ? p.accessions.filter((a) => a.family === on.id).flatMap((a) => index(p).plantsOf.get(a.id) ?? []) : undefined;
  if (own?.[0]) go({ page: "project/orchard", of: own[0].orchard, by: on.kind, find: nameOf(p, on) });
  else if (on.kind === "orchard") go({ page: "project/orchard", of: on.id });
}
/** Two of one kind to lay beside each other: the thing in hand and the nearest other one. */
function pairOf({ p, here, on }: At): To | null {
  const years = (id: string) => yearsOf(p).filter((y) => resultOf(p, id, y).measured);
  const pair = (a: string, b: string): To => ({ page: "compare", of: a, at: b });
  const labeling = p.labelings.find((l) => l.id === on?.id && l.versions.length > 1) ?? (here.page === "annotate/labels" ? p.labelings.find((l) => l.versions.length > 1) : undefined);
  if (labeling) return pair(`labeling:${labeling.id}/1`, `labeling:${labeling.id}/${labeling.versions.length}`);
  const next = (kind: "run" | "model" | "inference", all: { id: string; subject?: string }[]): To | null => {
    const one = all.find((x) => x.id === on?.id) ?? all[0];
    const two = one && (all.find((x) => x !== one && x.subject === one.subject) ?? all.find((x) => x !== one));
    return one && two ? pair(`${kind}:${two.id}`, `${kind}:${one.id}`) : null;
  };
  if (here.page.startsWith("training/run")) return next("run", p.runs);
  if (here.page.startsWith("training")) return next("model", p.models.filter((m) => m.run));
  if (here.page.startsWith("inference")) return next("inference", p.inferences.map((x) => ({ id: x.id, subject: index(p).model.get(x.model)?.subject })));
  const named = on?.kind === "accession" ? index(p).accession.get(on.id) : undefined;
  if (named) { const other = named.like ?? p.accessions.find((x) => x.id !== named.id && x.family === named.family)?.id; return other ? pair(`accession:${named.id}`, `accession:${other}`) : null; }
  if (here.page === "project/orchards") return on?.kind === "orchard" && p.orchards.length > 1 ? pair(`orchard:${on.id}`, `orchard:${(p.orchards.find((o) => o.id !== on.id) ?? p.orchards[0]).id}`) : null;
  const t = p.traits.find((x) => x.id === on?.id || x.id === here.of || x.id === p.evaluations.find((e) => e.id === here.of)?.trait);
  if (here.page === "project/trait" && t) { const m = p.methods.filter((x) => x.trait === t.id); return m.length > 1 ? pair(`method:${m[0].id}`, `method:${m[m.length - 1].id}`) : null; }
  if (!t) return null;
  const ys = years(t.id);
  if (ys.length > 1) return pair(`result:${t.id}/${ys[ys.length - 2]}`, `result:${t.id}/${ys[ys.length - 1]}`);
  const here_ = p.orchards.filter((o) => o.crops.includes(t.crop) && ys.some((y) => resultOf(p, t.id, y).values.some((v) => v.n !== null && v.plant.orchard === o.id)));
  return here_.length > 1 ? pair(`result:${t.id}/${ys[0]}@${here_[0].id}`, `result:${t.id}/${ys[0]}@${here_[1].id}`) : null;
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
  const left = l && l.completed < l.images.length ? l.images[l.completed] : undefined;
  go({ page: "annotate/image", of: imageId(c.id, left ?? l?.images[0] ?? 0), subject: subject ?? undefined });
}
function review({ p, here, on }: At): void {
  const q = on?.kind === "proposals" ? offeredIn(p, on.id).images[0] : undefined;
  const w = queueOf(p).find((x) => (here.of ? x.image === here.of : true) && (here.find ? x.why === here.find : true));
  if (here.page === "annotate/queue" || q) go({ page: "annotate/image", of: q ?? w?.image, subject: w?.subject });
  else go({ page: "annotate/queue" });
}
function changes({ p, here, on }: At): void {
  if (on?.kind === "labeling") open(pairOf({ p, here, on }) ?? undefined);
  else go({ page: "project/history", find: on ? nameOf(p, on).split(",")[0] : undefined });
}
const notFound = ({ p, on }: At) => !on || (on.kind === "dataset" ? index(p).dataset.get(on.id)?.state === "here" : false);

export const COMMANDS = {
  Select: { icon: MousePointer2, keys: ["v"], run: () => useApp.setState({ tool: "Select" }) },
  Pan: { icon: Hand, keys: [" "], run: () => useApp.setState({ tool: "Pan" }) },
  Box: { icon: Square, keys: ["b"], hidden: ({ p, here }) => drawnAs(p, here) !== "box" },
  Polygon: { icon: Pentagon, keys: ["p"], hidden: ({ p, here }) => drawnAs(p, here) !== "polygon" },
  Point: { icon: MapPin, keys: ["o"], hidden: ({ p, here }) => drawnAs(p, here) !== "point" },
  Freehand: { icon: Pencil, hidden: ({ p, here }) => drawnAs(p, here) !== "polygon" },
  Snap: { icon: Magnet, hidden: ({ p, here }) => drawnAs(p, here) !== "polygon" },
  Cut: { icon: Scissors, hidden: ({ p, here }) => here.page !== "annotate/cloud" && drawnAs(p, here) !== "polygon" },
  "Add point": { icon: CirclePlus, hidden: ({ p, here }) => drawnAs(p, here) !== "polygon" },
  "Remove point": { icon: CircleMinus, hidden: ({ p, here }) => drawnAs(p, here) !== "polygon" },
  "Merge boxes": { icon: Combine, keys: ["m"], hidden: () => true },
  "Auto-annotate": { icon: Sparkles, hidden: ({ p }) => !p.subjects.length },
  Undo: { icon: Undo2, keys: ["ctrl+z"], tip: lastStep, why: ({ on }) => { const { past } = useApp.getState(); const at = past.findIndex((x) => x.of && on && same(x.of, on)); return !past.length ? "Nothing to undo" : on?.kind === "subject" && at >= 0 && at < past.length - 1 ? "Undo what was done after it first" : null; }, run: undo },
  Redo: { icon: Redo2, keys: ["ctrl+y"], tip: () => useApp.getState().ahead[0]?.name ?? null, why: () => (useApp.getState().ahead.length ? null : "Nothing to redo"), run: redo },
  "Fit Height": { icon: MoveVertical, keys: ["f"], why: oneImage, run: () => useApp.setState({ look: { fit: "height", zoom: 1, x: 0.5, y: 0.5 } }) },
  "Fit Width": { icon: MoveHorizontal, keys: ["w"], why: oneImage, run: () => useApp.setState({ look: { fit: "width", zoom: 1, x: 0.5, y: 0.5 } }) },
  "Zoom to item": { icon: ScanSearch, keys: ["z"], why: noItems, run: (at) => zoomTo(at) },
  "Previous image": { icon: ChevronLeft, keys: ["arrowleft"], why: oneImage, run: step(-1) },
  "Next image": { icon: ChevronRight, keys: ["arrowright"], why: oneImage, run: step(1) },
  "Previous item": { icon: ChevronUp, keys: ["arrowup"], why: noItems, run: item(-1) },
  "Next item": { icon: ChevronDown, keys: ["arrowdown"], why: noItems, run: item(1) },
  Complete: { icon: CircleCheck, keys: ["enter"] },
  Flag: { icon: Flag, keys: ["c"] },
  "Resolve flag": { icon: FlagOff, hidden: noFlag },
  "Previous flag": { icon: FlagTriangleLeft, hidden: noFlag, run: flagged(-1) },
  "Next flag": { icon: FlagTriangleRight, hidden: noFlag, run: flagged(1) },
  Accept: { icon: Check, keys: ["a"] },
  Edit: { icon: PencilLine, keys: ["e"] },
  Reject: { icon: X, keys: ["r"] },
  "Accept all": { icon: CheckCheck },
  "Use this": { icon: UserCheck, hidden: ({ p, here }) => !p.labelings.some((l) => l.second?.open && whereOf(here.of ?? "-0")[0] === l.capture && l.images.indexOf(whereOf(here.of ?? "-0")[1]) < l.second.open) },
  Delete: { icon: Trash2, keys: ["delete"], why: (at) => noItems(at) },
  "Add layer": { icon: Layers },
  "Remove layer": { icon: Minus },
  "Change color": { icon: Palette },
  "Set scale": { icon: Ruler, keys: ["s"], hidden: ({ p }) => !p.traits.some((t) => t.kind === "size") },
  "Move top": { icon: ArrowUpToLine },
  "Move ground": { icon: ArrowDownToLine },
  "Classify points": { icon: Tags },
  "Previous plant": { icon: ChevronLeft, keys: ["arrowleft"], run: plants(-1) },
  "Next plant": { icon: ChevronRight, keys: ["arrowright"], run: plants(1) },
  Import: { icon: FileInput },
  Export: { icon: Download, why: ({ p, here }) => (here.page.startsWith("results") && !p.methods.length ? "No result yet" : null), run: ({ p, here, on }) => { const t = on?.kind === "export" ? p.exports.find((x) => x.id === on.id)?.of : on?.kind === "trait" ? ref("result", on.id) : on; ask("Export", t && ["result", "plan"].includes(t.kind) ? [t] : here.page.startsWith("results/") && here.page !== "results/selections" ? [firstResult(p, here)] : []); } },
  Retry: { icon: RefreshCw, hidden: ({ p }) => p.databases.every((d) => d.answers) && p.datasets.every((d) => d.state !== "no drive") && p.projects.every((x) => x.state !== "no drive") },
  "Find folder": { icon: FolderSearch, hidden: notFound },
  "Find file": { icon: FileSearch, hidden: ({ on }) => !on },
  Relink: { icon: FolderCheck, hidden: ({ p, on }) => !on || index(p).dataset.get(on.id)?.state !== "moved" },
  "Match plants": { icon: Locate, why: ({ p }) => (p.captures.length ? null : "No images added") },
  "Set plant": { icon: MapPin, why: needsThing },
  "Set capture date": { icon: Calendar, hidden: ({ p }) => ![...p.notes.values()].some((n) => n.undated) },
  "Set unit": { icon: RulerDimensionLine, hidden: ({ p }) => p.references.every((r) => r.unit) },
  "Set map system": { icon: Globe, hidden: ({ p }) => p.rasters.every((r) => r.map === p.orchards[0]?.map) },
  "Set heights": { icon: Mountain, hidden: ({ p }) => p.rasters.every((r) => r.above || r.kind === "Orthomosaic") },
  Align: { icon: Move, hidden: ({ p, here }) => !p.rasters.some((r) => r.map && (r.orchard === here.of || r.id === here.of)), why: ({ p, here }) => (p.rasters.some((r) => r.off > 0.5 && (r.orchard === here.of || r.id === here.of)) ? null : "It lies on the plants") },
  "Replace file": { icon: FileUp, hidden: ({ p }) => ![...p.notes.values()].some((n) => n.unreadable) },
  "Add orchard": { icon: Trees, hidden: hasDatabase },
  "Add accession": { icon: Sprout, hidden: hasDatabase, why: ({ p }) => (p.orchards.length ? null : "No orchard yet") },
  "Add crop": { icon: Leaf, hidden: hasDatabase },
  "Add trait": { icon: ListPlus, hidden: hasDatabase },
  "Find plants": { icon: Radar, hidden: ({ p, here }) => index(p).orchard.get(here.of ?? "")?.listed !== false },
  "Set status": { icon: HeartPulse, hidden: hasDatabase, why: ({ p }) => (p.plants.length ? null : "No plants added") },
  "Match orchard": { icon: Link, hidden: ({ p }) => noDatabase({ p } as At) || p.orchards.every((o) => o.found) },
  "Pick plants": { icon: Lasso },
  "Show in field": { icon: Map, why: needsThing, run: inField },
  Open: { icon: ArrowUpRight, keys: ["enter"], hidden: ({ p, here, on }) => { const to = on && pageOf(p, on); return !!to && to.page === here.page && to.of === here.of; }, why: (at) => needsThing(at) ?? (at.on?.kind === "project" && at.on.id !== at.p.open ? NOT_BUILT : null), run: ({ p, on }) => on && go(pageOf(p, on)) },
  Keep: { icon: Star, why: needsThing },
  Cross: { icon: Shuffle, why: needsThing },
  Drop: { icon: CircleOff, why: needsThing },
  "Add column": { icon: Columns3 },
  "Plan capture": { icon: CalendarPlus, why: ({ p, here }) => (!p.orchards.length ? "No orchard yet" : here.page === "project/capture" ? NOT_BUILT : null), run: () => go({ page: "project/capture" }) },
  "New subject": { icon: Shapes },
  "Edit trait": { icon: Pencil, hidden: hasDatabase },
  "Edit method": { icon: ListTree },
  Confirm: { icon: BadgeCheck, why: ({ p, here, on }) => { const t = index(p).trait.get(on?.id ?? here.of ?? ""); return t ? (t.confirmed && !p.methods.some((m) => m.trait === t.id && m.state === "proposed") ? "Already confirmed" : null) : "Nothing is picked"; } },
  "Revoke confirmation": { icon: BadgeX, hidden: ({ p, here }) => !index(p).trait.get(here.of ?? "")?.confirmed },
  Annotate: { icon: PenTool, run: annotate },
  Review: { icon: ListChecks, why: ({ p }) => (queueOf(p).length ? null : "Nothing to review"), run: review },
  "Build review queue": { icon: ListOrdered, hidden: noModels, why: ({ p }) => (p.models.length ? null : "No model yet. New training run makes one.") },
  "Request labels": { icon: UserPlus, why: ({ p }) => (p.captures.length ? null : "No images added") },
  "Find similar": { icon: Images },
  "New training run": { icon: Plus, hidden: noModels, why: ({ p }) => (p.traits.length ? null : "No trait yet"), run: ({ p, here, on }) => go({ page: "training/new", of: taught(p, index(p).model.get(on?.id ?? "")?.trait ?? index(p).run.get(on?.id ?? here.of ?? "")?.trait ?? on?.id)?.id }) },
  "New sweep": { icon: Grid3x3, hidden: ({ p }) => !p.runs.length },
  "Start training": { icon: Play, why: ({ p, here }) => { const t = taught(p, here.of); return t && p.labelings.filter((l) => l.subject === t.subject).reduce((n, l) => n + l.completed, 0) < 30 ? "Too few labeled images to split" : null; } },
  "All parameters": { icon: SlidersHorizontal, run: ({ here }) => turn({ at: here.at === "all" ? undefined : "all" }) },
  Reset: { icon: RotateCcw },
  Stop: { icon: SquareStop, hidden: ({ p, here }) => !here.panes.includes("agent") && !p.runs.some((r) => r.state === "running" || r.state === "stopping") && !p.inferences.some((x) => x.state === "running"), why: ({ p }) => (p.runs.some((r) => r.state === "stopping") && !p.runs.some((r) => r.state === "running") ? "It is stopping" : null) },
  Resume: { icon: StepForward, hidden: ({ p }) => !p.runs.some((r) => r.state === "interrupted") && !p.inferences.some((x) => x.state === "interrupted") },
  Clear: { icon: ListX, hidden: ({ p }) => !p.runs.some((r) => r.state === "failed") },
  Evaluate: { icon: Gauge, hidden: ({ p, here, on }) => { const m = p.methods.find((x) => x.trait === (on?.id ?? here.of) && x.state === "in use"); return m ? m.how === "people" || m.how === "field" : false; } },
  "Analyze errors": { icon: CircleAlert, why: ({ p, here }) => (!p.evaluations.length ? "Nothing is evaluated yet" : here.page === "training/model" ? NOT_BUILT : null), run: ({ p, here, on }) => { const e = p.evaluations.find((x) => x.id === (on?.id ?? here.of)); const m = e && index(p).method.get(e.method)?.model; go(m ? { page: "training/model", of: m } : { page: "training/model", of: on?.kind === "model" ? on.id : here.of }); } },
  "Use this model": { icon: CircleCheckBig, hidden: ({ p }) => !p.models.length, why: ({ p, here, on }) => { const m = index(p).model.get(on?.id ?? here.of ?? ""); return !m ? "No model is picked" : m.inUse ? "Already in use" : !m.record ? "It has no record" : null; } },
  "Run inference": { icon: Scan, hidden: noModels, why: ({ p, here }) => (!p.models.length ? "No model yet. New training run makes one." : here.page === "inference/new" ? NOT_BUILT : null), run: ({ p, on }) => go({ page: "inference/new", of: index(p).model.get(on?.id ?? "")?.id ?? index(p).inference.get(on?.id ?? "")?.model }) },
  Compare: { icon: Columns2, why: (at) => (pairOf(at) ? null : "There is no other one to compare with"), run: (at) => open(pairOf(at) ?? undefined) },
  Swap: { icon: ArrowLeftRight, why: ({ p, here }) => (pairIn(p, here)[1] ? null : "Nothing to compare yet"), run: ({ p, here }) => { const [a, b] = pairIn(p, here).map(sideOf); turn({ of: b, at: a }); } },
  "Update results": { icon: RefreshCcwDot, hidden: ({ p }) => !p.evaluations.some((e) => e.stale) },
  Exclude: { icon: CircleSlash, why: needsThing },
  Include: { icon: CirclePlus, hidden: ({ p }) => !p.excluded.size },
  Remove: { icon: Archive, why: needsThing },
  Restore: { icon: ArchiveRestore, hidden: ({ p, here }) => here.page !== "compare" && !p.projects.some((x) => x.state === "archived") && ![...p.notes.values()].some((n) => n.removed) },
  "New project": { icon: FolderPlus },
  Connect: { icon: Plug, hidden: ({ p }) => p.databases.length > 0 && p.app !== null },
  Disconnect: { icon: Unplug, hidden: ({ p }) => !p.databases.length && !p.app },
  "Sign in": { icon: LogIn, hidden: ({ p }) => !p.app || p.app.signedIn },
  Rename: { icon: TextCursorInput },
  "Switch person": { icon: UserRound, hidden: ({ p }) => p.people.length < 1, run: () => document.getElementById("person")?.click() },
  "Show changes": { icon: GitCompare, hidden: ({ p }) => p.done.length < 2, why: ({ here }) => (here.page === "project/history" ? NOT_BUILT : null), run: changes },
  "Clear filter": { icon: FilterX, hidden: ({ here }) => !here.find, run: () => turn({ find: undefined }) },
  Approve: { icon: Check, hidden: ({ p }) => !p.agentPlans.some((a) => a.steps.some((s) => s.state === "next")) },
  Return: { icon: CornerUpLeft, hidden: ({ p }) => !p.agentPlans.some((a) => a.steps.some((s) => s.state === "next")) },
  "Edit step": { icon: Pencil, hidden: ({ p }) => !p.agentPlans.length },
  "Add step": { icon: Plus, hidden: ({ p }) => !p.agentPlans.length },
  "Remove step": { icon: X, hidden: ({ p }) => !p.agentPlans.length },
  "Cancel plan": { icon: Ban, hidden: ({ p }) => !p.agentPlans.length },
  "Add instruction": { icon: MessageSquarePlus },
  "TCIP Agent": { icon: Bot, keys: ["ctrl+j"], run: () => pane("agent") },
  Notifications: { icon: Bell, run: () => pane("notifications") },
  Help: { icon: CircleHelp, keys: ["f1"], run: () => pane("help") },
  Search: { icon: Search, keys: ["ctrl+k"], run: () => useApp.setState({ searching: true }) },
  "Ask TCIP Agent": { icon: ArrowUp, why: ({ p, here }) => (!p.agentReady ? "TCIP Agent is not set up on this computer" : here.panes.includes("agent") ? NOT_BUILT : null), run: () => pane("agent") },
  "New chat": { icon: MessageSquare },
  "Earlier chats": { icon: History, hidden: ({ p }) => p.chats.length < 2 },
  "Set up": { icon: Settings, hidden: ({ p }) => p.agentReady },
  "Report issue": { icon: MessageSquareWarning },
  "Open folder": { icon: FolderOpen },
  Dismiss: { icon: X, run: ({ on }) => on && pane(on.id) },
  Dock: { icon: PanelRight, hidden: ({ here }) => here.layout === "A" },
  Collapse: { icon: ChevronUp, run: ({ on }) => on && useApp.setState(({ folded }) => ({ folded: [...folded, on.id] })) },
  Expand: { icon: ChevronDown, run: ({ on }) => on && useApp.setState(({ folded }) => ({ folded: folded.filter((x) => x !== on.id) })) },
  "Reset window layout": { icon: LayoutPanelLeft, why: () => { const { heights, folded, wide } = useApp.getState(); return folded.length || Object.keys(heights).length || wide !== PANE ? null : "Nothing was moved"; }, run: () => useApp.setState({ heights: {}, folded: [], wide: PANE }) },
  Back: { icon: ArrowLeft, keys: ["alt+arrowleft"], hidden: () => useApp.getState().depth < 1, run: back },
} satisfies Record<string, Command>;

export type CommandName = keyof typeof COMMANDS;
export const isCommand = (name: string): name is CommandName => name in COMMANDS;

function drawnAs(p: Program, here: Here): string | undefined {
  const [of, i] = whereOf(here.of ?? firstImage(p, viewOf(p, here)) ?? "-0");
  const c = index(p).capture.get(of);
  return c ? subjectOn(p, imageAt(p, c, i), here.subject)?.drawn : undefined;
}
/** Fill the well with the item in hand. */
function zoomTo(at: At): void {
  const x = itemsOn(at)[Number(at.here.at ?? 1) - 1];
  const { c } = images(at);
  const [w, h] = index(at.p).camera.get(c?.camera ?? "")?.size ?? [1, 1];
  const points = x?.at.polygon ?? (x?.at.box ? [[x.at.box[0] + x.at.box[2] / 2, x.at.box[1] + x.at.box[3] / 2]] : x?.at.point ? [x.at.point] : []);
  if (!points.length) return;
  const mid = [0, 1].map((k) => points.reduce((n, q) => n + q[k], 0) / points.length);
  useApp.setState({ look: { fit: "all", zoom: 5, x: mid[0] / w, y: mid[1] / h } });
}

/** Why a command cannot act now, or null when it can. One that does nothing yet says so. */
export const whyNot = (name: CommandName, at: At): string | null => { const c: Command = COMMANDS[name]; return c.why?.(at) ?? (c.run ? null : NOT_BUILT); };
export const isHidden = (name: CommandName, at: At): boolean => (COMMANDS[name] as Command).hidden?.(at) ?? false;
/** Where a command acts: on the thing it stands beside, or on the one the page has in hand. */
export const atNow = (on?: Ref | null): At => { const { program: p, here, hand } = useApp.getState(); return { p, here, on: on ?? hand }; };
