import { type Address, LAYOUTS, undrawn, WHO } from "./address";
import type { Names, ProjectType } from "./content/types";
import { switchTo, useStore } from "./store";
import { stepConversation, stepsLeft } from "./surfaces/Panes";

interface ChoiceProps {
  label: string;
  value: string | number;
  choices: [string | number, string, string | null][];
  onPick: (value: string) => void;
}

function Choice({ label, value, choices, onPick }: ChoiceProps) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onPick(e.target.value)}>
        {choices.map(([key, name, why]) => (
          <option key={key} value={key} disabled={!!why}>
            {why ? `${name} (${why.toLowerCase()})` : name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The strip above the window, which is no part of the application: what it draws, and how. */
export function MockStrip({ names }: { names: Names }) {
  const address = useStore((s) => s.address);
  const left = useStore(stepsLeft);
  const why = left ? undefined : "The rest of the conversation is not drawn yet";
  return (
    <div className="mock" role="region" aria-label="Mockup">
      <span>Mockup. Its numbers are samples.</span>
      <Choice
        label="Who does what"
        value={address.who}
        choices={Object.entries(WHO).map(([k, name]) => [
          k,
          `${k} ${name}`,
          undrawn("who", Number(k)),
        ])}
        onPick={(v) => switchTo({ who: Number(v) as Address["who"] })}
      />
      <Choice
        label="Layout"
        value={address.layout}
        choices={Object.entries(LAYOUTS).map(([k, name]) => [
          k,
          `${k.toUpperCase()} ${name}`,
          undrawn("layout", k),
        ])}
        onPick={(v) => switchTo({ layout: v as Address["layout"] })}
      />
      <Choice
        label="Ground"
        value={address.ground}
        choices={[
          ["light", "Light", null],
          ["dark", "Dark", null],
        ]}
        onPick={(v) => switchTo({ ground: v as Address["ground"] })}
      />
      <Choice
        label="Project"
        value={address.project}
        choices={Object.entries(names.projects).map(([k, p]) => [k, p.type, undrawn("project", k)])}
        onPick={(v) => switchTo({ project: v as ProjectType })}
      />
      <button
        type="button"
        aria-disabled={!!why}
        data-tip="Next message"
        data-about="The agent's next line in the sample conversation."
        data-why={why}
        onClick={stepConversation}
      >
        Next message
      </button>
    </div>
  );
}
