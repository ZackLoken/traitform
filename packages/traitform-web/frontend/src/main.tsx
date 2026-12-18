/** The page's start: the way in its address holds is taken, then the window is drawn into the
 *  page's root. A way in put into the address of the page once it is open loads nothing, so the
 *  page takes it and starts again. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";
import "./window.css";
import { enter } from "./api/request";
import { Window } from "./frame/Window";

const root = document.getElementById("root");
if (root === null) throw new Error("index.html holds no #root to draw the window into");
const drawn = createRoot(root);

void enter().then(() =>
  drawn.render(
    <StrictMode>
      <Window />
    </StrictMode>,
  ),
);

window.addEventListener("hashchange", () => {
  void enter().then((held) => {
    if (held) window.location.reload();
  });
});
