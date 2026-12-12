import {
  Archive,
  ArchiveX,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bell,
  BotMessageSquare,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  CircleArrowLeft,
  CircleCheck,
  CircleHelp,
  Columns2,
  Download,
  Eraser,
  Eye,
  FileInput,
  Flag,
  FlagOff,
  FlagTriangleLeft,
  FlagTriangleRight,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Hand,
  ImagePlus,
  Layers,
  ListOrdered,
  ListX,
  type LucideIcon,
  Magnet,
  Map,
  MapPin,
  Maximize,
  Minus,
  MousePointer2,
  MoveHorizontal,
  MoveVertical,
  PackagePlus,
  Pencil,
  PencilLine,
  Pentagon,
  Play,
  Plus,
  Redo2,
  Ruler,
  Scan,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquareStop,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

import { isLabel, type Run, type Shape } from "../content/types";
import { items, photoState } from "../select";
import {
  acceptAll,
  act,
  bringIn,
  changeRun,
  finish,
  fit,
  photoOf,
  redo,
  removeShape,
  rule,
  setFlag,
  setInHand,
  shapeOf,
  type State,
  stepItem,
  stepPhoto,
  takeOut,
  turnOff,
  undo,
  useStore,
  zoomToShape,
} from "../store";
import { goBack } from "../open";
import { frame, useWin } from "../window";

/** Every command of the application, each with the one name, icon and key it has everywhere.
 *  A layout says only where a command stands. */
export interface Command {
  name: string;
  icon: LucideIcon;
  /** What it does, for its tip. */
  about: string;
  keys?: string[];
  /** The key as a person reads it, and at most six words on what it does. */
  help?: [string, string];
  /** Whether it belongs on the screen now; a command that does not belong is absent. */
  shows?: (s: State) => boolean;
  /** Why it cannot act now, or null when it can. */
  blocked?: (s: State) => string | null;
  /** Whether it is on, for one that stays pressed. */
  pressed?: (s: State) => boolean;
  run: (on?: string) => void;
}

const { getState: get, setState: set } = useStore;

const hasPhoto = (s: State) => (s.photoId ? null : "Open a photo first");
const hasItem = (s: State) => hasPhoto(s) ?? (s.selected ? null : "Pick an item first");
const hasItems = (s: State) =>
  hasPhoto(s) ?? (items(s).length ? null : "No item passes the filter");
const hasPolygon = (s: State) =>
  shapeOf(s, s.selected)?.polygon ? null : "Select a polygon first";
const drawnAs = (shape: "box" | "polygon" | "point") => (s: State) =>
  s.content.subjects.some((x) => x.shapes.includes(shape));
const polygonInHand = (s: State) => s.tool === "polygon";
const anyShapes = (s: State) => s.content.subjects.length > 0;

/** Take up a drawing tool, and with it a subject that is drawn so. */
function take(tool: "box" | "polygon" | "point"): void {
  const s = get();
  const { subjects } = s.content;
  const now = subjects.find((x) => x.id === s.next.subject);
  const to = now?.shapes.includes(tool) ? now : subjects.find((x) => x.shapes.includes(tool));
  if (!to) return;
  const next = to === now ? s.next : { subject: to.id, value: to.values[0]?.id ?? null };
  set({ tool, act: "draw", next });
}

/** What a command whose form is not drawn yet does: its pane opens and says so. */
const later = (name: string) => () => {
  set({ form: { command: name, values: {} } });
  frame().openPane("form", name);
};

const togglePane = (id: "agent" | "notifications" | "help") => () => {
  if (useWin.getState().open.includes(id)) frame().closePane(id);
  else frame().openPane(id);
};

const toClear = (r: Run) => r.ended?.how === "failed" && !r.cleared;

const flagged = (x: Shape) => x.flag !== null;
const isFlagged = (s: State) => typeof shapeOf(s, s.selected)?.flag === "string";
const anyFlag = (s: State) => items(s, true).some(flagged);

const define = <T extends string>(commands: Record<T, Command>) => commands;

export const COMMANDS = define({
  select: {
    name: "Select",
    icon: MousePointer2,
    about: "Click a shape to select it. Drag its outline to move it.",
    shows: anyShapes,
    blocked: hasPhoto,
    pressed: (s) => s.tool === "select",
    run: () => set({ tool: "select" }),
  },
  pan: {
    name: "Pan",
    icon: Hand,
    about: "Drag the photo. The middle button does this with any tool.",
    blocked: hasPhoto,
    pressed: (s) => s.tool === "pan",
    run: () => set({ tool: "pan" }),
  },
  box: {
    name: "Box",
    icon: Square,
    about: "Drag to draw a box of the subject and value in hand.",
    shows: drawnAs("box"),
    blocked: hasPhoto,
    pressed: (s) => s.tool === "box",
    run: () => take("box"),
  },
  polygon: {
    name: "Polygon",
    icon: Pentagon,
    about: "Click each corner, then double-click to close.",
    shows: drawnAs("polygon"),
    blocked: hasPhoto,
    pressed: polygonInHand,
    run: () => take("polygon"),
  },
  freehand: {
    name: "Freehand",
    icon: Pencil,
    about: "Press and drag to trace an outline. Let go to close it.",
    shows: polygonInHand,
    pressed: (s) => s.act === "draw" && s.freehand,
    run: () => set({ act: "draw", freehand: get().act !== "draw" || !get().freehand }),
  },
  snap: {
    name: "Snap",
    icon: Magnet,
    about: "A corner placed near another shape's corner joins it.",
    shows: polygonInHand,
    pressed: (s) => s.snap,
    run: () => set({ snap: !get().snap }),
  },
  cut: {
    name: "Cut",
    icon: Scissors,
    about: "Drag a line across the selected polygon to part it.",
    shows: polygonInHand,
    blocked: hasPolygon,
    pressed: (s) => s.act === "cut",
    run: () => set({ act: get().act === "cut" ? "draw" : "cut" }),
  },
  addPoint: {
    name: "Add point",
    icon: Plus,
    about: "Click the selected polygon's edge to add a point there.",
    shows: polygonInHand,
    blocked: hasPolygon,
    pressed: (s) => s.act === "add",
    run: () => set({ act: get().act === "add" ? "draw" : "add" }),
  },
  removePoint: {
    name: "Remove point",
    icon: Minus,
    about: "Click a point of the selected polygon to remove it.",
    shows: polygonInHand,
    blocked: hasPolygon,
    pressed: (s) => s.act === "remove",
    run: () => set({ act: get().act === "remove" ? "draw" : "remove" }),
  },
  find: {
    name: "Find",
    icon: Sparkles,
    about: "Ask for shapes on this photo. They come as proposals.",
    shows: anyShapes,
    blocked: hasPhoto,
    run: later("Find"),
  },
  undo: {
    name: "Undo",
    icon: Undo2,
    about: "Take back the last change to the labels.",
    keys: ["ctrl+z"],
    help: ["Ctrl+Z", "Undo"],
    blocked: (s) => (s.done.length ? null : "Nothing to undo"),
    run: undo,
  },
  redo: {
    name: "Redo",
    icon: Redo2,
    about: "Make the change again.",
    keys: ["ctrl+y"],
    help: ["Ctrl+Y", "Redo"],
    blocked: (s) => (s.undone.length ? null : "Nothing to redo"),
    run: redo,
  },
  fitHeight: {
    name: "Fit Height",
    icon: MoveVertical,
    about: "Show the photo's whole height.",
    keys: ["f"],
    help: ["F", "Fit Height"],
    blocked: hasPhoto,
    pressed: (s) => s.view.fit === "height",
    run: () => fit("height"),
  },
  fitWidth: {
    name: "Fit Width",
    icon: MoveHorizontal,
    about: "Show the photo's whole width.",
    blocked: hasPhoto,
    pressed: (s) => s.view.fit === "width",
    run: () => fit("width"),
  },
  previousPhoto: {
    name: "Previous photo",
    icon: ArrowLeft,
    about: "Go to the photo before this one.",
    keys: ["arrowleft"],
    help: ["Left", "Previous photo"],
    shows: (s) => s.content.photos.length > 1,
    blocked: (s) =>
      hasPhoto(s) ?? (s.content.photos[0].id === s.photoId ? "This is the first photo" : null),
    run: () => stepPhoto(-1),
  },
  nextPhoto: {
    name: "Next photo",
    icon: ArrowRight,
    about: "Go to the photo after this one.",
    keys: ["arrowright"],
    help: ["Right", "Next photo"],
    shows: (s) => s.content.photos.length > 1,
    blocked: (s) =>
      hasPhoto(s) ?? (s.content.photos.at(-1)?.id === s.photoId ? "This is the last photo" : null),
    run: () => stepPhoto(1),
  },
  finished: {
    name: "Finished",
    icon: CircleCheck,
    about: "Say everything on this photo is labeled. Enter also goes on to the next.",
    keys: ["enter"],
    help: ["Enter", "Photo finished, on to the next"],
    blocked: hasPhoto,
    pressed: (s) => {
      const photo = photoOf(s);
      return !!photo && photoState(photo) === "Finished";
    },
    run: (on) => finish(on === "key"),
  },
  nextItem: {
    name: "Next item",
    icon: ChevronDown,
    about: "Go to the next item on this photo.",
    keys: ["arrowdown"],
    help: ["Down", "Next item"],
    blocked: hasItems,
    run: () => stepItem(1),
  },
  previousItem: {
    name: "Previous item",
    icon: ChevronUp,
    about: "Go to the item before this one.",
    keys: ["arrowup"],
    help: ["Up", "Previous item"],
    blocked: hasItems,
    run: () => stepItem(-1),
  },
  flag: {
    name: "Flag",
    icon: Flag,
    about: "Mark the item to come back to, with a note if you like.",
    keys: ["c"],
    help: ["C", "Flag the item"],
    blocked: hasItem,
    pressed: isFlagged,
    run: () => set({ flagging: true }),
  },
  unflag: {
    name: "Take off the flag",
    icon: FlagOff,
    about: "Take the flag off the item.",
    shows: isFlagged,
    run: () => setFlag(null),
  },
  acceptAll: {
    name: "Accept all",
    icon: CheckCheck,
    about: "Accept everything undecided in the set named here.",
    blocked: (s) => (setInHand(s) === undefined ? "Nothing here waits" : null),
    run: acceptAll,
  },
  accept: {
    name: "Accept",
    icon: Check,
    about: "Accept the item, and go on to the next.",
    keys: ["a"],
    help: ["A", "Accept the item"],
    blocked: hasItem,
    run: () => rule("accepted"),
  },
  edit: {
    name: "Edit",
    icon: PencilLine,
    about: "Take the item up to correct its outline.",
    keys: ["e"],
    help: ["E", "Edit the item"],
    blocked: hasItem,
    run: () => {
      const s = get();
      const shape = shapeOf(s, s.selected);
      if (!shape) return;
      zoomToShape(shape.id);
      set({ tool: shape.polygon ? "polygon" : "select", act: "draw" });
    },
  },
  reject: {
    name: "Reject",
    icon: X,
    about: "Reject the item, and go on to the next.",
    keys: ["r"],
    help: ["R", "Reject the item"],
    blocked: hasItem,
    run: () => rule("rejected"),
  },
  previousFlag: {
    name: "Previous flag",
    icon: FlagTriangleLeft,
    about: "Go to the flagged item before this one.",
    shows: anyFlag,
    run: () => stepItem(-1, flagged),
  },
  nextFlag: {
    name: "Next flag",
    icon: FlagTriangleRight,
    about: "Go to the next flagged item.",
    shows: anyFlag,
    run: () => stepItem(1, flagged),
  },
  back: {
    name: "Back",
    icon: CircleArrowLeft,
    about: "Go back to what you looked at before, as you left it.",
    keys: ["backspace"],
    help: ["Backspace", "Back to what came before"],
    blocked: (s) => (s.trail.length > 1 ? null : "Nothing was looked at before this"),
    run: goBack,
  },
  zoomToItem: {
    name: "Zoom to item",
    icon: Maximize,
    about: "Bring the item close, to the middle.",
    keys: ["z"],
    help: ["Z", "Zoom to the item"],
    blocked: hasItem,
    run: () => zoomToShape(get().selected),
  },
  deleteShape: {
    name: "Delete",
    icon: Trash2,
    about: "Delete the selected shape. Undo brings it back.",
    keys: ["delete"],
    help: ["Delete", "Delete the selected shape"],
    blocked: hasItem,
    run: () => {
      const { selected } = get();
      if (selected) removeShape(selected);
    },
  },
  labelsAlone: {
    name: "Labels alone",
    icon: Eye,
    about: "Hide or show the proposals and predictions.",
    keys: ["h"],
    help: ["H", "Hide or show the rest"],
    run: () => {
      const { proposals, predictions, ...off } = get().off;
      turnOff(proposals && predictions ? off : { ...off, proposals: true, predictions: true });
    },
  },
  addLayer: {
    name: "Add a layer",
    icon: Layers,
    about: "Bring a set on this photo or date into view.",
    shows: anyShapes,
    blocked: hasPhoto,
    run: (on) => on && bringIn(on),
  },
  takeOut: {
    name: "Take out",
    icon: X,
    about: "Take this set out of view. Nothing is deleted.",
    run: (on) => on && takeOut(on),
  },
  withdraw: {
    name: "Withdraw",
    icon: ArchiveX,
    about: "Withdraw this set of proposals, with a reason.",
    run: later("Withdraw"),
  },
  removeLabels: {
    name: "Remove labels",
    icon: Eraser,
    about: "Remove this photo's empty labels.",
    blocked: (s) =>
      hasPhoto(s) ?? (photoOf(s)?.shapes.some(isLabel) ? "This photo's labels hold shapes" : null),
    run: later("Remove labels"),
  },
  addPhotos: {
    name: "Add photos",
    icon: ImagePlus,
    about: "Copy a folder of photos into the project.",
    run: later("Add photos"),
  },
  setDate: {
    name: "Set date",
    icon: Calendar,
    about: "Give a date to photos that state none.",
    shows: () => false,
    run: later("Set date"),
  },
  addSubject: {
    name: "Add a subject",
    icon: Plus,
    about: "Say what else gets labeled, its shape and its values.",
    run: later("Add a subject"),
  },
  confirm: {
    name: "Confirm",
    icon: BadgeCheck,
    about: "Read what a trait means, and confirm it.",
    run: later("Confirm"),
  },
  addPlants: {
    name: "Add plants",
    icon: Map,
    about: "Bring in where each plant stands.",
    run: later("Add plants"),
  },
  newRun: {
    name: "New run",
    icon: Play,
    about: "Train a model on this project's labels.",
    run: () => {
      if (get().form?.command !== "New run") set({ form: { command: "New run", values: {} } });
      frame().openPane("form", "New run");
    },
  },
  tune: {
    name: "Tune",
    icon: SlidersHorizontal,
    about: "Try several settings of a run and compare them.",
    run: later("Tune"),
  },
  stop: {
    name: "Stop",
    icon: SquareStop,
    about: "Stop the run at the end of this round.",
    shows: (s) => s.content.runs.some((r) => !r.ended),
    run: (on) => {
      const run = get().content.runs.find((r) => !r.ended && (!on || r.id === on));
      if (run) changeRun(run.id, { ended: { on: act().on, how: "stopped" } });
    },
  },
  clear: {
    name: "Clear",
    icon: ListX,
    about: "Take a run that failed off the list. History keeps it.",
    shows: (s) => s.content.runs.some(toClear),
    run: (on) => {
      const run = get().content.runs.find((r) => toClear(r) && (!on || r.id === on));
      if (run) changeRun(run.id, { cleared: act() });
    },
  },
  runModel: {
    name: "Run a model",
    icon: Scan,
    about: "Run a model over photos. It makes predictions.",
    run: later("Run a model"),
  },
  check: {
    name: "Check",
    icon: Ruler,
    about: "Compare a model with labels it never saw.",
    run: later("Check"),
  },
  misses: {
    name: "Misses",
    icon: CircleAlert,
    about: "See the photos a model does worst on.",
    run: later("Misses"),
  },
  compare: {
    name: "Compare",
    icon: Columns2,
    about: "Put two models, sets or runs side by side.",
    run: later("Compare"),
  },
  addModel: {
    name: "Add a model",
    icon: PackagePlus,
    about: "Bring in a model made elsewhere, to look at only.",
    run: later("Add a model"),
  },
  nextToLabel: {
    name: "Next to label",
    icon: ListOrdered,
    about: "Order photos by what a model is least sure of.",
    shows: (s) => s.content.models.length > 0,
    run: later("Next to label"),
  },
  exportData: {
    name: "Export",
    icon: Download,
    about: "Save labels, predictions, results or the whole project.",
    run: later("Export"),
  },
  addLabels: {
    name: "Add labels",
    icon: FileInput,
    about: "Bring in labels made elsewhere.",
    run: later("Add labels"),
  },
  rename: {
    name: "Rename",
    icon: Pencil,
    about: "Give the project another name.",
    run: later("Rename"),
  },
  changeSite: {
    name: "Change site",
    icon: MapPin,
    about: "Change where the project's plants stand.",
    run: later("Change site"),
  },
  removeProject: {
    name: "Remove",
    icon: Archive,
    about: "Put the project away. It asks for the name first.",
    run: later("Remove"),
  },
  openProject: {
    name: "Open a project",
    icon: FolderOpen,
    about: "See the list of projects.",
    run: later("Open a project"),
  },
  newProject: {
    name: "New project",
    icon: FolderPlus,
    about: "Start a project.",
    run: later("New project"),
  },
  fromFile: {
    name: "From a file",
    icon: FolderInput,
    about: "Restore a project from an exported file.",
    run: later("From a file"),
  },
  agent: {
    name: "TCIP Agent",
    icon: BotMessageSquare,
    about: "Open or close the agent's pane.",
    run: togglePane("agent"),
  },
  notifications: {
    name: "Notifications",
    icon: Bell,
    about: "What happened, and what to do about it.",
    run: togglePane("notifications"),
  },
  help: {
    name: "Help",
    icon: CircleHelp,
    about: "The keys, and what each mark means.",
    run: togglePane("help"),
  },
});

export type CommandId = keyof typeof COMMANDS;

/** The commands that show now, of those named. */
export const shown = (ids: CommandId[], s: State): CommandId[] =>
  ids.filter((id) => COMMANDS[id].shows?.(s) ?? true);
