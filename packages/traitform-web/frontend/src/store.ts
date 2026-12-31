/**
 * What the window holds: where a person is, as the address keeps it, who is working, what the
 * backend said of the institution, and the messages of the window kept for Notifications.
 */
import { create } from "zustand";

import { Refused } from "./api/request";
import type { WindowShown } from "./api/types.generated";
import { OWN } from "./words";

/** The page Home opens on. */
export const HOME = "home/overview";
/** The page of the institution's files. */
export const FILES = "home/files";
/** The pages this window draws. */
const PAGES = [HOME, FILES] as const;
export type Page = (typeof PAGES)[number];

/** Where a person is, as the address holds it. */
export interface Here {
  page: Page;
  /** What is in view, each `kind:id`, or `year:<number>`. */
  picks: string[];
  /** The chips of the filter bars, each `list|field:value`. */
  filter: string[];
  /** The folder Files shows, `.` its own, and the file open in it. */
  folder: string;
  file: string | null;
}

/** Where the window is, read from its address. */
export function readHere(search: string): Here {
  const q = new URLSearchParams(search);
  const page = q.get("page");
  return {
    page: PAGES.find((x) => x === page) ?? HOME,
    picks: q.getAll("pick"),
    filter: q.getAll("filter"),
    folder: q.get("folder") ?? ".",
    file: q.get("file"),
  };
}

/** The address of `here`. */
export function addressOfHere(here: Here): string {
  const q = new URLSearchParams();
  if (here.page !== HOME) q.set("page", here.page);
  for (const pick of here.picks) q.append("pick", pick);
  for (const chip of here.filter) q.append("filter", chip);
  if (here.page === FILES && here.folder !== ".") q.set("folder", here.folder);
  if (here.page === FILES && here.file) q.set("file", here.file);
  const said = q.toString();
  return said ? `?${said}` : window.location.pathname;
}

/** A message of the window itself: a refusal it met, a request that failed, or what a command
 *  found. */
export interface Message {
  id: number;
  at: string;
  says: string;
  /** Whether the backend did not answer at all. */
  unanswered: boolean;
}

interface Held {
  here: Here;
  shown: WindowShown | null;
  /** The person working, by id, or nobody yet. */
  person: string | null;
  /** When the person's page last started before this one, or never; not known until the
   *  backend is told this one started. */
  lastOpened: string | null | undefined;
  messages: Message[];
  /** Whether the backend stopped answering, until it answers again. */
  lost: boolean;
  /** What the backend said when it took no key from this window, which the page then shows in
   *  the window's place. */
  shut: string | null;
  /** Counts up each time a socket says the list of problems changed. */
  problemsChanged: number;
  /** Counts up each time the person saves a view. */
  viewsSaved: number;
  panelOpen: boolean;
}

/** Where the browser keeps whether the panel of ladders was left open. */
const PANEL_KEY = "traitform/ladder-panel";
/** Where the browser keeps the person working. */
export const PERSON_KEY = "traitform/person";

export const useWindow = create<Held>(() => ({
  here: readHere(window.location.search),
  shown: null,
  person: null,
  lastOpened: undefined,
  messages: [],
  lost: false,
  shut: null,
  problemsChanged: 0,
  viewsSaved: 0,
  panelOpen: localStorage.getItem(PANEL_KEY) !== "collapsed",
}));

/** Go to `to`, the rest of where the window is as it stands; `push` keeps the step for Back. */
export function go(to: Partial<Here>, push = true): void {
  const here = { ...useWindow.getState().here, ...to };
  useWindow.setState({ here });
  const address = addressOfHere(here);
  if (push) window.history.pushState(null, "", address);
  else window.history.replaceState(null, "", address);
}

/** Open or collapse the panel of ladders, and keep that for the next visit. */
export function togglePanel(open = !useWindow.getState().panelOpen): void {
  useWindow.setState({ panelOpen: open });
  localStorage.setItem(PANEL_KEY, open ? "open" : "collapsed");
}

let told = 0;

/** Keep `says` for Notifications, newest first; `unanswered` where the backend did not answer. */
function keep(says: string, unanswered: boolean): void {
  told += 1;
  useWindow.setState(({ messages }) => ({
    messages: [{ id: told, at: new Date().toISOString(), says, unanswered }, ...messages],
  }));
}

/** The status the backend refuses a request with when it takes no key from it. */
const NO_KEY = 401;

/** Keep what went wrong with a request for Notifications, and answer its sentence: the
 *  refusal's, or that the backend does not answer. A refusal for the window's key shuts the
 *  window on its sentence. */
export function tell(error: unknown): string {
  const refused = error instanceof Refused;
  const says = refused ? error.message : OWN.lost;
  keep(says, !refused);
  useWindow.setState(({ shut }) => ({
    lost: !refused,
    shut: refused && error.status === NO_KEY ? says : shut,
  }));
  return says;
}

/** Keep for Notifications what a command the person gave found, in the words `says`, in place of
 *  a message that says the same. */
export function notice(says: string): void {
  useWindow.setState(({ messages }) => ({ messages: messages.filter((x) => x.says !== says) }));
  keep(says, false);
}

/** Take the message `id` out of Notifications. */
export function dismiss(id: number): void {
  useWindow.setState(({ messages }) => ({ messages: messages.filter((x) => x.id !== id) }));
}
