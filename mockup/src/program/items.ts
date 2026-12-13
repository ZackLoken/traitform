
import { once } from "./memo";
import { askedOf, isApart, labelingOn, shapesOn } from "./shapes";
import type { Capture, Image, Labeling, Model, Program, Shape, Subject } from "./types";
import { editedAt } from "./versions";

/** Everything drawn on an image as layers, and the one count of its items that the strip, the keys and the agent share. */

export type Line = "label" | "unreviewed" | "proposal" | "prediction";
export interface Layer { id: string; kind: "labels" | "proposals" | "predictions" | "earlier"; shapes: Shape[]; model?: Model; ran?: boolean; version?: Labeling["versions"][number]; /** Whose labels they are, for those of a second person. */ by?: string }
/** How a shape of a layer is drawn: a label, an unreviewed label, a proposal or a prediction. */
export const lineOf = (layer: Layer, x: Shape): Line => (layer.kind === "labels" ? (x.by === "agent" && !x.review ? "unreviewed" : "label") : layer.kind === "proposals" ? "proposal" : "prediction");

/** The layers of an image: the labels, the proposals, the last model that read it, any model that did not, and what was added by hand, less what was taken out. */
export function layersOn(p: Program, c: Capture, image: Image, s: Subject, added: string[] = [], out: string[] = []): Layer[] {
  const { labels, proposals, predictions } = shapesOn(p, c, image, s);
  const last = predictions.filter((x) => x.ran).slice(-1)[0];
  const first = predictions.filter((x) => x === last || !x.ran);
  const more = added.flatMap((id) => predictions.find((x) => x.model.id === id && !first.includes(x)) ?? []);
  const l = labelingOn(p, image.id, s.id);
  const earlier = added.flatMap((id): Layer[] => {
    const version = l?.versions.find((v) => id === `v:${l.id}/${v.n}`);
    if (!l || !version) return [];
    const then = once(p, `earlier/${id}/${image.id}`, () => { void p.labelings; void p.edited; return editedAt(p, l, image.i, version.n); });
    const whole: Shape[] = then.whole ? [{ id: "", subject: s.id, value: then.whole, at: {}, layer: id, by: version.by, on: version.on, sure: null, review: null }] : [];
    return [{ id, kind: "earlier", version, shapes: (then.labels ?? whole).map((x) => ({ ...x, id: `${version.n}~${x.id}` })) }];
  });
  const second: Layer[] = l?.second && l.shape !== "whole image" && isApart(l, image.i) && !askedOf(p, image, s) ? [{ id: "second", kind: "earlier", by: l.second.by, shapes: (l.second.drew?.[image.i] ?? []).map((x) => ({ ...x, id: `second~${x.id}` })) }] : [];
  return [
    { id: "labels", kind: "labels" as const, shapes: image.note.labels === "not loaded" ? [] : labels },
    ...second,
    ...earlier,
    ...proposals.map((x): Layer => ({ id: x.id, kind: "proposals", shapes: x.shapes })),
    ...[...first, ...more].map((x): Layer => ({ id: x.model.id, kind: "predictions", shapes: x.shapes, model: x.model, ran: x.ran })),
  ].filter((x) => x.id === "labels" || !out.includes(x.id));
}
/** The models that read an image and are not among its layers. */
export const notShown = (p: Program, c: Capture, image: Image, s: Subject, shown: Layer[]): Model[] => shapesOn(p, c, image, s).predictions.filter((x) => x.ran && !shown.some((l) => l.id === x.model.id)).map((x) => x.model);

export interface Item { x: Shape; layer: Layer; n: number }
/** The items of some layers, numbered in order. */
export const itemsIn = (layers: Layer[]): Item[] => layers.flatMap((layer) => layer.shapes.map((x) => ({ x, layer }))).map((y, i) => ({ ...y, n: i + 1 }));
/** The item an address names, by its number or by its own id. */
export const itemAt = (items: Item[], at: string | undefined): Item | undefined => (!at ? undefined : /^\d+$/.test(at) ? items[Number(at) - 1] : items.find((y) => y.x.id === at));
/** Whether nobody has ruled on an item yet. */
export const isOpen = (y: Item): boolean => !y.x.review && y.layer.kind !== "earlier" && (y.layer.kind !== "labels" || y.x.by === "agent");
/** The open flag on a shape. */
export const openFlag = (p: Program, shape: string) => p.flags.find((f) => f.shape === shape && !f.resolved);
