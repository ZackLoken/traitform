/** The one tip of the window, over what the pointer rests on or the keyboard focuses. */
import { useEffect, useState } from "react";

interface Shown {
  name: string;
  why: string;
  x: number;
  y: number;
  above: boolean;
}

/** How long the pointer rests before a tip shows, the delay of Windows' own tips: provisional,
 *  from the mockup's tip. */
const WAIT_MS = 450;

/** Room kept below a tip before it shows above instead, from the mockup's tip. */
const ROOM_PX = 110;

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
        x: Math.max(4, Math.min(r.left, window.innerWidth - 324)),
        y: above ? window.innerHeight - r.top + 6 : r.bottom + 6,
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
      style={{ left: shown.x, ...(shown.above ? { bottom: shown.y } : { top: shown.y }) }}
    >
      <b>{shown.name}</b>
      {shown.why && <span className="tip-why">{shown.why}</span>}
    </div>
  );
}
