import { BoxIcon, ChevronsUpDown, Eraser, Image, type LucideIcon, Mountain, Rotate3d, Scissors, Spline, Tag } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { seeded } from "../content/build";
import type { Content } from "../content/types";

import { I, Who } from "./bits";
import { Hole, Ortho, Ruled, standing } from "./mosaic";
import { ASKED } from "./parts";
import { HELD } from "./project";
import { type Frame, PaneHead, Sized } from "./shell";

/** An invented point cloud in meters: a slope with grass, nine trees, and two stray points above the one in hand. */
type P = [x: number, y: number, z: number, kind: number];
const [GROUND, GRASS, OTHER, MINE, TUBE, STRAY] = [0, 1, 2, 3, 4, 5];
const slope = (x: number, y: number) => 0.05 * x + 0.02 * y + 0.05 * Math.sin(x * 1.3) * Math.cos(y * 0.9);
const TOP = 3.28;
const HIGH = 3.42;

const CLOUD: P[] = (() => {
  const rand = seeded(41);
  const normal = () => (rand() + rand() + rand() + rand() - 2) * 0.87;
  const all: P[] = [];
  for (let i = 0; i < 52000; i += 1) {
    const [x, y] = [(rand() - 0.5) * 20, (rand() - 0.42) * 22];
    const tall = rand() < 0.45 && Math.abs(((y + 2) % 4) - 2) < 1.5;
    all.push([x, y, slope(x, y) + (tall ? rand() * rand() * 0.3 : rand() * 0.02), tall ? GRASS : GROUND]);
  }
  for (let row = -1; row <= 1; row += 1)
    for (let col = -3; col <= 3; col += 1) {
      const mine = row === 0 && col === 0;
      if (row === 1 && col === -2) continue;
      const [cx, cy] = [col * 1.95 + (mine ? 0 : normal() * 0.08), row * 4 + (mine ? 0 : normal() * 0.1)];
      const base = slope(cx, cy);
      const tall = mine ? TOP : 2.5 + rand() * 1.1;
      const wide = mine ? 0.86 : 0.6 + rand() * 0.35;
      const kind = mine ? MINE : OTHER;
      const limbs = Array.from({ length: 15 }, () => ({ a: rand() * 6.283, from: 0.7 + rand() * 1.2, up: 0.45 + rand() * 0.55, out: 0.55 + rand() * 0.45 }));
      limbs[0] = { a: 0, from: 1.2, up: 1, out: 0.06 };
      for (let i = 0; i < 260; i += 1) { const a = rand() * 6.283; all.push([cx + Math.cos(a) * 0.04, cy + Math.sin(a) * 0.04, base + rand() * 1.7, kind]); }
      for (let i = 0; i < 420; i += 1) { const a = rand() * 6.283; all.push([cx + Math.cos(a) * 0.1, cy + Math.sin(a) * 0.1, base + rand() * 1.15, TUBE]); }
      for (let i = 0; i < (mine ? 11000 : 5200); i += 1) {
        const l = limbs[Math.floor(rand() * limbs.length)];
        const s = Math.sqrt(rand());
        const puff = 0.07 + 0.13 * s;
        const z = l.from + (tall - 0.12 - l.from) * l.up * s + normal() * puff * 0.75;
        all.push([cx + Math.cos(l.a) * wide * l.out * s + normal() * puff, cy + Math.sin(l.a) * wide * l.out * s + normal() * puff, base + Math.min(z, tall - rand() * 0.03), kind]);
      }
    }
  all.push([0.05, 0.02, slope(0, 0) + HIGH, STRAY], [0.07, 0.03, slope(0, 0) + HIGH - 0.02, STRAY]);
  return all;
})();

/** What was classified within a meter of the plant in hand. */
const round = CLOUD.filter((p) => Math.hypot(p[0], p[1]) < 1);
const held = (kind: number) => (kind === MINE ? CLOUD : round).filter((p) => p[3] === kind).length.toLocaleString("en-US");

const INK: Record<number, [number, number, number]> = { [GROUND]: [112, 98, 78], [GRASS]: [104, 116, 78], [OTHER]: [86, 100, 88], [MINE]: [120, 184, 126], [TUBE]: [196, 188, 168], [STRAY]: [255, 255, 255] };

/** Paint points on a canvas at the screen's own pixels. `place` gives a point's pixel, its depth and its size. */
function Points({ w, h, place }: { w: number; h: number; place: (p: P) => [number, number, number, number] | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = (ref.current as HTMLCanvasElement).getContext("2d") as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, w, h);
    const seen = CLOUD.flatMap((p) => { const at = place(p); return at ? [{ at, p }] : []; }).sort((a, b) => b.at[2] - a.at[2]);
    for (const { at: [x, y, far, size], p } of seen) {
      const high = Math.max(0, Math.min(1, (p[2] - 0.6) / 2.9));
      const lift = p[3] === MINE ? 0.5 + high * 0.75 : p[3] === STRAY ? 1 : Math.max(0.28, 1 - far);
      const [r, g, b] = INK[p[3]].map((v) => Math.min(255, v * lift));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, size, size);
    }
  }, [w, h, place]);
  return <canvas ref={ref} width={w} height={h} className="points filled" />;
}

const AZ = -0.62;
const EL = 0.2;
function camera(w: number, h: number, near = 8.6, aim = 1.55) {
  const f = Math.max(h * 1.72, w * 0.9);
  return (p: P): [number, number, number, number] | null => {
    const [x, y, z] = [p[0], p[1], p[2] - slope(0, 0) - aim];
    const [rx, ry] = [x * Math.cos(AZ) - y * Math.sin(AZ), x * Math.sin(AZ) + y * Math.cos(AZ)];
    const depth = near + ry * Math.cos(EL) - z * Math.sin(EL);
    if (depth < 5.9) return null;
    const up = ry * Math.sin(EL) + z * Math.cos(EL);
    const at: [number, number] = [w / 2 + (rx / depth) * f, h / 2 - (up / depth) * f];
    if (at[0] < 0 || at[0] > w || at[1] < 0 || at[1] > h) return null;
    return [at[0], at[1], Math.max(0, (depth - 5) / 17), p[3] === STRAY ? 4 : Math.max(1, 14 / depth)];
  };
}

/** The cloud with the plant in hand lit, its ground and its two possible tops. */
function Cloud({ w, h, near }: { w: number; h: number; near?: number }) {
  const eye = camera(w, h, near, 1.75);
  const [x, top] = (eye([0.06, 0.025, slope(0, 0) + HIGH - 0.01, STRAY]) ?? [0, 0]).map((v) => v + 2);
  return (
    <>
      <Points w={w} h={h} place={eye} />
      <svg width={w} height={h} className="plot over">
        <circle cx={x} cy={top} r={11} fill="none" stroke={ASKED} strokeWidth={1.75} />
        <text x={x + 18} y={top + 4} className="strong">2 points</text>
      </svg>
    </>
  );
}

/** A slice half a meter thick through the plant, with the ground line, the top as it is and the top below the stray points. */
function Slice({ w, h }: { w: number; h: number }) {
  const k = Math.min((h - 36) / 3.95, w / 6.4);
  const mid = w * 0.47;
  const x = (v: number) => mid + v * k;
  const y = (z: number) => h - 20 - (z - slope(0, 0) + 0.28) * k;
  const place = (p: P): [number, number, number, number] | null => (Math.abs(p[1]) < 0.28 && x(p[0]) > 0 && x(p[0]) < w ? [x(p[0]), y(p[2]), p[3] === MINE ? 0 : 0.35, p[3] === STRAY ? 4 : 1.8] : null);
  const zero = slope(0, 0);
  const arm = x(1.28);
  return (
    <>
      <Points w={w} h={h} place={place} />
      <svg width={w} height={h} className="plot over" aria-label="Slice">
        <path d={Array.from({ length: 101 }, (_, i) => -10 + i * 0.2).filter((v) => x(v) > -k && x(v) < w + k).map((v, i) => `${i ? "L" : "M"}${x(v)} ${y(slope(v, 0))}`).join("")} fill="none" stroke="#bd9a14" strokeWidth={2} />
        <line x1={x(-0.5)} x2={arm + 8} y1={y(zero + HIGH)} y2={y(zero + HIGH)} stroke={ASKED} strokeWidth={1.5} strokeDasharray="4 3" />
        <line x1={x(-0.5)} x2={arm + 8} y1={y(zero + TOP)} y2={y(zero + TOP)} stroke="#b9dcbc" strokeWidth={2} />
        <line x1={x(0)} x2={arm} y1={y(zero)} y2={y(zero)} stroke="#bd9a14" strokeWidth={1.5} strokeDasharray="4 3" /><line x1={arm} x2={arm} y1={y(zero)} y2={y(zero + TOP)} stroke="#b9dcbc" strokeWidth={1.5} />
        <circle cx={arm} cy={y(zero + TOP)} r={5} fill="#b9dcbc" stroke="#161616" strokeWidth={1.5} /><circle cx={arm} cy={y(zero)} r={5} fill="#bd9a14" stroke="#161616" strokeWidth={1.5} />
        <text x={arm + 14} y={y(zero + TOP) + 12} className="strong">{TOP} m</text><text x={arm + 14} y={y(zero + HIGH) - 3} className="soft">{HIGH} m</text>
        <text x={arm + 14} y={y(zero) + 13} className="soft">Ground at the trunk</text>
      </svg>
    </>
  );
}

/** The second tree of its plot, the one whose crown is as wide from above as in the points. */
const TREE = standing.filter((t) => t.plot === "F04")[1];
const CROWN = `Crown ${(TREE.r * 2 * 0.025).toFixed(1)} m wide`;
const Above = ({ wide }: { wide?: boolean }) => (wide ? (
  <Ruled text={9.5} numbers={false}>
    {(px) => <><Hole width={1.25} /><circle cx={TREE.x} cy={TREE.y} r={58} fill="none" stroke="#fff" strokeWidth={2.5} vectorEffect="non-scaling-stroke" /><text x={TREE.x + 58 + 6 * px} y={TREE.y + 5 * px} fontSize={14 * px} fontWeight={600} fill="#fff" stroke="#161616" strokeWidth={3 * px} paintOrder="stroke">F04</text></>}
  </Ruled>
) : (
  <Ortho at={[TREE.x - 95, TREE.y - 70, 190, 140]}>
    <circle cx={TREE.x} cy={TREE.y} r={TREE.r + 3} fill="none" stroke="#b9dcbc" strokeWidth={2} vectorEffect="non-scaling-stroke" /><path d={`M${TREE.x - 5} ${TREE.y}h10M${TREE.x} ${TREE.y - 5}v10`} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
  </Ortho>
));

const Height = () => (
  <div className="why">
    <span className="soft of">Plant height</span>
    <div className="big"><b>{TOP} m</b><span>{HIGH} m with 2 stray points</span></div>
    <p>From the ground at the trunk to the top of the crown. The 2 points are {Math.round((HIGH - TOP) * 100)} cm above it.</p>
    <div className="acts"><button type="button" className="go">Use {TOP} m</button><button type="button" className="go quiet">Keep {HIGH} m</button></div>
    <div className="kv wide"><span>Pole, Sep 15</span><span>3.30 m</span></div>
    <div className="kv wide"><span>Ground under it</span><span>{held(GROUND)} points</span></div>
  </div>
);
const CLASSES: [string, string, string][] = [["Plant", "#78b87e", held(MINE)], ["Ground", "#bd9a14", held(GROUND)], ["Grass", "#68744e", held(GRASS)], ["Guard tube", "#c4bca8", held(TUBE)], ["Stray", "#ffffff", held(STRAY)]];
const Classes = () => (
  <>
    <PaneHead name="Points within 1 m of it" />
    {CLASSES.map(([name, color, n], i) => <div key={name} className={`row ${i === 4 ? "on" : ""}`}><i className="dot1 filled" style={{ background: color }} />{name}<span className="n">{n}</span></div>)}
    <div className="made sorted"><Who />Classified by TCIP Agent</div>
  </>
);
const TOOLS: [LucideIcon, string, string][] = [[Rotate3d, "Orbit", "Orbit"], [Spline, "Select points", "Select"], [Tag, "Classify", "Classify"], [ChevronsUpDown, "Move the top", "Top"], [Mountain, "Move the ground", "Ground"], [Scissors, "Split from the next plant", "Split"], [Eraser, "Delete points", "Delete"]];
const Tools = ({ named }: { named?: boolean }) => <div className={`tools over ${named ? "named-tools" : ""}`}>{TOOLS.map(([icon, name, word], i) => <button type="button" key={name} aria-label={name} className={`act ${i === 0 ? "on" : ""}`}><I as={icon} />{named && <span>{word}</span>}</button>)}</div>;
const View = ({ name, n, children, cls = "" }: { name: string; n?: string; children: React.ReactNode; cls?: string }) => (
  <figure className={`day-photo view ${cls}`}><figcaption><span>{name}</span><span>{n}</span></figcaption><div className="canvas">{children}</div></figure>
);

export function cloud(_: Content, layout: string): Frame {
  const frame = {
    place: "Results", path: ["F04", "Points, Sep 14"], lit: "Points, Sep 14", open: { under: "Dates", rows: ["Apr 22", "Jun 18", "Sep 14", `  Images, ${HELD.mosaic.perDate}`, "  Mosaic, Sep 14", "  Points, Sep 14"] },
    tabs: [[{ icon: BoxIcon, name: "Points, Sep 14" }], [{ icon: Image, name: "F04" }]], simulated: "Simulated points and mosaic, 3D is not built",
  };
  if (layout === "b")
    return {
      ...frame,
      share: [1.35, 1],
      under: <Classes />,
      body: (
        <div className="two">
          <div className="half bare"><div className="canvas"><Sized>{(w, h) => <Cloud w={w} h={h} />}</Sized><Tools /></div></div>
          <div className="half bare col">
            <View name="Slice" n="0.5 m thick" cls="grow"><Sized>{(w, h) => <Slice w={w} h={h} />}</Sized></View>
            <div className="duo cloud-duo"><Height /><View name="From above" n={CROWN}><Above /></View></div>
          </div>
        </div>
      ),
    };
  if (layout === "c")
    return {
      ...frame,
      body: (
        <>
          <div className="deep">
            <div className="fill"><div className="canvas"><Sized>{(w, h) => <Cloud w={w} h={h} near={8.4} />}</Sized><Tools /><div className="float corner"><Above wide /></div></div></div>
            <View name="Slice" n="0.5 m thick" cls="along-slice"><Sized>{(w, h) => <Slice w={w} h={h} />}</Sized></View>
          </div>
          <div className="pane panel"><PaneHead name={<b>F04</b>} n="Tree 2 of 5, accession 14" /><Height /><Classes /><div className="space" /><div className="peek"><View name="From above" n={CROWN}><Above /></View></div></div>
        </>
      ),
    };
  return {
    ...frame,
    body: (
      <>
        <div className="quad">
          <View name="Points" n="F04, tree 2 of 5"><Sized>{(w, h) => <Cloud w={w} h={h} near={8.4} />}</Sized><Tools named /></View>
          <View name="Slice" n="0.5 m thick"><Sized>{(w, h) => <Slice w={w} h={h} />}</Sized></View>
          <View name="From above" n={CROWN}><Above /></View>
          <View name="Field" n="Mosaic, Sep 14"><Above wide /></View>
        </div>
        <div className="pane panel"><PaneHead name={<b>F04</b>} n="Tree 2 of 5, accession 14" /><Height /><Classes /></div>
      </>
    ),
  };
}
