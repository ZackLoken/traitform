/**
 * The one place the page talks to the backend: every request, with the person working in its
 * header, and the window's one socket. A header every request carries is added in `headers`.
 */
import { ROUTES } from "./routes";
import { PERSON_HEADER } from "./types.generated";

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

/** The sentence a refusal's body gives, or the status's own words where it gives none. */
async function refusalOf(response: Response): Promise<Refused> {
  let said = response.statusText;
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") said = body.detail;
    else if (Array.isArray(body.detail))
      said = (body.detail as { msg?: unknown }[]).map((x) => String(x.msg)).join("; ");
  } catch {
    // A body that is no JSON leaves the status's words.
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

/** Open the window's one socket, calling `onMessage` with each frame it sends. */
export function openSocket(onMessage: (frame: unknown) => void): WebSocket {
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${scheme}://${window.location.host}${ROUTES.socketWsWindow}`);
  socket.addEventListener("message", (event: MessageEvent<string>) =>
    onMessage(JSON.parse(event.data)),
  );
  return socket;
}
