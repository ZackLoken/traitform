/** The one tip of the window, over what the pointer rests on or the keyboard focuses. */
import { useEffect, useState } from "react";

import { EDGE_PX } from "./Menu";

interface Shown {
  name: string;
  why: string;
  x: number;
  y: number;
  above: boolean;
}

/** How long the pointer rests before a tip shows: provisional, from the mockup's
 *  `src/ui/Tip.tsx:14`. */
const WAIT_MS = 450;

/** Room kept below a tip before it shows above instead, from the mockup's `src/ui/Tip.tsx:26`. */
const ROOM_PX = 110;

/** The gap between a tip and what it names, from the mockup's `src/ui/Tip.tsx:32`. */
const GAP_PX = 6;

/** The widest a tip is drawn, from the `max-width` of `.tip` at the mockup's
 *  `src/styles.css:137`. */
const TIP_WIDE_PX = 320;

/** The tip: it reads `data-tip` and `data-why` from what the pointer rests on or the keyboard
 *  focuses, the name and why it cannot act. */
export function Tip() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    let timer = 0;
    let on: Element | null = null;
    const show = (el: Element) => {
      const r = el.getBoundingClientRect();
      const above = r.bottom > window.innerHeight - ROOM_PX;
      setShown({
        name: el.getAttribute("data-tip") ?? "",
        why: el.getAttribute("data-why") ?? "",
        x: Math.max(EDGE_PX, Math.min(r.left, window.innerWidth - TIP_WIDE_PX - EDGE_PX)),
        y: above ? window.innerHeight - r.top + GAP_PX : r.bottom + GAP_PX,
        above,
      });
    };
    const hide = () => {
      window.clearTimeout(timer);
      on = null;
      setShown(null);
    };
    const over = (e: Event, wait: number) => {
      const el = (e.target as Element).closest?.("[data-tip]") ?? null;
      if (el === on) return;
      hide();
      on = el;
      if (el) timer = window.setTimeout(() => show(el), wait);
    };
    const pointed = (e: Event) => over(e, WAIT_MS);
    const focused = (e: Event) => {
      if ((e.target as Element).matches?.(":focus-visible")) over(e, 0);
    };
    document.addEventListener("pointerover", pointed);
    document.addEventListener("focusin", focused);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", pointed);
      document.removeEventListener("focusin", focused);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide);
    };
  }, []);
  if (!shown) return null;
  return (
    <div
      role="tooltip"
      className="tip"
      style={{
        left: shown.x,
        maxWidth: TIP_WIDE_PX,
        ...(shown.above ? { bottom: shown.y } : { top: shown.y }),
      }}
    >
      <b>{shown.name}</b>
      {shown.why && <span className="tip-why">{shown.why}</span>}
    </div>
  );
}
