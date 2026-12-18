/**
 * What is in view: the panel of the three ladders, each value a check box with what it holds
 * within the rest of the view, and the view line, which says what is in view in one sentence.
 */
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import { type ReactNode, useState } from "react";

import { post } from "../api/request";
import { ROUTES } from "../api/routes";
import type { LadderValue, SavedView } from "../api/types.generated";
import { go, tell, togglePanel, useWindow } from "../store";
import { Command } from "../ui/Command";
import { Form, Text } from "../ui/Form";
import { count, OWN } from "../words";

import { PLACE, placeTicked, PLANTS, sayView, spell, unspell, useLadders } from "./picks";

/** One check box of a ladder: ticked, not ticked or partly ticked, its name and its count, gray
 *  where nothing in the rest of the view matches it, and what stands under it once unfolded. */
function Node({
  name,
  ticked,
  n,
  onTick,
  depth,
  children,
}: {
  name: string;
  ticked: boolean | "mixed";
  n?: number;
  onTick: () => void;
  depth: number;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <div className={`view-node ${n === 0 ? "none" : ""}`} style={{ paddingLeft: depth * 16 }}>
        {children ? (
          <button
            type="button"
            className="tree-fold"
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${name}`}
            onClick={() => setOpen(!open)}
          >
            {open ? <ChevronDown className="i" /> : <ChevronRight className="i" />}
          </button>
        ) : (
          <span className="tree-fold" />
        )}
        <button
          type="button"
          role="checkbox"
          aria-checked={ticked}
          className="tick"
          onClick={onTick}
        >
          <i className="box" />
          <span>{name}</span>
          {n !== undefined && <em>{count(n)}</em>}
        </button>
      </div>
      {open && children}
    </>
  );
}

/** Put `picks` in view. */
const turn = (picks: string[]) => go({ picks });

/** The place ladder: the institution, its farms and their orchards, and orchards on no farm. */
function Place({ values, picks, home }: { values: LadderValue[]; picks: string[]; home: string }) {
  const farms = values.filter((v) => v.pick.kind === "farm");
  const orchards = values.filter((v) => v.pick.kind === "orchard");
  const placePicks = picks.filter((p) => PLACE.some((k) => p.startsWith(`${k}:`)));
  const tick = (spelled: string) =>
    turn([
      ...picks.filter((p) => !placePicks.includes(p)),
      ...placeTicked(values, placePicks, spelled),
    ]);
  const orchardNode = (o: LadderValue, depth: number, covered: boolean) => (
    <Node
      key={spell(o.pick)}
      name={o.name}
      ticked={covered || picks.includes(spell(o.pick))}
      n={o.count}
      depth={depth}
      onTick={() => tick(spell(o.pick))}
    />
  );
  return (
    <Node
      name={home}
      ticked={placePicks.length ? "mixed" : true}
      depth={0}
      onTick={() => turn(picks.filter((p) => !placePicks.includes(p)))}
    >
      {farms.map((f) => {
        const own = orchards.filter((o) => o.farm === (f.pick.kind === "year" ? "" : f.pick.id));
        const whole = picks.includes(spell(f.pick));
        const some = own.some((o) => picks.includes(spell(o.pick)));
        return (
          <Node
            key={spell(f.pick)}
            name={f.name}
            ticked={whole ? true : some ? "mixed" : false}
            n={f.count}
            depth={1}
            onTick={() => tick(spell(f.pick))}
          >
            {own.length > 0 ? own.map((o) => orchardNode(o, 2, whole)) : undefined}
          </Node>
        );
      })}
      {orchards.filter((o) => o.farm === null).map((o) => orchardNode(o, 1, false))}
    </Node>
  );
}

/** The plant ladder: the crops, and the accessions and families a search finds, or picked. */
function Plants({
  values,
  picks,
  find,
  onFind,
}: {
  values: LadderValue[];
  picks: string[];
  find: string;
  onFind: (x: string) => void;
}) {
  const toggle = (spelled: string) =>
    turn(picks.includes(spelled) ? picks.filter((p) => p !== spelled) : [...picks, spelled]);
  const shown = values.filter((v) => PLANTS.includes(v.pick.kind));
  return (
    <>
      <input
        className="typed view-find"
        aria-label={OWN.searchPlants}
        placeholder={OWN.searchPlants}
        value={find}
        onChange={(e) => onFind(e.target.value)}
      />
      {shown.map((v) => (
        <Node
          key={spell(v.pick)}
          name={v.name}
          ticked={picks.includes(spell(v.pick))}
          n={v.count}
          depth={0}
          onTick={() => toggle(spell(v.pick))}
        />
      ))}
    </>
  );
}

/** The time ladder: the years things were captured in, each with its images. */
function Time({ values, picks }: { values: LadderValue[]; picks: string[] }) {
  return (
    <>
      {values
        .filter((v) => v.pick.kind === "year")
        .map((v) => {
          const spelled = spell(v.pick);
          return (
            <Node
              key={spelled}
              name={v.name}
              ticked={picks.includes(spelled)}
              n={v.count}
              depth={0}
              onTick={() =>
                turn(
                  picks.includes(spelled)
                    ? picks.filter((p) => p !== spelled)
                    : [...picks, spelled],
                )
              }
            />
          );
        })}
    </>
  );
}

/** Save what is in view under a name. */
function SaveView({ picks, onClose }: { picks: string[]; onClose: () => void }) {
  const [name, setName] = useState("");
  const [refused, setRefused] = useState<string | null>(null);
  const save = () =>
    post<SavedView>(ROUTES.postSavedViews, { name: name.trim(), picks: picks.map(unspell) }).then(
      () => {
        useWindow.setState(({ viewsSaved }) => ({ viewsSaved: viewsSaved + 1 }));
        onClose();
      },
      (error: unknown) => setRefused(tell(error)),
    );
  return (
    <Form
      title="Save view"
      main="Save"
      onMain={() => void save()}
      why={name.trim() ? null : "Name it first"}
      onClose={onClose}
    >
      <Text name="Name" value={name} onText={setName} />
      {refused && <p className="note-in warn">{refused}</p>}
    </Form>
  );
}

/** Why Save view cannot act: there is nothing picked to keep. */
const NOTHING_PICKED = "Nothing is selected";

/** Save view and Clear view, as the panel's head and the view line hold them. */
export function ViewCommands({ look }: { look: "small" | "icon" }) {
  const picks = useWindow((s) => s.here.picks);
  const [saving, setSaving] = useState(false);
  return (
    <>
      {look === "small" && (
        <Command
          name="Save view"
          look="small"
          why={picks.length ? null : NOTHING_PICKED}
          run={() => setSaving(true)}
        />
      )}
      <Command
        name="Clear view"
        look={look}
        why={picks.length ? null : NOTHING_PICKED}
        run={() => turn([])}
      />
      {saving && <SaveView picks={picks} onClose={() => setSaving(false)} />}
    </>
  );
}

/** The view line: what is in view as one sentence, which opens and collapses the panel. */
export function ViewLine() {
  const picks = useWindow((s) => s.here.picks);
  const open = useWindow((s) => s.panelOpen);
  const values = useLadders(picks) ?? [];
  const said = sayView(picks, values);
  return (
    <span className="view-line" data-view-line>
      <button
        type="button"
        className="name view-words"
        aria-label={`View: ${said}`}
        data-tip={said}
        aria-expanded={open}
        onClick={() => togglePanel()}
      >
        <span className="words">{said}</span>
        <ChevronDown className="i" />
      </button>
      <ViewCommands look="icon" />
    </span>
  );
}

/** The heading of each ladder, and what its counts count where its name does not say. */
const HEADS = {
  place: [OWN.place, OWN.ofPlants],
  plants: [OWN.plants, null],
  time: [OWN.time, OWN.ofImages],
} as const;

/** The panel of the three ladders at the left of the page, with its own collapse. */
export function LadderPanel({ home }: { home: string }) {
  const open = useWindow((s) => s.panelOpen);
  const picks = useWindow((s) => s.here.picks);
  const [find, setFind] = useState("");
  const values = useLadders(picks, find.trim());
  if (!open) return null;
  const ladder = (at: keyof typeof HEADS, body: ReactNode) => (
    <section key={at} className="view-col" data-ladder={at}>
      <h3>
        {HEADS[at][0]}
        {HEADS[at][1] && <span className="unit">{HEADS[at][1]}</span>}
      </h3>
      <div className="view-tree">{body}</div>
    </section>
  );
  return (
    <aside className="ladder-panel" aria-label="View" data-ladder-panel>
      <div className="ladder-head">
        <ViewCommands look="small" />
        <span className="grow" />
        <button
          type="button"
          className="cmd icon"
          aria-label="Collapse the view"
          data-tip="Collapse"
          onClick={() => togglePanel(false)}
        >
          <ChevronUp className="i" />
        </button>
      </div>
      {values && (
        <section className="ladders">
          {ladder("place", <Place values={values} picks={picks} home={home} />)}
          {ladder("plants", <Plants values={values} picks={picks} find={find} onFind={setFind} />)}
          {ladder("time", <Time values={values} picks={picks} />)}
        </section>
      )}
    </aside>
  );
}
