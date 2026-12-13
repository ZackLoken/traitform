import { along, branchesOf, type Capture, type Image, index, noise, type Plant, shownOn, type Program, seed, seenOn, spread, type Subject, type Thing, thingsOn, truthOf, wholeValue, cropOn, spotsOn, type Orchard, placeOn, crownOf, sizeOfImage } from "../program";

/** Pictures drawn by code: each scene looks like what it stands for, and its things lie where the labels will be. */

type Ctx = CanvasRenderingContext2D;
interface Scene { ctx: Ctx; w: number; h: number; s: number; p: Program; c: Capture; image: Image; fine: boolean }

/** A color from its parts. */
const rgb = (r: number, g: number, b: number, a = 1): string => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
/** Fill an ellipse. */
const disc = (ctx: Ctx, x: number, y: number, rx: number, ry = rx, turn = 0): void => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), turn, 0, 7); ctx.fill(); };
/** Fill the picture with a gradient from top to bottom. */
const wash = ({ ctx, w, h }: Scene, stops: [number, string][]): void => { const g = ctx.createLinearGradient(0, 0, 0, h); for (const [at, color] of stops) g.addColorStop(at, color); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); };
/** Soft patches behind what is in focus. */
function blur({ ctx, w, h, s, fine }: Scene, colors: string[], from: number, to: number, n = 60): void {
  for (let i = 0; i < (fine ? n : n / 2); i += 1) {
    const [x, y, r] = [noise(s, i, 31) * w, h * (from + noise(s, i, 32) * (to - from)), w * (0.03 + noise(s, i, 33) * 0.1)];
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const color = colors[i % colors.length];
    g.addColorStop(0, color);
    g.addColorStop(1, color.replace(/[\d.]+\)$/, "0)"));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
/** Blades of grass from a height down to the bottom of the picture. */
function grass({ ctx, w, h, s, fine }: Scene, from: number, n = 1800): void {
  ctx.lineWidth = w * 0.0016;
  for (let i = 0; i < (fine ? n : n / 5); i += 1) {
    const [x, t] = [noise(s, i, 41) * w, noise(s, i, 42)];
    const y = h * (from + t * (1 - from));
    const long = h * (0.012 + 0.035 * t);
    ctx.strokeStyle = rgb(70 + noise(s, i, 43) * 70, 88 + noise(s, i, 44) * 62, 44 + noise(s, i, 45) * 30, 0.75);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + spread(s, i, 46) * long * 0.3, y - long * 0.6, x + spread(s, i, 47) * long * 0.6, y - long); ctx.stroke();
  }
}
/** The things on the image of every subject that is drawn and that a test holds. */
const things = ({ p, c, image }: Scene, test: (s: Subject) => boolean): Thing[] => p.subjects.filter((x) => x.scene === c.scene && x.crop === cropOn(p, c) && x.lies !== "whole image" && test(x)).flatMap((x) => thingsOn(p, c, image, x));
/** A limb along some points, thinning toward its end. */
const limb = (ctx: Ctx, points: [number, number][], wide: number, color: string): void => {
  ctx.strokeStyle = color; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (let i = 1; i < points.length; i += 1) { ctx.lineWidth = wide * (1 - (i / points.length) * 0.7); ctx.beginPath(); ctx.moveTo(...points[i - 1]); ctx.lineTo(...points[i]); ctx.stroke(); }
};

/** A drawn picture of a branch with what grows on it. */
function branch(v: Scene): void {
  const { ctx, w, h, s, image, fine } = v;
  const cold = noise(s, 1, 61);
  wash(v, [[0, rgb(176 + cold * 20, 186 + cold * 14, 196)], [0.62, rgb(150, 156, 152)], [1, rgb(112, 112, 88)]]);
  blur(v, ["rgba(120,112,96,0.30)", "rgba(196,200,204,0.30)", "rgba(92,96,70,0.28)"], 0.2, 1, 80);
  for (let i = 0; i < 16; i += 1) { ctx.globalAlpha = 0.28; limb(ctx, [[noise(s, i, 62) * w, h], [noise(s, i, 62) * w + spread(s, i, 63) * w * 0.1, h * 0.5], [noise(s, i, 64) * w, -20]], w * 0.006, "#6f6658"); }
  ctx.globalAlpha = 1;
  const lines = branchesOf(image, [w, h]);
  lines.forEach((line, b) => {
    limb(ctx, line.map(([x, y]) => [x + w * 0.002, y + w * 0.003]), w * 0.017, "#3f362d");
    limb(ctx, line, w * 0.0145, "#75655a");
    if (fine) limb(ctx, line.map(([x, y]) => [x - w * 0.001, y - w * 0.003]), w * 0.004, "#a4937f");
    for (let i = 0; i < 7; i += 1) {
      const [x, y] = along(line, 0.1 + i * 0.13);
      const up = noise(s, b * 7 + i, 65) > 0.4 ? -1 : 1;
      const end: [number, number] = [x + spread(s, b * 7 + i, 66) * w * 0.09, y + up * h * (0.025 + noise(s, i, 67) * 0.05)];
      limb(ctx, [[x, y], [(x + end[0]) / 2 + w * 0.008, (y + end[1]) / 2], end], w * 0.005, "#6b5b4c");
      ctx.fillStyle = "#8a6a4c"; disc(ctx, end[0], end[1], w * 0.0042, w * 0.0062);
    }
  });
  const ink = [[128, 128, 84], [176, 146, 72], [206, 178, 84]];
  for (const x of things(v, () => true)) {
    const [r, g, b] = ink[Math.max(0, x.value)];
    ctx.save(); ctx.translate(x.x, x.y); ctx.rotate(x.turn);
    ctx.strokeStyle = "#5c4c3c"; ctx.lineWidth = w * 0.002; ctx.beginPath(); ctx.moveTo(0, -x.h * 1.12); ctx.lineTo(0, -x.h * 0.9); ctx.stroke();
    const body = ctx.createLinearGradient(-x.w, 0, x.w, 0);
    body.addColorStop(0, rgb(r * 0.62, g * 0.6, b * 0.55)); body.addColorStop(0.4, rgb(r, g, b)); body.addColorStop(1, rgb(r * 0.7, g * 0.68, b * 0.6));
    ctx.fillStyle = body; ctx.beginPath(); ctx.roundRect(-x.w, -x.h, x.w * 2, x.h * 2, x.w); ctx.fill();
    if (fine) {
      ctx.strokeStyle = rgb(r * 0.5, g * 0.48, b * 0.36, 0.6); ctx.lineWidth = w * 0.0009;
      for (let y = -x.h * 0.9; y < x.h * 0.95; y += x.w * 0.55) { ctx.beginPath(); ctx.moveTo(-x.w * 0.95, y); ctx.quadraticCurveTo(0, y + x.w * 0.6, x.w * 0.95, y - x.w * 0.1); ctx.stroke(); }
    }
    ctx.restore();
  }
}

/** A drawn picture of stems with what grows on them. */
function stems(v: Scene): void {
  const { ctx, w, s, fine } = v;
  wash(v, [[0, "#8fa08a"], [0.45, "#6f8063"], [0.75, "#7c7a4e"], [1, "#5d5634"]]);
  blur(v, ["rgba(92,122,72,0.5)", "rgba(150,170,130,0.35)", "rgba(70,90,52,0.45)"], 0, 0.6, 90);
  const marks = things(v, (x) => x.lies === "point");
  const sick = things(v, (x) => x.lies === "polygon");
  const rated = v.p.subjects.find((x) => x.scene === "stems" && x.lies === "whole image" && x.crop === cropOn(v.p, v.c));
  const worse = rated ? Math.max(0, seenOn(v.p, v.c, v.image, rated).by.findIndex((n) => n > 0)) / Math.max(1, rated.values.length - 1) : 0;
  for (const [i, x] of marks.entries()) {
    const lean = (x.x / w - 0.5) * 0.9 + spread(s, i, 71) * 0.12;
    const line = Array.from({ length: 9 }, (_, k): [number, number] => [x.x + lean * w * 0.42 * (k / 8) ** 1.3 + spread(s, i * 9 + k, 72) * w * 0.006, x.y - (x.y + 40) * (k / 8)]);
    limb(ctx, line.map(([a, b]) => [a + w * 0.005, b]), w * 0.028, "#453c31");
    limb(ctx, line, w * 0.0245, ["#8a7b69", "#7d705f", "#978771"][i % 3]);
    if (noise(s, i, 74) < worse) { const [from, long] = [noise(s, i, 75) * 0.4, 0.14 + worse * 0.4]; const part = Array.from({ length: 8 }, (_, k) => along(line, Math.min(1, from + (k / 7) * long))); limb(ctx, part, w * 0.026, "#33281f"); limb(ctx, part, w * 0.012, "#6a4c33"); }
    if (fine) for (let k = 0; k < 14; k += 1) { const [a, b] = along(line, noise(s, i * 20 + k, 73)); ctx.fillStyle = "rgba(214,204,184,0.5)"; disc(ctx, a, b, w * 0.004, w * 0.0012); }
  }
  for (const x of sick) {
    ctx.fillStyle = "#57432f"; outline(ctx, x); ctx.fill();
    ctx.fillStyle = "#2b211a"; disc(ctx, x.x, x.y, x.w * 0.62, x.h * 0.72, x.turn);
    if (fine) for (let k = 0; k < 9; k += 1) { ctx.fillStyle = "#171210"; disc(ctx, x.x + spread(x.seed, k, 1) * x.w * 0.5, x.y + (k / 8 - 0.5) * x.h * 1.5, x.w * 0.14, x.w * 0.2); }
  }
  blur(v, ["rgba(86,128,62,0.5)", "rgba(118,158,82,0.36)"], 0, 0.16, 24);
  grass(v, 0.84, 1500);
}
/** Trace the outline of a thing. */
function outline(ctx: Ctx, x: Thing): void { ctx.beginPath(); (x.outline ?? []).forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.closePath(); }

/** A ruler down the left of a bench picture, a centimeter to a long mark. */
function ruler({ ctx, w, h, fine }: Scene): void {
  ctx.fillStyle = "#d8d4c4"; ctx.fillRect(w * 0.035, h * 0.06, w * 0.075, h * 0.88);
  ctx.fillStyle = "#24221d"; ctx.font = `${w * 0.02}px Archivo`;
  const cm = w * 0.048;
  for (let i = 0; i * cm < h * 0.86; i += 1) {
    ctx.fillRect(w * 0.035, h * 0.07 + i * cm, w * 0.03, w * 0.0018);
    if (fine) { for (let k = 1; k < 10; k += 1) ctx.fillRect(w * 0.035, h * 0.07 + (i + k / 10) * cm, w * (k === 5 ? 0.02 : 0.012), w * 0.0009); ctx.fillText(String(i), w * 0.07, h * 0.076 + i * cm); }
  }
}
/** A drawn picture of nuts on a bench. */
function nuts(v: Scene): void {
  const { ctx, w, h } = v;
  wash(v, [[0, "#3d4347"], [1, "#2f3437"]]);
  ctx.fillStyle = "#c9c6bb"; ctx.beginPath(); ctx.roundRect(w * 0.13, h * 0.14, w * 0.82, h * 0.8, w * 0.02); ctx.fill();
  ctx.strokeStyle = "#a8a598"; ctx.lineWidth = w * 0.006; ctx.stroke();
  ruler(v);
  for (const x of things(v, () => true)) {
    ctx.fillStyle = "rgba(40,36,28,0.35)"; disc(ctx, x.x + x.w * 0.14, x.y + x.h * 0.16, x.w, x.h, x.turn);
    const g = ctx.createRadialGradient(x.x - x.w * 0.35, x.y - x.h * 0.4, x.w * 0.1, x.x, x.y, x.w * 1.15);
    const blank = x.value === 1;
    g.addColorStop(0, blank ? "#c9a679" : "#b57b45"); g.addColorStop(0.6, blank ? "#a3835c" : "#84501f"); g.addColorStop(1, blank ? "#6d5539" : "#4b2c12");
    ctx.fillStyle = g; outline(ctx, x); ctx.fill();
    ctx.save(); ctx.translate(x.x, x.y); ctx.rotate(x.turn); ctx.fillStyle = "#c6a679"; disc(ctx, 0, x.h * 0.62, x.w * 0.52, x.h * 0.24);
    ctx.strokeStyle = "rgba(50,28,10,0.35)"; ctx.lineWidth = w * 0.0012; for (let k = -3; k <= 3; k += 1) { ctx.beginPath(); ctx.moveTo(k * x.w * 0.1, -x.h * 0.9); ctx.quadraticCurveTo(k * x.w * 0.3, 0, k * x.w * 0.16, x.h * 0.4); ctx.stroke(); } ctx.restore();
  }
}
/** A drawn picture of fruit on a bench. */
function fruit(v: Scene): void {
  const { ctx, p, c, image } = v;
  wash(v, [[0, "#8d9296"], [1, "#767b7f"]]);
  ruler(v);
  const held = p.subjects.find((x) => x.scene === "fruit" && x.lies === "whole image");
  const firm = held ? wholeValue(p, c, image, held, null) : 1;
  for (const x of things(v, () => true)) {
    ctx.fillStyle = "rgba(30,30,30,0.3)"; disc(ctx, x.x + x.w * 0.1, x.y + x.h * 0.14, x.w * 1.02, x.h);
    const g = ctx.createRadialGradient(x.x - x.w * 0.3, x.y - x.h * 0.35, x.w * 0.08, x.x, x.y, x.w * 1.1);
    g.addColorStop(0, "#f6b06a"); g.addColorStop(0.45, "#e0762c"); g.addColorStop(1, "#9c4412");
    ctx.fillStyle = g; outline(ctx, x); ctx.fill();
    for (let k = 0; k < 4; k += 1) {
      const a = x.turn + (k * Math.PI) / 2;
      const r = x.w * (0.34 + firm * 0.06);
      ctx.fillStyle = k % 2 ? "#7d7b4a" : "#8f8a55"; ctx.beginPath(); ctx.moveTo(x.x, x.y); ctx.quadraticCurveTo(x.x + Math.cos(a - 0.7) * r, x.y + Math.sin(a - 0.7) * r, x.x + Math.cos(a) * r * 1.5, x.y + Math.sin(a) * r * 1.5); ctx.quadraticCurveTo(x.x + Math.cos(a + 0.7) * r, x.y + Math.sin(a + 0.7) * r, x.x, x.y); ctx.fill();
    }
    ctx.fillStyle = "#57512f"; disc(ctx, x.x, x.y, x.w * 0.09);
  }
}

/** A drawn picture of one tree. */
function tree(v: Scene): void {
  const { ctx, w, h, s, fine } = v;
  wash(v, [[0, "#b7c9d6"], [0.6, "#cbd3cf"], [0.8, "#8c9a62"], [1, "#5f6d3a"]]);
  grass(v, 0.82, 1200);
  limb(ctx, [[w * 0.5, h * 0.92], [w * 0.49, h * 0.7], [w * 0.52, h * 0.5]], w * 0.05, "#5b4d3f");
  const n = fine ? 1500 : 420;
  for (let i = 0; i < n; i += 1) {
    const a = noise(s, i, 81) * 6.283;
    const d = Math.sqrt(noise(s, i, 82));
    const [x, y] = [w * 0.5 + Math.cos(a) * d * w * 0.42, h * 0.4 + Math.sin(a) * d * h * 0.34];
    const light = 0.62 + (1 - (y / h) * 1.4) * 0.5 + noise(s, i, 83) * 0.3;
    ctx.fillStyle = rgb(74 * light, 112 * light, 46 * light, 0.95);
    disc(ctx, x, y, w * (fine ? 0.02 : 0.035), w * (fine ? 0.0075 : 0.016), noise(s, i, 84) * 3);
  }
  for (const x of things(v, () => true)) {
    ctx.strokeStyle = x.value === 1 ? "#a88b48" : "#b6c86c"; ctx.lineWidth = w * 0.0012;
    if (fine) for (let k = 0; k < 18; k += 1) { const a = (k / 18) * 6.283; ctx.beginPath(); ctx.moveTo(x.x, x.y); ctx.lineTo(x.x + Math.cos(a) * x.w * 1.35, x.y + Math.sin(a) * x.w * 1.35); ctx.stroke(); }
    ctx.fillStyle = x.value === 1 ? "#b1904a" : "#a9bf5c"; disc(ctx, x.x, x.y, x.w * 0.92);
    if (x.value === 1) { ctx.fillStyle = "#4b2a14"; disc(ctx, x.x, x.y + x.w * 0.1, x.w * 0.4, x.w * 0.5); }
  }
}
/** A drawn picture of a row of plants. */
function row(v: Scene): void {
  const { ctx, w, h, p, c, image, fine } = v;
  wash(v, [[0, "#c2d0da"], [0.32, "#b9c4bd"], [0.36, "#6f8150"], [0.78, "#66743d"], [1, "#4c5630"]]);
  const own = shownOn(p, image);
  const shape = p.subjects.find((x) => x.scene === "row" && x.lies === "whole image");
  const habit = shape ? Math.min(2, Math.max(0, seenOn(p, c, image, shape).by.findIndex((n) => n > 0))) : 1;
  own.forEach((x, k) => {
    const mid = w * ((k + 0.5) / own.length);
    const wide = w / own.length / 2 * [0.55, 0.85, 0.8][habit];
    const base = seed(x.id);
    if (x.state === "dead") { for (let i = 0; i < 6; i += 1) limb(ctx, [[mid, h * 0.82], [mid + spread(base, i, 1) * wide * 0.4, h * 0.6], [mid + spread(base, i, 2) * wide, h * 0.42]], w * 0.006, "#6a5d4d"); return; }
    for (let i = 0; i < 9; i += 1) limb(ctx, [[mid, h * 0.82], [mid + spread(base, i, 3) * wide * 0.5, h * 0.6]], w * 0.006, "#5b4a38");
    for (let i = 0; i < (fine ? 620 : 160); i += 1) {
      const [a, d] = [noise(base, i, 4) * 6.283, Math.sqrt(noise(base, i, 5))];
      const [lx, ly] = [mid + Math.cos(a) * d * wide, h * 0.56 + Math.sin(a) * d * h * 0.24 + (habit === 2 ? Math.abs(Math.cos(a) * d) * h * 0.07 : 0)];
      const light = 0.7 + noise(base, i, 6) * 0.45 - (ly / h - 0.3) * 0.4;
      ctx.fillStyle = rgb(92 * light, 132 * light, 58 * light); disc(ctx, lx, ly, w * (fine ? 0.011 : 0.018), w * (fine ? 0.0075 : 0.012), a);
    }
  });
  for (const x of things(v, (y) => y.lies === "box")) for (let k = 0; k < (fine ? 9 : 3); k += 1) { ctx.fillStyle = ["#9db257", "#e4df8c", "#b98e58"][Math.max(0, x.value)]; disc(ctx, x.x + (k % 2 ? 1 : -1) * x.w * 0.4, x.y - x.h + (k / 8) * x.h * 2, x.w * 0.5); }
  grass(v, 0.8, 1500);
}
/** A drawn picture of a cluster of fruit. */
function cluster(v: Scene): void {
  const { ctx, w, h, fine } = v;
  wash(v, [[0, "#5d7448"], [1, "#2f4226"]]);
  blur(v, ["rgba(134,168,92,0.5)", "rgba(52,74,38,0.6)", "rgba(168,190,130,0.3)"], 0, 1, 90);
  for (const x of [0.3, 0.7]) limb(ctx, [[w * x, -20], [w * x + w * 0.004, h * 0.4], [w * x, h * 0.9]], w * 0.007, "#8ba35c");
  const ink: [string, string, string][] = [["#f19a86", "#c22a21", "#6d100d"], ["#6b6880", "#26222f", "#0c0a10"], ["#f4f1d8", "#d9d6a6", "#a09a62"]];
  for (const x of things(v, (y) => y.lies === "polygon")) {
    const [a, b, c] = ink[Math.max(0, x.value)];
    const g = ctx.createRadialGradient(x.x - x.w * 0.35, x.y - x.h * 0.4, x.w * 0.05, x.x, x.y, x.w);
    g.addColorStop(0, a); g.addColorStop(0.5, b); g.addColorStop(1, c); ctx.fillStyle = g; outline(ctx, x); ctx.fill();
    if (fine) { ctx.fillStyle = "#3f3623"; disc(ctx, x.x, x.y + x.h * 0.92, x.w * 0.16, x.w * 0.22); ctx.fillStyle = "rgba(255,255,255,0.75)"; disc(ctx, x.x - x.w * 0.34, x.y - x.h * 0.4, x.w * 0.12); }
  }
}

/** The outline of a lobed leaf about its middle, a unit high. */
const LOBES: [number, number][] = [[0, 0.46], [-0.12, 0.4], [-0.3, 0.45], [-0.42, 0.3], [-0.37, 0.2], [-0.5, 0.1], [-0.52, -0.08], [-0.4, -0.12], [-0.3, -0.1], [-0.27, -0.28], [-0.16, -0.42], [0, -0.54], [0.16, -0.42], [0.27, -0.28], [0.3, -0.1], [0.4, -0.12], [0.52, -0.08], [0.5, 0.1], [0.37, 0.2], [0.42, 0.3], [0.3, 0.45], [0.12, 0.4]];
/** A drawn picture of leaves on a bench. */
function leaf(v: Scene): void {
  const { ctx, w, h, s, p, c, image, fine } = v;
  wash(v, [[0, "#b9bdbd"], [1, "#a4a8a7"]]);
  const plant = shownOn(p, image)[0];
  const rated = p.subjects.find((x) => x.scene === "leaf" && p.traits.some((t) => t.subject === x.id && t.kind === "rating"));
  const level = rated ? wholeValue(p, c, image, rated, null) : spotsOn(p, c, image, plant);
  const long = p.traits.find((t) => t.kind === "size" && p.subjects.find((x) => x.id === t.subject)?.scene === "leaf");
  const pale = p.traits.find((t) => t.kind === "percent" && p.subjects.find((x) => x.id === t.subject)?.scene === "leaf");
  const size = Math.min(w, h) * 0.82 * (long ? truthOf(p, long, plant, 2026) / long.mean : 0.9 + noise(s, 3) * 0.16);
  ctx.save(); ctx.translate(w * 0.5, h * 0.5); ctx.rotate(spread(s, 4) * 0.16);
  const path = () => { ctx.beginPath(); LOBES.forEach(([x, y], i) => { const [nx, ny] = LOBES[(i + 1) % LOBES.length]; const [mx, my] = [((x + nx) / 2) * size, ((y + ny) / 2) * size]; if (i === 0) ctx.moveTo(x * size, y * size); ctx.quadraticCurveTo(nx === 0 ? mx : x * size * 1.02, ny === 0 ? my : y * size * 1.02, mx, my); }); ctx.closePath(); };
  ctx.save(); ctx.translate(size * 0.012, size * 0.016); ctx.fillStyle = "rgba(40,44,40,0.35)"; path(); ctx.fill(); ctx.restore();
  ctx.strokeStyle = "#7f8f4c"; ctx.lineWidth = size * 0.016; ctx.beginPath(); ctx.moveTo(0, size * 0.38); ctx.quadraticCurveTo(size * 0.02, size * 0.5, size * 0.05, size * 0.6); ctx.stroke();
  const share = pale ? truthOf(p, pale, plant, 2026) / 100 : 0.08;
  const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
  g.addColorStop(0, share > 0.2 ? "#a9a544" : "#6b8f42"); g.addColorStop(Math.min(0.95, 0.12 + share), "#5f863c"); g.addColorStop(1, "#4a6f31");
  ctx.fillStyle = g; path(); ctx.fill(); path(); ctx.save(); ctx.clip();
  ctx.strokeStyle = "rgba(176,194,120,0.75)";
  for (const [x, y, k] of [[0, -0.52, 1], [-0.46, -0.04, 0.8], [0.46, -0.04, 0.8], [-0.32, 0.36, 0.6], [0.32, 0.36, 0.6]]) {
    ctx.lineWidth = size * 0.008 * k; ctx.beginPath(); ctx.moveTo(0, size * 0.36); ctx.quadraticCurveTo(x * size * 0.35, size * 0.1 + y * size * 0.1, x * size, y * size); ctx.stroke();
    if (fine) { ctx.lineWidth = size * 0.003; for (let i = 3; i < 9; i += 1) {
      const t = i / 9;
      const [cx, cy] = [x * 0.35, 0.1 + y * 0.1];
      const [bx, by] = [2 * t * (1 - t) * cx + t * t * x, (1 - t) ** 2 * 0.36 + 2 * t * (1 - t) * cy + t * t * y];
      const along = Math.atan2(2 * (1 - t) * (cy - 0.36) + 2 * t * (y - cy), 2 * (1 - t) * cx + 2 * t * (x - cx));
      const long = 0.2 * k * k * (1 - t * 0.55);
      for (const side of [-1, 1]) {
        const [ex, ey] = [bx + Math.cos(along + side * 0.75) * long, by + Math.sin(along + side * 0.75) * long];
        ctx.beginPath(); ctx.moveTo(bx * size, by * size);
        ctx.quadraticCurveTo((bx + Math.cos(along + side * 0.95) * long * 0.55) * size, (by + Math.sin(along + side * 0.95) * long * 0.55) * size, ex * size, ey * size); ctx.stroke();
      }
    } }
  }
  const spots = [0, 9, 34, 92, 210][level] ?? 0;
  for (let i = 0; i < spots; i += 1) {
    const [x, y, r] = [(noise(s, i, 91) - 0.5) * size, (noise(s, i, 92) - 0.52) * size, size * (0.006 + noise(s, i, 93) * 0.014 * (1 + level * 0.14))];
    ctx.fillStyle = "rgba(176,164,84,0.55)"; disc(ctx, x, y, r * 1.7); ctx.fillStyle = "#5c3a22"; disc(ctx, x, y, r); ctx.fillStyle = "#b5a58c"; disc(ctx, x, y, r * 0.35);
  }
  ctx.restore(); ctx.restore();
}

/** A crown from above with its shadow, as large as the plant. */
export function crown(ctx: Ctx, x: number, y: number, r: number, s: number, fine: boolean, dead = false): void {
  ctx.fillStyle = "rgba(20,24,12,0.4)"; disc(ctx, x + r * 0.28, y + r * 0.24, r * 1.02, r * 0.94);
  if (dead) { ctx.strokeStyle = "#8d8374"; ctx.lineWidth = Math.max(0.5, r * 0.07); for (let i = 0; i < 7; i += 1) { const a = i * 0.9 + noise(s, i); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7); ctx.stroke(); } return; }
  const tone = noise(s, 7) * 18;
  ctx.fillStyle = rgb(52 + tone, 82 + tone, 38 + tone * 0.6); disc(ctx, x, y, r);
  for (let i = 0; i < (fine ? 46 : 9); i += 1) {
    const [a, d] = [noise(s, i, 11) * 6.283, Math.sqrt(noise(s, i, 12)) * 0.86];
    const [cx, cy] = [x + Math.cos(a) * d * r, y + Math.sin(a) * d * r];
    const light = 1 - (Math.cos(a - 0.7) * d) * 0.34 + noise(s, i, 13) * 0.2;
    ctx.fillStyle = rgb(76 * light + tone, 110 * light + tone, 52 * light, 0.85); disc(ctx, cx, cy, r * (fine ? 0.17 : 0.3));
  }
}
/** Grass between the rows, mown in strips. */
export function ground(ctx: Ctx, w: number, h: number, s: number, strip: number, fine: boolean): void {
  ctx.fillStyle = "#7d8253"; ctx.fillRect(0, 0, w, h);
  for (let y = 0, i = 0; y < h; y += strip / 2, i += 1) { ctx.fillStyle = i % 2 ? "rgba(140,140,92,0.5)" : "rgba(98,108,62,0.45)"; ctx.fillRect(0, y, w, strip / 2); }
  for (let i = 0; i < (fine ? 900 : 160); i += 1) { ctx.fillStyle = noise(s, i, 1) > 0.5 ? "rgba(160,152,104,0.16)" : "rgba(60,72,36,0.16)"; disc(ctx, noise(s, i, 2) * w, noise(s, i, 3) * h, w * (0.004 + noise(s, i, 4) * 0.02), w * 0.005); }
}
/** A drawn picture of an orchard seen from above. */
function aerial(v: Scene): void {
  const { ctx, w, h, s, p, image, fine } = v;
  ground(ctx, w, h, s, h / 3, fine);
  const own = shownOn(p, image);
  const turn = spread(s, 5) * 0.06;
  ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(turn); ctx.translate(-w / 2, -h / 2);
  for (let r = -1; r < 4; r += 1) for (let c = -1; c < 6; c += 1) {
    const x = own[(r + 1) * 4 + c] as Plant | undefined;
    const base = x ? seed(x.id) : s + r * 31 + c * 7;
    if (noise(base, 3) > 0.96) continue;
    crown(ctx, w * ((c + 0.5) / 5) + spread(base, 1) * w * 0.01, h * ((r + 0.5) / 3), h * (0.085 + noise(base, 2) * 0.05), base, fine, x?.state === "dead");
  }
  ctx.restore();
}

/** An area of an orthomosaic: every plant at its own place, as large as it is. */
function mosaic(v: Scene): void {
  const { ctx, w, h, s, p, c, image, fine } = v;
  const o = index(p).orchard.get(c.orchard) as Orchard;
  const k = 100 / (index(p).raster.get(c.id)?.cm ?? 2.5);
  ground(ctx, w, h, s, o.apart[1] * k, fine);
  for (const x of shownOn(p, image)) { const [a, b] = placeOn(p, image, x); crown(ctx, a, b, crownOf(p, x, o) * k, seed(x.id), fine, x.state === "dead"); }
}

const SCENES: Record<string, (v: Scene) => void> = { branch, stems, nuts, fruit, tree, row, cluster, leaf, aerial, mosaic };
/** Draw an image at a size on the screen. A small one leaves out what nobody could see. */
export function drawPicture(ctx: Ctx, p: Program, c: Capture, image: Image, wide: number): void {
  const [w, h] = sizeOfImage(p, image);
  ctx.save(); ctx.scale(wide / w, wide / w);
  ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  SCENES[c.scene]({ ctx, w, h, s: seed(image.id), p, c, image, fine: wide > 340 });
  if (image.note.blurred) { ctx.fillStyle = "rgba(12,12,14,0.62)"; ctx.fillRect(0, 0, w, h); }
  ctx.restore();
}
