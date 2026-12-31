/** What every component test runs over: jest-dom's matchers, a clean page, and the browser
 *  calls jsdom lacks that the dock and Radix make. */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

/** A ResizeObserver that never reports, since jsdom lays nothing out. */
class StillObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= StillObserver;

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});
