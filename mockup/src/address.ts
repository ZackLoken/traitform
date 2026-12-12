import type { ProjectType } from "./content/types";

/** The four switches above the window, as the address holds them. */
export interface Address {
  who: 1 | 2 | 3 | 4 | 5 | 6;
  layout: "a" | "b" | "c";
  ground: "light" | "dark";
  project: ProjectType;
}

export const WHO: Record<Address["who"], string> = {
  1: "You set it",
  2: "Filled in for you",
  3: "Review, then change",
  4: "Pick one",
  5: "Approve each",
  6: "Agent decides",
};

export const LAYOUTS: Record<Address["layout"], string> = {
  a: "After ArcGIS Pro",
  b: "After Metashape and VS Code",
  c: "After Illustrator",
};

const DRAWN = { who: [1], layout: ["a"], project: ["states"] };

/** Why a switch's choice cannot be taken, or null when it is drawn. */
export function undrawn(key: "who" | "layout" | "project", value: string | number): string | null {
  return (DRAWN[key] as (string | number)[]).includes(value) ? null : "Not drawn yet";
}

/** Read the switches from the address; a choice that is missing or not drawn is the first drawn. */
export function readAddress(search: string): Address {
  const asked = new URLSearchParams(search);
  const who = Number(asked.get("who") ?? 1) as Address["who"];
  const layout = (asked.get("layout") ?? "a") as Address["layout"];
  const project = (asked.get("project") ?? "states") as ProjectType;
  return {
    who: undrawn("who", who) ? 1 : who,
    layout: undrawn("layout", layout) ? "a" : layout,
    ground: asked.get("ground") === "dark" ? "dark" : "light",
    project: undrawn("project", project) ? "states" : project,
  };
}

export function writeAddress(address: Address): void {
  const next = new URLSearchParams(
    Object.entries(address).map(([k, v]): [string, string] => [k, String(v)]),
  );
  window.history.replaceState(null, "", `?${next}`);
}
