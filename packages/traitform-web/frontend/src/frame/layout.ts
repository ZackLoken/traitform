/**
 * The arrangement of the page and the panes: the one the window opens with, the one a person made
 * and the browser keeps, and the commands that open and close a pane or restore the default.
 */
import { Actions, DockLocation, type IJsonModel, Model } from "flexlayout-react";
import { create } from "zustand";

/** Where the browser keeps the arrangement a person made. */
export const LAYOUT_KEY = "traitform/layout";

/** The pane of Notifications, by its id in the arrangement. */
export const NOTIFICATIONS = "notifications";

/** The share of the row the page and the panes first take: provisional, the panes a fifth of a
 *  window 1600 pixels wide, the 320 pixels of the mockup's `PANE` at `src/app/store.ts:101`. */
const PAGE_WEIGHT = 80;
const PANES_WEIGHT = 20;

/** The narrowest a pane is drawn, from the mockup's `src/app/Panes.tsx:41`. */
const PANES_MIN_PX = 260;

/** The arrangement the window opens with: the page, and Notifications docked at its right. */
const DEFAULT: IJsonModel = {
  global: {
    tabEnableRename: false,
    tabEnableFloat: true,
    tabEnableFloatIcon: true,
    tabSetEnableMaximize: false,
    tabSetMinWidth: PANES_MIN_PX,
  },
  borders: [{ type: "border", location: "right", children: [] }],
  layout: {
    type: "row",
    children: [
      {
        type: "tabset",
        id: "page",
        weight: PAGE_WEIGHT,
        enableTabStrip: false,
        enableDrop: false,
        enableClose: false,
        children: [
          {
            type: "tab",
            id: "page-tab",
            name: "Page",
            component: "page",
            enableClose: false,
            enableDrag: false,
            enableFloat: false,
          },
        ],
      },
      {
        type: "tabset",
        id: "panes",
        weight: PANES_WEIGHT,
        children: [
          { type: "tab", id: NOTIFICATIONS, name: "Notifications", component: NOTIFICATIONS },
        ],
      },
    ],
  },
};

/** The arrangement kept in the browser, or the default where none is or it no longer reads. */
function kept(): Model {
  const said = localStorage.getItem(LAYOUT_KEY);
  if (said) {
    try {
      return Model.fromJson(JSON.parse(said) as IJsonModel);
    } catch {
      localStorage.removeItem(LAYOUT_KEY);
    }
  }
  return Model.fromJson(DEFAULT);
}

/** The arrangement in use, replaced whole when it is reset. */
export const useDock = create<{ model: Model }>(() => ({ model: kept() }));

/** Whether the pane `id` is in the arrangement. */
export const isOpen = (model: Model, id: string): boolean => model.getNodeById(id) !== undefined;

/** Open the pane `id`, docked at the right of the page, or bring it to the front. */
export function openPane(id: string, name: string): void {
  const { model } = useDock.getState();
  if (isOpen(model, id)) {
    model.doAction(Actions.selectTab(id));
    return;
  }
  model.doAction(
    Actions.addNode({ type: "tab", id, name, component: id }, "page", DockLocation.RIGHT, -1),
  );
  const panes = model.getNodeById(id)?.getParent();
  if (panes) {
    model.doAction(Actions.updateNodeAttributes("page", { weight: PAGE_WEIGHT }));
    model.doAction(Actions.updateNodeAttributes(panes.getId(), { weight: PANES_WEIGHT }));
  }
}

/** Close the pane `id`. */
export const closePane = (id: string): void => {
  useDock.getState().model.doAction(Actions.deleteTab(id));
};

/** Put the arrangement back as the window opens with it. */
export function resetLayout(): void {
  localStorage.removeItem(LAYOUT_KEY);
  useDock.setState({ model: Model.fromJson(DEFAULT) });
}
