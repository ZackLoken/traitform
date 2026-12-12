import "./styles.css";

import { createRoot } from "react-dom/client";

import { App } from "./app/App";
import { readHere } from "./app/here";
import { listenForKeys } from "./app/keys";
import { start, startOver, useApp } from "./app/store";
import { front } from "./canvas/view";
import { changed, readNames, readPhotos } from "./program";
import { act } from "./app/act";
import { carriers } from "./states";

declare global {
  interface Window {
    /** What the walk reads: the program in memory, and where each state of it is to be seen. */
    mockup: { app: typeof useApp; carriers: () => ReturnType<typeof carriers>; changed: typeof changed; act: typeof act; startOver: typeof startOver; front: typeof front };
  }
}

async function open(): Promise<void> {
  const names = await readNames();
  start(names, await readPhotos(names, readHere(window.location.search).photos === "drawn"));
  listenForKeys();
  window.mockup = { app: useApp, carriers: () => carriers(useApp.getState().program), changed, act, startOver, front };
  await Promise.all([400, 500, 600].map((weight) => document.fonts.load(`${weight} 13px Archivo`)));
  createRoot(document.getElementById("root") as HTMLElement).render(<App />);
}
void open();
