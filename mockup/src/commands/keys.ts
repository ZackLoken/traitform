import { shapeOf, setValue, useStore } from "../store";
import { COMMANDS, type Command } from "./registry";

const BY_KEY = new Map<string, Command>(
  Object.values<Command>(COMMANDS).flatMap((c) => (c.keys ?? []).map((k) => [k, c] as const)),
);

/** Whether a key typed here belongs to what holds the focus: a field, a list, a menu or a dialog. */
function typedIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.matches("input:not([type=checkbox]):not([type=radio]), textarea, select") ||
    target.closest("[role=menu], [role=dialog]") !== null
  );
}

/** Whether a pointer's click left this control focused; its own keys are then the canvas's. */
function onKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.altKey || e.metaKey || typedIn(e.target)) return;
  const held = e.target instanceof HTMLElement && e.target.matches("button, a, [tabindex='0']");
  if (held && (e.key === "Enter" || e.key === " ")) return;

  const s = useStore.getState();
  if (!e.ctrlKey && /^[1-9]$/.test(e.key) && s.photoId) {
    const subject = shapeOf(s, s.selected)?.subject ?? s.next.subject;
    const value = s.content.subjects.find((x) => x.id === subject)?.values[Number(e.key) - 1];
    if (value) setValue(value.id);
    return;
  }
  const found = BY_KEY.get(`${e.ctrlKey ? "ctrl+" : ""}${e.key.toLowerCase()}`);
  if (!found || found.shows?.(s) === false || found.blocked?.(s)) return;
  e.preventDefault();
  found.run("key");
}

/** After a pointer's click on a button every key goes to the canvas again. */
function onClick(e: MouseEvent): void {
  const on = e.target instanceof HTMLElement ? e.target.closest("button, [role=treeitem]") : null;
  if (
    e.detail > 0 &&
    on &&
    !on.closest("[role=menu], [role=dialog]") &&
    !on.hasAttribute("aria-haspopup")
  )
    (document.activeElement as HTMLElement | null)?.blur();
}

/** Listen for the whole window's keys; answers what stops it. */
export function listenForKeys(): () => void {
  window.addEventListener("keydown", onKey);
  window.addEventListener("click", onClick);
  return () => {
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("click", onClick);
  };
}
