import type { CommandName } from "../commands/registry";
import { front, goToItem } from "../canvas/view";
import { PAGES, pageRow } from "../design";
import { type AgentPlan, changed, type Chat, type Event, imageId, index, later, type Message, nameOf, personName, type Program, queueOf, ref, withCrop } from "../program";
import { act, withOne } from "./act";
import type { To } from "./here";
import { go, keep, useApp } from "./store";

/** The agent's side of the mockup: what it says when it is asked, and one conversation stepped from above the window. */

/** Change the program where nobody changed it: the conversation, what finished, the day. It is no line of History and Undo does not take it back. */
export function pass(make: (p: Program) => Partial<Program>): void {
  useApp.setState(({ program }) => ({ program: changed(program, make(program)) }));
  keep();
}
export const chatNow = (p: Program, id?: string): Chat | undefined => p.chats.find((c) => c.id === id) ?? p.chats[0];
/** Put words into the conversation in hand, or into a new one where there is none. */
function put(words: Message[], more: (p: Program) => Partial<Program> = () => ({}), name?: string): void {
  const { chat } = useApp.getState();
  pass((p) => {
    const now = chatNow(p, chat);
    const next: Chat = now ?? { id: `h${p.chats.length + 1}`, name: name ?? "First questions", on: p.today, messages: [] };
    const one = { ...next, name: next.messages.length ? next.name : (name ?? next.name), messages: [...next.messages, ...words] };
    return { ...more(p), chats: now ? withOne(p.chats, now.id, one) : [one, ...p.chats] };
  });
}
export function newChat(): void {
  const { program: p } = useApp.getState();
  const empty = p.chats.find((c) => !c.messages.length);
  const id = empty?.id ?? `h${p.chats.length + 1}`;
  if (!empty) pass((q) => ({ chats: [{ id, name: "New chat", on: q.today, messages: [] }, ...q.chats] }));
  useApp.setState({ chat: id });
  focusAsk();
}
const focusAsk = (): void => { setTimeout(() => document.querySelector<HTMLInputElement>("[data-ask]")?.focus(), 0); };

/** Where the agent takes a person, with the item it speaks of in hand. */
function show(p: Program, not?: string): { to: To; say: () => Message } | null {
  const w = queueOf(p).find((x) => x.image !== not);
  if (!w) return null;
  const flag = p.flags.find((x) => x.image === w.image && x.subject === w.subject && !x.resolved);
  return {
    to: { page: "annotate/image", of: w.image, subject: w.subject, at: flag?.shape ?? undefined },
    say: () => { const f = front(); return { from: "agent", text: ["This one next: ", ref("image", w.image), f?.item ? `. It is item ${f.item.n} of ${f.items.length}.` : ".", ...(flag ? [` ${personName(p, flag.by)} flagged it: ${flag.text}`] : [])] }; },
  };
}
function lead(p: Program, not?: string): boolean {
  const one = show(p, not);
  if (!one) return false;
  goToItem(one.to);
  put([one.say()]);
  return true;
}

/** Say something to the agent. It answers from what the project holds, shows what it is asked to show, and writes a plan of the rest. */
export function tell(text: string, names: CommandName[]): void {
  const said = text.trim();
  if (!said) return;
  const { program: p, here } = useApp.getState();
  put([{ from: "person", text: [said] }], undefined, said.length > 36 ? `${said.slice(0, 34).trim()}…` : said);
  const low = said.toLowerCase();
  const command = /where|how do|how can/.test(low) ? [...names].sort((a, b) => b.length - a.length).find((x) => low.includes(x.toLowerCase())) : undefined;
  const page = command && (pageRow(here.page).acts.includes(command) ? here.page : PAGES.find((x) => x.acts.includes(command))?.id);
  if (command && page) { put([{ from: "agent", text: [ref("command", command), page === here.page ? " is on this page." : " is on ", ...(page === here.page ? [] : [ref("page", page), "."])] }]); return; }
  if (/next|show|which|wrong|look/.test(low) && lead(p, here.of)) return;
  const id = `a${p.agentPlans.length + 1}`;
  const plan: AgentPlan = { id, name: said.replace(/[.?!]$/, ""), on: p.today, chat: "", steps: [
    { id: `${id}-1`, name: "Read what the project holds", needs: "", state: "now" }, { id: `${id}-2`, name: said.replace(/[.?!]$/, ""), needs: "Your approval", state: "next" }, { id: `${id}-3`, name: "Show you the first ten", needs: "", state: "next" },
  ] };
  put([{ from: "agent", text: ["I wrote it as a plan: ", ref("agentplan", id), ". I wait for you at its second step."] }], (q) => ({ agentPlans: [plan, ...q.agentPlans] }));
}

/** Answer what a conversation waits on. */
export function answer(text: string): void {
  const { program: p, chat } = useApp.getState();
  const c = chatNow(p, chat);
  if (!c?.waits) return;
  act(`Answered ${text.toLowerCase()} in`, ref("chat", c.id), (q) => ({ chats: withOne(q.chats, c.id, { waits: undefined, messages: [...c.messages, { from: "agent", text: [c.waits ?? ""] }, { from: "person", text: [text] }, { from: "agent", text: [text === "Yes" ? "I go on with that." : "I leave them as they are."] }] }) }));
}
export const isWorking = (p: Program, id?: string): boolean => !!chatNow(p, id)?.working;
export function stopAgent(): void {
  const { program: p, chat } = useApp.getState();
  const c = chatNow(p, chat);
  if (c) act("Stopped the agent in", ref("chat", c.id), (q) => ({
    chats: withOne(q.chats, c.id, { working: undefined, messages: [...c.messages, { from: "agent", text: ["I stopped. What is done stays."] }] }),
    agentPlans: q.agentPlans.map((a) => (a.chat !== c.id ? a : { ...a, steps: a.steps.map((s) => (s.state === "now" ? { ...s, state: "paused", why: "you stopped it" } : s)) })),
  }));
}

type Next = () => void;
/** The steps of the canned conversation that this program has anything to show for. */
function steps(p: Program): Next[] {
  const waiting = queueOf(p);
  const l = [...p.labelings].reverse().find((x) => index(p).capture.has(x.capture) && index(p).subject.get(x.subject)?.drawn !== "whole image") ?? p.labelings[p.labelings.length - 1];
  const c = p.captures.find((x) => x.id === l?.capture) ?? p.captures[p.captures.length - 1];
  const s = index(p).subject.get(l?.subject ?? "") ?? p.subjects.find((x) => x.scene === c?.scene);
  const bare = p.traits.find((t) => !p.methods.some((m) => m.trait === t.id));
  const event = (text: Event["text"]) => (q: Program): Event[] => [{ id: `e${q.events.length + 1}-${q.today}`, on: q.today, text, isNew: true }, ...q.events];
  return [
    () => put([{ from: "agent", text: waiting.length ? [`I went through the images. ${waiting.length} wait for you in `, ref("page", "annotate/queue"), "."] : p.captures.length ? ["I read the images. None waits for you. The first labels are yours: ", ref("command", "Annotate"), "."] : ["There is nothing here yet. ", ref("command", "Import"), " brings in the first images."] }]),
    ...(waiting.length ? [() => { lead(p); }] : []),
    () => put([{ from: "agent", text: ["I can hold to this from now on: ask before any run over an hour."], offer: "Ask before any run over an hour." }]),
    ...(c && s ? [() => {
      const held = new Set(p.labelings.filter((x) => x.capture === c.id && x.subject === s.id).flatMap((x) => x.images));
      const images = Array.from({ length: c.count }, (_, i) => i).filter((i) => !held.has(i)).slice(4, 44);
      const file = `f${p.files.length + 101}`;
      put([{ from: "agent", text: [`I proposed ${s.name.toLowerCase()} labels on ${images.length} images of `, ref("capture", c.id), ". What I was unsure of is in ", ref("file", file), "."] }], (q) => ({
        proposals: [...q.proposals, { id: `q${q.proposals.length + 1}`, subject: s.id, capture: c.id, images, by: "agent", on: q.today, fresh: true }],
        files: [...q.files, { id: file, name: "unsure.md", folder: "TCIP Agent", kind: "text", size: 6, on: q.today, here: true, by: "agent" }],
        events: event(["TCIP Agent proposed labels on ", ref("capture", c.id), "."])(q),
      }));
    }, () => {
      const ids = [c.count - 3, c.count - 2].map((i) => imageId(c.id, Math.max(0, i)));
      put([{ from: "agent", text: ["Two images of ", ref("capture", c.id), " did not open: ", ref("image", ids[0]), " and ", ref("image", ids[1]), ". I went on without them. They need their files again."] }], (q) => ({
        notes: new Map([...q.notes, ...ids.map((id): [string, object] => [id, { ...q.notes.get(id), unreadable: "The file is cut short" }])]), events: event([`Two images of ${nameOf(p, ref("capture", c.id))} did not open.`])(q),
      }));
    }] : []),
    ...(bare ? [() => put([{ from: "agent", text: ["Nothing measures ", ref("trait", bare.id), ". I tried the labels there are, and none shows it. People can rate it on the images. The method is there for you to read."] }], (q) => ({
      methods: [...q.methods, { id: `${bare.id}-m1`, trait: bare.id, version: 1, how: "people", steps: [`Rate each image by ${withCrop(p, bare).toLowerCase()}`, "Take the middle of the plant's images"], model: null, made: { by: "agent", on: q.today }, state: "proposed", why: "No label there is shows it", threshold: null }],
    }))] : []),
  ];
}
/** Whether the conversation goes on, and its next step. */
export const agentLeft = (p: Program, at: number): number => (p.agentReady && p.open ? Math.max(0, steps(p).length - at) : 0);
export function agentNext(): void {
  const { program, stepped, here } = useApp.getState();
  const next = steps(program)[stepped];
  if (!here.panes.includes("agent")) go({ ...here, ask: undefined, about: undefined, panes: [...here.panes, "agent"] });
  next?.();
  if (!agentLeft(useApp.getState().program, stepped + 1)) pass((q) => ({ chats: q.chats.map((c) => (c.id === chatNow(q, useApp.getState().chat)?.id ? { ...c, working: undefined } : c)) }));
  useApp.setState({ stepped: stepped + 1 });
}

/** Push the day on by one. What finished is no longer new, and an inference run that was under way is done. */
export function nextDay(): void {
  pass((p) => {
    const read = p.inferences.filter((x) => x.state === "running");
    const today = later(p.today, 1);
    return {
      today, inferences: read.length ? p.inferences.map((x) => (x.state === "running" ? { ...x, state: "completed", done: x.of } : x)) : p.inferences,
      events: [...read.map((x, i): Event => ({ id: `e${p.events.length + 1 + i}-${today}`, on: today, text: [ref("inference", x.id), " finished."], isNew: true })), ...p.events.map((e) => ({ ...e, isNew: false }))],
    };
  });
}
