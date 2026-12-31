/**
 * The pane of Notifications: each problem of the last look, worst first, with its step, kept
 * until it is mended; what completed and the problems mended, newest first; and the window's own
 * messages, of what went wrong with its requests and what a command found. Each list takes the
 * filter bar.
 */
import type { Change, Event, Problem } from "../api/types.generated";
import { INSTITUTION_ROOT, PROBLEM_ENDED } from "../api/types.generated";
import { dismiss, FILES, go, useWindow, type Message } from "../store";
import { Command } from "../ui/Command";
import { type Listed, useFiltered } from "../ui/filter";
import { FilterBar } from "../ui/FilterBar";
import { day, dayKey, OWN, say } from "../words";

import { causeKey, isNew, NEW, retry, useNotified, WHEN } from "./notified";

/** A problem's step as a command: Retry acts, Open folder opens in Files the institution's
 *  folder, the one folder Files shows, and is not offered for another, and Relink is not built. */
function Step({ problem }: { problem: Problem }) {
  const of = problem.says;
  if (problem.step === "Retry")
    return <Command name="Retry" look="small" label={`Retry ${of}`} run={() => retry(problem)} />;
  if (problem.step === "Open folder")
    return problem.cause.folder === INSTITUTION_ROOT ? (
      <Command
        name="Open folder"
        look="small"
        label={`Open folder ${of}`}
        run={() => go({ page: FILES, folder: ".", file: null })}
      />
    ) : null;
  if (problem.step === "Relink")
    return <Command name="Relink" look="small" label={`Relink ${of}`} why={OWN.notBuilt} />;
  return <span className="soft">{problem.step}</span>;
}

/** What a line of History says, as Notifications shows it. */
function lineSays(line: Change | Event): string {
  if (line.line === "change") return line.act;
  const name = `${line.name[0].toUpperCase()}${line.name.slice(1)}`;
  const kind = (line.carries as { kind?: unknown }).kind;
  return typeof kind === "string" ? `${name}: ${kind}` : name;
}

/** A day of a line, as the filter bar offers it. */
const dayOf = (x: { at: string }) => ({ id: dayKey(x.at), name: day(x.at) });

const PROBLEMS: Listed<Problem> = {
  list: "problems",
  one: "problem",
  many: "problems",
  nameOf: (x) => x.says,
  fields: [
    { id: "kind", name: "Kind", valueOf: (x) => ({ id: x.cause.kind, name: x.cause.kind }) },
  ],
};

const TOLD: Listed<Message> = {
  list: "told",
  one: "message",
  many: "messages",
  nameOf: (x) => x.says,
  fields: [{ id: "day", name: "Day", valueOf: dayOf }],
};

/** The notifications list, its lines new since `since` counted as `fresh`. */
function linesListed(since: string | null | undefined, fresh: number): Listed<Change | Event> {
  return {
    list: "notifications",
    one: "notification",
    many: "notifications",
    nameOf: lineSays,
    fields: [
      {
        id: "what",
        name: "What",
        valueOf: (x) =>
          x.line === "event" ? { id: x.name, name: x.name } : { id: x.act, name: x.act },
      },
      { id: "day", name: "Day", valueOf: dayOf },
      {
        id: WHEN,
        name: "Since you last came",
        valueOf: (x) =>
          isNew(x, since ?? null)
            ? { id: NEW, name: say("Notification/many", { n: [fresh] }) }
            : { id: "earlier", name: say("Notification/changed") },
      },
    ],
  };
}

/** The pane. */
export function NotificationsPane() {
  const notified = useNotified();
  const messages = useWindow((s) => s.messages);
  const lost = useWindow((s) => s.lost);
  const since = useWindow((s) => s.lastOpened) ?? null;
  const problems = notified?.problems;
  const found = problems?.problems ?? [];
  const told = notified?.lines ?? [];
  const listed = linesListed(since, notified?.fresh ?? 0);
  const foundShown = useFiltered(PROBLEMS, found);
  const toldShown = useFiltered(listed, told);
  const quiet = !found.length && !told.length && !messages.length && !lost;
  return (
    <div className="pane" data-pane="notifications">
      <div className="pane-body">
        {quiet && <p className="none-yet">{say("Notification/none")}</p>}
        {lost && (
          <div className="problem">
            <span className="warn">{OWN.lost}</span>
            <Command name="Retry" look="small" label="Retry the backend" run={() => retry()} />
          </div>
        )}
        {problems?.not_recorded && <p className="problem warn">{problems.not_recorded}</p>}
        {found.length > 0 && (
          <>
            <h3>
              {found.length === 1
                ? say("Problem/one", { n: [1] })
                : say("Problem/many", { n: [found.length] })}
            </h3>
            <FilterBar listed={PROBLEMS} rows={found} />
            {foundShown.map((x) => (
              <div key={causeKey(x.cause)} className="problem">
                <span className="words">{x.says}</span>
                <span className="chips">
                  <Step problem={x} />
                  <Command
                    name="Dismiss"
                    look="small"
                    label={`Dismiss ${x.says}`}
                    why={OWN.notBuilt}
                  />
                </span>
              </div>
            ))}
          </>
        )}
        {told.length > 0 && <FilterBar listed={listed} rows={told} />}
        {[true, false].map((fresh) => {
          const part = toldShown.filter((x) => isNew(x, since) === fresh);
          if (!part.length) return null;
          return (
            <section key={String(fresh)} className="lines">
              <h3>
                {fresh
                  ? say("Notification/many", { n: [part.length] })
                  : say("Notification/changed")}
              </h3>
              {part.map((x) => (
                <div key={x.id} className="event">
                  <span className="words">{lineSays(x)}</span>
                  <i>
                    {x.line === "event" && x.name === PROBLEM_ENDED
                      ? say("Problem/changed", { date: [day(x.at)] })
                      : day(x.at)}
                  </i>
                </div>
              ))}
            </section>
          );
        })}
        {messages.length > 0 && <Told messages={messages} />}
      </div>
      <div className="pane-foot">
        <Command name="Report problem" look="chip" why={OWN.notBuilt} />
      </div>
    </div>
  );
}

/** The window's own messages, of what went wrong with its requests and what a command found,
 *  newest first, under the filter bar; one the backend did not answer in the warning color. */
function Told({ messages }: { messages: Message[] }) {
  const shown = useFiltered(TOLD, messages);
  return (
    <>
      <h3>{OWN.messages}</h3>
      <FilterBar listed={TOLD} rows={messages} />
      {shown.map((x) => (
        <div key={x.id} className="event">
          <span className={`words ${x.unanswered ? "warn" : ""}`}>{x.says}</span>
          <i>{day(x.at)}</i>
          <Command
            name="Dismiss"
            look="small"
            label={`Dismiss ${x.says}`}
            run={() => dismiss(x.id)}
          />
        </div>
      ))}
    </>
  );
}
