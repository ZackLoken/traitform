import { shut } from "../app/store";
import { plantsFor, type Program, type Ref, ref } from "../program";
import { useAll } from "../pages/kit";

/** What the dialogs share: what they are about, and how they end. */

export const refsIn = (about: string | undefined): Ref[] => (about ?? "").split(/,(?=[a-z]+:)/).flatMap((x) => (x.includes(":") ? [ref(x.slice(0, x.indexOf(":")) as Ref["kind"], x.slice(x.indexOf(":") + 1))] : []));
/** The program, and the first thing the dialog is about. */
export function useAbout() { const all = useAll(); const about = refsIn(all.here.about); return { ...all, about, on: about[0] as Ref | undefined }; }
/** Do a thing and shut the dialog. */
export const done = (make: () => void) => (): void => { shut(); make(); };
/** The images a dialog is about: the ones named, or those of a dataset or a date. */
export function imagesFor(p: Program, about: Ref[]): string[] {
  return about.flatMap((x) => (x.kind === "image" ? [x.id] : p.captures.filter((c) => (x.kind === "capture" ? c.id === x.id : x.kind === "dataset" ? c.dataset === x.id : x.kind === "orchard" ? c.orchard === x.id : false)).flatMap((c) => Array.from({ length: c.count }, (_, i) => `${c.id}-${i + 1}`))));
}
/** The plants a thing holds that were not replaced. */
export const livingOf = (p: Program, on: Ref | undefined) => plantsFor(p, on ?? null).filter((x) => x.state !== "replaced");
/** A number typed as words, or null where it is none. */
export const numberIn = (text: string): number | null => { const n = Number(text.replace(",", ".").trim()); return text.trim() && Number.isFinite(n) ? n : null; };
