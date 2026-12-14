/** Search over every name and command. */
import * as Dialog from "@radix-ui/react-dialog";
import { useMemo, useState } from "react";

import { atNow, type Command, type CommandName, COMMANDS, isHidden, whyNot } from "../commands/registry";
import { inRow, PAGES } from "../design";
import { imageAt, index, nameOf, orchardName, pageOf, plotName, type Program, ref, type Ref } from "../program";
import type { To } from "./here";
import { go, turn, useApp } from "./store";
import { inView, viewOf, viewKey, type View } from "../states";

interface Hit { key: string; name: string; what: string; to?: To; run?: () => void; why?: string | null }

/** Everything in view that has a name, with what it sits in. */
function named(p: Program, v: View): Hit[] {
  const hit = (r: Ref, what: string, name = nameOf(p, r)): Hit[] => (inView(p, v, r) ? [{ key: `${r.kind}:${r.id}`, name, what, to: pageOf(p, r) }] : []);
  const { crop } = index(p);
  return [
    ...PAGES.filter((x) => inRow(x) || ["views", "home/files", "home/settings"].includes(x.id)).map((x) => ({ key: x.id, name: x.name, what: "Page", to: { page: x.id } })),
    ...p.views.map((x) => ({ key: `view:${x.id}`, name: x.name, what: "Saved view", to: { page: "home/overview", ...x.selected } })),
    ...p.traits.flatMap((t) => hit(ref("trait", t.id), `Trait, ${crop.get(t.crop)?.name}`, t.name)),
    ...p.orchards.flatMap((o) => hit(ref("orchard", o.id), "Orchard")), ...p.accessions.flatMap((a) => hit(ref("accession", a.id), `Accession, ${crop.get(a.crop)?.name}`)), ...p.families.flatMap((f) => hit(ref("family", f.id), "Family")),
    ...p.subjects.flatMap((s) => hit(ref("subject", s.id), "Subject")), ...p.models.flatMap((m) => hit(ref("model", m.id), "Model")), ...p.runs.flatMap((r) => hit(ref("run", r.id), "Training run")), ...p.datasets.flatMap((d) => hit(ref("dataset", d.id), "Dataset")),
    ...p.rasters.flatMap((r) => hit(ref("raster", r.id), r.kind)), ...p.references.flatMap((r) => hit(ref("reference", r.id), "Reference measurements")), ...p.exports.flatMap((x) => hit(ref("export", x.id), "Export")), ...p.people.flatMap((x) => hit(ref("person", x.id), "Person")), ...p.files.flatMap((f) => hit(ref("file", f.id), "File")),
    ...p.plants.filter((x) => x.state !== "replaced").flatMap((x) => hit(ref("plant", x.id), orchardName(p, x.orchard), plotName(x))),
  ];
}
/** The images in view whose name starts as typed. */
function images(p: Program, v: View, typed: string, most: number): Hit[] {
  const found: Hit[] = [];
  if (typed.length < 2) return found;
  for (const c of v.captures) {
    for (let i = 0; i < c.count && found.length < most; i += 1) {
      const x = imageAt(p, c, i);
      if (x.name.toLowerCase().startsWith(typed)) { found.push({ key: x.id, name: x.name, what: `Image, ${nameOf(p, ref("capture", c.id))}`, to: { page: "annotate/image", of: x.id } }); break; }
    }
  }
  return found;
}
const MOST = 40;

/** Search over every name and command, with the one picked opened. */
export function Search() {
  const p = useApp((s) => s.program);
  const typed = useApp((s) => s.here.search ?? "");
  const [at, setAt] = useState(0);
  const here = useApp((s) => s.here);
  const v = useMemo(() => viewOf(p, here), [p, viewKey(here)]);
  const all = useMemo(() => named(p, v), [p, v]);
  const close = () => turn({ search: undefined }, true);
  const hits = useMemo(() => {
    const q = typed.trim().toLowerCase();
    const acts = Object.keys(COMMANDS).filter((x) => !isHidden(x as CommandName, atNow()) && !whyNot(x as CommandName, atNow())).map((x): Hit => ({ key: `command:${x}`, name: x, what: "Command", run: () => (COMMANDS[x as CommandName] as Command).run?.(atNow()), why: whyNot(x as CommandName, atNow()) }));
    const pool = [...all.slice(0, 22), ...acts, ...all.slice(22)];
    if (!q) return all.slice(0, 14);
    const rank = (h: Hit) => { const n = h.name.toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : `${n} ${h.what.toLowerCase()}`.includes(q) ? 3 : 9; };
    const matched = pool.map((h) => ({ h, r: rank(h) })).filter((x) => x.r < 9);
    return Object.assign([...matched.sort((a, b) => a.r - b.r).slice(0, MOST).map((x) => x.h), ...images(p, v, q, 12)].slice(0, MOST), { total: matched.length });
  }, [typed, all, p]);
  const total = "total" in hits ? (hits as Hit[] & { total: number }).total : hits.length;
  const pick = (h?: Hit) => { if (!h || h.why) return; close(); if (h.to) go(h.to); h.run?.(); };
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="shade" />
        <Dialog.Content className="finder" aria-describedby={undefined} data-pane="search">
          <Dialog.Title className="hidden">Search</Dialog.Title>
          <input
            autoFocus aria-label="Search" placeholder="Search plots, accessions, images, traits, commands" value={typed} onChange={(e) => { turn({ search: e.target.value }, true); setAt(0); }}
            onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((n) => Math.max(0, Math.min(hits.length - 1, n + (e.key === "ArrowDown" ? 1 : -1)))); } if (e.key === "Enter") pick(hits[at]); }}
          />
          {total > hits.length && <div className="soft count-of">{`${total.toLocaleString("en-US")} match, the first ${hits.length} shown`}</div>}
          <div className="hits" role="listbox" aria-label="Results">
            {hits.map((h, i) => <button type="button" role="option" aria-selected={i === at} aria-disabled={h.why ? true : undefined} data-tip={h.why ? h.name : undefined} data-why={h.why ?? undefined} key={h.key} className={`row ${i === at ? "on" : ""} ${h.why ? "hid" : ""}`} onPointerMove={() => setAt(i)} onClick={() => pick(h)}><span>{h.name}</span><span className="n">{h.what}</span></button>)}
            {!hits.length && <div className="none-yet">Nothing matches</div>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
