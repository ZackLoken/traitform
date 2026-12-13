import type { CommandName } from "../commands/registry";
import { grows, index, methodNow, type Program, ref, type Ref, resultOf, type Trait, yearsOf, NEEDED } from "../program";

/** The one thing that gets a person nearer to a number, and what is missing that it mends. */
export interface Step { says: string; does: CommandName; on?: Ref }

/** The kinds of map a height is read from. */
const HEIGHTS = ["Point cloud", "Canopy height model", "Surface model"];

const hasNumbers = (p: Program, t: Trait): boolean => yearsOf(p).some((y) => resultOf(p, t.id, y).measured > 0);

/** What a trait still needs before any plant has a number for it. Nothing where one has. */
export function stepOf(p: Program, t: Trait): Step | null {
  if (hasNumbers(p, t)) return null;
  const on = ref("trait", t.id);
  const m = methodNow(p, t.id);
  const s = index(p).subject.get(t.subject ?? "");
  const done = p.labelings.filter((l) => l.subject === t.subject).reduce((n, l) => n + l.completed, 0);
  if (!m && s && done) return done < NEEDED ? { says: `${done} images are labeled. A model learns from ${NEEDED}`, does: "Annotate", on } : { says: `${done} images are labeled. A model can learn from them`, does: "New training run", on };
  if (!m) return { says: "Nothing says yet how it is measured", does: "Edit method", on };
  if (m.how === "traits") { const open = t.of.flatMap((id) => { const x = index(p).trait.get(id); const step = x && stepOf(p, x); return x && step ? [{ ...step, says: `${x.name} has no numbers yet. ${step.says}` }] : []; }); return open[0] ?? { says: "No plant has a number for both of its traits", does: "Edit method", on }; }
  if (m.how === "field") return { says: "No measurements of it are here yet", does: "Import" };
  if (m.how === "points") {
    const maps = p.rasters.filter((r) => HEIGHTS.includes(r.kind) && grows(index(p).orchard.get(r.orchard), t.crop));
    if (!maps.length) return { says: "No flight is here to read it from", does: "Import" };
    const bare = maps.map((r) => index(p).orchard.get(r.orchard)).find((o) => o && !o.listed);
    return bare ? { says: `The plants of ${bare.name} are not found yet`, does: "Find plants", on: ref("orchard", bare.id) } : { says: "The flight is here and not read yet", does: "Update results", on };
  }
  const captures = p.captures.filter((c) => c.scene === s?.scene);
  if (!captures.length) return { says: "No images of it are here yet", does: "Import" };
  if (m.how === "people") {
    if (!done) return { says: m.shape === "whole image" ? "None of its images has been rated" : "None of its images has been labeled and completed", does: "Annotate", on };
    return p.plants.length ? { says: "Its images are matched to no plants", does: "Match plants" } : { says: "Its images wait for an orchard, whose plants they are matched to", does: "Add orchard" };
  }
  if (m.how === "custom" && !m.model) return { says: "Its steps have not been gone through yet", does: "Update results", on };
  const models = p.models.filter((x) => x.subject === t.subject && x.record && x.state === "here");
  if (!models.length) return done < NEEDED ? { says: `A model learns from ${NEEDED} labeled images. ${done ? `${done} are completed` : "None is completed yet"}`, does: "Annotate", on } : { says: "No model has learned it yet", does: "New training run", on };
  return p.inferences.some((x) => x.done && models.some((y) => y.id === x.model)) ? { says: "Its images were read and its numbers are not worked out yet", does: "Update results", on } : { says: "No model has read its images yet", does: "Run inference", on: ref("model", (models.find((x) => x.inUse) ?? models[models.length - 1]).id) };
}
/** What a program that has no numbers yet needs first. Nothing where it has some. */
export function firstStep(p: Program): Step | null {
  if (p.traits.some((t) => hasNumbers(p, t))) return null;
  if (!p.captures.length && !p.rasters.length && !p.traits.length && !p.orchards.length) return { says: "Nothing is here yet", does: "Import" };
  if (!p.traits.length) return p.databases.length ? null : { says: "Nothing is measured yet. A trait says what is", does: "Add trait" };
  const steps = p.traits.flatMap((t) => stepOf(p, t) ?? []);
  return steps.find((x) => x.does !== "Edit method") ?? steps[0] ?? null;
}
/** What has to be there before anything is labeled. */
export const stepToSubject = (p: Program): Step => firstStep(p) ?? { says: "What is labeled on images comes with a trait that is seen on them", does: "Add trait" };
/** What a model still needs before there is one, where no trait is measured with any. */
export function stepToModel(p: Program): Step | null {
  const t = p.traits.find((x) => x.subject && methodNow(p, x.id)?.how === "model") ?? p.traits.find((x) => x.subject);
  if (!t) return p.traits.length || p.captures.length ? { says: "No trait here is seen on images, and a model reads nothing else", does: "Add trait" } : firstStep(p);
  return methodNow(p, t.id)?.how === "model" ? stepOf(p, t) : { says: `${t.name} is measured by people. A model can learn it from what they labeled`, does: "Edit method", on: ref("trait", t.id) };
}
