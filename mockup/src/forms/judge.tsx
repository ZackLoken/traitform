import { useState } from "react";

import { judgedTrait, startEvaluation, startSweep } from "../app/work";
import { turn } from "../app/store";
import { index, judge, leadTrait, methodNow, ref, resultOf, subjectName, VARIED, withCrop, yearOf, yearsMeasured, yearsOf, day } from "../program";
import { columnsOf } from "../pages/results";
import { taught, viewOf, yearOfResult } from "../states";
import { Asks, Form, Text, Ways } from "../ui/Form";
import { Name } from "../ui/said";
import { count, several } from "../words";
import { done, numberIn, useAbout } from "./kit";

/** The dialogs that judge a method, and that try a parameter out. */

const CLOSE: Partial<Record<string, string>> = { size: "How far off a size may be", count: "How far off a count may be", number: "How far off it may be", "3D size": "How far off a height may be", percent: "How many points off it may be", date: "How many days off it may be" };
/** Judge the method of a trait on plants its model never learned from. */
export function EvaluateForm() {
  const { p, on, here } = useAbout();
  const t = index(p).trait.get(judgedTrait(p, [on?.id, here.of, here.at]) ?? "");
  const m = t && methodNow(p, t.id);
  const tables = p.references.filter((r) => r.trait === t?.id);
  const labeled = !!t?.subject && p.labelings.some((l) => l.subject === t.subject && l.completed);
  const years = t ? [...new Set([...yearsMeasured(p, t.id, yearsOf(p)), ...tables.map((r) => yearOf(r.on))])].sort((a, b) => b - a) : [];
  const earlier = p.evaluations.filter((e) => e.trait === t?.id).sort((a, b) => (a.on < b.on ? 1 : -1))[0];
  const [against, setAgainst] = useState(earlier?.against ?? tables[0]?.id ?? "labels");
  const held = tables.find((r) => r.id === against);
  const ways = held ? years.filter((y) => y === yearOf(held.on)) : years;
  const [asked, setYear] = useState<number | undefined>(earlier?.year);
  const year = ways.find((y) => y === asked) ?? ways[0];
  const [near, setNear] = useState("");
  if (!t || !m) return null;
  const asks = !t.allowed && !["rating", "category", "presence"].includes(t.kind);
  const n = year ? judge(p, { trait: t.id, method: m.id, year, orchards: [], against }).plants.length : 0;
  const why = !year ? "No year has numbers to judge" : !n ? "No plant has both a number and a reference" : asks && !numberIn(near) ? "Say how far off is still right" : null;
  return (
    <Form title={`Evaluate ${withCrop(p, t).toLowerCase()}`} main="Start" why={why} onMain={done(() => startEvaluation(p, { trait: t.id, year: year as number, against, allowed: asks ? (numberIn(near) ?? undefined) : undefined }))}>
      <p className="note-in"><Name of={ref("method", m.id)}>{`Version ${m.version} of its method`}</Name>{m.model ? <>{" with "}<Name of={ref("model", m.model)} /></> : null}</p>
      <Ways name="Against" tall all={[...tables.map((r) => ({ id: r.id, name: r.name, about: `${several(r.rows.length, "plant")}, ${day(r.on)}` })), ...(m.how === "points" ? [] : [{ id: "labels", name: "Labels by people on the holdout", about: labeled ? "Plants the model never learned from" : undefined, why: labeled ? null : "Nothing is labeled yet" }])]} value={against} onPick={setAgainst} />
      {ways.length > 1 && <Ways name="Year" all={ways.map((y) => ({ id: String(y), name: String(y) }))} value={String(year)} onPick={(y) => setYear(Number(y))} />}
      {asks && <Text name={CLOSE[t.kind] ?? "How far off it may be"} value={near} onText={setNear} hint={t.unit || "2"} note={t.unit ? `In ${t.unit}. Kept with the trait` : "Kept with the trait"} />}
      <Asks name="Judged on"><span>{year ? `${several(n, "plant")}${resultOf(p, t.id, year).measured ? ` of ${count(resultOf(p, t.id, year).measured)} with a number` : ""}` : "None"}</span></Asks>
    </Form>
  );
}

/** Try several values of one parameter, a run for each. */
export function SweepForm() {
  const { p, on, here } = useAbout();
  const w = p.sweeps.find((x) => x.id === on?.id || x.id === here.of);
  const t = w ? leadTrait(p, w.subject) : taught(p, index(p).run.get(on?.id ?? here.of ?? "")?.trait ?? here.of);
  const [over, setOver] = useState(w ? (Object.keys(VARIED).find((x) => VARIED[x].name === w.over) ?? "rate") : "rate");
  const [n, setN] = useState("5");
  if (!t?.subject) return null;
  const tried = p.sweeps.filter((x) => x.subject === t.subject && x.over === VARIED[over].name).flatMap((x) => x.trials.map((y) => y.value));
  const { from, unit } = VARIED[over];
  const values = [...from.filter((x) => !tried.includes(x)), ...from.filter((x) => tried.includes(x))].slice(0, Number(n)).sort((a, b) => a - b);
  return (
    <Form title={`New sweep for ${subjectName(p, t.subject).toLowerCase()}`} main="Start" onMain={done(() => startSweep(t.subject as string, over, Number(n)))}>
      <Ways name="What to vary" all={Object.entries(VARIED).map(([id, x]) => ({ id, name: x.name }))} value={over} onPick={setOver} />
      <Ways name="How many values" all={["3", "5", "7"].map((id) => ({ id, name: id }))} value={n} onPick={setN} />
      <Asks name="It tries" note="One run each, about 12 min. The rest stays as suggested"><span>{values.map((x) => `${x.toLocaleString("en-US", { maximumFractionDigits: 5 })}${unit ? ` ${unit}` : ""}`).join(", ")}</span></Asks>
    </Form>
  );
}

/** Show another trait beside those the selections are read by. */
export function ColumnForm() {
  const { p, here } = useAbout();
  const own = p.selections.filter((z) => index(p).plant.get(z.plant)?.crop === (here.by ?? index(p).plant.get(p.selections.find((y) => y.id === here.of)?.plant ?? p.selections[0]?.plant ?? "")?.crop));
  const lead = index(p).trait.get(own[0]?.trait ?? "");
  const shown = lead ? columnsOf(p, here, lead, yearOfResult(p, lead, viewOf(p, here))) : [];
  const all = p.traits.filter((t) => t.crop === lead?.crop && !shown.includes(t.id) && yearsMeasured(p, t.id, yearsOf(p)).length);
  const [on, setOn] = useState(all[0]?.id);
  return (
    <Form title="Add column" main="Add" why={all.length ? null : "Every trait with numbers is here"} onMain={done(() => turn({ subject: [...shown, on].join() }, true))}>
      <Ways name="Trait" tall all={all.map((t) => ({ id: t.id, name: t.name }))} value={on} onPick={setOn} />
    </Form>
  );
}
