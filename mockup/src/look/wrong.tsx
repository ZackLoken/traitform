import { CornerDownRight, EyeOff, Image, LineChart, MapPinned, Table2 } from "lucide-react";

import type { Content } from "../content/types";

import { I, Made } from "./bits";
import { crossing, dayName, GROWN, type Grown, median, off, sisters } from "./field";
import { ASKED, counted, DayPhoto, Gem, plant, Season, signed, Sisters, Soon, Values } from "./parts";
import { type Frame, PaneHead, Sized } from "./shell";

const dayOf = (b: Grown) => (b.day === null ? "" : dayName(b.day));
/** Which photo is taken as which day's of the two plants. Their shares are counted on them. */
type Shot = [day: number, photo: number];
const FILED: Record<"B01" | "B02", Shot[]> = { B01: [[0, 1], [26, 2], [35, 4], [41, 7]], B02: [[26, 3], [41, 6]] };
const MOVED = FILED.B01[2];
const OTHER = 6;

/** The planting with the two plants as they are filed, and the day each would have with the one photo moved. */
function filed(c: Content) {
  const read = (id: string, shots: Shot[]): Grown => {
    const [days, share] = [shots.map(([d]) => d), shots.map(([, n]) => counted(c, c.photos[n]).part)];
    return { ...plant(id), days, share, day: crossing(share, 5, days), blank: undefined };
  };
  const [of, next] = [read("B01", FILED.B01), read("B02", FILED.B02)];
  const then = { B01: read("B01", FILED.B01.filter((s) => s !== MOVED)).day as number, B02: read("B02", [...FILED.B02, MOVED].sort((a, b) => a[0] - b[0])).day as number };
  return { of, next, then, all: GROWN.map((b) => (b.id === of.id ? of : b.id === next.id ? next : b)) };
}
type Filed = ReturnType<typeof filed>;

const Choose = () => (
  <div className="acts">
    <button type="button" className="go"><I as={CornerDownRight} />Reassign to B02</button>
    <button type="button" className="go quiet"><I as={EyeOff} />Exclude</button>
  </div>
);
const Then = ({ f }: { f: Filed }) => <p className="soft then"><Soon />B01 would be {dayName(f.then.B01)}, B02 {dayName(f.then.B02)}</p>;
const Why = ({ c, f, acts = true }: { c: Content; f: Filed; acts?: boolean }) => (
  <div className="why">
    <span className="soft of">{c.traits[0].name}, when 5% are {c.subjects[0].values[2].name}</span>
    <div className="big"><b>{dayOf(f.of)}</b><span>estimated between two images</span></div>
    <p>{off(f.of)} days later than its accession. The Mar 18 image is 5.8&nbsp;m from B01 and 0.7&nbsp;m from B02, which has none that day.</p>
    {acts && <><Choose /><Then f={f} /></>}
    <Made model="Model 2" labels="Reviewed Mar 27" by={c.person} />
  </div>
);
const Same = ({ f }: { f: Filed }) => (
  <Sized className="same">{(w, h) => <Sisters w={w} h={h} rows={[{ of: f.of, now: f.of.day as number, then: f.then.B01 }, { of: f.next, now: f.next.day as number, then: f.then.B02 }]} />}</Sized>
);

/** The plants around this one and the place each image was taken, in meters. */
function Place({ w, h }: { w: number; h: number }) {
  const m = Math.min(w / 11, h / 13.5);
  const [x, y] = [(v: number) => w / 2 + (v - 3.1) * m, (v: number) => h / 2 + v * m];
  const near: [string, number, number][] = [["A01", 0, -4.6], ["A02", 6.2, -4.6], ["B01", 0, 0], ["B02", 6.2, 0], ["C01", 0, 4.6], ["C02", 6.2, 4.6]];
  const shot: [number, number][] = [[0.5, 0.4], [-0.4, 0.2], [5.7, 0.55], [0.1, 0.5]];
  return (
    <svg width={w} height={h} className="plot" aria-label="Image locations">
      {near.map(([id, px, py]) => (
        <g key={id}>
          <circle cx={x(px)} cy={y(py)} r={m * 1.05} fill={id === "B01" ? "#2c3a2e" : "#2c2c2c"} stroke={id === "B01" ? "#8fb593" : "none"} strokeWidth={1.5} />
          <text x={x(px)} y={y(py) - m * 1.25} textAnchor="middle" className={id[0] === "B" ? "ink" : ""}>{id}</text>
        </g>
      ))}
      <line x1={x(0)} y1={y(0)} x2={x(shot[2][0])} y2={y(shot[2][1])} stroke={ASKED} strokeWidth={1.25} strokeDasharray="4 3" />
      {shot.map(([px, py], i) => <rect key={i} x={x(px) - 4} y={y(py) - 4} width={8} height={8} rx={2} fill={i === 2 ? ASKED : "#8fb593"} />)}
      <text x={x(2.9)} y={y(0.3) - 8} textAnchor="middle" className="soft">5.8 m</text>
    </svg>
  );
}

function Plants({ f: { of, all }, take }: { f: Filed; take: number }) {
  const rows = all.filter((b) => b.day !== null).sort((a, b) => Math.abs(off(b, all) as number) - Math.abs(off(a, all) as number)).slice(0, take);
  const open = all.filter((b) => b.blank);
  return (
    <div className="list">
      <div className="tr4 th"><span>Plant</span><span>Accession</span><span>Date</span><span>Off by</span></div>
      {rows.map((b) => (
        <div key={b.id} className={`tr4 ${b.id === of.id ? "on" : ""}`}><span>{b.id}</span><span>{b.accession}</span><span>{dayOf(b)}</span><span>{signed(off(b, all) as number)}</span></div>
      ))}
      <div className="row head"><I as={Table2} />All {all.length} plants</div>
      <div className="row head">No date<span className="n">{open.length}</span></div>
      {open.map((b) => <div key={b.id} className="tr4 open"><span>{b.id}</span><span className="reason">{b.blank}</span></div>)}
    </div>
  );
}

const Next = ({ c, day }: { c: Content; day: string }) => <DayPhoto c={c} photo={c.photos[OTHER]} day={day} />;

export function wrong(c: Content, layout: string): Frame {
  const f = filed(c);
  const { of, then, all } = f;
  const name = c.traits[0].name;
  const by = `${c.subjects[0].values[2].name} by image date`;
  const days = FILED.B01.map((s) => ({ photo: c.photos[s[1]], day: dayName(s[0]), asked: s === MOVED }));
  const frame = {
    place: "Results", path: ["Row B", "B01"], lit: "Mar 18", open: { under: "Plants", rows: ["B01", ...days.map((d) => `  ${d.day}`), "B02", "B03", "B04"] },
    tabs: [[{ icon: Image, name: "B01, Mar 18" }, { icon: Table2, name: c.traits[0].name }], [{ icon: Image, name: "B02, Mar 24" }]],
    simulated: "Simulated plants and dates", soon: true,
  };
  if (layout === "b")
    return {
      ...frame,
      body: (
        <div className="stack">
          <div className="two" style={{ flex: 1.5 }}>
            <div className="half bare"><DayPhoto c={c} photo={c.photos[4]} day="" at={[0, 620, 2400, 2000]} width={2} /></div>
            <div className="half bare"><DayPhoto c={c} photo={c.photos[OTHER]} day="" at={[0, 620, 2400, 2000]} width={2} /></div>
          </div>
          <div className="half foot-panel">
            <div className="tabs with-keys"><button type="button" className="tab on"><I as={LineChart} />Season</button><button type="button" className="tab"><I as={Table2} />Plants</button><button type="button" className="tab"><I as={MapPinned} />Image locations</button><Values c={c} /></div>
            <div className="thirds">
              <div className="named"><PaneHead name={by} /><Sized>{(w, h) => <Season of={of} w={w} h={h} />}</Sized></div>
              <div className="named"><PaneHead name={`${name} by accession`} /><Same f={f} /></div>
              <Why c={c} f={f} />
            </div>
          </div>
        </div>
      ),
    };
  if (layout === "c") {
    const row = all.filter((b) => b.row === 1);
    const mid = Math.ceil(median(row.flatMap((b) => (b.day === null ? [] : [b.day]))));
    return {
      ...frame,
      body: (
        <>
          <div className="deep">
            <div className="days">
              {days.map((d) => (
                <DayPhoto key={d.day} c={c} {...d}>{d.asked && <div className="on-photo"><span>0.7 m from B02</span><Choose /></div>}</DayPhoto>
              ))}
            </div>
            <div className="head-keys"><PaneHead name={`${name}, row B`} /><span className="soft">Later is lower</span><Values c={c} /></div>
            <Sized className="along">
              {(w, h) => {
                const dx = (w - 52) / row.length;
                const y = (d: number) => 22 + ((Math.ceil(d) - 19) / 18) * (h - 52);
                return (
                  <svg width={w} height={h} className="plot">
                    {(h > 90 ? [27, 32, 37] : [27, 37]).map((d) => <text key={d} x={w - 46} y={y(d) + 4}>{dayName(d)}</text>)}
                    <line x1={0} x2={w - 52} y1={y(mid)} y2={y(mid)} stroke="#3c3c3a" />
                    {row.map((b) => {
                      const [cx, ours] = [(b.col + 0.5) * dx, b.id === of.id || b.id === "B02"];
                      return (
                        <g key={b.id}>
                          {b.id === of.id && <rect x={1} y={0} width={dx - 2} height={h} rx={8} fill="#2c3a2e" />}
                          {b.day !== null && <Gem x={cx} y={y(b.day)} r={4} fill={ours ? ASKED : "#8f8f8b"} />}
                          {ours && <Gem x={cx} y={y(b.id === "B02" ? then.B02 : then.B01)} open />}
                          {b.day !== null && ours && <text x={cx + 10} y={y(b.day) + 4} className="strong">{dayOf(b).replace("Mar ", "")}</text>}
                          <text x={cx} y={h - 4} textAnchor="middle" className={ours ? "ink" : ""}>{b.id}</text>
                        </g>
                      );
                    })}
                  </svg>
                );
              }}
            </Sized>
          </div>
          <div className="pane panel">
            <PaneHead name={<b>B01</b>} n={`Accession ${of.accession}`} />
            <Why c={c} f={f} acts={false} />
            <PaneHead name={`${name} by accession`} />
            <Same f={f} />
            <Then f={f} />
            <PaneHead name="B02, the next image" />
            <div className="peek"><Next c={c} day="Mar 24" /></div>
          </div>
        </>
      ),
    };
  }
  return {
    ...frame,
    body: (
      <>
        <div className="pane" style={{ width: 252 }}><PaneHead name={c.traits[0].name} n={GROWN.length} /><Plants f={f} take={15} /></div>
        <div className="mid">
          <div className="head-keys"><PaneHead name={by} /><Values c={c} /></div>
          <Sized className="season">{(w, h) => <Season of={of} w={w} h={h} columns={days.length} />}</Sized>
          <div className="days">{days.map((d) => <DayPhoto key={d.day} c={c} {...d} />)}</div>
          <div className="second">
            <div className="sis"><PaneHead name={`${name} by accession`} n={`${sisters(of).length + 1} plants each`} /><Same f={f} /></div>
            <div className="days"><figure className="day-photo"><figcaption><span>B02, Mar 18</span></figcaption><div className="empty-slot">No image</div></figure><Next c={c} day="Mar 24" /></div>
          </div>
        </div>
        <div className="pane panel">
          <PaneHead name={<b>B01</b>} n={`Accession ${of.accession}`} />
          <Why c={c} f={f} />
          <div className="space" />
          <PaneHead name="Image locations" />
          <Sized className="map">{(w, h) => <Place w={w} h={h} />}</Sized>
        </div>
      </>
    ),
  };
}
