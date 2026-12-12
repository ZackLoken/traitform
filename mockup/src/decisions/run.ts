import { bounds } from "../content/outline";
import { drawSides } from "../content/sides";
import { datesOf, isLabel, many, type Ref, ref, shortDate, type Words } from "../content/types";
import { labelsOn, openLabels, photosOfDates } from "../select";
import type { State } from "../store";
import { tableOf } from "../tables";
import type { DecisionSpec, FactTable, Values } from "./types";

/** The decisions of a training run. Each fact is worked out from the things in the store. */

const photosIn = (s: State, v: Values) =>
  photosOfDates(s.content, (v.dates as string[] | undefined) ?? []);

/** The subject with the most labels, which a run learns. */
const learned = (s: State) => s.content.subjects[0];

/** The long side of every label of the project's first subject, smallest first. */
function labelSizes(s: State, v: Values): number[] {
  return photosIn(s, v)
    .flatMap((p) => p.shapes.filter((x) => isLabel(x) && x.subject === learned(s).id))
    .map((x) => Math.max(bounds(x)[2], bounds(x)[3]))
    .sort((a, b) => a - b);
}

const at = (sorted: number[], share: number) =>
  Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0);

const sizeTable = (s: State): FactTable => ({
  title: `${learned(s).name} sizes`,
  columns: ["Date", "Labels", "Smallest, px", "Half are over, px", "Largest, px"],
  rows: datesOf(s.content).map((d) => {
    const sizes = labelSizes(s, { dates: [d] });
    return [ref("date", d), sizes.length, at(sizes, 0), at(sizes, 0.5), at(sizes, 1)];
  }),
});

/** The last run that ended well, its best round, and its rounds as a table. */
function lastRun(s: State) {
  const run = s.content.runs.findLast((r) => r.ended?.how === "finished" && r.rounds.length);
  if (!run) return null;
  const table: FactTable = {
    title: `${run.name}, round by round`,
    columns: ["Round", "Score on checking photos", "Minutes"],
    rows: run.rounds,
  };
  return {
    of: ref("run", run.id),
    table,
    best: run.rounds.reduce((a, b) => (b[1] > a[1] ? b : a)),
    last: run.rounds[run.rounds.length - 1],
    decided: s.content.decisions.filter((d) => d.of.id === run.id),
  };
}

const NONE: Words = ["No earlier run to judge by."];

/** The learning rates over which the loss of the last range test fell, and the test itself. */
function rangeTest(s: State) {
  const file = s.content.files.find((f) => f.table?.columns[1] === "Loss");
  if (!file?.table) return null;
  const { rows } = file.table;
  const least = rows.reduce((a, b) => (b[1] < a[1] ? b : a));
  return { of: ref("file", file.id) as Ref, from: rows[0][0], to: least[0] };
}

export const RUN_DECISIONS: DecisionSpec[] = [
  {
    id: "learns",
    name: "What it learns from",
    fields: [
      {
        id: "dates",
        name: "Dates",
        kind: "table",
        columns: ["Date", "Photos", "By a person", "Not ruled on"],
        rows: (s) =>
          datesOf(s.content).map((d) => {
            const photos = s.content.photos.filter((p) => p.date === d);
            const labels = photos.flatMap(labelsOn);
            const open = photos.reduce((n, p) => n + openLabels(p, s.content.person), 0);
            return { key: d, cells: [shortDate(d), photos.length, labels.length - open, open] };
          }),
        fact: (s) => ({
          text: [
            ref("subject", learned(s).id),
            " is the one subject with enough labels to learn from.",
          ],
        }),
      },
      {
        id: "whose",
        name: "Whose labels",
        kind: "choice",
        choices: (s) => {
          const model = s.content.models.findLast((m) => m.run);
          const set = s.content.sets.findLast((x) => x.model === model?.id);
          return [
            { key: "person", label: "Made or ruled on by a person" },
            { key: "agent", label: "Those, and the agent's not ruled on" },
            {
              key: "model",
              label: `Those, and ${model?.name}'s at ${set?.confidence}, ${shortDate(set?.made.on ?? "")}`,
            },
          ];
        },
        fact: (s, v) => {
          const { person } = s.content;
          const photos = photosIn(s, v);
          const open = photos.reduce((n, p) => n + openLabels(p, person), 0);
          const all = photos.flatMap(labelsOn).length;
          const left = photos.filter((p) => labelsOn(p).length > openLabels(p, person));
          const table = tableOf(
            s.content,
            photos.map((p) => ref("photo", p.id)),
          );
          return {
            text: [
              `A person made or ruled on ${all - open} of ${all}, on ${many(left.length, "photo")}.`,
            ],
            table: { title: "Labels by photo", ...table },
          };
        },
      },
    ],
  },
  {
    id: "sides",
    name: "Which photos train, check and are held back",
    fields: [
      {
        id: "split",
        name: "Photos that check the model",
        kind: "choice",
        choices: (s) => [
          { key: "plant", label: `Whole ${s.content.about.plants}, drawn at random` },
          { key: "date", label: "The latest date with every label ruled on" },
          { key: "photo", label: "Single photos, drawn at random" },
        ],
        fact: (s, v) => {
          const photos = photosIn(s, v);
          const sides = Object.values(drawSides(photos, s.content.person));
          const on = (side: string) => sides.filter((x) => x === side).length;
          const barred = photos.filter((p) => openLabels(p, s.content.person)).length;
          return {
            text: [
              `${on("train")} would train, ${on("check")} check and ${on("held")} be held back. On ${barred} of those that train a label is not ruled on, so they never check a model.`,
            ],
            table: {
              title: "Photos and their plants",
              columns: ["Photo", "Date", "Plant", "May check the model"],
              rows: photos.map((p) => [
                ref("photo", p.id),
                ref("date", p.date),
                p.plant ? ref("plant", p.plant) : "",
                openLabels(p, s.content.person) ? "No" : "Yes",
              ]),
            },
          };
        },
      },
    ],
  },
  {
    id: "tiles",
    name: "Tile size and overlap",
    fields: [
      {
        id: "tile",
        name: "Tile size",
        kind: "choice",
        choices: () => [512, 768, 1024, 1536].map((n) => ({ key: `${n}`, label: `${n} px` })),
        fact: (s, v) => {
          const sizes = labelSizes(s, v);
          return {
            text: [
              `Half of the labels are over ${at(sizes, 0.5)} px long, the largest ${at(sizes, 1)} px.`,
            ],
            table: sizeTable(s),
          };
        },
      },
      {
        id: "overlap",
        name: "Overlap",
        kind: "choice",
        choices: () => [64, 128, 256].map((n) => ({ key: `${n}`, label: `${n} px` })),
        fact: (s, v) => {
          const sizes = labelSizes(s, v);
          const over = (px: number) => sizes.filter((n) => n > px).length;
          return {
            text: [
              `${over(64)} labels are longer than 64 px, ${over(128)} than 128 and ${over(256)} than 256.`,
            ],
            table: sizeTable(s),
          };
        },
      },
    ],
  },
  {
    id: "changes",
    name: "Changes allowed to photos in training",
    fields: [
      {
        id: "changes",
        name: "Changes allowed in training",
        kind: "checks",
        choices: () => [
          { key: "mirror", label: "Mirror" },
          { key: "light", label: "Brightness" },
          { key: "scale", label: "Larger, smaller" },
          { key: "blur", label: "Slight blur" },
          {
            key: "flip",
            label: "Upside down",
            off: "The project says its photos are taken upright",
          },
          { key: "color", label: "Color", off: "The project says color tells its values apart" },
        ],
        fact: () => ({
          text: ["The project says: photos taken upright, light that changes, color that matters."],
        }),
      },
    ],
  },
  {
    id: "model",
    name: "The model and its sizes",
    fields: [
      {
        id: "model",
        name: "Model",
        kind: "choice",
        choices: () => [
          { key: "faster", label: "Faster R-CNN, ResNet-50" },
          { key: "retina", label: "RetinaNet, ResNet-50" },
          { key: "mask", label: "Mask R-CNN, ResNet-50, for outlines" },
        ],
        fact: (s, v) => {
          const labels = photosIn(s, v).flatMap(labelsOn);
          const last = lastRun(s);
          const used = last?.decided.find((d) => d.name === "Model")?.value;
          const outlines = labels.filter((x) => x.polygon).length;
          return {
            text: [
              `${labels.length - outlines} labels are boxes and ${outlines} are outlines.`,
              ...(last && used ? [" ", last.of, ` used ${used}.`] : []),
            ],
            table: sizeTable(s),
          };
        },
      },
    ],
  },
  {
    id: "pace",
    name: "How fast and how long to train, and what stops it",
    fields: [
      {
        id: "rate",
        name: "Learning rate",
        kind: "number",
        placeholder: "0.0002 to 0.004",
        low: 0.0002,
        high: 0.004,
        fact: (s) => {
          const test = rangeTest(s);
          if (!test) return { text: ["No range test was made yet."] };
          return { text: ["In ", test.of, ` the loss fell from ${test.from} to ${test.to}.`] };
        },
      },
      {
        id: "rounds",
        name: "Most rounds",
        kind: "number",
        placeholder: "1 to 200",
        low: 1,
        high: 200,
        fact: (s) => {
          const run = lastRun(s);
          if (!run) return { text: NONE };
          const pace = Math.round(run.last[2] / run.last[0]);
          return {
            text: [run.of, ` took ${pace} minutes a round and was best at round ${run.best[0]}.`],
            table: run.table,
          };
        },
      },
      {
        id: "stop",
        name: "Stop early",
        kind: "choice",
        choices: () =>
          [5, 10, 15].map((n) => ({
            key: `${n}`,
            label: `After ${n} rounds with no better score`,
          })),
        fact: (s) => {
          const run = lastRun(s);
          if (!run) return { text: NONE };
          return {
            text: [run.of, ` gained nothing after round ${run.best[0]} of ${run.last[0]}.`],
            table: run.table,
          };
        },
      },
    ],
  },
];
