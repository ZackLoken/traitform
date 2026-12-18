import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ROUTES } from "./api/routes";
import type {
  HistoryPage,
  Overview,
  ProblemsShown,
  ViewShown,
  WindowShown,
} from "./api/types.generated";
import { NotificationsPane } from "./frame/Notifications";
import { Row } from "./frame/Row";
import { OverviewPage } from "./pages/Overview";
import { readHere, useWindow } from "./store";
import { type Listed, useFiltered } from "./ui/filter";
import { FilterBar } from "./ui/FilterBar";
import { Form, Text } from "./ui/Form";
import { Menu, MenuItem } from "./ui/Menu";
import { day, dayKey, later } from "./words";

/** Answer each route the page reads with `answers`, by its path, and record each call. */
function served(answers: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string) => {
      calls.push(input);
      const path = input.split("?")[0];
      if (!(path in answers)) return Promise.resolve(new Response("{}", { status: 404 }));
      return Promise.resolve(new Response(JSON.stringify(answers[path]), { status: 200 }));
    }),
  );
  return calls;
}

/** The window as the backend answers it for an institution named with one person. */
const NAMED: WindowShown = {
  institution: {
    id: "i",
    revision: 1,
    name: "Hill Farm",
    shows_lengths_in: "cm",
    shows_areas_in: "ha",
    shows_positions_in: { authority: "EPSG", code: "4326" },
  } as WindowShown["institution"],
  folder: "C:/institution",
  people: [{ id: "p", name: "Ada" }],
  source: { kind: "refused", refused: "The source is not known" },
};

const NO_IMAGES: ViewShown = { counts: [], orchards: [] };
const NOTHING: ProblemsShown = { problems: [], not_recorded: null };
const NO_LINES: HistoryPage = { lines: [], ended_at: null };
const NONE_NEW: Overview = { new_since: 0 };

/** Whether `button` is shown as unable to act, with `why` as its reason. */
function waits(button: HTMLElement, why: string) {
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toHaveAttribute("data-why", why);
}

describe("the seven commands that wait for a later build", () => {
  it("Import, Add trait and Add orchard say the build that brings them on a new institution", async () => {
    served({
      [ROUTES.getView]: NO_IMAGES,
      [ROUTES.getLadders]: [],
      [ROUTES.getProblems]: NOTHING,
      [ROUTES.getNotifications]: NO_LINES,
      [ROUTES.getOverview]: NONE_NEW,
    });
    render(<OverviewPage shown={NAMED} />);

    const starts = within(await screen.findByRole("list"));
    waits(starts.getByRole("button", { name: "Import" }), later(2));
    waits(starts.getByRole("button", { name: "Add trait" }), later(4));
    waits(starts.getByRole("button", { name: "Add orchard" }), later(2));
  });

  it("Ask Agent says the build that brings it, and pressing it sends nothing", async () => {
    const calls = served({});
    render(<Row />);

    const ask = screen.getByRole("button", { name: "Ask Agent" });
    await userEvent.click(ask);

    waits(ask, later(3));
    expect(calls).toEqual([]);
  });

  it("Relink, Dismiss and Report problem say the build that brings them", async () => {
    served({
      [ROUTES.getProblems]: {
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
      } satisfies ProblemsShown,
      [ROUTES.getNotifications]: NO_LINES,
    });
    render(<NotificationsPane />);

    waits(await screen.findByRole("button", { name: "Relink Flight 3 is not found" }), later(2));
    waits(screen.getByRole("button", { name: "Dismiss Flight 3 is not found" }), later(3));
    waits(screen.getByRole("button", { name: "Report problem" }), later(2));
  });
});

describe("the one menu", () => {
  function Shown({ onPick }: { onPick: () => void }) {
    return (
      <>
        <Menu label="Institution" face="Hill Farm">
          <MenuItem name="Files" onPick={onPick} />
        </Menu>
        <p>Beside</p>
      </>
    );
  }

  it("closes on Escape and on a click outside it, and a choice in it acts", async () => {
    const picked = vi.fn();
    render(<Shown onPick={picked} />);
    const opener = screen.getByRole("button", { name: "Institution" });

    await userEvent.click(opener);
    expect(screen.getByRole("menuitem", { name: "Files" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await userEvent.click(opener);
    await userEvent.click(screen.getByText("Beside"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("menuitem", { name: "Files" }));
    expect(picked).toHaveBeenCalledOnce();
  });
});

describe("the one dialog", () => {
  it("does its one thing on Enter in a field, and nothing while it says why it cannot", async () => {
    const saved = vi.fn();
    const { rerender } = render(
      <Form title="Save view" main="Save" onMain={saved} why="Name it first">
        <Text name="Name" value="" onText={() => undefined} />
      </Form>,
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "{Enter}");
    expect(saved).not.toHaveBeenCalled();

    rerender(
      <Form title="Save view" main="Save" onMain={saved} why={null}>
        <Text name="Name" value="Mine" onText={() => undefined} />
      </Form>,
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "{Enter}");
    expect(saved).toHaveBeenCalledOnce();
  });
});

describe("the one filter bar", () => {
  interface Fruit {
    name: string;
    kind: string;
  }
  const FRUIT: Listed<Fruit> = {
    list: "fruit",
    one: "fruit",
    many: "fruits",
    nameOf: (x) => x.name,
    fields: [{ id: "kind", name: "Kind", valueOf: (x) => ({ id: x.kind, name: x.kind }) }],
  };
  const ROWS: Fruit[] = [
    { name: "Honeycrisp", kind: "apple" },
    { name: "Gala", kind: "apple" },
    { name: "Bosc", kind: "pear" },
  ];
  function Listing() {
    const shown = useFiltered(FRUIT, ROWS);
    return (
      <>
        <FilterBar listed={FRUIT} rows={ROWS} />
        <ul aria-label="Fruit">
          {shown.map((x) => (
            <li key={x.name}>{x.name}</li>
          ))}
        </ul>
      </>
    );
  }

  it("holds the filter a link carries in its address, and removing it shows every row", async () => {
    window.history.replaceState(null, "", "/?filter=fruit%7Ckind%3Apear");
    useWindow.setState({ here: readHere(window.location.search) });
    render(<Listing />);

    const listed = () =>
      within(screen.getByRole("list", { name: "Fruit" }))
        .getAllByRole("listitem")
        .map((x) => x.textContent);
    expect(listed()).toEqual(["Bosc"]);
    expect(screen.getByText("1 of 3 fruits")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Remove pear" }));

    expect(listed()).toEqual(["Honeycrisp", "Gala", "Bosc"]);
    expect(window.location.search).toBe("");
  });

  it("keeps the rows whose names hold words typed that are no value", async () => {
    useWindow.setState({ here: readHere("") });
    render(<Listing />);

    await userEvent.type(screen.getByRole("textbox", { name: "Filter fruits" }), "crisp{Enter}");

    await waitFor(() =>
      expect(
        within(screen.getByRole("list", { name: "Fruit" }))
          .getAllByRole("listitem")
          .map((x) => x.textContent),
      ).toEqual(["Honeycrisp"]),
    );
  });
});

describe("a day", () => {
  it("is the person's own day, whatever zone the time was sent in", () => {
    const lateEvening = new Date(2026, 11, 17, 23, 30).toISOString();

    expect(day(lateEvening)).toBe("17 December 2026");
    expect(dayKey(lateEvening)).toBe("2026-12-17");
  });
});
