import { BoxIcon, CircleAlert, Image, ListPlus, Moon, Table2 } from "lucide-react";
import type { ReactNode } from "react";

import type { Content, Shape } from "../content/types";

import { I } from "./bits";
import { Crop, type Frame, PaneHead, Sized } from "./shell";
import { across, ALLOWED, CALIPERS_MM, capless, centerOf, inside, intoShadow, NEEDED, outlines, path, PER_MM, SHOWN, TESTS, whole } from "./sizes";

type Box = [number, number, number, number];
const OLD = "#d9a441";
const NEW = "#3aa7cc";
const missed = TESTS.filter((t) => Math.abs(t.two) > ALLOWED);
const dark = missed.filter((t) => t.dark).length;
const WORST = TESTS.find((t) => t.id === SHOWN) ?? TESTS[0];
const closer = TESTS.filter((t) => Math.abs(t.two) < Math.abs(t.one)).length;
const signed = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;

/** Each holdout plant's error under both models, joined, in the order of the second one's, against what the trait allows. */
function Errors({ w, h }: { w: number; h: number }) {
  const [l, r, t, b] = [34, 8, 8, 40];
  const x = (i: number) => l + ((i + 0.5) / TESTS.length) * (w - l - r);
  const y = (v: number) => t + ((8 - v) / 11) * (h - t - b);
  return (
    <svg width={w} height={h} className="plot" aria-label="Error on each test plant">
      <rect x={l} y={y(ALLOWED)} width={w - l - r} height={y(-ALLOWED) - y(ALLOWED)} rx={6} fill="#ffffff" fillOpacity={0.07} />
      {[6, 2, 0, -2].map((v) => <g key={v}><text x={l - 8} y={y(v) + 4} textAnchor="end">{v > 0 ? `+${v}` : v}</text>{v === 0 && <line x1={l} x2={w - r} y1={y(0)} y2={y(0)} stroke="#4b4b49" />}</g>)}
      {TESTS.map((k, i) => (
        <g key={k.id}>
          {k === WORST && <rect x={x(i) - 10} y={t - 4} width={20} height={h - t - 12} rx={7} fill="#2c3a2e" />}
          <line x1={x(i)} x2={x(i)} y1={y(k.one)} y2={y(k.two)} stroke="#565653" strokeWidth={1.5} />
          <circle cx={x(i)} cy={y(k.one)} r={4} fill="#212121" stroke={OLD} strokeWidth={1.75} />
          <circle cx={x(i)} cy={y(k.two)} r={4.5} fill={NEW} stroke="#212121" />
          {k.dark && <Moon x={x(i) - 6} y={h - b + 6} width={12} height={12} stroke="#ededeb" strokeWidth={2} />}
          {k === WORST && <text x={x(i) + 10} y={h - 8} textAnchor="end" className="strong">{k.id}</text>}
        </g>
      ))}
      {h > 130 && <text x={x(TESTS.length - 8)} y={y(-ALLOWED) - 7} textAnchor="end">Within {ALLOWED} mm</text>}
      <text x={l} y={h - 8}>{TESTS.length} holdout plants, by Model 2's error</text>
    </svg>
  );
}
const Keys = () => (
  <div className="keys"><span><i className="ring1 filled" style={{ borderColor: OLD }} />Model 1</span><span><i className="dot1 filled" style={{ background: NEW }} />Model 2</span><span><i className="line1 filled" />Reference, version 2</span><span><Moon className="moon" />Dark bench</span></div>
);

/** The worst photo, with a person's outline in white and what each model drew. */
function Worst({ c, at, models }: { c: Content; at: Box; models: ("one" | "two")[] }) {
  const photo = c.photos[0];
  const cut = capless(photo);
  const person = (s: Shape) => (s === cut ? whole(s.polygon ?? []) : s.polygon ?? []);
  const all = outlines(photo);
  const size = all.reduce((n, s) => n + across(person(s)), 0) / all.length / PER_MM;
  if (Math.abs(size - CALIPERS_MM) > 0.05) throw new Error(`${SHOWN} measures ${size.toFixed(2)} mm by its reference, and ${CALIPERS_MM} by calipers`);
  const off = (s: Shape, by: number) => (across(intoShadow(person(s), by)) - across(person(s))) / PER_MM;
  const bend = { one: bendFor(WORST.one), two: bendFor(WORST.two) };
  /** How far outlines are drawn into the shadow so that together they are off by as much as the model is on this plant. */
  function bendFor(error: number) {
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 30; i += 1) { const by = (lo + hi) / 2; if (all.reduce((n, s) => n + off(s, by), 0) / all.length < error) lo = by; else hi = by; }
    return lo;
  }
  return (
    <Crop photo={photo} at={at}>
      {all.map((s) => {
        const p = person(s);
        const [x, y] = centerOf(p);
        return (
          <g key={s.id}>
            {models.map((m) => <polygon key={m} points={path(intoShadow(p, bend[m]))} fill={m === "one" ? OLD : NEW} fillOpacity={models.length > 1 ? 0 : 0.18} stroke={m === "one" ? OLD : NEW} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />)}
            <polygon points={path(p)} fill="none" stroke="#fff" strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
            {models.map((m, i) => (
              <g key={m}>
                <rect x={x - 70} y={y - 34 + i * 70 - (models.length - 1) * 35} width={140} height={62} rx={14} fill="#161616" fillOpacity={0.85} />
                <text x={x} y={y + 14 + i * 70 - (models.length - 1) * 35} textAnchor="middle" fontSize={44} fontWeight={600} fill={models.length > 1 ? (m === "one" ? OLD : "#7cc8e2") : "#fff"}>{signed(off(s, bend[m]))}</text>
              </g>
            ))}
          </g>
        );
      })}
    </Crop>
  );
}

const Verdict = ({ short }: { short?: boolean }) => (
  <div className="why">
    <span className="soft of">Model 2, within {ALLOWED} mm</span>
    <div className="big"><b>{inside("two")} of {TESTS.length}</b><span>needs {NEEDED}. Model 1 had {inside("one")}</span></div>
    <p>{dark} of the {missed.length} outside {ALLOWED} mm are on the dark bench, where it takes the shadow in.</p>
    <div className="kv wide"><span>Closer than Model 1</span><span>{closer} of {TESTS.length}</span></div>
    {!short && <><div className="kv wide"><span>Trained on</span><span>60 plants, Model 1 on 40</span></div><div className="kv wide"><span>Labels</span><span>Version 1 for both</span></div><div className="kv wide"><span>Holdout</span><span>Same {TESTS.length} plants for both</span></div></>}
  </div>
);
const Acts = () => (
  <div className="acts pad">
    <button type="button" className="go"><I as={ListPlus} />Annotate dark bench images</button>
    <button type="button" className="go quiet warn"><I as={CircleAlert} />Use Model 2, not validated</button>
    <p className="soft">Holdout plants stay out of training.</p>
  </div>
);
const Rows = () => (
  <div className="list">
    <div className="tr3 th"><span>Plant</span><span>Model 1</span><span>Model 2</span></div>
    {[...missed].reverse().map((t) => <div key={t.id} className={`tr3 ${t === WORST ? "on" : ""}`}><span>{t.id}</span><span>{signed(t.one)}</span><span>{signed(t.two)}</span></div>)}
    <div className="row head"><I as={Table2} />All {TESTS.length} holdout plants</div>
  </div>
);
const Named = ({ name, color, children }: { name: string; color: string; children: ReactNode }) => (
  <figure className="day-photo"><figcaption><span><i className="dot1 filled" style={{ background: color }} />{name}</span><span><b>{signed(name === "Model 1" ? WORST.one : WORST.two)} mm</b></span></figcaption>{children}</figure>
);

export function models(c: Content, layout: string): Frame {
  const frame = {
    place: "Training", path: [WORST.id, "Models"], lit: "Model 2", open: { under: "Models", rows: ["Model 1", "Model 2"] },
    tabs: [[{ icon: BoxIcon, name: "Model 1" }], [{ icon: BoxIcon, name: "Model 2" }, { icon: Image, name: WORST.id, loose: true }]],
    simulated: "Simulated models and errors",
  };
  const by = "Error against calipers, mm";
  if (layout === "b")
    return {
      ...frame,
      body: (
        <div className="stack">
          <div className="two" style={{ flex: 1.15 }}>
            <div className="half bare"><Worst c={c} at={[250, 620, 1960, 1280]} models={["one"]} /></div>
            <div className="half bare"><Worst c={c} at={[250, 620, 1960, 1280]} models={["two"]} /></div>
          </div>
          <div className="half foot-panel"><div className="wide-left"><div className="named"><div className="head-keys"><PaneHead name={by} /><Keys /></div><Sized>{(w, h) => <Errors w={w} h={h} />}</Sized></div><div><Verdict /><Acts /></div></div></div>
        </div>
      ),
    };
  if (layout === "c")
    return {
      ...frame,
      body: (
        <>
          <div className="fill"><div className="canvas"><Worst c={c} at={[250, 600, 1960, 1420]} models={["one", "two"]} /><div className="float legend"><Keys /></div></div></div>
          <div className="pane panel big-panel"><PaneHead name={<b>Model 2</b>} n="against Model 1" /><Verdict /><Acts /><PaneHead name={by} /><Sized className="errors">{(w, h) => <Errors w={w} h={h} />}</Sized><PaneHead name="Outside 2 mm" n={missed.length} /><Rows /></div>
        </>
      ),
    };
  return {
    ...frame,
    body: (
      <>
        <div className="mid">
          <div className="head-keys"><PaneHead name={by} /><Keys /></div>
          <Sized className="errors">{(w, h) => <Errors w={w} h={h} />}</Sized>
          <div className="days">
            <Named name="Model 1" color={OLD}><Worst c={c} at={[250, 620, 1960, 1500]} models={["one"]} /></Named>
            <Named name="Model 2" color={NEW}><Worst c={c} at={[250, 620, 1960, 1500]} models={["two"]} /></Named>
          </div>
        </div>
        <div className="pane panel"><PaneHead name={<b>Model 2</b>} n="against Model 1" /><Verdict /><Acts /><PaneHead name="Outside 2 mm" n={missed.length} /><Rows /></div>
      </>
    ),
  };
}
