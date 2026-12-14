/** The names of crops, traits and subjects, and the photographs, read from the files git ignores. */
import type { From, How, Photo, Point, Scene, TraitKind, Drawn } from "./types";

/** The made-up names of the programs, read from a file git ignores. */
export interface TraitName {
  id: string; name: string; crop: string; kind: TraitKind; how: How | null; means: string; subject: string | null; unit?: string;
  value?: string; level?: number; mean?: number; between?: number; within?: number; allowed?: number;
  steps?: string[]; of?: string[]; range?: [number, number];
}
/** When the objects of a subject change their state: the middle day, how many days accessions differ by, how fast it goes, and how many an image shows. */
export interface Season { middle: string; wide: number; pace: number; many: number }
export interface SubjectName { id: string; name: string; crop: string; lies: Drawn; scene: Scene; values: string[]; season?: Season; points?: string[] }
export interface CropName { id: string; name: string }
export interface SavedViewName { name: string; crops?: string[]; farms?: string[]; orchards?: string[]; years?: number[]; by: number; on: string }
export interface Names {
  people: [string, string][]; namesake: [string, string]; soleUser: [string, string];
  /** The large program's saved views, each picking crops, farms, orchards and years by name, with who saved it, by their place in `people`, and when. */
  views: SavedViewName[];
  /** The name of the small program's one saved view. */
  smallView: string;
  orchards: { small: string[]; large: string[]; unlisted: string };
  /** The institution the install holds, and another one a model may be brought from. */
  institution: string; partner: string;
  farms: { small: string[]; large: string[] };
  crops: CropName[]; lostCrop: CropName; parents: string[]; maps: [string, string];
  cameras: Record<"phone" | "phone2" | "cart" | "drone" | "bench", string>;
  systems: { databases: [string, string, string][]; app: [string, string, string]; unused: Record<string, string[]> };
  subjects: SubjectName[]; traits: TraitName[]; smallTraits: TraitName[]; smallSubjects: SubjectName[];
  troubleTraits: Record<string, TraitName>;
  datasets: { small: string[]; large: [string, string[]][] };
  /** The files the photographs' labels lie in, the word they use for what they label, and the subject that is. */
  photoSets: { file: string; scene: Scene; label: string; subject: string }[];
}

interface RawPhoto { date: string; photo: string; width: number; height: number; shapes: { subject: string; values: Record<string, string> | null; box?: [number, number, number, number]; polygon?: Point[] }[] }

/** Read a JSON file the mockup is served with; it throws where the file is not there. */
async function readJson<T>(url: string): Promise<T> {
  const got = await fetch(url);
  if (!got.ok) throw new Error(`The mockup needs ${url}, which git ignores and this copy does not hold.`);
  return (await got.json()) as T;
}

/** The names of crops, traits and subjects, read from the file git ignores. */
export const readNames = (): Promise<Names> => readJson<Names>("/local/names.json");

/** The twelve photographs with their labels, or none when only drawn pictures are asked for. */
export async function readPhotos(names: Names, drawn: boolean): Promise<Photo[]> {
  if (drawn) return [];
  const sets = await Promise.all(names.photoSets.map(async (set) => {
    const raw = await readJson<RawPhoto[]>(`/local/${set.file}`);
    return raw.map((r): Photo => ({
      url: `/local/photos/${r.photo}.jpg`, small: `/local/thumbs/${r.photo}.jpg`, size: [r.width, r.height], scene: set.scene,
      shapes: r.shapes
        .filter((s) => s.subject === set.label)
        .map((s) => ({ subject: set.subject, value: s.values?.state ? s.values.state[0].toUpperCase() + s.values.state.slice(1) : null, box: s.box, polygon: s.polygon })),
    }));
  }));
  return sets.flat();
}

export const FROM: Record<Scene, From> = {
  branch: "hand", stems: "hand", nuts: "lab", tree: "hand", fruit: "lab", row: "golf cart", cluster: "hand", leaf: "hand", aerial: "drone", mosaic: "drone",
};
