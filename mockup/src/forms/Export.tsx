import { useState } from "react";

import { act } from "../app/act";
import { go, turn } from "../app/store";
import { isCommand } from "../commands/registry";
import { cellOf } from "../design";
import { capturesOf } from "../pages/inference";
import { useAll } from "../pages/kit";
import { type Export as Sent, index, labelCount, methodNow, nameOf, orchardName, personName, type Program, ref, resultOf, standingOf, type Trait, yearsMeasured, yearsOf } from "../program";
import { labelingsIn, measuredIn, ofThing, statesOn, type View, wordsOf } from "../states";
import { Asks, Form, Ticks, type Way, Ways } from "../ui/Form";
import { Command, Name, Says } from "../ui/said";
import { count, several } from "../words";

type What = "result" | "labels" | "predictions" | "selections" | "plan" | "project";
const LAID: Record<What, Way<string>[]> = {
  result: [{ id: "plant", name: "A row for each plant" }, { id: "accession", name: "A row for each accession" }],
  labels: [{ id: "coco", name: "COCO" }, { id: "yolo", name: "YOLO" }, { id: "table", name: "Table" }], predictions: [{ id: "coco", name: "COCO" }, { id: "yolo", name: "YOLO" }, { id: "table", name: "Table" }],
  selections: [{ id: "table", name: "Table" }], plan: [{ id: "table", name: "Table" }], project: [{ id: "whole", name: "Everything but the images" }, { id: "images", name: "With its images" }],
};
const FROM_PAGE: [string, What][] = [["annotate", "labels"], ["inference", "predictions"], ["results/selections", "selections"], ["project/capture", "plan"], ["project/overview", "project"], ["project/settings", "project"]];

/** Whether a trait's values may go to the plant database, for the orchards and the years in view. */
function maySend(p: Program, t: Trait, v: View): boolean {
  const years = yearsMeasured(p, t.id, v.years);
  const where = (y: number) => [...new Set(resultOf(p, t.id, y).values.filter((x) => x.n !== null && v.ids.has(x.plant.orchard)).map((x) => x.plant.orchard))];
  return t.imageVersion && years.every((y) => where(y).every((o) => ["validated", "by people"].includes(standingOf(p, t.id, o, y).state)));
}

export function Export() {
  const { p, here, v } = useAll();
  const picked = (here.about ?? "").split(",").flatMap((x) => (/^(result|trait):/.test(x) ? [x.slice(x.indexOf(":") + 1)] : []));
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
  const inApp = (t: Trait) => !!index(p).crop.get(t.crop)?.inApp;
  const labels = labelCount(p, labelingsIn(p, v));
  const reads = p.inferences.filter((x) => capturesOf(p, x).some((c) => v.captures.includes(c)));
  const marks = p.selections.filter((z) => v.ids.has(index(p).plant.get(z.plant)?.orchard ?? ""));
  const plans = p.capturePlans.filter((x) => v.ids.has(x.orchard)).sort((a, b) => +(here.about === `plan:${b.id}`) - +(here.about === `plan:${a.id}`));
  const all: Way<What>[] = [
    { id: "result", name: "Results", why: traits.length ? null : "No result yet" }, { id: "labels", name: "Labels", why: labels ? null : "Nothing is labeled yet" }, ...(p.models.length ? [{ id: "predictions" as const, name: "Predictions", why: reads.length ? null : "No model has read an image yet" }] : []),
    ...(p.selections.length ? [{ id: "selections" as const, name: "Selections", why: marks.length ? null : "None in these orchards" }] : []), ...(p.capturePlans.length ? [{ id: "plan" as const, name: "Capture plan", why: plans.length ? null : "None in these orchards" }] : []), { id: "project", name: "The project" },
  ];
  const places: Way<typeof to>[] = [
    { id: "file", name: "A file" }, ...(what === "result" && p.databases.length ? [{ id: "database" as const, name: "The plant database", why: index(p).person.get(p.me ?? "")?.maySend ? null : "You may not send to the plant database" }] : []),
    ...(what === "plan" && p.app ? [{ id: "app" as const, name: "The field app", why: p.app.signedIn ? null : "Sign in to the field app first" }] : []),
  ];
  const why = what !== "result" ? (all.find((x) => x.id === what)?.why ?? null) : !own.length ? "Pick a trait first" : !kept.length ? "None of these can go to the plant database" : null;
  const send = () => {
    const made = (i: number, name: string, of: Sent["of"], rows: number, where: Sent["to"], state: Sent["state"]): Sent => ({ id: `x${p.exports.length + 1 + i}`, name, of, on: p.today, by: p.me ?? "", to: where, rows, state });
    const years = v.years.length < yearsOf(p).length ? ` ${v.years.join(" and ")}` : "";
    const rows = { result: 0, labels, predictions: reads.length, selections: marks.length, plan: plans[0]?.plants ?? 0, project: p.plants.length }[what];
    const list: Sent[] = what === "result"
      ? kept.map((t, i) => made(i, `${t.name} ${yearsMeasured(p, t.id, v.years)[0]}`, ref("result", t.id), measuredIn(p, t, v), to === "file" ? "file" : inApp(t) ? "field app" : "upload sheet", to === "database" && inApp(t) ? "awaiting" : "saved"))
      : [made(0, `${(all.find((x) => x.id === what)?.name ?? "").replace("The project", "Project")}${years}`, what === "plan" ? ref("plan", plans[0].id) : ref("page", what), rows, to === "app" ? "field app" : "file", "saved")];
    act("Exported", ref("export", list[0].id), (q) => ({ exports: [...list, ...q.exports], ...(to === "app" ? { capturePlans: q.capturePlans.map((x) => (x.id === plans[0].id ? { ...x, sent: q.today } : x)) } : {}) }));
    go({ page: "results/exports", of: list[0].id });
  };
  return (
    <Form title="Export" onMain={send} why={why} wide={560}>
      <Ways name="What" all={all} value={what} onPick={(x) => { setWhat(x); setForm(undefined); setTo(x === "plan" && p.app?.signedIn ? "app" : "file"); }} />
      {what === "result" && traits.length > 0 && <Ticks name="Traits" all={[...traits].sort((a, b) => +first.has(b.id) - +first.has(a.id)).map((t) => ({ id: t.id, name: nameOf(p, ref("trait", t.id)), about: several(measuredIn(p, t, v), "value") }))} on={own.map((t) => t.id)} onTick={(next) => turn({ about: next.map((x) => `result:${x}`).join(",") || undefined }, true)} most={7} />}
      {what === "labels" && <Asks name="Labels"><span>{`${count(labels)} on ${several(labelingsIn(p, v).reduce((n, l) => n + l.images.length, 0), "image")}`}</span></Asks>}
      {what === "predictions" && <Asks name="Inference runs" note="Predictions are marked as not validated"><span>{count(reads.length)}</span></Asks>}
      {what === "selections" && <Asks name="Plants"><span>{count(marks.length)}</span></Asks>}
      {what === "plan" && plans[0] && <Asks name="Plan"><span>{`${nameOf(p, ref("plan", plans[0].id))}, ${several(plans[0].plants, "plant")}`}</span></Asks>}
      <Asks name="From"><span>{`${v.orchards.length === p.orchards.length && p.orchards.length > 1 ? `All ${p.orchards.length} orchards` : v.orchards.map((o) => orchardName(p, o.id)).join(", ")}${v.years.length ? `, ${v.years.join(", ")}` : ""}`}</span></Asks>
      <Ways name="Form" all={LAID[what]} value={form ?? LAID[what][0].id} onPick={setForm} />
      {places.length > 1 && <Ways name="To" all={places} value={to} onPick={setTo} />}
      {to === "database" && own.length > 0 && (
        <div className="goes">
          {kept.map((t) => <div key={t.id} className="run-row"><span>{nameOf(p, ref("trait", t.id))}</span><i>{inApp(t) ? "Through the field app's review" : "On a sheet for whoever uploads it"}</i></div>)}
          {causes.map((s) => {
            const same = lines.filter((x) => wordsOf(x) === wordsOf(s));
            const { step } = cellOf(s.key);
            return <section key={wordsOf(s)} className="held"><Says s={s} bare={same.length > 1} />{own.length > 1 && <div className="held-back">{same.map((x) => <div key={x.on?.id}><Name of={ref("result", x.on?.id ?? "")} />{same.length > 1 && step && isCommand(step) && <Command name={step} on={x.on} look="small" />}</div>)}</div>}</section>;
          })}
        </div>
      )}
      {to === "file" && own.some((t) => !["field", "people"].includes(methodNow(p, t.id)?.how ?? "") && !maySend(p, t, v)) && <p className="note-in">Values that are not validated say so in the file</p>}
      {to === "database" && !why && <p className="note-in">{`${several(kept.reduce((n, t) => n + measuredIn(p, t, v), 0), "value")} as ${personName(p, p.me ?? "")}`}</p>}
    </Form>
  );
}
