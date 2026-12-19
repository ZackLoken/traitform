/**
 * The backend's own answers in a component test: what the window's routes answered over the
 * made-up programs, as `tools/record_window_answers.py` recorded them. A request is answered with
 * the next answer recorded for it, the last again once they run out; a request with no person
 * working is answered as the backend answered one, where the route acts for a person; and a
 * request nothing was recorded for is refused and kept, so the test that made it fails.
 */
import { afterEach, expect, vi } from "vitest";

import { PERSON_HEADER } from "../api/types.generated";
import { forgetShared } from "../api/useLoaded";

import recordedJson from "./answers.generated.json";

/** One answer as it was recorded: the request, whether a person was working, and the answer. */
interface Recorded {
  method: string;
  path: string;
  params: Record<string, string | number | string[]>;
  person: boolean;
  status: number;
  headers?: Record<string, string>;
  body: unknown;
}

/** The made-up programs the answers were recorded over, a first run whose folder another
 *  application names before the page saves, the program in trouble with its drive still not
 *  connected and with it coming back before Retry, an empty program with more new lines than a
 *  page of Notifications holds, and an empty program asked by a page that holds no window key
 *  and takes one way in twice. */
export type Program =
  | "first"
  | "elsewhere"
  | "empty"
  | "small"
  | "unplugged"
  | "trouble"
  | "replugged"
  | "paged"
  | "unstarted";

const RECORDED = recordedJson as Record<Program, Recorded[]>;

/** One request the page sent: its method, address, headers and body. */
export interface Sent {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;
}

let unanswered: string[] = [];

afterEach(() => {
  const left = unanswered;
  unanswered = [];
  forgetShared();
  expect(left, "requests no answer was recorded for").toEqual([]);
});

/** Whether `query` holds what `params` names, each value as often, and nothing else. */
function asked(query: URLSearchParams, params: Recorded["params"]): boolean {
  const wanted = Object.entries(params).flatMap(([key, value]) =>
    (Array.isArray(value) ? value : [value]).map((one) => `${key}=${one}`),
  );
  const got = [...query.entries()].map(([key, value]) => `${key}=${value}`);
  return wanted.sort().join("&") === got.sort().join("&");
}

/** The answers of `program` recorded for the request `sent`, as its person stands. */
function answersFor(program: Program, sent: Sent): Recorded[] {
  const same = RECORDED[program].filter(
    (x) => x.method === sent.method && x.path === sent.path && asked(sent.query, x.params),
  );
  const nobody = same.filter((x) => !x.person);
  return PERSON_HEADER in sent.headers || !nobody.length ? same.filter((x) => x.person) : nobody;
}

/** The response `recorded` was. */
function responseOf(recorded: Recorded): Response {
  if (!recorded.headers)
    return new Response(JSON.stringify(recorded.body), {
      status: recorded.status,
      headers: { "Content-Type": "application/json" },
    });
  const kind = recorded.headers["content-type"] ?? "";
  const body = recorded.body as string;
  const bytes = kind.startsWith("text/")
    ? body
    : Uint8Array.from(atob(body), (x) => x.charCodeAt(0));
  return new Response(bytes, { status: recorded.status, headers: recorded.headers });
}

/** A socket that opens and closes nothing, as the window's one socket in a test. */
class StillSocket extends EventTarget {
  close(): void {}
}

/** Answer each request the page sends with what the backend answered over `program`, and
 *  return every request sent. */
export function served(program: Program): Sent[] {
  const calls: Sent[] = [];
  const used = new Map<Recorded, number>();
  vi.stubGlobal("WebSocket", StillSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init: RequestInit = {}) => {
      const [path, search = ""] = input.split("?");
      const sent: Sent = {
        method: init.method ?? "GET",
        path,
        query: new URLSearchParams(search),
        headers: (init.headers ?? {}) as Record<string, string>,
        body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      };
      calls.push(sent);
      const answers = answersFor(program, sent);
      if (!answers.length) {
        unanswered.push(`${sent.method} ${input}`);
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      const at = used.get(answers[0]) ?? 0;
      used.set(answers[0], at + 1);
      return Promise.resolve(responseOf(answers[Math.min(at, answers.length - 1)]));
    }),
  );
  return calls;
}

/** The body of the answer recorded over `program` to `method` `path` with `params`, its first
 *  where several were. */
export function answer<T>(
  program: Program,
  method: string,
  path: string,
  params: Recorded["params"] = {},
): T {
  const found = RECORDED[program].find(
    (x) =>
      x.method === method &&
      x.path === path &&
      x.person &&
      JSON.stringify(x.params) === JSON.stringify(params),
  );
  if (!found) throw new Error(`nothing was recorded for ${method} ${path} over ${program}`);
  return found.body as T;
}

/** The requests to `path` in `calls`. */
export const to = (calls: Sent[], path: string): Sent[] => calls.filter((x) => x.path === path);
