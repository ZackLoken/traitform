import { ChevronDown, Ellipsis } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { COMMANDS, type CommandId, shown } from "../../commands/registry";
import { isLabel, ref } from "../../content/types";
import { notices } from "../../happened";
import { kindWord } from "../../links";
import { setValue, shapeOf, type State, useStore } from "../../store";
import { CommandButton, CommandItem } from "../../ui/CommandButton";
import { Menu } from "../../ui/Menu";
import { useWin } from "../../window";
import { type Extra, type Group, RIBBON, SELECTION_GROUPS } from "./placement";

const PROJECT_MENU: CommandId[] = [
  "rename",
  "changeSite",
  "removeProject",
  "openProject",
  "newProject",
  "fromFile",
];

/** What the selected shape is called, on the tab that comes with it. */
function selectionName(s: State): string | null {
  const x = shapeOf(s, s.selected);
  if (!x) return null;
  if (isLabel(x)) return x.polygon ? "Polygon" : "Box";
  return kindWord(s.content, ref("shape", x.id));
}

/** The top of layout A: the logo's plate, the project and the person, the tabs, and one row of
 *  the commands of the tab in use. */
export function Ribbon() {
  const [tab, setTab] = useState("label");
  const project = useStore((s) => s.content.about.name);
  const person = useStore((s) => s.content.person);
  const selection = useStore(selectionName);
  const now = tab === "selection" && !selection ? "label" : tab;
  const groups =
    now === "selection" ? SELECTION_GROUPS : (RIBBON.find((t) => t.id === now)?.groups ?? []);

  useEffect(() => {
    if (tab === "selection" && !selection) setTab("label");
  }, [tab, selection]);

  const tabButton = (id: string, name: string) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={now === id}
      className="tab"
      onClick={() => setTab(id)}
    >
      <span>{name}</span>
    </button>
  );
  return (
    <header>
      <div className="top">
        <div className="plate">
          <img src="/assets/WHITE_SI_logo_SIDESTACKED.png" alt="Savanna Institute" />
        </div>
        <div className="grow">
          <div className="title-row">
            <Menu
              label={`Commands for ${project}`}
              className="project-name"
              face={
                <>
                  {project}
                  <ChevronDown aria-hidden />
                </>
              }
            >
              {(close) => PROJECT_MENU.map((id) => <CommandItem key={id} id={id} close={close} />)}
            </Menu>
            <CommandButton id="back" look="icon" />
            <span className="grow" />
            <span className="person">{person}</span>
            <CommonButton id="agent" />
            <CommonButton id="notifications" />
            <CommonButton id="help" />
          </div>
          <div className="tabs" role="tablist" aria-label="Commands">
            {RIBBON.map((t) => tabButton(t.id, t.name))}
            {selection && <div className="tabs-selection">{tabButton("selection", selection)}</div>}
          </div>
        </div>
      </div>
      <Commands key={now} groups={groups} />
    </header>
  );
}

/** One of the three panes every layout has, with a count of what is new in it. */
function CommonButton({ id }: { id: "agent" | "notifications" | "help" }) {
  const open = useWin((w) => w.open.includes(id));
  const s = useStore();
  const unseen =
    id === "notifications" ? notices(s.content).filter((e) => !s.seen.includes(e.id)) : [];
  const fresh = unseen.length;
  const wrong = unseen.some((e) => e.kind === "error");
  const { name, icon: Icon, about, run } = COMMANDS[id];
  return (
    <button
      type="button"
      className="common"
      aria-pressed={open}
      aria-label={fresh ? `${name}, ${fresh} new${wrong ? ", something is wrong" : ""}` : name}
      data-tip={name}
      data-about={about}
      onClick={() => run()}
    >
      <Icon aria-hidden />
      {name}
      {fresh > 0 && <span className="fresh">{wrong ? `${fresh} !` : fresh}</span>}
    </button>
  );
}

/** The groups of one tab in one row. Those that do not fit fold into More, the last first. */
function Commands({ groups }: { groups: Group[] }) {
  const row = useRef<HTMLDivElement>(null);
  const s = useStore();
  const present = groups
    .map((g) => ({ ...g, large: shown(g.large ?? [], s), small: shown(g.small ?? [], s) }))
    .filter((g) => g.large.length || g.small.length || g.extra);
  const key = present.map((g) => `${g.name}${g.large.length}${g.small.length}`).join();
  const [width, setWidth] = useState(0);
  const [fits, setFits] = useState({ key: "", width: 0, count: 0 });

  useLayoutEffect(() => {
    if (!row.current) return;
    const size = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    size.observe(row.current);
    return () => size.disconnect();
  }, []);

  const measured = fits.key === key && fits.width === width;
  useLayoutEffect(() => {
    if (measured || !row.current || !width) return;
    const each = [...row.current.querySelectorAll<HTMLElement>(".group")].map((g) => g.offsetWidth);
    const total = each.reduce((a, b) => a + b, 0);
    let count = each.length;
    if (total > width) {
      const room = width - MORE;
      let used = 0;
      count = each.findIndex((w) => (used += w) > room);
    }
    setFits({ key, width, count });
  }, [measured, key, width]);

  const count = measured ? fits.count : present.length;
  const folded = present.slice(count);
  return (
    <div ref={row} className="ribbon" role="toolbar" aria-label="Commands of this tab">
      {present.slice(0, count).map((g) => (
        <div key={g.name} className="group" role="group" aria-label={g.name}>
          <div className="group-body">
            {g.extra && <ExtraView extra={g.extra} />}
            {g.large.map((id) => (
              <CommandButton key={id} id={id} look="large" />
            ))}
            {g.small.length > 0 && (
              <div className="group-small">
                {g.small.map((id) => (
                  <CommandButton key={id} id={id} look="small" />
                ))}
              </div>
            )}
          </div>
          <div className="group-name">{g.name}</div>
        </div>
      ))}
      {folded.length > 0 && (
        <Menu
          label="More"
          tip="More"
          about="The commands that do not fit in this row."
          right
          className="cmd cmd-large"
          face={
            <>
              <Ellipsis className="cmd-icon" aria-hidden />
              <span className="cmd-name">More</span>
            </>
          }
        >
          {(close) =>
            folded.map((g) => (
              <div key={g.name} role="group" aria-label={g.name}>
                <p className="menu-head">{g.name}</p>
                {g.extra && <ExtraView extra={g.extra} />}
                {[...g.large, ...g.small].map((id) => (
                  <CommandItem key={id} id={id} close={close} />
                ))}
              </div>
            ))
          }
        </Menu>
      )}
    </div>
  );
}

/** The room More takes at the end of the row, its own width with its margins. */
const MORE = 60;

function ExtraView({ extra }: { extra: Extra }) {
  const s = useStore();
  const { subjects } = s.content;
  const shape = shapeOf(s, s.selected);
  if (extra === "next") {
    const { subject, value } = s.next;
    const tool = s.tool === "box" || s.tool === "polygon" || s.tool === "point" ? s.tool : null;
    const values = subjects.find((x) => x.id === subject)?.values ?? [];
    return (
      <div className="group-fields">
        <label htmlFor="next-subject">Subject</label>
        <select
          id="next-subject"
          className="field field-small"
          value={subject}
          onChange={(e) => {
            const to = subjects.find((x) => x.id === e.target.value);
            if (!to) return;
            const keep = tool === null || to.shapes.includes(tool);
            useStore.setState({
              next: { subject: to.id, value: to.values[0]?.id ?? null },
              tool: keep ? s.tool : to.shapes[0],
            });
          }}
        >
          {subjects.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        {values.length > 0 && (
          <>
            <label htmlFor="next-value">Value</label>
            <select
              id="next-value"
              className="field field-small"
              value={value ?? ""}
              onChange={(e) => useStore.setState({ next: { subject, value: e.target.value } })}
            >
              {values.map((v, i) => (
                <option key={v.id} value={v.id}>{`${i + 1}  ${v.name}`}</option>
              ))}
            </select>
          </>
        )}
      </div>
    );
  }
  if (!shape) return null;
  const subject = subjects.find((x) => x.id === shape.subject);
  return (
    <div className="group-fields">
      <span>Subject</span>
      <span>{subject?.name}</span>
      {subject && subject.values.length > 0 && (
        <>
          <label htmlFor="shape-value">Value</label>
          <select
            id="shape-value"
            className="field field-small"
            value={shape.value ?? ""}
            onChange={(e) => setValue(e.target.value)}
          >
            <option value="" disabled>
              No value
            </option>
            {subject.values.map((v, i) => (
              <option key={v.id} value={v.id}>{`${i + 1}  ${v.name}`}</option>
            ))}
          </select>
        </>
      )}
    </div>
  );
}
