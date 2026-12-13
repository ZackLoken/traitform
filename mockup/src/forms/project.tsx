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
  const why = !name.trim() ? "Name it first" : p.projects.some((x) => x.name === name.trim()) ? "Another project has this name" : asks && !person.trim() ? "Add your name first" : null;
  return (
    <Form title="New project" main="Create" why={why} onMain={() => createProject(name.trim(), asks ? person.trim() : undefined)}>
      <Text name="Name" value={name} onText={setName} first wide />
      {asks && <Text name={say("Person/none")} state="Person/none" value={person} onText={setPerson} wide note="Shown beside your work. Asked only once." />}
      <p className="note-in">Kept on this computer</p>
    </Form>
  );
}

/** The dialog that renames a project. */
export function Rename() {
  const { p, on } = useAbout();
  const x = p.projects.find((y) => y.id === on?.id) ?? p.projects.find((y) => y.id === p.open);
  const [name, setName] = useState(x?.name ?? "");
  const why = !name.trim() ? "Name it first" : name.trim() === x?.name ? "It has this name" : p.projects.some((y) => y !== x && y.name === name.trim()) ? "Another project has this name" : null;
  const save = done(() => { if (x) act(`Renamed from ${x.name}:`, ref("project", x.id), (q) => ({ projects: withOne(q.projects, x.id, { name: name.trim() }) })); });
  return <Form title="Rename" main="Save" why={why} onMain={save}><Text name="Name" value={name} onText={setName} first wide /></Form>;
}

/** What each list of the program holds, one of it. */
const ONE_OF: Record<string, string> = {
  orchards: "orchard", plants: "plant", captures: "capture", labelings: "capture with labels", proposals: "capture with proposals", flights: "flight", rasters: "layer", samples: "sample", capturePlans: "capture plan", selections: "selection", flags: "flag", methods: "method",
  runs: "training run", sweeps: "sweep", models: "model", inferences: "inference run", evaluations: "evaluation", references: "table of reference measurements", exports: "export", traits: "trait", datasets: "dataset", subjects: "subject", files: "file", instructions: "instruction",
};
const WHYS = ["Blurred", "Not this plant", "Two of the same", "Nothing to see"];
/** Why a thing cannot be taken out, where something else stands on it. */
function heldBy(p: Program, on: Ref): string | null {
  if (on.kind === "subject") { const t = p.traits.find((x) => x.subject === on.id); return t ? `${withCrop(p, t)} uses it. Remove the trait first.` : null; }
  if (on.kind === "model") return index(p).model.get(on.id)?.inUse ? "In use now. Use another model first." : null;
  if (on.kind === "orchard" && p.databases.length && index(p).orchard.get(on.id)?.found) return "It is from the plant database. Remove it there.";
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
      <p className="note-in">Results and training skip it. You can restore it.</p>
    </Form>
  );
  if (on.kind === "project") return (
    <Form title={`Remove ${name}`} main="Remove" why={typed.trim() === name ? null : "Name the project to remove it"} onMain={done(() => { act("Removed the project", on, (q) => ({ projects: withOne(q.projects, on.id, { state: "archived", since: q.today }) })); if (on.id === p.open) go({ page: "projects" }); })}>
      <p>Its images stay in their folders. You can restore it.</p>
      <Text name="Project name" value={typed} onText={setTyped} hint={name} first wide />
    </Form>
  );
  if (on.kind === "proposals") return (
    <Form title="Remove proposals" main="Remove" onMain={done(() => act("Removed the proposals of", on, (q) => ({ proposals: withOne(q.proposals, on.id, { removed: { by: q.me ?? "", on: q.today } }) })))}>
      <p>{`${name}. Accepted labels are kept.`}</p>
    </Form>
  );
  const parts = partsWith(p, on);
  const held = heldBy(p, on) ?? (parts.length ? null : "It cannot be removed here");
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
      {!held && others.length > 0 && <Asks name="Also removed"><ul className="finds">{others.map((x) => <li key={x.list}>{x.n > 1 && ONE_OF[x.list].startsWith("capture with") ? `${count(x.n)} ${ONE_OF[x.list].replace("capture", "captures")}` : several(x.n, ONE_OF[x.list])}</li>)}</ul></Asks>}
      {!held && runs.length > 0 && <Asks name="Trained on it"><ul className="finds">{runs.map((r) => <li key={r.id}><Name of={ref("run", r.id)} /></li>)}</ul></Asks>}
      {!held && <Text name="Why" value={why} onText={setWhy} hint="Not needed" wide />}
      {!held && <p className="note-in">You can restore it in History</p>}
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
    const files = [{ id: "b1", name: "Cuttings 2023", images: 640 }, { id: "b2", name: "Nursery 2022", images: 412 }].filter((x) => !p.projects.some((y) => y.id === x.id));
    return (
      <Form title="Restore a project">
        <Finder name="Files" where="Lab drive, Backups" onPick={(id) => { const f = files.find((x) => x.id === id); if (f) done(() => act("Restored", ref("project", id), (q) => ({ projects: [...q.projects, { id, name: f.name, place: "This computer", crops: namesNow().crops.slice(0, 1).map((c) => c.name), orchards: 1, images: f.images, opened: q.today, state: "here" }] })))(); }} all={files.map((x) => ({ id: x.id, name: `${x.name}.zip`, about: `1 orchard, ${x.images} images` }))} />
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
    <Form title="Restore" why={!l && !m ? "Only labels and methods have versions" : now ? "This version is in use. Swap shows the other one." : null} onMain={save}>
      <p>{l ? `Version ${n} of ${nameOf(p, ref("labeling", l.id))}. Newer versions are kept. This one is saved as version ${l.versions.length + 1}.` : m ? `Method ${m.version} of ${nameOf(p, ref("trait", m.trait))}` : "Only labels and methods have versions"}</p>
      <Text name="Why" value={why} onText={setWhy} hint="Not needed" wide first />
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
  const why = !bare ? "Add its address first" : !/^[a-z0-9.-]+[.][a-z]{2,}([/].*)?$/i.test(bare) ? "Use an address like plants.example.org" : code.trim().length < 4 ? "Add its access code first" : null;
  return (
    <Form title="Connect" why={why} onMain={done(() => act("Connected", what === "app" ? ref("app", "app") : ref("database", "db1"), (q) => connected(q, namesNow(), what, bare)))}>
      {open.length > 1 && <Ways name="System" all={open} value={what} onPick={setWhat} />}
      <Text name="Address" value={address} onText={setAddress} hint={what === "app" ? "field.example.org" : "plants.example.org"} first wide />
      <Text name="Access code" value={code} onText={setCode} wide note={what === "app" ? "Shown in the field app, next to your name" : "Ask the person who runs the database"} />
    </Form>
  );
}
/** The dialog that signs in to a plant database with a code. */
export function SignIn() {
  const { p } = useAbout();
  const [code, setCode] = useState("");
  return (
    <Form title="Sign in" why={code.trim().length < 4 ? "Add your access code first" : null} onMain={done(() => act("Signed in to", ref("app", "app"), (q) => ({ app: q.app && { ...q.app, signedIn: true, read: q.today } })))}>
      <Text name="Access code" value={code} onText={setCode} first wide note={`Shown in ${p.app?.name ?? "the field app"}, next to your name`} />
    </Form>
  );
}

/** Write down what went wrong, and see exactly what goes with it. */
export function ReportIssue() {
  const { p, here } = useAbout();
  const [text, setText] = useState("");
  const hand = useApp((s) => s.hand);
  const goes = [`Page: ${pageRow(here.page).name}`, `Selected: ${hand && hand.kind !== "page" ? `one ${hand.kind}` : "nothing"}`, `Project: ${several(p.orchards.length, "orchard")} and ${several(p.captures.reduce((n, c) => n + c.count, 0), "image")}`, "Not included: images, names, measurements"];
  return (
    <Form title="Report problem" main="Save" wide={540} why={text.trim() ? null : "Name the problem first"} onMain={done(() => act("Reported problem:", ref("report", `n${p.reports.length + 1}`), (q) => ({ reports: [{ id: `n${q.reports.length + 1}`, on: q.today, text: text.trim(), by: q.me ?? "", saved: q.today }, ...q.reports] })))}>
      <label className="q"><span className="q-name">What is wrong</span><textarea className="typed wide" aria-label="What is wrong" rows={4} value={text} autoFocus onChange={(e) => setText(e.target.value)} /></label>
      <Asks name="Included in the report"><ul className="finds">{goes.map((x) => <li key={x}>{x}</li>)}</ul></Asks>
      <p className="note-in">Saved as a file in Files</p>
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
        name={f?.folder ?? project} where={f ? `This computer, Documents, ${project}` : "This computer, Documents"} value={f?.id}
        all={f ? p.files.filter((x) => x.folder === f.folder).map((x) => ({ id: x.id, name: x.name, about: `${x.size} KB` })) : folders.map((x) => ({ id: p.files.find((y) => y.folder === x)?.id ?? "", name: x, folder: true, about: several(p.files.filter((y) => y.folder === x).length, "file") }))}
        onPick={(id) => done(() => go({ page: "project/files", of: id }))()}
      />
    </Form>
  );
}
