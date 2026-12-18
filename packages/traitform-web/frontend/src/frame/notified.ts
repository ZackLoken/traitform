/**
 * What Notifications holds, read once for the bell, the pane and Overview: the problems of the
 * last look, and the lines of History that say something completed or a problem was mended, with
 * how many came since the person's page last started.
 */
import { get, post } from "../api/request";
import { ROUTES } from "../api/routes";
import {
  type Change,
  type Event,
  type HistoryPage,
  NOTIFICATIONS_PAGE,
  type ProblemsShown,
} from "../api/types.generated";
import { useLoaded } from "../api/useLoaded";
import { tell, useWindow } from "../store";

/** The field of the notifications list that says whether a line came since the person last
 *  came, and its value for one that did. */
export const WHEN = "when";
export const NEW = "new";

/** Look again for problems, and say whether the backend answered. */
export function retry(): void {
  post<ProblemsShown>(ROUTES.postProblemsRetry, {}).then(
    () =>
      useWindow.setState(({ problemsChanged }) => ({
        problemsChanged: problemsChanged + 1,
        lost: false,
      })),
    (error: unknown) => tell(error),
  );
}

/** Whether `line` came since the time `since` the person's page last started, or ever. */
export const isNew = (line: Change | Event, since: string | null): boolean =>
  since === null || line.at > since;

/** What Notifications holds: the problems, the lines, and how many of the lines are new. */
export interface Notified {
  problems: ProblemsShown;
  lines: (Change | Event)[];
  fresh: number;
}

/** Read the problems, and the lines page by page, newest first, until a page reaches a line
 *  from before `since` or is the last, so that every new line is read and counted. */
async function notified(since: string | null): Promise<Notified> {
  const problems = await get<ProblemsShown>(ROUTES.getProblems);
  let page = await get<HistoryPage>(ROUTES.getNotifications);
  const lines = [...page.lines];
  while (
    page.lines.length === NOTIFICATIONS_PAGE &&
    isNew(page.lines[page.lines.length - 1], since)
  ) {
    page = await get<HistoryPage>(ROUTES.getNotifications, { before: page.ended_at });
    lines.push(...page.lines);
  }
  return { problems, lines, fresh: lines.filter((line) => isNew(line, since)).length };
}

/** What Notifications holds, read once for every part of the page that shows it, and nothing
 *  until the backend says when the person's page last started. */
export function useNotified(): Notified | null {
  const changed = useWindow((s) => s.problemsChanged);
  const person = useWindow((s) => s.person);
  const since = useWindow((s) => s.lastOpened);
  return useLoaded(
    () => (since === undefined ? Promise.resolve(null) : notified(since)),
    `${changed}|${person}|${since}`,
    "notified",
  ).value;
}
