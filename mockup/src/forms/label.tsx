import { useState } from "react";

import { go } from "../app/store";
import { propose } from "../canvas/edit";
import { front } from "../canvas/view";
import { day, index, orchardName, type Program, type Subject, whereOf, withCrop } from "../program";
import { Asks, Form, Ticks, Ways } from "../ui/Form";
import { count, several } from "../words";
import { done, useAbout } from "./kit";

/** The images of a date that nobody labeled for a subject, spread over it, sixty at most. */
function unlabeled(p: Program, subject: string, capture: string): number[] {
  const c = index(p).capture.get(capture);
  const held = new Set(p.labelings.filter((l) => l.capture === capture && l.subject === subject).flatMap((l) => l.images));
  const open = Array.from({ length: c?.count ?? 0 }, (_, i) => i).filter((i) => !held.has(i));
  const every = Math.max(1, Math.floor(open.length / 60));
  return open.filter((_, i) => i % every === 0).slice(0, 60);
}

/** Ask the agent to propose labels, on the image in hand or on whole dates. */
export function AutoAnnotate() {
  const { p, here, on, v } = useAbout();
  const f = here.page === "annotate/image" ? front() : null;
  const image = on?.kind === "image" ? on.id : f?.image.id;
  const at = whereOf(image ?? "-0");
  const scene = index(p).capture.get(at[0])?.scene;
  const subjects = p.subjects.filter((s: Subject) => (image ? s.scene === scene : v.captures.some((c) => c.scene === s.scene)));
  const [subject, setSubject] = useState(f?.s.id ?? subjects[0]?.id ?? "");
  const [days, setDays] = useState<string[]>(on?.kind === "capture" ? [on.id] : []);
  const s = index(p).subject.get(subject);
  const dates = v.captures.filter((c) => c.scene === s?.scene && index(p).plant.get(c.plants[0])?.crop === s?.crop).sort((a, b) => (a.day < b.day ? 1 : -1));
  const picks = image ? [{ capture: at[0], images: [at[1]] }] : days.map((capture) => ({ capture, images: unlabeled(p, subject, capture) })).filter((x) => x.images.length);
  const n = picks.reduce((k, x) => k + x.images.length, 0);
  const why = !s ? "Add a subject first" : !image && !days.length ? "Pick a date first" : !n ? "Every image of it is labeled" : null;
  return (
    <Form title="Auto-annotate" main="Start" why={why} onMain={done(() => { propose(subject, picks); if (!image) go({ page: "annotate/queue", find: "Proposals" }); else if (f && f.s.id !== subject) go({ page: "annotate/image", of: image, subject }); })}>
      {subjects.length > 0 && <Ways name="What" all={subjects.map((x) => ({ id: x.id, name: withCrop(p, x) }))} value={subject} onPick={(x) => { setSubject(x); setDays([]); }} />}
      {image ? <Asks name="On"><span>This image</span></Asks> : <Ticks name="On which dates" all={dates.map((c) => ({ id: c.id, name: `${day(c.day)}, ${orchardName(p, c.orchard)}`, about: `${count(unlabeled(p, subject, c.id).length)} of ${count(c.count)}` }))} on={days} onTick={setDays} most={7} />}
      <p className="note-in">{n ? `TCIP Agent proposes labels on ${several(n, "image")}. None counts until you accept it.` : "None counts until you accept it"}</p>
    </Form>
  );
}
