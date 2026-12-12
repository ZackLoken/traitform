import {
  Action,
  Actions,
  DockLocation,
  type IJsonModel,
  type IJsonTabNode,
  Model,
  type Node,
  type RowNode,
  type TabNode,
  TabSetNode,
} from "flexlayout-react";

import { PANE_NAMES, type Doc, type Frame, type PaneId, useWin } from "../../window";

/** The first width of each side of the window, in pixels. The right one is the design sheet's;
 *  the left one holds the longest row of the layers pane. Both provisional. */
const FIRST = { left: 248, right: 400 };
/** The share of the middle's height that a table opened under it takes first; provisional. */
const UNDER = 34;
const MIDDLE = "middle";
const COMMON: PaneId[] = ["agent", "notifications", "help"];
/** The panes that take the column's whole height, so Details stands as a tab while one is open. */
const TALL: PaneId[] = [...COMMON, "form"];
/** The shares of the right column the tree and Details take first; provisional. */
const TREE_AND_DETAILS = [46, 54];
const KEPT = "mockup/a/window";

interface Kept {
  model: IJsonModel;
  widths: Record<string, number>;
  folded: boolean;
}

const pane = (id: PaneId, name: string): IJsonTabNode => ({
  type: "tab",
  id,
  name,
  component: "pane",
  enableClose: false,
});

const FIRST_MODEL: IJsonModel = {
  global: {
    tabEnableRename: false,
    tabSetEnableMaximize: false,
    tabSetMinWidth: 160,
    tabSetMinHeight: 90,
    tabSetEnableTabStrip: false,
    tabSetTabLocation: "bottom",
  },
  borders: [],
  layout: {
    type: "row",
    children: [
      { type: "tabset", weight: 20, children: [pane("layers", PANE_NAMES.layers)] },
      {
        type: "tabset",
        id: MIDDLE,
        weight: 50,
        enableTabStrip: true,
        tabLocation: "top",
        classNameTabStrip: "middle-tabs",
        enableDeleteWhenEmpty: false,
        children: [],
      },
      {
        type: "row",
        weight: 30,
        children: [
          {
            type: "tabset",
            weight: TREE_AND_DETAILS[0],
            children: [pane("project", PANE_NAMES.project)],
          },
          {
            type: "tabset",
            weight: TREE_AND_DETAILS[1],
            children: [pane("details", PANE_NAMES.details)],
          },
        ],
      },
    ],
  },
};

/** The window of layout A: where each pane stands, kept for the next time it is opened. */
export class DockA implements Frame {
  readonly model: Model;
  private widths: Record<string, number>;
  private total = 0;
  /** Whether Details left its place under the tree for a pane that takes the whole height. */
  private folded: boolean;
  /** Where each closed pane stood: the pane it shared a place with, or the side it was on. */
  private stood: Partial<
    Record<PaneId, { with: string[]; side: "left" | "right"; index: number }>
  > = {};

  constructor() {
    const kept = window.localStorage.getItem(KEPT);
    const from = kept ? (JSON.parse(kept) as Kept) : null;
    this.model = Model.fromJson(from?.model ?? FIRST_MODEL);
    this.widths = from?.widths ?? {};
    this.folded = from?.folded ?? false;
    for (const tab of this.tabs())
      if (tab.getComponent() === "doc" || tab.getId() === "form")
        this.act(Actions.deleteTab(tab.getId()));
  }

  openPane = (id: PaneId, name?: string): void => {
    this.place(id, name);
    if (TALL.includes(id)) this.fold();
  };

  private place(id: PaneId, name?: string): void {
    const title = id === "form" ? (name ?? "") : PANE_NAMES[id];
    if (this.model.getNodeById(id)) {
      this.act(Actions.renameTab(id, title));
      this.act(Actions.selectTab(id));
      return;
    }
    const tab = pane(id, title);
    const was = this.stood[id];
    const beside = was?.with.find((x) => this.model.getNodeById(x));
    const below = COMMON.includes(id)
      ? COMMON.findLast((x) => x !== id && this.model.getNodeById(x))
      : undefined;
    if (beside) {
      const to = this.model.getNodeById(beside)?.getParent();
      if (to)
        this.act(Actions.addTab(tab, to.getId(), DockLocation.CENTER, was?.index ?? -1, true));
    } else if (below) {
      const to = this.model.getNodeById(below)?.getParent();
      if (to) this.act(Actions.addTab(tab, to.getId(), DockLocation.BOTTOM, -1, true));
    } else if (id === "details" && this.model.getNodeById("project")) {
      const to = this.model.getNodeById("project")?.getParent();
      const tall = to?.getChildren().some((x) => TALL.includes(x.getId() as PaneId));
      const where = tall ? DockLocation.CENTER : DockLocation.BOTTOM;
      if (to) this.act(Actions.addTab(tab, to.getId(), where, -1, true));
    } else if (id === "project" && this.model.getNodeById("details")) {
      const to = this.model.getNodeById("details")?.getParent();
      if (to) this.act(Actions.addTab(tab, to.getId(), DockLocation.TOP, -1, true));
    } else {
      const side = was?.side ?? (id === "layers" ? "left" : "right");
      const host = this.side(side).flatMap(tabSetsOf)[0];
      if (host && side === "right")
        this.act(Actions.addTab(tab, host.getId(), DockLocation.CENTER, -1, true));
      else
        this.act(
          Actions.addTab(
            tab,
            this.root().getId(),
            side === "left" ? DockLocation.LEFT : DockLocation.RIGHT,
            -1,
            true,
          ),
        );
    }
  }

  closePane = (id: PaneId): void => {
    const node = this.model.getNodeById(id);
    const parent = node?.getParent();
    if (!node || !parent) return;
    const others = parent.getChildren();
    this.stood[id] = {
      with: others.filter((x) => x !== node).map((x) => x.getId()),
      side: this.side("left").some((x) => holds(x, id)) ? "left" : "right",
      index: others.indexOf(node),
    };
    this.act(Actions.deleteTab(id));
  };

  openDoc = (id: string, name: string, doc: Doc, below = false): void => {
    const tabId = `doc/${id}`;
    if (this.model.getNodeById(tabId)) {
      this.act(Actions.renameTab(tabId, name));
      this.act(Actions.selectTab(tabId));
      return;
    }
    const tab: IJsonTabNode = { type: "tab", id: tabId, name, component: "doc", config: doc };
    const under = this.tabs().find(
      (t) => t.getComponent() === "doc" && t.getParent()?.getId() !== MIDDLE,
    );
    const beside = below ? under?.getParent()?.getId() : MIDDLE;
    if (beside) this.act(Actions.addTab(tab, beside, DockLocation.CENTER, -1, true));
    else {
      this.act(Actions.addTab(tab, MIDDLE, DockLocation.BOTTOM, -1, true));
      const made = this.model.getNodeById(tabId)?.getParent();
      const row = made?.getParent();
      if (made && row) {
        this.act(
          Actions.updateNodeAttributes(made.getId(), { enableTabStrip: true, tabLocation: "top" }),
        );
        this.act(Actions.adjustWeights(row.getId(), [100 - UNDER, UNDER]));
      }
    }
  };

  /** Put Details beside the tree as a tab, where it stands right under it. */
  private fold(): void {
    const tree = this.model.getNodeById("project")?.getParent();
    const details = this.model.getNodeById("details")?.getParent();
    if (!tree || !details || tree === details || details.getParent() !== tree.getParent()) return;
    if (details.getChildren().length > 1) return;
    this.folded = true;
    this.act(Actions.moveNode("details", tree.getId(), DockLocation.CENTER, -1, false));
  }

  /** Put Details back under the tree once no pane needs the whole height. */
  private unfold(): void {
    if (!this.folded || TALL.some((id) => this.model.getNodeById(id))) return;
    this.folded = false;
    const tree = this.model.getNodeById("project")?.getParent();
    if (!tree || this.model.getNodeById("details")?.getParent() !== tree) return;
    this.act(Actions.moveNode("details", tree.getId(), DockLocation.BOTTOM, -1, true));
    const column = this.model.getNodeById("details")?.getParent()?.getParent();
    if (column?.getChildren().length === 2)
      this.act(Actions.adjustWeights(column.getId(), TREE_AND_DETAILS));
  }

  /** Move a pane to a side of the window, or under the middle. */
  move(id: string, to: "left" | "right" | "under"): void {
    const [target, where] =
      to === "under"
        ? ([MIDDLE, DockLocation.BOTTOM] as const)
        : ([this.root().getId(), to === "left" ? DockLocation.LEFT : DockLocation.RIGHT] as const);
    this.act(Actions.moveNode(id, target, where, -1, true));
  }

  /** The fixed panes that are closed, which the window's edge offers again. */
  closed(side: "left" | "right"): PaneId[] {
    const ids: PaneId[] = side === "left" ? ["layers"] : ["project", "details"];
    return ids.filter((id) => !this.model.getNodeById(id));
  }

  /** Lay the window out to `total` pixels, its sides keeping their own widths. */
  resize(total: number): void {
    this.total = total;
    this.settle();
  }

  /** Answer a change of the arrangement, whoever made it. */
  changed(action: Action): void {
    if (action.type === Actions.ADJUST_WEIGHTS && action.data.nodeId === this.root().getId())
      this.readWidths();
    else this.settle();
    this.report();
  }

  report(): void {
    const open = this.tabs()
      .filter((t) => t.isVisible())
      .map((t) => t.getId());
    useWin.setState({ open });
    const kept: Kept = { model: this.model.toJson(), widths: this.widths, folded: this.folded };
    window.localStorage.setItem(KEPT, JSON.stringify(kept));
  }

  /** Whether the change under way is the application's own, not the person's at a tab. */
  acting = false;

  private act(action: Action): void {
    const was = this.acting;
    this.acting = true;
    this.model.doAction(action);
    this.acting = was;
  }

  private tabs(): TabNode[] {
    const found: TabNode[] = [];
    this.model.visitNodes((n) => {
      if (n.getType() === "tab") found.push(n as TabNode);
    });
    return found;
  }

  private root(): RowNode {
    const row = this.model.getRootRow();
    if (!row) throw new Error("The window has no layout");
    return row;
  }

  /** The root's children on one side of the one that holds the middle. */
  private side(which: "left" | "right"): Node[] {
    const all = this.root().getChildren();
    const at = all.findIndex((x) => holds(x, MIDDLE));
    return which === "left" ? all.slice(0, at) : all.slice(at + 1);
  }

  private readWidths(): void {
    const all = this.root().getChildren() as { getWeight(): number }[] & Node[];
    const sum = all.reduce((n, x) => n + (x as unknown as TabSetNode).getWeight(), 0);
    for (const which of ["left", "right"] as const)
      this.side(which).forEach((x: Node, i: number) => {
        const share = (x as unknown as TabSetNode).getWeight() / sum;
        this.widths[`${which}${i}`] = Math.round(share * this.total);
      });
  }

  private settling = false;
  private settle(): void {
    if (this.settling || !this.total) return;
    this.settling = true;
    this.unfold();
    for (const set of tabSetsOf(this.root())) {
      const docs =
        set.getId() === MIDDLE || set.getChildren().some((t) => t.getId().startsWith("doc/"));
      const strip = docs || set.getChildren().length > 1;
      if (set.isEnableTabStrip() !== strip)
        this.act(Actions.updateNodeAttributes(set.getId(), { enableTabStrip: strip }));
    }
    const left = this.side("left").map((_, i) => this.widths[`left${i}`] ?? FIRST.left);
    const right = this.side("right").map((_, i) => this.widths[`right${i}`] ?? FIRST.right);
    const taken = [...left, ...right].reduce((a, b) => a + b, 0);
    const middle = Math.max(200, this.total - taken);
    this.act(Actions.adjustWeights(this.root().getId(), [...left, middle, ...right]));
    this.settling = false;
  }
}

const holds = (node: Node, id: string): boolean =>
  node.getId() === id || node.getChildren().some((x) => holds(x, id));

const tabSetsOf = (node: Node): TabSetNode[] =>
  node instanceof TabSetNode ? [node] : node.getChildren().flatMap(tabSetsOf);
