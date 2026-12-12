/** The things of a project, as every surface reads them. Each record holds only what it rests on
 *  and what was done to it and when; counts, states and what is out of date are worked out from
 *  those by what reads them. */

export type ProjectType = "states" | "sizes" | "mosaic" | "rating";
export type Form = "box" | "polygon" | "point";

/** One project as `local/names.json` gives it. */
export interface ProjectNames {
  type: string;
  name: string;
  crop: string;
  site: string;
  labels?: string;
  subjects: { name: string; key: string; values: string[]; shapes: Form[] }[];
  scale?: { key: string; note: string };
  traits: { name: string; means: string; values?: string[] }[];
  plant: string;
  plants: string;
  photosFrom?: ProjectType;
}

export interface Names {
  person: string;
  projects: Record<ProjectType, ProjectNames>;
}

/** A thing, by what it is and its id. */
export interface Ref {
  kind: Kind;
  id: string;
  /** What it is called in these words, where its own name would not say it. */
  said?: string;
}
export type Kind =
  | "subject"
  | "value"
  | "trait"
  | "date"
  | "photo"
  | "plant"
  | "shape"
  | "set"
  | "run"
  | "decision"
  | "model"
  | "check"
  | "scale"
  | "result"
  | "file";

/** Words in which the names of things are links to them. */
export type Words = (string | Ref)[];

/** Who did a thing and when, the time as ISO 8601 writes it or its day alone. */
export interface Act {
  by: string;
  on: string;
}

export interface Subject {
  id: string;
  name: string;
  shapes: Form[];
  values: Value[];
}

export interface Value {
  id: string;
  name: string;
}

/** What is measured: a value of a subject's shapes, or their size when no value is named. */
export interface Trait {
  id: string;
  name: string;
  means: string;
  subject: string | null;
  value: string | null;
  confirmed: Act | null;
}

export type Point = [number, number];

/** A shape on a photo. `set` is the proposals or predictions it came in, and null for one drawn
 *  as a label; one that came in a set is a label from its acceptance on. */
export interface Shape {
  id: string;
  subject: string;
  value: string | null;
  box?: [number, number, number, number];
  polygon?: Point[];
  set: string | null;
  /** Who drew it, for a shape that came in no set. */
  drawn: Act | null;
  confidence?: number;
  ruled: (Act & { decision: "accepted" | "rejected" }) | null;
  /** The last change of its value or outline since it became a label. */
  changed: Act | null;
  flag: string | null;
}

export interface Photo {
  id: string;
  name: string;
  date: string;
  url: string;
  width: number;
  height: number;
  plant: string | null;
  /** When it was tied to its plant. */
  tied: Act | null;
  finished: boolean;
  shapes: Shape[];
}

/** The size of a photo's pixels, from a line of a known length drawn on it. */
export interface Scale {
  id: string;
  photo: string;
  line: [Point, Point];
  millimeters: number;
  drawn: Act;
}

export interface Plant {
  id: string;
  name: string;
}

/** Shapes that came together: those the agent proposes, or those a model found. */
export interface ShapeSet {
  id: string;
  kind: "proposals" | "predictions";
  /** The model that found them, for predictions. */
  model: string | null;
  /** Who proposed them, or who ran the model. */
  made: Act;
  confidence?: number;
  photos: string[];
  /** The photos that would not open. */
  unread: string[];
}

export type Side = "train" | "check" | "held";

export interface Run {
  id: string;
  name: string;
  started: Act;
  ended: { on: string; how: "finished" | "failed" | "stopped" } | null;
  /** Why it failed, and what to do about it. */
  why?: string;
  /** Each photo it took, with the side it stood on. */
  sides: Record<string, Side>;
  /** The labels it learned from and checked itself with. */
  labels: string[];
  /** Its rounds so far: the round, its score on the checking photos, the minutes passed. */
  rounds: [number, number, number][];
  cleared: Act | null;
}

/** A choice a run or a pass was started with. The things named in `measured` are those its
 *  figures came from. */
export interface Decision {
  id: string;
  of: Ref;
  name: string;
  value: string;
  measured: Words;
  made: Act;
}

/** A trained model: a run's, or one brought in from outside, which is for looking only. */
export interface Model {
  id: string;
  name: string;
  run: string | null;
  added: Act;
}

/** A model compared with labels it never learned from. */
export interface Check {
  id: string;
  model: string;
  trait: string;
  photos: string[];
  /** The labels on those photos when it was made. */
  labels: string[];
  made: Act;
  passed: boolean;
}

export interface Result {
  id: string;
  trait: string;
  set: string;
  check: string;
  photos: string[];
  made: Act;
  sent: boolean;
}

export interface FileRow {
  id: string;
  name: string;
  folder: string;
  size: string;
  made: Act;
  /** The result it was written from. */
  result: string | null;
  table?: { columns: string[]; rows: number[][] };
}

export interface Content {
  type: ProjectType;
  about: { name: string; crop: string; site: string; plant: string; plants: string };
  person: string;
  /** The day the sample stands on. */
  today: string;
  subjects: Subject[];
  traits: Trait[];
  photos: Photo[];
  scales: Scale[];
  plants: Plant[];
  sets: ShapeSet[];
  runs: Run[];
  decisions: Decision[];
  models: Model[];
  checks: Check[];
  results: Result[];
  files: FileRow[];
}

export const ref = (kind: Kind, id: string): Ref => ({ kind, id });

/** A shape is a label when it was drawn as one, or came in a set and was accepted. */
export const isLabel = (x: Shape) => x.set === null || x.ruled?.decision === "accepted";

/** Whether a person made a label, ruled on it or changed it, or ruled on a shape of a set. */
export const settled = (x: Shape, person: string) =>
  x.ruled !== null || x.changed !== null || x.drawn?.by === person;

export const datesOf = (c: Pick<Content, "photos">) => [...new Set(c.photos.map((p) => p.date))];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Mar 24", with its year where it is asked for. */
export function shortDate(date: string, withYear = false): string {
  const [y, m, d] = date.slice(0, 10).split("-");
  return `${MONTHS[Number(m) - 1]} ${Number(d)}${withYear ? `, ${y}` : ""}`;
}

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
