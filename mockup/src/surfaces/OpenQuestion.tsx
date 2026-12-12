import { Menu } from "../ui/Menu";

/** The questions still open that the mockup draws at a pick, each with its options. */
const QUESTIONS = {
  "accept-all": {
    ask: "When several sets are drawn, what does Accept all act on?",
    options: ["One set, the one named on the button", "Every proposal drawn"],
    drawn: 0,
  },
};

/** The small mark beside a control that rests on an open question, which opens it. */
export function OpenQuestion({ id }: { id: keyof typeof QUESTIONS }) {
  const { ask, options, drawn } = QUESTIONS[id];
  return (
    <Menu
      label={`Open question: ${ask}`}
      tip="Open question"
      about={ask}
      dialog
      className="question"
      face="?"
    >
      {(close) => (
        <div className="question-text">
          <p className="font-semibold">{ask}</p>
          <ul>
            {options.map((o, i) => (
              <li key={o}>
                {o}
                {i === drawn && <span className="text-(--ink-2)">, as drawn here</span>}
              </li>
            ))}
          </ul>
          <button type="button" className="push" onClick={close}>
            Close
          </button>
        </div>
      )}
    </Menu>
  );
}
