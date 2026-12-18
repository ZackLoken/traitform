import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { get, workAs } from "./api/request";
import { ROUTES } from "./api/routes";
import {
  type Change,
  type CoordinateSystemShown,
  type Event,
  type FileEntry,
  type HistoryPage,
  type LadderValue,
  type Opened,
  type Overview,
  type PersonShown,
  PERSON_HEADER,
  PROBLEM_ENDED,
  type ProblemsShown,
  type SavedView,
  type ViewShown,
  type WindowShown,
} from "./api/types.generated";
import {
  isOpen,
  LAYOUT_KEY,
  NOTIFICATIONS,
  openPane,
  closePane,
  resetLayout,
  useDock,
} from "./frame/layout";
import { NotificationsPane } from "./frame/Notifications";
import { NEW, WHEN } from "./frame/notified";
import { placeTicked, sayView } from "./frame/picks";
import { LadderPanel, ViewCommands, ViewLine } from "./frame/View";
import { Window } from "./frame/Window";
import { FilesPage } from "./pages/Files";
import { OverviewPage } from "./pages/Overview";
import { PERSON_KEY, readHere, useWindow } from "./store";
import { Command } from "./ui/Command";
import { Tip } from "./ui/Tip";
import { later, OWN, say, STATES } from "./words";

/** One request the page sent: its address, method, headers and body. */
interface Sent {
  address: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A response made for the request, where a route answers more than a value sent as JSON. */
type Made = (sent: Sent) => Response;

/** Answer each route by its path with `answers`, each a value sent as JSON or a response made
 *  for the request, a route not named with 404, and record each request. */
function served(answers: Record<string, unknown>): Sent[] {
  const calls: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init: RequestInit = {}) => {
      const sent: Sent = {
        address: input,
        method: init.method ?? "GET",
        headers: (init.headers ?? {}) as Record<string, string>,
        body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      };
      calls.push(sent);
      const answer = answers[input.split("?")[0]];
      if (answer === undefined) return Promise.resolve(new Response("{}", { status: 404 }));
      if (typeof answer === "function") return Promise.resolve((answer as Made)(sent));
      return Promise.resolve(new Response(JSON.stringify(answer), { status: 200 }));
    }),
  );
  return calls;
}

/** A socket that opens and closes nothing, as the window's one socket in a test. */
class StillSocket extends EventTarget {
  close(): void {}
}

const NOTHING: ProblemsShown = { problems: [], not_recorded: null };
const NO_LINES: HistoryPage = { lines: [], ended_at: null };
const NONE_NEW: Overview = { new_since: 0 };
const NO_IMAGES: ViewShown = { counts: [], orchards: [] };
const OPENED: Opened = { last_opened: null, home_view: [] };

const INSTITUTION = {
  id: "i",
  revision: 1,
  name: "Hill Farm",
  shows_lengths_in: "cm",
  shows_areas_in: "ha",
  shows_positions_in: { authority: "EPSG", code: "4326" },
} as WindowShown["institution"];

/** The window an institution named with `people` answers. */
const named = (people: WindowShown["people"]): WindowShown => ({
  institution: INSTITUTION,
  folder: "C:/institution",
  people,
  source: { kind: "refused", refused: "The source is not known" },
});

/** The routes the window reads once it is open, with `window` as its own answer. */
function windowServed(window: WindowShown, more: Record<string, unknown> = {}): Sent[] {
  vi.stubGlobal("WebSocket", StillSocket);
  return served({
    [ROUTES.getWindow]: window,
    [ROUTES.postWindowOpened]: OPENED,
    [ROUTES.getView]: NO_IMAGES,
    [ROUTES.getLadders]: [],
    [ROUTES.getProblems]: NOTHING,
    [ROUTES.getNotifications]: NO_LINES,
    [ROUTES.getOverview]: NONE_NEW,
    [ROUTES.getSavedViews]: [],
    ...more,
  });
}

beforeEach(() => {
  useWindow.setState(useWindow.getInitialState(), true);
  workAs(null);
});

/** The requests to `route` in `calls`. */
const to = (calls: Sent[], route: string) => calls.filter((x) => x.address.split("?")[0] === route);

describe("the person working", () => {
  it("rides every request once chosen, and none before", async () => {
    const calls = served({ [ROUTES.getWindow]: named([]) });

    workAs(null);
    await get(ROUTES.getWindow);
    workAs("p");
    await get(ROUTES.getWindow);

    expect(calls.map((x) => x.headers[PERSON_HEADER])).toEqual([undefined, "p"]);
    workAs(null);
  });

  it("is the one person there is, without asking, and the backend is told the page started", async () => {
    const calls = windowServed(named([{ id: "p", name: "Ada" }]));
    render(<Window />);

    await waitFor(() => expect(to(calls, ROUTES.postWindowOpened)).toHaveLength(1));
    expect(to(calls, ROUTES.postWindowOpened)[0].headers[PERSON_HEADER]).toBe("p");
    expect(screen.queryByRole("dialog", { name: OWN.whoIsWorking })).not.toBeInTheDocument();
    expect(localStorage.getItem(PERSON_KEY)).toBe("p");
  });

  it("is asked where several people are and the browser keeps none, choosing for no one", async () => {
    const calls = windowServed(
      named([
        { id: "a", name: "Ada" },
        { id: "b", name: "Bo" },
      ]),
    );
    render(<Window />);

    const asked = within(await screen.findByRole("dialog", { name: OWN.whoIsWorking }));
    const start = asked.getByRole("button", { name: "Switch person" });
    expect(start).toHaveAttribute("aria-disabled", "true");
    expect(to(calls, ROUTES.postWindowOpened)).toEqual([]);

    await userEvent.click(asked.getByRole("radio", { name: "Bo" }));
    await userEvent.click(start);

    await waitFor(() => expect(to(calls, ROUTES.postWindowOpened)).toHaveLength(1));
    expect(to(calls, ROUTES.postWindowOpened)[0].headers[PERSON_HEADER]).toBe("b");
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
  const WGS84: CoordinateSystemShown = { authority: "EPSG", code: "4326", name: "WGS 84" };

  it("asks about the systems first, waits on Connect, and names the institution on Save", async () => {
    const shown = named([{ id: "p", name: "Ada" }]);
    const calls = windowServed(
      { ...shown, institution: null, people: [] },
      {
        [ROUTES.getCoordinateSystems]: [WGS84],
        [ROUTES.postInstitution]: shown,
      },
    );
    render(<Window />);

    const asked = within(await screen.findByRole("dialog", { name: "Name institution" }));
    expect(asked.getByText(`${OWN.folderIs}: C:/institution`)).toBeInTheDocument();
    const save = asked.getByRole("button", { name: "Save" });
    expect(save).toHaveAttribute("data-why", OWN.firstRunAsks);

    await userEvent.click(asked.getByRole("radio", { name: OWN.someOfThem }));
    expect(asked.getByRole("button", { name: "Connect" })).toHaveAttribute("data-why", later(2));
    expect(save).toHaveAttribute("data-why", later(2));

    await userEvent.click(asked.getByRole("radio", { name: OWN.noneOfThem }));
    await userEvent.type(asked.getByRole("textbox", { name: "Name" }), "Hill Farm");
    await userEvent.click(asked.getByRole("radio", { name: "cm" }));
    await userEvent.click(asked.getByRole("radio", { name: "ha" }));
    await userEvent.type(asked.getByRole("textbox", { name: OWN.coordinates }), "4326");
    await userEvent.click(await screen.findByRole("button", { name: /WGS 84/ }));
    await userEvent.type(asked.getByRole("textbox", { name: say("Person/none") }), "Ada");
    expect(save).not.toHaveAttribute("aria-disabled");
    await userEvent.click(save);

    await waitFor(() => expect(to(calls, ROUTES.postInstitution)).toHaveLength(1));
    expect(to(calls, ROUTES.postInstitution)[0].body).toEqual({
      name: "Hill Farm",
      shows_lengths_in: "cm",
      shows_areas_in: "ha",
      shows_positions_in: { authority: "EPSG", code: "4326" },
      person: "Ada",
    });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Name institution" })).not.toBeInTheDocument(),
    );
    expect(localStorage.getItem(PERSON_KEY)).toBe("p");
  });
});

describe("Files", () => {
  const EXPORTS: FileEntry[] = [
    {
      name: "notes.txt",
      is_folder: false,
      is_store: false,
      size: 70,
      changed: "2026-12-18T00:00:00Z",
    },
    {
      name: "report.docx",
      is_folder: false,
      is_store: false,
      size: 145,
      changed: "2026-12-18T00:00:00Z",
    },
    {
      name: "gone.csv",
      is_folder: false,
      is_store: false,
      size: 9,
      changed: "2026-12-18T00:00:00Z",
    },
  ];

  /** The bytes of each file by its path, as the reader asks for them. */
  function read(sent: Sent): Response {
    const path = new URLSearchParams(sent.address.split("?")[1]).get("path");
    if (path === "notes.txt")
      return new Response("Row 4 was mowed late.", { headers: { "Content-Type": "text/plain" } });
    if (path === "report.docx")
      return new Response("PK", { headers: { "Content-Type": "application/octet-stream" } });
    return new Response(JSON.stringify({ detail: "Not found" }), { status: 404 });
  }

  it("shows text, says what cannot be shown, and says a file is gone, each with a way on", async () => {
    served({ [ROUTES.getFiles]: EXPORTS, [ROUTES.getFilesRead]: read });
    useWindow.setState({ here: readHere("?page=home%2Ffiles") });
    render(<FilesPage folder="C:/institution" />);

    expect(await screen.findByText(say("File/many", { n: [3] }))).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^notes\.txt/ }));
    expect(await screen.findByText("Row 4 was mowed late.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: OWN.download })).toHaveAttribute(
      "download",
      "notes.txt",
    );

    await userEvent.click(screen.getByRole("button", { name: /^report\.docx/ }));
    expect(await screen.findByText(say("File/cannot be shown here"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open folder" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^gone\.csv/ }));
    expect(await screen.findByText(say("File/not_found"))).toBeInTheDocument();
  });

  it("counts the rows the filter keeps in the bar, and the folder's own count leaves", async () => {
    served({ [ROUTES.getFiles]: EXPORTS });
    useWindow.setState({ here: readHere("?page=home%2Ffiles&filter=files%7Ckind%3Atxt") });
    render(<FilesPage folder="C:/institution" />);

    expect(await screen.findByText("1 of 3 files")).toBeInTheDocument();
    expect(screen.queryByText(say("File/many", { n: [3] }))).not.toBeInTheDocument();
  });

  it("says the folder is empty and what to do", async () => {
    served({ [ROUTES.getFiles]: [] });
    useWindow.setState({ here: readHere("?page=home%2Ffiles") });
    render(<FilesPage folder="C:/institution" />);

    expect(await screen.findByText(say("File/none"))).toBeInTheDocument();
    expect(screen.getByText(STATES["File/none"].end as string)).toBeInTheDocument();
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
        <Command name="Import" why={later(2)} />
      </>,
    );

    await userEvent.tab();

    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Import");
    expect(tip).toHaveTextContent(later(2));
  });
});

describe("the one place for messages", () => {
  it("keeps a refusal in Notifications as the dialog that met it says it", async () => {
    const refusal = "A view named North is already saved";
    served({
      [ROUTES.postSavedViews]: () =>
        new Response(JSON.stringify({ detail: refusal }), { status: 409 }),
      [ROUTES.getProblems]: NOTHING,
      [ROUTES.getNotifications]: NO_LINES,
    });
    useWindow.setState({ here: readHere("?pick=year%3A2025"), messages: [] });
    render(
      <>
        <ViewCommands look="small" />
        <NotificationsPane />
      </>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Save view" }));
    const dialog = within(screen.getByRole("dialog", { name: "Save view" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), "North{Enter}");

    expect(await dialog.findByText(refusal)).toBeInTheDocument();
    const kept = screen.getByRole("heading", { name: OWN.messages, hidden: true })
      .parentElement as HTMLElement;
    expect(within(kept).getByText(refusal)).toBeInTheDocument();
    expect(useWindow.getState().messages.map((x) => x.says)).toEqual([refusal]);
  });
});

describe("the view", () => {
  const LADDERS: LadderValue[] = [
    { pick: { kind: "farm", id: "n" }, name: "North Farm", farm: null, count: 12 },
    { pick: { kind: "orchard", id: "a" }, name: "Orchard A", farm: "n", count: 12 },
    { pick: { kind: "crop", id: "apple" }, name: "Apple", farm: null, count: 12 },
    { pick: { kind: "year", number: 2025 }, name: "2025", farm: null, count: 40 },
  ];

  it("puts a year ticked in the address and says it on the view line", async () => {
    served({ [ROUTES.getLadders]: LADDERS });
    useWindow.setState({ here: readHere(""), panelOpen: true });
    render(
      <>
        <ViewLine />
        <LadderPanel home="Hill Farm" />
      </>,
    );
    expect(screen.getByRole("button", { name: `View: ${OWN.everything}` })).toBeInTheDocument();

    await userEvent.click(await screen.findByRole("checkbox", { name: /^2025/ }));

    expect(window.location.search).toBe("?pick=year%3A2025");
    expect(
      await screen.findByRole("button", { name: "View: All crops, all farms, 2025" }),
    ).toBeInTheDocument();
  });

  it("collapses the panel from its own head and opens it from the view line", async () => {
    served({ [ROUTES.getLadders]: LADDERS });
    useWindow.setState({ here: readHere(""), panelOpen: true });
    render(
      <>
        <ViewLine />
        <LadderPanel home="Hill Farm" />
      </>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Collapse the view" }));
    expect(screen.queryByRole("complementary", { name: "View" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^View:/ }));
    expect(screen.getByRole("complementary", { name: "View" })).toBeInTheDocument();
  });

  it("heads each ladder with its name, and with what it counts where the name does not say", async () => {
    served({ [ROUTES.getLadders]: LADDERS });
    useWindow.setState({ here: readHere(""), panelOpen: true });
    render(<LadderPanel home="Hill Farm" />);

    const heads = await screen.findAllByRole("heading", { level: 3 });
    expect(heads.map((h) => h.textContent)).toEqual(["Place, plants", "Plants", "Time, images"]);
  });
});

describe("Overview", () => {
  const PICTURED: ViewShown = {
    counts: [
      { kind: "item", orchard: "o", year: 2024, count: 5 },
      { kind: "item", orchard: "o", year: 2025, count: 3 },
      { kind: "item", orchard: null, year: 2025, count: 2 },
    ],
    orchards: [{ id: "o", name: "Orchard A" }],
  };
  const ONE_PROBLEM: ProblemsShown = {
    problems: [
      {
        cause: { kind: "dataset not found", thing: { kind: "dataset", id: "d" }, folder: null },
        holds_up: {},
        says: "Flight 3 is not found",
        step: "Relink",
        order: 0,
      },
    ],
    not_recorded: null,
  };

  it("draws each orchard by year, and its links open Notifications whole or at what is new", async () => {
    served({
      [ROUTES.getView]: PICTURED,
      [ROUTES.getLadders]: [],
      [ROUTES.getProblems]: ONE_PROBLEM,
      [ROUTES.getNotifications]: NO_LINES,
      [ROUTES.getOverview]: { new_since: 1 } satisfies Overview,
    });
    useWindow.setState({ here: readHere("") });
    resetLayout();
    closePane(NOTIFICATIONS);
    render(<OverviewPage shown={named([{ id: "p", name: "Ada" }])} />);

    expect(
      await screen.findByLabelText(`Orchard A, 2024: ${say("Image/many", { n: [5] })}`),
    ).toBeInTheDocument();
    expect(screen.getByText("No orchard yet")).toBeInTheDocument();
    expect(screen.getAllByText(say("Year/not captured"))).toHaveLength(1);

    await userEvent.click(
      await screen.findByRole("button", { name: say("Problem/one", { n: [1] }) }),
    );
    expect(isOpen(useDock.getState().model, NOTIFICATIONS)).toBe(true);
    expect(window.location.search).toBe("");

    await userEvent.click(
      screen.getByRole("button", { name: say("Notification/one", { n: [1] }) }),
    );
    expect(useWindow.getState().here.filter).toEqual([`notifications|${WHEN}:${NEW}`]);
  });
});

describe("the place ladder's ticks", () => {
  const FARMS: LadderValue[] = [
    { pick: { kind: "farm", id: "n" }, name: "North Farm", farm: null, count: 2 },
    { pick: { kind: "orchard", id: "a" }, name: "Orchard A", farm: "n", count: 1 },
    { pick: { kind: "orchard", id: "d" }, name: "Orchard D", farm: "n", count: 1 },
    { pick: { kind: "farm", id: "r" }, name: "River Farm", farm: null, count: 1 },
    { pick: { kind: "farm", id: "h" }, name: "Hill Farm", farm: null, count: 1 },
  ];

  it("a farm covers its orchards, an orchard unticked leaves the rest, and all of them are the farm", () => {
    expect(placeTicked(FARMS, ["orchard:a"], "farm:n")).toEqual(["farm:n"]);
    expect(placeTicked(FARMS, ["farm:n"], "orchard:a")).toEqual(["orchard:d"]);
    expect(placeTicked(FARMS, ["orchard:d"], "orchard:a")).toEqual(["farm:n"]);
    expect(placeTicked(FARMS, ["farm:n"], "farm:n")).toEqual([]);
  });

  it("says one or two places by name and more by their count", () => {
    expect(sayView(["farm:n"], FARMS)).toBe("All crops, North Farm, all years");
    expect(sayView(["farm:n", "farm:r"], FARMS)).toBe(
      "All crops, North Farm and River Farm, all years",
    );
    expect(sayView(["farm:n", "farm:r", "farm:h"], FARMS)).toBe("All crops, 3 farms, all years");
  });
});

describe("Notifications", () => {
  const MAKER = { person: "p" } as unknown as Event["maker"];
  const ENDED: Event = {
    id: 2,
    at: "2026-12-18T10:00:00Z",
    maker: MAKER,
    line: "event",
    name: PROBLEM_ENDED,
    about: [],
    carries: { kind: "dataset not found" },
  };
  const ADDED: Change = {
    id: 1,
    at: "2026-12-01T10:00:00Z",
    maker: MAKER,
    line: "change",
    record: { kind: "orchard", id: "o" },
    revision: 1,
    act: "Orchard added",
  };
  const DRIVE: ProblemsShown = {
    problems: [
      {
        cause: { kind: "drive not connected", thing: null, folder: "D:/" },
        holds_up: {},
        says: "Drive not connected",
        step: "Retry",
        order: 0,
      },
    ],
    not_recorded: null,
  };

  it("keeps a problem with its step, says a mended one ended, and parts new lines from earlier", async () => {
    const calls = served({
      [ROUTES.getProblems]: DRIVE,
      [ROUTES.getNotifications]: { lines: [ENDED, ADDED], ended_at: null } satisfies HistoryPage,
      [ROUTES.postProblemsRetry]: NOTHING,
    });
    useWindow.setState({ lastOpened: "2026-12-10T00:00:00Z" });
    render(<NotificationsPane />);

    const newer = (
      await screen.findByRole("heading", { name: say("Notification/one", { n: [1] }) })
    ).parentElement as HTMLElement;
    expect(within(newer).getByText("Problem ended: dataset not found")).toBeInTheDocument();
    expect(
      within(newer).getByText(say("Problem/changed", { date: ["18 December 2026"] })),
    ).toBeInTheDocument();
    const earlier = screen.getByRole("heading", { name: say("Notification/changed") })
      .parentElement as HTMLElement;
    expect(within(earlier).getByText("Orchard added")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Retry Drive not connected" }));
    await waitFor(() => expect(to(calls, ROUTES.postProblemsRetry)).toHaveLength(1));
  });

  it("says the backend does not answer, and Retry asks it again", async () => {
    const calls = served({
      [ROUTES.getProblems]: NOTHING,
      [ROUTES.getNotifications]: NO_LINES,
      [ROUTES.postProblemsRetry]: NOTHING,
    });
    useWindow.setState({ lost: true });
    render(<NotificationsPane />);

    expect(screen.getByText(OWN.lost)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry the backend" }));

    await waitFor(() => expect(useWindow.getState().lost).toBe(false));
    expect(to(calls, ROUTES.postProblemsRetry)).toHaveLength(1);
  });
});

describe("the top bar's menus", () => {
  const NORTH: SavedView = {
    id: "v",
    revision: 1,
    name: "North",
    picks: [{ kind: "year", number: 2025 }],
  };

  it("the institution's menu lists the saved views and opens one, and opens Files", async () => {
    windowServed(named([{ id: "p", name: "Ada" }]), { [ROUTES.getSavedViews]: [NORTH] });
    render(<Window />);

    await userEvent.click(await screen.findByRole("button", { name: "Institution" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /^North/ }));
    expect(useWindow.getState().here.picks).toEqual(["year:2025"]);

    await userEvent.click(screen.getByRole("button", { name: "Institution" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Files" }));
    expect(useWindow.getState().here.page).toBe("home/files");
  });

  it("the institution's menu says the code it runs, or why that is not known", async () => {
    windowServed({
      ...named([{ id: "p", name: "Ada" }]),
      source: { kind: "known", commit: "0123456789abcdef", changed: true },
    });
    const { unmount } = render(<Window />);
    await userEvent.click(await screen.findByRole("button", { name: "Institution" }));
    expect(
      await screen.findByText(`${OWN.code} 012345678, ${OWN.withChanges}`),
    ).toBeInTheDocument();
    unmount();

    windowServed(named([{ id: "p", name: "Ada" }]));
    render(<Window />);
    await userEvent.click(await screen.findByRole("button", { name: "Institution" }));
    expect(await screen.findByText("The source is not known")).toBeInTheDocument();
  });

  it("the person's menu adds another person and works as them", async () => {
    const calls = windowServed(named([{ id: "p", name: "Ada" }]), {
      [ROUTES.postPeople]: { id: "b", name: "Bo" } satisfies PersonShown,
    });
    render(<Window />);

    await userEvent.click(await screen.findByRole("button", { name: "Switch person" }));
    await userEvent.type(screen.getByRole("textbox", { name: OWN.anotherPerson }), "Bo{Enter}");

    await waitFor(() => expect(useWindow.getState().person).toBe("b"));
    expect(to(calls, ROUTES.postPeople)[0].body).toEqual({ name: "Bo" });
  });

  it("Save view keeps what is in view under its name and closes", async () => {
    const calls = served({ [ROUTES.postSavedViews]: NORTH });
    useWindow.setState({ here: readHere("?pick=year%3A2025") });
    render(<ViewCommands look="small" />);

    await userEvent.click(screen.getByRole("button", { name: "Save view" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "North{Enter}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Save view" })).not.toBeInTheDocument(),
    );
    expect(to(calls, ROUTES.postSavedViews)[0].body).toEqual({
      name: "North",
      picks: [{ kind: "year", number: 2025 }],
    });
    expect(useWindow.getState().viewsSaved).toBe(1);

    await userEvent.click(screen.getByRole("button", { name: "Clear view" }));
    expect(useWindow.getState().here.picks).toEqual([]);
  });
});

describe("what stays and what is searched", () => {
  it("the first run stays on Escape, and a dialog that may be left leaves on it", async () => {
    windowServed({ ...named([]), institution: null });
    render(<Window />);
    await screen.findByRole("dialog", { name: "Name institution" });

    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Name institution" })).toBeInTheDocument();
  });

  it("Save view leaves on Escape, keeping nothing", async () => {
    const calls = served({});
    useWindow.setState({ here: readHere("?pick=year%3A2025") });
    render(<ViewCommands look="small" />);

    await userEvent.click(screen.getByRole("button", { name: "Save view" }));
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Save view" })).not.toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("the plant ladder asks the backend for the accessions and families its search finds", async () => {
    const calls = served({ [ROUTES.getLadders]: [] });
    useWindow.setState({ here: readHere(""), panelOpen: true });
    render(<LadderPanel home="Hill Farm" />);

    await userEvent.type(await screen.findByRole("textbox", { name: OWN.searchPlants }), "gala");

    await waitFor(() =>
      expect(to(calls, ROUTES.getLadders).map((x) => x.address)).toContain(
        `${ROUTES.getLadders}?find=gala`,
      ),
    );
  });
});

describe("Files' folders", () => {
  const TOP: FileEntry[] = [
    {
      name: "exports",
      is_folder: true,
      is_store: false,
      size: null,
      changed: "2026-12-18T00:00:00Z",
    },
    { name: "store", is_folder: true, is_store: true, size: null, changed: "2026-12-18T00:00:00Z" },
  ];

  it("opens a folder, steps back to the institution's own, and keeps the store shut", async () => {
    served({ [ROUTES.getFiles]: TOP });
    useWindow.setState({ here: readHere("?page=home%2Ffiles") });
    render(<FilesPage folder="C:/programs/institution" />);

    const store = await screen.findByRole("button", { name: /^store/ });
    expect(store).toHaveAttribute("data-why", OWN.storeShut);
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
    served({
      [ROUTES.getFiles]: [],
      [ROUTES.getFilesRead]: () =>
        new Response("PK", { headers: { "Content-Type": "application/octet-stream" } }),
    });
    useWindow.setState({
      here: readHere("?page=home%2Ffiles&folder=exports%2F2025&file=exports%2F2025%2Freport.docx"),
    });
    render(<FilesPage folder="C:/programs/institution" />);

    await userEvent.click(await screen.findByRole("button", { name: "Open folder" }));
    expect(useWindow.getState().here).toMatchObject({ folder: "exports/2025", file: null });
  });
});
