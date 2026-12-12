import { createRoot } from "react-dom/client";

import { buildContent, readNames } from "../content/build";
import type { Content, ProjectType } from "../content/types";

import { cloud } from "./cloud";
import { models } from "./models";
import { open } from "./open";
import { plan } from "./plan";
import { HELD } from "./project";
import { result } from "./result";
import { review } from "./review";
import { setup } from "./setup";
import { type Frame, Shell } from "./shell";
import { versions } from "./versions";
import { wrong } from "./wrong";

const asked = new URLSearchParams(location.search);
const layout = asked.get("layout") ?? "a";
/** Each hard moment with the kind of project it is drawn for. */
const SCREENS: Record<string, [(c: Content, layout: string) => Frame, ProjectType]> = {
  review: [review, "states"],
  wrong: [wrong, "states"],
  result: [result, "sizes"],
  models: [models, "sizes"],
  versions: [versions, "sizes"],
  setup: [setup, "mosaic"],
  open: [open, "mosaic"],
  plan: [plan, "rating"],
  cloud: [cloud, "mosaic"],
};
const [draw, type] = SCREENS[asked.get("page") ?? "wrong"];

readNames()
  .then((names) => buildContent(names, type))
  .then((c) => createRoot(document.getElementById("root") as HTMLElement).render(<Shell c={c} layout={layout} frame={draw(c, layout)} held={HELD[type]} />));
