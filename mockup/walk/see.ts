/** What is read off the window, in the browser. Each function is sent to the page as it stands, so it uses nothing from outside itself. */

export interface Asked { key: string; words: string; step?: string; end?: string; click: boolean }
export interface Answer { words: boolean; near: string; step: string; end: boolean; link: boolean }

/** Look for a state's words on the page, through every row of its lists, with the step and the end they stand with. */
export async function findState(a: Asked): Promise<Answer> {
  const rest = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  const text = (el: Element): string => ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
  const seen = (el: Element): boolean => {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || getComputedStyle(el).visibility === "hidden") return false;
    const over = document.elementFromPoint(r.left + Math.min(r.width - 1, 6), r.top + r.height / 2);
    return !!over && (el.contains(over) || over.contains(el));
  };
  const near: string[] = [];
  const look = (): HTMLElement | null => {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-state="${CSS.escape(a.key)}"]`)) {
      const words = el.querySelector<HTMLElement>(".words") ?? el;
      if (text(words) !== a.words) near.push(text(words));
      else if (seen(words)) return el;
      else near.push("it, out of sight");
    }
    return null;
  };
  let found = look();
  if (!found) for (const list of document.querySelectorAll<HTMLElement>(".rows")) {
    for (let top = 0; !found && top <= list.scrollHeight; top += Math.max(60, list.clientHeight - 40)) { list.scrollTop = top; await rest(); found = look(); }
    if (found) break;
    list.scrollTop = 0;
  }
  if (!found) return { words: false, near: [...new Set(near)].slice(0, 3).join(" | "), step: "", end: false, link: false };
  const steps = a.step ? [...found.querySelectorAll(`[data-command="${a.step}"]`), ...document.querySelectorAll(`[data-command="${a.step}"]`)] : [];
  const step = steps.find(seen) as HTMLElement | undefined;
  const link = found.querySelector<HTMLElement>("button.words") ?? found.closest<HTMLElement>("button");
  const end = a.end?.toLowerCase();
  const answer = {
    words: true, near: "", link: !!link, step: !a.step ? "works" : !step ? "is not there" : step.hasAttribute("aria-disabled") ? `cannot act: ${step.dataset.why}` : "works",
    end: !end || found.querySelector<HTMLElement>(".words")?.dataset.tip?.toLowerCase() === end || [...document.querySelectorAll("[data-page] *, [data-pane] *, [data-form] *")].some((el) => text(el).toLowerCase() === end),
  };
  if (a.click) { look(); link?.click(); await rest(); }
  return answer;
}

/** Text that is cut off, that lies over other text, or that runs out of the window, in the dialog where one is open. */
export function spoiled(): string[] {
  const bad: string[] = [];
  const all: { r: DOMRect; text: string; el: Element }[] = [];
  const front = document.querySelector("[role=dialog]") ?? document.body;
  const walker = document.createTreeWalker(front, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement as Element;
    const text = (node.textContent ?? "").trim();
    if (!text || el.closest("script, style, [data-strip], .map-tip, [role=tooltip], clipPath") || getComputedStyle(el).visibility === "hidden") continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    if (!rects.length) continue;
    const [left, top, right, bottom] = [Math.min(...rects.map((x) => x.left)), Math.min(...rects.map((x) => x.top)), Math.max(...rects.map((x) => x.right)), Math.max(...rects.map((x) => x.bottom))];
    if (el.closest(".picture svg, .area, [data-scale]")) continue;
    let gone = false;
    for (let up: Element | null = el; up && up !== document.body && !gone; up = up.parentElement) {
      const s = getComputedStyle(up);
      const b = up.getBoundingClientRect();
      const scrolls = (x: string) => x === "auto" || x === "scroll";
      if (scrolls(s.overflowY) && !up.matches(".th") && (bottom > b.bottom + 1 || top < b.top - 1)) { gone = true; break; }
      if (scrolls(s.overflowX) && up.matches(".dates") && up.scrollWidth > up.clientWidth + 1 && (right > b.right + 1 || left < b.left - 1)) { gone = true; break; }
      if (s.overflowX !== "visible" && (right > b.right + 0.6 || left < b.left - 0.6)) { bad.push(`cut: ${text.slice(0, 50)}`); gone = true; }
      else if (s.overflowY === "hidden" && (bottom > b.bottom + 3 || top < b.top - 3)) { bad.push(`cut below: ${text.slice(0, 50)}`); gone = true; }
    }
    if (gone) continue;
    if (right > innerWidth + 1 || bottom > innerHeight + 1 || left < -1) bad.push(`out of the window: ${text.slice(0, 50)}`);
    for (const r of rects) all.push({ r, text, el });
  }
  all.sort((a, b) => a.r.top - b.r.top);
  all.forEach((a, i) => {
    for (let j = i + 1; j < all.length && all[j].r.top < a.r.bottom - 4; j += 1) {
      const b = all[j];
      if (a.el === b.el || Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) < 2 || Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) < 5) continue;
      bad.push(`over each other: ${a.text.slice(0, 30)} and ${b.text.slice(0, 30)}`);
    }
  });
  for (const canvas of document.querySelectorAll("canvas")) {
    const r = canvas.getBoundingClientRect();
    if (r.width < 2 || r.bottom < 0 || r.top > innerHeight || canvas.dataset.engine) continue;
    const at = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (at && !at.some((x, i) => i % 4 === 3 && x > 0)) bad.push("a picture is blank");
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("the window scrolls sideways");
  if (!document.querySelector<HTMLElement>("[data-page]")?.innerText.trim()) bad.push("the page is blank");
  const row = document.querySelector(".thin");
  if (row && row.getBoundingClientRect().height > 44) bad.push("the row of commands wraps");
  return [...new Set(bad)];
}

/** What says nothing, or says what a program says when it has nothing: a word of the code, a heading with nothing under it, a table with heads and no rows, a button with no name. */
export function hollow(): string[] {
  const bad: string[] = [];
  const shown = (el: Element): boolean => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const near = (el: Element): string => (el.closest("section, .head, .q, .col, .panel, [role=dialog]") as HTMLElement | null)?.innerText.replace(/\s+/g, " ").slice(0, 40) ?? "";
  const word = /\b(undefined|NaN|null|Infinity|Invalid Date)\b|\[object/;
  for (const root of document.querySelectorAll<HTMLElement>("[data-page], .top, .thin, [data-pane], [role=dialog], [role=menu]")) {
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      if (!shown(el)) continue;
      const own = [...el.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join(" ");
      for (const text of [own, el.getAttribute("aria-label") ?? "", el.dataset?.tip ?? "", el.dataset?.why ?? ""]) if (word.test(text)) bad.push(`it says ${text.trim().slice(0, 50)}`);
      if (/^H[1-4]$/.test(el.tagName) && !el.innerText.trim() && !el.querySelector("svg")) bad.push(`a heading with no words in ${near(el)}`);
      if (el.matches("section") && el.querySelector("h3") && ![...el.children].some((x) => !x.matches("h3") && shown(x))) bad.push(`nothing under ${el.innerText.trim()}`);
      if (el.matches("button") && !el.innerText.trim() && !el.getAttribute("aria-label") && !el.querySelector("svg, canvas, img")) bad.push(`a button with no name in ${near(el)}`);
      if (el.matches(".kv, .q") && ![...el.children].slice(1).some(shown)) bad.push(`nothing beside ${el.innerText.trim()}`);
      if (el.matches(".table") && el.getAttribute("aria-rowcount") === "0") bad.push(`the table ${el.getAttribute("aria-label")} has no rows`);
    }
  }
  return [...new Set(bad)];
}

/** The words of the page, or of one pane, without its commands and the ways to other pages. */
export function wordsOfPage(pane: string | null): string {
  const root = document.querySelector<HTMLElement>(pane ? `[data-pane="${pane}"]` : "[data-page]");
  if (!root) throw new Error(`There is no ${pane ?? "page"}`);
  const skip = [...root.querySelectorAll<HTMLElement>("[data-command], nav, .pane-head")];
  const was = skip.map((x) => x.style.display);
  for (const x of skip) x.style.display = "none";
  const text = root.innerText;
  skip.forEach((x, i) => { x.style.display = was[i]; });
  return text;
}

/** `why` is null where the command can act, and empty where it cannot and does not say why. */
export interface Shown { name: string; why: string | null; icon: string; tip: string; more: boolean }
/** Every command in sight, with its icon, its tip and why it cannot act. */
export function commandsShown(): Shown[] {
  const common = (x: HTMLElement) => ({ why: x.dataset.why ?? (x.getAttribute("aria-disabled") === "true" ? "" : null), icon: x.querySelector("svg")?.getAttribute("class") ?? "" });
  return [
    ...[...document.querySelectorAll<HTMLElement>("[data-command]")].filter((x) => x.getClientRects().length).map((x) => ({ ...common(x), name: x.dataset.command as string, tip: x.dataset.tip ?? "", more: false })),
    ...[...document.querySelectorAll<HTMLElement>(".menu [role^=menuitem]")].map((x) => { const name = x.querySelector(".grow")?.textContent ?? ""; return { ...common(x), name, tip: `${name}  ${x.querySelector("kbd")?.textContent ?? ""}`, more: true }; }),
  ];
}

/** Everything a click could have changed that a person sees. */
export const sight = (): string => [
  location.search, document.body.innerText, document.querySelectorAll("[role=dialog], [role=menu]").length, [...document.querySelectorAll("[aria-pressed]")].map((x) => x.getAttribute("aria-pressed")).join(),
  [...document.querySelectorAll<HTMLElement>("[data-zoom]")].map((x) => `${x.dataset.zoom}/${x.dataset.left}/${x.dataset.top}`).join(), document.querySelectorAll(".pane.shut").length,
].join("\n");
