import type { Day } from "./dates";
import type { Season } from "./names";

/** Everything a breeding program holds, as the made-up programs keep it in memory. A count, a state
 *  and what is out of date are worked out from these and never stored beside them. */

export type ProgramId = "first" | "empty" | "small" | "large" | "trouble";

export type Kind =
  | "institution" | "view" | "database" | "app" | "crop" | "farm" | "orchard" | "block" | "plant" | "accession" | "family" | "person"
  | "dataset" | "capture" | "flight" | "camera" | "image" | "raster" | "sample" | "plan"
  | "subject" | "trait" | "method" | "label" | "labeling" | "proposals" | "run" | "sweep" | "model" | "inference"
  | "evaluation" | "reference" | "result" | "export" | "selection" | "agentplan" | "instruction" | "chat"
  | "file" | "report" | "flag" | "page" | "picked" | "removed" | "command";

/** A thing of the program, named by its kind and its id. */
export interface Ref { kind: Kind; id: string }
/** A reference to a thing of a kind. */
export const ref = (kind: Kind, id: string): Ref => ({ kind, id });

/** Who did something, and when. */
export interface Act { by: string; on: Day }
/** Something that is not what it was. */
export interface Was { from: string; on: Day }

export interface Person { id: string; name: string; team: string; maySend: boolean }

/** The institution the install holds, the root of the place ladder: its name, the drive its data is kept on, and what a person set of it: the month and day a year starts, the units, the coordinate system and the day of the last copy of its data. */
export interface Institution { name: string; place: string; yearStarts?: string; units?: "metric"; map?: string; copied?: Day }

export interface Database {
  id: string; name: string; system: string; address: string; crops: string[]; read: Day; answers: boolean;
  /** The traits it holds that no one measures here, by crop. */
  unused: { name: string; crop: string }[];
  /** Plants that changed there since it was last read, and what about them. */
  changes: { plant: string; what: string }[];
}
export interface FieldApp { name: string; system: string; address: string; signedIn: boolean; read: Day; waiting: number }

export interface Crop { id: string; name: string; database: string | null; inApp: boolean; found: boolean }
/** A group of orchards in one geographic location. */
export interface Farm { id: string; name: string }
/** What is selected on each level of the three ladders of what is in view, place, plants and time. Nothing selected on a ladder is all of it. */
export interface Selected { farms: string[]; orchards: string[]; /** Blocks as `orchard/n`. */ blocks: string[]; crops: string[]; families: string[]; accessions: string[]; plants: string[]; years: number[]; dates: string[] }
/** What is selected on every level: nothing, so everything is in view. */
export const NO_VIEW: Selected = { farms: [], orchards: [], blocks: [], crops: [], families: [], accessions: [], plants: [], years: [], dates: [] };
/** A view kept under a name, to put in view again in one click, with who saved it and when. */
export interface SavedView { id: string; name: string; selected: Selected; by: string; on: Day }
export interface Orchard {
  id: string; name: string; /** The farm it lies on. */ farm: string; crops: string[]; rows: number; perRow: number;
  /** Meters between plants in a row, and between rows. */
  apart: [number, number];
  blocks: number; planted: number; trials: { name: string; year: number }[];
  placed: boolean; listed: boolean; found: boolean; map: string; changed?: Day;
}
export interface Family { id: string; seed: string; pollen: string | null; changed?: Was }
export interface Accession { id: string; name: string; crop: string; family: string | null; renamed?: Was; like?: string }
export interface Plant {
  id: string; orchard: string; plot: number; row: number; col: number; block: number; crop: string;
  accession: string | null; nth: number; of: number;
  state: "alive" | "dead" | "replaced"; since?: Day; next?: string; setBy?: Act; gone?: boolean;
  found?: { on: Day; reviewed: boolean };
}

export type Scene = "branch" | "stems" | "nuts" | "tree" | "fruit" | "row" | "cluster" | "leaf" | "aerial" | "mosaic";
export type From = "hand" | "golf cart" | "drone" | "lab";
export interface Camera { id: string; name: string; size: [number, number]; known: boolean }
export interface Dataset {
  id: string; name: string; folder: string; place: string; crops: string[]; read: Day;
  state: "here" | "no drive" | "gone" | "moved" | "another" | "unreadable";
  why?: string; moved?: string; changed?: { files: number; on: Day };
}
/** The images one camera took in one orchard on one day. Its images are rows made from it on demand. */
export interface Capture {
  id: string; dataset: string; orchard: string; day: Day; camera: string; from: From; scene: Scene;
  /** The plants in the order they were photographed; an image shows the next `each` of them, `sides` times. */
  plants: string[]; each: number; sides: number; count: number;
  flight?: string; by: string;
  match: "file name" | "field app" | "position" | "table" | null;
  /** For files named by their plots: the plant of each image as it stood in the field that day, whether or not the program has it. */
  taken?: Plant[];
  /** For an orthomosaic, whose images are its areas: the plants in each. */
  within?: string[][];
  added?: { images: number; on: Day };
}
export interface Flight { id: string; dataset: string; day: Day; n: number; orchards: string[]; camera: string; outside: string[] }
export interface Raster {
  id: string; kind: "Orthomosaic" | "Canopy height model" | "Surface model" | "Ground model" | "Point cloud";
  flight: string; orchard: string; day: Day; cm: number; map: string | null; above: "ground" | "sea level" | null;
  off: number; here: boolean; redone?: Day; gaps: string[];
  /** Whether the heights read off it wait for a person. */
  waits?: boolean;
}
export interface Sample { id: string; n: number; plant: string | null; accession: string | null; orchard: string; collected: Day; capture: string; i: number }

/** What is true of one image and not of the rest of its capture. */
export interface ImageNote {
  unreadable?: string; blurred?: boolean; undated?: boolean; day?: Day; unmatched?: "never" | "none near"; removed?: Act & { why: string };
  scale?: "none" | "by agent" | "changed"; plant?: { id: string; by?: string; app?: number; better?: string };
  changed?: Day; labels?: "not loaded" | "not saved"; areas?: boolean; unseen?: string;
  /** Pixels to a millimeter, where a person drew the scale, and where one plant's ground ends and the next one's begins, as shares of the width. */
  perMm?: number; cuts?: number[];
}
export interface Image {
  id: string; capture: string; i: number; name: string; plants: string[]; /** The plants its place in the capture says, whatever it is matched to. */ shows: string[]; sample: string | null; note: ImageNote; photo: Photo | null;
}
/** One of the twelve photographs, with the labels drawn on it. */
export interface Photo { url: string; small: string; size: [number, number]; scene: Scene; shapes: { subject: string; value: string | null; box?: [number, number, number, number]; polygon?: Point[] }[] }

export type Point = [number, number];
export interface Value { id: string; name: string; key: string; color: string; renamed?: Was }
/** The shape of a label. */
export type Drawn = "box" | "polygon" | "point" | "whole image";
/** What a model was taught to do. It is the training run's, and its model keeps it. */
export type Task = "detection" | "segmentation" | "keypoints" | "classification" | "ordinal" | "regression";
/** What gets labeled. It has no shape of its own: `lies` is only how its things are laid out on a picture drawn by code. */
export interface Subject { id: string; name: string; crop: string; lies: Drawn; values: Value[]; scene: Scene; color: string; season?: Season; /** The keypoints of an item, in the order they are marked. */ points?: string[] }

export type TraitKind =
  | "date" | "percent" | "size" | "count" | "rating" | "category" | "presence" | "height or volume"
  | "from other traits" | "from the field" | "number";
export type How = "people" | "model" | "points" | "traits" | "custom" | "field";
export interface Trait {
  id: string; name: string; crop: string; kind: TraitKind; means: string; subject: string | null;
  unit: string; value: string | null; level: number; allowed: number; of: string[];
  /** The least and the most a number can be, where it is a score. */
  range?: [number, number];
  mean: number; between: number; within: number;
  confirmed: Act | null; revoked?: Day; redefined?: Was; missing?: string; small?: boolean;
  inDatabase: boolean; imageVersion: boolean; repeats: boolean; examples: boolean;
}
export interface Method {
  id: string; trait: string; version: number; how: How; /** The shape it asks labels to have, where it looks at images. */ shape: Drawn | null; steps: string[]; model: string | null; made: Act;
  state: "in use" | "earlier" | "proposed"; why: string; threshold: number | null;
}

/** Which images of a capture are labeled with a subject, and by whom. */
export interface Labeling {
  id: string; subject: string; capture: string; /** The shape its labels were given in. One drawn since says its own. */ shape: Drawn; images: number[]; completed: number; by: string; on: Day;
  /** The images the agent labeled that still hold a label nobody has reviewed. */
  byAgent: number[]; second?: { by: string; images: number; differ: number; open: number; said?: Record<number, string>; drew?: Record<number, Shape[]> }; versions: Version[];
  seconds: number; strange: number; changedSince?: number[];
  /** Who was asked to label some of the images by themselves, how many, and what they gave or drew so far, with the images they say are done. */
  asked?: Act & { images: number; said?: Record<number, string>; drew?: Record<number, Shape[]>; done?: number[] };
}
/** A version of a labeling. `was` holds what people had changed before it, for one made here. */
export interface Version { n: number; by: string; on: Day; changed: number; was?: [string, Edited | undefined][] }
/** Shapes the agent offers on some images of a capture. Fresh ones are of what no label covers yet. */
export interface Proposals { id: string; subject: string; capture: string; images: number[]; by: string; on: Day; removed?: Act; fresh?: boolean; /** A polygon proposed inside each box, to take its place in the same label. */ inBoxes?: boolean }

/** One keypoint of an item: where it is, or nowhere where it lies outside the image, and whether it is occluded. */
export interface Keypoint { name: string; at: Point | null; occluded?: boolean }

export interface Shape {
  id: string; subject: string; value: string | null; at: { box?: [number, number, number, number]; polygon?: Point[]; point?: Point; points?: Keypoint[] };
  layer: string; by: string; on: Day; sure: number | null;
  review: Ruling | null; edited?: Act;
  /** The plant it was said to be of, where its place says another. */
  plant?: string;
  /** The label whose box a proposed polygon takes the place of. */
  replaces?: string;
}

export type Side = "Training" | "Validation" | "Holdout";
/** Where a run comes to: its best epoch, and the score it has then. */
export interface Peak { best: number; score: number }
export interface Run {
  id: string; n: number; subject: string; trait: string; task: Task; by: string; on: Day; minutes: number;
  state: "running" | "stopping" | "completed" | "canceled" | "stopped early" | "failed" | "interrupted";
  stopped?: string; why?: string; epoch: number; epochs: number; best: number; score: number; curve: number[];
  /** What it will come to, which nobody sees. */
  to: Peak;
  /** What it learned from, how many completed images each held then, and what was chosen otherwise than suggested, by the choice. */
  labelings: string[]; took: number[]; chose: Record<string, string>; /** Images it skipped since they still held boxes, for a segmentation run. */ skipped?: string[];
  model: string | null; sweep: string | null;
  changed?: number; moved?: string[]; cleared?: boolean;
}
export interface Sweep { id: string; n: number; subject: string; trait: string; over: string; unit: string; by: string; on: Day; of: number; trials: { value: number; score: number }[]; /** The values still to try. */ left?: number[] }
export interface Model {
  id: string; n: number; trait: string; subject: string; task: Task; run: string | null; architecture: string; on: Day; by: string;
  from: string | null; record: boolean; inUse: boolean; state: "here" | "gone" | "changed"; score: number; size: number;
  /** The confidence that did best on the validation images, for one that finds shapes. */
  threshold: number | null;
}
export interface Inference {
  id: string; model: string; trait: string; captures: string[]; by: string; on: Day;
  /** How many images of a capture it left out, as they had been read before. */
  skip?: Record<string, number>;
  done: number; of: number; state: "completed" | "running" | "interrupted" | "paused"; added: number;
}
export interface Evaluation {
  id: string; trait: string; method: string; on: Day; by: string; orchards: string[]; year: number; against: string;
  plants: { plant: string; value: number; truth: number }[]; need: number; needPlants: number; gone?: boolean;
}
export interface Reference {
  id: string; name: string; trait: string; on: Day; by: string; unit: string | null; source: "field app" | "table" | "tray";
  rows: { plant: string; value: number }[]; unmatched: string[]; changed?: { rows: number; on: Day };
}
export interface Export {
  id: string; name: string; of: Ref; on: Day; by: string; to: "file" | "field app" | "upload table" | "plant database"; rows: number;
  /** The years and orchards its values are of. */
  years: number[]; orchards: string[];
  state: "saved" | "awaiting" | "accepted" | "returned" | "gone"; accepted?: Day; why?: string; changed?: string[];
}
export interface Selection { id: string; plant: string; mark: "Keep" | "Cross" | "Drop"; /** The trait it was marked on. */ trait: string; why: string; by: string; on: Day; moved?: boolean }
/** A visit to come. A program holds them by day, the next one first. */
export interface CapturePlan {
  id: string; orchard: string; day: Day; traits: string[]; plants: number; sides: number; far: number; from: From; by: string; on: Day; sent?: Day; stale?: boolean;
}
export interface Step { id: string; name: string; needs: string; state: "done" | "now" | "next" | "skipped" | "paused"; why?: string; on?: Ref }
export interface AgentPlan { id: string; name: string; on: Day; steps: Step[]; edited?: string; chat: string }
export interface Instruction { id: string; text: string; by: string; on: Day; edited?: Act; against?: string }
export interface Message { from: "person" | "agent"; text: (string | Ref)[]; /** Words the agent offers to put into an instruction. */ offer?: string }
export interface Chat { id: string; name: string; on: Day; messages: Message[]; working?: boolean; waits?: string }
export interface InstitutionFile { id: string; name: string; folder: string; kind: "table" | "text" | "picture" | "other"; size: number; on: Day; edited?: Day; here: boolean; by: string; of?: Ref }
export interface IssueReport { id: string; on: Day; text: string; by: string; saved?: Day }
/** What was taken out of the program and can be put back: its parts, each with the list it stood in and where. */
export interface Removed { id: string; of: Ref; name: string; by: string; on: Day; why: string; parts: { list: string; at: number; item: unknown }[] }
/** A question left on a shape, or on the whole image. */
export interface Flag { id: string; image: string; subject: string; shape: string | null; text: string; by: string; on: Day; resolved?: Act }
export interface Event { id: string; on: Day; text: (string | Ref)[]; isNew: boolean }
/** The height of a plant in a year as a person left it: where its top and the ground are, in meters above the ground model. */
export interface Height {
  top: number; ground: number; by: string; on: Day; rejected?: boolean;
  /** A line seen from above, in meters from the trunk, beyond which nothing is of this plant, and the points said to be of another kind. */
  cut?: [Point, Point]; marks?: CloudMark[];
}
/** Points said to be of a kind: those in a box of the slice or of the view from above, in meters from the trunk. */
export interface CloudMark { kind: number; from: "slice" | "above"; box: [number, number, number, number] }
/** Something a person or the agent did. Small ones of a kind that follow each other share `joins` and are one line, of `n`. */
export interface Deed { id: string; on: Day; by: string; what: string; of: Ref | null; joins?: string; n?: number }
export interface Ruling { what: "Accepted" | "Rejected"; by: string; on: Day }
/** What people changed of one subject on one image: its labels as they now are, what they ruled of proposals and predictions, and the value of the whole image. */
export interface Edited { labels?: Shape[]; ruled?: Record<string, Ruling>; whole?: string | null }
export interface System { gpu: string | null; memory: number; used: number; disk: number; diskLeft: number }

/** The version of a method a result rests on, and how many images of each capture its model had read. */
export interface Made { method: string; read: Map<string, number> }

export interface Program {
  id: ProgramId; today: Day; me: string | null;
  people: Person[]; databases: Database[]; app: FieldApp | null;
  /** The institution the install holds, or null until it is named. */
  institution: Institution | null; farms: Farm[]; views: SavedView[];
  crops: Crop[]; orchards: Orchard[]; families: Family[]; accessions: Accession[]; plants: Plant[];
  cameras: Camera[]; datasets: Dataset[]; captures: Capture[]; flights: Flight[]; rasters: Raster[]; samples: Sample[];
  notes: Map<string, ImageNote>; photos: Map<string, Photo>;
  subjects: Subject[]; traits: Trait[]; methods: Method[];
  labelings: Labeling[]; proposals: Proposals[]; flags: Flag[];
  runs: Run[]; sweeps: Sweep[]; models: Model[]; inferences: Inference[];
  evaluations: Evaluation[]; references: Reference[]; exports: Export[]; selections: Selection[];
  capturePlans: CapturePlan[]; agentPlans: AgentPlan[]; instructions: Instruction[]; rules: string[]; chats: Chat[];
  files: InstitutionFile[]; reports: IssueReport[]; events: Event[]; fixed: { text: string; on: Day; of: Ref }[]; system: System;
  /** The review queue as it was last built: for which subject, and with which model. */
  queue: { subject: string; model: string; on: Day; /** The image the others are to be like, instead of the least certain. */ like?: string } | null;
  /** What was chosen for the next run of a subject, and is not started yet. */
  drafts: Map<string, Record<string, string>>;
  /** What the numbers of a trait that a model measures were worked out from, when they last were. */
  made: Map<string, Made>;
  agentReady: boolean; excluded: Map<string, string>;
  /** What people changed on images here, by `image/subject`, and what was done here, the last first. */
  edited: Map<string, Edited>; done: Deed[]; removed: Removed[];
  /** The heights people set or accepted, by `plant/year`. */
  heights: Map<string, Height>;
  /** What the person did last before the program was opened here, with the parts as they were. */
  lately?: { name: string; of: Ref; before: Partial<Program> };
  /** How wide the person left the column of panes, in pixels, where it was moved. */
  column?: number;
}
