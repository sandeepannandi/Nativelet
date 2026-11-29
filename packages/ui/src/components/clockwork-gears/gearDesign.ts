/*
  Clockwork gear drawing. Turns the physics world into a flat draw list that the Skia component and the Canvas2D web
  preview both paint, so the two always show the same picture.

  Gears sit on separate planes like a real movement (escape wheel at the bottom, then the third wheel, second wheel
  and the barrel on top), and each plane casts a soft shadow on the one below. The light is fixed in screen space, so
  the brass sheen stays put while the gears turn under it.
*/
import {
  BALANCE_C, BALANCE_R, CENTER, CH, CROWN_C, CW, ESCAPE_R, FORK_PIVOT, MODULE, PALLET_ANGLE, PHASE, TEETH, VIEW, pitchR, windFraction,
  type Vec, type World,
} from "./gearMath";

export type Item = {
  pts: number[];
  color: string;
  alpha?: number;
  grad?: { x0: number; y0: number; x1: number; y1: number; c0: string; c1: string };
  rgrad?: { cx: number; cy: number; r: number; c0: string; c1: string };
  blur?: number;
  stroke?: number;
};

const TAU = Math.PI * 2;
const PLATE = "#15171c";
const BRASS0 = "#f4dc9a";
const BRASS1 = "#8a5b1c";
const STEEL0 = "#d6dce4";
const STEEL1 = "#626b78";

function circle(cx: number, cy: number, r: number, n = 36, a0 = 0): number[] {
  const o: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU;
    o.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return o;
}
function ring(cx: number, cy: number, r0: number, r1: number, n = 40): number[] {
  const o: number[] = [];
  for (let i = 0; i <= n; i++) o.push(cx + Math.cos((i / n) * TAU) * r1, cy + Math.sin((i / n) * TAU) * r1);
  for (let i = n; i >= 0; i--) o.push(cx + Math.cos((i / n) * TAU) * r0, cy + Math.sin((i / n) * TAU) * r0);
  return o;
}
function gearOutline(cx: number, cy: number, n: number, rp: number, rot: number, add = 0.95, ded = 1.15): number[] {
  const ra = rp + add * MODULE, rr = rp - ded * MODULE, p = TAU / n;
  const o: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = rot + i * p;
    for (const [da, r] of [[-0.5, rr], [-0.34, rr], [-0.2, ra], [0.2, ra], [0.34, rr], [0.5, rr]] as [number, number][]) {
      const a = c + da * p;
      o.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  }
  return o;
}
function wedge(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, steps = 6): number[] {
  const o: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    o.push(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
  }
  for (let i = steps; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / steps;
    o.push(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
  }
  return o;
}
const shift = (pts: number[], dx: number, dy: number) => pts.map((v, i) => v + (i % 2 ? dy : dx));
const rotPts = (pts: number[], cx: number, cy: number, a: number) => {
  const c = Math.cos(a), s = Math.sin(a), o: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i] - cx, y = pts[i + 1] - cy;
    o.push(cx + x * c - y * s, cy + x * s + y * c);
  }
  return o;
};

export function staticScene(): Item[] {
  const items: Item[] = [];
  items.push({ pts: [0, 0, CW, 0, CW, CH, 0, CH], color: PLATE, rgrad: { cx: CW * 0.4, cy: CH * 0.35, r: CH * 0.8, c0: "#2a2e38", c1: "#101217" } });
  // perlage: overlapping rings like a machined movement plate
  for (let y = 6; y < CH; y += 13) {
    for (let x = ((y / 13) % 2 ? 0 : 6.5) + 3; x < CW; x += 13) {
      items.push({ pts: circle(x, y, 5.4, 12), color: "#8c96a8", stroke: 0.6, alpha: 0.1 });
    }
  }
  items.push({ pts: ring(CW / 2, CH / 2, CW / 2 + 40, CW / 2 + 52, 4), color: "#000", alpha: 0.0 });
  return items;
}

function shadow(items: Item[], pts: number[], depth: number) {
  items.push({ pts: shift(pts, 2.2 * depth, 3.2 * depth), color: "#000", alpha: 0.5, blur: 4 + 2 * depth });
}

function jewel(items: Item[], c: Vec, rot: number, r = 6) {
  items.push({ pts: circle(c[0], c[1], r + 3.2, 24), color: "#000", alpha: 0.4, blur: 3 });
  items.push({ pts: ring(c[0], c[1], r - 0.4, r + 2, 24), color: "#e8c35a", grad: { x0: c[0] - r, y0: c[1] - r, x1: c[0] + r, y1: c[1] + r, c0: "#fff0b0", c1: "#a8791d" } });
  items.push({ pts: circle(c[0], c[1], r - 0.8, 20), color: "#d3183a", rgrad: { cx: c[0] - 1, cy: c[1] - 1, r: r, c0: "#ff7a90", c1: "#8f0c26" } });
  const a = rot;
  items.push({ pts: [c[0] - Math.cos(a) * (r - 1.6), c[1] - Math.sin(a) * (r - 1.6), c[0] + Math.cos(a) * (r - 1.6), c[1] + Math.sin(a) * (r - 1.6)], color: "#3b0610", stroke: 1.1, alpha: 0.75 });
  items.push({ pts: circle(c[0] - 1.4, c[1] - 1.5, 1, 8), color: "#fff", alpha: 0.7 });
}

type GearOpts = { windows?: number; steel?: boolean; hub?: number };
function gear(items: Item[], c: Vec, n: number, rot: number, depth: number, o: GearOpts = {}) {
  const rp = pitchR(n);
  const outline = gearOutline(c[0], c[1], n, rp, rot);
  shadow(items, outline, depth);
  const c0 = o.steel ? STEEL0 : BRASS0, c1 = o.steel ? STEEL1 : BRASS1;
  items.push({ pts: outline, color: c0, grad: { x0: c[0] - rp, y0: c[1] - rp, x1: c[0] + rp, y1: c[1] + rp, c0, c1 } });
  items.push({ pts: outline, color: "#2a1706", stroke: 0.7, alpha: 0.55 });
  // tooth tips catch the light
  items.push({ pts: circle(c[0], c[1], rp + 0.8 * MODULE, 48), color: "#fff6d8", stroke: 0.6, alpha: 0.22 });
  const rr = rp - 1.15 * MODULE;
  items.push({ pts: circle(c[0], c[1], rr * 0.93, 40), color: "#fff2c9", stroke: 0.9, alpha: 0.3 });
  items.push({ pts: circle(c[0] + 0.5, c[1] + 0.6, rr * 0.9, 40), color: "#3b240a", stroke: 0.7, alpha: 0.3 });
  const hub = o.hub ?? rp * 0.3;
  const wn = o.windows ?? 0;
  if (wn) {
    const span = TAU / wn;
    for (let k = 0; k < wn; k++) {
      const a0 = rot + k * span + span * 0.12, a1 = rot + (k + 1) * span - span * 0.12;
      const w = wedge(c[0], c[1], hub * 1.25, rr * 0.8, a0, a1);
      items.push({ pts: shift(w, 1, 1.1), color: "#ffe7ae", alpha: 0.65 });
      items.push({ pts: w, color: PLATE });
      items.push({ pts: w, color: "#1b0f04", stroke: 0.8, alpha: 0.6 });
    }
  }
  items.push({ pts: circle(c[0], c[1], hub, 28), color: c0, grad: { x0: c[0] - hub, y0: c[1] - hub, x1: c[0] + hub, y1: c[1] + hub, c0: c0, c1: c1 } });
  items.push({ pts: circle(c[0], c[1], hub, 28), color: "#2a1706", stroke: 0.7, alpha: 0.5 });
}

function pinionOnTop(items: Item[], c: Vec, n: number, rot: number) {
  const rp = pitchR(n);
  const outline = gearOutline(c[0], c[1], n, rp, rot);
  shadow(items, outline, 0.8);
  items.push({ pts: outline, color: STEEL0, grad: { x0: c[0] - rp, y0: c[1] - rp, x1: c[0] + rp, y1: c[1] + rp, c0: "#eef1f5", c1: "#69727f" } });
  items.push({ pts: outline, color: "#14181e", stroke: 0.7, alpha: 0.6 });
  items.push({ pts: circle(c[0], c[1], rp * 0.55, 24), color: "#14181e", stroke: 0.6, alpha: 0.4 });
  // a notch shows which way it has turned
  items.push({ pts: [c[0], c[1], c[0] + Math.cos(rot) * rp * 0.55, c[1] + Math.sin(rot) * rp * 0.55], color: "#14181e", stroke: 1.2, alpha: 0.65 });
}

function escapeWheel(items: Item[], c: Vec, rot: number) {
  const n = TEETH.escape, p = TAU / n, rr = ESCAPE_R - 5.5;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + i * p;
    // club tooth, leaning back against the direction of drive
    for (const [da, r] of [[0, rr], [-0.08, rr + 1.2], [-0.5, ESCAPE_R - 0.6], [-0.62, ESCAPE_R], [-0.7, ESCAPE_R - 1.6], [-0.78, rr + 0.8]] as [number, number][]) {
      const aa = a + da * p;
      pts.push(c[0] + Math.cos(aa) * r, c[1] + Math.sin(aa) * r);
    }
  }
  shadow(items, pts, 1.2);
  items.push({ pts, color: STEEL0, grad: { x0: c[0] - ESCAPE_R, y0: c[1] - ESCAPE_R, x1: c[0] + ESCAPE_R, y1: c[1] + ESCAPE_R, c0: "#f1f4f8", c1: "#5d6672" } });
  items.push({ pts, color: "#0e1116", stroke: 0.7, alpha: 0.6 });
  for (let k = 0; k < 5; k++) {
    const sp = TAU / 5;
    const w = wedge(c[0], c[1], 4.6, rr - 1.8, rot + k * sp + sp * 0.18, rot + (k + 1) * sp - sp * 0.18, 4);
    items.push({ pts: w, color: PLATE });
    items.push({ pts: w, color: "#0e1116", stroke: 0.7, alpha: 0.6 });
  }
}

function spiral(cx: number, cy: number, r0: number, r1: number, turns: number, a0: number, n = 160, warp?: (t: number) => number): number[] {
  const o: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + t * turns * TAU + (warp ? warp(t) : 0), r = r0 + (r1 - r0) * t;
    o.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return o;
}

function barrel(items: Item[], w: World) {
  const c = CENTER.barrel, rp = pitchR(TEETH.barrel), rot = PHASE.barrel + w.th[0];
  gear(items, c, TEETH.barrel, rot, 3, { hub: 4 });
  // steel cap with a window onto the mainspring
  items.push({ pts: circle(c[0], c[1], rp * 0.86, 44), color: STEEL0, grad: { x0: c[0] - rp, y0: c[1] - rp, x1: c[0] + rp, y1: c[1] + rp, c0: "#e6eaf0", c1: "#59626f" } });
  items.push({ pts: circle(c[0], c[1], rp * 0.86, 44), color: "#0c0e12", stroke: 0.8, alpha: 0.6 });
  for (let k = 0; k < 36; k++) {
    const a = rot + (k / 36) * TAU;
    items.push({ pts: [c[0] + Math.cos(a) * rp * 0.7, c[1] + Math.sin(a) * rp * 0.7, c[0] + Math.cos(a) * rp * 0.84, c[1] + Math.sin(a) * rp * 0.84], color: "#222a34", stroke: 0.6, alpha: 0.4 });
  }
  const win = rp * 0.66;
  items.push({ pts: shift(circle(c[0], c[1], win, 40), 0.9, 1), color: "#fff", alpha: 0.5 });
  items.push({ pts: circle(c[0], c[1], win, 40), color: "#0b0d11", rgrad: { cx: c[0] - 6, cy: c[1] - 6, r: win * 1.3, c0: "#1c2028", c1: "#06070a" } });
  // the mainspring: tighter and with more turns the more it is wound
  const f = windFraction(w);
  const turns = 3 + f * 9;
  const sp = spiral(c[0], c[1], 8, win - 2.4, turns, rot);
  items.push({ pts: sp, color: "#000", stroke: 3.6, alpha: 0.4 });
  items.push({ pts: sp, color: "#e9c25a", stroke: 2, alpha: 1 });
  items.push({ pts: sp, color: "#fff3bd", stroke: 0.7, alpha: 0.6 });
}

function ratchetAndCrown(items: Item[], w: World) {
  const c = CENTER.barrel;
  const rr = pitchR(TEETH.ratchet), rot = PHASE.ratchet - w.arbor;
  // ratchet wheel with saw teeth, on the arbor
  const n = TEETH.ratchet, p = TAU / n, pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + i * p;
    for (const [da, r] of [[0, rr - 1.8], [0.8, rr + 1.8], [0.98, rr + 1.8]] as [number, number][]) {
      pts.push(c[0] + Math.cos(a + da * p) * r, c[1] + Math.sin(a + da * p) * r);
    }
  }
  shadow(items, pts, 1.6);
  items.push({ pts, color: STEEL0, grad: { x0: c[0] - rr, y0: c[1] - rr, x1: c[0] + rr, y1: c[1] + rr, c0: "#f4f6fa", c1: "#69727f" } });
  items.push({ pts, color: "#11151b", stroke: 0.7, alpha: 0.6 });
  items.push({ pts: circle(c[0], c[1], 3, 14), color: "#1a1f27" });
  // crown wheel, turned by hand
  const crownRot = PHASE.crown + w.crown;
  const cp = pitchR(TEETH.crown);
  const co = gearOutline(CROWN_C[0], CROWN_C[1], TEETH.crown, cp, crownRot);
  shadow(items, co, 2);
  items.push({ pts: co, color: "#e8c35a", grad: { x0: CROWN_C[0] - cp, y0: CROWN_C[1] - cp, x1: CROWN_C[0] + cp, y1: CROWN_C[1] + cp, c0: "#fff0b0", c1: "#9a6c18" } });
  items.push({ pts: co, color: "#2a1706", stroke: 0.7, alpha: 0.6 });
  items.push({ pts: circle(CROWN_C[0], CROWN_C[1], 4.6, 20), color: "#2b1a06", alpha: 0.7 });
  items.push({ pts: [CROWN_C[0] - Math.cos(crownRot) * 3.4, CROWN_C[1] - Math.sin(crownRot) * 3.4, CROWN_C[0] + Math.cos(crownRot) * 3.4, CROWN_C[1] + Math.sin(crownRot) * 3.4], color: "#f7d77a", stroke: 1.3, alpha: 0.9 });
  // click pawl (the spring finger that stops the ratchet running back)
  const pa = Math.atan2(CROWN_C[1] - c[1], CROWN_C[0] - c[0]) + 0.95;
  const base: Vec = [c[0] + Math.cos(pa) * (rr + 9), c[1] + Math.sin(pa) * (rr + 9)];
  const tip: Vec = [c[0] + Math.cos(pa + 0.22) * (rr + 0.6), c[1] + Math.sin(pa + 0.22) * (rr + 0.6)];
  items.push({ pts: [base[0], base[1], tip[0], tip[1]], color: "#000", stroke: 3.6, alpha: 0.35 });
  items.push({ pts: [base[0], base[1], tip[0], tip[1]], color: "#c9d0da", stroke: 2.2 });
  items.push({ pts: circle(base[0], base[1], 2.1, 10), color: "#dfe4ea" });
}

function lever(items: Item[], w: World) {
  const P = FORK_PIVOT, a = w.forkA;
  const L = (x: number, y: number): [number, number] => [P[0] + x * Math.cos(a) - y * Math.sin(a), P[1] + x * Math.sin(a) + y * Math.cos(a)];
  const poly = (pts: [number, number][]) => pts.flatMap(([x, y]) => L(x, y));
  const pr = ESCAPE_R, pal = (PALLET_ANGLE * Math.PI) / 180;
  const pl: [number, number] = [-Math.sin(pal) * pr, CENTER.s3[1] - P[1] + Math.cos(pal) * pr];
  const prr: [number, number] = [Math.sin(pal) * pr, pl[1]];
  const body = poly([
    [pl[0] - 4, pl[1] - 1], [pl[0] + 3, pl[1] - 4], [-3, -3], [3, -3], [prr[0] - 3, prr[1] - 4], [prr[0] + 4, prr[1] - 1],
    [prr[0] + 2.6, prr[1] + 6], [3, 8], [3.2, 54], [5.4, 62], [3, 62], [0, 58], [-3, 62], [-5.4, 62], [-3.2, 54], [-3, 8], [pl[0] - 2.6, pl[1] + 6],
  ]);
  shadow(items, body, 2.4);
  items.push({ pts: body, color: STEEL0, grad: { x0: P[0] - 20, y0: P[1] - 20, x1: P[0] + 20, y1: P[1] + 70, c0: "#eef1f5", c1: "#58616d" } });
  items.push({ pts: body, color: "#0e1116", stroke: 0.7, alpha: 0.65 });
  // ruby pallet stones
  for (const pp of [pl, prr]) {
    const st = poly([[pp[0] - 3.3, pp[1] - 4.2], [pp[0] + 3.3, pp[1] - 4.2], [pp[0] + 3.3, pp[1] + 2.4], [pp[0] - 3.3, pp[1] + 2.4]]);
    items.push({ pts: st, color: "#d3183a", grad: { x0: st[0], y0: st[1], x1: st[4], y1: st[5], c0: "#ff7a90", c1: "#8f0c26" } });
    items.push({ pts: st, color: "#3b0610", stroke: 0.6, alpha: 0.7 });
  }
  const hp = L(0, 0);
  items.push({ pts: circle(hp[0], hp[1], 5.2, 20), color: "#e8c35a", grad: { x0: hp[0] - 5, y0: hp[1] - 5, x1: hp[0] + 5, y1: hp[1] + 5, c0: "#fff0b0", c1: "#9a6c18" } });
  items.push({ pts: circle(hp[0], hp[1], 2.4, 12), color: "#d3183a" });
}

function balance(items: Item[], w: World) {
  const c = BALANCE_C, R = BALANCE_R, th = w.bal;
  // hairspring, breathing with the swing
  const sp = spiral(c[0], c[1], 6, 15.5, 6.5, 0.4, 150, (t) => th * 0.55 * (1 - t));
  // balance wheel: rim, three arms and gold timing screws
  const rim = ring(c[0], c[1], R - 4, R, 56);
  shadow(items, circle(c[0], c[1], R, 40), 1.4);
  const arm = (a: number) => rotPts([c[0] - 2.2, c[1], c[0] + 2.2, c[1], c[0] + 2.2, c[1] + R - 3, c[0] - 2.2, c[1] + R - 3], c[0], c[1], a);
  items.push({ pts: ring(c[0], c[1], R - 4.2, R + 0.2, 56), color: "#caa04a", grad: { x0: c[0] - R, y0: c[1] - R, x1: c[0] + R, y1: c[1] + R, c0: "#ffe9a0", c1: "#8a5f14" } });
  for (let k = 0; k < 3; k++) {
    const ap = arm(th + (k / 3) * TAU + Math.PI);
    items.push({ pts: ap, color: "#caa04a", grad: { x0: c[0] - R, y0: c[1] - R, x1: c[0] + R, y1: c[1] + R, c0: "#f2d98a", c1: "#80570f" } });
    items.push({ pts: ap, color: "#2a1706", stroke: 0.6, alpha: 0.5 });
  }
  items.push({ pts: rim, color: "#2a1706", stroke: 0.7, alpha: 0.4 });
  for (let k = 0; k < 14; k++) {
    const a = th + (k / 14) * TAU + 0.2;
    const sx = c[0] + Math.cos(a) * (R - 2.1), sy = c[1] + Math.sin(a) * (R - 2.1);
    items.push({ pts: circle(sx, sy, 1.5, 8), color: "#ffe9a0", alpha: 0.95 });
    items.push({ pts: circle(sx, sy, 1.5, 8), color: "#3a2506", stroke: 0.5, alpha: 0.6 });
  }
  items.push({ pts: sp, color: "#000", stroke: 1.8, alpha: 0.3 });
  items.push({ pts: sp, color: "#6c9be0", stroke: 0.9 });
  // roller table with the ruby impulse pin
  items.push({ pts: circle(c[0], c[1], 8.2, 22), color: STEEL0, grad: { x0: c[0] - 8, y0: c[1] - 8, x1: c[0] + 8, y1: c[1] + 8, c0: "#f1f4f8", c1: "#5d6672" } });
  items.push({ pts: circle(c[0], c[1], 8.2, 22), color: "#0e1116", stroke: 0.6, alpha: 0.6 });
  const pin: Vec = [c[0] + Math.sin(th) * 7.2, c[1] - Math.cos(th) * 7.2];
  items.push({ pts: circle(pin[0], pin[1], 2, 10), color: "#d3183a", rgrad: { cx: pin[0] - 0.5, cy: pin[1] - 0.5, r: 2.2, c0: "#ff8fa2", c1: "#8f0c26" } });
  items.push({ pts: circle(c[0], c[1], 2.2, 10), color: "#1a1f27" });
}

export function buildFrame(w: World): Item[] {
  const items: Item[] = [];
  const th = w.th;
  // bottom plane: escape wheel, then the second wheel with the third pinion on it
  escapeWheel(items, CENTER.s3, PHASE.p3 + th[3]);
  gear(items, CENTER.s2, TEETH.w2, PHASE.w2 + th[2], 1, { windows: 5 });
  pinionOnTop(items, CENTER.s3, TEETH.p3, PHASE.p3 + th[3]);
  gear(items, CENTER.s1, TEETH.w1, PHASE.w1 + th[1], 2, { windows: 5 });
  pinionOnTop(items, CENTER.s2, TEETH.p2, PHASE.p2 + th[2]);
  barrel(items, w);
  pinionOnTop(items, CENTER.s1, TEETH.p1, PHASE.p1 + th[1]);
  ratchetAndCrown(items, w);
  balance(items, w);
  lever(items, w);
  // jewelled arbor tips on top of each shaft, slots turning with the shaft
  jewel(items, CENTER.s1, th[1] * 1, 3.6);
  jewel(items, CENTER.s2, th[2], 3.6);
  jewel(items, CENTER.s3, th[3], 3.2);
  jewel(items, CENTER.barrel, th[0], 3);
  // balance and fork pivots
  jewel(items, FORK_PIVOT, w.forkA * 4, 2.8);
  const { s, ox, oy } = VIEW;
  for (const it of items) {
    const p = (it.pts = it.pts.slice());
    for (let i = 0; i < p.length; i += 2) {
      p[i] = p[i] * s + ox;
      p[i + 1] = p[i + 1] * s + oy;
    }
    if (it.stroke !== undefined) it.stroke *= s;
    if (it.blur) it.blur *= s;
    if (it.grad) { it.grad.x0 = it.grad.x0 * s + ox; it.grad.y0 = it.grad.y0 * s + oy; it.grad.x1 = it.grad.x1 * s + ox; it.grad.y1 = it.grad.y1 * s + oy; }
    if (it.rgrad) { it.rgrad.cx = it.rgrad.cx * s + ox; it.rgrad.cy = it.rgrad.cy * s + oy; it.rgrad.r *= s; }
  }
  return items;
}

export { CH, CW };
