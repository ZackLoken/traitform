import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { enter, get, WINDOW_KEY, workAs } from "./api/request";
import { ROUTES } from "./api/routes";
import { type Entered, SOCKET_PROTOCOL, WAY_IN_PREFIX } from "./api/types.generated";
import { ASK_AGAIN_MS } from "./frame/socket";
import { Window } from "./frame/Window";
import { useWindow } from "./store";
import { answer, served, to } from "./test/recorded";

/** The window key the backend answered a way in with. */
const KEY = answer<Entered>("unstarted", "POST", "/api/enter").key;
/** What the backend told a page that sent it no key. */
const REFUSED = answer<{ detail: string }>("unstarted", "GET", "/api/window").detail;

/** A socket that keeps what it was opened with and closes when a test says so. */
class HeldSocket extends EventTarget {
  static opened: HeldSocket[] = [];
  constructor(
    readonly url: string,
    readonly protocols: string[],
  ) {
    super();
    HeldSocket.opened.push(this);
  }
  close(): void {}
}

/** Close the page's latest socket, as a backend that ended does. */
function closeLatest(): void {
  act(() => {
    HeldSocket.opened[HeldSocket.opened.length - 1].dispatchEvent(new Event("close"));
  });
}

/** Put a way in holding `code` in the page's address, after where the window is. */
function arriveBy(code: string): void {
  window.history.replaceState(null, "", `/?page=home/files#${WAY_IN_PREFIX}${code}`);
}

beforeEach(() => {
  useWindow.setState(useWindow.getInitialState(), true);
  workAs(null);
  HeldSocket.opened = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the way in", () => {
  it("is taken out of the address and exchanged for the key the browser keeps", async () => {
    const calls = served("unstarted");
    arriveBy("a-code");

    expect(await enter()).toBe(true);

    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?page=home/files");
    expect(to(calls, ROUTES.postEnter).map((x) => x.body)).toEqual([{ code: "a-code" }]);
    expect(localStorage.getItem(WINDOW_KEY)).toBe(KEY);
  });

  it("leaves the kept key as it was when the backend does not take it", async () => {
    const calls = served("unstarted");
    arriveBy("a-code");
    await enter();

    arriveBy("a-code");
    await enter();

    expect(to(calls, ROUTES.postEnter)).toHaveLength(2);
    expect(window.location.hash).toBe("");
    expect(localStorage.getItem(WINDOW_KEY)).toBe(KEY);
  });

  it("asks nothing where the address holds none", async () => {
    const calls = served("unstarted");
    window.history.replaceState(null, "", "/#elsewhere");

    expect(await enter()).toBe(false);

    expect(calls).toEqual([]);
    expect(window.location.hash).toBe("#elsewhere");
  });

  it("leaves the kept key as it was when the backend gives no answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    localStorage.setItem(WINDOW_KEY, KEY);
    arriveBy("a-code");

    await expect(enter()).resolves.toBe(true);

    expect(window.location.hash).toBe("");
    expect(localStorage.getItem(WINDOW_KEY)).toBe(KEY);
  });
});

describe("the window's key", () => {
  it("rides every request once the browser keeps it, and none before", async () => {
    const calls = served("small");

    await get(ROUTES.getWindow);
    localStorage.setItem(WINDOW_KEY, KEY);
    await get(ROUTES.getWindow);

    expect(to(calls, ROUTES.getWindow).map((x) => x.headers.Authorization)).toEqual([
      undefined,
      `Bearer ${KEY}`,
    ]);
  });

  it("opened with none, the page says what the backend refused it with and nothing else", async () => {
    served("unstarted");
    vi.stubGlobal("WebSocket", HeldSocket);
    render(<Window />);

    expect(await screen.findByRole("alert")).toHaveTextContent(REFUSED);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(HeldSocket.opened).toEqual([]);
  });
});

describe("the window's socket", () => {
  /** Show the small program's window with the key kept; return once its socket is open. */
  async function opened(): Promise<void> {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    served("small");
    vi.stubGlobal("WebSocket", HeldSocket);
    localStorage.setItem(WINDOW_KEY, KEY);
    render(<Window />);
    await waitFor(() => expect(HeldSocket.opened).toHaveLength(1));
  }

  it("is opened with the key beside the protocol's name", async () => {
    await opened();

    expect(HeldSocket.opened[0].url).toContain(ROUTES.socketWsWindow);
    expect(HeldSocket.opened[0].protocols).toEqual([SOCKET_PROTOCOL, KEY]);
  });

  it("is opened again once the backend answers for the window", async () => {
    await opened();
    const calls = served("small");
    vi.stubGlobal("WebSocket", HeldSocket);

    closeLatest();
    expect(useWindow.getState().lost).toBe(true);
    expect(to(calls, ROUTES.getWindow)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS);

    await waitFor(() => expect(HeldSocket.opened).toHaveLength(2));
    expect(to(calls, ROUTES.getWindow)).toHaveLength(1);
    expect(useWindow.getState().shut).toBeNull();
  });

  it("is not opened again after a refusal, which the page shows in the window's place", async () => {
    await opened();
    const calls = served("unstarted");
    vi.stubGlobal("WebSocket", HeldSocket);

    closeLatest();
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS);

    expect(await screen.findByRole("alert")).toHaveTextContent(REFUSED);
    expect(screen.queryByRole("navigation")).toBeNull();
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS * 3);
    expect(to(calls, ROUTES.getWindow)).toHaveLength(1);
    expect(HeldSocket.opened).toHaveLength(1);
  });

  it("goes on asking while the backend gives no answer", async () => {
    await opened();
    const asked = vi.fn((_address: string) => Promise.reject(new TypeError("Failed to fetch")));
    vi.stubGlobal("fetch", asked);

    closeLatest();
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS * 3);

    expect(asked.mock.calls.map(([address]) => address)).toEqual([
      ROUTES.getWindow,
      ROUTES.getWindow,
      ROUTES.getWindow,
    ]);
    expect(useWindow.getState()).toMatchObject({ lost: true, shut: null });
    expect(HeldSocket.opened).toHaveLength(1);

    served("small");
    vi.stubGlobal("WebSocket", HeldSocket);
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS);
    await waitFor(() => expect(HeldSocket.opened).toHaveLength(2));
  });
});
