/** The states of every page and pane, and where each is to be seen. */
import type { Here } from "../app/here";
import { once, type Program } from "../program";
import * as field from "./field";
import { agent, help } from "./panes";
import { notifications } from "./problems";
import { type State, type View, viewOf, viewKey } from "./state";
import * as work from "./work";

export * from "./state";
export { problemsOf } from "./problems";
export { type Step, firstStep, stepOf, stepToModel, stepToSubject } from "./steps";
export { carriers } from "./cells";
export { deedsIn, matchStates, rasterStates } from "./field";
export { alike, cloudInHand, firstImage, labelingsIn, queueInView, latest, latestOf, passesIn, measuredIn, resultTraitsIn, judgedAlike, methodsBeside, missesOf, neverSaw, pairIn, readerIn, readingNow, sideOf, sideIn, subjectOn, taught, tooClose, tooFew, treeIn, type Half, visitsFor, yearOfResult } from "./work";

type Reader = (p: Program, here: Here, v: View) => State[];
const PAGES: Record<string, Reader> = {
  views: field.views, "home/overview": field.overview, "home/orchards": field.orchards, "home/orchard": field.orchard, "home/plant": field.plant, "home/images": field.images, "home/traits": field.traits, "home/trait": field.trait,
  "home/reference": field.reference, "home/capture": field.capture, "home/plan": field.plan, "home/history": field.history, "home/files": field.files, "home/settings": field.settings,
  "annotate/image": work.canvas, "annotate/cloud": work.cloud, "annotate/queue": work.queue, "annotate/subjects": work.subjects, "annotate/labels": work.labels,
  "training/runs": work.runs, "training/run": work.run, "training/new": work.newRun, "training/models": work.models, "training/model": work.model,
  "inference/runs": work.inferences, "inference/new": work.newInference, "inference/predictions": work.predictions,
  "results/traits": work.results, "results/trait": work.result, "results/evaluation": work.evaluation, "results/selections": work.selections, "results/exports": work.exports,
  compare: work.compare, agent, notifications, help, search: () => [],
};

/** Everything a page or a pane says of the things it shows, where a person stands. */
export function statesOn(p: Program, here: Here, page = here.page): State[] {
  const key = `states/${page}/${here.of}/${here.at}/${here.subject}/${here.by}/${here.find}/${here.filter.join(",")}/${here.carry ?? ""}/${here.ask}/${here.about}/${viewKey(here)}`;
  return once(p, key, () => PAGES[page](p, here, viewOf(p, here)));
}
