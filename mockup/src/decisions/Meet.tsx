import { useStore } from "../store";
import { Said } from "../ui/Name";
import { frame } from "../window";
import type { DecisionSpec, Field, Values } from "./types";

interface Props {
  decision: DecisionSpec;
  values: Values;
  onSet: (field: string, value: unknown) => void;
}

/** How the person meets one decision, by the switch on who does what. */
export function Meet(props: Props) {
  const who = useStore((s) => s.address.who);
  switch (who) {
    case 1:
      return <SetByHand {...props} />;
    default:
      throw new Error(`Who does what ${who} is not drawn`);
  }
}

/** "You set it": every field empty until the person fills it, each over what it rests on. */
function SetByHand({ decision, values, onSet }: Props) {
  return decision.fields.map((field) => (
    <FieldRow key={field.id} field={field} values={values} onSet={onSet} />
  ));
}

function FieldRow({
  field,
  values,
  onSet,
}: {
  field: Field;
  values: Values;
  onSet: Props["onSet"];
}) {
  const s = useStore();
  const fact = field.fact(s, values);
  const { table } = fact;
  const single = field.kind === "choice" || field.kind === "number";
  return (
    <div
      className="form-row"
      role={single ? undefined : "group"}
      aria-label={single ? undefined : field.name}
    >
      {single ? (
        <label className="form-name" htmlFor={`field-${field.id}`}>
          {field.name}
        </label>
      ) : (
        <span className="form-name">{field.name}</span>
      )}
      <Control field={field} values={values} onSet={onSet} />
      <p className="form-fact" id={`fact-${field.id}`}>
        <Said words={fact.text} />
        {table && (
          <button
            type="button"
            className="link"
            aria-label={`Show ${table.title}`}
            onClick={() =>
              frame().openDoc(`facts/${table.title}`, table.title, { kind: "facts", table }, true)
            }
          >
            Show
          </button>
        )}
      </p>
    </div>
  );
}

function Control({
  field,
  values,
  onSet,
}: {
  field: Field;
  values: Values;
  onSet: Props["onSet"];
}) {
  const s = useStore();
  const given = values[field.id];
  const list = (given as string[] | undefined) ?? [];
  const toggled = (key: string) =>
    onSet(field.id, list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);
  switch (field.kind) {
    case "choice":
      return (
        <select
          id={`field-${field.id}`}
          className="field w-full"
          aria-describedby={`fact-${field.id}`}
          value={(given as string | undefined) ?? ""}
          onChange={(e) => onSet(field.id, e.target.value)}
        >
          <option value="" disabled hidden />
          {field.choices(s).map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      );
    case "number":
      return (
        <input
          id={`field-${field.id}`}
          className="field w-full"
          inputMode="decimal"
          autoComplete="off"
          aria-describedby={`fact-${field.id}`}
          placeholder={field.placeholder}
          value={(given as string | undefined) ?? ""}
          onChange={(e) => onSet(field.id, e.target.value)}
        />
      );
    case "checks":
      return (
        <div className="form-checks">
          {field.choices(s).map((c) => (
            <label
              key={c.key}
              className={c.off ? "form-off" : ""}
              data-tip={c.off ? c.label : undefined}
              data-why={c.off}
            >
              <input
                type="checkbox"
                aria-disabled={!!c.off}
                checked={list.includes(c.key)}
                onChange={() => !c.off && toggled(c.key)}
              />
              {c.label}
            </label>
          ))}
        </div>
      );
    case "table": {
      const rows = field.rows(s);
      const every = rows.length > 0 && rows.every((r) => list.includes(r.key));
      return (
        <table className="grid-table form-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label={`Every one of ${field.name}`}
                  checked={every}
                  onChange={() => onSet(field.id, every ? [] : rows.map((r) => r.key))}
                />
              </th>
              {field.columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} aria-selected={list.includes(r.key)} onClick={() => toggled(r.key)}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={String(r.cells[0])}
                    checked={list.includes(r.key)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggled(r.key)}
                  />
                </td>
                {r.cells.map((cell, i) => (
                  <td key={field.columns[i]}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
  }
}
