/**
 * The window's one menu: a button that opens a list beside itself. Escape and a click outside
 * close it, and the arrow keys move in it.
 */
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  /** The name of the button, for a reader of the screen. */
  label: string;
  face: ReactNode;
  className?: string;
  tip?: string;
  /** Aligned to the button's right edge, for a button near the window's. */
  right?: boolean;
  children: ReactNode;
}

/** A menu: its button and, once open, its list. */
export function Menu({ label, face, className = "cmd icon", tip, right, children }: Props) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className={className} aria-label={label} data-tip={tip}>
        {face}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="menu"
          align={right ? "end" : "start"}
          sideOffset={2}
          collisionPadding={4}
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

interface ItemProps {
  name: string;
  icon?: ReactNode;
  /** What it is of, under its name. */
  note?: string;
  checked?: boolean;
  /** Why it cannot be chosen now, or nothing where it can. */
  why?: string | null;
  onPick: () => void;
}

/** One choice of a menu; one that cannot be chosen says why on its tip. */
export function MenuItem({ name, icon, note, checked, why, onPick }: ItemProps) {
  return (
    <DropdownMenu.Item
      className="menu-item"
      aria-disabled={why ? true : undefined}
      data-tip={why ? name : undefined}
      data-why={why ?? undefined}
      onSelect={(e) => {
        if (why) e.preventDefault();
        else onPick();
      }}
    >
      <span className="menu-icon">
        {checked ? <Check className="i" aria-label="Chosen" /> : (icon ?? null)}
      </span>
      <span className="grow">
        {name}
        {note && <i className="note">{note}</i>}
      </span>
    </DropdownMenu.Item>
  );
}

/** A heading inside a menu. */
export const MenuHead = ({ children }: { children: ReactNode }) => (
  <DropdownMenu.Label className="menu-head">{children}</DropdownMenu.Label>
);
