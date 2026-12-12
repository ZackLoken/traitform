import { CircleAlert, CircleCheck, SendHorizontal, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";

import { COMMANDS, type Command } from "../commands/registry";
import { ref, shortDate, type Words } from "../content/types";
import { type Notice, notices } from "../happened";
import { nameOf } from "../links";
import { openThing } from "../open";
import { items, waits } from "../select";
import { dismiss, type Message, type State, useStore } from "../store";
import { Said } from "../ui/Name";
import { frame } from "../window";

/** The canned conversation, one entry a step: what it does to the window, then what it says of
 *  what is there. */
const STEPS: ((s: State) => Words)[] = [
  (s) => {
    const set = s.content.sets.findLast((x) => x.kind === "proposals");
    const photo = s.content.photos.find((p) => p.id === set?.photos[0]);
    if (!set || !photo) return [];
    openThing(ref("photo", photo.id));
    const all = items(useStore.getState(), true);
    const first = all.findIndex((x) => x.set === set.id) + 1;
    const last = all.findLastIndex((x) => x.set === set.id) + 1;
    return [
      "I looked at the photos of ",
      ref("date", photo.date),
      " for what the labels leave out. On ",
      ref("photo", photo.id),
      " I offer ",
      { ...ref("set", set.id), said: `${last - first + 1} proposals` },
      `, items ${first} to ${last}. They wait for you.`,
    ];
  },
  () => {
    const now = useStore.getState();
    const all = items(now, true);
    const at = all.findIndex((x) => x.set !== null && waits(now, x));
    if (at < 0) return ["Nothing on this photo waits for you."];
    const of = ref("shape", all[at].id);
    openThing(of);
    return [
      "This is ",
      { ...of, said: `item ${at + 1}` },
      ". I am least sure of it: its value could be read either way.",
    ];
  },
];

export const stepsLeft = (s: State) => STEPS.length - s.stepped;

/** Say the next line of the canned conversation, and do what it says. */
export function stepConversation(): void {
  const s = useStore.getState();
  const step = STEPS[s.stepped];
  if (!step) return;
  frame().openPane("agent");
  const said: Message = { from: "agent", text: step(s) };
  useStore.setState({ stepped: s.stepped + 1, messages: [...s.messages, said] });
}

export function AgentPane() {
  const messages = useStore((s) => s.messages);
  const [text, setText] = useState("");
  return (
    <div className="agent">
      <ol className="agent-said" aria-live="polite" aria-label="Conversation">
        {messages.map((m, i) => (
          <li key={i} className={m.from === "person" ? "agent-person" : ""}>
            <Said words={m.text} />
          </li>
        ))}
      </ol>
      <form
        className="agent-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const said: Message = { from: "person", text: [text.trim()] };
          useStore.setState((s) => ({ messages: [...s.messages, said] }));
          setText("");
        }}
      >
        <textarea
          aria-label="Message to TCIP Agent"
          placeholder="Ask about what is on the screen"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button type="submit" className="push" aria-disabled={!text.trim()}>
          <SendHorizontal aria-hidden />
          Send
        </button>
      </form>
    </div>
  );
}

const KINDS: Record<Notice["kind"], typeof CircleAlert> = {
  error: CircleAlert,
  warning: TriangleAlert,
  done: CircleCheck,
};

export function NotificationsPane() {
  const c = useStore((s) => s.content);
  const dismissed = useStore((s) => s.dismissed);
  const entries = notices(c).filter((x) => !dismissed.includes(x.id));
  const ids = entries.map((x) => x.id).join(" ");
  useEffect(() => useStore.setState({ seen: ids.split(" ") }), [ids]);
  if (!entries.length) return <p className="pane-line">Nothing needs you.</p>;
  return (
    <ul className="entries" aria-label="Notifications">
      {entries.map((e) => {
        const Icon = KINDS[e.kind];
        return (
          <li key={e.id} className={`entry entry-${e.kind}`}>
            <Icon aria-hidden />
            <div className="grow">
              <p>
                <b>
                  <Said words={e.title} />
                </b>
                <span className="row-about"> {shortDate(e.on)}</span>
              </p>
              <p>
                <Said words={e.text} />
              </p>
            </div>
            <button
              type="button"
              className="pane-button"
              aria-label={`Dismiss ${e.title.map((w) => (typeof w === "string" ? w : nameOf(c, w))).join("")}`}
              data-tip="Dismiss"
              onClick={() => dismiss(e.id)}
            >
              <X aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const MARKS: [string, string][] = [
  ["Filled", "A person made it or ruled on it"],
  ["Not filled, with a ring", "The agent's label, not ruled on"],
  ["Dashed", "A proposal"],
  ["Not filled", "A prediction"],
];

export function HelpPane() {
  const s = useStore();
  const keyed = Object.values<Command>(COMMANDS).filter((c) => c.help && (c.shows?.(s) ?? true));
  return (
    <div className="help">
      <h3>Keys</h3>
      <table>
        <tbody>
          <tr>
            <td>
              <kbd>1 to 9</kbd>
            </td>
            <td>Set the value</td>
          </tr>
          {keyed.map((c) => (
            <tr key={c.name}>
              <td>
                <kbd>{c.help?.[0]}</kbd>
              </td>
              <td>{c.help?.[1]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Shapes on the photo</h3>
      <table>
        <tbody>
          {MARKS.map(([mark, means]) => (
            <tr key={mark}>
              <td>{mark}</td>
              <td>{means}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
