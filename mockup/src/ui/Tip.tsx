/** The tip that shows over what the pointer rests on. */
import { useEffect, useState } from "react";

interface Shown {
  name: string;
  about: string;
  why: string;
  x: number;
  y: number;
  above: boolean;
}

/** How long the pointer rests before a tip shows, the delay of Windows' own tips; provisional. */
const WAIT = 450;

/** The one tip of the window. It reads `data-tip`, `data-about` and `data-why` from what the
 *  pointer rests on or the keyboard focuses: the name with its key, what it does, and why it
 *  cannot act. */
export function Tip() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    let timer = 0;
    let on: Element | null = null;
    const show = (el: Element) => {
      const r = el.getBoundingClientRect();
      const above = r.bottom > window.innerHeight - 110;
      setShown({
        name: el.getAttribute("data-tip") ?? "",
        about: el.getAttribute("data-about") ?? "",
        why: el.getAttribute("data-why") ?? "",
        x: Math.min(r.left, window.innerWidth - 260),
        y: above ? window.innerHeight - r.top + 6 : r.bottom + 6,
        above,
      });
    };
    const hide = () => {
      window.clearTimeout(timer);
      on = null;
      setShown(null);
    };
    const over = (e: Event) => {
      const el = (e.target as Element).closest?.("[data-tip]") ?? null;
      if (el === on) return;
      hide();
      on = el;
      if (el) timer = window.setTimeout(() => show(el), e.type === "focusin" ? 0 : WAIT);
    };
    const focus = (e: Event) => {
      if ((e.target as Element).matches(":focus-visible")) over(e);
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", focus);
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
      {shown.about && <span>{shown.about}</span>}
      {shown.why && <span className="tip-why">{shown.why}</span>}
    </div>
  );
}
