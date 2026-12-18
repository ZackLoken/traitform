/**
 * A command as a button, with its icon from the design sheet. One that cannot act says why on
 * hover and on focus, and does nothing when pressed.
 */
import {
  ArrowLeft,
  ArrowUp,
  Bell,
  Bookmark,
  Bot,
  CircleHelp,
  Download,
  FileInput,
  FilterX,
  FolderOpen,
  FolderSearch,
  Landmark,
  LayoutPanelLeft,
  ListFilter,
  ListPlus,
  type LucideIcon,
  MessageSquareWarning,
  Plug,
  Redo2,
  RefreshCw,
  Search,
  Trees,
  Undo2,
  UserRound,
  X,
} from "lucide-react";
import type { ReactNode } from "react";

/** Each command of the window, with its icon as `design-sheet.md`'s table of commands has it. */
export const ICONS = {
  "Name institution": Landmark,
  Connect: Plug,
  "Switch person": UserRound,
  "Save view": Bookmark,
  "Clear view": X,
  Filter: ListFilter,
  "Clear filter": FilterX,
  Retry: RefreshCw,
  Relink: FolderSearch,
  "Open folder": FolderOpen,
  "Report problem": MessageSquareWarning,
  Dismiss: X,
  Import: FileInput,
  "Add orchard": Trees,
  "Add trait": ListPlus,
  "Ask Agent": ArrowUp,
  Agent: Bot,
  Notifications: Bell,
  Help: CircleHelp,
  Search: Search,
  Undo: Undo2,
  Redo: Redo2,
  Back: ArrowLeft,
  Download: Download,
  "Reset window layout": LayoutPanelLeft,
} as const satisfies Record<string, LucideIcon>;

export type CommandName = keyof typeof ICONS;

interface Props {
  name: CommandName;
  /** Why it cannot act now, or nothing where it can. */
  why?: string | null;
  run?: () => void;
  look?: "chip" | "icon" | "main" | "small";
  /** What the button says, where it is not the command's name. */
  children?: ReactNode;
  /** The accessible name, where it says what the command acts on. */
  label?: string;
}

/** A command as a button. */
export function Command({ name, why, run, look = "chip", children, label }: Props) {
  const Icon = ICONS[name];
  return (
    <button
      type="button"
      aria-label={label ?? name}
      aria-disabled={why ? true : undefined}
      data-command={name}
      data-tip={look === "icon" || why ? name : undefined}
      data-why={why ?? undefined}
      className={`cmd ${look}`}
      onClick={(e) => {
        e.stopPropagation();
        if (!why) run?.();
      }}
    >
      {look !== "small" && <Icon className="i" aria-hidden />}
      {look !== "icon" && <span>{children ?? name}</span>}
    </button>
  );
}
