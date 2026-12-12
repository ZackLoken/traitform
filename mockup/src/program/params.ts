import { index } from "./look-up";
import { once } from "./memo";
import { subjectName } from "./things";
import { thingsOn } from "./shapes";
import { imageAt } from "./images";
import type { Program, Run, Subject } from "./types";

/** The most epochs a run takes, how many it goes on for without a gain, and the GPU memory it needs, in GB. */
export const USUAL = { epochs: 30, patience: 5, memory: 2.2 };

/** What a run is started with. */
interface Choice { id: string; name: string; value: string; why: string; main: boolean }

/** How many pixels across the things of a subject are, the middle one of the first images that hold some. */
const across = (p: Program, s: Subject): number => once(p, `across/${s.id}`, () => {
  const sizes: number[] = [];
  for (const c of p.captures) {
    if (c.scene !== s.scene || index(p).plant.get(c.plants[0])?.crop !== s.crop) continue;
    for (let i = 0; i < Math.min(8, c.count); i += 1) sizes.push(...thingsOn(p, c, imageAt(p, c, i), s).map((t) => Math.max(t.w, t.h) * 2));
    if (sizes.length > 20) break;
  }
  sizes.sort((a, b) => a - b);
  return Math.round(sizes[sizes.length >> 1] ?? 0);
});

/** The parameters of a run of a subject, each with its reason: those it was started with, or for a new one what is suggested. A first run had smaller tiles. */
export function choicesFor(p: Program, subject: string, run?: Run): Choice[] {
  const s = index(p).subject.get(subject) as Subject;
  const whole = s.drawn === "whole image";
  const before = p.runs.filter((r) => r.subject === subject && r.model && (!run || r.n < run.n)).slice(-1)[0];
  const wide = across(p, s);
  return [
    { id: "tile", name: whole ? "Image size" : "Tile size", value: run?.n === 1 ? "1024 px" : "1536 px", why: whole ? "The whole image, at the size the labels were made" : `${wide ? `A ${subjectName(p, subject).toLowerCase()} is about ${wide} px across` : "Keeps small things large enough"}`, main: true },
    { id: "architecture", name: "Model", value: { box: "Faster R-CNN", point: "Faster R-CNN", polygon: "Mask R-CNN", "whole image": "ResNet-50" }[s.drawn], why: { box: "Finds and boxes each one", point: "Finds each one", polygon: "Finds and outlines each one", "whole image": "Gives one answer for an image" }[s.drawn], main: true },
    { id: "epochs", name: "Epochs", value: String(run?.epochs ?? USUAL.epochs), why: before ? `Run ${before.n} was best at epoch ${before.best}` : "Stops early once it no longer improves", main: true },
    { id: "augmentation", name: "Augmentation", value: "Flip, brightness", why: "Covers light from early to late in the day", main: true },
    { id: "batch", name: "Batch size", value: whole ? "32" : "4", why: `What fits ${p.system.memory || 8} GB`, main: false },
    { id: "rate", name: "Learning rate", value: whole ? "0.0003" : "0.005", why: "The usual one for this model", main: false },
    { id: "decay", name: "Weight decay", value: "0.0001", why: "The usual one for this model", main: false },
    { id: "patience", name: "Stop after no gain", value: `${USUAL.patience} epochs`, why: "The score moves about for a few epochs", main: false },
    { id: "start", name: "Starts from", value: before ? `Model ${before.n}` : "ImageNet weights", why: before ? "It already finds most of them" : "No model of this project yet", main: false },
    { id: "frozen", name: "Frozen layers", value: "2", why: "Few images", main: false },
    ...(whole ? [] : [{ id: "overlap", name: "Tile overlap", value: "128 px", why: "So that nothing is cut by an edge twice", main: false }]),
    { id: "seed", name: "Seed", value: "0", why: "The same run comes out the same", main: false },
  ];
}
