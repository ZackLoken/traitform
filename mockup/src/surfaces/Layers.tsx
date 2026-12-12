import { ChevronDown, ChevronRight, Ellipsis } from "lucide-react";
import { type ReactNode, useState } from "react";

import { COMMANDS } from "../commands/registry";
import { type Ref, ref, shortDate, type ShapeSet } from "../content/types";
import { nameOf } from "../links";
import { openThing } from "../open";
import { labelLayer, labelsOn, listedSets, waitingIn } from "../select";
import { bringIn, PALETTE, photoOf, setColor, toggleLayer, useStore, VALUE_COLORS } from "../store";
import { setBy } from "../things";
import { CommandButton, CommandItem } from "../ui/CommandButton";
import { Menu, MenuItem } from "../ui/Menu";
import { setLetters } from "./drawShapes";

interface RowProps {
  depth: number;
  name: string;
  /** The thing the row is named for, which a click on the name opens. */
  of?: Ref;
  /** What follows the name in the quieter tone, such as a date. */
  about?: string;
  layer: string;
  count: number | string;
  swatch?: ReactNode;
  menu?: ReactNode;
  children?: ReactNode;
}

/** One layer: a check box that shows or hides it, its swatch, its name and its count. */
function Row({ depth, name, of, about, layer, count, swatch, menu, children }: RowProps) {
  const [open, setOpen] = useState(true);
  const off = useStore((s) => !!s.off[layer]);
  const Arrow = open ? ChevronDown : ChevronRight;
  return (
    <li>
      <div className="row" style={{ paddingLeft: 4 + depth * 15 }}>
        {children ? (
          <button
            type="button"
            className="twist"
            aria-label={`${open ? "Fold" : "Unfold"} ${name}`}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Arrow aria-hidden />
          </button>
        ) : (
          <span className="twist" />
        )}
        <input
          type="checkbox"
          aria-label={about ? `${name}, ${about}` : name}
          checked={!off}
          onChange={() => toggleLayer(layer)}
        />
        {swatch}
        {of ? (
          <button type="button" className="row-name name-plain" onClick={() => openThing(of)}>
            {name}
          </button>
        ) : (
          <span className={`row-name ${depth === 0 ? "font-semibold" : ""}`}>{name}</span>
        )}
        {about && <span className="row-about">{about}</span>}
        <span className="grow" />
        {menu}
        <span className="row-count">{count}</span>
      </div>
      {children && open && <ul>{children}</ul>}
    </li>
  );
}

/** A value's color, which a click changes in a picker beside it. */
function Swatch({ id, name }: { id: string; name: string }) {
  const color = useStore((s) => s.colors[id]);
  return (
    <Menu
      label={`Color of ${name}`}
      tip={`Color of ${name}`}
      about="Pick another color."
      dialog
      className="swatch-button"
      face={<span className="swatch" style={{ background: color }} />}
    >
      {(close) => (
        <div className="picker">
          {[...new Set([...VALUE_COLORS, ...PALETTE])].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={c === color}
              className="picker-color"
              style={{ background: c }}
              onClick={() => {
                setColor(id, c);
                close();
              }}
            />
          ))}
          <label className="picker-own">
            Another
            <input type="color" value={color} onChange={(e) => setColor(id, e.target.value)} />
          </label>
        </div>
      )}
    </Menu>
  );
}

/** How a set's shapes are drawn: dashed for what is offered, a plain line for what a model found. */
function LineKey({ set, letter }: { set: ShapeSet; letter?: string }) {
  return (
    <span className={`line-key ${set.kind === "proposals" ? "line-key-dashed" : ""}`}>
      {letter}
    </span>
  );
}

function SetRow({ set }: { set: ShapeSet }) {
  const photo = useStore(photoOf);
  const letter = useStore((s) => setLetters(s)[set.id]);
  const name = useStore((s) => nameOf(s.content, ref("set", set.id)));
  const by = useStore((s) => setBy(s.content, set));
  const waits = photo ? waitingIn(photo, set.id).length : 0;
  return (
    <Row
      depth={1}
      name={by}
      of={ref("set", set.id)}
      about={set.confidence ? `at ${set.confidence}` : shortDate(set.made.on)}
      layer={set.id}
      count={photo && !set.photos.includes(photo.id) ? "none here" : waits}
      swatch={<LineKey set={set} letter={letter} />}
      menu={
        <span className="row-tools">
          <CommandButton id="takeOut" look="icon" on={set.id} of={name} />
          <Menu
            label={`Commands for ${name}`}
            className="row-menu"
            right
            face={<Ellipsis aria-hidden />}
          >
            {(close) => (
              <>
                {set.kind === "proposals" && (
                  <CommandItem id="withdraw" on={set.id} close={close} />
                )}
                <CommandItem id="exportData" on={set.id} close={close} />
              </>
            )}
          </Menu>
        </span>
      }
    />
  );
}

/** Every set on this photo's date that is not listed, to bring one in. */
function AddLayer() {
  const photo = useStore(photoOf);
  const listed = useStore(listedKeys);
  const c = useStore((s) => s.content);
  const { name, icon: Icon, about } = COMMANDS.addLayer;
  const rest = c.sets.filter((x) => photo && !listed.split(" ").includes(x.id) && x.photos.length);
  return (
    <Menu
      label={name}
      tip={name}
      about={about}
      right
      className="cmd cmd-small"
      face={
        <>
          <Icon className="cmd-icon" aria-hidden />
          {name}
        </>
      }
    >
      {(close) =>
        rest.length ? (
          rest.map((x) => (
            <MenuItem
              key={x.id}
              name={nameOf(c, ref("set", x.id))}
              icon={<LineKey set={x} />}
              why={
                photo && !x.photos.includes(photo.id) && x.kind === "proposals"
                  ? "It holds nothing on this date"
                  : null
              }
              onPick={() => {
                bringIn(x.id);
                close();
              }}
            />
          ))
        ) : (
          <MenuItem name="Every set is here" onPick={close} />
        )
      }
    </Menu>
  );
}

const listedKeys = (s: Parameters<typeof listedSets>[0]) =>
  listedSets(s)
    .map((x) => x.id)
    .join(" ");

/** The layers of the photo in view, which are also the key to its colors and lines. */
export function Layers() {
  const photo = useStore(photoOf);
  const subjects = useStore((s) => s.content.subjects);
  const listed = useStore(listedKeys).split(" ");
  const sets = useStore((s) => s.content.sets).filter((x) => listed.includes(x.id));
  if (!photo)
    return <p className="pane-line">Pick a photo in the project tree to see its layers.</p>;
  const labels = labelsOn(photo);
  return (
    <>
      <div className="pane-bar">
        <span className="pane-bar-name">{photo.name}</span>
        <span className="grow" />
        <AddLayer />
      </div>
      <ul className="rows" aria-label="Layers of this photo">
        <Row depth={0} name="Labels" layer="labels" count={labels.length}>
          {subjects.map((n) => {
            const of = labels.filter((x) => x.subject === n.id);
            const plain = of.filter((x) => x.value === null).length;
            if (!n.values.length)
              return (
                <Row
                  key={n.id}
                  depth={1}
                  name={n.name}
                  of={ref("subject", n.id)}
                  layer={n.id}
                  count={of.length}
                  swatch={<Swatch id={labelLayer(n.id, null)} name={n.name} />}
                />
              );
            return (
              <Row
                key={n.id}
                depth={1}
                name={n.name}
                of={ref("subject", n.id)}
                layer={n.id}
                count={of.length}
              >
                {n.values.map((v) => (
                  <Row
                    key={v.id}
                    depth={2}
                    name={v.name}
                    of={ref("value", v.id)}
                    layer={labelLayer(n.id, v.id)}
                    count={of.filter((x) => x.value === v.id).length}
                    swatch={<Swatch id={labelLayer(n.id, v.id)} name={v.name} />}
                  />
                ))}
                {plain > 0 && (
                  <Row
                    depth={2}
                    name="No value"
                    layer={labelLayer(n.id, null)}
                    count={plain}
                    swatch={<Swatch id={labelLayer(n.id, null)} name="No value" />}
                  />
                )}
              </Row>
            );
          })}
        </Row>
        {(["proposals", "predictions"] as const).map((kind) => {
          const of = sets.filter((x) => x.kind === kind);
          const waits = of.reduce((n, x) => n + waitingIn(photo, x.id).length, 0);
          return (
            of.length > 0 && (
              <Row
                key={kind}
                depth={0}
                name={kind === "proposals" ? "Proposals" : "Predictions"}
                layer={kind}
                count={waits}
              >
                {of.map((x) => (
                  <SetRow key={x.id} set={x} />
                ))}
              </Row>
            )
          );
        })}
      </ul>
    </>
  );
}
