import { COMMANDS, type Command, type CommandId } from "../commands/registry";
import { useStore } from "../store";
import { MenuItem } from "./Menu";

interface Props {
  id: CommandId;
  /** `large`: icon over name. `small`: icon beside name. `icon`: the icon, its name in the tip. */
  look: "large" | "small" | "icon";
  /** The thing it acts on, when its place is that thing's own row. */
  on?: string;
  /** Said after the name where several of one command are on the screen. */
  of?: string;
  /** A second line under the name, for what it acts on. */
  under?: string;
  /** What follows the name on its own line, such as a count. */
  more?: string;
}

export function CommandButton({ id, look, on, of, under, more }: Props) {
  const c: Command = COMMANDS[id];
  const why = useStore((s) => c.blocked?.(s) ?? null);
  const pressed = useStore((s) => c.pressed?.(s));
  const Icon = c.icon;
  return (
    <button
      type="button"
      data-command={id}
      aria-label={[c.name, more, of ?? under].filter(Boolean).join(" ")}
      aria-disabled={why ? true : undefined}
      aria-pressed={pressed}
      data-tip={c.help ? `${c.name} (${c.help[0]})` : c.name}
      data-about={c.about}
      data-why={why ?? undefined}
      className={`cmd ${look === "icon" ? "cmd-icon-only" : `cmd-${look}`}`}
      onClick={() => !why && c.run(on)}
    >
      <Icon className="cmd-icon" aria-hidden />
      {look !== "icon" && (
        <span className="cmd-name">
          {c.name}
          {more && ` ${more}`}
          {under && <small>{under}</small>}
        </span>
      )}
    </button>
  );
}

/** The same command as a line of a menu. */
export function CommandItem({ id, on, close }: { id: CommandId; on?: string; close: () => void }) {
  const c: Command = COMMANDS[id];
  const why = useStore((s) => c.blocked?.(s) ?? null);
  const Icon = c.icon;
  return (
    <MenuItem
      name={c.name}
      icon={<Icon aria-hidden />}
      keys={c.help?.[0]}
      why={why}
      onPick={() => {
        close();
        c.run(on);
      }}
    />
  );
}
