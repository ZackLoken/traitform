import { isLabel, type Photo, settled, type Side } from "./types";

/** The side of a run each photo stands on. One with a label nobody ruled on only trains. */
export function drawSides(photos: Photo[], person: string): Record<string, Side> {
  const clean = photos.filter((p) => {
    const labels = p.shapes.filter(isLabel);
    return labels.length > 0 && labels.every((x) => settled(x, person));
  });
  const held = clean.length > 2 ? clean.at(-2) : undefined;
  const check = clean.length > 1 ? clean.at(clean.length > 2 ? -3 : -2) : undefined;
  return Object.fromEntries(
    photos.map((p) => [p.id, p === held ? "held" : p === check ? "check" : "train"]),
  );
}
