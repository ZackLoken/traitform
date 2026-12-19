import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { get, post, workAs } from "./api/request";
import { ROUTES } from "./api/routes";
import {
  type HistoryPage,
  type LadderValue,
  NOT_A_PERSON,
  NOTIFICATIONS_PAGE,
  type Opened,
  PERSON_HEADER,
  type ProblemsShown,
  type SavedView,
  type ViewShown,
  type WindowShown,
} from "./api/types.generated";
import {
  closePane,
  isOpen,
  LAYOUT_KEY,
  NOTIFICATIONS,
  openPane,
  resetLayout,
  useDock,
} from "./frame/layout";
import { NotificationsPane } from "./frame/Notifications";
import { isNew } from "./frame/notified";
import { placeTicked, sayView, spell } from "./frame/picks";
import { LadderPanel, ViewCommands, ViewLine } from "./frame/View";
import { Window } from "./frame/Window";
import { FilesPage } from "./pages/Files";
import { OverviewPage } from "./pages/Overview";
import { FILES, PERSON_KEY, readHere, tell, useWindow } from "./store";
import { answer, served, to } from "./test/recorded";
import { Command } from "./ui/Command";
import { Tip } from "./ui/Tip";
import { COMMIT_SHOWN, day, OWN, say, STATES } from "./words";

const SMALL = answer<WindowShown>("small", "GET", "/api/window");
const TROUBLE = answer<WindowShown>("trouble", "GET", "/api/window");
const FIRST = answer<WindowShown>("first", "GET", "/api/window");
const NAMED_FIRST = answer<WindowShown>("first", "POST", "/api/institution");
const TROUBLE_OPENED = answer<Opened>("trouble", "POST", "/api/window/opened");

/** The detail of the refusal recorded over `program` for `path` with `params`. */
const refusal = (program: "empty", path: string, params: Record<string, string>): string =>
  answer<{ detail: string }>(program, "GET", path, params).detail;

beforeEach(() => {
  useWindow.setState(useWindow.getInitialState(), true);
  workAs(null);
});

/** Show the window with Overview and the panel of ladders beside it, since the dock lays out no
 *  page where nothing has a size. */
async function withPages(shown: WindowShown): Promise<void> {
  const { rerender } = render(<Window />);
  await waitFor(() => expect(useWindow.getState().person).not.toBeNull());
  rerender(
    <>
      <Window />
      <LadderPanel home={shown.institution?.name ?? ""} />
      <OverviewPage shown={shown} />
    </>,
  );
}

/** Start the trouble program's page as its first person, as a browser that kept them does. */
function asTroublesFirst(): void {
  localStorage.setItem(PERSON_KEY, TROUBLE.people[0].id);
}

describe("the person working", () => {
  it("rides every request once chosen, and none before", async () => {
    const calls = served("small");

    await get(ROUTES.getWindow);
    workAs(SMALL.people[0].id);
    await get(ROUTES.getWindow);

    expect(calls.map((x) => x.headers[PERSON_HEADER])).toEqual([undefined, SMALL.people[0].id]);
  });

  it("is the one person there is, without asking, and the backend is told the page started", async () => {
    const calls = served("small");
    render(<Window />);

    await waitFor(() => expect(to(calls, ROUTES.postWindowOpened)).toHaveLength(1));
    expect(to(calls, ROUTES.postWindowOpened)[0].headers[PERSON_HEADER]).toBe(SMALL.people[0].id);
    expect(screen.queryByRole("dialog", { name: OWN.whoIsWorking })).not.toBeInTheDocument();
    expect(localStorage.getItem(PERSON_KEY)).toBe(SMALL.people[0].id);
  });

  it("is asked where several people are and the browser keeps none, choosing for no one and adding no one", async () => {
    const calls = served("trouble");
    render(<Window />);

    const asked = within(await screen.findByRole("dialog", { name: OWN.whoIsWorking }));
    expect(asked.queryByRole("textbox")).not.toBeInTheDocument();
    const start = asked.getByRole("button", { name: "Switch person" });
    expect(start).toHaveAttribute("aria-disabled", "true");
    expect(to(calls, ROUTES.postWindowOpened)).toEqual([]);
    expect(to(calls, ROUTES.getSavedViews)).toEqual([]);

    const bo = TROUBLE.people.find((x) => x.name === "Bo");
    await userEvent.click(asked.getByRole("radio", { name: "Bo" }));
    await userEvent.click(start);

    await waitFor(() => expect(to(calls, ROUTES.postWindowOpened)).toHaveLength(1));
    expect(to(calls, ROUTES.postWindowOpened)[0].headers[PERSON_HEADER]).toBe(bo?.id);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: OWN.whoIsWorking })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Switch person" })).toHaveAttribute(
      "data-tip",
      say("Person/changed", { name: ["Bo"] }),
    );
  });
});

describe("the first run", () => {
  /** Answer the first run's questions in the dialog `dialog` and save them. */
  async function nameIt(dialog: HTMLElement): Promise<void> {
    const asked = within(dialog);
    await userEvent.click(asked.getByRole("radio", { name: OWN.noneOfThem }));
    await userEvent.type(asked.getByRole("textbox", { name: "Name" }), "Made-up Institute");
    await userEvent.click(asked.getByRole("radio", { name: "m" }));
    await userEvent.click(asked.getByRole("radio", { name: "ha" }));
    await userEvent.click(asked.getByRole("textbox", { name: OWN.coordinates }));
    await userEvent.paste("4326");
    await userEvent.click(await screen.findByRole("button", { name: /WGS 84/ }));
    await userEvent.type(asked.getByRole("textbox", { name: say("Person/none") }), "Ada");
    await userEvent.click(asked.getByRole("button", { name: "Save" }));
  }

  it("stands under its heading, asks about the systems first and waits on Connect", async () => {
    served("first");
    render(<Window />);

    const asked = within(await screen.findByRole("dialog", { name: "Name institution" }));
    expect(
      screen.getByRole("heading", { level: 1, name: say("Institution/none"), hidden: true }),
    ).toBeInTheDocument();
    expect(asked.getByText(`${OWN.folderIs}: ${FIRST.folder}`)).toBeInTheDocument();
    const save = asked.getByRole("button", { name: "Save" });
    expect(save).toHaveAttribute("data-why", OWN.firstRunAsks);

    await userEvent.click(asked.getByRole("radio", { name: OWN.someOfThem }));
    expect(asked.getByRole("button", { name: "Connect" })).toHaveAttribute(
      "data-why",
      OWN.notBuilt,
    );
    expect(save).toHaveAttribute("data-why", OWN.notBuilt);
  });

  it("names the institution on Save and works as its person before anything asks for one", async () => {
    const calls = served("first");
    render(<Window />);

    await nameIt(await screen.findByRole("dialog", { name: "Name institution" }));

    await waitFor(() => expect(to(calls, ROUTES.getSavedViews)).toHaveLength(1));
    expect(to(calls, ROUTES.postInstitution)[0].body).toEqual({
      name: "Made-up Institute",
      shows_lengths_in: "m",
      shows_areas_in: "ha",
      shows_positions_in: { authority: "EPSG", code: "4326" },
      person: "Ada",
    });
    const me = NAMED_FIRST.people[0].id;
    for (const path of [ROUTES.postWindowOpened, ROUTES.getSavedViews])
      expect(to(calls, path).map((x) => x.headers[PERSON_HEADER])).toEqual([me]);
    expect(useWindow.getState().messages).toEqual([]);
    expect(screen.queryByRole("dialog", { name: "Name institution" })).not.toBeInTheDocument();
    expect(localStorage.getItem(PERSON_KEY)).toBe(me);
  });

  it("leaves its dialog on Escape for its page, whose Name institution opens it again", async () => {
    served("first");
    render(<Window />);
    await screen.findByRole("dialog", { name: "Name institution" });

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Name institution" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Name institution" }));
    expect(screen.getByRole("dialog", { name: "Name institution" })).toBeInTheDocument();
  });

  it("takes the page to the window where the folder was named since it started", async () => {
    const calls = served("elsewhere");
    render(<Window />);

    await nameIt(await screen.findByRole("dialog", { name: "Name institution" }));

    await waitFor(() => expect(to(calls, ROUTES.postWindowOpened)).toHaveLength(1));
    expect(
      screen.queryByRole("heading", { name: say("Institution/none") }),
    ).not.toBeInTheDocument();
    expect(useWindow.getState().messages).toEqual([]);
  });
});

describe("Files", () => {
  it("shows text, says what cannot be shown, and downloads through the one place requests go", async () => {
    const calls = served("small");
    workAs(SMALL.people[0].id);
    URL.createObjectURL = vi.fn(() => "blob:values");
    URL.revokeObjectURL = vi.fn();
    const saved = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    useWindow.setState({ here: readHere("?page=home%2Ffiles&folder=exports") });
    render(<FilesPage folder={SMALL.folder} />);

    expect(await screen.findByText(say("File/many", { n: [2] }))).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^values\.csv/ }));
    expect(await screen.findByText(/^plant,value/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Download values.csv" }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    const sent = to(calls, ROUTES.getFilesRead).at(-1);
    expect(sent?.query.get("path")).toBe("exports/values.csv");
    expect(sent?.headers[PERSON_HEADER]).toBe(SMALL.people[0].id);

    await userEvent.click(screen.getByRole("button", { name: /^notes\.docx/ }));
    expect(await screen.findByText(say("File/cannot be shown here"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open folder" })).toBeInTheDocument();
  });

  it("says a new institution has no files yet, its store no file of the person's", async () => {
    served("empty");
    useWindow.setState({ here: readHere("?page=home%2Ffiles") });
    render(<FilesPage folder={SMALL.folder} />);

    expect(await screen.findByText(say("File/none"))).toBeInTheDocument();
    expect(screen.getByText(STATES["File/none"].end)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^institution\.db/ })).toHaveAttribute(
      "data-why",
      OWN.storeShut,
    );
    expect(document.querySelector(".count-line")).toBeNull();
  });

  it.each([
    ["?page=home%2Ffiles&folder=..", refusal("empty", "/api/files", { path: ".." })],
    [
      "?page=home%2Ffiles&file=.%2Finstitution.db",
      refusal("empty", "/api/files/read", { path: "./institution.db" }),
    ],
    [
      "?page=home%2Ffiles&file=C%3A%2FWindows%2Fwin.ini",
      refusal("empty", "/api/files/read", { path: "C:/Windows/win.ini" }),
    ],
    ["?page=home%2Ffiles&file=gone.txt", say("File/not_found")],
  ])("says in words what it refuses or cannot find at %s", async (address, says) => {
    served("empty");
    useWindow.setState({ here: readHere(address) });
    render(<FilesPage folder={SMALL.folder} />);

    expect(await screen.findByText(says)).toBeInTheDocument();
    for (const download of screen.queryAllByRole("button", { name: /^Download/ }))
      expect(download).toHaveAttribute("data-why", says);
  });

  it("counts the rows the filter keeps in the bar, and the folder's own count leaves", async () => {
    served("small");
    useWindow.setState({
      here: readHere("?page=home%2Ffiles&folder=exports&filter=files%7Ckind%3Acsv"),
    });
    render(<FilesPage folder={SMALL.folder} />);

    expect(await screen.findByText("1 of 2 files")).toBeInTheDocument();
    expect(screen.queryByText(say("File/many", { n: [2] }))).not.toBeInTheDocument();
  });

  it("opens a folder, steps back to the institution's own, and keeps the store shut", async () => {
    served("small");
    useWindow.setState({ here: readHere("?page=home%2Ffiles") });
    render(<FilesPage folder={SMALL.folder} />);

    expect(await screen.findByText(`1 ${OWN.folder}`)).toBeInTheDocument();
    const store = screen.getByRole("button", { name: /^institution\.db/ });
    await userEvent.click(store);
    expect(useWindow.getState().here.folder).toBe(".");

    await userEvent.click(screen.getByRole("button", { name: /^exports/ }));
    expect(useWindow.getState().here.folder).toBe("exports");
    const steps = within(screen.getByRole("navigation", { name: "Folder" }));
    await userEvent.click(steps.getByRole("button", { name: "exports" }));
    expect(useWindow.getState().here.folder).toBe("exports");
    await userEvent.click(steps.getByRole("button", { name: "institution" }));
    expect(useWindow.getState().here.folder).toBe(".");
  });

  it("Open folder from a file it cannot show goes to the file's folder", async () => {
    served("small");
    useWindow.setState({
      here: readHere("?page=home%2Ffiles&folder=exports&file=exports%2Fnotes.docx"),
    });
    render(<FilesPage folder={SMALL.folder} />);

    await userEvent.click(await screen.findByRole("button", { name: "Open folder" }));
    expect(useWindow.getState().here).toMatchObject({ folder: "exports", file: null });
  });
});

describe("the dock", () => {
  it("closes Notifications, opens it again at its first width, and resets the arrangement", () => {
    resetLayout();
    closePane(NOTIFICATIONS);
    expect(isOpen(useDock.getState().model, NOTIFICATIONS)).toBe(false);

    openPane(NOTIFICATIONS, "Notifications");
    const { model } = useDock.getState();
    const panes = model.getNodeById(NOTIFICATIONS)?.getParent();
    expect(panes?.toJson()).toMatchObject({ weight: 20 });
    expect(model.getNodeById("page")?.toJson()).toMatchObject({ weight: 80 });

    localStorage.setItem(LAYOUT_KEY, "{}");
    resetLayout();
    expect(localStorage.getItem(LAYOUT_KEY)).toBeNull();
    expect(isOpen(useDock.getState().model, NOTIFICATIONS)).toBe(true);
  });
});

describe("the tip", () => {
  it("says why a command cannot act when the keyboard reaches it", async () => {
    render(
      <>
        <Tip />
        <Command name="Import" why={OWN.notBuilt} />
      </>,
    );

    await userEvent.tab();

    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Import");
    expect(tip).toHaveTextContent(OWN.notBuilt);
  });
});

describe("the one place for messages", () => {
  it("keeps a refusal in Notifications in words as the dialog that met it says it, until dismissed", async () => {
    served("small");
    useWindow.setState({ here: readHere("?pick=year%3A2023") });
    render(
      <>
        <ViewCommands look="small" />
        <NotificationsPane />
      </>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Save view" }));
    const dialog = within(screen.getByRole("dialog", { name: "Save view" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), "North{Enter}");

    expect(await dialog.findByText(NOT_A_PERSON)).toBeInTheDocument();
    expect(screen.queryByText(/Field required/)).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    const kept = screen.getByRole("heading", { name: OWN.messages }).parentElement as HTMLElement;
    expect(within(kept).getByText(NOT_A_PERSON)).toBeInTheDocument();

    await userEvent.click(within(kept).getByRole("button", { name: `Dismiss ${NOT_A_PERSON}` }));
    expect(useWindow.getState().messages).toEqual([]);
    expect(screen.queryByText(NOT_A_PERSON)).not.toBeInTheDocument();
  });
});

describe("the view", () => {
  const LADDERS = answer<LadderValue[]>("small", "GET", "/api/ladders", { pick: [] });
  const YEAR = LADDERS.find((x) => x.pick.kind === "year") as LadderValue;

  it("puts a year ticked in the address and says it on the view line", async () => {
    served("small");
    useWindow.setState({ here: readHere(""), panelOpen: true });
    render(
      <>
        <ViewLine />
        <LadderPanel home={SMALL.institution?.name ?? ""} />
      </>,
    );
    expect(screen.getByRole("button", { name: `View: ${OWN.everything}` })).toBeInTheDocument();

    await userEvent.click(
      await screen.findByRole("checkbox", { name: new RegExp(`^${YEAR.name}`) }),
    );

    expect(window.location.search).toBe(`?pick=${encodeURIComponent(spell(YEAR.pick))}`);
    expect(
      await screen.findByRole("button", { name: `View: All crops, all farms, ${YEAR.name}` }),
    ).toBeInTheDocument();
  });

  it("collapses the panel from its own head and opens it from the view line", async () => {
    served("small");
    useWindow.setState({ here: readHere(""), panelOpen: true });
    render(
      <>
        <ViewLine />
        <LadderPanel home={SMALL.institution?.name ?? ""} />
      </>,
    );
    await screen.findAllByRole("checkbox");

    await userEvent.click(screen.getByRole("button", { name: "Collapse the view" }));
    expect(screen.queryByRole("complementary", { name: "View" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^View:/ }));
    expect(screen.getByRole("complementary", { name: "View" })).toBeInTheDocument();
  });

  it("heads each ladder with its name alone", async () => {
    served("small");
    useWindow.setState({ here: readHere(""), panelOpen: true });
    render(<LadderPanel home={SMALL.institution?.name ?? ""} />);

    const heads = await screen.findAllByRole("heading", { level: 3 });
    expect(heads.map((h) => h.textContent)).toEqual([OWN.place, OWN.plants, OWN.time]);
  });

  it("is asked for once by every part of the page that shows it", async () => {
    const calls = served("small");
    useWindow.setState({ panelOpen: true });
    await withPages(SMALL);

    await screen.findByRole("complementary", { name: "What waits on you" });
    await screen.findAllByRole("checkbox");
    expect(to(calls, ROUTES.getLadders)).toHaveLength(1);
  });

  it("asks the backend for the accessions and families the plant ladder's search finds", async () => {
    const calls = served("small");
    useWindow.setState({ here: readHere(""), panelOpen: true });
    render(<LadderPanel home={SMALL.institution?.name ?? ""} />);

    await userEvent.click(await screen.findByRole("textbox", { name: OWN.searchPlants }));
    await userEvent.paste("0001");

    expect(await screen.findByRole("checkbox", { name: /^ACC-0001/ })).toBeInTheDocument();
    expect(to(calls, ROUTES.getLadders).map((x) => x.query.get("find"))).toContain("0001");
  });
});

describe("Overview", () => {
  it("counts what is new since the person last came once, and says the same count as the bell", async () => {
    const calls = served("trouble");
    asTroublesFirst();
    await withPages(TROUBLE);

    const lines = answer<HistoryPage>("trouble", "GET", "/api/notifications").lines;
    const fresh = lines.filter((x) => isNew(x, TROUBLE_OPENED.last_opened)).length;
    const said = say(fresh === 1 ? "Notification/one" : "Notification/many", { n: [fresh] });
    const waiting = within(await screen.findByRole("complementary", { name: "What waits on you" }));
    expect(await waiting.findByRole("button", { name: said })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: new RegExp(`^Notifications, .*${said}`) }),
    ).toBeInTheDocument();
    expect(to(calls, ROUTES.getNotifications)).toHaveLength(1);
    const problems = answer<ProblemsShown>("trouble", "GET", "/api/problems").problems.length;
    expect(
      waiting.getByRole("button", { name: say("Problem/many", { n: [problems] }) }),
    ).toBeInTheDocument();
  });

  it("counts every new line when they fill more than a page of Notifications", async () => {
    const paged = answer<WindowShown>("paged", "GET", "/api/window");
    const calls = served("paged");
    localStorage.setItem(PERSON_KEY, paged.people[0].id);
    await withPages(paged);

    const since = answer<Opened>("paged", "POST", "/api/window/opened").last_opened;
    const first = answer<HistoryPage>("paged", "GET", "/api/notifications");
    const second = answer<HistoryPage>("paged", "GET", "/api/notifications", {
      before: first.ended_at ?? "",
    });
    const fresh = [...first.lines, ...second.lines].filter((x) => isNew(x, since)).length;
    expect(first.lines.length).toBe(NOTIFICATIONS_PAGE);
    const said = say("Notification/many", { n: [fresh] });
    const waiting = within(await screen.findByRole("complementary", { name: "What waits on you" }));
    expect(await waiting.findByRole("button", { name: said })).toBeInTheDocument();
    expect(to(calls, ROUTES.getNotifications)).toHaveLength(2);
  });

  it("draws each orchard by year with its images", async () => {
    served("small");
    await withPages(SMALL);

    const view = answer<ViewShown>("small", "GET", "/api/view", { pick: [] });
    const items = view.counts.find((x) => x.kind === "item");
    const orchard = view.orchards.find((x) => x.id === items?.orchard);
    expect(
      await screen.findByLabelText(
        `${orchard?.name}, ${items?.year}: ${say("Image/many", { n: [items?.count ?? 0] })}`,
      ),
    ).toBeInTheDocument();
  });

  it("says how many years are in view beside its heading, and not in it", async () => {
    served("trouble");
    asTroublesFirst();
    await withPages(TROUBLE);

    const pick = TROUBLE_OPENED.home_view.map(spell);
    const view = answer<ViewShown>("trouble", "GET", "/api/view", { pick });
    const years = new Set(view.counts.map((x) => x.year).filter((x) => x !== null)).size;
    expect(years).toBeGreaterThan(1);
    const said = await screen.findByText(say("Year/many", { n: [years] }));
    expect(screen.getByRole("heading", { level: 1 })).not.toContainElement(said);
  });

  it("is headed by the name of the saved view whose picks are what is in view", async () => {
    served("trouble");
    asTroublesFirst();
    await withPages(TROUBLE);

    const home = TROUBLE_OPENED.home_view.map(spell).sort().join();
    const views = answer<SavedView[]>("trouble", "GET", "/api/saved-views");
    const shown = views.find((x) => x.picks.map(spell).sort().join() === home);
    expect(shown).toBeDefined();
    expect(await screen.findByRole("heading", { level: 1, name: shown?.name })).toBeInTheDocument();
  });

  it("says nothing needs the person only while no message stands", async () => {
    served("empty");
    await withPages(answer<WindowShown>("empty", "GET", "/api/window"));
    const waiting = within(await screen.findByRole("complementary", { name: "What waits on you" }));
    expect(await waiting.findByText(say("Notification/none"))).toBeInTheDocument();

    workAs(null);
    await post(ROUTES.postPeople, { name: "Bo" }).catch((error: unknown) => tell(error));

    expect(await waiting.findByRole("button", { name: OWN.messages })).toBeInTheDocument();
    expect(waiting.queryByText(say("Notification/none"))).not.toBeInTheDocument();
  });

  it("marks Messages as Notifications marks them, a refusal unwarned", async () => {
    served("small");
    await withPages(SMALL);
    const waiting = within(await screen.findByRole("complementary", { name: "What waits on you" }));

    workAs(null);
    await post(ROUTES.postPeople, { name: "Bo" }).catch((error: unknown) => tell(error));

    expect(await waiting.findByRole("button", { name: OWN.messages })).not.toHaveClass("warn");
  });

  it("is headed by what is in view while the saved views are not read, and after they are refused", async () => {
    served("trouble");
    const home = TROUBLE_OPENED.home_view.map(spell);
    useWindow.setState({
      person: TROUBLE.people[0].id,
      lastOpened: TROUBLE_OPENED.last_opened,
      here: { ...useWindow.getState().here, picks: home },
    });
    render(<OverviewPage shown={TROUBLE} />);

    const ladders = answer<LadderValue[]>("trouble", "GET", "/api/ladders", { pick: home });
    const said = sayView(home, ladders);
    expect(await screen.findByRole("heading", { level: 1, name: said })).toBeInTheDocument();
    await waitFor(() => expect(useWindow.getState().messages).toHaveLength(1));
    expect(screen.getByRole("heading", { level: 1, name: said })).toBeInTheDocument();
  });
});

describe("the place ladder's ticks", () => {
  const LADDERS = answer<LadderValue[]>("trouble", "GET", "/api/ladders", { pick: [] });
  const named = (name: string) => spell((LADDERS.find((x) => x.name === name) as LadderValue).pick);
  const [north, river, hill] = ["North Farm", "River Farm", "Hill Farm"].map(named);
  const [a, d] = ["Orchard A", "Orchard D"].map(named);

  it("a farm covers its orchards, an orchard unticked leaves the rest, and all of them are the farm", () => {
    expect(placeTicked(LADDERS, [a], north)).toEqual([north]);
    expect(placeTicked(LADDERS, [north], a)).toEqual([d]);
    expect(placeTicked(LADDERS, [d], a)).toEqual([north]);
    expect(placeTicked(LADDERS, [north], north)).toEqual([]);
  });

  it("says one or two places by name and more by their count", () => {
    expect(sayView([north], LADDERS)).toBe("All crops, North Farm, all years");
    expect(sayView([north, river], LADDERS)).toBe(
      "All crops, North Farm and River Farm, all years",
    );
    expect(sayView([north, river, hill], LADDERS)).toBe("All crops, 3 farms, all years");
  });
});

describe("Notifications", () => {
  const PROBLEMS = answer<ProblemsShown>("trouble", "GET", "/api/problems").problems;

  /** Show the pane as the trouble program's first person after their page started. */
  function troublesPane(): void {
    workAs(TROUBLE.people[0].id);
    useWindow.setState({
      person: TROUBLE.people[0].id,
      lastOpened: TROUBLE_OPENED.last_opened,
    });
    render(<NotificationsPane />);
  }

  it("keeps each problem with its step, Open folder opening the institution's folder alone", async () => {
    served("trouble");
    troublesPane();

    expect(
      await screen.findByRole("heading", { name: say("Problem/many", { n: [PROBLEMS.length] }) }),
    ).toBeInTheDocument();
    const opens = screen.getAllByRole("button", { name: /^Open folder/ });
    expect(opens).toHaveLength(1);
    await userEvent.click(opens[0]);
    expect(useWindow.getState().here).toMatchObject({ page: FILES, folder: ".", file: null });
  });

  it("parts the lines new since the person last came from the earlier ones", async () => {
    served("trouble");
    troublesPane();

    const lines = answer<HistoryPage>("trouble", "GET", "/api/notifications").lines;
    const fresh = lines.filter((x) => isNew(x, TROUBLE_OPENED.last_opened));
    const newer = (
      await screen.findByRole("heading", {
        name: say("Notification/many", { n: [fresh.length] }),
      })
    ).parentElement as HTMLElement;
    expect(
      within(newer).getByText(say("Problem/changed", { date: [day(fresh[0].at)] })),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: say("Notification/changed") })).toBeInTheDocument();
  });

  /** Show the pane as `program`'s first person after their page started, and answer the words
   *  of the problem its page first finds with Retry as its step. */
  function paneWithADriveAway(program: "unplugged" | "replugged"): string {
    const shown = answer<WindowShown>(program, "GET", "/api/window");
    workAs(shown.people[0].id);
    useWindow.setState({
      person: shown.people[0].id,
      lastOpened: answer<Opened>(program, "POST", "/api/window/opened").last_opened,
    });
    render(<NotificationsPane />);
    const found = answer<ProblemsShown>(program, "GET", "/api/problems").problems;
    return found.find((x) => x.step === "Retry")?.says ?? "";
  }

  /** What matches `words` anywhere in a text. */
  const holding = (words: string) => new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  it("Retry on a drive still not connected says in Messages what it found", async () => {
    const calls = served("unplugged");
    const drive = paneWithADriveAway("unplugged");

    await userEvent.click(await screen.findByRole("button", { name: `Retry ${drive}` }));

    expect(to(calls, ROUTES.postProblemsRetry)).toHaveLength(1);
    expect(await screen.findByRole("heading", { name: OWN.messages })).toBeInTheDocument();
    expect(screen.getAllByText(holding(drive))).toHaveLength(2);
    expect(useWindow.getState().lost).toBe(false);
  });

  it("Retry pressed again on a drive still not connected keeps one message of it", async () => {
    const calls = served("unplugged");
    const drive = paneWithADriveAway("unplugged");
    const retry = await screen.findByRole("button", { name: `Retry ${drive}` });

    await userEvent.click(retry);
    await screen.findByRole("heading", { name: OWN.messages });
    await userEvent.click(retry);

    await waitFor(() => expect(to(calls, ROUTES.postProblemsRetry)).toHaveLength(2));
    await waitFor(() => expect(useWindow.getState().messages).toHaveLength(1));
    expect(screen.getAllByText(holding(drive))).toHaveLength(2);
  });

  it("Retry that finds the drive back takes its line away and says it was resolved, with no message", async () => {
    served("replugged");
    const drive = paneWithADriveAway("replugged");
    const resolved = holding(STATES["Problem/changed"].says.split("{")[0]);
    const before = (await screen.findAllByText(resolved)).length;

    await userEvent.click(await screen.findByRole("button", { name: `Retry ${drive}` }));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: `Retry ${drive}` })).not.toBeInTheDocument(),
    );
    expect(await screen.findAllByText(resolved)).toHaveLength(before + 1);
    expect(screen.queryByRole("heading", { name: OWN.messages })).not.toBeInTheDocument();
    expect(useWindow.getState().messages).toEqual([]);
  });

  it("says the backend does not answer, and Retry asks it again", async () => {
    const calls = served("trouble");
    useWindow.setState({ lost: true });
    render(<NotificationsPane />);

    expect(screen.getByText(OWN.lost)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry the backend" }));

    await waitFor(() => expect(useWindow.getState().lost).toBe(false));
    expect(to(calls, ROUTES.postProblemsRetry)).toHaveLength(1);
  });
});

describe("the top bar's menus", () => {
  it("the institution's menu lists the saved views and opens one, and opens Files", async () => {
    served("trouble");
    asTroublesFirst();
    render(<Window />);
    const views = answer<{ name: string; picks: { kind: string; id: string }[] }[]>(
      "trouble",
      "GET",
      "/api/saved-views",
    );

    await waitFor(() => expect(useWindow.getState().here.picks).not.toEqual([]));
    await userEvent.click(screen.getAllByRole("button", { name: "Clear view" })[0]);
    await userEvent.click(screen.getByRole("button", { name: "Institution" }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: new RegExp(`^${views[0].name}`) }),
    );
    expect(useWindow.getState().here.picks).toEqual(views[0].picks.map((x) => `${x.kind}:${x.id}`));

    await userEvent.click(screen.getByRole("button", { name: "Institution" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Files" }));
    expect(useWindow.getState().here.page).toBe(FILES);
    expect(useWindow.getState().messages).toEqual([]);
  });

  it("the institution's menu checks one saved view of those whose picks are in view", async () => {
    served("small");
    useWindow.setState({ here: readHere("?pick=year%3A2023") });
    render(<Window />);
    await waitFor(() => expect(useWindow.getState().person).not.toBeNull());
    useWindow.setState(({ viewsSaved }) => ({ viewsSaved: viewsSaved + 1 }));

    await userEvent.click(await screen.findByRole("button", { name: "Institution" }));
    const north = await screen.findAllByRole("menuitem", { name: /North/ });
    expect(north).toHaveLength(2);
    const chosen = north.filter((x) => within(x).queryByLabelText("Chosen"));
    expect(chosen.map((x) => x.textContent)).toEqual([north[0].textContent]);
  });

  it("the institution's menu says the code it runs", async () => {
    served("small");
    render(<Window />);

    await userEvent.click(await screen.findByRole("button", { name: "Institution" }));
    const source = SMALL.source.kind === "known" ? SMALL.source.commit.slice(0, COMMIT_SHOWN) : "";
    expect(await screen.findByText(`${OWN.code} ${source}`)).toBeInTheDocument();
  });

  it("the person's menu adds another person and works as them", async () => {
    const calls = served("small");
    render(<Window />);
    const bo = answer<{ id: string }>("small", "POST", "/api/people");

    await userEvent.click(await screen.findByRole("button", { name: "Switch person" }));
    await userEvent.type(screen.getByRole("textbox", { name: OWN.anotherPerson }), "Bo{Enter}");

    await waitFor(() => expect(useWindow.getState().person).toBe(bo.id));
    expect(to(calls, ROUTES.postPeople)[0].body).toEqual({ name: "Bo" });
    expect(to(calls, ROUTES.postPeople)[0].headers[PERSON_HEADER]).toBe(SMALL.people[0].id);
  });

  it("Save view keeps what is in view under its name and closes", async () => {
    const calls = served("small");
    workAs(SMALL.people[0].id);
    useWindow.setState({ here: readHere("?pick=year%3A2023") });
    render(<ViewCommands look="small" />);

    await userEvent.click(screen.getByRole("button", { name: "Save view" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "North{Enter}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Save view" })).not.toBeInTheDocument(),
    );
    expect(to(calls, ROUTES.postSavedViews)[0].body).toEqual({
      name: "North",
      picks: [{ kind: "year", number: 2023 }],
    });
    expect(useWindow.getState().viewsSaved).toBe(1);

    await userEvent.click(screen.getByRole("button", { name: "Clear view" }));
    expect(useWindow.getState().here.picks).toEqual([]);
  });

  it("Save view leaves on Escape, keeping nothing", async () => {
    const calls = served("small");
    useWindow.setState({ here: readHere("?pick=year%3A2023") });
    render(<ViewCommands look="small" />);

    await userEvent.click(screen.getByRole("button", { name: "Save view" }));
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Save view" })).not.toBeInTheDocument();
    expect(calls).toEqual([]);
  });
});
