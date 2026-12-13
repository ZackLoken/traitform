/** The dialog that imports from the computer, a plant database or the field app. */
import { useMemo, useState } from "react";

import { act } from "../app/act";
import { go, namesNow } from "../app/store";
import { type Answers, offersFor } from "../program";
import { useAll } from "../pages/kit";
import { Asks, Finder, Form, Text, Ways } from "../ui/Form";
import { count } from "../words";

type From = "computer" | "app" | "project";
/** Take things into the program: where from, which, what was found in it, and what its files do not say. */
export function Import() {
  const { p, here } = useAll();
  const offers = useMemo(() => offersFor(p, namesNow(), here.page), [p, here.page]);
  const [from, setFrom] = useState<From>("computer");
  const [id, setId] = useState<string>();
  const [said, setSaid] = useState<Answers>({});
  const own = offers.filter((x) => x.from === from);
  const one = own.find((x) => x.id === id);
  const answers: Answers = Object.fromEntries((one?.asks ?? []).flatMap((q) => { const a = said[`${one?.id}/${q.id}`] ?? q.given; return a ? [[q.id, a]] : []; }));
  const asks = (one?.asks ?? []).filter((q) => !q.when || q.when(answers));
  const open = asks.find((q) => !answers[q.id]?.trim());
  const why = !one ? "Select what to import first" : (one.why ?? (open ? `Say this first: ${open.name.toLowerCase()}` : null));
  const take = () => { if (!one) return; const got = one.take(answers); act("Imported", got.of, () => got.more); go(got.to); };
  const places = [{ id: "computer" as const, name: "This computer" }, ...(p.app ? [{ id: "app" as const, name: "The field app", why: !p.app.signedIn ? "Sign in to the field app first" : offers.some((x) => x.from === "app") ? null : "No new images in the field app" }] : []), ...(offers.some((x) => x.from === "project") ? [{ id: "project" as const, name: "Another project" }] : [])];
  return (
    <Form title="Import" onMain={take} why={why} wide={780}>
      {places.length > 1 && <Ways name="From" all={places} value={from} onPick={(x) => { setFrom(x); setId(offers.find((y) => y.from === x && x === "app")?.id); }} />}
      <div className="half">
        <Finder name={from === "computer" ? "Folders and files" : from === "app" ? "New images" : "Projects"} where={from === "computer" ? "This computer, Downloads" : ""} all={own} value={id} onPick={setId} />
        <div className="found" data-found={one?.id}>
          {one ? (
            <>
              <Asks name="What is in it"><ul className="finds">{one.finds.filter((x) => x.words).map((x) => <li key={x.words} className={x.wrong ? "wrong" : ""}>{x.n !== undefined && <b>{count(x.n)} </b>}{x.n === 1 ? x.words.replace(/^images/, "image").replace(/^table rows match/, "table row matches") : x.words}</li>)}</ul></Asks>
              {asks.map((q) => (q.all ? <Ways key={q.id} name={q.name} all={q.all} value={answers[q.id]} onPick={(x) => setSaid({ ...said, [`${one.id}/${q.id}`]: x })} /> : <Text key={q.id} name={q.name} value={answers[q.id] ?? ""} onText={(x) => setSaid({ ...said, [`${one.id}/${q.id}`]: x })} />))}
              {asks.filter((q) => q.note && !said[`${one.id}/${q.id}`]).map((q) => <p key={q.id} className="note-in">{q.note}</p>)}
              {one.why && <p className="note-in">{one.why}</p>}
            </>
          ) : <p className="soft">Select a folder or a file to see what is in it</p>}
        </div>
      </div>
    </Form>
  );
}
