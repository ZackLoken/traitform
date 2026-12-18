/**
 * The first run: whether there is a plant database or a field app, then the institution's name,
 * units and coordinate system and who is working, and where its folder is. Saving it names the
 * institution, the only thing that makes one.
 */
import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";

import { get, post, Refused } from "../api/request";
import { ROUTES } from "../api/routes";
import type { CoordinateSystemShown, WindowShown } from "../api/types.generated";
import { useLoaded } from "../api/useLoaded";
import { tell, useWindow } from "../store";
import { Command } from "../ui/Command";
import { Form, Text, Ways } from "../ui/Form";
import { EDGE_PX, MENU_GAP_PX } from "../ui/Menu";
import { OWN, say } from "../words";

import { startAs } from "./person";

/** The lengths a measurement is shown in: the length units the trait vocabulary, `crops.yml`,
 *  states its traits in. */
const LENGTHS = ["mm", "cm", "m"] as const;

/** The areas a field is shown in: provisional, the square meter and the hectare, until an
 *  institution asks for another. */
const AREAS = ["m²", "ha"] as const;

/** The coordinate systems whose code or name holds what was typed. */
function useCoordinateSystems(find: string): CoordinateSystemShown[] {
  const said = find.trim();
  const loaded = useLoaded(
    () =>
      said
        ? get<CoordinateSystemShown[]>(ROUTES.getCoordinateSystems, { find: said })
        : Promise.resolve([]),
    said,
  );
  return loaded.value ?? [];
}

/** A coordinate system, searched by name or code and chosen from what the search finds. */
function CoordinatesPick({
  value,
  onPick,
}: {
  value: CoordinateSystemShown | null;
  onPick: (x: CoordinateSystemShown) => void;
}) {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const found = useCoordinateSystems(typed);
  return (
    <div className="q" role="group" aria-label={OWN.coordinates}>
      <span className="q-name">
        {OWN.coordinates}
        {value && <b>{`${value.name}, ${value.authority}:${value.code}`}</b>}
      </span>
      <Popover.Root open={open && found.length > 0} onOpenChange={setOpen}>
        <Popover.Anchor asChild>
          <input
            className="typed"
            aria-label={OWN.coordinates}
            placeholder={OWN.findCoordinates}
            value={typed}
            autoComplete="off"
            onChange={(e) => {
              setTyped(e.target.value);
              setOpen(true);
            }}
          />
        </Popover.Anchor>
        <Popover.Content
          className="menu"
          align="start"
          sideOffset={MENU_GAP_PX}
          collisionPadding={EDGE_PX}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {found.map((x) => (
            <button
              type="button"
              key={`${x.authority}:${x.code}`}
              className="menu-item"
              onClick={() => {
                onPick(x);
                setTyped("");
                setOpen(false);
              }}
            >
              <span className="grow">
                {x.name}
                <i className="note">{`${x.authority}:${x.code}`}</i>
              </span>
            </button>
          ))}
        </Popover.Content>
      </Popover.Root>
    </div>
  );
}

/** The first run's page: no institution named yet, and Name institution, which opens its
 *  dialog, open as the page starts. */
export function FirstRun({ folder }: { folder: string }) {
  const [asking, setAsking] = useState(true);
  return (
    <main className="page" data-page="home/overview">
      <div className="empty">
        <div>
          <h1>{say("Institution/none")}</h1>
          <Command name="Name institution" look="main" run={() => setAsking(true)} />
        </div>
      </div>
      {asking && <Naming folder={folder} onClose={() => setAsking(false)} />}
    </main>
  );
}

/** The first run's dialog: what it asks, and Save, which names the institution. A folder named
 *  since the page started takes the page to the window. */
function Naming({ folder, onClose }: { folder: string; onClose: () => void }) {
  const [systems, setSystems] = useState<"none" | "some" | undefined>(undefined);
  const [name, setName] = useState("");
  const [lengths, setLengths] = useState<string | undefined>(undefined);
  const [areas, setAreas] = useState<string | undefined>(undefined);
  const [coordinates, setCoordinates] = useState<CoordinateSystemShown | null>(null);
  const [person, setPerson] = useState("");
  const [refused, setRefused] = useState<string | null>(null);
  const why =
    systems === undefined
      ? OWN.firstRunAsks
      : systems === "some"
        ? OWN.notBuilt
        : !name.trim()
          ? "Name it first"
          : !lengths || !areas
            ? "Choose the units first"
            : !coordinates
              ? "Choose the coordinate system first"
              : !person.trim()
                ? "Add your name first"
                : null;
  const save = () => {
    if (!lengths || !areas || !coordinates) return;
    post<WindowShown>(ROUTES.postInstitution, {
      name: name.trim(),
      shows_lengths_in: lengths,
      shows_areas_in: areas,
      shows_positions_in: { authority: coordinates.authority, code: coordinates.code },
      person: person.trim(),
    }).then(
      (shown) => {
        startAs(shown.people[0].id);
        useWindow.setState({ shown });
      },
      (error: unknown) => {
        if (error instanceof Refused && error.status === 409)
          get<WindowShown>(ROUTES.getWindow).then(
            (shown) => useWindow.setState({ shown }),
            (lost: unknown) => setRefused(tell(lost)),
          );
        else setRefused(tell(error));
      },
    );
  };
  return (
    <Form title="Name institution" main="Save" onMain={save} why={why} onClose={onClose}>
      <Ways
        name={OWN.firstRunAsks}
        all={[
          { id: "none", name: OWN.noneOfThem },
          { id: "some", name: OWN.someOfThem },
        ]}
        value={systems}
        onPick={setSystems}
      />
      {systems === "some" && <Command name="Connect" look="chip" why={OWN.notBuilt} />}
      {systems === "none" && (
        <>
          <Text name="Name" value={name} onText={setName} />
          <div className="pair">
            <Ways
              name={OWN.lengths}
              all={LENGTHS.map((x) => ({ id: x, name: x }))}
              value={lengths}
              onPick={setLengths}
            />
            <Ways
              name={OWN.areas}
              all={AREAS.map((x) => ({ id: x, name: x }))}
              value={areas}
              onPick={setAreas}
            />
          </div>
          <CoordinatesPick value={coordinates} onPick={setCoordinates} />
          <Text
            name={say("Person/none")}
            value={person}
            onText={setPerson}
            note="Shown beside your work. Asked only once."
          />
        </>
      )}
      <p className="note-in">{`${OWN.folderIs}: ${folder}`}</p>
      {refused && <p className="note-in warn">{refused}</p>}
    </Form>
  );
}
