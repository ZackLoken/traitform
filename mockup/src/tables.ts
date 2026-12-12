import { history } from "./happened";
import type { Content, Kind, Ref } from "./content/types";
import { datesOf, isLabel, ref, shortDate } from "./content/types";
import { aboutOf, allOf, kindWord, nameOf, restsOn, shapeAt, usedIn } from "./links";
import { labelsOn, openLabels, photoState } from "./select";
import { acted, makerOf } from "./things";
import type { Cell, TableOf } from "./ui/Table";

/** The things that rest on one, or that it rests on, put together by what they are called. */
export function linked(
  c: Content,
  of: Ref,
  way: "rests" | "used",
): { word: string; things: Ref[] }[] {
  const groups = new Map<string, Ref[]>();
  for (const x of way === "rests" ? restsOn(c, of) : usedIn(c, of)) {
    const word = kindWord(c, x, true);
    groups.set(word, [...(groups.get(word) ?? []), x]);
  }
  return [...groups].map(([word, things]) => ({ word, things }));
}

interface Columns {
  columns: (c: Content) => string[];
  row: (c: Content, r: Ref) => Cell[] | undefined;
}

/** What a table of one kind of thing says of each; its name and state for a kind not here. */
const COLUMNS: Partial<Record<Kind, Columns>> = {
  shape: {
    columns: () => ["Shape", "Photo", "Made by", "Ruled on by", "Flag"],
    row: (c, r) => {
      const at = shapeAt(c, r.id);
      if (!at) return undefined;
      const { shape: x, photo } = at;
      return [r, ref("photo", photo.id), makerOf(c, x), acted(x.ruled) ?? "", x.flag ?? ""];
    },
  },
  photo: {
    columns: (c) => ["Photo", "Date", plantWord(c), "State", "Labels", "Not ruled on"],
    row: (c, r) => {
      const p = c.photos.find((x) => x.id === r.id);
      if (!p) return undefined;
      const on = [ref("date", p.date), p.plant ? ref("plant", p.plant) : ""];
      return [r, ...on, photoState(p), labelsOn(p).length, openLabels(p, c.person)];
    },
  },
  plant: {
    columns: (c) => [plantWord(c), "Photos", "Dates"],
    row: (c, r) => {
      const photos = c.photos.filter((p) => p.plant === r.id);
      return [
        r,
        photos.length,
        datesOf({ photos })
          .map((d) => shortDate(d))
          .join(", "),
      ];
    },
  },
  decision: {
    columns: () => ["Decision", "Value", "Measured", "By"],
    row: (c, r) => {
      const d = c.decisions.find((x) => x.id === r.id);
      return d && [r, d.value, d.measured, acted(d.made) ?? ""];
    },
  },
};

const plantWord = (c: Content) => kindWord(c, ref("plant", ""));

/** A table of things of one kind, with what is most asked of that kind. */
export function tableOf(c: Content, things: Ref[]): TableOf {
  const own = things[0] && COLUMNS[things[0].kind];
  if (!own) return { columns: ["Name", "State"], rows: things.map((r) => [r, aboutOf(c, r)]) };
  const columns = own.columns(c);
  return {
    columns,
    rows: things.map((r) => own.row(c, r) ?? columns.map((_, i) => (i ? "" : nameOf(c, r)))),
  };
}

/** Every thing of a kind; of the shapes, the labels alone. */
export const everyOf = (c: Content, kind: Kind): Ref[] =>
  kind === "shape"
    ? c.photos.flatMap((p) => p.shapes.filter(isLabel)).map((x) => ref("shape", x.id))
    : allOf(c, kind);

export const historyTable = (c: Content): TableOf => ({
  columns: ["Date", "Who", "What"],
  rows: history(c).map((e) => [shortDate(e.on), e.by, e.what]),
});

const SIDES = { train: "Trained", check: "Checked the model", held: "Held back" };

/** A run's photos, each with the side it stood on. */
export function sidesTable(c: Content, id: string): TableOf {
  const sides = c.runs.find((r) => r.id === id)?.sides ?? {};
  return {
    columns: ["Photo", "Date", plantWord(c), "Side"],
    rows: c.photos
      .filter((p) => sides[p.id])
      .map((p) => [
        ref("photo", p.id),
        ref("date", p.date),
        p.plant ? ref("plant", p.plant) : "",
        SIDES[sides[p.id]],
      ]),
  };
}
