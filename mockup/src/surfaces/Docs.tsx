import { type Kind, type Ref, ref } from "../content/types";
import { useStore } from "../store";
import { everyOf, historyTable, linked, sidesTable, tableOf } from "../tables";
import { Table, type TableOf } from "../ui/Table";
import { Said } from "../ui/Name";
import { acted, runState } from "../things";
import type { Doc } from "../window";
import { Canvas } from "./Canvas";
import { Foot, Strip } from "./Strip";

/** What stands in the middle of the window, or under it, for each thing that opens there. */
export function DocView({ name, doc }: { name: string; doc: Doc }) {
  const c = useStore((s) => s.content);
  switch (doc.kind) {
    case "photo":
      return (
        <div className="doc">
          <Canvas />
          <Foot />
          <Strip />
        </div>
      );
    case "run":
      return <RunDoc id={doc.run} />;
    case "facts":
      return <Table label={name} of={doc.table} />;
    case "file":
      return <Table label={name} of={c.files.find((f) => f.id === doc.file)?.table as TableOf} />;
    case "all":
      return <Every kind={doc.thing} name={name} />;
    case "links": {
      const things = linked(c, doc.of, doc.way).find((x) => x.word === doc.word)?.things;
      return <Table label={name} of={tableOf(c, things ?? [])} />;
    }
    case "history":
      return <Table label={name} of={historyTable(c)} />;
  }
}

/** A run: how it went, each decision it was started from, and the side each photo stood on. */
function RunDoc({ id }: { id: string }) {
  const c = useStore((s) => s.content);
  const run = c.runs.find((r) => r.id === id);
  if (!run) return null;
  const decisions: Ref[] = c.decisions
    .filter((d) => d.of.id === id)
    .map((d) => ref("decision", d.id));
  const rounds: TableOf = {
    columns: ["Round", "Score on checking photos", "Minutes"],
    rows: run.rounds,
  };
  const parts: [string, TableOf][] = [
    ["Decisions", tableOf(c, decisions)],
    ["Photos", sidesTable(c, id)],
    ["Rounds", rounds],
  ];
  return (
    <div className="doc-scroll doc-parts">
      <p className="pane-line">
        {runState(run)}. Started by {acted(run.started)}. <Said words={run.why ? [run.why] : []} />
      </p>
      {parts.map(
        ([title, of]) =>
          of.rows.length > 0 && (
            <section key={title}>
              <h3>{title}</h3>
              <Table label={`${title} of ${run.name}`} of={of} />
            </section>
          ),
      )}
    </div>
  );
}

/** Every thing of one kind as a table. The photos stand in the middle while nothing is open. */
export function Every({ kind, name }: { kind: Kind; name: string }) {
  const c = useStore((s) => s.content);
  return <Table label={name} of={tableOf(c, everyOf(c, kind))} />;
}
