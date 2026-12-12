import type {
  Act,
  Content,
  Decision,
  Names,
  Photo,
  Plant,
  Point,
  ProjectType,
  Run,
  Shape,
  ShapeSet,
  Subject,
  Trait,
  Words,
} from "./types";
import { drawSides } from "./sides";
import { bounds, moved } from "./outline";
import { datesOf, isLabel, ref, settled } from "./types";

/** The day the sample stands on, three weeks after its last photo; provisional. */
const TODAY = "2026-04-06";
export const AGENT = "TCIP Agent";

/** How `local/` writes who made a shape, and who that is on the screen. */
const PERSON_MAKERS = new Set(["regenerate_project", "person"]);

interface RawShape {
  subject: string;
  values: Record<string, string> | null;
  maker: string;
  box?: [number, number, number, number];
  polygon?: Point[];
}

interface RawPhoto {
  date: string;
  photo: string;
  file: string;
  width: number;
  height: number;
  shapes: RawShape[];
}

/** A seeded generator (mulberry32), so that every load invents the same content. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function readJson<T>(path: string): Promise<T> {
  const answer = await fetch(path);
  if (!answer.ok) throw new Error(`${path} did not load: ${answer.status}`);
  return (await answer.json()) as T;
}

export const readNames = () => readJson<Names>("/local/names.json");

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Order shapes in bands from the top of the photo, left to right within each, so that
 *  stepping through them walks across the photo. */
function inReadingOrder<T extends Pick<Shape, "box" | "polygon">>(
  shapes: T[],
  height: number,
): T[] {
  const band = (s: T) => Math.floor((bounds(s)[1] / height) * 10);
  return [...shapes].sort((a, b) => band(a) - band(b) || bounds(a)[0] - bounds(b)[0]);
}

function labelsOf(raw: RawPhoto, subjects: Subject[], person: string): Shape[] {
  const shapes = raw.shapes
    .filter((s) => subjects.some((n) => n.id === s.subject))
    .map((s, i): Shape => {
      const declared = subjects.find((n) => n.id === s.subject)?.values ?? [];
      const given = Object.values(s.values ?? {}).map((v) => v.toLowerCase());
      return {
        id: `${raw.photo}/${i}`,
        subject: s.subject,
        value: declared.find((v) => given.includes(v.name.toLowerCase()))?.id ?? null,
        ...(s.box ? { box: s.box } : { polygon: s.polygon }),
        set: null,
        drawn: { by: PERSON_MAKERS.has(s.maker) ? person : AGENT, on: addDays(raw.date, 1) },
        ruled: null,
        changed: null,
        flag: null,
      };
    });
  return inReadingOrder(shapes, raw.height);
}

function overlaps(a: Shape, b: Shape): boolean {
  const [ax, ay, aw, ah] = bounds(a);
  const [bx, by, bw, bh] = bounds(b);
  return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
}

/** New shapes beside the real ones, each a real one's size at a place where no label lies. */
function beside(photo: Photo, count: number, rand: () => number, values: string[]): Shape[] {
  const pool = photo.shapes.filter((s) => s.set === null && bounds(s)[2] < photo.width / 6);
  const made: Shape[] = [];
  for (let tries = 0; made.length < count && tries < count * 40 && pool.length; tries++) {
    const from = pool[Math.floor(rand() * pool.length)];
    const [x, y, w, h] = bounds(from);
    const reach = 1.5 + rand() * 4;
    const dx = (rand() < 0.5 ? -1 : 1) * reach * Math.max(w, 24);
    const dy = (rand() - 0.5) * 2 * Math.max(h, 24);
    if (x + dx < 0 || x + dx + w > photo.width || y + dy < 0 || y + dy + h > photo.height) continue;
    const shape = moved(from, Math.round(dx), Math.round(dy));
    if ([...photo.shapes, ...made].some((s) => overlaps(s, shape))) continue;
    const at = Math.max(0, values.indexOf(from.value ?? ""));
    const step = rand() < 0.25 ? (rand() < 0.5 ? -1 : 1) : 0;
    const value = values[Math.min(values.length - 1, Math.max(0, at + step))] ?? null;
    made.push({ ...shape, value });
  }
  return made;
}

/** Shapes as they stand in a set nobody has gone through. */
const inSet = (shapes: Shape[], photo: Photo, set: ShapeSet): Shape[] =>
  inReadingOrder(shapes, photo.height).map((s, i) => ({
    ...s,
    id: `${photo.id}/${set.id}/${i}`,
    set: set.id,
    drawn: null,
    ruled: null,
    changed: null,
    flag: null,
  }));

const proposalsFor = (photo: Photo, set: ShapeSet, rand: () => number, values: string[]) =>
  inSet(beside(photo, 10 + Math.floor(rand() * 8), rand, values), photo, set);

/** A model's answer on a photo: the real shapes a little off, some missed and a few added. */
function predictionsFor(
  photo: Photo,
  set: ShapeSet,
  rand: () => number,
  values: string[],
): Shape[] {
  const floor = set.confidence ?? 0;
  const found = photo.shapes
    .filter((s) => s.set === null && bounds(s)[2] < photo.width / 6 && rand() > 0.14)
    .map((s) => {
      const [, , w, h] = bounds(s);
      const off = moved(
        s,
        Math.round((rand() - 0.5) * w * 0.3),
        Math.round((rand() - 0.5) * h * 0.3),
      );
      const at = values.indexOf(s.value ?? "");
      const value =
        at < 0 || rand() < 0.12 ? values[Math.floor(rand() * values.length)] : values[at];
      return { ...off, value: value ?? null };
    });
  const added = beside(photo, 2 + Math.floor(rand() * 4), rand, values);
  return inSet([...found, ...added], photo, set).map((s) => ({
    ...s,
    confidence: Math.round((floor + rand() * (0.97 - floor)) * 100) / 100,
  }));
}

/** Give one in four of a photo's labels to the set they were accepted from. */
function cameFrom(shapes: Shape[], set: ShapeSet, ruled: Act, rand: () => number): Shape[] {
  return shapes.map((x, i) =>
    i % 4 === 1 && x.drawn?.by === ruled.by
      ? {
          ...x,
          set: set.id,
          drawn: null,
          confidence: Math.round((0.6 + rand() * 0.35) * 100) / 100,
          ruled: { ...ruled, decision: "accepted" as const },
        }
      : x,
  );
}

/** Build one project's content from the real labels and the seed. */
export async function buildContent(names: Names, type: ProjectType): Promise<Content> {
  const project = names.projects[type];
  const source = project.photosFrom ? names.projects[project.photosFrom] : project;
  const raw = source.labels ? await readJson<RawPhoto[]>(`/local/${source.labels}`) : [];
  const rand = seeded(1207);
  const { person } = names;
  const by = (who: string, on: string): Act => ({ by: who, on });

  const subjects = project.subjects.map((s): Subject => ({
    id: s.key,
    name: s.name,
    shapes: s.shapes,
    values: s.values.map((v, i) => ({ id: `${s.key}/${i + 1}`, name: v })),
  }));
  const values = subjects.flatMap((s) => s.values.map((v) => v.id));
  const traits = project.traits.map((t, i): Trait => {
    const subject = subjects[0];
    const value = subject?.values.find((v) => t.means.toLowerCase().includes(v.name.toLowerCase()));
    return {
      id: `trait-${i + 1}`,
      name: t.name,
      means: t.means,
      subject: subject?.id ?? null,
      value: value?.id ?? null,
      confirmed: i === 0 ? by(person, "2026-02-12") : null,
    };
  });

  const plants = Array.from({ length: 120 }, (_, i): Plant => {
    const name = `${"ABCDEF"[Math.floor(i / 20)]}${String((i % 20) + 1).padStart(2, "0")}`;
    return { id: name, name };
  });
  const ordered = [...raw].sort(
    (a, b) => a.date.localeCompare(b.date) || a.photo.localeCompare(b.photo),
  );
  const photos = ordered.map((p, i): Photo => {
    const shapes = labelsOf(p, subjects, person);
    return {
      id: p.photo,
      name: p.photo,
      date: p.date,
      url: `/local/${p.file}`,
      width: p.width,
      height: p.height,
      plant: plants[(i % 6) * 7].id,
      tied: by(person, addDays(p.date, 1)),
      finished: shapes.length > 0 && shapes.every((s) => s.drawn?.by === person),
      shapes,
    };
  });
  const dates = datesOf({ photos });
  const on = (some: string[]) => photos.filter((p) => some.includes(p.date)).map((p) => p.id);
  const all = photos.map((p) => p.id);

  const last = dates.at(-1) ?? TODAY;
  const before = dates.at(-2) ?? TODAY;
  const sets: ShapeSet[] = [
    {
      id: "offer-1",
      kind: "proposals",
      model: null,
      made: by(AGENT, addDays(before, 4)),
      photos: on([before]),
      unread: [],
    },
    {
      id: "offer-2",
      kind: "proposals",
      model: null,
      made: by(AGENT, addDays(last, 2)),
      photos: on([last]),
      unread: [],
    },
    {
      id: "found-1",
      kind: "predictions",
      model: "model-1",
      made: by(person, addDays(last, 1)),
      confidence: 0.46,
      photos: on([before, last]),
      unread: [],
    },
    {
      id: "found-2",
      kind: "predictions",
      model: "model-2",
      made: by(person, "2026-04-02"),
      confidence: 0.38,
      photos: all,
      unread: [`${last}-14.jpg`],
    },
  ];
  for (const photo of photos) {
    const extra = sets
      .filter((set) => set.photos.includes(photo.id))
      .flatMap((set) =>
        set.kind === "proposals"
          ? proposalsFor(photo, set, rand, values)
          : predictionsFor(photo, set, rand, values),
      );
    const labels =
      photo.date === last
        ? cameFrom(photo.shapes, sets[2], by(person, addDays(last, 3)), rand)
        : photo.shapes;
    photo.shapes = [...labels, ...extra];
  }

  /** The labels a person stands behind on some photos, as they stood at the end of a day. */
  const learned = (some: string[], day: string) =>
    photos
      .filter((p) => some.includes(p.id))
      .flatMap((p) => p.shapes)
      .filter((x) => isLabel(x) && settled(x, person) && (x.drawn ?? x.ruled)!.on <= day)
      .map((x) => x.id);
  const early = photos.filter((p) => p.date < last);
  const run = (id: number, from: Photo[], started: string, rest: Partial<Run>): Run => {
    const sides = drawSides(from, person);
    const seen = Object.keys(sides).filter((p) => sides[p] !== "held");
    return {
      id: `run-${id}`,
      name: `Run ${id}`,
      started: by(person, started),
      ended: null,
      sides,
      labels: learned(seen, started),
      rounds: [],
      cleared: null,
      ...rest,
    };
  };
  const runs = [
    run(1, early, "2026-03-19", {
      ended: { on: "2026-03-19", how: "finished" },
      rounds: [
        [5, 0.33, 14],
        [10, 0.49, 28],
        [15, 0.56, 42],
        [20, 0.58, 56],
      ],
    }),
    run(2, photos, "2026-03-30", {
      ended: { on: "2026-03-30", how: "failed" },
      why: "The graphics card ran out of memory in the first round. Start it again with smaller tiles.",
    }),
    run(3, photos, "2026-04-01", {
      ended: { on: "2026-04-01", how: "finished" },
      rounds: [
        [5, 0.41, 20],
        [10, 0.58, 41],
        [15, 0.66, 61],
        [20, 0.71, 82],
        [22, 0.72, 90],
        [25, 0.72, 102],
        [30, 0.71, 123],
      ],
    }),
  ];
  const held = Object.keys(runs[2].sides).filter((p) => runs[2].sides[p] === "held");

  const range = ref("file", "range-test");
  const given = (of: number, made: string, some: [string, string, Words][]): Decision[] =>
    some.map(([name, value, measured], i) => ({
      id: `run-${of}/${i + 1}`,
      of: ref("run", `run-${of}`),
      name,
      value,
      measured,
      made: by(person, made),
    }));

  return {
    type,
    about: {
      name: project.name,
      crop: project.crop,
      site: project.site,
      plant: project.plant,
      plants: project.plants,
    },
    person,
    today: TODAY,
    subjects,
    traits,
    photos,
    scales: [],
    plants,
    sets,
    runs,
    decisions: [
      ...given(1, "2026-03-19", [
        ["Tile size", "1024 px", ["Half of the labels were over 48 px long."]],
        ["Learning rate", "0.001", ["No range test was made yet."]],
        ["Most rounds", "20", ["No earlier run to judge by."]],
      ]),
      ...given(2, "2026-03-30", [
        ["Tile size", "1536 px", ["Chosen to hold the largest labels whole."]],
        ["Learning rate", "0.002", [ref("run", "run-1"), " was still getting better at its end."]],
        ["Most rounds", "30", [ref("run", "run-1"), " was best at its last round, 20."]],
      ]),
      ...given(3, "2026-04-01", [
        ["Tile size", "1024 px", [ref("run", "run-2"), " ran out of memory at 1536 px."]],
        ["Model", "Faster R-CNN, ResNet-50", [ref("run", "run-1"), " used it too."]],
        ["Learning rate", "0.002", ["In ", range, " the loss fell from 0.0002 to 0.004."]],
        ["Most rounds", "30", [ref("run", "run-1"), " was best at its last round, 20."]],
      ]),
    ],
    models: [
      { id: "model-1", name: "Model 1", run: "run-1", added: by(person, "2026-03-19") },
      { id: "model-2", name: "Model 2", run: "run-3", added: by(person, "2026-04-01") },
      { id: "model-3", name: "Outside model", run: null, added: by(person, "2026-03-28") },
    ],
    checks: [
      {
        id: "check-1",
        model: "model-2",
        trait: "trait-1",
        photos: held,
        labels: learned(held, "2026-04-02"),
        made: by(person, "2026-04-02"),
        passed: true,
      },
    ],
    results: [
      {
        id: "result-1",
        trait: "trait-1",
        set: "found-2",
        check: "check-1",
        photos: all,
        made: by(person, "2026-04-03"),
        sent: true,
      },
    ],
    files: [
      {
        id: "range-test",
        name: "range-test.csv",
        folder: AGENT,
        size: "3 KB",
        made: by(AGENT, "2026-04-01"),
        result: null,
        table: {
          columns: ["Learning rate", "Loss"],
          rows: [
            [0.0002, 1.87],
            [0.0005, 1.52],
            [0.001, 1.11],
            [0.002, 0.86],
            [0.004, 0.83],
            [0.008, 1.47],
          ],
        },
      },
      {
        id: "tile-check",
        name: "tile-check.py",
        folder: AGENT,
        size: "2 KB",
        made: by(AGENT, "2026-03-19"),
        result: null,
      },
      {
        id: "plants",
        name: "plants.csv",
        folder: "",
        size: "6 KB",
        made: by(person, "2026-02-12"),
        result: null,
      },
      {
        id: "result",
        name: "result-2026-04-03.csv",
        folder: "",
        size: "11 KB",
        made: by(person, "2026-04-03"),
        result: "result-1",
      },
    ],
  };
}
