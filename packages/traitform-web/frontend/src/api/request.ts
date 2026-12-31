/**
 * The one place the page talks to the backend: the way in it takes, every request, with the
 * window's key and the person working in its headers, and the window's one socket. A header
 * every request carries is added in `headers`.
 */
import { OWN } from "../words";

import { ROUTES } from "./routes";
import {
  type Entered,
  NOT_A_PERSON,
  PERSON_HEADER,
  SOCKET_PROTOCOL,
  WAY_IN_PREFIX,
} from "./types.generated";

/** A request the backend refused: its status and the sentence it gave. */
export class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let person: string | null = null;

/** Send the person ``id`` names with every request from now on, or nobody. */
export function workAs(id: string | null): void {
  person = id;
}

/** Where the browser keeps the window's key, for this page's origin alone. */
export const WINDOW_KEY = "traitform/window-key";

/** The headers every request carries: the window's key, and the person working, where one is. */
function headers(): Record<string, string> {
  const key = localStorage.getItem(WINDOW_KEY);
  return {
    ...(key === null ? {} : { Authorization: `Bearer ${key}` }),
    ...(person === null ? {} : { [PERSON_HEADER]: person }),
  };
}

/** Take the way in the address holds, where it holds one: take it out of the address, and keep
 *  the window key the backend answers it with. A way in the backend does not take, or gives no
 *  answer to, leaves the key the browser keeps as it was. Answers whether the address held one. */
export async function enter(): Promise<boolean> {
  const held = window.location.hash.slice(1);
  if (!held.startsWith(WAY_IN_PREFIX)) return false;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  try {
    const answer = await fetch(ROUTES.postEnter, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: held.slice(WAY_IN_PREFIX.length) }),
    });
    if (answer.ok) localStorage.setItem(WINDOW_KEY, ((await answer.json()) as Entered).key);
  } catch {
    // With no answer the window's own first request says the backend does not answer.
  }
  return true;
}

/** A query: each value once, or a list of them sent as that key again for each. */
export type Query = Record<string, string | number | null | undefined | readonly string[]>;

/** The address of `route` with `query`, a value of nothing left out. */
export function addressOf(route: string, query: Query = {}): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined) continue;
    for (const one of typeof value === "object" ? value : [String(value)]) q.append(key, one);
  }
  const said = q.toString();
  return said ? `${route}?${said}` : route;
}

/** The sentence a refusal's body gives. A request the backend could not read says so, and one
 *  that named nobody working says to choose who is; anything else says it was not done. */
async function refusalOf(response: Response): Promise<Refused> {
  let said: string = OWN.failed;
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") said = body.detail;
    else if (Array.isArray(body.detail))
      said = (body.detail as { loc?: unknown }[]).some(
        (x) => Array.isArray(x.loc) && x.loc.includes(PERSON_HEADER),
      )
        ? NOT_A_PERSON
        : OWN.unread;
  } catch {
    // A body that is no JSON says it was not done.
  }
  return new Refused(response.status, said);
}

/** Answer the response to a request, refusing (`Refused`) any status but success. */
async function sent(route: string, init: RequestInit, query?: Query): Promise<Response> {
  const response = await fetch(addressOf(route, query), {
    ...init,
    headers: { ...headers(), ...(init.headers as Record<string, string> | undefined) },
  });
  if (!response.ok) throw await refusalOf(response);
  return response;
}

/** Read `route` as JSON. */
export async function get<T>(route: string, query?: Query): Promise<T> {
  return (await (await sent(route, {}, query)).json()) as T;
}

/** Post `body` to `route` as JSON, and read its answer. */
export async function post<T>(route: string, body?: unknown): Promise<T> {
  const response = await sent(route, {
    method: "POST",
    ...(body === undefined
      ? {}
      : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  });
  return (await response.json()) as T;
}

/** Read `route` as bytes, with the parts of it `range` names where it names any. */
export async function blob(route: string, query?: Query, range?: string): Promise<Blob> {
  return (await sent(route, range ? { headers: { Range: range } } : {}, query)).blob();
}

/** Read `route` whole and hand it to the browser to save as `name`. */
export async function download(route: string, query: Query, name: string): Promise<void> {
  const url = URL.createObjectURL(await blob(route, query));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Open the window's one socket, calling `onMessage` with each frame it sends. The window's key
 *  goes beside the protocol's name, the one thing a page can set on a socket. */
export function openSocket(onMessage: (frame: unknown) => void): WebSocket {
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  const key = localStorage.getItem(WINDOW_KEY);
  const socket = new WebSocket(
    `${scheme}://${window.location.host}${ROUTES.socketWsWindow}`,
    key === null ? [SOCKET_PROTOCOL] : [SOCKET_PROTOCOL, key],
  );
  socket.addEventListener("message", (event: MessageEvent<string>) =>
    onMessage(JSON.parse(event.data)),
  );
  return socket;
}
