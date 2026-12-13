import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, File, Folder } from "lucide-react";
import { type ReactNode, useState } from "react";

import { shut, useApp } from "../app/store";
import { type Day, day, later } from "../program";

/** What every dialog of the application is made of. */

interface FormProps {
  title: string;
  /** The name of the one thing to do, what it does, and why it cannot be done yet. */
  main?: string; onMain?: () => void; why?: string | null;
  wide?: number; children: ReactNode; foot?: ReactNode;
  /** There is nothing to do in it but read. */
  reads?: boolean;
}
/** A dialog with one thing to do. Escape, Cancel and a click beside it leave everything as it was. */
export function Form({ title, main = title, onMain, why, wide = 460, children, foot, reads }: FormProps) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) shut(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="veil dim" />
        <Dialog.Content className="form" style={{ width: wide }} aria-describedby={undefined} data-form={title} onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement && !e.defaultPrevented && onMain && !why) { e.preventDefault(); onMain(); } }}>
          <Dialog.Title>{title}</Dialog.Title>
          <div className="form-body">{children}</div>
          <div className="form-foot">
            {foot}<span className="grow" />
            <Dialog.Close className="chip">{reads ? "Close" : "Cancel"}</Dialog.Close>
            {onMain && <button type="button" className="cmd main" aria-disabled={why ? true : undefined} data-tip={why ? main : undefined} data-why={why ?? undefined} data-main onClick={() => { if (!why) onMain(); }}><span>{main}</span></button>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** One thing a dialog asks, with its name over it. */
export const Asks = ({ name, note, children }: { name: string; note?: ReactNode; children: ReactNode }) => <div className="q" role="group" aria-label={name}><span className="q-name">{name}</span>{children}{note && <span className="note-in">{note}</span>}</div>;

/** A field of a dialog where words are typed, under its name. */
export function Text({ name, state, value, onText, hint, note, wide, first }: { name: string; /** The state whose words the name is. */ state?: string; value: string; onText: (x: string) => void; hint?: string; note?: ReactNode; wide?: boolean; first?: boolean }) {
  return <label className="q"><span className="q-name" data-state={state}>{name}</span><input className={`typed ${wide ? "wide" : ""}`} aria-label={name} value={value} placeholder={hint} autoFocus={first} autoComplete="off" spellCheck={false} onChange={(e) => onText(e.target.value)} />{note && <span className="note-in">{note}</span>}</label>;
}

export interface Way<T extends string> { id: T; name: string; about?: ReactNode; why?: string | null }
/** One of a few. Where the few say what they are, the chosen one says it under them, and each says it on its tip. */
export function Ways<T extends string>({ name, all, value, onPick, tall }: { name: string; all: Way<T>[]; value: T | undefined; onPick: (x: T) => void; tall?: boolean }) {
  return (
    <div className="q" role="radiogroup" aria-label={name}>
      <span className="q-name">{name}</span>
      <div className={tall ? "ways" : "chips wrap"}>
        {all.map((x) => <button type="button" role="radio" aria-checked={x.id === value} aria-disabled={x.why ? true : undefined} data-tip={x.why ? x.name : !tall && typeof x.about === "string" ? x.about : undefined} data-why={x.why ?? undefined} key={x.id} className={`${tall ? "way" : "chip"} ${x.id === value ? "on" : ""}`} onClick={() => { if (!x.why) onPick(x.id); }}>{tall ? <><b>{x.name}</b>{x.about && <i>{x.about}</i>}</> : x.name}</button>)}
      </div>
      {!tall && all.find((x) => x.id === value)?.about && <p className="soft note-in">{all.find((x) => x.id === value)?.about}</p>}
    </div>
  );
}
/** Any number of some, as a list, or as chips on a line where `wrap` is set and the names are short. */
export function Ticks({ name, all, on, onTick, most = 8, wrap }: { name: string; all: { id: string; name: ReactNode; about?: ReactNode }[]; on: string[]; onTick: (next: string[]) => void; most?: number; wrap?: boolean }) {
  return (
    <div className="q" role="group" aria-label={name}>
      <span className="q-name">{name}</span>
      <div className={wrap ? "chips wrap" : "ticks"} style={wrap ? undefined : { maxHeight: most * 30 }}>
        {all.map((x) => <button type="button" role="checkbox" aria-checked={on.includes(x.id)} key={x.id} data-tick={x.id} className={wrap ? `chip ${on.includes(x.id) ? "on" : ""}` : "tick"} onClick={() => onTick(on.includes(x.id) ? on.filter((y) => y !== x.id) : [...on, x.id])}>{!wrap && <i className="box" />}<span>{x.name}</span>{x.about && <em>{x.about}</em>}</button>)}
      </div>
    </div>
  );
}

const WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const NAMES = "January February March April May June July August September October November December".split(" ");
/** A day, picked on its month. */
export function DayPick({ name, value, onPick, upTo, near }: { name: string; value?: Day; onPick: (x: Day) => void; upTo?: Day; /** The day whose month it opens on. */ near?: Day }) {
  const today = useApp((s) => s.program.today);
  const [month, setMonth] = useState((value ?? near ?? today).slice(0, 7));
  const first = `${month}-01`;
  const step = (by: number) => setMonth(later(first, by < 0 ? -1 : 32).slice(0, 7));
  const from = later(first, -((new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => later(from, i)).filter((_, i, all) => all[i - (i % 7)].slice(0, 7) <= month);
  return (
    <div className="q" role="group" aria-label={name}>
      <span className="q-name">{name}{value && <b>{day(value)}</b>}</span>
      <div className="month">
        <div className="month-head"><button type="button" className="cmd icon" aria-label="Month before" onClick={() => step(-1)}><ChevronLeft className="i" /></button><span>{`${NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`}</span><button type="button" className="cmd icon" aria-label="Month after" onClick={() => step(1)}><ChevronRight className="i" /></button></div>
        <div className="days">{WEEK.map((x) => <i key={x}>{x}</i>)}{days.map((x) => <button type="button" key={x} data-day={x} aria-label={day(x, true)} aria-pressed={x === value} aria-disabled={upTo && x > upTo ? true : undefined} className={x.slice(0, 7) === month ? "" : "other"} onClick={() => { if (!upTo || x <= upTo) onPick(x); }}>{Number(x.slice(8))}</button>)}</div>
      </div>
    </div>
  );
}

export interface Found { id: string; name: string; folder?: boolean; about?: string }
/** The folders and files of a made-up computer, to choose one of. */
export function Finder({ name, where, all, value, onPick }: { name: string; where: string; all: Found[]; value?: string; onPick: (id: string) => void }) {
  return (
    <div className="q" role="group" aria-label={name}>
      <span className="q-name">{name}<em>{where}</em></span>
      <div className="files-in">
        {all.map((x) => <button type="button" key={x.id} data-file={x.id} aria-pressed={x.id === value} className={x.id === value ? "on" : ""} onClick={() => onPick(x.id)}>{x.folder ? <Folder className="i" /> : <File className="i" />}<span>{x.name}</span>{x.about && <i>{x.about}</i>}</button>)}
      </div>
    </div>
  );
}
