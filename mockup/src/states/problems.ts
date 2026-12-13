/** The problems of a program and the notifications. */
import type { To } from "../app/here";
import { cellOf } from "../design";
import { day, index, once, pageOf, type Program, resultOf, yearsOf } from "../program";
import { exports, inferences, models, runs } from "./work";
import { files, images, orchards, settings, traits } from "./field";
import { st, type State, viewOf, when } from "./state";

/** What is wrong in the program, gathered from the pages that show it, the worst first. One cause is one line. */
export const problemsOf = (p: Program): State[] =>
  once(p, "problems", () => {
    if (!p.open) return [];
    const here = { page: "project/images", orchards: [], years: [], panes: [], version: 3, layout: "A", program: p.id, theme: "dark", photos: "all" } as const;
    const all = { ...here, orchards: [] as string[], years: [] as number[], panes: [] as string[] };
    const v = viewOf(p, all);
    const away = p.datasets.filter((d) => d.state === "no drive");
    const waits = p.traits.filter((t) => p.captures.some((c) => away.some((d) => d.id === c.dataset) && index(p).subject.get(t.subject ?? "")?.scene === c.scene)).flatMap((t) => yearsOf(p).filter((y) => resultOf(p, t.id, y).measured)).length;
    const told: [(State | undefined)[], To][] = [
      [settings(p), { page: "project/settings" }], [images(p, all, v), { page: "project/images" }], [orchards(p, all, v), { page: "project/orchards" }], [traits(p), { page: "project/traits" }],
      [runs(p), { page: "training/runs" }], [models(p), { page: "training/models" }], [inferences(p, all, v), { page: "inference/runs" }], [exports(p, all, v), { page: "results/exports" }], [files(p), { page: "project/files" }],
    ];
    return [
      ...when(away.length, "Problem/one cause that holds up many things", { n: [away.length, waits] }),
      ...when(p.system.diskLeft < 10, "This computer/drive nearly full", { n: p.system.diskLeft }),
      ...told.flatMap(([states, go]) => states.flatMap((s) => (s && isProblem(s) ? [{ ...s, go: s.on ? { ...go, of: s.on.id } : (s.go ?? go) }] : []))),
    ];
  });

/** States that are in trouble and yet no problem to be told of: they are met where they stand. */
const QUIET = ["Dataset/not_found", "Inference run/left some out", "Export/cannot be sent", "Export/calculated", "Export/the database keeps", "Trait/no place", "/same_name", "Trait/not_found", "Accession/", "Family/"];
/** Whether a state says something is wrong. */
const isProblem = (s: State): boolean => cellOf(s.key).in === "trouble" && !s.title && !QUIET.some((q) => s.key.includes(q));

/** The states of the notifications pane. */
export const notifications = (p: Program): State[] => {
  const n = problemsOf(p).length;
  const fresh = p.events.filter((e) => e.isNew).length;
  return [
    ...when(!n && !fresh, "Notification/none"), ...when(n === 1, "Problem/one", { n }), ...when(n > 1, "Problem/many", { n }, { go: problemsOf(p)[0]?.go }), ...problemsOf(p),
    ...when(fresh === 1, "Notification/one", { n: fresh }), ...when(fresh > 1, "Notification/many", { n: fresh }), ...when(p.events.some((e) => !e.isNew), "Notification/changed", {}, { title: true }),
    ...p.fixed.map((f) => st("Problem/changed", { date: day(f.on) }, { go: pageOf(p, f.of) })),
  ];
};
