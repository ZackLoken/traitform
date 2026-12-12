import {
  type Action,
  Actions,
  type ITabRenderValues,
  Layout,
  type ILayoutApi,
  type TabNode,
} from "flexlayout-react";
import { ChevronDown, FileText, Image, Play, Table2, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { ref } from "../../content/types";
import { look, photoOf, useStore } from "../../store";
import { Details } from "../../surfaces/Details";
import { DocView, Every } from "../../surfaces/Docs";
import { Form } from "../../surfaces/Form";
import { Layers } from "../../surfaces/Layers";
import { AgentPane, HelpPane, NotificationsPane } from "../../surfaces/Panes";
import { Tree } from "../../surfaces/Tree";
import { Menu, MenuItem } from "../../ui/Menu";
import { type Doc, PANE_NAMES, type PaneId, useWin } from "../../window";
import { DockA } from "./dock";
import { Ribbon } from "./Ribbon";

const PANES: Record<PaneId, () => ReactNode> = {
  layers: () => <Layers />,
  project: () => <Tree />,
  details: () => <Details />,
  agent: () => <AgentPane />,
  notifications: () => <NotificationsPane />,
  help: () => <HelpPane />,
  form: () => <Form />,
};

const DOC_ICONS: Record<Doc["kind"], typeof Image> = {
  photo: Image,
  run: Play,
  facts: Table2,
  file: FileText,
  all: Table2,
  links: Table2,
  history: Table2,
};

/** Layout A, after ArcGIS Pro: the ribbon, the layers on the left, what is open in the middle
 *  with tables under it, and the project tree, the forms and the common panes on the right. */
export function ShellA() {
  const [dock] = useState(() => new DockA());
  const layout = useRef<ILayoutApi>(null);
  const work = useRef<HTMLDivElement>(null);
  const photo = useStore((s) => photoOf(s)?.name);
  useWin((w) => w.open);

  useEffect(() => {
    useWin.setState({ frame: dock });
    const el = work.current;
    if (!el) return;
    const size = new ResizeObserver(([e]) => dock.resize(e.contentRect.width));
    size.observe(el);
    dock.report();
    return () => size.disconnect();
  }, [dock]);

  useEffect(() => {
    if (photo && dock.model.getNodeById("doc/photo"))
      dock.openDoc("photo", photo, { kind: "photo" });
  }, [dock, photo]);

  const factory = (node: TabNode) => {
    if (node.getComponent() === "doc")
      return <DocView name={node.getName()} doc={node.getConfig() as Doc} />;
    const id = node.getId() as PaneId;
    return (
      <section className="pane" aria-label={node.getName()}>
        <div
          className="pane-head"
          draggable
          role="none"
          onDragStart={(e) => layout.current?.moveTabWithDragAndDrop(e.nativeEvent, node)}
        >
          <h2>{node.getName()}</h2>
          <span className="grow" />
          <Menu
            label={`Place ${node.getName()}`}
            tip="Place this pane"
            className="pane-button"
            right
            face={<ChevronDown aria-hidden />}
          >
            {(close) =>
              (
                [
                  ["left", "Dock on the left"],
                  ["right", "Dock on the right"],
                  ["under", "Dock under the photo"],
                ] as const
              ).map(([to, name]) => (
                <MenuItem
                  key={to}
                  name={name}
                  onPick={() => {
                    close();
                    dock.move(id, to);
                  }}
                />
              ))
            }
          </Menu>
          <button
            type="button"
            className="pane-button"
            aria-label={`Close ${node.getName()}`}
            data-tip="Close"
            onClick={() => dock.closePane(id)}
          >
            <X aria-hidden />
          </button>
        </div>
        <div className="pane-body">{PANES[id]()}</div>
      </section>
    );
  };

  /** Turn Details to what a tab in the middle shows, once a person picks the tab. */
  const follow = (action: Action) => {
    if (dock.acting || action.type !== Actions.SELECT_TAB) return;
    const node = dock.model.getNodeById(action.data.tabNode as string) as TabNode | undefined;
    if (node?.getComponent() !== "doc") return;
    const doc = node.getConfig() as Doc;
    const { selected, photoId } = useStore.getState();
    if (doc.kind === "run") look(ref("run", doc.run));
    else if (doc.kind === "photo")
      look(selected ? ref("shape", selected) : ref("photo", photoId ?? ""));
  };

  const onRenderTab = (node: TabNode, values: ITabRenderValues) => {
    if (node.getComponent() !== "doc") return;
    const Icon = DOC_ICONS[(node.getConfig() as Doc).kind];
    values.leading = <Icon className="doc-icon" aria-hidden />;
  };

  return (
    <div className="window">
      <Ribbon />
      <div className="work">
        <Edge dock={dock} side="left" />
        <div ref={work} className="dock">
          <Layout
            ref={layout}
            model={dock.model}
            factory={factory}
            icons={{ close: <X className="doc-close" aria-hidden /> }}
            onRenderTab={onRenderTab}
            onTabSetPlaceHolder={() => <Every kind="photo" name="Photos" />}
            onModelChange={(_, action) => {
              dock.changed(action);
              follow(action);
            }}
          />
        </div>
        <Edge dock={dock} side="right" />
      </div>
    </div>
  );
}

/** A closed pane as a strip on the edge it stood at, which opens it again. */
function Edge({ dock, side }: { dock: DockA; side: "left" | "right" }) {
  const closed = dock.closed(side);
  if (!closed.length) return null;
  return (
    <div className="edge">
      {closed.map((id) => (
        <button key={id} type="button" onClick={() => dock.openPane(id)}>
          {PANE_NAMES[id as Exclude<PaneId, "form">]}
        </button>
      ))}
    </div>
  );
}
