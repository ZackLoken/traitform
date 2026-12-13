import { remade, unread, waitsFor } from "../app/work";
import { act, withOne } from "../app/act";
import { useApp, go } from "../app/store";
import { disconnected, index, type AgentPlan, methodNow, nameOf, type Program, ref, type Ref, type Step, grows, plantsFor } from "../program";

/** The commands that act at once, with nothing to ask. */

const trait = (p: Program, on: Ref | null, of?: string) => index(p).trait.get(on?.kind === "trait" || on?.kind === "result" ? on.id : (of ?? ""));
/** A mark of the person at work, today. */
const mine = (q: Program) => ({ by: q.me ?? "", on: q.today });

/** Confirm a trait's definition and the method that is proposed or in use. */
export function confirmTrait(p: Program, on: Ref | null, of?: string): void {
  const t = trait(p, on, of);
  if (t) act("Confirmed", ref("trait", t.id), (q) => {
    const offered = q.methods.find((m) => m.trait === t.id && m.state === "proposed");
    return {
      traits: withOne(q.traits, t.id, { confirmed: mine(q), revoked: undefined, redefined: undefined }),
      methods: offered ? q.methods.map((m) => (m.trait !== t.id ? m : m === offered ? { ...m, state: "in use" } : m.state === "in use" ? { ...m, state: "earlier" } : m)) : q.methods,
    };
  });
}
/** Revoke the confirmation of a trait. */
export function revokeTrait(p: Program, on: Ref | null, of?: string): void {
  const t = trait(p, on, of);
  if (t) act("Revoked the confirmation of", ref("trait", t.id), (q) => ({ traits: withOne(q.traits, t.id, { confirmed: null, revoked: q.today }) }));
}

/** The flights whose heights of a trait's crop nobody has worked out yet. */
export const waitingFlights = (p: Program, trait_: string) => {
  const t = index(p).trait.get(trait_);
  return methodNow(p, trait_)?.how === "points" ? p.rasters.filter((r) => r.waits && grows(index(p).orchard.get(r.orchard), t?.crop ?? "")) : [];
};
/** The traits whose results are behind what they were made from: the one asked for, or every one. */
export const behind = (p: Program, on: Ref | null, of?: string): string[] => {
  const t = trait(p, on, of);
  return (t ? [t] : p.traits).filter((x) => waitsFor(p, x.id) || waitingFlights(p, x.id).length).map((x) => x.id);
};
/** Work out again what is behind, from what its method and its model are now. */
export function updateResults(p: Program, on: Ref | null, of?: string): void {
  const ids = new Set(behind(p, on, of).filter((x) => !unread(p, x)));
  const [first] = ids;
  if (!first) return;
  const flights = new Set([...ids].flatMap((x) => waitingFlights(p, x).map((r) => r.id)));
  act(ids.size > 1 ? `Updated ${ids.size} results, one of them:` : "Updated the results of", ref("result", first), (q) => ({
    ...remade(q, [...ids]),
    rasters: flights.size ? q.rasters.map((r) => (flights.has(r.id) ? { ...r, waits: false } : r)) : q.rasters,
  }));
  const { page } = useApp.getState().here;
  if (page !== "project/trait" && !page.startsWith("results/")) go({ page: "results/trait", of: first });
}

/** Leave a plant, an image or a value out of every result, or take it in again. */
export const isExcluded = (p: Program, on: Ref | null, of?: string): boolean => !!on && keysFor(p, on, of).some((k) => p.excluded.has(k));
/** What leaving a thing out leaves out: an image, or the values of some plants, of one trait where its result is in hand and of every one else. */
function keysFor(p: Program, on: Ref, of?: string): string[] {
  if (on.kind === "image") return [`image/${on.id}`];
  return plantsFor(p, on).flatMap((x) => p.traits.filter((t) => t.crop === x.crop && methodNow(p, t.id) && (!index(p).trait.has(of ?? "") || t.id === of)).map((t) => `${t.id}/${x.id}`));
}
/** Exclude a thing and what it holds from the results. */
export function exclude(p: Program, on: Ref | null, of?: string): void {
  if (on) act("Excluded", on, (q) => ({ excluded: new Map([...q.excluded, ...keysFor(p, on, of).map((k): [string, string] => [k, "Excluded by a person"])]) }));
}
/** Include again a thing that was excluded. */
export function include(p: Program, on: Ref | null, of?: string): void {
  if (on) { const keys = new Set(keysFor(p, on, of)); act("Included", on, (q) => ({ excluded: new Map([...q.excluded].filter(([k]) => !keys.has(k))) })); }
}

/** Disconnect a plant database or the field app. */
export function disconnect(p: Program, on: Ref | null): void {
  const d = p.databases.find((x) => x.id === on?.id) ?? (p.app && on?.kind !== "database" ? undefined : p.databases[0]);
  const of = d ? ref("database", d.id) : ref("app", "app");
  act(`Disconnected ${nameOf(p, of)}`, null, (q) => disconnected(q, d ? "database" : "app", d?.id ?? ""));
}

/** Order the images nobody labeled by what the newest model is least certain of. */
export const queueModel = (p: Program) => [...p.models].filter((m) => m.record && m.state === "here").sort((a, b) => Number(b.inUse) - Number(a.inUse) || b.n - a.n)[0];
/** Build the review queue with the newest model of its subject. */
export function buildQueue(p: Program): void {
  const m = p.models.filter((x) => x.subject === p.queue?.subject && x.record && x.state === "here").sort((a, b) => b.n - a.n)[0] ?? queueModel(p);
  if (m) act("Built the review queue with", ref("model", m.id), (q) => ({ queue: { subject: m.subject, model: m.id, on: q.today } }));
}

/** The plan asked for, or the newest one. */
const planNow = (p: Program, of?: string): AgentPlan | undefined => p.agentPlans.find((a) => a.id === of) ?? p.agentPlans[0];
/** The step of a plan that is in hand: the one picked, or the first that waits on a person. */
export const stepNow = (p: Program, on: Ref | null, of?: string): Step | undefined => { const all = planNow(p, of)?.steps ?? []; return all.find((s) => s.id === on?.id) ?? all.find((s) => s.needs === "Awaiting approval") ?? all.find((s) => s.state !== "done"); };
/** Change the steps of a plan, kept as one step of History. */
const steps = (what: string, of: string | undefined, change: (all: Step[]) => Step[]): void => {
  const a = planNow(useApp.getState().program, of);
  if (a) act(what, ref("agentplan", a.id), (q) => ({ agentPlans: withOne(q.agentPlans, a.id, { steps: change(a.steps), edited: q.me ?? "" }) }));
};
/** Approve the step of a plan in hand. */
export function approveStep(p: Program, on: Ref | null, of?: string): void {
  const s = stepNow(p, on, of);
  if (s) steps("Approved a step of", of, (all) => all.map((x) => (x.id === s.id ? { ...x, needs: "Approved", state: x.state === "paused" ? "next" : x.state, why: undefined } : x)));
}
/** Remove the step of a plan in hand. */
export function removeStep(p: Program, on: Ref | null, of?: string): void {
  const s = stepNow(p, on, of);
  if (s) steps("Removed a step of", of, (all) => all.filter((x) => x.id !== s.id));
}
/** Stop a plan, skipping every step not completed. */
export function cancelPlan(of?: string): void {
  steps("Stopped", of, (all) => all.map((x) => (x.state === "done" ? x : { ...x, state: "skipped", why: "stopped by a person" })));
}
