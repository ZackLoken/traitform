/** The page's own commands in one row, the main one last and in green, with what does not fit in a menu. */
import { Ellipsis } from "lucide-react";
import { useLayoutEffect, useMemo } from "react";
import { create } from "zustand";

import { completedNow } from "../canvas/edit";
import { type CommandName, COMMANDS, isCommand, isHidden, whyNot } from "../commands/registry";
import { pageRow } from "../design";
import { index, type Program, standingOf } from "../program";
import { viewOf, yearOfResult } from "../states";
import { Menu, MenuItem } from "../ui/Menu";
import { Sized } from "../ui/parts";
import { Command, keysOf } from "../ui/said";
import { say } from "../words";
import { useBeside } from "./beside";
import type { Here } from "./here";
import { BESIDE, MAIN, ON_PAGE, ON_TOP } from "./places";
import { useApp } from "./store";
import { noneInView } from "./listed";

/** The commands the page's own empty state offers as its steps, which its row then leaves out. */
const useSteps = create<{ steps: string[] }>(() => ({ steps: [] }));
/** Say which commands the page's empty state offers as its steps, for as long as it stands; a page beside the one in front says none. */
export function useStepsShown(names: string[]): void {
  const beside = useBeside();
  const key = beside ? "" : names.join();
  useLayoutEffect(() => { if (!key) return undefined; useSteps.setState({ steps: key.split(",") }); return () => useSteps.setState({ steps: [] }); }, [key]);
}
/** Ask Agent stays in the row whatever the page offers. */
const KEPT = ["Ask Agent"];

/** The main command of the page in hand: on a result whose year no evaluation covers, Evaluate where it can act; none where the view holds none of the page's kind, since Clear view is then the page's step. */
function mainOf(p: Program, here: Here): string | undefined {
  if (noneInView(p, here, here.page)) return undefined;
  const t = here.page === "results/trait" ? index(p).trait.get(here.of ?? "") : undefined;
  const at = { p, here, on: null };
  return t && standingOf(p, t.id, undefined, yearOfResult(p, t, viewOf(p, here))).state === "not evaluated" && !isHidden("Evaluate", at) && !whyNot("Evaluate", at) ? "Evaluate" : MAIN[here.page];
}

const pen = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
/** How wide a command's button is drawn, from its name. */
const wide = (name: string, main: boolean): number => { pen.font = "500 13px Archivo"; return Math.ceil(pen.measureText(name).width) + (main ? 44 : 43); };

/** The commands of the page in front that fit the room, the rest under More actions, and its main command last. */
export function Acts() {
  const here = useApp((s) => s.here);
  const p = useApp((s) => s.program);
  const hand = useApp((s) => s.hand);
  const at = { p, here, on: hand };
  const main = mainOf(p, here);
  const steps = useSteps((s) => s.steps);
  const offered = (x: string) => steps.includes(x) && !KEPT.includes(x);
  const all = useMemo(() => pageRow(here.page).acts.filter((x): x is CommandName => isCommand(x) && x !== main && !ON_TOP.includes(x) && !(ON_PAGE[here.page] ?? []).includes(x) && !isHidden(x, at) && !offered(x)), [p, here, hand, steps]);
  const main_ = main && isCommand(main) && pageRow(here.page).acts.includes(main) && !isHidden(main, at) && !offered(main) ? main : null;
  return (
    <Sized className="acts-at">
      {(w) => {
        let left = w - (main_ ? wide(main_, true) + 8 : 0);
        const total = all.reduce((n, x) => n + wide(x, false), 0);
        if (total > left) left -= 36;
        const fits = new Set<CommandName>();
        for (const x of [...all.filter((y) => !BESIDE.includes(y)), ...all.filter((y) => BESIDE.includes(y))]) { left -= wide(x, false); if (left < 0) break; fits.add(x); }
        const shown = all.filter((x) => fits.has(x));
        const rest = all.filter((x) => !fits.has(x));
        return (
          <div className="acts" data-commands>
            {shown.map((x) => <Command key={x} name={x} />)}
            {rest.length > 0 && (
              <Menu label="More actions" className="cmd icon" tip="More actions" right face={<Ellipsis className="i" />}>
                {(close) => rest.map((x) => { const Icon = COMMANDS[x].icon; const why = whyNot(x, at); return <MenuItem key={x} name={x} icon={<Icon className="i" />} keys={keysOf(x)} why={why} onPick={() => { close(); (COMMANDS[x] as { run?: (a: typeof at) => void }).run?.(at); }} />; })}
              </Menu>
            )}
            {main_ && (main_ === "Complete" && completedNow() ? <Command name={main_}>{say("Completed/one")}</Command> : <Command name={main_} look="main" />)}
          </div>
        );
      }}
    </Sized>
  );
}
