/** The states of the agent's pane and of the help pane. */
import { day, type Program, ref, shared } from "../program";
import { st, type State, when } from "./state";

/** What the agent's pane and Help show. */
export const agent = (p: Program): State[] => [
  ...when(!p.chats.length, "Chat/none", {}, { title: true }), ...when(!p.agentReady, "Chat/not_found"), ...when(p.chats.length > 1, "Chat/many", {}, { title: true }),
  ...p.chats.flatMap((c) => {
    const on = ref("chat", c.id);
    return [
      st(shared(p.chats.map((x) => x.name), c.name) ? "Chat/same_name" : "Chat/one", { name: c.name, date: day(c.on) }, { on, title: true }),
      ...when(c.working && p.agentReady, "Chat/working", {}, { on }), ...when(c.waits, "Chat/waits for a person", {}, { on }),
    ];
  }),
];
/** The states of the help pane. */
export const help = (p: Program): State[] => [
  ...when(p.reports.length > 1, "Problem report/many", { n: p.reports.length }),
  ...p.reports.flatMap((r) => [st("Problem report/one", { date: day(r.on) }, { on: ref("report", r.id), title: true }), ...when(r.saved, "Problem report/changed", { date: day(r.saved ?? r.on) }, { on: ref("report", r.id) })]),
  ...when(!!p.institution, "Window layout/changed", {}, { on: ref("page", "layout") }),
];
