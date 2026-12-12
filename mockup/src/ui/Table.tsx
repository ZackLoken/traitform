import type { Ref, Words } from "../content/types";
import { Name, Said } from "./Name";

export type Cell = string | number | Ref | Words;
export interface TableOf {
  columns: string[];
  rows: Cell[][];
}

const shown = (cell: Cell) => {
  if (typeof cell !== "object") return cell;
  return Array.isArray(cell) ? <Said words={cell} /> : <Name of={cell} />;
};

/** A table of the application: words to the left, numbers to the right, names as links. */
export function Table({ label, of }: { label: string; of: TableOf }) {
  const numeric = of.columns.map(
    (_, i) => of.rows.length > 0 && of.rows.every((r) => typeof r[i] === "number"),
  );
  const side = (i: number) => (numeric[i] ? "num" : "");
  return (
    <div className="doc-scroll">
      <table className="grid-table" aria-label={label}>
        <thead>
          <tr>
            {of.columns.map((c, i) => (
              <th key={c} className={side(i)}>
                {c}
              </th>
            ))}
            <th className="rest" />
          </tr>
        </thead>
        <tbody>
          {of.rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={of.columns[j]} className={side(j)}>
                  {shown(cell)}
                </td>
              ))}
              <td className="rest" />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
