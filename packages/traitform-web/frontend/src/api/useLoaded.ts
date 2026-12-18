/** What the backend answers a read with, read again whenever what it depends on changes. */
import { useEffect, useRef, useState } from "react";

import { tell } from "../store";

/** The answer, nothing until it comes, and the sentence of a refusal where the read failed. */
export interface Loaded<T> {
  value: T | null;
  refused: string | null;
}

/** Read `load` once, a failure kept for Notifications. */
const settle = <T>(load: () => Promise<T>): Promise<Loaded<T>> =>
  load().then(
    (value) => ({ value, refused: null }),
    (error: unknown) => ({ value: null, refused: tell(error) }),
  );

/** The last read of each shared load, by its name, with the key it was read for. */
const shared = new Map<string, { key: string; settled: Promise<Loaded<unknown>> }>();

/** Forget every shared read, so that each is read again. */
export function forgetShared(): void {
  shared.clear();
}

/** Read `load` now and each time `key` changes; a read that fails is kept for Notifications.
 *  Every part of the page that names the same `share` for the same `key` reads it once. */
export function useLoaded<T>(load: () => Promise<T>, key: string, share?: string): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ value: null, refused: null });
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    let current = true;
    let settled: Promise<Loaded<T>>;
    const held = share === undefined ? undefined : shared.get(share);
    if (held?.key === key) settled = held.settled as Promise<Loaded<T>>;
    else {
      settled = settle(latest.current);
      if (share !== undefined) shared.set(share, { key, settled });
    }
    void settled.then((answer) => {
      if (current) setLoaded(answer);
    });
    return () => {
      current = false;
    };
  }, [key, share]);
  return loaded;
}
