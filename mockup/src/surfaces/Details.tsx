import { Info, TriangleAlert } from "lucide-react";

import type { Ref } from "../content/types";
import { aboutOf, factsOf, kindWord, nameOf, needOf } from "../links";
import { lookedAt, useStore } from "../store";
import { linked } from "../tables";
import { CommandButton } from "../ui/CommandButton";
import { Name, Said } from "../ui/Name";
import { frame } from "../window";

/** How many things of a kind a list names before it says their number instead; provisional. */
const NAMED = 3;

/** One of the two lists that end Details. */
function Links({ of, way }: { of: Ref; way: "rests" | "used" }) {
  const c = useStore((s) => s.content);
  const groups = linked(c, of, way);
  const title = way === "rests" ? "Rests on" : "Used in";
  const openAll = (word: string) =>
    frame().openDoc(
      `links/${way}/${of.kind}/${of.id}/${word}`,
      `${word}, ${nameOf(c, of)}`,
      { kind: "links", of, way, word },
      true,
    );
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      <ul>
        {groups.length === 0 && <li className="details-none">Nothing{way === "used" && " yet"}</li>}
        {groups.map(({ word, things }) =>
          things.length > NAMED ? (
            <li key={word} className="details-row">
              <span>{word}</span>
              <span>
                <button type="button" className="name" onClick={() => openAll(word)}>
                  {things.length} {word.toLowerCase()}
                </button>
              </span>
            </li>
          ) : (
            things.map((x) => (
              <li key={`${x.kind}/${x.id}`} className="details-row">
                <span>{kindWord(c, x)}</span>
                <span>
                  <Name of={x} />
                  <span className="row-about"> {aboutOf(c, x)}</span>
                </span>
              </li>
            ))
          ),
        )}
      </ul>
    </section>
  );
}

/** What is selected or was last opened: what it is, what is wrong with it and the step that
 *  mends it, what it rests on and what it is used in. */
export function Details() {
  const c = useStore((s) => s.content);
  const of = useStore(lookedAt);
  if (!of) return <p className="pane-line">Pick anything in the project to read about it.</p>;
  const need = needOf(c, of);
  const Mark = need?.bad ? TriangleAlert : Info;
  return (
    <div className="details">
      <div className="details-name">
        <b>{nameOf(c, of)}</b>
        <span className="row-about">{kindWord(c, of)}</span>
      </div>
      {need && (
        <div className={`details-need ${need.bad ? "details-bad" : ""}`}>
          <Mark aria-hidden />
          <p className="grow">
            <Said words={need.why} />
          </p>
          <CommandButton id={need.mend} look="small" on={of.id} />
        </div>
      )}
      <dl>
        {factsOf(c, of).map(([word, said]) => (
          <div key={word} className="details-row">
            <dt>{word}</dt>
            <dd>
              <Said words={said} />
            </dd>
          </div>
        ))}
      </dl>
      <Links of={of} way="rests" />
      <Links of={of} way="used" />
    </div>
  );
}
