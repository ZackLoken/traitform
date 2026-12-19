/**
 * Overview, Home's first page. A new institution sees its first steps; one with images sees its
 * orchards by year with the images of each, under the institution's name, the saved view in view
 * or else what is in view, with how many years it holds; and beside them what waits on the
 * person: the problems, what completed since the person last came, who is working and where the
 * folder is.
 */
import { Fragment } from "react";

import { get } from "../api/request";
import { ROUTES } from "../api/routes";
import type { ViewShown, WindowShown } from "../api/types.generated";
import { useLoaded } from "../api/useLoaded";
import { NOTIFICATIONS, openPane } from "../frame/layout";
import { NEW, useNotified, WHEN } from "../frame/notified";
import { savedViewOf, sayView, useLadders, useSavedViews } from "../frame/picks";
import { Row } from "../frame/Row";
import { go, useWindow } from "../store";
import { Command } from "../ui/Command";
import { chipOf } from "../ui/filter";
import { count, OWN, say } from "../words";

/** The first steps of a new institution, each with what it brings, as the mockup lists them. */
const STARTS = [
  ["Import", "A folder of images, a flight, or a table of plants"],
  ["Add trait", "What to measure on a plant"],
  ["Add orchard", "Plots and positions. Not needed for images"],
] as const;

/** Open Notifications with its list narrowed to `list`'s chip of `field` and `value`, or whole. */
function openNotifications(chip?: string): void {
  openPane(NOTIFICATIONS, "Notifications");
  if (chip)
    go({ filter: [...useWindow.getState().here.filter.filter((x) => x !== chip), chip] }, false);
}

/** What waits on the person, at the right of the page. */
function Waiting({ shown }: { shown: WindowShown }) {
  const notified = useNotified();
  const person = useWindow((s) => s.person);
  const messages = useWindow((s) => s.messages.length);
  const lost = useWindow((s) => s.lost);
  const unanswered = useWindow((s) => s.messages.some((x) => x.unanswered));
  const wrong = notified?.problems.problems.length ?? 0;
  const fresh = notified?.fresh ?? 0;
  const me = shown.people.find((x) => x.id === person);
  return (
    <aside className="panel" aria-label="What waits on you">
      {notified && wrong === 0 && fresh === 0 && messages === 0 && !lost && (
        <p className="soft">{say("Notification/none")}</p>
      )}
      {(messages > 0 || lost) && (
        <div className="row">
          <button
            type="button"
            className={`link ${lost || unanswered ? "warn" : ""}`}
            onClick={() => openNotifications()}
          >
            {lost ? OWN.lost : OWN.messages}
          </button>
        </div>
      )}
      {wrong > 0 && (
        <div className="row">
          <button type="button" className="link warn" onClick={() => openNotifications()}>
            {wrong === 1 ? say("Problem/one", { n: [1] }) : say("Problem/many", { n: [wrong] })}
          </button>
        </div>
      )}
      {fresh > 0 && (
        <div className="row">
          <button
            type="button"
            className="link"
            onClick={() => openNotifications(chipOf("notifications", WHEN, NEW))}
          >
            {say(fresh === 1 ? "Notification/one" : "Notification/many", { n: [fresh] })}
          </button>
        </div>
      )}
      {me && shown.people.length > 1 && (
        <div className="row soft">{say("Person/changed", { name: [me.name] })}</div>
      )}
      <div className="kv">
        <span>{OWN.folderIs}</span>
        <span>{shown.folder}</span>
      </div>
    </aside>
  );
}

/** The first steps, for an institution with no images yet. */
function Starting({ name, orchards }: { name: string; orchards: string[] }) {
  return (
    <div className="empty">
      <div>
        <h1>{name}</h1>
      </div>
      <ol className="starts">
        {STARTS.map(([command, about]) => (
          <li key={command}>
            <Command
              name={command}
              look={command === "Import" ? "main" : "chip"}
              why={OWN.notBuilt}
            />
            <span>
              {command === "Add orchard" && orchards.length ? orchards.join(", ") : about}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The narrowest a year's column gets before the matrix scrolls sideways: provisional. "2,504
 *  images" took about 80 pixels in a cell the window drew 1920 pixels wide, a cell pads 5 pixels
 *  at each side, and the rest is room for a fifth digit. */
const YEAR_MIN_PX = 104;

/** The orchards' column, at least and at most, from the mockup's matrix on Overview. */
const ORCHARDS_PX = "minmax(110px, 150px)";

/** The height of an orchard's row, the least the mockup's matrix on Overview gives one. */
const ORCHARD_ROW_PX = 64;

/** The years of what is in view, earliest first. */
const yearsOf = (view: ViewShown): number[] =>
  [...new Set(view.counts.map((x) => x.year).filter((x): x is number => x !== null))].sort();

/** The orchards by year, each cell the images of that orchard and year in view. */
function Matrix({ view }: { view: ViewShown }) {
  const items = view.counts.filter((x) => x.kind === "item");
  const years = yearsOf(view);
  const orchards = [
    ...view.orchards.filter((o) => view.counts.some((x) => x.orchard === o.id)),
    ...(items.some((x) => x.orchard === null) ? [{ id: null, name: "No orchard yet" }] : []),
  ];
  return (
    <div
      className="matrix"
      style={{
        gridTemplateColumns: `${ORCHARDS_PX} ${years.map(() => `minmax(${YEAR_MIN_PX}px, 1fr)`).join(" ")}`,
        gridTemplateRows: `auto repeat(${orchards.length}, ${ORCHARD_ROW_PX}px)`,
      }}
    >
      <span />
      {years.map((y) => (
        <span key={y} className="year">
          <b>{y}</b>
        </span>
      ))}
      {orchards.map((o) => (
        <Fragment key={o.id ?? ""}>
          <span className="orchard">{o.name}</span>
          {years.map((y) => {
            const n = items
              .filter((x) => x.orchard === o.id && x.year === y)
              .reduce((k, x) => k + x.count, 0);
            return n ? (
              <span
                key={y}
                className="cell"
                aria-label={`${o.name}, ${y}: ${say("Image/many", { n: [n] })}`}
              >
                <span className="foot-line">
                  <b>{count(n)}</b> images
                </span>
              </span>
            ) : (
              <span key={y} className="cell none">
                {say("Year/not captured")}
              </span>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}

/** The page. */
export function OverviewPage({ shown }: { shown: WindowShown }) {
  const picks = useWindow((s) => s.here.picks);
  const view = useLoaded(
    () => get<ViewShown>(ROUTES.getView, { pick: picks }),
    picks.join(","),
  ).value;
  const values = useLadders(picks) ?? [];
  const views = useSavedViews();
  const name = shown.institution?.name ?? "";
  const heading = picks.length
    ? (savedViewOf(views ?? [], picks)?.name ?? sayView(picks, values))
    : name;
  const years = view ? yearsOf(view).length : 0;
  const starting = view !== null && !view.counts.some((x) => x.kind === "item");
  return (
    <>
      <Row>
        <Command name="Import" look="main" why={OWN.notBuilt} />
      </Row>
      <main className="page" data-page="home/overview">
        {view && (
          <div className="two">
            {starting && !picks.length ? (
              <Starting name={name} orchards={view.orchards.map((o) => o.name)} />
            ) : (
              <div className="col has-matrix">
                <div className="head-row">
                  <h1>{heading}</h1>
                  {years > 1 && (
                    <div className="facts">
                      <span className="fact">{say("Year/many", { n: [years] })}</span>
                    </div>
                  )}
                </div>
                <Matrix view={view} />
              </div>
            )}
            <Waiting shown={shown} />
          </div>
        )}
      </main>
    </>
  );
}
