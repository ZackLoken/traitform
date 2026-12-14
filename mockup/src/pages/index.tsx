/** The component that draws each page. */
import { type ReactElement, useMemo } from "react";

import { noneInView } from "../app/listed";
import { useApp } from "../app/store";
import { viewKey } from "../states";
import { Labels, Queue, Subjects } from "./annotate";
import { CloudPage } from "./cloud";
import { Canvas } from "./image";
import { Compare } from "./compare";
import { Images } from "./images";
import { NoneInView } from "./kit";
import { Inferences, NewInference, Predictions } from "./inference";
import { CapturePlans, Files, History, Plan, SettingsPage } from "./office";
import { Orchard_, Orchards, Overview, Plant_, Projects } from "./project";
import { Evaluation_, Exports, Result_, Selections, Traits_ } from "./results";
import { References, Trait_, Traits } from "./traits";
import { Model_, Models, NewRun, Run_, Runs } from "./training";

/** Each page of `screens.yaml` and what draws it. */
const DRAWN_BY: Record<string, () => ReactElement | null> = {
  projects: Projects, "project/overview": Overview, "project/orchards": Orchards, "project/orchard": Orchard_, "project/plant": Plant_, "project/images": Images, "project/traits": Traits, "project/trait": Trait_, "project/reference": References,
  "project/capture": CapturePlans, "project/plan": Plan, "project/history": History, "project/files": Files, "project/settings": SettingsPage,
  "annotate/image": Canvas, "annotate/cloud": CloudPage, "annotate/queue": Queue, "annotate/subjects": Subjects, "annotate/labels": Labels,
  "training/runs": Runs, "training/run": Run_, "training/new": NewRun, "training/models": Models, "training/model": Model_,
  "inference/runs": Inferences, "inference/new": NewInference, "inference/predictions": Predictions,
  "results/traits": Traits_, "results/trait": Result_, "results/evaluation": Evaluation_, "results/selections": Selections, "results/exports": Exports, compare: Compare,
};
/** The page the address asks for, or another page, drawn beside it; a list page whose kind the view holds none of says so instead. */
export function Page({ at }: { at?: string }) {
  const own = useApp((s) => s.here.page);
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const page = at ?? own;
  const none = useMemo(() => noneInView(p, here, page), [p, viewKey(here), page]);
  if (none) return <NoneInView key={page} says={none} />;
  const Drawn = DRAWN_BY[page];
  return <Drawn key={page} />;
}
