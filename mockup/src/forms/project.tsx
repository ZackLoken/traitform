import { useState } from "react";

import { act, withOne } from "../app/act";
import { createProject, go, namesNow, useApp } from "../app/store";
import { pageRow } from "../design";
import { editedAt, imageId, index, nameOf, partsWith, type Program, putBack, ref, type Ref, withCrop, without } from "../program";
import { connected } from "../program/connect";
import { Asks, Finder, Form, Text, Ways } from "../ui/Form";
import { Name } from "../ui/said";
import { count, say, several } from "../words";
import { done, useAbout } from "./kit";

/** The dialogs of projects, of what is connected, and of what is taken out and put back. */

export function NewProject() {
  const { p } = useAbout();
  const [name, setName] = useState("");
  const [person, setPerson] = useState("");
  const asks = p.me === null;
  const why = !name.trim() ? "Give it a name first" : p.projects.some((x) => x.name === name.trim()) ? "A project has that name" : asks && !person.trim() ? "Say who you are first" : null;
  return (
    <Form title="New project" main="Create" why={why} onMain={() => createProject(name.trim(), asks ? person.trim() : undefined)}>
      <Text name="Name" value={name} onText={setName} first wide />
      {asks && <Text name={say("Person/none")} state="Person/none" value={person} onText={setPerson} wide note="Asked once. It stands beside what you do." />}
      <p className="note-in">It is kept on this laptop</p>
    </Form>
  );
}

export function Rename() {
  const { p, on } = useAbout();
  const x = p.projects.find((y) => y.id === on?.id) ?? p.projects.find((y) => y.id === p.open);
  const [name, setName] = useState(x?.name ?? "");
  const why = !name.trim() ? "Give it a name first" : name.trim() === x?.name ? "It has that name" : p.projects.some((y) => y !== x && y.name === name.trim()) ? "A project has that name" : null;
  const save = done(() => { if (x) act(`Renamed from ${x.name}:`, ref("project", x.id), (q) => ({ projects: withOne(q.projects, x.id, { name: name.trim() }) })); });
  return <Form title="Rename" main="Save" why={why} onMain={save}><Text name="Name" value={name} onText={setName} first wide /></Form>;
}

/** What each list of the program holds, one of it. */
const ONE_OF: Record<string, string> = {
  orchards: "orchard", plants: "plant", captures: "visit", labelings: "set of labels", proposals: "set of proposals", flights: "flight", rasters: "map", samples: "sample", capturePlans: "capture plan", selections: "selection", flags: "flag", methods: "method",
  runs: "training run", sweeps: "sweep", models: "model", inferences: "inference run", evaluations: "evaluation", references: "reference table", exports: "export", traits: "trait", datasets: "dataset", subjects: "subject", files: "file", instructions: "instruction",
};
const WHYS = ["Blurred", "Wrong plant", "Taken twice", "Nothing to see"];
/** Why a thing cannot be taken out, where something else stands on it. */
function heldBy(p: Program, on: Ref): string | null {
  if (on.kind === "subject") { const t = p.traits.find((x) => x.subject === on.id); return t ? `${withCrop(p, t)} is measured with it. Remove that trait first.` : null; }
  if (on.kind === "model") return index(p).model.get(on.id)?.inUse ? "It is the model in use. Use another one first." : null;
  if (on.kind === "orchard" && p.databases.length && index(p).orchard.get(on.id)?.found) return "The plant database holds it. It is removed there.";
  if (on.kind === "trait" && index(p).trait.get(on.id)?.inDatabase) return null;
  return null;
}
/** The page a thing is listed on, where a person stands once it is gone. */
const LISTED: Partial<Record<Ref["kind"], string>> = {
  orchard: "project/orchards", trait: "project/traits", subject: "annotate/subjects", dataset: "project/images", capture: "project/images", labeling: "annotate/labels", reference: "project/reference", plan: "project/capture", file: "project/files",
  model: "training/models", instruction: "project/plan", raster: "project/images", export: "results/exports", evaluation: "results/traits",
};
/** Take something out, once what goes with it was read. Every bit of it comes back with Restore. */
export function Remove() {
  const { p, on } = useAbout();
  const [why, setWhy] = useState("");
  const [typed, setTyped] = useState("");
  if (!on) return null;
  const name = nameOf(p, on);
  if (on.kind === "image") return (
    <Form title={`Remove ${name}`}>
      <Ways name="Why" all={WHYS.map((x) => ({ id: x, name: x }))} value={undefined} onPick={(x) => done(() => act("Removed", on, (q) => ({ notes: new Map(q.notes).set(on.id, { ...q.notes.get(on.id), removed: { by: q.me ?? "", on: q.today, why: x } }) })))()} />
      <p className="note-in">Every result and every run leaves it out. Restore brings it back.</p>
    </Form>
  );
  if (on.kind === "project") return (
    <Form title={`Remove ${name}`} main="Remove" why={typed.trim() === name ? null : "Type its name first"} onMain={done(() => { act("Removed the project", on, (q) => ({ projects: withOne(q.projects, on.id, { state: "archived", since: q.today }) })); if (on.id === p.open) go({ page: "projects" }); })}>
      <p>It leaves the projects in use. Its images stay where they are, and Restore brings it back.</p>
      <Text name="Type its name" value={typed} onText={setTyped} hint={name} first wide />
    </Form>
  );
  if (on.kind === "proposals") return (
    <Form title="Remove proposals" main="Remove" onMain={done(() => act("Removed the proposals of", on, (q) => ({ proposals: withOne(q.proposals, on.id, { removed: { by: q.me ?? "", on: q.today } }) })))}>
      <p>{`${name}. What was accepted from them stays a label.`}</p>
    </Form>
  );
  const parts = partsWith(p, on);
  const held = heldBy(p, on) ?? (parts.length ? null : "It cannot be taken out here");
  const others = [...new Set(parts.map((x) => x.list))].flatMap((list) => { const own = parts.filter((x) => x.list === list && (x.item as { id?: string }).id !== on.id); return list !== "edited" && own.length ? [{ list, n: own.length }] : []; });
  const runs = on.kind === "labeling" ? p.runs.filter((r) => r.labelings.includes(on.id)) : [];
  const remove = done(() => {
    act("Removed", on, (q) => ({ ...without(q, parts), removed: [...q.removed, { id: `gone${q.done.length + 1}`, of: on, name, by: q.me ?? "", on: q.today, why: why.trim(), parts }] }));
    const to = LISTED[on.kind];
    if (to) go({ page: to });
  });
  return (
    <Form title="Remove" why={held} onMain={remove}>
      <p><b>{name}</b></p>
      {held && <p className="note-in">{held}</p>}
      {!held && others.length > 0 && <Asks name="Goes with it"><ul className="finds">{others.map((x) => <li key={x.list}>{x.n > 1 && ONE_OF[x.list].startsWith("set of") ? `${count(x.n)} ${ONE_OF[x.list].replace("set", "sets")}` : several(x.n, ONE_OF[x.list])}</li>)}</ul></Asks>}
      {!held && runs.length > 0 && <Asks name="These learned from it"><ul className="finds">{runs.map((r) => <li key={r.id}><Name of={ref("run", r.id)} /></li>)}</ul></Asks>}
      {!held && <Text name="Why" value={why} onText={setWhy} hint="Can be left empty" wide />}
      {!held && <p className="note-in">Restore, in History, brings all of it back</p>}
    </Form>
  );
}

/** Whether a thing was taken out and can come back. */
export const canRestore = (p: Program, on: Ref | null): boolean => !!on && (p.removed.some((x) => x.id === on.id || (x.of.kind === on.kind && x.of.id === on.id)) || (on.kind === "image" && !!p.notes.get(on.id)?.removed) || (on.kind === "proposals" && !!p.proposals.find((x) => x.id === on.id)?.removed) || (on.kind === "project" && p.projects.find((x) => x.id === on.id)?.state === "archived"));
/** Put back what was taken out, whatever kind of thing it is. Returns whether there was such a thing. */
export function restored(p: Program, on: Ref | null): boolean {
  if (!on || !canRestore(p, on)) return false;
  const gone = p.removed.find((x) => x.id === on.id || (x.of.kind === on.kind && x.of.id === on.id));
  if (gone) { act("Restored", gone.of, (q) => putBack(q, gone)); return true; }
  if (on.kind === "image" && p.notes.get(on.id)?.removed) { act("Restored", on, (q) => ({ notes: new Map(q.notes).set(on.id, { ...q.notes.get(on.id), removed: undefined }) })); return true; }
  if (on.kind === "proposals" && p.proposals.find((x) => x.id === on.id)?.removed) { act("Restored the proposals of", on, (q) => ({ proposals: withOne(q.proposals, on.id, { removed: undefined }) })); return true; }
  if (on.kind === "project" && p.projects.find((x) => x.id === on.id)?.state === "archived") { act("Restored", on, (q) => ({ projects: withOne(q.projects, on.id, { state: "here", since: undefined, opened: q.today }) })); return true; }
  return false;
}
/** The images that were taken out of the project. */
export const takenOut = (p: Program): string[] => [...p.notes].filter(([, x]) => x.removed).map(([id]) => id);
/** Put back every image that was taken out. */
export function allBack(): void {
  act(`Restored ${several(takenOut(useApp.getState().program).length, "image")}`, null, (q) => ({ notes: new Map([...q.notes].map(([id, x]) => [id, x.removed ? { ...x, removed: undefined } : x])) }));
}
/** Put an earlier version of two in the place of the one there is, or bring a project back from its file. */
export function Restore() {
  const { p, here } = useAbout();
  const [why, setWhy] = useState("");
  if (here.page !== "compare") {
    const files = [{ id: "b1", name: "Cutting trial 2023", images: 640 }, { id: "b2", name: "Nursery 2022", images: 412 }].filter((x) => !p.projects.some((y) => y.id === x.id));
    return (
      <Form title="Restore a project">
        <Finder name="Files" where="Lab drive, Backups" onPick={(id) => { const f = files.find((x) => x.id === id); if (f) done(() => act("Restored", ref("project", id), (q) => ({ projects: [...q.projects, { id, name: f.name, place: "Laptop", crops: namesNow().crops.slice(0, 1).map((c) => c.name), orchards: 1, images: f.images, opened: q.today, state: "here" }] })))(); }} all={files.map((x) => ({ id: x.id, name: `${x.name}.tcip`, about: `1 orchard, ${x.images} images` }))} />
      </Form>
    );
  }
  const at = (here.of ?? "").indexOf(":");
  const [kind, id] = [(here.of ?? "").slice(0, at), (here.of ?? "").slice(at + 1)];
  const [lid, n] = id.split("/");
  const l = kind === "labeling" ? p.labelings.find((x) => x.id === lid) : undefined;
  const m = kind === "method" ? index(p).method.get(id) : undefined;
  const now = (l && Number(n) === l.versions.length) || m?.state === "in use";
  const because = why.trim() ? `, ${why.trim().toLowerCase()},` : "";
  const save = done(() => {
    if (l) act(`Restored version ${n}${because} of`, ref("labeling", l.id), (q) => {
      const keys = l.images.map((i) => ({ i, key: `${imageId(l.capture, i)}/${l.subject}` }));
      const edited = new Map(q.edited);
      for (const { i, key } of keys) edited.set(key, editedAt(q, l, i, Number(n)));
      const was = keys.map(({ key }): [string, ReturnType<typeof editedAt> | undefined] => [key, q.edited.get(key)]);
      return { edited, labelings: withOne(q.labelings, l.id, { versions: [...l.versions, { n: l.versions.length + 1, by: q.me ?? "", on: q.today, changed: l.versions.slice(Number(n)).reduce((k, v) => k + v.changed, 0), was }] }) };
    });
    if (m) act(`Restored method ${m.version}${because} of`, ref("trait", m.trait), (q) => ({ methods: q.methods.map((x) => (x.trait !== m.trait ? x : x.id === m.id ? { ...x, state: "in use" } : x.state === "in use" ? { ...x, state: "earlier" } : x)) }));
    if (l) go({ page: "annotate/labels", of: l.id });
    if (m) go({ page: "project/trait", of: m.trait });
  });
  return (
    <Form title="Restore" why={!l && !m ? "Labels and methods have versions to go back to" : now ? "It is the one there is. Swap brings the other one here." : null} onMain={save}>
      <p>{l ? `Version ${n} of ${nameOf(p, ref("labeling", l.id))}. The ones after it are kept, and it becomes version ${l.versions.length + 1}.` : m ? `Method ${m.version} of ${nameOf(p, ref("trait", m.trait))}` : "Nothing with versions is compared"}</p>
      <Text name="Why" value={why} onText={setWhy} hint="Can be left empty" wide first />
    </Form>
  );
}

/** Connect a plant database or a field app by its address and an access code. */
export function Connect() {
  const { p, on } = useAbout();
  const open = [...(p.databases.length ? [] : [{ id: "database" as const, name: "A plant database" }]), ...(p.app ? [] : [{ id: "app" as const, name: "The field app" }])];
  const [what, setWhat] = useState<"database" | "app">(open.find((x) => x.id === on?.kind)?.id ?? open[0]?.id ?? "database");
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const bare = address.trim().replace(/^https?:[/]{2}/, "");
  const why = !bare ? "Give its address first" : !/^[a-z0-9.-]+[.][a-z]{2,}([/].*)?$/i.test(bare) ? "An address reads like plants.example.org" : code.trim().length < 4 ? "Give its access code first" : null;
  return (
    <Form title="Connect" why={why} onMain={done(() => act("Connected", what === "app" ? ref("app", "app") : ref("database", "db1"), (q) => connected(q, namesNow(), what, bare)))}>
      {open.length > 1 && <Ways name="What" all={open} value={what} onPick={setWhat} />}
      <Text name="Address" value={address} onText={setAddress} hint={what === "app" ? "field.example.org" : "plants.example.org"} first wide />
      <Text name="Access code" value={code} onText={setCode} wide note={what === "app" ? "The field app shows it beside your name" : "Whoever keeps the database gives it"} />
    </Form>
  );
}
export function SignIn() {
  const { p } = useAbout();
  const [code, setCode] = useState("");
  return (
    <Form title="Sign in" why={code.trim().length < 4 ? "Give your access code first" : null} onMain={done(() => act("Signed in to", ref("app", "app"), (q) => ({ app: q.app && { ...q.app, signedIn: true, read: q.today } })))}>
      <Text name="Access code" value={code} onText={setCode} first wide note={`${p.app?.name ?? "The field app"} shows it beside your name`} />
    </Form>
  );
}

/** Write down what went wrong, and see exactly what goes with it. */
export function ReportIssue() {
  const { p, here } = useAbout();
  const [text, setText] = useState("");
  const hand = useApp((s) => s.hand);
  const goes = [`Page: ${pageRow(here.page).name}`, `In hand: ${hand && hand.kind !== "page" ? `one ${hand.kind}` : "nothing"}`, `The project holds ${several(p.orchards.length, "orchard")} and ${several(p.captures.reduce((n, c) => n + c.count, 0), "image")}`, "No image, no name and no measurement goes with it"];
  return (
    <Form title="Report issue" main="Save" wide={540} why={text.trim() ? null : "Say what happened first"} onMain={done(() => act("Reported an issue:", ref("report", `n${p.reports.length + 1}`), (q) => ({ reports: [{ id: `n${q.reports.length + 1}`, on: q.today, text: text.trim(), by: q.me ?? "", saved: q.today }, ...q.reports] })))}>
      <label className="q"><span className="q-name">What happened</span><textarea className="typed wide" aria-label="What happened" rows={4} value={text} autoFocus onChange={(e) => setText(e.target.value)} /></label>
      <Asks name="What goes with your words"><ul className="finds">{goes.map((x) => <li key={x}>{x}</li>)}</ul></Asks>
      <p className="note-in">Saved as a file under Files, for you to send</p>
    </Form>
  );
}

/** The folder a file lies in, with what else is in it. */
export function OpenFolder() {
  const { p, on } = useAbout();
  const f = p.files.find((x) => x.id === on?.id || (on?.kind === "export" && x.of?.kind === "export" && x.of.id === on.id));
  const project = p.projects.find((x) => x.id === p.open)?.name ?? "";
  const folders = [...new Set(p.files.map((x) => x.folder))];
  return (
    <Form title="Open folder">
      <Finder
        name={f?.folder ?? project} where={f ? `Laptop, TCIP, ${project}` : "Laptop, TCIP"} value={f?.id}
        all={f ? p.files.filter((x) => x.folder === f.folder).map((x) => ({ id: x.id, name: x.name, about: `${x.size} KB` })) : folders.map((x) => ({ id: p.files.find((y) => y.folder === x)?.id ?? "", name: x, folder: true, about: several(p.files.filter((y) => y.folder === x).length, "file") }))}
        onPick={(id) => done(() => go({ page: "project/files", of: id }))()}
      />
    </Form>
  );
}
