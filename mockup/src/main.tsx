/** Starts the mockup: reads the names and photographs, draws the application, and gives the walk what it reads. */
import "./styles.css";

import { createRoot } from "react-dom/client";

import { App } from "./app/App";
import { type Here, readHere, NO_VIEW } from "./app/here";
import { listenForKeys } from "./app/keys";
import { settled } from "./app/places";
import { start, startOver, useApp } from "./app/store";
import { front } from "./canvas/view";
import { FORMS } from "./forms";
import { afresh, changed, type Program, readNames, readPhotos, resultOf, yearsOf, queueOf, type Waiting } from "./program";
import { act } from "./app/act";
import { PAGES } from "./design";
import { carriers, statesOn, wordsOf } from "./states";

declare global {
  interface Window {
    /** What the walk reads: the program in memory, and where each state of it is to be seen. */
    mockup: { app: typeof useApp; carriers: () => ReturnType<typeof carriers>; changed: typeof changed; act: typeof act; startOver: typeof startOver; front: typeof front; sayings: typeof sayings; forms: string[]; measured: typeof measured; valued: typeof valued; queue: () => Waiting[] };
  }
}

/** The most plants a trait has a value for in any year. */
const measured = (trait: string, p: Program): number => Math.max(0, ...yearsOf(p).map((y) => resultOf(p, trait, y).measured));
/** The plants that have a value for a trait in a year. */
const valued = (trait: string, year: number): string[] => resultOf(useApp.getState().program, trait, year).values.filter((x) => x.n !== null && !x.beyond).map((x) => x.plant.id);
/** All that every page and pane says of the program as it is, kept from before or worked out again. */
function sayings(again = false): Record<string, string[]> {
  const { program, here } = useApp.getState();
  const p = again ? afresh(program) : program;
  const own: Here = { ...here, ...NO_VIEW, of: undefined, at: undefined, subject: undefined, by: undefined, find: undefined, ask: undefined, about: undefined };
  return Object.fromEntries(PAGES.filter((x) => x.id !== "compare").map((x) => { const to = settled({ ...own, page: x.id }, p); return [x.id, to.page === x.id ? statesOn(p, to).map((s) => `${wordsOf(s)} ${s.on?.id ?? ""}`) : []]; }).concat(p.institution ? [["notifications", statesOn(p, own, "notifications").map(wordsOf)]] : []));
}

/** Read the names and photographs, then start the application. */
async function open(): Promise<void> {
  const names = await readNames();
  start(names, await readPhotos(names, readHere(window.location.search).photos === "drawn"));
  listenForKeys();
  window.mockup = { app: useApp, carriers: () => carriers(useApp.getState().program), changed, act, startOver, front, sayings, forms: Object.keys(FORMS), measured, valued, queue: () => queueOf(useApp.getState().program) };
  await Promise.all([400, 500, 600].map((weight) => document.fonts.load(`${weight} 13px Archivo`)));
  createRoot(document.getElementById("root") as HTMLElement).render(<App />);
}
void open();
