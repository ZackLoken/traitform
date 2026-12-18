/** The row under the top bar: Home's pages at the left and the page's commands at the right. */
import type { ReactNode } from "react";

import { FILES, go, HOME, useWindow } from "../store";
import { Command } from "../ui/Command";
import { HOME_ROW, OWN } from "../words";

import { resetLayout } from "./layout";

/** The row, with `children` as the page's own commands, its main one last. */
export function Row({ children }: { children?: ReactNode }) {
  const page = useWindow((s) => s.here.page);
  return (
    <div className="thin">
      <nav className="chips" aria-label="Home">
        {HOME_ROW.map(([id, name]) =>
          id === HOME ? (
            <button
              type="button"
              key={id}
              aria-current={page === HOME ? "page" : undefined}
              className={`chip ${page === HOME ? "on" : ""}`}
              onClick={() => go({ page: HOME })}
            >
              {name}
            </button>
          ) : (
            <button
              type="button"
              key={id}
              className="chip"
              aria-disabled
              data-tip={name}
              data-why={OWN.notBuilt}
            >
              {name}
            </button>
          ),
        )}
        {page === FILES && (
          <span className="chip on" aria-current="page">
            Files
          </span>
        )}
      </nav>
      <span className="grow" />
      <div className="acts">
        <Command name="Reset window layout" look="icon" run={resetLayout} />
        <Command name="Ask Agent" look="icon" why={OWN.notBuilt} />
        {children}
      </div>
    </div>
  );
}
