/**
 * The window: the top bar, the row of pages, the panel of the view, the page and its panes in
 * the dock, and the dialogs that stand before them: the first run and who is working.
 */
import { ChevronDown, Files, Library, Settings, UserRound } from "lucide-react";
import { useEffect, useState } from "react";

import { get, post } from "../api/request";
import { ROUTES } from "../api/routes";
import type { PersonShown, SavedView, WindowShown } from "../api/types.generated";
import { useLoaded } from "../api/useLoaded";
import { FilesPage } from "../pages/Files";
import { OverviewPage } from "../pages/Overview";
import { FILES, go, HOME, PERSON_KEY, readHere, tell, useWindow } from "../store";
import { Command, ICONS } from "../ui/Command";
import { Form } from "../ui/Form";
import { Menu, MenuHead, MenuItem } from "../ui/Menu";
import { Tip } from "../ui/Tip";
import { COMMIT_SHOWN, OWN, PLACES, say } from "../words";

import { Dock } from "./Dock";
import { FirstRun } from "./FirstRun";
import { closePane, isOpen, NOTIFICATIONS, openPane, useDock } from "./layout";
import { NotificationsPane } from "./Notifications";
import { useNotified } from "./notified";
import { startAs } from "./person";
import { sayView, spell, useLadders } from "./picks";
import { keepSocket } from "./socket";
import { LadderPanel, ViewLine } from "./View";

/** How many initials the top bar shows, from the mockup's `src/app/App.tsx:73`. */
const INITIALS = 2;

/** The institution's mark, as the top bar and the shut window show it. */
const MARK = "/assets/WHITE_SI_logo_CIRCLEONLY.png";

/** A person's initials, as the top bar shows who is working. */
const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((x) => x[0])
    .join("")
    .slice(0, INITIALS)
    .toUpperCase();

/** Add a person by name, as the person working, and start working as them. */
function addPerson(name: string): void {
  post<PersonShown>(ROUTES.postPeople, { name }).then(
    (person) => {
      useWindow.setState(({ shown }) => ({
        shown: shown && { ...shown, people: [...shown.people, person] },
      }));
      startAs(person.id);
    },
    (error: unknown) => tell(error),
  );
}

/** The person working, by initials, with a menu to switch to another or add one. */
function Person({ people }: { people: PersonShown[] }) {
  const me = useWindow((s) => s.person);
  const [typed, setTyped] = useState("");
  const mine = people.find((x) => x.id === me);
  if (!mine) return null;
  return (
    <Menu
      label="Switch person"
      className="initials"
      tip={say("Person/changed", { name: [mine.name] })}
      right
      face={initialsOf(mine.name)}
    >
      <MenuHead>
        <UserRound className="i" />
        Switch person
      </MenuHead>
      {people.map((x) => (
        <MenuItem
          key={x.id}
          name={x.name}
          checked={x.id === me}
          onPick={() => {
            if (x.id !== me) startAs(x.id);
          }}
        />
      ))}
      <input
        className="menu-field"
        aria-label={OWN.anotherPerson}
        placeholder={OWN.anotherPerson}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && typed.trim()) {
            addPerson(typed.trim());
            setTyped("");
          }
        }}
      />
    </Menu>
  );
}

/** The institution's menu: its saved views, Save view, Files and Settings, and its source. */
function InstitutionMenu({ shown }: { shown: WindowShown }) {
  const picks = useWindow((s) => s.here.picks);
  const saved = useWindow((s) => s.viewsSaved);
  const person = useWindow((s) => s.person);
  const views = useLoaded(
    () => (person ? get<SavedView[]>(ROUTES.getSavedViews) : Promise.resolve(null)),
    `${saved}|${person}`,
  ).value;
  const values = useLadders(picks) ?? [];
  const now = picks.join(",");
  const source =
    shown.source.kind === "known"
      ? `${OWN.code} ${shown.source.commit.slice(0, COMMIT_SHOWN)}${shown.source.changed ? `, ${OWN.withChanges}` : ""}`
      : shown.source.refused;
  return (
    <Menu
      label="Institution"
      className="name institution"
      face={
        <>
          {shown.institution?.name}
          <ChevronDown className="i" />
        </>
      }
    >
      <MenuItem
        name="Saved views"
        icon={<Library className="i" />}
        why={OWN.notBuilt}
        onPick={() => undefined}
      />
      {views?.length === 0 && <MenuHead>{say("Saved view/none")}</MenuHead>}
      {views?.map((x) => {
        const spelled = x.picks.map(spell);
        return (
          <MenuItem
            key={x.id}
            name={x.name}
            note={sayView(spelled, values)}
            checked={spelled.join(",") === now}
            onPick={() => go({ picks: spelled })}
          />
        );
      })}
      <MenuItem name="Files" icon={<Files className="i" />} onPick={() => go({ page: FILES })} />
      <MenuItem
        name="Settings"
        icon={<Settings className="i" />}
        why={OWN.notBuilt}
        onPick={() => undefined}
      />
      {source && <MenuHead>{source}</MenuHead>}
    </Menu>
  );
}

/** A button that opens or closes a pane, with a mark for what it holds. */
function PaneButton({ id, name }: { id: string; name: "Notifications" }) {
  const model = useDock((s) => s.model);
  const [, redraw] = useState(0);
  useEffect(() => {
    const changed = () => redraw((n) => n + 1);
    model.addChangeListener(changed);
    return () => model.removeChangeListener(changed);
  }, [model]);
  const notified = useNotified();
  const lost = useWindow((s) => s.lost);
  const fresh = notified?.fresh ?? 0;
  const wrong = (notified?.problems.problems.length ?? 0) > 0 || lost;
  const open = isOpen(model, id);
  const Icon = ICONS[name];
  return (
    <button
      type="button"
      aria-label={`${name}${wrong ? ", with problems" : ""}${fresh ? `, ${say("Notification/many", { n: [fresh] })}` : ""}`}
      aria-pressed={open}
      data-command={name}
      data-tip={name}
      className={`act ${open ? "on" : ""}`}
      onClick={() => (open ? closePane(id) : openPane(id, name))}
    >
      <Icon className="i" />
      {wrong && <i className="dot wrong" />}
      {fresh > 0 && <b className="badge">{fresh}</b>}
    </button>
  );
}

/** The top bar: the institution and the view, the places, and the commands and panes. */
function TopBar({ shown }: { shown: WindowShown }) {
  const named = shown.institution !== null;
  const person = useWindow((s) => s.person);
  const notNamed = say("Institution/none");
  return (
    <div className="top">
      <div className="side">
        <button
          type="button"
          className="logo"
          aria-label="Saved views"
          aria-disabled
          data-tip="Saved views"
          data-why={named ? OWN.notBuilt : notNamed}
        >
          <img src={MARK} alt="" />
        </button>
        {named && person && <InstitutionMenu shown={shown} />}
        {named && person && <ViewLine />}
      </div>
      <nav className="places" aria-label="Places">
        {PLACES.map((x) =>
          x === "Home" && named ? (
            <button
              type="button"
              key={x}
              aria-current="page"
              className="place on"
              onClick={() => go({ page: HOME })}
            >
              {x}
            </button>
          ) : (
            <button
              type="button"
              key={x}
              className="place"
              aria-disabled
              data-tip={x}
              data-why={named ? OWN.notBuilt : notNamed}
            >
              {x}
            </button>
          ),
        )}
      </nav>
      <div className="side end">
        {named && (
          <>
            <span className="undo-redo">
              <Command name="Undo" look="icon" why={OWN.notBuilt} />
              <Command name="Redo" look="icon" why={OWN.notBuilt} />
            </span>
            <Command name="Search" look="icon" why={OWN.notBuilt} />
            <Command name="Agent" look="icon" why={OWN.notBuilt} />
            {person && <PaneButton id={NOTIFICATIONS} name="Notifications" />}
          </>
        )}
        <Command name="Help" look="icon" why={OWN.notBuilt} />
        {named && <Person people={shown.people} />}
      </div>
    </div>
  );
}

/** Who is working, asked where several people are and the browser keeps none of them. */
function WhoIsWorking({ people }: { people: PersonShown[] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  return (
    <Form
      title={OWN.whoIsWorking}
      main="Switch person"
      why={chosen ? null : "Choose who you are first"}
      stays
      onMain={() => {
        if (chosen) startAs(chosen);
      }}
    >
      <div className="ways" role="radiogroup" aria-label={OWN.whoIsWorking}>
        {people.map((x) => (
          <button
            type="button"
            role="radio"
            aria-checked={x.id === chosen}
            key={x.id}
            className={`way ${x.id === chosen ? "on" : ""}`}
            onClick={() => setChosen(x.id)}
          >
            {x.name}
          </button>
        ))}
      </div>
    </Form>
  );
}

/** Choose who is working once the institution is named, where nobody is yet: the one the
 *  browser keeps, the one person there is, or nobody until the page asks. */
function choosePerson(shown: WindowShown): void {
  if (useWindow.getState().person) return;
  const kept = localStorage.getItem(PERSON_KEY);
  const known = shown.people.find((x) => x.id === kept);
  if (known) startAs(known.id);
  else if (shown.people.length === 1) startAs(shown.people[0].id);
}

/** Read the window from the backend, choose who is working, and listen on the socket. */
function useOpened(): WindowShown | null {
  const shown = useWindow((s) => s.shown);
  const named = shown?.institution !== null && shown !== null;
  useEffect(() => {
    get<WindowShown>(ROUTES.getWindow).then(
      (got) => useWindow.setState({ shown: got }),
      (error: unknown) => tell(error),
    );
    const back = () => useWindow.setState({ here: readHere(window.location.search) });
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  useEffect(() => {
    const got = useWindow.getState().shown;
    if (!named || !got) return;
    choosePerson(got);
    return keepSocket();
  }, [named]);
  return shown;
}

/** The whole window. */
export function Window() {
  const shown = useOpened();
  const person = useWindow((s) => s.person);
  const page = useWindow((s) => s.here.page);
  const lost = useWindow((s) => s.lost);
  const shut = useWindow((s) => s.shut);
  if (shut) {
    return (
      <div className="win" data-window>
        <div className="main">
          <div className="empty" role="alert">
            <div>
              <img src={MARK} alt="" />
              <h1>{shut}</h1>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (!shown) {
    return (
      <div className="win" data-window>
        {lost && <p className="none-yet warn">{OWN.lost}</p>}
        <Tip />
      </div>
    );
  }
  const named = shown.institution !== null;
  return (
    <div className="win" data-window>
      <TopBar shown={shown} />
      <div className="main">
        {named && person && <LadderPanel home={shown.institution?.name ?? ""} />}
        {named && person && (
          <Dock
            page={
              <div className="work">
                {page === FILES ? (
                  <FilesPage folder={shown.folder} />
                ) : (
                  <OverviewPage shown={shown} />
                )}
              </div>
            }
            panes={{ [NOTIFICATIONS]: <NotificationsPane /> }}
          />
        )}
        {!named && <FirstRun folder={shown.folder} />}
      </div>
      {named && !person && <WhoIsWorking people={shown.people} />}
      <Tip />
    </div>
  );
}
