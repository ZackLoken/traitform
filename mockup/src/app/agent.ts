import type { CommandName } from "../commands/registry";
import { front, goToItem } from "../canvas/view";
import { PAGES, pageRow } from "../design";
import { type AgentPlan, changed, methodNow, type Chat, type Event, imageId, index, type Message, nameOf, personName, type Program, queueOf, ref } from "../program";
import { act, withOne } from "./act";
import type { To } from "./here";
import { go, keep, useApp } from "./store";

/** The agent's side of the mockup: what it says when it is asked, and one conversation stepped from above the window. */

/** Change the program where nobody changed it: the conversation, what finished, the day. It is no line of History and Undo does not take it back. */
export function pass(make: (p: Program) => Partial<Program>): void {
  useApp.setState(({ program }) => ({ program: changed(program, make(program)) }));
  keep();
}
/** The conversation asked for, or the newest one. */
export const chatNow = (p: Program, id?: string): Chat | undefined => p.chats.find((c) => c.id === id) ?? p.chats[0];
/** Put words into the conversation in hand, or into a new one where there is none. */
function put(words: Message[], more: (p: Program) => Partial<Program> = () => ({}), name?: string): void {
  const { chat } = useApp.getState();
  pass((p) => {
    const now = chatNow(p, chat);
    const next: Chat = now ?? { id: `h${p.chats.length + 1}`, name: name ?? "New chat", on: p.today, messages: [] };
    const one = { ...next, name: next.messages.length ? next.name : (name ?? next.name), messages: [...next.messages, ...words] };
    return { ...more(p), chats: now ? withOne(p.chats, now.id, one) : [one, ...p.chats] };
  });
}
/** Start a new conversation, or take the empty one there is. */
export function newChat(): void {
  const { program: p } = useApp.getState();
  const empty = p.chats.find((c) => !c.messages.length);
  const id = empty?.id ?? `h${p.chats.length + 1}`;
  if (!empty) pass((q) => ({ chats: [{ id, name: "New chat", on: q.today, messages: [] }, ...q.chats] }));
  useApp.setState({ chat: id });
  focusAsk();
}
/** Put the cursor in the field to ask the agent. */
const focusAsk = (): void => { setTimeout(() => document.querySelector<HTMLInputElement>("[data-ask]")?.focus(), 0); };

/** Where the agent takes a person, with the item it speaks of in hand. */
function show(p: Program, not?: string): { to: To; say: () => Message } | null {
  const w = queueOf(p).find((x) => x.image !== not);
  if (!w) return null;
  const flag = p.flags.find((x) => x.image === w.image && x.subject === w.subject && !x.resolved);
  return {
    to: { page: "annotate/image", of: w.image, subject: w.subject, at: flag?.shape ?? undefined },
    say: () => { const f = front(); return { from: "agent", text: ["Next: ", ref("image", w.image), f?.item ? `. Item ${f.item.n} of ${f.items.length}.` : ".", ...(flag ? [` ${personName(p, flag.by)}: ${flag.text}`] : [])] }; },
  };
}
/** Take the person to the next thing to look at and say what it is; false where there is none. */
function lead(p: Program, not?: string): boolean {
  const one = show(p, not);
  if (!one) return false;
  goToItem(one.to);
  put([one.say()]);
  return true;
}

/** Say something to the agent. It answers from what the program holds, shows what it is asked to show, and writes a plan of the rest. */
export function tell(text: string, names: CommandName[]): void {
  const said = text.trim();
  if (!said) return;
  const { program: p, here } = useApp.getState();
  put([{ from: "person", text: [said] }], undefined, said.length > 36 ? `${said.slice(0, 34).trim()}…` : said);
  const low = said.toLowerCase();
  const command = /where|how do|how can/.test(low) ? [...names].sort((a, b) => b.length - a.length).find((x) => low.includes(x.toLowerCase())) : undefined;
  const page = command && (pageRow(here.page).acts.includes(command) ? here.page : PAGES.find((x) => x.acts.includes(command))?.id);
  if (command && page) { put([{ from: "agent", text: [ref("command", command), page === here.page ? " is here." : " is on ", ...(page === here.page ? [] : [ref("page", page), "."])] }]); return; }
  if (/next|show|which|wrong|look/.test(low) && lead(p, here.of)) return;
  const id = `a${p.agentPlans.length + 1}`;
  const plan: AgentPlan = { id, name: said.replace(/[.?!]$/, ""), on: p.today, chat: "", steps: [
    { id: `${id}-1`, name: "Looked at what is in view", needs: "", state: "now" }, { id: `${id}-2`, name: said.replace(/[.?!]$/, ""), needs: "Awaiting approval", state: "next" }, { id: `${id}-3`, name: "Show the first 10 images", needs: "", state: "next" },
  ] };
  put([{ from: "agent", text: ["New plan: ", ref("agentplan", id), ". Awaiting your answer at step 2."] }], (q) => ({ agentPlans: [plan, ...q.agentPlans] }));
}

/** Answer what a conversation waits on. */
export function answer(text: string): void {
  const { program: p, chat } = useApp.getState();
  const c = chatNow(p, chat);
  if (!c?.waits) return;
  act(`Answered ${text.toLowerCase()} in the chat`, ref("chat", c.id), (q) => ({ chats: withOne(q.chats, c.id, { waits: undefined, messages: [...c.messages, { from: "agent", text: [c.waits ?? ""] }, { from: "person", text: [text] }, { from: "agent", text: [text === "Yes" ? "Added to the proposals." : "Not added."] }] }) }));
}
/** Whether the agent is at work in a conversation. */
export const isWorking = (p: Program, id?: string): boolean => !!chatNow(p, id)?.working;
/** Stop the agent in the conversation in hand, keeping the steps it completed. */
export function stopAgent(): void {
  const { program: p, chat } = useApp.getState();
  const c = chatNow(p, chat);
  if (c) act("Stopped Agent in", ref("chat", c.id), (q) => ({
    chats: withOne(q.chats, c.id, { working: undefined, messages: [...c.messages, { from: "agent", text: ["Stopped. Completed steps are kept."] }] }),
    agentPlans: q.agentPlans.map((a) => (a.chat !== c.id ? a : { ...a, steps: a.steps.map((s) => (s.state === "now" ? { ...s, state: "paused", why: "stopped by you" } : s)) })),
  }));
}

type Next = () => void;
/** The steps of the canned conversation that this program has anything to show for. */
function steps(p: Program): Next[] {
  const waiting = queueOf(p);
  const l = [...p.labelings].reverse().find((x) => index(p).capture.has(x.capture) && x.shape !== "whole image") ?? p.labelings[p.labelings.length - 1];
  const c = p.captures.find((x) => x.id === l?.capture) ?? p.captures[p.captures.length - 1];
  const s = index(p).subject.get(l?.subject ?? "") ?? p.subjects.find((x) => x.scene === c?.scene);
  const bare = p.traits.find((t) => { const own = p.methods.filter((m) => m.trait === t.id); return !own.length || own.every((m) => m.how === "field" && m.made.on === p.today); });
  const tried = bare ? p.methods.filter((m) => m.trait === bare.id).length + 1 : 1;
  const shown = bare && (index(p).subject.get(bare.subject ?? "") ?? [...p.labelings].reverse().flatMap((x) => index(p).subject.get(x.subject) ?? []).find((x) => x.crop === bare.crop));
  const fits = !!bare && p.references.some((r) => r.trait === bare.id);
  const waiting_ = p.traits.find((t) => !t.confirmed && methodNow(p, t.id));
  const waitingMethod = waiting_ ? methodNow(p, waiting_.id) : null;
  const event = (text: Event["text"]) => (q: Program): Event[] => [{ id: `e${q.events.length + 1}-${q.today}`, on: q.today, text, isNew: true }, ...q.events];
  return [
    () => put([{ from: "agent", text: waiting.length ? [`${waiting.length.toLocaleString("en-US")} images wait in `, ref("page", "annotate/queue"), "."] : p.captures.length ? ["Nothing to review. No labels yet: ", ref("command", "Label"), "."] : ["No images added: ", ref("command", "Import"), "."] }]),
    ...(waiting.length ? [() => { lead(p); }] : []),
    () => put([{ from: "agent", text: ["Add this instruction? \"Ask before training longer than an hour.\""], offer: "Ask before training longer than an hour." }]),
    ...(c && s ? [() => {
      const held = new Set(p.labelings.filter((x) => x.capture === c.id && x.subject === s.id).flatMap((x) => x.images));
      const images = Array.from({ length: c.count }, (_, i) => i).filter((i) => !held.has(i)).slice(4, 44);
      const file = `f${p.files.length + 101}`;
      put([{ from: "agent", text: [`${images.length} images with proposed labels for ${s.name.toLowerCase()} in `, ref("capture", c.id), ". Lowest confidence listed in ", ref("file", file), "."] }], (q) => ({
        proposals: [...q.proposals, { id: `q${q.proposals.length + 1}`, subject: s.id, capture: c.id, images, by: "agent", on: q.today, fresh: true }],
        files: [...q.files, { id: file, name: "review-first.md", folder: "Agent", kind: "text", size: 6, on: q.today, here: true, by: "agent" }],
        events: event(["Agent proposed labels on ", ref("capture", c.id), "."])(q),
      }));
    }, () => {
      const ids = [c.count - 3, c.count - 2].map((i) => imageId(c.id, Math.max(0, i)));
      put([{ from: "agent", text: ["2 unreadable images in ", ref("capture", c.id), ": ", ref("image", ids[0]), " and ", ref("image", ids[1]), ". Both skipped. Replace file adds them again."] }], (q) => ({
        notes: new Map([...q.notes, ...ids.map((id): [string, object] => [id, { ...q.notes.get(id), unreadable: "The file is not complete" }])]), events: event([`2 unreadable images in ${nameOf(p, ref("capture", c.id))}.`])(q),
      }));
    }] : []),
    ...(bare && fits ? [() => put([{ from: "agent", text: ["No method measures ", ref("trait", bare.id), " yet. Tried: its images beside its reference measurements; the labels show no correlation, their color does. It needs the color of each plant. Proposed method: ", ref("method", `${bare.id}-m${tried}`), ". ", ref("command", "Confirm"), "."] }], (q) => ({
      methods: [...q.methods, { id: `${bare.id}-m${tried}`, trait: bare.id, version: tried, how: "custom", shape: null, steps: [`Select the ${shown?.name ?? "plant"} on each image`, "Median of its color", "Match the color to the reference measurements", "Mean of the plant's images"], model: null, made: { by: "agent", on: q.today }, state: "proposed", why: "Labels show no correlation, color does", threshold: null }],
      traits: q.traits.map((t) => (t.id === bare.id && !t.subject && shown ? { ...t, subject: shown.id } : t)),
    }))] : []),
    ...(bare && !fits ? [() => put([{ from: "agent", text: ["No method measures ", ref("trait", bare.id), " yet. Tried: the images of its crop and its reference measurements; none shows it. It needs a person to measure it, so Agent proposes no method. Next: ", ref("command", "Edit method"), "."] }])] : []),
    ...(!bare && waiting_ && waitingMethod ? [() => put([{ from: "agent", text: [ref("trait", waiting_.id), " is not confirmed. Tried: ", waitingMethod.steps.join(", "), ". Its results count once you confirm its definition and method. Proposed method: ", ref("method", waitingMethod.id), ". ", ref("command", "Confirm"), "."] }])] : []),
  ];
}
/** Whether the conversation goes on, and its next step. */
export const agentLeft = (p: Program, at: number): number => (p.agentReady && p.institution ? Math.max(0, steps(p).length - at) : 0);
/** Take the next step of the agent's canned conversation, with its pane open. */
export function agentNext(): void {
  const { program, stepped, here } = useApp.getState();
  const next = steps(program)[stepped];
  if (!here.panes.includes("agent")) go({ ...here, ask: undefined, about: undefined, panes: [...here.panes, "agent"] });
  next?.();
  if (!agentLeft(useApp.getState().program, stepped + 1)) pass((q) => ({ chats: q.chats.map((c) => (c.id === chatNow(q, useApp.getState().chat)?.id ? { ...c, working: undefined } : c)) }));
  useApp.setState({ stepped: stepped + 1 });
}
