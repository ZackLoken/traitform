import type { ComponentType } from "react";

import { useApp } from "../app/store";
import type { CommandName } from "../commands/registry";
import { Export } from "./Export";

/** The dialog of each command that asks something before it acts. */
export const FORMS: Partial<Record<CommandName, ComponentType>> = { Export };

/** The dialog that is open, where one is. */
export function Asked() {
  const ask = useApp((s) => s.here.ask);
  const One = ask ? FORMS[ask as CommandName] : undefined;
  return One ? <One key={ask} /> : null;
}
