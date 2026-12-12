import { useEffect, useRef } from "react";

import { COMMANDS, type CommandId, shown } from "../commands/registry";
import { shortDate } from "../content/types";
import { setOf } from "../links";
import { items, openLabels, waitingIn } from "../select";
import {
  type Filter,
  photoOf,
  setFlag,
  setInHand,
  shapeOf,
  type State,
  useStore,
  ZOOMS,
  zoomTo,
} from "../store";
import { makerOf, valueName } from "../things";
import { CommandButton } from "../ui/CommandButton";
import { Menu, MenuItem } from "../ui/Menu";
import { OpenQuestion } from "./OpenQuestion";

const { setState: set } = useStore;

/** The filter as one string, for a list of choices. */
const spelled = (f: Filter) => ("of" in f ? `${f.by}:${f.of}` : f.by);

function unspelled(text: string): Filter {
  const [by, of] = text.split(/:(.*)/s);
  return (of === undefined ? { by } : { by, of }) as Filter;
}

/** The choices that narrow the step, from what is on the photo. */
function useFilters(): { key: string; name: string }[] {
  const photo = useStore(photoOf);
  const listed = useStore((s) => items(s, true).length);
  if (!photo || !listed) return [];
  const s = useStore.getState();
  const all = items(s, true);
  const values = [...new Set(all.map((x) => x.value ?? ""))].sort();
  const makers = [...new Set(all.map((x) => makerOf(s.content, x)))];
  return [
    { key: "all", name: "Every item" },
    { key: "undecided", name: "Undecided" },
    { key: "flagged", name: "Flagged" },
    ...values.map((v) => ({ key: `value:${v}`, name: valueName(s.content, v) ?? "No value" })),
    ...makers.map((m) => ({ key: `maker:${m}`, name: `By ${m}` })),
  ];
}

const DECIDE: CommandId[] = ["flag", "acceptAll", "accept", "edit", "reject"];

const onDay = (s: State, set: string) => shortDate(setOf(s.content, set)?.made.on ?? "");

/** What Accept all would act on, as words. */
function inHandName(s: State): { count: number; name: string } {
  const set = setInHand(s);
  const photo = photoOf(s);
  if (set === undefined || !photo) return { count: 0, name: "" };
  if (set === null)
    return { count: openLabels(photo, s.content.person), name: "labels not ruled on" };
  const kind = setOf(s.content, set)?.kind;
  return { count: waitingIn(photo, set).length, name: `${kind} of ${onDay(s, set)}` };
}

/** The review strip at the foot of the canvas: which item is in hand, what narrows the step, and
 *  the five rulings as one group in the middle. */
export function Strip() {
  const s = useStore();
  const all = items(s, true);
  const number = all.findIndex((x) => x.id === s.selected) + 1;
  const filters = useFilters();
  const ruling = inHandName(s);
  const flags = shown(["previousFlag", "nextFlag"], s);
  if (!s.photoId || !all.length) return null;
  return (
    <div className="strip" role="toolbar" aria-label="Review">
      <div className="strip-side">
        <CommandButton id="previousItem" look="icon" />
        <span className="strip-item" aria-live="polite">
          {number ? `Item ${number} of ${all.length}` : `${all.length} items`}
        </span>
        <CommandButton id="nextItem" look="icon" />
        {flags.map((id) => (
          <CommandButton key={id} id={id} look="icon" />
        ))}
      </div>
      <div className="strip-middle">
        {s.flagging ? (
          <FlagNote />
        ) : (
          DECIDE.map((id) =>
            id === "acceptAll" ? (
              <span key={id} className="flex items-center">
                <CommandButton
                  id={id}
                  look="small"
                  more={ruling.count ? String(ruling.count) : undefined}
                  under={ruling.name || undefined}
                />
                <OpenQuestion id="accept-all" />
              </span>
            ) : (
              <CommandButton key={id} id={id} look="small" />
            ),
          )
        )}
      </div>
      <label className="strip-side strip-right">
        Filter
        <select
          className="field field-small"
          value={spelled(s.filter)}
          onChange={(e) => set({ filter: unspelled(e.target.value) })}
        >
          {filters.map((f) => (
            <option key={f.key} value={f.key}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** A note for the flag, taken in the strip itself: Enter keeps it, with or without words. */
function FlagNote() {
  const input = useRef<HTMLInputElement>(null);
  const was = useStore((s) => shapeOf(s, s.selected)?.flag ?? "");
  useEffect(() => input.current?.focus(), []);
  const { icon: Icon } = COMMANDS.flag;
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        setFlag(input.current?.value ?? "");
      }}
    >
      <Icon className="cmd-icon" aria-hidden />
      <input
        ref={input}
        className="field w-56"
        aria-label="Note on the flag"
        placeholder="What to look at again, or nothing"
        defaultValue={was}
        onKeyDown={(e) => e.key === "Escape" && set({ flagging: false })}
      />
      <button type="submit" className="push">
        Flag
      </button>
      {shown(["unflag"], useStore.getState()).map((id) => (
        <CommandButton key={id} id={id} look="icon" />
      ))}
    </form>
  );
}

/** The zoom, the pointer's place, the photo's place in the project and whether it is saved. */
export function Foot() {
  const zoom = useStore((s) => Math.round(s.view.k * 100));
  const at = useStore((s) =>
    s.pointer ? `${Math.round(s.pointer.x)}, ${Math.round(s.pointer.y)} px` : "",
  );
  const saving = useStore((s) => s.saving);
  const photos = useStore((s) => s.content.photos);
  const photoId = useStore((s) => s.photoId);
  const step = useStore((s) => shown(["previousPhoto", "nextPhoto"], s).join(" "));
  const place = photos.findIndex((p) => p.id === photoId) + 1;
  if (!photoId) return null;
  return (
    <div className="foot" role="toolbar" aria-label="View">
      <Menu
        label={`Zoom, ${zoom}%`}
        tip="Zoom"
        about="The wheel zooms where the pointer is."
        className="field field-small field-menu w-16"
        face={`${zoom}%`}
      >
        {(close) =>
          ZOOMS.map((k) => (
            <MenuItem
              key={k}
              name={`${k * 100}%`}
              checked={zoom === Math.round(k * 100)}
              onPick={() => {
                zoomTo(k);
                close();
              }}
            />
          ))
        }
      </Menu>
      <CommandButton id="fitHeight" look="icon" />
      <CommandButton id="fitWidth" look="icon" />
      <span className="rule" />
      <span className="foot-place">{at}</span>
      <span className="grow" />
      {step && (
        <>
          <CommandButton id="previousPhoto" look="icon" />
          <span className="whitespace-nowrap">
            Photo {place} of {photos.length}
          </span>
          <CommandButton id="nextPhoto" look="icon" />
          <span className="rule" />
        </>
      )}
      <CommandButton id="finished" look="small" />
      <span className="rule" />
      <span className="foot-saved" role="status">
        {saving ? "Saving" : "Saved"}
      </span>
    </div>
  );
}
