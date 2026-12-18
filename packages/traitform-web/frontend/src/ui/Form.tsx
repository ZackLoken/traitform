/**
 * The window's one dialog. Enter in a field does its one thing; Escape, Cancel and a click
 * beside it leave everything as it was.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { type ReactNode, useId } from "react";

interface Props {
  title: string;
  /** The name of its one thing to do, what it does, and why it cannot be done yet. */
  main: string;
  onMain: () => void;
  why: string | null;
  onClose?: () => void;
  children: ReactNode;
  /** It can be left only by doing its one thing, as the first run is. */
  stays?: boolean;
}

/** The width of a dialog, the mockup's default at its `src/ui/Form.tsx:19`, which its Name
 *  institution takes at `src/forms/institution.tsx:23`. */
const FORM_WIDE_PX = 460;

/** A dialog with one thing to do. */
export function Form({ title, main, onMain, why, onClose, children, stays }: Props) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !stays) onClose?.();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="veil dim" />
        <Dialog.Content
          className="form"
          style={{ width: FORM_WIDE_PX }}
          aria-describedby={undefined}
          data-form={title}
          onEscapeKeyDown={(e) => {
            if (stays) e.preventDefault();
          }}
          onPointerDownOutside={(e) => {
            if (stays) e.preventDefault();
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              e.target instanceof HTMLInputElement &&
              !e.defaultPrevented &&
              !why
            ) {
              e.preventDefault();
              onMain();
            }
          }}
        >
          <Dialog.Title>{title}</Dialog.Title>
          <div className="form-body">{children}</div>
          <div className="form-foot">
            <span className="grow" />
            {!stays && <Dialog.Close className="chip">Cancel</Dialog.Close>}
            <button
              type="button"
              className="cmd main"
              aria-disabled={why ? true : undefined}
              data-tip={why ? main : undefined}
              data-why={why ?? undefined}
              onClick={() => {
                if (!why) onMain();
              }}
            >
              <span>{main}</span>
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A field of a dialog where words are typed, under its name, with what it takes under it. */
export function Text({
  name,
  value,
  onText,
  note,
}: {
  name: string;
  value: string;
  onText: (x: string) => void;
  note?: ReactNode;
}) {
  const said = useId();
  return (
    <label className="q">
      <span className="q-name">{name}</span>
      <input
        className="typed"
        aria-label={name}
        aria-describedby={note ? said : undefined}
        value={value}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onText(e.target.value)}
      />
      {note && (
        <span className="note-in" id={said}>
          {note}
        </span>
      )}
    </label>
  );
}

export interface Way<T extends string> {
  id: T;
  name: string;
  why?: string | null;
}

/** One of a few, as chips under its name. */
export function Ways<T extends string>({
  name,
  all,
  value,
  onPick,
  note,
}: {
  name: string;
  all: Way<T>[];
  value: T | undefined;
  onPick: (x: T) => void;
  note?: ReactNode;
}) {
  return (
    <div className="q" role="radiogroup" aria-label={name}>
      <span className="q-name">{name}</span>
      <div className="chips wrap">
        {all.map((x) => (
          <button
            type="button"
            role="radio"
            aria-checked={x.id === value}
            aria-disabled={x.why ? true : undefined}
            data-tip={x.why ? x.name : undefined}
            data-why={x.why ?? undefined}
            key={x.id}
            className={`chip ${x.id === value ? "on" : ""}`}
            onClick={() => {
              if (!x.why) onPick(x.id);
            }}
          >
            {x.name}
          </button>
        ))}
      </div>
      {note && <span className="note-in">{note}</span>}
    </div>
  );
}
