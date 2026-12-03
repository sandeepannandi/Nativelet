// Jelly Poke: a soft-body jelly cube on a plate. Poke it, pull it and watch the
// wobble travel through it. The solver is plain TypeScript. It feeds the native
// Skia renderer and the web preview the same drawing list, so both look the same.
export const JP_W = 320;
export const JP_H = 440;
export const CX = JP_W / 2;
export const PLATE_Y = 348;
const NX = 10;
const NY = 7;
const STEP = 1 / 120;
const TAU = Math.PI * 2;
const BASE_W = 152;
const BASE_H = 104;

/** Everything the jelly lets you tune. All fields are optional and can change while it runs. */
export type JellyOptions = {
  /** Surface colour and deep colour of the jelly, as hex. */
  jelly: string; jellyDeep: string;
  /** Spring stiffness, 0.5 to 2. Firm jelly holds its shape, soft jelly slumps. */
  firmness: number;
  /** How long the wobble rings, 0.4 to 1.6. High bounciness jiggles for longer. */
  bounciness: number;
  /** Size of the cube, 0.75 to 1.3 times normal. */
  size: number;
  /** Gravity, 0.5 to 2. High gravity squashes the cube flatter against the plate. */
  gravity: number;
  /** Tiny bubbles suspended in the jelly. */
  specks: boolean;
};
export const JELLY_DEFAULTS: JellyOptions = {
  jelly: '#ff6b81', jellyDeep: '#c22a4a', firmness: 1, bounciness: 1, size: 1, gravity: 1, specks: true,
};
export const JELLY_PRESETS: Record<string, Partial<JellyOptions>> = {
  strawberry: {},
  lime: { jelly: '#8ede5f', jellyDeep: '#2f9e44' },
  blueberry: { jelly: '#8a8af5', jellyDeep: '#3d3db8' },
  orange: { jelly: '#ffbf5e', jellyDeep: '#e0761b' },
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();
const clampOpt = (o: Partial<JellyOptions>): Partial<JellyOptions> => {
  const r: Partial<JellyOptions> = { ...o };
  const lim = (k: 'firmness' | 'bounciness' | 'size' | 'gravity', a: number, b: number) => { const v = r[k]; if (v === undefined) return; r[k] = typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : JELLY_DEFAULTS[k]; };
  lim('firmness', 0.5, 2); lim('bounciness', 0.4, 1.6); lim('size', 0.75, 1.3); lim('gravity', 0.5, 2);
  return r;
};

type Pt = { x: number; y: number; rx: number; ry: number; vx: number; vy: number };
type Spring = { i: number; j: number; L: number; k: number; c: number };
export type Jelly = {
  t: number; acc: number; rng: number; o: JellyOptions;
  pts: Pt[]; springs: Spring[];
  grab: number; finger: { x: number; y: number; vx: number; vy: number };
  restArea: number; prevArea: number;
  rings: { x: number; y: number; t: number }[];
  bubbles: { u: number; v: number; r: number; ph: number }[];
  events: string[];
};
export type JpGrad = { radial?: boolean; radius?: number; x0: number; y0: number; x1: number; y1: number; stops: [number, string][] };
export type JpMark = { path?: string; rect?: [number, number, number, number, number]; circ?: [number, number, number]; color?: string; grad?: JpGrad; alpha?: number; stroke?: number; cap?: 'round' | 'butt'; clip?: number[]; evenodd?: boolean };
export type JpScene = { marks: JpMark[]; clips: string[] };

function rand(s: Jelly) { // mulberry32
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Rest layout and spring rest lengths for the current size option. */
function layout(s: Jelly) {
  const w = BASE_W * s.o.size, h = BASE_H * s.o.size;
  const x0 = CX - w / 2, y0 = PLATE_Y - h;
  for (let iy = 0; iy < NY; iy++) for (let ix = 0; ix < NX; ix++) {
    const p = s.pts[iy * NX + ix];
    p.rx = x0 + (ix / (NX - 1)) * w;
    p.ry = y0 + (iy / (NY - 1)) * h;
  }
  for (const sp of s.springs) {
    const a = s.pts[sp.i], b = s.pts[sp.j];
    sp.L = Math.hypot(b.rx - a.rx, b.ry - a.ry);
  }
  s.restArea = bodyArea(s, true);
}

function addSpring(list: Spring[], pts: Pt[], i: number, j: number, k: number, c: number) {
  const a = pts[i], b = pts[j];
  list.push({ i, j, L: Math.hypot(b.rx - a.rx, b.ry - a.ry), k, c });
}

export function createJp(seed = 7, options: Partial<JellyOptions> = {}): Jelly {
  const o: JellyOptions = { ...JELLY_DEFAULTS, ...clampOpt(options) };
  const pts: Pt[] = [];
  for (let i = 0; i < NX * NY; i++) pts.push({ x: 0, y: 0, rx: 0, ry: 0, vx: 0, vy: 0 });
  const springs: Spring[] = [];
  const id = (ix: number, iy: number) => iy * NX + ix;
  for (let iy = 0; iy < NY; iy++) for (let ix = 0; ix < NX; ix++) {
    if (ix + 1 < NX) addSpring(springs, pts, id(ix, iy), id(ix + 1, iy), 150, 3.2);       // structural
    if (iy + 1 < NY) addSpring(springs, pts, id(ix, iy), id(ix, iy + 1), 150, 3.2);
    if (ix + 1 < NX && iy + 1 < NY) addSpring(springs, pts, id(ix, iy), id(ix + 1, iy + 1), 70, 2.2); // shear
    if (ix + 1 < NX && iy + 1 < NY) addSpring(springs, pts, id(ix + 1, iy), id(ix, iy + 1), 70, 2.2);
    if (ix + 2 < NX) addSpring(springs, pts, id(ix, iy), id(ix + 2, iy), 40, 1.6);        // bend
    if (iy + 2 < NY) addSpring(springs, pts, id(ix, iy), id(ix, iy + 2), 40, 1.6);
  }
  const s: Jelly = {
    t: 0, acc: 0, rng: seed, o, pts, springs,
    grab: -1, finger: { x: 0, y: 0, vx: 0, vy: 0 }, bubbles: [], events: [],
    restArea: 0, prevArea: 0, rings: [],
  };
  layout(s);
  for (const p of pts) { p.x = p.rx; p.y = p.ry; }
  s.prevArea = s.restArea;
  for (let i = 0; i < 14; i++) s.bubbles.push({ u: 0.8 + rand(s) * (NX - 1.6), v: 0.6 + rand(s) * (NY - 1.2), r: 1.4 + rand(s) * 2.6, ph: rand(s) * TAU });
  return s;
}

/** Change any option while the jelly runs. Out-of-range values are clamped. */
export function jpSetOptions(s: Jelly, patch: Partial<JellyOptions>) {
  const p = clampOpt(patch);
  const resize = typeof p.size === 'number' && p.size !== s.o.size;
  s.o = { ...s.o, ...p } as JellyOptions;
  if (resize) layout(s); // rest shape moves; current shape keeps its motion and settles into the new size
}

export function takeEvents(s: Jelly) { const e = s.events; s.events = []; return e; }

function nearest(s: Jelly, x: number, y: number) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < s.pts.length; i++) {
    const d = Math.hypot(s.pts[i].x - x, s.pts[i].y - y);
    if (d < bd) { bd = d; best = i; }
  }
  return { i: best, d: bd };
}

/** Press on the jelly: a poke dents it, and grabbing near an edge point pulls it. Returns what the press did. */
export function jpTouch(s: Jelly, x: number, y: number): 'poke' | 'miss' {
  const { i, d } = nearest(s, x, y);
  s.finger.x = x; s.finger.y = y; s.finger.vx = 0; s.finger.vy = 0;
  if (d > 46) { s.grab = -1; return 'miss'; }
  s.grab = i;
  s.events.push('squish');
  s.rings.push({ x, y, t: s.t });
  if (s.rings.length > 4) s.rings.shift();
  for (const p of s.pts) { // radial dent: push the surface in around the finger
    const dx = p.x - x, dy = p.y - y, dist = Math.hypot(dx, dy);
    if (dist > 1 && dist < 78) {
      const k = 200 * (1 - dist / 78);
      p.vx += (dx / dist) * k * 0.35; p.vy += (dy / dist) * k * 0.35 + k * 0.35; // bias inward/down like a real press
    }
  }
  return 'poke';
}

export function jpMove(s: Jelly, x: number, y: number) {
  const f = s.finger;
  f.vx = 0.7 * f.vx + 0.3 * (x - f.x) * 60; f.vy = 0.7 * f.vy + 0.3 * (y - f.y) * 60;
  f.x = x; f.y = y;
}

export function jpRelease(s: Jelly) {
  if (s.grab >= 0) { // fling the grabbed point with the finger's release velocity
    const p = s.pts[s.grab], f = s.finger;
    p.vx = clamp(p.vx + f.vx, -900, 900); p.vy = clamp(p.vy + f.vy, -900, 900);
  }
  s.grab = -1;
}

/** Shake the whole jelly, from the Wobble button or an accessibility action. */
export function jpWobble(s: Jelly) {
  const dir = rand(s) > 0.5 ? 1 : -1;
  for (const p of s.pts) {
    p.vx += dir * (120 + rand(s) * 160) * (0.4 + (p.ry - (PLATE_Y - BASE_H)) / BASE_H);
    p.vy -= rand(s) * 90;
  }
}

function substep(s: Jelly, dt: number) {
  const o = s.o;
  const g = 650 * o.gravity;
  const ka = 26 * o.firmness, kMul = o.firmness;
  const drag = Math.exp((-0.6 / o.bounciness) * dt);
  const dampMul = 1 / o.bounciness;
  for (const sp of s.springs) {
    const a = s.pts[sp.i], b = s.pts[sp.j];
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1e-6;
    const nx = dx / d, ny = dy / d;
    const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    const F = sp.k * kMul * (d - sp.L) + sp.c * dampMul * rel;
    a.vx += nx * F * dt; a.vy += ny * F * dt;
    b.vx -= nx * F * dt; b.vy -= ny * F * dt;
  }
  { // Volume preservation: the body pushes out along its boundary normals when
    // squeezed and pulls in when stretched, like water in a membrane. This is what
    // makes a dent bulge the sides instead of just moving the surface.
    const b = boundaryPoints(s) as Pt[];
    const A = bodyArea(s);
    const dAdt = (A - s.prevArea) / dt;
    s.prevArea = A;
    const e = s.restArea - A;
    const N = b.length;
    const F = (8 * o.firmness * e - 1.2 * o.firmness * dAdt) / N;
    for (let i = 0; i < N; i++) {
      const p = b[i], q = b[(i + 1) % N];
      const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1e-6;
      const nx = dy / L, ny = -dx / L; // outward for the boundary's winding
      p.vx += nx * F * dt; p.vy += ny * F * dt;
      q.vx += nx * F * dt; q.vy += ny * F * dt;
    }
  }
  for (const p of s.pts) { // weak pull back to the rest shape, so the cube reforms.
    // Part of gravity is pre-cancelled so the cube keeps a light, slight sag instead of slumping.
    p.vx += (p.rx - p.x) * ka * dt;
    p.vy += ((p.ry - p.y) * ka - g * 0.65) * dt;
  }
  if (s.grab >= 0) { // the finger drags one point on a stiff spring
    const p = s.pts[s.grab], f = s.finger;
    p.vx += ((f.x - p.x) * 170 - (p.vx - f.vx) * 18) * dt;
    p.vy += ((f.y - p.y) * 170 - (p.vy - f.vy) * 18) * dt;
  }
  for (const p of s.pts) {
    p.vy += g * dt;
    p.vx *= drag; p.vy *= drag;
    if (p.vx > 1400) p.vx = 1400; else if (p.vx < -1400) p.vx = -1400;
    if (p.vy > 1400) p.vy = 1400; else if (p.vy < -1400) p.vy = -1400;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.y > PLATE_Y) { // the plate: soft bounce, high friction, and a rest threshold so it truly settles
      p.y = PLATE_Y;
      if (p.vy > 0) p.vy = p.vy < 14 ? 0 : -p.vy * 0.18;
      p.vx *= 0.9;
    }
    if (p.x < 24) { p.x = 24; if (p.vx < 0) p.vx = -p.vx * 0.3; }
    else if (p.x > JP_W - 24) { p.x = JP_W - 24; if (p.vx > 0) p.vx = -p.vx * 0.3; }
  }
}

export function stepJp(s: Jelly, dt: number, reduced = false) {
  s.acc += Math.min(0.05, dt) * (reduced ? 0.55 : 1);
  while (s.acc >= STEP) { s.acc -= STEP; substep(s, STEP); s.t += STEP; }
}

/** Closed boundary of the body: top row, right column, bottom row reversed, left column reversed. */
export function boundaryPoints(s: Jelly, rest = false) {
  const out: { x: number; y: number }[] = [];
  const pick = (p: Pt) => rest ? { x: p.rx, y: p.ry } : p;
  for (let ix = 0; ix < NX; ix++) out.push(pick(s.pts[ix]));
  for (let iy = 1; iy < NY; iy++) out.push(pick(s.pts[iy * NX + NX - 1]));
  for (let ix = NX - 2; ix >= 0; ix--) out.push(pick(s.pts[(NY - 1) * NX + ix]));
  for (let iy = NY - 2; iy >= 1; iy--) out.push(pick(s.pts[iy * NX]));
  return out;
}

/** Signed area of the body polygon (positive for the boundary's winding). */
export function bodyArea(s: Jelly, rest = false): number {
  const b = boundaryPoints(s, rest);
  let a = 0;
  for (let i = 0; i < b.length; i++) { const p = b[i], q = b[(i + 1) % b.length]; a += p.x * q.y - q.x * p.y; }
  return a / 2;
}

/** Smooth closed Catmull-Rom path through the boundary points, as an SVG path string. */
export function bodyPath(s: Jelly): string {
  const b = boundaryPoints(s);
  const n = b.length;
  let d = `M${f2(b[0].x)} ${f2(b[0].y)}`;
  for (let i = 0; i < n; i++) {
    const p0 = b[(i - 1 + n) % n], p1 = b[i], p2 = b[(i + 1) % n], p3 = b[(i + 2) % n];
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += `C${f2(c1x)} ${f2(c1y)} ${f2(c2x)} ${f2(c2y)} ${f2(p2.x)} ${f2(p2.y)}`;
  }
  return d + 'Z';
}

/** Position inside the body from lattice coordinates, following the deformation. */
function inside(s: Jelly, u: number, v: number) {
  const x0 = clamp(Math.floor(u), 0, NX - 2), y0 = clamp(Math.floor(v), 0, NY - 2);
  const fu = clamp(u - x0, 0, 1), fv = clamp(v - y0, 0, 1);
  const a = s.pts[y0 * NX + x0], b = s.pts[y0 * NX + x0 + 1], c = s.pts[(y0 + 1) * NX + x0], d = s.pts[(y0 + 1) * NX + x0 + 1];
  return {
    x: (a.x * (1 - fu) + b.x * fu) * (1 - fv) + (c.x * (1 - fu) + d.x * fu) * fv,
    y: (a.y * (1 - fu) + b.y * fu) * (1 - fv) + (c.y * (1 - fu) + d.y * fu) * fv,
  };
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

export function jpScene(s: Jelly): JpScene {
  const marks: JpMark[] = [];
  const o = s.o;
  marks.push({ rect: [0, 0, JP_W, JP_H, 0], grad: { x0: 0, y0: 0, x1: 0, y1: JP_H, stops: [[0, '#fdf6ef'], [1, '#f3e2da']] } });
  // Shadow under the jelly: wider and softer the more the base spreads.
  let bx0 = Infinity, bx1 = -Infinity, by = 0;
  for (let ix = 0; ix < NX; ix++) { const p = s.pts[(NY - 1) * NX + ix]; bx0 = Math.min(bx0, p.x); bx1 = Math.max(bx1, p.x); by += p.y; }
  const baseW = (bx1 - bx0) / 2, baseX = (bx0 + bx1) / 2;
  marks.push({ path: ellipsePath(baseX, PLATE_Y + 30, baseW + 16, 11), color: '#7a4a3a', alpha: 0.16 });
  // Plate.
  marks.push({ rect: [CX - 124, PLATE_Y + 6, 248, 20, 10], grad: { x0: 0, y0: PLATE_Y + 6, x1: 0, y1: PLATE_Y + 26, stops: [[0, '#ffffff'], [1, '#dccfc6']] } });
  marks.push({ rect: [CX - 124, PLATE_Y + 6, 248, 20, 10], stroke: 1.2, color: '#b39a8c', alpha: 0.6 });
  // Caustic: light passing through the jelly pools on the plate under it.
  marks.push({ path: ellipsePath(baseX, PLATE_Y + 13, baseW * 0.78, 5.5), color: mix(o.jelly, '#ffffff', 0.55), alpha: 0.5 });
  // Body.
  const body = bodyPath(s);
  const topY = Math.min(...s.pts.slice(0, NX).map(p => p.y));
  marks.push({ path: body, grad: { x0: 0, y0: topY, x1: 0, y1: PLATE_Y, stops: [[0, mix(o.jelly, '#ffffff', 0.55)], [0.3, o.jelly], [1, o.jellyDeep]] }, alpha: 0.9 });
  marks.push({ path: body, grad: { radial: true, x0: baseX - baseW * 0.5, y0: topY + 24, radius: baseW * 1.9, x1: 0, y1: 0, stops: [[0, '#ffffff40'], [0.45, '#ffffff00'], [1, '#00000026']] } });
  // Bubbles suspended in the jelly, moving with the body.
  if (o.specks) for (const b of s.bubbles) {
    const p = inside(s, b.u, b.v);
    marks.push({ circ: [p.x, p.y + Math.sin(s.t * 0.8 + b.ph) * 1.2, b.r], color: '#ffffff', alpha: 0.22 });
  }
  // Inner light: the body is brightest at its heart, where it is thinnest to the eye.
  const midY = (topY + PLATE_Y) / 2;
  marks.push({ path: ellipsePath(baseX - baseW * 0.18, midY - 6, baseW * 0.95, (PLATE_Y - topY) * 0.52), grad: { radial: true, x0: baseX - baseW * 0.18, y0: midY - 6, radius: baseW * 1.15, x1: 0, y1: 0, stops: [[0, mix(o.jelly, '#ffffff', 0.8)], [1, '#ffffff00']] }, alpha: 0.3, clip: [0] });
  // Contact darkening: the base sits heavier on the plate.
  marks.push({ rect: [0, PLATE_Y - 26 * o.size, JP_W, 26 * o.size, 0], grad: { x0: 0, y0: PLATE_Y - 26 * o.size, x1: 0, y1: PLATE_Y, stops: [[0, '#00000000'], [1, o.jellyDeep]] }, alpha: 0.4, clip: [0] });
  // Ripple rings from recent pokes, expanding and fading on the surface.
  s.rings = s.rings.filter(r => s.t - r.t <= 0.6);
  for (const r of s.rings) {
    const age = s.t - r.t;
    marks.push({ circ: [r.x, r.y, 10 + age * 130], stroke: 2.4 * (1 - age / 0.6), cap: 'round', color: '#ffffff', alpha: 0.45 * (1 - age / 0.6), clip: [0] });
  }
  // Subsurface glow: light pools inside the jelly near the base, as in the real thing.
  marks.push({ path: ellipsePath(baseX, PLATE_Y - BASE_H * o.size * 0.22, baseW * 0.85, 20 * o.size), grad: { radial: true, x0: baseX, y0: PLATE_Y - BASE_H * o.size * 0.2, radius: baseW, x1: 0, y1: 0, stops: [[0, mix(o.jelly, '#ffffff', 0.6)], [1, '#ffffff00']] }, alpha: 0.4 });
  // 3D rim lighting: the boundary is lit edge by edge from the top-left, so it
  // brightens where the surface tilts toward the light and darkens away from it.
  const b = boundaryPoints(s) as Pt[];
  const NB = b.length;
  let cx = 0, cy = 0;
  for (const p of b) { cx += p.x; cy += p.y; }
  cx /= NB; cy /= NB;
  const LX = -0.45, LY = -0.89;
  let best = -1, bestLit = 0.25;
  for (let i = 0; i < NB; i++) {
    const p = b[i], q = b[(i + 1) % NB];
    const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1e-6;
    const nx = dy / L, ny = -dx / L;
    const lit = nx * LX + ny * LY;
    if (lit > 0.04) marks.push({ path: `M${f2(p.x)} ${f2(p.y)}L${f2(q.x)} ${f2(q.y)}`, stroke: 2.6, cap: 'round', color: '#ffffff', alpha: 0.1 + 0.5 * lit });
    else if (lit < -0.04) marks.push({ path: `M${f2(p.x)} ${f2(p.y)}L${f2(q.x)} ${f2(q.y)}`, stroke: 3, cap: 'round', color: o.jellyDeep, alpha: 0.06 + 0.24 * -lit });
    if ((p.y + q.y) / 2 < cy && lit > bestLit) { bestLit = lit; best = i; }
  }
  // The specular highlight sits on the boundary point that faces the light most,
  // so it slides over the surface as the jelly deforms.
  if (best >= 0) {
    const p = b[best];
    const gx = p.x + (cx - p.x) * 0.16, gy = p.y + (cy - p.y) * 0.16;
    marks.push({ circ: [gx, gy, 7.5], color: '#ffffff', alpha: 0.25 + 0.25 * bestLit });
    marks.push({ circ: [gx + 9, gy + 7, 3.2], color: '#ffffff', alpha: 0.3 });
  }
  return { marks, clips: [body] };
}
