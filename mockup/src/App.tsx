import { useEffect, useState } from "react";

import { readAddress } from "./address";
import { listenForKeys } from "./commands/keys";
import { buildContent, readNames } from "./content/build";
import type { Names } from "./content/types";
import { ShellA } from "./layouts/a/ShellA";
import { MockStrip } from "./MockStrip";
import { firstState, useStore } from "./store";
import { Tip } from "./ui/Tip";

/** The mockup: the strip with its switches, and under it the window in the layout they name. */
export function App() {
  const [names, setNames] = useState<Names | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const ground = useStore((s) => s.address?.ground);

  useEffect(() => {
    const address = readAddress(window.location.search);
    readNames()
      .then(async (got) => {
        useStore.setState(firstState(address, await buildContent(got, address.project)));
        setNames(got);
      })
      .catch((e: unknown) => setFailed(String(e)));
    return listenForKeys();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.ground = ground ?? "light";
  }, [ground]);

  if (failed) return <p className="pane-line">The sample content did not load. {failed}</p>;
  if (!names) return null;
  return (
    <div className="screen">
      <MockStrip names={names} />
      <ShellA />
      <Tip />
    </div>
  );
}
