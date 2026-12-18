/** What the backend answers a read with, read again whenever what it depends on changes. */
import { useEffect, useRef, useState } from "react";

import { tell } from "../store";

/** The answer, nothing until it comes, and the sentence of a refusal where the read failed. */
export interface Loaded<T> {
  value: T | null;
  refused: string | null;
}

/** Read `load` now and each time `key` changes; a read that fails is kept for Notifications. */
export function useLoaded<T>(load: () => Promise<T>, key: string): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ value: null, refused: null });
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    let current = true;
    latest.current().then(
      (value) => {
        if (current) setLoaded({ value, refused: null });
      },
      (error: unknown) => {
        const says = tell(error);
        if (current) setLoaded({ value: null, refused: says });
      },
    );
    return () => {
      current = false;
    };
  }, [key]);
  return loaded;
}
