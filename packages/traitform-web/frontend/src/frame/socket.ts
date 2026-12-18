/**
 * The window's one socket, kept open: what the page does when it closes, which a browser gives
 * no reason for.
 */
import { get, openSocket, Refused } from "../api/request";
import { ROUTES } from "../api/routes";
import type { WindowShown } from "../api/types.generated";
import { tell, useWindow } from "../store";

/** How long the page waits before it asks whether the backend answers again. Provisional: no
 *  measurement sets it, and a backend takes seconds to start. */
export const ASK_AGAIN_MS = 2000;

/** Keep the window's socket open until the function this returns is called. After each close
 *  the page asks the backend for the window: an answer opens the socket again, a refusal from
 *  400 to 499 ends the asking and is told, and with no answer it asks again, since the backend
 *  may be starting. */
export function keepSocket(): () => void {
  let stopped = false;
  let waiting: number | undefined;
  let socket: WebSocket;
  const ask = () => {
    get<WindowShown>(ROUTES.getWindow).then(
      () => {
        if (!stopped) open();
      },
      (error: unknown) => {
        if (stopped) return;
        if (error instanceof Refused && error.status < 500) tell(error);
        else waiting = window.setTimeout(ask, ASK_AGAIN_MS);
      },
    );
  };
  const open = () => {
    socket = openSocket(() =>
      useWindow.setState(({ problemsChanged }) => ({ problemsChanged: problemsChanged + 1 })),
    );
    socket.addEventListener("open", () => useWindow.setState({ lost: false }));
    socket.addEventListener("close", () => {
      if (stopped) return;
      useWindow.setState({ lost: true });
      waiting = window.setTimeout(ask, ASK_AGAIN_MS);
    });
  };
  open();
  return () => {
    stopped = true;
    window.clearTimeout(waiting);
    socket.close();
  };
}
