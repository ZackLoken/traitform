/** The dialog that exports results. */
import { useState } from "react";

import { act } from "../app/act";
import { go, turn } from "../app/store";
import { isCommand } from "../commands/registry";
import { cellOf } from "../design";
import { capturesOf } from "../pages/inference";
import { useAll } from "../pages/kit";
import { type Export as Sent, fileOf, plotsNote, imageId, index, labelCount, methodNow, nameOf, orchardName, personName, type Program, ref, resultOf, standingOf, type Trait, yearsMeasured, yearsOf } from "../program";
import { labelingsIn, measuredIn, ofThing, statesOn, type View, viewOf, wordsOf } from "../states";
import { Asks, Form, Ticks, type Way, Ways } from "../ui/Form";
import { Command, Name, Says } from "../ui/said";
import { count, several } from "../words";
import { NO_VIEW } from "../app/here";
import { sayView, selectedOf } from "../app/View";

type What = "result" | "labels" | "predictions" | "selections" | "plan" | "view";
const LAID: Record<What, Way<string>[]> = {
  result: [{ id: "plant", name: "By plant", about: "A CSV table, a value for each plant" }, { id: "accession", name: "By accession", about: "A CSV table, the median of the plants of each accession" }],
  labels: [{ id: "coco", name: "COCO", about: "One file of the items of every image, their classes and polygons or boxes" }, { id: "yolo", name: "YOLO", about: "A text file for each image" }, { id: "table", name: "Table", about: "A CSV table, an item to a line" }],
  predictions: [{ id: "coco", name: "COCO", about: "One file of the predictions of every image" }, { id: "yolo", name: "YOLO", about: "A text file for each image" }, { id: "table", name: "Table", about: "A CSV table, a prediction to a line" }],
  selections: [{ id: "table", name: "Table", about: "A CSV table, each selected plant with its mark and note" }], plan: [{ id: "table", name: "Table", about: "A CSV table, the plants to capture" }],
  view: [{ id: "whole", name: "Without the images", about: "A folder of its plants, traits, labels, results and files" }, { id: "images", name: "With its images", about: "The same folder, with every image in it" }],
};
const FROM_PAGE: [string, What][] = [["annotate", "labels"], ["inference", "predictions"], ["results/selections", "selections"], ["home/capture", "plan"], ["home/overview", "view"], ["home/settings", "view"]];

/** Whether a trait's values may go to the plant database, for the orchards and the years in view. */
function maySend(p: Program, t: Trait, v: View): boolean {
  const years = yearsMeasured(p, t.id, v.years);
  const where = (y: number) => [...new Set(resultOf(p, t.id, y).values.filter((x) => x.n !== null && v.ids.has(x.plant.orchard)).map((x) => x.plant.orchard))];
  return t.imageVersion && years.every((y) => where(y).every((o) => ["validated", "by people"].includes(standingOf(p, t.id, o, y).state)));
}

/** The dialog that exports results: the traits, the years, the plants, the place and the file. */
export function Export() {
  const { p, here, v: top } = useAll();
  const picked = (here.about ?? "").split(",").flatMap((x) => (/^(result|trait):/.test(x) ? [x.slice(x.indexOf(":") + 1)] : []));
  const others = (here.about ?? "").split(",").filter((x) => x && !/^(result|trait):/.test(x));
  const fromPage = others.find((x) => x.startsWith("year:"));
  const [chosen, setOrchards] = useState<string[] | null>(null);
  const [named, setYears] = useState<number[] | null>(null);
  const orchards = chosen ?? top.orchards.map((o) => o.id);
  const years = named ?? (fromPage ? [Number(fromPage.slice(5))] : top.years);
  const asked = { ...NO_VIEW, orchards: orchards.length === p.orchards.length ? [] : orchards, years: years.length === yearsOf(p).length ? [] : years };
  const v = viewOf(p, asked);
  const whole = { ...selectedOf(here), ...(chosen ? { farms: [], orchards: asked.orchards, blocks: [] } : {}), ...(named ? { years: asked.years, dates: [] } : {}) };
  const wv = viewOf(p, whole);
  const [what, setWhat] = useState<What>(picked.length ? "result" : here.about?.startsWith("plan:") ? "plan" : (FROM_PAGE.find(([page]) => here.page.startsWith(page))?.[1] ?? "result"));
  const [first] = useState(() => new Set(picked));
  const [form, setForm] = useState<string>();
  const [to, setTo] = useState<"file" | "database" | "app">(what === "plan" && p.app?.signedIn ? "app" : here.about?.includes("to:database") ? "database" : "file");
  const traits = p.traits.filter((t) => measuredIn(p, t, v) > 0);
  const own = what === "result" ? traits.filter((t) => picked.includes(t.id)) : [];
  const states = statesOn(p, here, "results/exports");
  const lines = own.flatMap((t) => ofThing(states, ref("result", t.id)));
  const causes = to === "database" ? [...new Map(lines.map((s) => [wordsOf(s), s])).values()] : [];
  const kept = own.filter((t) => to !== "database" || maySend(p, t, v));
  const blanks = own.map((t) => { const why = new Map<string, number>(); for (const y of v.years) for (const x of resultOf(p, t.id, y).values) if (x.n === null && v.ids.has(x.plant.orchard)) why.set(x.blank ?? "No value", (why.get(x.blank ?? "No value") ?? 0) + 1); return { t, why: [...why].sort((a, b) => b[1] - a[1]) }; }).filter((x) => x.why.length);
  const inApp = (t: Trait) => !!index(p).crop.get(t.crop)?.inApp;
  const labels = labelCount(p, labelingsIn(p, v));
  const reads = p.inferences.filter((x) => capturesOf(p, x).some((c) => v.captures.includes(c)));
  const marks = p.selections.filter((z) => v.ids.has(index(p).plant.get(z.plant)?.orchard ?? ""));
  const plans = p.capturePlans.filter((x) => v.ids.has(x.orchard)).sort((a, b) => +(here.about === `plan:${b.id}`) - +(here.about === `plan:${a.id}`));
  const all: Way<What>[] = [
    { id: "result", name: "Results", about: own.length && own.every((t) => methodNow(p, t.id)?.how === "people") ? "Each plant's value, labeled by people" : "Each plant's value, with whether it is validated, its tolerance and its evaluation", why: traits.length ? null : "No results yet" }, { id: "labels", name: "Labels", about: "The labels of each image with their classes", why: labels ? null : "No labels yet" }, ...(p.models.length ? [{ id: "predictions" as const, name: "Predictions", about: "The predictions of each image, marked as not validated", why: reads.length ? null : "No predictions yet" }] : []),
    ...(p.selections.length ? [{ id: "selections" as const, name: "Selections", about: "Each selected plant with its mark and note", why: marks.length ? null : "None in these orchards" }] : []), ...(p.capturePlans.length ? [{ id: "plan" as const, name: "Capture plan", about: "Which plants to capture, where and when", why: plans.length ? null : "None in these orchards" }] : []), { id: "view", name: "What is in view", about: "Its plants, traits, labels, results and files" },
  ];
  const places: Way<typeof to>[] = [
    { id: "file", name: "A file" }, ...(what === "result" && p.databases.length ? [{ id: "database" as const, name: "The plant database", why: index(p).person.get(p.me ?? "")?.maySend ? null : "Your account cannot export to the plant database" }] : []),
    ...(what === "plan" && p.app ? [{ id: "app" as const, name: "The field app", why: p.app.signedIn ? null : "Sign in to the field app first" }] : []),
  ];
  const why = what !== "result" ? (all.find((x) => x.id === what)?.why ?? null) : !own.length ? "Select a trait first" : !kept.length ? "Not validated, so it cannot be exported to the plant database" : null;
  const send = () => {
    const made = (i: number, name: string, of: Sent["of"], rows: number, where: Sent["to"], state: Sent["state"], years = v.years, seen = v): Sent => ({ id: `x${p.exports.length + 1 + i}`, name, of, on: p.today, by: p.me ?? "", to: where, rows, state, years, orchards: seen.orchards.map((o) => o.id) });
    const years = v.years.length < yearsOf(p).length ? ` ${v.years.join(" and ")}` : "";
    const rows = { result: 0, labels, predictions: reads.length, selections: marks.length, plan: plans[0]?.plants ?? 0, view: p.plants.filter((x) => x.state !== "replaced" && wv.plantIn(x)).length }[what];
    const list: Sent[] = what === "result"
      ? kept.map((t, i) => { const own = yearsMeasured(p, t.id, v.years).sort(); return made(i, `${t.name} ${own.join(" and ")}`, ref("result", t.id), measuredIn(p, t, v), to === "file" ? "file" : inApp(t) ? "field app" : "upload table", to === "database" && inApp(t) ? "awaiting" : "saved", own); })
      : [made(0, what === "view" ? sayView(p, whole) : `${all.find((x) => x.id === what)?.name ?? ""}${years}`, what === "plan" ? ref("plan", plans[0].id) : ref("page", what), rows, to === "app" ? "field app" : "file", "saved", what === "view" ? wv.years : undefined, what === "view" ? wv : undefined)];
    act("Exported", ref("export", list[0].id), (q) => ({ exports: [...list, ...q.exports], files: [...q.files, ...list.map((x) => fileOf({ ...q, exports: [...list, ...q.exports] }, x))], ...(to === "app" ? { capturePlans: q.capturePlans.map((x) => (x.id === plans[0].id ? { ...x, sent: q.today } : x)) } : {}) }));
    go({ page: "results/exports", of: list[0].id });
  };
  return (
    <Form title="Export" onMain={send} why={why} wide={560}>
      <Ways name="Export" all={all} value={what} onPick={(x) => { setWhat(x); setForm(undefined); setTo(x === "plan" && p.app?.signedIn ? "app" : "file"); }} />
      {what === "result" && blanks.map(({ t, why }) => <p key={t.id} className="warn note-in">{`${own.length > 1 ? `${t.name}: ` : ""}${several(why.reduce((n, [, k]) => n + k, 0), "plant")} with no value${yearsMeasured(p, t.id, v.years).length > 1 ? `, ${yearsMeasured(p, t.id, v.years).sort().join(" and ")}` : ""}: ${why.map(([w, k]) => (why.length > 1 ? `${count(k)} ${w.toLowerCase()}` : w.toLowerCase())).join(", ")}`}</p>)}
      {what === "result" && traits.length > 0 && <Ticks name="Traits" all={[...traits].sort((a, b) => +first.has(b.id) - +first.has(a.id)).map((t) => ({ id: t.id, name: nameOf(p, ref("trait", t.id)), about: `${several(measuredIn(p, t, v), "value")}, ${yearsMeasured(p, t.id, v.years).sort().join(" and ")}` }))} on={own.map((t) => t.id)} onTick={(next) => turn({ about: [...next.map((x) => `result:${x}`), ...others].join(",") || undefined }, true)} most={5} />}
      {what === "labels" && <Asks name="Labels"><span>{`${count(labels)} on ${several(new Set(labelingsIn(p, v).flatMap((l) => l.images.map((i) => imageId(l.capture, i)))).size, "image")}`}</span></Asks>}
      {what === "predictions" && <Asks name="Inference runs" note="Marked as not validated in the file"><span>{count(reads.length)}</span></Asks>}
      {what === "selections" && <Asks name="Plants"><span>{count(marks.length)}</span></Asks>}
      {what === "plan" && plans[0] && <Asks name="Plan"><span>{`${nameOf(p, ref("plan", plans[0].id))}, ${several(plans[0].plants, "plant")}`}</span></Asks>}
      {p.orchards.length > 1 ? <Ticks name="Orchards" all={p.orchards.map((o) => ({ id: o.id, name: orchardName(p, o.id) }))} on={orchards} onTick={(x) => setOrchards(x.length ? x : orchards)} wrap /> : <Asks name="Orchard"><span>{p.orchards[0] ? orchardName(p, p.orchards[0].id) : "None"}</span></Asks>}
      {yearsOf(p).length > 1 && <Ticks name="Years" all={yearsOf(p).map((y) => ({ id: String(y), name: String(y) }))} on={years.map(String)} onTick={(x) => setYears(x.length ? x.map(Number) : years)} wrap />}
      <Ways name="As" all={LAID[what].map((x) => (x.id === "plant" ? { ...x, about: `${x.about}; ${plotsNote(p.plants.filter((y) => v.ids.has(y.orchard))).toLowerCase()}` } : x))} value={form ?? LAID[what][0].id} onPick={setForm} />
      {places.length > 1 && <Ways name="To" all={places} value={to} onPick={setTo} />}
      {to === "database" && own.length > 0 && (
        <div className="goes">
          {kept.map((t) => <div key={t.id} className="run-row"><span>{nameOf(p, ref("trait", t.id))}</span><i>{inApp(t) ? "To review in the field app" : "As an upload table"}</i></div>)}
          {causes.map((s) => {
            const same = lines.filter((x) => wordsOf(x) === wordsOf(s));
            const { step } = cellOf(s.key);
            return <section key={wordsOf(s)} className="held"><Says s={s} bare={same.length > 1} />{own.length > 1 && <div className="held-back">{same.map((x) => <div key={x.on?.id}><Name of={ref("result", x.on?.id ?? "")} />{same.length > 1 && step && isCommand(step) && <Command name={step} on={x.on} look="small" />}</div>)}</div>}</section>;
          })}
        </div>
      )}
      {to === "file" && own.some((t) => !["field", "people"].includes(methodNow(p, t.id)?.how ?? "") && !maySend(p, t, v)) && <p className="note-in">Values not validated are marked in the file</p>}
      {to === "database" && !why && <p className="note-in">{`${several(kept.reduce((n, t) => n + measuredIn(p, t, v), 0), "value")} as ${personName(p, p.me ?? "")}`}</p>}
    </Form>
  );
}
