import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { workAs } from "./api/request";
import type { Opened, ProblemsShown, WindowShown } from "./api/types.generated";
import { NotificationsPane } from "./frame/Notifications";
import { Row } from "./frame/Row";
import { OverviewPage } from "./pages/Overview";
import { readHere, useWindow } from "./store";
import { answer, served } from "./test/recorded";
import { type Listed, useFiltered } from "./ui/filter";
import { FilterBar } from "./ui/FilterBar";
import { Form, Text } from "./ui/Form";
import { Menu, MenuItem } from "./ui/Menu";
import { day, dayKey, OWN } from "./words";

beforeEach(() => {
  useWindow.setState(useWindow.getInitialState(), true);
  workAs(null);
});

/** Whether `button` is shown as unable to act, with `why` as its reason. */
function waits(button: HTMLElement, why: string) {
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toHaveAttribute("data-why", why);
}

describe("the seven commands that are not built yet", () => {
  it("Import, Add trait and Add orchard say so on a new institution", async () => {
    served("empty");
    render(<OverviewPage shown={answer<WindowShown>("empty", "GET", "/api/window")} />);

    const starts = within(await screen.findByRole("list"));
    waits(starts.getByRole("button", { name: "Import" }), OWN.notBuilt);
    waits(starts.getByRole("button", { name: "Add trait" }), OWN.notBuilt);
    waits(starts.getByRole("button", { name: "Add orchard" }), OWN.notBuilt);
  });

  it("Ask Agent says so, and pressing it sends nothing", async () => {
    const calls = served("empty");
    render(<Row />);

    const ask = screen.getByRole("button", { name: "Ask Agent" });
    await userEvent.click(ask);

    waits(ask, OWN.notBuilt);
    expect(calls).toEqual([]);
  });

  it("Relink, Dismiss on a problem and Report problem say so", async () => {
    served("trouble");
    const shown = answer<WindowShown>("trouble", "GET", "/api/window");
    workAs(shown.people[0].id);
    useWindow.setState({
      person: shown.people[0].id,
      lastOpened: answer<Opened>("trouble", "POST", "/api/window/opened").last_opened,
    });
    render(<NotificationsPane />);
    const lost = answer<ProblemsShown>("trouble", "GET", "/api/problems").problems.find(
      (x) => x.step === "Relink",
    );

    waits(await screen.findByRole("button", { name: `Relink ${lost?.says}` }), OWN.notBuilt);
    waits(screen.getByRole("button", { name: `Dismiss ${lost?.says}` }), OWN.notBuilt);
    waits(screen.getByRole("button", { name: "Report problem" }), OWN.notBuilt);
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

  it("names the list each of its commands acts on, after the label it shows", () => {
    useWindow.setState({ here: readHere("") });
    render(<Listing />);

    expect(screen.getByRole("button", { name: "Filter fruits" })).toHaveAttribute(
      "data-command",
      "Filter",
    );
    expect(screen.getByRole("button", { name: "Clear filter fruits" })).toHaveAttribute(
      "data-command",
      "Clear filter",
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
