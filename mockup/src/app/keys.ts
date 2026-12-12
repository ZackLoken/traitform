import { atNow, type Command, type CommandName, COMMANDS, isCommand, isHidden, whyNot } from "../commands/registry";
import { pageRow } from "../design";
import { useApp } from "./store";

const ANYWHERE: CommandName[] = ["Search", "TCIP Agent", "Help", "Back", "Undo", "Redo"];

/** Whether a key typed here belongs to what holds the focus: a field, a list, a menu or a dialog. */
const typedIn = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.matches("input, textarea, select") || target.closest("[role=menu], [role=dialog]") !== null);

function onKey(e: KeyboardEvent): void {
  const key = `${e.ctrlKey || e.metaKey ? "ctrl+" : ""}${e.altKey ? "alt+" : ""}${e.key.toLowerCase()}`;
  const held = e.target instanceof HTMLElement && e.target.matches("button, a") && (e.key === "Enter" || e.key === " ");
  if (e.defaultPrevented || (typedIn(e.target) && !e.ctrlKey) || held) return;
  const here = pageRow(useApp.getState().here.page).acts.filter(isCommand);
  const name = [...here, ...ANYWHERE].find((x) => (COMMANDS[x] as Command).keys?.includes(key));
  if (!name || isHidden(name, atNow())) return;
  e.preventDefault();
  if (!whyNot(name, atNow())) (COMMANDS[name] as Command).run?.(atNow());
}

/** After a pointer's click on a button every key goes to the page again. */
function onClick(e: MouseEvent): void {
  const on = e.target instanceof HTMLElement ? e.target.closest("button") : null;
  if (e.detail > 0 && on && !on.closest("[role=menu], [role=dialog]") && !on.hasAttribute("aria-haspopup")) on.blur();
}

/** Listen for the whole window's keys. */
export function listenForKeys(): void {
  window.addEventListener("keydown", onKey);
  window.addEventListener("click", onClick);
}
