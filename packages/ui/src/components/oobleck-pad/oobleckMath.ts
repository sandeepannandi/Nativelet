// Oobleck Pad: a shallow pan of oobleck, the cornstarch-and-water shear-thickening
// fluid. Jab it fast and it is solid: the surface barely dents and a shock ring
// crackles across it. Press slowly and you sink in while the fluid creeps up
// around your finger. Pull out and viscous strands stretch, neck down and snap.
// The solver is plain TypeScript. It feeds the native Skia renderer and the web
// preview the same drawing list, so both look the same.
export const OO_W = 320;
export const OO_H = 440;
export const PAN = { x: 36, w: 248, y: 292, depth: 84 };
const N = 41;
const STEP = 1 / 120;
const TAU = Math.PI * 2;
const FR = 13; // finger radius

/** Everything the oobleck lets you tune. All fields are optional and can change while it runs. */
export type OobleckOptions = {
  /** Surface colour and deep colour of the fluid, as hex. */
  fluid: string; fluidDeep: string;
  /** How sharply it thickens under fast motion, 0.5 to 2. High thickening makes even gentle taps feel solid. */
  thickening: number;
  /** How fast a dent creeps back flat, 0.4 to 2. Low healing leaves a footprint for seconds. */
  healing: number;
  /** Cornstarch specks suspended near the surface. */
  specks: boolean;
};
export const OOBLECK_DEFAULTS: OobleckOptions = {
  fluid: '#f2ede2', fluidDeep: '#b9ac93', thickening: 1, healing: 1, specks: true,
};
export const OOBLECK_PRESETS: Record<string, Partial<OobleckOptions>> = {
  cornstarch: {},
  matcha: { fluid: '#dde6cf', fluidDeep: '#8fa476' },
  berry: { fluid: '#f3dfe3', fluidDeep: '#c08a97' },
  charcoal: { fluid: '#d8d8dd', fluidDeep: '#77777f' },
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();
const clampOpt = (o: Partial<OobleckOptions>): Partial<OobleckOptions> => {
  const r: Partial<OobleckOptions> = { ...o };
  const lim = (k: 'thickening' | 'healing', a: number, b: number) => { const v = r[k]; if (v === undefined) return; r[k] = typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : OOBLECK_DEFAULTS[k]; };
  lim('thickening', 0.5, 2); lim('healing', 0.4, 2);
  return r;
};

type Strand = { bx: number; by: number; tx: number; ty: number; tvx: number; tvy: number; free: boolean; r0: number; len0: number; ph: number };
type Drop = { x: number; y: number; vx: number; vy: number; r: number };
export type Oobleck = {
  t: number; acc: number; rng: number; o: OobleckOptions;
  dy: number[]; vy: number[]; solid: number[];
  finger: { x: number; y: number; vx: number; vy: number; ix: number; iy: number; down: boolean; pen: number; struck: boolean; sunk: boolean };
  lastStrand: number;
  strands: Strand[]; drops: Drop[];
  rings: { x: number; t: number }[];
  cracks: { x: number; t: number; a: number[] }[];
  events: string[];
};
export type OoGrad = { radial?: boolean; radius?: number; x0: number; y0: number; x1: number; y1: number; stops: [number, string][] };
export type OoMark = { path?: string; rect?: [number, number, number, number, number]; circ?: [number, number, number]; color?: string; grad?: OoGrad; alpha?: number; stroke?: number; cap?: 'round' | 'butt'; clip?: number[]; evenodd?: boolean };
export type OoScene = { marks: OoMark[]; clips: string[] };

function rand(s: Oobleck) { // mulberry32
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createOo(seed = 11, options: Partial<OobleckOptions> = {}): Oobleck {
  const o: OobleckOptions = { ...OOBLECK_DEFAULTS, ...clampOpt(options) };
  return {
    t: 0, acc: 0, rng: seed, o,
    dy: new Array(N).fill(0), vy: new Array(N).fill(0), solid: new Array(N).fill(0),
    finger: { x: 0, y: 0, vx: 0, vy: 0, ix: 0, iy: 0, down: false, pen: 0, struck: false, sunk: false },
    lastStrand: -1,
    strands: [], drops: [], rings: [], cracks: [], events: [],
  };
}

/** Change any option while the fluid runs. Out-of-range values are clamped. */
export function obSetOptions(s: Oobleck, patch: Partial<OobleckOptions>) {
  s.o = { ...s.o, ...clampOpt(patch) } as OobleckOptions;
}

export function takeEvents(s: Oobleck) { const e = s.events; s.events = []; return e; }

const nodeX = (i: number) => PAN.x + (i / (N - 1)) * PAN.w;
const nodeAt = (x: number) => clamp(Math.round(((x - PAN.x) / PAN.w) * (N - 1)), 0, N - 1);

/** Height of the surface at x, interpolating between nodes. Positive is pressed down. */
export function surfaceY(s: Oobleck, x: number): number {
  const u = clamp(((x - PAN.x) / PAN.w) * (N - 1), 0, N - 1.001);
  const i = Math.floor(u), f = u - i;
  return PAN.y + s.dy[i] * (1 - f) + s.dy[i + 1] * f;
}

/** Press on the fluid. What happens next depends on how fast you move. Returns what the press did. */
export function obTouch(s: Oobleck, x: number, y: number): 'press' | 'miss' {
  const f = s.finger;
  f.x = x; f.y = y; f.vx = 0; f.vy = 0; f.ix = 0; f.iy = 0; f.struck = false; f.sunk = false; f.pen = 0;
  if (x < PAN.x - 10 || x > PAN.x + PAN.w + 10 || y < PAN.y - 90 || y > PAN.y + PAN.depth) { f.down = false; return 'miss'; }
  f.down = true;
  return 'press';
}

export function obMove(s: Oobleck, x: number, y: number) {
  const f = s.finger;
  const ix = (x - f.x) * 60, iy = (y - f.y) * 60; // this frame's velocity: a jab must register the instant it lands
  f.vx = 0.7 * f.vx + 0.3 * ix; f.vy = 0.7 * f.vy + 0.3 * iy;
  f.ix = ix; f.iy = iy;
  f.x = x; f.y = y;
}

export function obRelease(s: Oobleck) {
  const f = s.finger;
  for (const st of s.strands) { // the finger leaves; strand tips keep its last motion
    st.free = true; st.tvx = f.vx; st.tvy = Math.min(f.vy, -60);
  }
  f.down = false; f.pen = 0;
}

/** A programmatic fast punch at a random spot, from the Jab button or an accessibility action. */
export function obJab(s: Oobleck) {
  const x = PAN.x + PAN.w * (0.25 + rand(s) * 0.5);
  strike(s, x, 1);
  const i = nodeAt(x);
  for (let k = -3; k <= 3; k++) {
    const j = clamp(i + k, 0, N - 1);
    s.vy[j] += 340 * Math.cos((k / 3) * Math.PI / 2);
  }
}

function strike(s: Oobleck, x: number, scale: number) {
  s.events.push('strike');
  s.rings.push({ x, t: s.t });
  if (s.rings.length > 5) s.rings.shift();
  const a: number[] = [];
  const n = 5 + Math.floor(rand(s) * 3);
  for (let i = 0; i < n; i++) a.push(rand(s) * TAU);
  s.cracks.push({ x, t: s.t, a });
  if (s.cracks.length > 4) s.cracks.shift();
  const i = nodeAt(x);
  for (let k = -6; k <= 6; k++) { // the shock radiates sideways, the surface itself barely moves
    const j = clamp(i + k, 0, N - 1);
    s.vy[j] += 40 * scale * Math.cos((k / 6) * Math.PI);
  }
}

function sigmoid(x: number) { return 1 / (1 + Math.exp(-x)); }

function substep(s: Oobleck, dt: number) {
  const o = s.o;
  const f = s.finger;
  // Strain-rate field: how fast each patch of surface is being sheared right now.
  // Oobleck's whole trick is that this one number decides solid or liquid.
  for (let i = 0; i < N; i++) {
    const shear = Math.abs(s.vy[Math.min(N - 1, i + 1)] - s.vy[Math.max(0, i - 1)]);
    const rate = Math.abs(s.vy[i]) + shear * 1.6;
    const target = sigmoid((rate * o.thickening - 95) / 34);
    s.solid[i] += (target - s.solid[i]) * Math.min(1, 90 * dt); // thickening is fast but not instant
  }
  // Finger coupling. Approach speed sets contact stiffness through the same
  // rate law: a fast finger meets a wall, a slow finger meets mud.
  if (f.down) {
    const surf = surfaceY(s, f.x);
    const pen = Math.max(0, f.y + FR - surf);
    f.pen = pen;
    const approach = Math.max(0, Math.max(f.vy, f.iy)); // speed alone decides; depth must not make a slow press read as fast
    const solidF = sigmoid((approach * o.thickening - 120) / 40);
    if (!f.struck && pen > 1.5 && Math.max(0, Math.max(f.vy, f.iy)) * o.thickening > 230) {
      f.struck = true;
      strike(s, f.x, 0.7);
    }
    const ci = nodeAt(f.x);
    const dent = Math.max(0, s.dy[ci]);
    if (!f.sunk && dent > 16 && solidF < 0.5) { f.sunk = true; s.events.push('sink'); }
    const kc = 10 + solidF * 5200;
    // Jammed compliance: a solid contact only yields so far. The dent saturates
    // instead of tracking the finger down, which is the "walk on it" effect.
    const cap = 70 - 62 * solidF;
    for (let k = -5; k <= 5; k++) {
      const j = ci + k;
      if (j < 0 || j >= N) continue;
      const w = Math.cos((k / 5) * Math.PI / 2);
      s.vy[j] += kc * pen * w * w * dt;
      if (s.dy[j] > cap) { s.dy[j] = cap; if (s.vy[j] > 0) s.vy[j] *= 0.25; }
    }
    if (pen > 6 && solidF < 0.55) { // slow sink: the displaced fluid creeps up beside the finger
      for (const k of [-7, -6, 6, 7]) {
        const j = ci + k;
        if (j >= 0 && j < N) s.vy[j] -= dent * 2 * dt; // a hint of rim; the visible collar is drawn by meniscus()
      }
    }
    if (f.sunk && dent > 10 && f.vy < -25 && pen > 0.5 && s.strands.length < 3 && s.t - s.lastStrand > 0.22) { // pulling out slowly: a strand holds on
      const bx = f.x + (rand(s) - 0.5) * 8;
      const dup = s.strands.some(st => Math.abs(st.bx - bx) < 22);
      if (!dup) {
        s.lastStrand = s.t;
        s.strands.push({ bx, by: surfaceY(s, bx), tx: f.x, ty: f.y + FR, tvx: 0, tvy: 0, free: false, r0: 7 + rand(s) * 2.5, len0: Math.max(8, pen), ph: rand(s) * TAU });
      }
    }
  } else f.pen = 0;
  // Surface dynamics: a heightfield wave whose stiffness and damping swing
  // orders of magnitude with the solid field, plus slow creep back to flat.
  const heal = 1.05 * o.healing;
  for (let i = 1; i < N - 1; i++) {
    const sol = s.solid[i];
    const waveK = 42 + sol * 1290; // liquid oobleck is viscous: dents stay local instead of spreading
    const kR = 1.1 + sol * 220;
    const damp = 3.2 + sol * 25;
    const lap = s.dy[i - 1] + s.dy[i + 1] - 2 * s.dy[i];
    s.vy[i] += (waveK * lap - (kR + heal) * s.dy[i] - damp * s.vy[i]) * dt;
  }
  for (let i = 1; i < N - 1; i++) {
    s.dy[i] += s.vy[i] * dt;
    s.dy[i] = clamp(s.dy[i], -34, 70);
    if (Math.abs(s.dy[i]) < 0.02 && Math.abs(s.vy[i]) < 0.6) { s.dy[i] = 0; s.vy[i] = 0; }
  }
  s.dy[0] = 0; s.dy[N - 1] = 0; s.vy[0] = 0; s.vy[N - 1] = 0; // pinned at the pan walls
  // Strands: volume is conserved, so a stretching strand thins as 1/sqrt(length),
  // which is exactly why real strands neck down and snap.
  for (let si = s.strands.length - 1; si >= 0; si--) {
    const st = s.strands[si];
    if (st.free) {
      st.tvy += 900 * dt;
      st.tx += st.tvx * dt; st.ty += st.tvy * dt;
    } else if (f.down) {
      st.tx += (f.x - st.tx) * Math.min(1, 40 * dt);
      st.ty += (f.y + FR - st.ty) * Math.min(1, 40 * dt);
    }
    st.by = surfaceY(s, st.bx);
    const len = Math.hypot(st.tx - st.bx, st.ty - st.by);
    if (!st.free && len > st.len0 * 1.1) { // adhesion: the strand hauls a column of fluid up after the finger
      const jA = nodeAt(st.bx);
      const pull = Math.min(900, (len - st.len0 * 1.1) * 60) * dt;
      s.vy[jA] -= pull;
      if (jA > 0) s.vy[jA - 1] -= pull * 0.4;
      if (jA < N - 1) s.vy[jA + 1] -= pull * 0.4;
      if (s.dy[jA] < -25) { s.dy[jA] = -25; if (s.vy[jA] < 0) s.vy[jA] *= 0.3; } // the column tops out; further pull necks the strand
    }
    const r = st.r0 * Math.sqrt(st.len0 / Math.max(len, st.len0 * 0.8));
    if (len > st.len0 * 2.6 || r < st.r0 * 0.42) { // necking instability: real strands let go here
      s.events.push('snap');
      const mx = (st.bx + st.tx) / 2, my = (st.by + st.ty) / 2;
      s.drops.push({ x: mx, y: my - len * 0.12, vx: (st.tx - st.bx) * 1.2, vy: st.free ? st.tvy * 0.4 : -50, r: clamp(st.r0 * 0.85, 2.4, 5.5) });
      const j = nodeAt(st.bx);
      s.vy[j] -= 55; // the broken end recoils upward out of the surface
      s.strands.splice(si, 1);
    }
  }
  // Droplets fall back and splash.
  for (let di = s.drops.length - 1; di >= 0; di--) {
    const d = s.drops[di];
    d.vy += 1400 * dt;
    d.x += d.vx * dt; d.y += d.vy * dt;
    if (d.y >= surfaceY(s, d.x) - d.r * 0.5) {
      const j = nodeAt(d.x);
      s.vy[j] += d.r * 30;
      s.vy[Math.max(1, j - 1)] -= d.r * 9; s.vy[Math.min(N - 2, j + 1)] -= d.r * 9;
      s.rings.push({ x: d.x, t: s.t });
      if (s.rings.length > 5) s.rings.shift();
      s.drops.splice(di, 1);
    }
  }
}

export function stepOo(s: Oobleck, dt: number, reduced = false) {
  s.acc += Math.min(0.05, dt) * (reduced ? 0.55 : 1);
  while (s.acc >= STEP) { s.acc -= STEP; substep(s, STEP); s.t += STEP; }
}

/** Mix two #rrggbb colours; falls back to the first if either is not 6-digit hex. */
const mix = (a: string, b: string, t: number) => {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const na = parseInt(pa[1], 16), nb = parseInt(pb[1], 16);
  const ch = (sh: number) => Math.round(((na >> sh & 255) * (1 - t) + (nb >> sh & 255) * t));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

const ellipsePath = (cx: number, cy: number, rx: number, ry: number) => {
  const k = 0.5523;
  return `M${f2(cx - rx)} ${f2(cy)}C${f2(cx - rx)} ${f2(cy - ry * k)} ${f2(cx - rx * k)} ${f2(cy - ry)} ${f2(cx)} ${f2(cy - ry)}C${f2(cx + rx * k)} ${f2(cy - ry)} ${f2(cx + rx)} ${f2(cy - ry * k)} ${f2(cx + rx)} ${f2(cy)}C${f2(cx + rx)} ${f2(cy + ry * k)} ${f2(cx + rx * k)} ${f2(cy + ry)} ${f2(cx)} ${f2(cy + ry)}C${f2(cx - rx * k)} ${f2(cy + ry)} ${f2(cx - rx)} ${f2(cy + ry * k)} ${f2(cx - rx)} ${f2(cy)}Z`;
};

/** Smooth open Catmull-Rom path along the surface nodes, as an SVG path string. */
export function surfacePath(s: Oobleck): string {
  let d = `M${f2(nodeX(0))} ${f2(surfaceY(s, nodeX(0)))}`;
  for (let i = 0; i < N - 1; i++) {
    const p0 = Math.max(0, i - 1), p3 = Math.min(N - 1, i + 2);
    const x1 = nodeX(i), y1 = PAN.y + s.dy[i], x2 = nodeX(i + 1), y2 = PAN.y + s.dy[i + 1];
    const x0 = nodeX(p0), y0 = PAN.y + s.dy[p0], x3 = nodeX(p3), y3 = PAN.y + s.dy[p3];
    d += `C${f2(x1 + (x2 - x0) / 6)} ${f2(y1 + (y2 - y0) / 6)} ${f2(x2 - (x3 - x1) / 6)} ${f2(y2 - (y3 - y1) / 6)} ${f2(x2)} ${f2(y2)}`;
  }
  return d;
}

/** Tapered strand path: a bowed centreline with width set by local stretch. */
function strandPath(s: Oobleck, st: Strand): string {
  const len = Math.hypot(st.tx - st.bx, st.ty - st.by);
  const rB = st.r0 * Math.sqrt(st.len0 / Math.max(len, st.len0 * 0.8)); // necked radius at the middle
  const bow = Math.sin(s.t * 2.2 + st.ph) * Math.min(6, len * 0.08);
  const dx = st.tx - st.bx, dy = st.ty - st.by;
  const L = Math.hypot(dx, dy) || 1e-6;
  const nx = -dy / L, ny = dx / L; // centreline normal
  const mx = (st.bx + st.tx) / 2 + nx * bow, my = (st.by + st.ty) / 2 + ny * bow;
  const rT = Math.max(1.1, rB * 0.62), rBot = st.r0 * 1.15;
  const p = (cx: number, cy: number, r: number, sgn: number) => `${f2(cx + nx * r * sgn)} ${f2(cy + ny * r * sgn)}`;
  return `M${p(st.bx, st.by, rBot, 1)}Q${p(mx, my, rB, 1)} ${p(st.tx, st.ty, rT, 1)}L${p(st.tx, st.ty, rT, -1)}Q${p(mx, my, rB, -1)} ${p(st.bx, st.by, rBot, -1)}Z`;
}

/** The wetting collar that climbs the finger on a slow sink. Null at rest and on solid strikes. */
export function meniscus(s: Oobleck) {
  const f = s.finger;
  if (!f.down || !f.sunk || f.pen < 2) return null;
  return { x: f.x, y: surfaceY(s, f.x) - 1.5, rx: FR + 5 + f.pen * 0.2, ry: 4 + Math.min(3, f.pen * 0.06), a: clamp(0.35 + f.pen * 0.03, 0, 0.85) };
}

export function ooScene(s: Oobleck): OoScene {
  const marks: OoMark[] = [];
  const o = s.o;
  const PX = PAN.x, PW = PAN.w, PY = PAN.y, PD = PAN.depth;
  marks.push({ rect: [0, 0, OO_W, OO_H, 0], grad: { x0: 0, y0: 0, x1: 0, y1: OO_H, stops: [[0, '#eef1f4'], [1, '#d9dee4']] } });
  marks.push({ rect: [PX - 18, PY + PD - 4, PW + 36, 16, 8], color: '#9aa3ad', alpha: 0.35 }); // shadow under the pan
  // Pan wall and interior.
  marks.push({ rect: [PX - 8, PY - 22, PW + 16, PD + 26, 12], grad: { x0: 0, y0: PY - 22, x1: 0, y1: PY + PD + 4, stops: [[0, '#fdfdfe'], [1, '#c3c9d1']] } });
  marks.push({ rect: [PX - 8, PY - 22, PW + 16, PD + 26, 12], stroke: 1.2, color: '#a7aeb8', alpha: 0.8 });
  marks.push({ rect: [PX - 2, PY - 16, PW + 4, PD + 16, 8], color: '#8e959f' });
  // Fluid body: surface spline down to the pan floor, clipped to the pan interior.
  const body = `${surfacePath(s)}L${f2(PX + PW)} ${f2(PY + PD)}L${f2(PX)} ${f2(PY + PD)}Z`;
  marks.push({ path: body, grad: { x0: 0, y0: PY - 30, x1: 0, y1: PY + PD, stops: [[0, mix(o.fluid, '#ffffff', 0.35)], [0.35, o.fluid], [1, o.fluidDeep]] }, clip: [1] });
  // Depth shading: darker toward the floor and the side walls.
  marks.push({ rect: [PX, PY + 10, PW, PD - 10, 0], grad: { x0: 0, y0: PY + 10, x1: 0, y1: PY + PD, stops: [[0, '#00000000'], [1, o.fluidDeep]] }, alpha: 0.5, clip: [0] });
  marks.push({ rect: [PX, PY - 16, 14, PD + 16, 0], grad: { x0: PX, y0: 0, x1: PX + 14, y1: 0, stops: [[0, '#00000026'], [1, '#00000000']] }, clip: [0] });
  marks.push({ rect: [PX + PW - 14, PY - 16, 14, PD + 16, 0], grad: { x0: PX + PW - 14, y0: 0, x1: PX + PW, y1: 0, stops: [[0, '#00000000'], [1, '#00000026']] }, clip: [0] });
  // Cornstarch specks drifting just under the surface.
  if (o.specks) {
    let seed = 1234;
    const sr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 16; i++) {
      const x = PX + 10 + sr() * (PW - 20), yy = PAN.y + 4 + sr() * (PD * 0.5);
      marks.push({ circ: [x, yy + Math.sin(s.t * 0.6 + i) * 0.8, 0.9 + sr() * 1.3], color: '#ffffff', alpha: 0.28, clip: [0] });
    }
  }
  // Wet sheen where the surface is calm; struck patches go matte and pale,
  // which is exactly how real oobleck looks when it turns solid.
  let avgSolid = 0, maxSolid = 0, solidX = 0;
  for (let i = 0; i < N; i++) { avgSolid += s.solid[i]; if (s.solid[i] > maxSolid) { maxSolid = s.solid[i]; solidX = nodeX(i); } }
  avgSolid /= N;
  marks.push({ path: ellipsePath(PX + PW * 0.42, PY - 6, PW * 0.52, 14), grad: { radial: true, x0: PX + PW * 0.42, y0: PY - 8, radius: PW * 0.5, x1: 0, y1: 0, stops: [[0, '#ffffff'], [1, '#ffffff00']] }, alpha: 0.34 * (1 - clamp(avgSolid * 3, 0, 1)), clip: [0] });
  if (maxSolid > 0.35) {
    marks.push({ path: ellipsePath(solidX, surfaceY(s, solidX), 34, 12), color: mix(o.fluid, '#ffffff', 0.7), alpha: 0.5 * maxSolid, clip: [0] });
  }
  // Cracks: jagged bright rays that flash on a hard strike and fade in a blink.
  s.cracks = s.cracks.filter(c => s.t - c.t <= 0.45);
  for (const c of s.cracks) {
    const age = s.t - c.t, fade = 1 - age / 0.45, cy = surfaceY(s, c.x);
    for (let i = 0; i < c.a.length; i++) {
      const a = c.a[i], r1 = 8 + fade * 6, r2 = r1 + (14 + (i % 3) * 7) * (0.4 + age * 1.6);
      const mx = c.x + Math.cos(a) * (r1 + r2) / 2, my = cy + Math.sin(a) * (r1 + r2) * 0.28;
      marks.push({ path: `M${f2(c.x + Math.cos(a) * r1)} ${f2(cy + Math.sin(a) * r1 * 0.28)}L${f2(mx + Math.cos(a + 0.9) * 4)} ${f2(my + Math.sin(a + 0.9) * 2)}L${f2(c.x + Math.cos(a) * r2)} ${f2(cy + Math.sin(a) * r2 * 0.28)}`, stroke: 1.6 * fade, cap: 'round', color: mix(o.fluid, '#ffffff', 0.85), alpha: 0.7 * fade, clip: [0] });
    }
  }
  // Impact rings: an expanding ellipse racing over the surface.
  s.rings = s.rings.filter(r => s.t - r.t <= 0.55);
  for (const r of s.rings) {
    const age = s.t - r.t;
    marks.push({ path: ellipsePath(r.x, surfaceY(s, r.x), 8 + age * 190, 3 + age * 46), stroke: 2.2 * (1 - age / 0.55), cap: 'round', color: mix(o.fluid, '#ffffff', 0.8), alpha: 0.5 * (1 - age / 0.55), clip: [0] });
  }
  // Strands and droplets.
  for (const st of s.strands) {
    marks.push({ path: strandPath(s, st), grad: { x0: 0, y0: st.by, x1: 0, y1: st.ty, stops: [[0, o.fluid], [0.5, mix(o.fluid, '#ffffff', 0.25)], [1, mix(o.fluid, '#ffffff', 0.55)]] } });
    marks.push({ path: `M${f2(st.bx)} ${f2(st.by)}Q${f2((st.bx + st.tx) / 2 - 1.5)} ${f2((st.by + st.ty) / 2)} ${f2(st.tx)} ${f2(st.ty)}`, stroke: 1, cap: 'round', color: '#ffffff', alpha: 0.35 });
  }
  for (const d of s.drops) {
    marks.push({ circ: [d.x, d.y, d.r], color: o.fluid });
    marks.push({ circ: [d.x - d.r * 0.3, d.y - d.r * 0.35, d.r * 0.32], color: '#ffffff', alpha: 0.6 });
  }
  // Wetting collar climbing the finger on a slow sink.
  const men = meniscus(s);
  if (men) {
    marks.push({ path: ellipsePath(men.x, men.y, men.rx, men.ry), color: mix(o.fluid, '#ffffff', 0.3), alpha: men.a, clip: [0] });
    marks.push({ path: ellipsePath(men.x, men.y - 1, men.rx * 0.82, men.ry * 0.6), color: '#ffffff', alpha: men.a * 0.35, clip: [0] });
  }
  // Contact shadow under the finger while it presses.
  const f = s.finger;
  if (f.down && f.pen > 0.5) {
    marks.push({ path: ellipsePath(f.x, surfaceY(s, f.x) + 2, FR * 0.9 + f.pen * 0.4, 4.5), color: o.fluidDeep, alpha: clamp(0.14 + f.pen * 0.012, 0, 0.4), clip: [0] });
  }
  const panClip = `M${f2(PX - 2)} ${f2(PY - 16)}h${f2(PW + 4)}v${f2(PD + 16)}q0 8 -8 8H${f2(PX + 6)}q-8 0 -8 -8Z`;
  return { marks, clips: [body, panClip] };
}
