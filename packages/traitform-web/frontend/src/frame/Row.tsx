/** The row under the top bar: Home's pages at the left and the page's commands at the right. */
import type { ReactNode } from "react";

import { FILES, go, HOME, useWindow } from "../store";
import { Command } from "../ui/Command";
import { HOME_ROW, later } from "../words";

import { resetLayout } from "./layout";

/** The builds Home's other pages wait for, by their `build-map.yaml` lines. */
const PAGE_BUILD: Record<string, 2 | 3 | 4 | 10> = {
  "home/orchards": 3,
  "home/images": 2,
  "home/traits": 4,
  "home/reference": 4,
  "home/capture": 4,
  "home/plan": 10,
  "home/history": 2,
};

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
              data-why={later(PAGE_BUILD[id])}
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
        <Command name="Ask Agent" look="icon" why={later(3)} />
        {children}
      </div>
    </div>
  );
}
