/** The step that mends a state, and what a trait still needs. */
import type { CommandName } from "../commands/registry";
import { grows, index, methodNow, type Program, ref, type Ref, resultOf, type Trait, yearsOf, NEEDED } from "../program";

/** The one thing that gets a person nearer to a number, and what is missing that it mends. */
export interface Step { says: string; does: CommandName; on?: Ref }

/** The kinds of map a height is read from. */
const HEIGHTS = ["Point cloud", "Canopy height model", "Surface model"];

/** Whether a trait has a value in any year. */
const hasNumbers = (p: Program, t: Trait): boolean => yearsOf(p).some((y) => resultOf(p, t.id, y).measured > 0);

/** What a trait still needs before any plant has a number for it. Nothing where one has. */
export function stepOf(p: Program, t: Trait): Step | null {
  if (hasNumbers(p, t)) return null;
  const on = ref("trait", t.id);
  const m = methodNow(p, t.id);
  const s = index(p).subject.get(t.subject ?? "");
  const done = p.labelings.filter((l) => l.subject === t.subject).reduce((n, l) => n + l.completed, 0);
  if (!m && s && done) return done < NEEDED ? { says: `${done} images completed. Training needs ${NEEDED}`, does: "Label", on } : { says: `${done} images completed, enough to start training`, does: "New training run", on };
  if (!m && p.methods.some((x) => x.trait === t.id && x.state === "proposed")) return { says: "Its proposed method is not confirmed yet", does: "Confirm", on };
  if (!m) return { says: "No method measures this yet", does: "Edit method", on };
  if (m.how === "traits") { const open = t.of.flatMap((id) => { const x = index(p).trait.get(id); const step = x && stepOf(p, x); return x && step ? [{ ...step, says: `${x.name}: ${step.says}` }] : []; }); return open[0] ?? { says: "No plants with a value for both traits", does: "Edit method", on }; }
  if (m.how === "field") return { says: "No measurements added", does: "Import" };
  if (m.how === "points") {
    const maps = p.rasters.filter((r) => HEIGHTS.includes(r.kind) && grows(index(p).orchard.get(r.orchard), t.crop));
    if (!maps.length) return { says: "No point cloud or height model added", does: "Import" };
    const bare = maps.map((r) => index(p).orchard.get(r.orchard)).find((o) => o && !o.listed);
    return bare ? { says: `No plant list for ${bare.name}`, does: "Propose plants", on: ref("orchard", bare.id) } : { says: "Flight imported, results not updated yet", does: "Update results", on };
  }
  const captures = p.captures.filter((c) => c.scene === s?.scene);
  if (!captures.length) return { says: "No images of it added", does: "Import" };
  if (m.how === "people") {
    if (!done) return { says: m.shape === "whole image" ? "No labels yet" : "No images completed", does: "Label", on };
    return p.plants.length ? { says: "Its images are not matched", does: "Match plants" } : { says: "No orchards added to match its images to", does: "Add orchard" };
  }
  if (m.how === "custom" && !m.model) return { says: "Results not updated yet", does: "Update results", on };
  const models = p.models.filter((x) => x.subject === t.subject && x.record && x.state === "here");
  if (!models.length) return done < NEEDED ? { says: `${done} of ${NEEDED} images completed to start training`, does: "Label", on } : { says: "No models yet", does: "New training run", on };
  return p.inferences.some((x) => x.done && models.some((y) => y.id === x.model)) ? { says: "Inference completed, results not updated yet", does: "Update results", on } : { says: "No predictions on its images yet", does: "Run inference", on: ref("model", (models.find((x) => x.inUse) ?? models[models.length - 1]).id) };
}
/** What a program that has no numbers yet needs first. Nothing where it has some. */
export function firstStep(p: Program): Step | null {
  if (p.traits.some((t) => hasNumbers(p, t))) return null;
  if (!p.captures.length && !p.rasters.length && !p.traits.length && !p.orchards.length) return { says: "Nothing added yet", does: "Import" };
  if (!p.traits.length) return p.databases.length ? null : { says: "No traits added", does: "Add trait" };
  const steps = p.traits.flatMap((t) => stepOf(p, t) ?? []);
  return steps.find((x) => x.does !== "Edit method") ?? steps[0] ?? null;
}
/** What has to be there before anything is labeled. */
export const stepToSubject = (p: Program): Step => firstStep(p) ?? { says: "Add a trait measured on images first", does: "Add trait" };
/** What a model still needs before there is one, where no trait is measured with any. */
export function stepToModel(p: Program): Step | null {
  const t = p.traits.find((x) => x.subject && methodNow(p, x.id)?.how === "model") ?? p.traits.find((x) => x.subject);
  if (!t) return p.traits.length || p.captures.length ? { says: "No trait here uses images", does: "Add trait" } : { says: "Training needs labeled images. No images added", does: "Import" };
  return methodNow(p, t.id)?.how === "model" ? stepOf(p, t) : { says: `${t.name} has no model. Training uses its labels`, does: "Edit method", on: ref("trait", t.id) };
}
