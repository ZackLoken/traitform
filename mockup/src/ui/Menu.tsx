/** A menu and its choices. */
import { Check } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { type CommandName, COMMANDS } from "../commands/registry";

interface Props {
  /** The name of the button, for a reader of the screen. */
  label: string;
  face?: ReactNode;
  /** The command it stands for, whose icon and key it then has. */
  command?: CommandName;
  className?: string;
  tip?: string;
  about?: string;
  /** Aligned to the button's right edge, for a button near the window's. */
  right?: boolean;
  /** Anything but a list of choices, such as a picker. */
  dialog?: boolean;
  children: (close: () => void) => ReactNode;
}

/** A button that opens a list, or a small picker, beside itself. Escape and a click elsewhere
 *  close it; the arrow keys move in it. */
export function Menu({ label, face, command, className = "cmd icon", tip, about, right, dialog, children }: Props) {
  const Icon = command && COMMANDS[command].icon;
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number; maxHeight?: number; overflowY?: "auto" }>({ left: 0, top: 0 });
  const close = () => setOpen(false);

  useLayoutEffect(() => {
    if (!open || !button.current || !list.current) return;
    const b = button.current.getBoundingClientRect();
    const l = list.current.getBoundingClientRect();
    const left = right ? b.right - l.width : b.left;
    const below = b.bottom + 2;
    const under = window.innerHeight - below - 4;
    const over = b.top - 6;
    const up = l.height > under && under < 160 && over > under;
    const room = up ? over : under;
    setAt({
      left: Math.max(4, Math.min(left, window.innerWidth - l.width - 4)),
      top: up ? Math.max(4, b.top - Math.min(l.height, room) - 2) : below,
      ...(l.height > room ? { maxHeight: room, overflowY: "auto" as const } : {}),
    });
    list.current.querySelector<HTMLElement>("[role^=menuitem], input, button")?.focus();
  }, [open, right]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const to = e.target as Node;
      if (!list.current?.contains(to) && !button.current?.contains(to)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      button.current?.focus();
    }
    if (!dialog && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const all = [...(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
      const now = all.indexOf(document.activeElement as HTMLElement);
      all[(now + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup={dialog ? "dialog" : "menu"}
        aria-expanded={open}
        className={className}
        data-command={command}
        data-tip={open ? undefined : command ? `${command}${tip ? `: ${tip}` : ""}` : tip}
        data-about={about}
        onClick={() => setOpen(!open)}
      >
        {Icon && <Icon className="i" />}{face}
      </button>
      {open &&
        createPortal(
          <div
            ref={list}
            role={dialog ? "dialog" : "menu"}
            aria-label={label}
            className="menu"
            style={at}
            onKeyDown={onKeyDown}
          >
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}

interface ItemProps {
  name: string;
  icon?: ReactNode;
  keys?: string;
  /** What else is to be known of it, under its name. */
  note?: string;
  why?: string | null;
  checked?: boolean;
  onPick: () => void;
}

/** One choice of a menu, with its icon, keys, note, and why it cannot be picked. */
export function MenuItem({ name, icon, keys, note, why, checked, onPick }: ItemProps) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      aria-disabled={why ? true : undefined}
      data-tip={why ? name : undefined}
      data-why={why ?? undefined}
      className="menu-item"
      onClick={() => !why && onPick()}
    >
      <span className="menu-icon">{icon ?? (checked ? <Check className="i" /> : null)}</span>
      <span className="grow">{name}{note && <i className="note">{note}</i>}</span>
      {keys && <kbd>{keys}</kbd>}
    </button>
  );
}
