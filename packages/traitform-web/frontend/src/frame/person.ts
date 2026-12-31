/** Who is working: the one way to start working as a person. */
import { post, workAs } from "../api/request";
import { ROUTES } from "../api/routes";
import type { Opened } from "../api/types.generated";
import { go, PERSON_KEY, tell, useWindow } from "../store";

import { spell } from "./picks";

/** Start working as `person`: kept in the browser, sent with every request from now on, told
 *  to History, and taken to their home view where the address picks nothing. */
export function startAs(person: string): void {
  localStorage.setItem(PERSON_KEY, person);
  workAs(person);
  useWindow.setState({ person, lastOpened: undefined });
  post<Opened>(ROUTES.postWindowOpened, {}).then(
    (opened) => {
      useWindow.setState({ lastOpened: opened.last_opened });
      if (!useWindow.getState().here.picks.length && opened.home_view.length)
        go({ picks: opened.home_view.map(spell) }, false);
    },
    (error: unknown) => tell(error),
  );
}
