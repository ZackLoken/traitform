/**
 * What Notifications holds, read once for the bell, the pane and Overview: the problems of the
 * last look, and the lines of History that say something completed or a problem was mended, with
 * how many came since the person's page last started.
 */
import { get, post } from "../api/request";
import { ROUTES } from "../api/routes";
import type { Change, Event, HistoryPage, ProblemsShown } from "../api/types.generated";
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

/** The problems, the lines, and how many lines are new. */
export function useNotified(): {
  problems: ProblemsShown | null;
  lines: HistoryPage | null;
  fresh: number;
} {
  const changed = useWindow((s) => s.problemsChanged);
  const person = useWindow((s) => s.person);
  const since = useWindow((s) => s.lastOpened);
  const problems = useLoaded(() => get<ProblemsShown>(ROUTES.getProblems), String(changed)).value;
  const lines = useLoaded(
    () => get<HistoryPage>(ROUTES.getNotifications),
    `${changed}|${person}`,
  ).value;
  const fresh = lines ? lines.lines.filter((line) => isNew(line, since)).length : 0;
  return { problems, lines, fresh };
}
