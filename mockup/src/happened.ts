import type { Act, Content, Ref, Words } from "./content/types";
import { many, ref } from "./content/types";
import { allOf, needOf, usedIn } from "./links";
import type { Need } from "./things";

/** What the project's records say happened, and what is wrong in it, read from their dates and
 *  links. */

export interface Event extends Act {
  what: Words;
}

/** Everything done in the project, the latest first. */
export function history(c: Content): Event[] {
  const said = (a: Act, ...what: Words): Event => ({ ...a, what });
  const events: Event[] = [
    ...c.traits.flatMap((t) =>
      t.confirmed ? [said(t.confirmed, "Confirmed ", ref("trait", t.id))] : [],
    ),
    ...c.runs.map((r) => said(r.started, "Started ", ref("run", r.id))),
    ...c.runs.flatMap((r) => (r.cleared ? [said(r.cleared, "Cleared ", ref("run", r.id))] : [])),
    ...c.sets.map((x) =>
      x.model
        ? said(x.made, "Ran ", ref("model", x.model), ` over ${many(x.photos.length, "photo")}`)
        : said(
            x.made,
            "Offered ",
            { ...ref("set", x.id), said: "proposals" },
            ` on ${many(x.photos.length, "photo")}`,
          ),
    ),
    ...c.checks.map((x) =>
      said(x.made, "Checked ", ref("model", x.model), " for ", ref("trait", x.trait)),
    ),
    ...c.results.map((x) => said(x.made, x.sent ? "Sent " : "Made ", ref("result", x.id))),
  ];
  return events.sort((a, b) => b.on.localeCompare(a.on));
}

/** Every thing that needs a step, those that failed first. */
export function health(c: Content): { of: Ref; need: Need }[] {
  const asked = (["run", "set", "result", "check", "trait"] as const).flatMap((k) => allOf(c, k));
  const all = asked.flatMap((of) => {
    const need = needOf(c, of);
    return need ? [{ of, need }] : [];
  });
  return all.sort((a, b) => Number(b.need.bad) - Number(a.need.bad));
}

export interface Notice {
  id: string;
  kind: "error" | "warning" | "done";
  on: string;
  title: Words;
  text: Words;
}

/** What a person is told of, the latest first: how each run ended, and what a pass left out. */
export function notices(c: Content): Notice[] {
  const all: Notice[] = [];
  for (const r of c.runs) {
    if (!r.ended) continue;
    const { how, on } = r.ended;
    const name = ref("run", r.id);
    const model = usedIn(c, name).find((x) => x.kind === "model");
    const checked = model && usedIn(c, model).some((x) => x.kind === "check");
    const next = checked ? "." : ". Check the model before its numbers are used.";
    const words: Record<typeof how, Words> = {
      finished: model ? ["It made ", model, next] : [],
      failed: [r.why ?? ""],
      stopped: ["A person stopped it."],
    };
    const kind = how === "failed" ? "error" : "done";
    all.push({ id: `${r.id}/${how}`, kind, on, title: [name, ` ${how}`], text: words[how] });
  }
  for (const x of c.sets) {
    if (!x.unread.length) continue;
    const left = `did not read ${x.unread.join(", ")}. Copy it from the camera again, then run the model on it.`;
    all.push({
      id: `${x.id}/unread`,
      kind: "warning",
      on: x.made.on,
      title: [`${many(x.unread.length, "photo")} would not open`],
      text: [ref("set", x.id), ` ${left}`],
    });
  }
  return all.sort((a, b) => b.on.localeCompare(a.on));
}
