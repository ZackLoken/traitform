/** The dock: the page and the panes beside it, laid out by `flexlayout-react`. */
import "flexlayout-react/style/dark.css";
import { Layout, type TabNode } from "flexlayout-react";
import type { ReactNode } from "react";

import { LAYOUT_KEY, useDock } from "./layout";

/** The page and the panes, each pane drawn by `panes` by its id. */
export function Dock({ page, panes }: { page: ReactNode; panes: Record<string, ReactNode> }) {
  const model = useDock((s) => s.model);
  const factory = (node: TabNode): ReactNode =>
    node.getComponent() === "page" ? page : panes[node.getComponent() ?? ""];
  return (
    <div className="dock">
      <Layout
        model={model}
        factory={factory}
        onModelChange={(changed) =>
          localStorage.setItem(LAYOUT_KEY, JSON.stringify(changed.toJson()))
        }
      />
    </div>
  );
}
