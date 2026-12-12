import {
  Box,
  Calendar,
  ChartSpline,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleDot,
  Ellipsis,
  File,
  Folder,
  HeartPulse,
  History,
  Image,
  Info,
  type LucideIcon,
  Package,
  Play,
  Ruler,
  Shapes,
  Sparkles,
  Sprout,
  Tags,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";

import { type CommandId, shown } from "../commands/registry";
import { type Kind, type Ref, ref } from "../content/types";
import { health, history } from "../happened";
import { aboutOf, kindWord, nameOf } from "../links";
import { openThing } from "../open";
import { photoState, type PhotoState } from "../select";
import { lookedAt, type State, useStore } from "../store";
import { everyOf } from "../tables";
import { CommandItem } from "../ui/CommandButton";
import { Menu } from "../ui/Menu";
import { type Doc, frame } from "../window";

interface Node {
  id: string;
  /** The thing the row stands for, whose name, state and commands it shows. */
  of?: Ref;
  name: string;
  icon: LucideIcon;
  /** Said after the name in the quieter tone. */
  about?: string;
  count?: number;
  state?: PhotoState;
  bad?: boolean;
  children?: Node[];
  open?: () => void;
  commands?: CommandId[];
}

const STATE_ICONS: Record<PhotoState, LucideIcon> = {
  Finished: CircleCheck,
  Started: CircleDot,
  "Not started": Circle,
};

const table = (name: string, doc: Doc) => () => frame().openDoc(name, name, doc);

function nodes(s: State): Node[] {
  const c = s.content;
  const row = (of: Ref, icon: LucideIcon, more: Partial<Node> = {}): Node => ({
    id: `${of.kind}/${of.id}`,
    of,
    name: nameOf(c, of),
    about: aboutOf(c, of),
    icon,
    open: () => openThing(of),
    ...more,
  });
  /** A group of the tree that holds every thing of a kind. */
  const group = (
    kind: Kind,
    icon: LucideIcon,
    each: (of: Ref) => Partial<Node> = () => ({}),
    commands: CommandId[] = [],
  ): Node => {
    const all = everyOf(c, kind);
    return {
      id: kind,
      name: kindWord(c, ref(kind, ""), true),
      icon,
      count: all.length,
      commands,
      children: all.map((of) => row(of, icon, each(of))),
    };
  };
  const photosOn = (d: string) => c.photos.filter((p) => p.date === d);
  const wrong = health(c);
  const runs = c.runs.filter((r) => !r.cleared);
  return [
    group("subject", Shapes, () => ({ icon: Box }), ["addSubject"]),
    group("trait", Ruler, () => ({ commands: ["confirm"] })),
    group(
      "date",
      Calendar,
      ({ id: d }) => {
        const photos = photosOn(d);
        const sets = c.sets.filter((x) => photos.some((p) => x.photos.includes(p.id)));
        return {
          count: photos.length,
          commands: ["find", "newRun", "runModel", "nextToLabel", "addLabels", "exportData"],
          children: [
            ...photos.map((p) =>
              row(ref("photo", p.id), Image, {
                about: undefined,
                state: photoState(p),
                commands: ["removeLabels"],
              }),
            ),
            {
              id: `sets/${d}`,
              name: "Sets",
              icon: Sparkles,
              count: sets.length,
              children: sets.map((x) =>
                row(ref("set", x.id), x.kind === "proposals" ? Sparkles : Package, {
                  id: `set/${d}/${x.id}`,
                  about: x.kind === "proposals" ? "proposals" : `predictions at ${x.confidence}`,
                  open: () => {
                    const here = photos.some((p) => p.id === s.photoId);
                    const on = photos.find((p) => x.photos.includes(p.id));
                    if (!here && on) openThing(ref("photo", on.id));
                    openThing(ref("set", x.id));
                  },
                  commands: ["exportData"],
                }),
              ),
            },
          ],
        };
      },
      ["addPhotos", "addLabels"],
    ),
    {
      ...group("shape", Tags, undefined, ["addLabels", "exportData"]),
      children: undefined,
      open: table("Labels", { kind: "all", thing: "shape" }),
    },
    {
      ...group("plant", Sprout, undefined, ["addPlants"]),
      children: undefined,
      name: "Plants",
      open: table("Plants", { kind: "all", thing: "plant" }),
    },
    {
      id: "run",
      name: "Runs",
      icon: Play,
      count: runs.length,
      commands: ["newRun", "tune"],
      children: runs.reverse().map((r) =>
        row(ref("run", r.id), Play, {
          bad: r.ended?.how === "failed",
          commands: !r.ended
            ? ["stop"]
            : r.ended.how === "failed"
              ? ["clear"]
              : ["tune", "compare", "misses"],
        }),
      ),
    },
    group(
      "model",
      Package,
      ({ id }) => ({
        commands: c.models.find((m) => m.id === id)?.run
          ? ["runModel", "check", "misses", "compare", "nextToLabel"]
          : ["runModel"],
      }),
      ["addModel"],
    ),
    group("result", ChartSpline, () => ({ commands: ["exportData"] })),
    {
      id: "file",
      name: "Files",
      icon: Folder,
      count: c.files.length,
      children: [
        {
          id: "files/agent",
          name: "TCIP Agent",
          icon: Folder,
          count: c.files.filter((f) => f.folder).length,
          children: c.files.filter((f) => f.folder).map((f) => row(ref("file", f.id), File)),
        },
        ...c.files.filter((f) => !f.folder).map((f) => row(ref("file", f.id), File)),
      ],
    },
    {
      id: "history",
      name: "History",
      icon: History,
      count: history(c).length,
      open: table("History", { kind: "history" }),
    },
    {
      id: "health",
      name: "Health",
      icon: HeartPulse,
      count: wrong.length,
      children: wrong.map(({ of, need }) =>
        row(of, need.bad ? TriangleAlert : Info, {
          id: `health/${of.kind}/${of.id}`,
          about: need.why.map((w) => (typeof w === "string" ? w : nameOf(c, w))).join(""),
          bad: need.bad,
        }),
      ),
    },
  ];
}

interface BranchProps {
  node: Node;
  depth: number;
  /** The rows that stand open before anyone folds them. */
  path: string[];
  current: string;
}

function Branch({ node, depth, path, current }: BranchProps) {
  const isCurrent = node.id === current;
  const onPath = path.includes(node.id);
  const [said, setSaid] = useState<boolean | null>(null);
  const open = said ?? onPath;
  const Arrow = open ? ChevronDown : ChevronRight;
  const Icon = node.icon;
  const State = node.state && STATE_ICONS[node.state];
  const commands = useStore((s) => shown(node.commands ?? [], s).join(" "));
  const toggle = () => setSaid(!open);
  const act = () => {
    if (!node.open) return toggle();
    if (node.children) setSaid(true);
    node.open();
  };
  return (
    <li role="none">
      <div
        role="treeitem"
        tabIndex={0}
        aria-label={[node.name, node.about ?? node.state].filter(Boolean).join(", ")}
        aria-expanded={node.children ? open : undefined}
        aria-selected={isCurrent}
        className={`row row-pick ${isCurrent ? "row-current" : ""}`}
        style={{ paddingLeft: 4 + depth * 15 }}
        onClick={act}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") act();
          else if (e.key === "ArrowRight" && node.children && !open) toggle();
          else if (e.key === "ArrowLeft" && node.children && open) toggle();
          else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            const rows = [...document.querySelectorAll<HTMLElement>("[role=treeitem]")];
            rows[rows.indexOf(e.currentTarget) + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
          } else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {node.children ? (
          <button
            type="button"
            className="twist"
            tabIndex={-1}
            aria-label={`${open ? "Fold" : "Unfold"} ${node.name}`}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            <Arrow aria-hidden />
          </button>
        ) : (
          <span className="twist" />
        )}
        <Icon className={`row-icon ${node.bad ? "row-bad" : ""}`} aria-hidden />
        <span className="row-name">{node.name}</span>
        {node.about && (
          <span
            className="row-about row-cut"
            title={node.id.startsWith("health") ? node.about : undefined}
          >
            {node.about}
          </span>
        )}
        {node.count !== undefined && <span className="row-about">{node.count}</span>}
        <span className="grow" />
        {commands && (
          <span
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            role="none"
          >
            <Menu
              label={`Commands for ${node.name}`}
              className="row-menu"
              right
              face={<Ellipsis aria-hidden />}
            >
              {(close) =>
                commands
                  .split(" ")
                  .map((id) => (
                    <CommandItem key={id} id={id as CommandId} on={node.of?.id} close={close} />
                  ))
              }
            </Menu>
          </span>
        )}
        {State && (
          <State
            className={`row-state row-state-${node.state === "Finished" ? "done" : "open"}`}
            aria-hidden
            data-tip={node.state}
          />
        )}
      </div>
      {node.children && open && (
        <ul role="group">
          {node.children.map((x) => (
            <Branch key={x.id} node={x} depth={depth + 1} path={path} current={current} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Everything the project holds. Dates stand open, and so does the date of the photo in view. The
 *  row marked is that of the thing Details is about, or of the photo its shape is on. */
export function Tree() {
  const s = useStore();
  const date = s.content.photos.find((p) => p.id === s.photoId)?.date;
  const at = lookedAt(s);
  const row = !at || at.kind === "shape" ? ref("photo", s.photoId ?? "") : at;
  const day = row.kind === "set" ? `set/${date}/${row.id}` : `${row.kind}/${row.id}`;
  return (
    <ul role="tree" aria-label="Project" className="rows">
      {nodes(s).map((node) => (
        <Branch key={node.id} node={node} depth={0} path={["date", `date/${date}`]} current={day} />
      ))}
    </ul>
  );
}
