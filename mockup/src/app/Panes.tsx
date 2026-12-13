import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { type CommandName, COMMANDS, isCommand, isHidden, whyNot } from "../commands/registry";
import { pageRow } from "../design";
import { day, type Message, nameOf, personName, ref } from "../program";
import { ofPage, ofThing, statesOn } from "../states";
import { Command, keysOf, Name, Needs, Says } from "../ui/said";
import { count } from "../words";
import { Menu, MenuItem } from "../ui/Menu";
import { chatNow, isWorking, pass, tell } from "./agent";
import { ask, useApp } from "./store";

/** The column at the right, as tall as the page, that the agent, Notifications and Help share. */

const ORDER = [["agent", "Agent"], ["notifications", "Notifications"], ["help", "Help"]] as const;

/** A line that drags: it says how far the pointer went from where it took hold. */
function Grip({ along, label, onDrag }: { along: "x" | "y"; label: string; onDrag: (by: number, el: HTMLElement) => void }) {
  const from = useRef(0);
  const at = (e: PointerEvent) => (along === "x" ? e.clientX : e.clientY);
  return (
    <div
      role="separator" aria-label={label} aria-orientation={along === "x" ? "vertical" : "horizontal"} className={`grip ${along}`}
      onPointerDown={(e) => { from.current = at(e); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; onDrag(at(e) - from.current, e.currentTarget); from.current = at(e); }}
    />
  );
}

/** The panes that are open, side by side at the right, each folded or at its height. */
export function Panes() {
  const panes = useApp((s) => s.here.panes);
  const heights = useApp((s) => s.heights);
  const folded = useApp((s) => s.folded);
  const wide = useApp((s) => s.wide);
  const open = ORDER.filter(([id]) => panes.includes(id));
  if (!open.length) return null;
  const full = open.filter(([id]) => !folded.includes(id));
  return (
    <div className="panes" style={{ width: wide }}>
      <Grip along="x" label="Width" onDrag={(by) => useApp.setState(({ wide: w }) => ({ wide: Math.max(260, Math.min(560, w - by)) }))} />
      {open.map(([id, name], i) => {
        const shut = folded.includes(id);
        const before = open.slice(0, i).reverse().find(([x]) => !folded.includes(x));
        return (
          <section key={id} className={`pane ${shut ? "shut" : ""}`} data-pane={id} style={shut ? undefined : { flexGrow: heights[id] ?? 1 }} aria-label={name}>
            {!shut && before && (
              <Grip along="y" label={`${name} height`} onDrag={(by, el) => {
                const all = (el.closest(".panes") as HTMLElement).clientHeight;
                const sum = full.reduce((n, [x]) => n + (heights[x] ?? 1), 0);
                const step = (by / all) * sum;
                useApp.setState(({ heights: h }) => { const [a, b] = [(h[before[0]] ?? 1) + step, (h[id] ?? 1) - step]; return a < 0.15 || b < 0.15 ? {} : { heights: { ...h, [before[0]]: a, [id]: b } }; });
              }} />
            )}
            <div className="pane-head"><b>{name}</b><span className="grow" /><Command name={shut ? "Expand" : "Collapse"} on={ref("page", id)} look="icon" /><Command name="Dismiss" on={ref("page", id)} look="icon" /></div>
            {!shut && (id === "agent" ? <Agent /> : id === "notifications" ? <Notifications /> : <Help />)}
          </section>
        );
      })}
    </div>
  );
}

/** Outline a command where it stands, for as long as it takes to see it. */
function outline(name: string): void {
  const el = [...document.querySelectorAll<HTMLElement>(`[data-window] [data-command="${name}"]`)].find((x) => x.offsetParent) ?? document.querySelector<HTMLElement>("[data-window] [aria-label='More actions']");
  if (!el) return;
  el.classList.remove("shown"); void el.offsetWidth; el.classList.add("shown");
  el.addEventListener("animationend", () => el.classList.remove("shown"), { once: true });
}
/** One message of a conversation with the agent, its names as links and any offer as buttons. */
const Said = ({ m }: { m: Message }) => <div className={m.from === "person" ? "mine" : "theirs"}>{m.text.map((x, i): ReactNode => (typeof x === "string" ? x : x.kind === "command" ? <button type="button" key={i} className="link" data-shows={x.id} onClick={() => outline(x.id)}>{x.id}</button> : <Name key={i} of={x}>{x.kind === "page" ? pageRow(x.id).name : undefined}</Name>))}{m.offer && <span className="pair"><button type="button" className="cmd small" onClick={() => ask("Add instruction", [{ kind: "chat", id: `offer ${m.offer}` }])}>Fill it in</button></span>}</div>;

/** The agent's pane: its conversations, the one in hand, what it waits on, and the field to ask it. */
function Agent() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const hand = useApp((s) => s.hand);
  const states = statesOn(p, here, "agent");
  const open = useApp((s) => s.chat);
  const asking = useApp((s) => s.asking);
  const now = chatNow(p, open);
  const rest = p.chats.filter((c) => c !== now);
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => { foot.current?.scrollIntoView({ block: "end" }); }, [now?.id, now?.messages.length]);
  const page = ofPage(states);
  return (
    <>
      <div className="pane-acts">
        {page.filter((s) => s.key === "Chat/many").map((s) => <Says key={s.key} s={s} plain />)}<span className="grow" />
        <Command name="New chat" look="icon" />{rest.length > 0 && <Menu label="Earlier chats" command="Earlier chats" right>{(close) => rest.map((c) => <MenuItem key={c.id} name={nameOf(p, ref("chat", c.id))} onPick={() => { close(); useApp.setState({ chat: c.id }); }} />)}</Menu>}{isWorking(p, open) && <Command name="Stop" on={ref("chat", open ?? "")} look="icon" />}
      </div>
      <Needs all={page.filter((s) => s.key === "Chat/not_found")} />
      <div className="pane-body talk">
        {rest.slice(0, 4).map((c) => <div key={c.id} className="row told" role="button" tabIndex={0} data-chat={c.id} onClick={() => useApp.setState({ chat: c.id })}>{ofThing(states, ref("chat", c.id)).map((s, i) => <Says key={i} s={s} plain={!!s.title} />)}</div>)}
        {!now && page.filter((s) => s.key === "Chat/none").map((s) => <div key={s.key} className="none-yet"><Says s={s} plain /></div>)}
        {now && <div className="chat"><h3>{ofThing(states, ref("chat", now.id)).filter((s) => s.title).map((s) => <Says key={s.key} s={s} plain />)}</h3>{now.messages.map((m, i) => <Said key={i} m={m} />)}{ofThing(states, ref("chat", now.id)).filter((s) => !s.title).map((s) => <div key={s.key} className="wait"><Says s={s} />{s.key === "Chat/waits for a person" && <span className="pair"><Command name="Approve" on={ref("chat", now.id)} look="small" /><Command name="Return" on={ref("chat", now.id)} look="small" /></span>}</div>)}</div>}
        <div ref={foot} />
      </div>
      <div className="with">{pageRow(here.page).name}{hand ? `, ${nameOf(p, hand)}` : ""}</div>
      <div className="ask"><input data-ask aria-label="Ask Agent" placeholder="Ask Agent" disabled={!p.agentReady} value={asking} onChange={(e) => useApp.setState({ asking: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && asking.trim()) { tell(asking, Object.keys(COMMANDS) as CommandName[]); useApp.setState({ asking: "" }); } }} /><Command name="Ask Agent" look="icon" /></div>
    </>
  );
}

/** How many problems are listed before the rest is asked for. */
const WORST = 8;
/** The notifications pane: what changed, the newest first, read once it is shut. */
function Notifications() {
  useEffect(() => () => { if (useApp.getState().program.events?.some((e) => e.isNew)) pass((q) => ({ events: q.events.map((e) => ({ ...e, isNew: false })) })); }, []);
  const [every, setEvery] = useState(false);
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const all = statesOn(p, here, "notifications");
  const is = (...keys: string[]) => all.filter((s) => keys.includes(s.key));
  const said = ["Notification/none", "Notification/one", "Notification/many", "Notification/changed", "Problem/one", "Problem/many", "Problem/changed"];
  const problems = all.filter((s) => !said.includes(s.key));
  const events = (isNew: boolean) => p.events.filter((e) => e.isNew === isNew).map((e) => <div key={e.id} className="event"><span>{e.text.map((x, i): ReactNode => (typeof x === "string" ? x : <Name key={i} of={x} />))}</span><i>{day(e.on)}</i></div>);
  return (
    <div className="pane-body">
      {is("Notification/none").map((s) => <div key={s.key} className="none-yet"><Says s={s} plain /></div>)}
      {is("Problem/one", "Problem/many").map((s) => <h3 key={s.key}><Says s={s} plain onOpen={problems.length > WORST ? () => setEvery(!every) : undefined} /></h3>)}
      {problems.slice(0, every ? undefined : WORST).map((s, i) => <div key={`${s.key}${i}`} className="problem">{s.on && <Name of={s.on} className="of" />}<Says s={s} /></div>)}
      {problems.length > WORST && !every && <button type="button" className="row link more" onClick={() => setEvery(true)}>{count(problems.length - WORST)} more</button>}
      {is("Notification/one", "Notification/many").map((s) => <h3 key={s.key}><Says s={s} plain /></h3>)}
      {events(true)}
      {is("Notification/changed").map((s) => <h3 key={s.key}><Says s={s} plain /></h3>)}
      {events(false)}
      {p.fixed.map((f, i) => <div key={f.text} className="event"><span>{f.text}</span><i><Says s={is("Problem/changed")[i]} plain /></i></div>)}
    </div>
  );
}

/** The help pane: what the page and the thing in hand are, and the commands that act on them. */
function Help() {
  const p = useApp((s) => s.program);
  const here = useApp((s) => s.here);
  const hand = useApp((s) => s.hand);
  const states = statesOn(p, here, "help");
  const at = { p, here, on: hand };
  const acts = pageRow(here.page).acts.filter((x): x is CommandName => isCommand(x) && !isHidden(x, at));
  return (
    <div className="pane-body">
      <h3>On this page</h3>
      {acts.map((x) => { const Icon = COMMANDS[x].icon; return <div key={x} className={`row ${whyNot(x, at) ? "hid" : ""}`}><Icon className="i" />{x}<span className="n">{keysOf(x)}</span></div>; })}
      <h3>Everywhere</h3>
      {(["Search", "Agent", "Help", "Back"] as const).map((x) => { const Icon = COMMANDS[x].icon; return <div key={x} className="row"><Icon className="i" />{x}<span className="n">{keysOf(x)}</span></div>; })}
      {!whyNot("Reset window layout", at) && ofThing(states, ref("page", "layout")).map((s) => <div key={s.key} className="row">{<Command name="Reset window layout" look="small"><span data-state={s.key}>Reset window layout</span></Command>}</div>)}
      {ofPage(states).length > 0 || p.reports.length ? <h3>{ofPage(states).map((s) => <Says key={s.key} s={s} plain />)}</h3> : null}
      {p.reports.map((r) => <div key={r.id} className="report"><div className="told">{ofThing(states, ref("report", r.id)).map((s) => <Says key={s.key} s={s} plain={!!s.title} />)}</div><span>{r.text}</span><i>{personName(p, r.by)}</i></div>)}
      <div className="row"><Command name="Report problem" /></div>
    </div>
  );
}
