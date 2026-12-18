/**
 * The one place the page talks to the backend: every request, with the person working in its
 * header, and the window's one socket. A header every request carries is added in `headers`.
 */
import { OWN } from "../words";

import { ROUTES } from "./routes";
import { NOT_A_PERSON, PERSON_HEADER } from "./types.generated";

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

/** The headers every request carries: the person working, where one is. */
function headers(): Record<string, string> {
  return person === null ? {} : { [PERSON_HEADER]: person };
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

/** Open the window's one socket, calling `onMessage` with each frame it sends. */
export function openSocket(onMessage: (frame: unknown) => void): WebSocket {
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${scheme}://${window.location.host}${ROUTES.socketWsWindow}`);
  socket.addEventListener("message", (event: MessageEvent<string>) =>
    onMessage(JSON.parse(event.data)),
  );
  return socket;
}
