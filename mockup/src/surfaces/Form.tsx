import { Info, Play } from "lucide-react";

import { Meet } from "../decisions/Meet";
import { RUN_DECISIONS } from "../decisions/run";
import { ref } from "../content/types";
import { openThing } from "../open";
import { type DecisionSpec, worded } from "../decisions/types";
import { startRun, useStore } from "../store";
import { frame } from "../window";

/** A command's form, by its name: the line under its head, its decisions, and what starts it. */
interface FormSpec {
  line: string;
  decisions: DecisionSpec[];
  start: string;
  run: (values: Record<string, unknown>) => void;
}

const FORMS: Record<string, FormSpec> = {
  "New run": {
    line: "Nothing is filled in. Under each field is what it rests on.",
    decisions: RUN_DECISIONS,
    start: "Start",
    run: (values) => {
      const s = useStore.getState();
      const run = startRun(
        values.dates as string[],
        RUN_DECISIONS.flatMap((d) =>
          d.fields.map((f) => ({
            name: f.name,
            value: worded(f, s, values) ?? "",
            measured: f.fact(s, values).text,
          })),
        ),
      );
      frame().closePane("form");
      openThing(ref("run", run.id));
    },
  },
};

export function Form() {
  const form = useStore((s) => s.form);
  const s = useStore();
  if (!form) return null;
  const spec = FORMS[form.command];
  if (!spec)
    return <p className="pane-line">{form.command} is not drawn yet. It comes in the next part.</p>;
  const missing = spec.decisions
    .flatMap((d) => d.fields)
    .filter((f) => worded(f, s, form.values) === null)
    .map((f) => f.name);
  const why = missing.length ? `Still empty: ${missing.join(", ")}` : undefined;
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!why) spec.run(form.values);
      }}
    >
      <p className="form-line">
        <Info aria-hidden />
        {spec.line}
      </p>
      <div className="form-body">
        {spec.decisions.map((d) => (
          <Meet
            key={d.id}
            decision={d}
            values={form.values}
            onSet={(field, value) =>
              useStore.setState({
                form: { ...form, values: { ...form.values, [field]: value } },
              })
            }
          />
        ))}
      </div>
      <div className="form-foot">
        <p className="grow" role="status">
          {why}
        </p>
        <button
          type="submit"
          className="push push-main"
          aria-disabled={!!why}
          data-tip={spec.start}
          data-why={why}
        >
          <Play aria-hidden />
          {spec.start}
        </button>
      </div>
    </form>
  );
}
