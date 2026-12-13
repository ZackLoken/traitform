/** The keys of the commands, and the Space held for the hand tool. */
import { atNow, type Command, type CommandName, COMMANDS, isCommand, isHidden, whyNot } from "../commands/registry";
import { pageRow } from "../design";
import { setValue } from "../canvas/edit";
import { closePolygon } from "../canvas/hand";
import type { Tool } from "../canvas/state";
import { front, hold, paint, stepOut } from "../canvas/view";
import { useApp } from "./store";

const ANYWHERE: CommandName[] = ["Search", "Agent", "Help", "Back", "Undo", "Redo"];

/** Whether a key typed here belongs to what holds the focus: a field, a list, a menu or a dialog. */
const typedIn = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.matches("input, textarea, select") || target.closest("[role=menu], [role=dialog]") !== null);

/** Give the command of a key, unless a field takes the key; say why where it cannot act. */
function onKey(e: KeyboardEvent): void {
  const key = `${e.ctrlKey || e.metaKey ? "ctrl+" : ""}${e.altKey ? "alt+" : ""}${e.key.toLowerCase()}`;
  const held = e.target instanceof HTMLElement && e.target.matches("button, a") && (e.key === "Enter" || e.key === " ");
  if (e.defaultPrevented || (typedIn(e.target) && (!e.ctrlKey || key === "ctrl+z" || key === "ctrl+y")) || held) return;
  if (useApp.getState().refused) useApp.setState({ refused: "" });
  if (key === "escape") { if (stepOut()) e.preventDefault(); return; }
  if (useApp.getState().here.page === "annotate/image" && drawnBy(key)) { e.preventDefault(); return; }
  const here = pageRow(useApp.getState().here.page).acts.filter(isCommand);
  const name = [...here, ...ANYWHERE].find((x) => (COMMANDS[x] as Command).keys?.includes(key));
  if (!name || isHidden(name, atNow())) return;
  e.preventDefault();
  const why = whyNot(name, atNow());
  if (why) refuse(why); else (COMMANDS[name] as Command).run?.(atNow());
}
/** Say for a moment why a key did nothing. */
let told = 0;
/** Say for a moment why a key does nothing. */
function refuse(why: string): void {
  useApp.setState({ refused: why });
  clearTimeout(told);
  told = window.setTimeout(() => useApp.setState({ refused: "" }), 2500);
}

/** The keys of what is being drawn, and the digits, which give a value. */
function drawnBy(key: string): boolean {
  const { draft } = useApp.getState();
  if (draft?.kind === "polygon" && (key === "enter" || key === "backspace")) { if (key === "enter") closePolygon(); else hold(draft.points.length > 1 ? { ...draft, points: draft.points.slice(0, -1) } : null); return true; }
  const value = /^[0-9]$/.test(key) ? front()?.s.values.find((v) => v.key === key) : undefined;
  if (value) setValue(value.id);
  return !!value;
}
/** Space held down pans and lets go of it again; a tap takes the tool. One pressed while the pointer drags is a hold, however short. */
let before: { tool: Tool; at: number; used: boolean } | null = null;
/** Hold Space for the hand tool, and go back to the tool before when it is let go. */
function onSpace(e: KeyboardEvent): void {
  if (e.key !== " " || (e.type === "keydown" && (e.repeat || typedIn(e.target)))) return;
  if (e.type === "keydown") { before = { tool: useApp.getState().canvas.tool, at: e.timeStamp, used: false }; return; }
  if (before && (before.used || e.timeStamp - before.at > 250)) paint({ tool: before.tool });
  before = null;
}

/** After a pointer's click on a button every key goes to the page again. */
function onClick(e: MouseEvent): void {
  const on = e.target instanceof Element ? e.target.closest("button") : null;
  if (e.detail > 0 && on && !on.closest("[role=menu], [role=dialog]") && !on.hasAttribute("aria-haspopup")) on.blur();
}

/** Listen for the whole window's keys. */
export function listenForKeys(): void {
  window.addEventListener("keydown", onSpace);
  window.addEventListener("keyup", onSpace);
  window.addEventListener("pointerdown", () => { if (before) before.used = true; }, true);
  window.addEventListener("keydown", onKey);
  window.addEventListener("click", onClick, true);
}
