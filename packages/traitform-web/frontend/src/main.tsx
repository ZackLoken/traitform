/** The page's start: the window, drawn into the page's root. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";
import "./window.css";
import { Window } from "./frame/Window";

const root = document.getElementById("root");
if (root === null) throw new Error("index.html holds no #root to draw the window into");

createRoot(root).render(
  <StrictMode>
    <Window />
  </StrictMode>,
);
