/** The dialogs of labeling: completing an image with something still waiting, and asking the agent to propose labels. */
import { useState } from "react";

import { go } from "../app/store";
import { propose, complete, unruled } from "../canvas/edit";
import { front } from "../canvas/view";
import { day, index, orchardName, type Program, type Subject, whereOf, withCrop, showing } from "../program";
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

/** What becomes of what still waits for a person on an image that is said to be done: one answer for all of it. */
export function CompleteForm() {
  const f = front();
  if (!f) return null;
  const waits = unruled(f);
  const drew = waits.filter((y) => y.layer.kind === "labels").length;
  return (
    <Form title="Complete" wide={420}>
      <p>{`${several(waits.length, drew === waits.length ? "label" : "proposal")} of Agent on this image ${waits.length === 1 ? "is" : "are"} not reviewed`}</p>
      <div className="pair answers-all"><button type="button" className="cmd main" onClick={done(() => complete("Accepted"))}><span>Accept all</span></button><button type="button" className="cmd" onClick={done(() => complete("Rejected"))}><span>Reject all</span></button></div>
    </Form>
  );
}

/** Ask the agent to propose labels, on the image in hand or on whole dates. */
export function AutoAnnotate() {
  const { p, here, on, v } = useAbout();
  const f = here.page === "annotate/image" ? front() : null;
  const image = on?.kind === "image" ? on.id : f?.image.id;
  const at = whereOf(image ?? "-0");
  const scene = index(p).capture.get(at[0])?.scene;
  const subjects = p.subjects.filter((s: Subject) => (image ? s.scene === scene : [...v.captures, ...v.maps].some((c) => c.scene === s.scene)));
  const [subject, setSubject] = useState(f?.s.id ?? subjects[0]?.id ?? "");
  const [days, setDays] = useState<string[]>(on?.kind === "capture" ? [on.id] : []);
  const s = index(p).subject.get(subject);
  const dates = (s ? showing(p, s).filter((c) => v.captures.includes(c) || v.maps.includes(c)) : []).sort((a, b) => (a.day < b.day ? 1 : -1));
  const picks = image ? [{ capture: at[0], images: [at[1]] }] : days.map((capture) => ({ capture, images: unlabeled(p, subject, capture) })).filter((x) => x.images.length);
  const n = picks.reduce((k, x) => k + x.images.length, 0);
  const why = !s ? "Add a subject first" : !image && !days.length ? "Select a date first" : !n ? "All its images are labeled" : null;
  return (
    <Form title="Auto-label" main="Start" why={why} onMain={done(() => { propose(subject, picks); if (!image) go({ page: "annotate/queue", filter: ["kind:Proposals"] }); else if (f && f.s.id !== subject) go({ page: "annotate/image", of: image, subject }); })}>
      {subjects.length > 0 && <Ways name="Subject" all={subjects.map((x) => ({ id: x.id, name: withCrop(p, x) }))} value={subject} onPick={(x) => { setSubject(x); setDays([]); }} />}
      {image ? <Asks name="On"><span>This image</span></Asks> : <Ticks name="Dates" all={dates.map((c) => ({ id: c.id, name: `${day(c.day)}, ${orchardName(p, c.orchard)}`, about: `${count(unlabeled(p, subject, c.id).length)} of ${count(c.count)}` }))} on={days} onTick={setDays} most={7} />}
      <p className="note-in">{n ? `Proposals on ${several(n, "image")}. You review them next.` : "You review the proposals next"}</p>
    </Form>
  );
}
