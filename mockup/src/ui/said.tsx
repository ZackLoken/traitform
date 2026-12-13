import { TriangleAlert } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import type { To } from "../app/here";
import { go, useApp } from "../app/store";
import { atNow, type Command as Entry, type CommandName, COMMANDS, isCommand, isHidden, whyNot } from "../commands/registry";
import { cellOf } from "../design";
import { day, index, nameOf, orchardName, pageOf, personName, type Ref, ref, whereOf } from "../program";
import { endOf, isWrong, type State, wordsOf } from "../states";

/** Names as links, states in their own words, and commands as buttons. Every page is made of these. */

const keyName = (key: string): string => key.split("+").map((k) => ({ ctrl: "Ctrl", alt: "Alt", arrowleft: "Left", arrowright: "Right", arrowup: "Up", arrowdown: "Down", " ": "Space", enter: "Enter", delete: "Delete" })[k] ?? k.toUpperCase()).join("+");
/** The keys of a command, in words. */
export const keysOf = (name: CommandName): string => ((COMMANDS[name] as Entry).keys ?? []).map(keyName).join(", ");

/** Words that lead somewhere. */
export function Link({ to, children, className = "", say }: { to?: To; children: ReactNode; className?: string; say?: string }) {
  if (!to) return <span className={className} data-tip={say}>{children}</span>;
  return <button type="button" className={`link ${className}`} data-to={to.page} data-tip={say} onClick={(e: MouseEvent) => { e.stopPropagation(); go(to); }}>{children}</button>;
}
/** A thing's name, which opens its page. */
export function Name({ of, children, className }: { of: Ref; children?: ReactNode; className?: string }) {
  const p = useApp((s) => s.program);
  return <Link to={of.kind === "person" && !index(p).person.get(of.id) ? { page: "project/plan", panes: ["agent"] } : pageOf(p, of)} className={className}>{children ?? nameOf(p, of)}</Link>;
}
/** An image among others: its name, its date, and its orchard where there are several. */
export function Shot({ id }: { id: string }) {
  const p = useApp((s) => s.program);
  const [of] = whereOf(id);
  const c = index(p).capture.get(of);
  if (!c) return null;
  return <span className="pic-name"><Name of={ref("image", id)} /><i>{`${day(c.day)}${p.orchards.length > 1 ? `, ${orchardName(p, c.orchard)}` : ""}`}</i></span>;
}
/** The trait a run or a model is for. One of a thing that no trait takes is for none. */
export const TraitOf = ({ id }: { id: string }) => (id ? <Name of={ref("trait", id)} /> : <span className="faint">No trait</span>);
/** The name of a person, or of the agent, which opens the agent's plan. */
export const Who = ({ id }: { id: string }) => { const p = useApp((s) => s.program); return id === "agent" ? <Link to={{ page: "project/plan" }}>{personName(p, id)}</Link> : <Name of={ref("person", id)} />; };

/** A command as a button. One that cannot act says why on hover and on focus; one that can never apply is not there. */
export function Command({ name, on, look = "chip", beside, children }: { name: CommandName; on?: Ref | null; look?: "chip" | "icon" | "main" | "small"; /** It stands beside what it mends, though that is the page. */ beside?: boolean; children?: ReactNode }) {
  useApp((s) => s.here); useApp((s) => s.program); useApp((s) => s.hand);
  useApp((s) => s.canvas); useApp((s) => s.asking); useApp((s) => s.picking);
  const at = atNow(on, beside ?? !!on);
  if (isHidden(name, at)) return null;
  const { icon: Icon, run, tip, isOn } = COMMANDS[name] as Entry;
  const why = whyNot(name, at);
  const label = children ?? name;
  return (
    <button
      type="button" aria-label={name} aria-disabled={why ? true : undefined} aria-pressed={isOn?.()} data-command={name}
      data-tip={look === "icon" || why || (COMMANDS[name] as Entry).keys || tip?.() ? `${look === "icon" || !tip?.() ? `${name}${tip?.() ? `: ${tip?.()}` : ""}` : tip?.()}${keysOf(name) ? `  ${keysOf(name)}` : ""}` : undefined} data-why={why ?? undefined}
      className={`cmd ${look}`} onClick={(e) => { e.stopPropagation(); if (!why) run?.(atNow(on, beside ?? !!on)); }}
    >
      {look !== "small" && <Icon className="i" />}{look !== "icon" && <span>{label}</span>}
    </button>
  );
}

/** The mark of a problem. */
export const Asked = () => <TriangleAlert className="i asked" aria-label="Problem" />;
/** What a state says, with a number in it standing out, where its words lead, and the step that mends it. `short` keeps where it ends for its tip, and `onOpen` is for words that open something on the spot. */
export function Says({ s, plain, bare, short, onOpen }: { s: State; plain?: boolean; bare?: boolean; short?: boolean; onOpen?: () => void }) {
  const { step } = cellOf(s.key);
  const words = wordsOf(s);
  const ends = endOf(s);
  return (
    <span className={`says ${isWrong(s) && !plain ? "asks" : ""}`} data-state={s.key}>
      <span className="said-in">{isWrong(s) && !plain && <Asked />}{onOpen ? <button type="button" className="link words" onClick={onOpen}>{words}</button> : <Link to={s.go} className="words" say={s.tip ?? (plain || short ? ends : undefined)}>{words}</Link>}</span>
      {step && !bare && isCommand(step) && <Command name={step} on={s.on} look="small" beside />}
      {!plain && !short && ends && <><span className="end-lead">Not here:</span><span className="end">{ends}</span></>}
    </span>
  );
}


/** The counts a page opens on, each a link to what it counts. */
export const Facts = ({ all, at }: { all: State[]; at?: (s: State) => boolean }) => (all.length ? <div className="facts">{all.map((s, i) => <span key={`${s.key}${i}`} className={`fact ${at?.(s) ? "on" : ""}`}><Says s={s} plain /></span>)}</div> : null);
/** What the page says needs a person, each line with its step. */
export const Needs = ({ all }: { all: State[] }) => (all.length ? <div className="needs">{all.map((s, i) => <Says key={`${s.key}${i}`} s={s} />)}</div> : null);
