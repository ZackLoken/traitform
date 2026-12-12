import type { Ref, Words } from "../content/types";
import { nameOf } from "../links";
import { openThing } from "../open";
import { useStore } from "../store";

/** The name of a thing, which opens it. */
export function Name({ of }: { of: Ref }) {
  const name = useStore((s) => of.said ?? nameOf(s.content, of));
  return (
    <button
      type="button"
      className="name"
      data-thing={of.kind}
      onClick={(e) => {
        e.stopPropagation();
        openThing(of);
      }}
    >
      {name}
    </button>
  );
}

/** Words in which the names of things are links. */
export const Said = ({ words }: { words: Words }) =>
  words.map((w, i) => (typeof w === "string" ? w : <Name key={i} of={w} />));
