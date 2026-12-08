// Splash Tank: a glass tank of water you can stir, flick and pour. The solver
// is smoothed particle hydrodynamics in the Clavet-Beaudoin-Poulin style
// (Particle-based Viscoelastic Fluid Simulation, 2005): every particle reads
// its density from a kernel sum over its neighbours, pressure and a sharper
// near-pressure push pairs apart so the fluid resists compression, viscosity
// passes between pairs as impulses, and gravity does the rest. The double
// density term is what keeps a hard flick splashing instead of blowing up.
// The solver is plain TypeScript and feeds the native Skia renderer and the
// web preview the same drawing list, so both look the same.
export const SP_W = 320;
export const SP_H = 440;

// Tank geometry: the inner faces of the glass.
const TX0 = 30, TX1 = 290;   // left / right inner walls
const TY0 = 100, TY1 = 390;  // rim / floor
const STEP = 1 / 60;
const G = 1400;              // gravity, px/s^2
const PR = 3.2;              // particle contact radius
const H = 15;                // smoothing radius
const SPACING = 7;           // rest spacing of the fill lattice
const K = 5200;              // pressure stiffness (px-unit positions, dt^2 scale)
const KN = 21000;             // near-pressure stiffness (keeps splashes coherent)
const DMAX = 0.8;            // per-pair relaxation displacement cap, px
const SIGMA = 0.25;          // viscosity, linear term
const BETA = 0.1;            // viscosity, quadratic term (calms the spray)
const XSPH = 0.6;           // velocity smoothing: stills jitter, keeps splash
const MAX_N = 980;
const STIR_R = 17;           // stirrer disc radius
const START_N = 780;

// Render grid for the smooth surface: a density splat over the tank interior.
const GX0 = TX0 - 6, GY0 = TY0 - 6, CELL = 4;
const GW = Math.floor((TX1 - TX0 + 12) / CELL) + 1;
const GH = Math.floor((TY1 - TY0 + 12) / CELL) + 1;

/** Everything the tank lets you tune. All fields optional, changeable live. */
export type SplashOptions = {
  /** Mid colour of the water, as hex. Light and deep shades derive from it. */
  tint: string;
  /** Sim speed, 0.4 to 2. */
  speed: number;
  /** Ambient droplets fall from the top until the first touch. */
  drip: boolean;
};
export const SPLASH_DEFAULTS: SplashOptions = { tint: '#2f9df0', speed: 1, drip: true };
export const SPLASH_PRESETS: Record<string, Partial<SplashOptions>> = {
  ocean: {},
  lagoon: { tint: '#2fd4c4' },
  punch: { tint: '#e0577f' },
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();
const clampOpt = (o: Partial<SplashOptions>): Partial<SplashOptions> => {
  const r: Partial<SplashOptions> = { ...o };
  const v = r.speed; if (v !== undefined) r.speed = typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0.4, 2) : SPLASH_DEFAULTS.speed;
  return r;
};

export type Splash = {
  t: number; acc: number; rng: number; o: SplashOptions; n: number;
  x: Float32Array; y: Float32Array; ox: Float32Array; oy: Float32Array;
  vx: Float32Array; vy: Float32Array; rho: Float32Array; rhoN: Float32Array;
  grid: Int32Array; nxt: Int32Array;
  finger: { x: number; y: number; vx: number; vy: number; lx: number; ly: number; down: boolean };
  touched: boolean;
  dripT: number; dripIds: number[]; pourIds: number[];
  bulkTop: number; agitation: number;
  events: string[];
  mass: Float32Array;
};
export type SpGrad = { radial?: boolean; radius?: number; x0: number; y0: number; x1: number; y1: number; stops: [number, string][] };
export type SpMark = { path?: string; rect?: [number, number, number, number, number]; circ?: [number, number, number]; color?: string; grad?: SpGrad; alpha?: number; stroke?: number; cap?: 'round' | 'butt'; clip?: number[]; evenodd?: boolean };
export type SpScene = { marks: SpMark[]; clips: string[] };

function rand(s: Splash) { // mulberry32
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Rest density of a still hex lattice under kernel (1-q)^power.
function latticeKernel(power: number) {
  let sum = 0;
  for (let row = -4; row <= 4; row++) for (let col = -4; col <= 4; col++) {
    if (row === 0 && col === 0) continue;
    const x = (col + (row % 2 ? 0.5 : 0)) * SPACING, y = row * SPACING * 0.866;
    const r = Math.hypot(x, y);
    if (r < H) sum += Math.pow(1 - r / H, power);
  }
  return sum;
}
const REST_RHO = latticeKernel(2);

// Mass a still lattice splats into one render node under the scene kernel
// (quadratic tent, radius SPLAT_R). The marching-squares threshold is a
// fraction of this, so the surface tracks the bulk. SPLAT_R and wt are
// re-declared at the scene; keep the two in sync.
const REST_CELL = (() => {
  const w = (d: number) => { const a = Math.max(0, 1 - Math.abs(d) / 12); return a * a; };
  let sum = 0;
  for (let row = -4; row <= 4; row++) for (let col = -4; col <= 4; col++) {
    const dx = (col + (row % 2 ? 0.5 : 0)) * SPACING, dy = row * SPACING * 0.866;
    sum += w(dx) * w(dy);
  }
  return sum;
})();

function spawn(s: Splash, x: number, y: number, vx: number, vy: number) {
  if (s.n >= MAX_N) return -1;
  const i = s.n++;
  s.x[i] = x; s.y[i] = y; s.ox[i] = x; s.oy[i] = y; s.vx[i] = vx; s.vy[i] = vy;
  return i;
}

function fill(s: Splash) {
  const cols = 36, rows = 22;
  const x0 = TX0 + PR + 2, y1 = TY1 - PR - 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (s.n >= START_N) return;
    const x = x0 + (c + (r % 2 ? 0.5 : 0)) * SPACING;
    const y = y1 - r * SPACING * 0.866;
    if (x > TX1 - PR - 2) continue;
    spawn(s, x, y, 0, 0);
  }
}

export function createSplash(seed = 11, options: Partial<SplashOptions> = {}): Splash {
  const o: SplashOptions = { ...SPLASH_DEFAULTS, ...clampOpt(options) };
  const s: Splash = {
    t: 0, acc: 0, rng: seed, o, n: 0,
    x: new Float32Array(MAX_N), y: new Float32Array(MAX_N),
    ox: new Float32Array(MAX_N), oy: new Float32Array(MAX_N),
    vx: new Float32Array(MAX_N), vy: new Float32Array(MAX_N),
    rho: new Float32Array(MAX_N), rhoN: new Float32Array(MAX_N),
    grid: new Int32Array(GW * GH), nxt: new Int32Array(MAX_N),
    finger: { x: SP_W / 2, y: 200, vx: 0, vy: 0, lx: SP_W / 2, ly: 200, down: false },
    touched: false, dripT: 1.2, dripIds: [], pourIds: [],
    bulkTop: 240, agitation: 0, events: [],
    mass: new Float32Array(GW * GH),
  };
  fill(s);
  return s;
}

/** Change any option while the water runs. Out-of-range values are clamped. */
export function splashSetOptions(s: Splash, patch: Partial<SplashOptions>) {
  s.o = { ...s.o, ...clampOpt(patch) } as SplashOptions;
}

export function takeSplashEvents(s: Splash) { const e = s.events; s.events = []; return e; }

/** Particle count, for tests and tuning. */
export function splashCount(s: Splash) { return s.n; }

// --- Solver ---------------------------------------------------------------

const CW = Math.ceil(SP_W / H), CH = Math.ceil(SP_H / H);
const cellOf = (x: number, y: number) => clamp(Math.floor(y / H), 0, CH - 1) * CW + clamp(Math.floor(x / H), 0, CW - 1);

function buildGrid(s: Splash) {
  s.grid.fill(-1);
  for (let i = 0; i < s.n; i++) {
    const c = cellOf(s.x[i], s.y[i]);
    s.nxt[i] = s.grid[c]; s.grid[c] = i;
  }
}

// Visit each neighbour pair (i,j), i < j, once.
function pairs(s: Splash, fn: (i: number, j: number, dx: number, dy: number, r: number) => void) {
  const { x, y, grid, nxt } = s;
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
    for (let i = grid[cy * CW + cx]; i !== -1; i = nxt[i]) {
      for (let dy = 0; dy <= 1; dy++) for (let dx = dy === 0 ? 0 : -1; dx <= 1; dx++) {
        if (dy === 0 && dx === 0) { // same cell: only later entries
          for (let j = nxt[i]; j !== -1; j = nxt[j]) {
            const ddx = x[j] - x[i], ddy = y[j] - y[i], r = Math.hypot(ddx, ddy);
            if (r < H && r > 1e-6) fn(i, j, ddx, ddy, r);
          }
          continue;
        }
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= CW || ny >= CH) continue;
        for (let j = grid[ny * CW + nx]; j !== -1; j = nxt[j]) {
          const ddx = x[j] - x[i], ddy = y[j] - y[i], r = Math.hypot(ddx, ddy);
          if (r < H && r > 1e-6) fn(i, j, ddx, ddy, r);
        }
      }
    }
  }
}

function stir(s: Splash, dt: number) {
  const f = s.finger;
  if (!f.down) { f.lx = f.x; f.ly = f.y; return; }
  const fdx = f.x - f.lx, fdy = f.y - f.ly; f.lx = f.x; f.ly = f.y;
  const R = STIR_R + PR;
  const fsp = Math.hypot(fdx, fdy) / dt;
  for (let i = 0; i < s.n; i++) {
    const dx = s.x[i] - f.x, dy = s.y[i] - f.y, r = Math.hypot(dx, dy);
    if (r >= R || r < 1e-6) continue;
    const nx = dx / r, ny = dy / r;
    // Position-based stirring: the disc shoves water out and carries it along,
    // so the position-derived velocity picks the motion up.
    s.x[i] = f.x + nx * R + fdx * 0.4; s.y[i] = f.y + ny * R + fdy * 0.4;
    if (fsp > 500) {                                              // a fast flick throws spray
      const kick = Math.min(4, (fsp - 500) * 0.003);
      s.x[i] += nx * kick; s.y[i] += ny * kick;
    }
  }
}

function walls(s: Splash) {
  for (let i = 0; i < s.n; i++) {
    if (s.x[i] < TX0 + PR) s.x[i] = TX0 + PR;
    else if (s.x[i] > TX1 - PR) s.x[i] = TX1 - PR;
    if (s.y[i] > TY1 - PR) s.y[i] = TY1 - PR;
    else if (s.y[i] < 8) s.y[i] = 8;
  }
}

function substep(s: Splash, dt: number) {
  s.t += dt;
  const { x, y, ox, oy, vx, vy, rho, rhoN, n } = s;

  // Ambient drip until the first touch.
  if (s.o.drip && !s.touched) {
    s.dripT -= dt;
    if (s.dripT <= 0 && s.n < MAX_N - 9) {
      const cx = 70 + rand(s) * 180;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        const id = spawn(s, cx + (c - 1) * 4, TY0 + 6 - r * 4, 0, 60);
        if (id >= 0) s.dripIds.push(id);
      }
      s.dripT = 2.6;
    }
  }
  if (s.dripIds.length && s.dripIds.some(i => s.y[i] > s.bulkTop - 2)) {
    s.dripIds = []; s.events.push('drop');
  }
  if (s.pourIds.length && s.pourIds.some(i => s.y[i] > s.bulkTop + 6)) {
    s.pourIds = []; s.events.push('splash');
  }

  for (let i = 0; i < n; i++) vy[i] += G * dt;

  buildGrid(s);
  pairs(s, (i, j, dx, dy, r) => { // viscosity impulses (Clavet 2005)
    const q = r / H, u = (vx[i] - vx[j]) * (dx / r) + (vy[i] - vy[j]) * (dy / r);
    if (u <= 0) return;
    const I = dt * (1 - q) * (SIGMA * u + BETA * u * u) * 0.5;
    vx[i] -= I * dx / r; vy[i] -= I * dy / r;
    vx[j] += I * dx / r; vy[j] += I * dy / r;
  });

  for (let i = 0; i < n; i++) { ox[i] = x[i]; oy[i] = y[i]; x[i] += vx[i] * dt; y[i] += vy[i] * dt; }

  buildGrid(s);
  rho.fill(0, 0, n); rhoN.fill(0, 0, n);
  pairs(s, (i, j, _dx, _dy, r) => {
    const q = 1 - r / H, q2 = q * q;
    rho[i] += q2; rho[j] += q2;
    rhoN[i] += q2 * q; rhoN[j] += q2 * q;
  });
  pairs(s, (i, j, dx, dy, r) => { // double density relaxation
    const q = 1 - r / H;
    const P = K * ((rho[i] - REST_RHO) + (rho[j] - REST_RHO)) * 0.5;
    const PN = KN * (rhoN[i] + rhoN[j]) * 0.5;
    let D = dt * dt * (P * q + PN * q * q) * 0.5;
    if (D > DMAX) D = DMAX; else if (D < -DMAX) D = -DMAX;
    const ddx = D * dx / r, ddy = D * dy / r;
    x[i] -= ddx; y[i] -= ddy; x[j] += ddx; y[j] += ddy;
  });

  stir(s, dt);
  walls(s);

  // XSPH velocity smoothing: each particle blends toward its neighbours'
  // motion, which stills numerical jitter without damping bulk flow.
  buildGrid(s);
  const svx = Float32Array.from(vx.subarray(0, n)), svy = Float32Array.from(vy.subarray(0, n));
  pairs(s, (i, j, _dx, _dy, r) => {
    const w = (1 - r / H) * XSPH * 0.5;
    svx[i] += w * (vx[j] - vx[i]); svy[i] += w * (vy[j] - vy[i]);
    svx[j] += w * (vx[i] - vx[j]); svy[j] += w * (vy[i] - vy[j]);
  });
  for (let i = 0; i < n; i++) { vx[i] = svx[i]; vy[i] = svy[i]; }

  let mean = 0;
  for (let i = 0; i < n; i++) {
    let nvx = (x[i] - ox[i]) / dt, nvy = (y[i] - oy[i]) / dt;
    const sp = Math.hypot(nvx, nvy);
    if (sp > 2600) { nvx *= 2600 / sp; nvy *= 2600 / sp; }
    const sp2 = Math.hypot(nvx, nvy);
    if (sp2 < 30) { nvx *= 0.7; nvy *= 0.7; } // rest freeze: slow water stills instead of simmering
    vx[i] = nvx; vy[i] = nvy; mean += sp2;
  }
  if (n) s.agitation = s.agitation * 0.95 + Math.min(1, mean / n / 420) * 0.05;
  // Bulk surface for events and the water gradient: the 2% quantile of
  // height, robust to spray (computed on a copy so particles stay put).
  const ys = Float32Array.from({ length: n }, (_, i) => y[i]);
  ys.sort();
  s.bulkTop = ys[Math.max(0, Math.floor(n * 0.02))];
}

export function stepSplash(s: Splash, dt: number, reduced = false) {
  s.acc += Math.min(0.05, dt) * s.o.speed * (reduced ? 0.55 : 1);
  while (s.acc >= STEP) { s.acc -= STEP; for (let k = 0; k < 3; k++) substep(s, STEP / 3); }
}

/** Press to stir: your finger is a moving solid in the water. */
export function splashTouch(s: Splash, x: number, y: number) {
  s.touched = true;
  s.finger.down = true;
  s.finger.x = clamp(x, TX0 + STIR_R, TX1 - STIR_R);
  s.finger.y = clamp(y, 8, TY1 - 4);
  s.finger.vx = 0; s.finger.vy = 0;
}

/** Drag to stir. Flick and the water throws spray. */
export function splashMove(s: Splash, x: number, y: number) {
  const f = s.finger;
  const nx = clamp(x, TX0 + STIR_R, TX1 - STIR_R), ny = clamp(y, 8, TY1 - 4);
  const evx = clamp((nx - f.x) * 60, -2500, 2500), evy = clamp((ny - f.y) * 60, -2500, 2500);
  f.vx = f.vx * 0.4 + evx * 0.6; f.vy = f.vy * 0.4 + evy * 0.6;
  f.x = nx; f.y = ny;
}

/** Lift the finger: the water settles on its own. */
export function splashRelease(s: Splash) { s.finger.down = false; s.finger.vx = 0; s.finger.vy = 0; }

/** Pour a jug: a block of water drops in from the top and splashes. */
export function splashPour(s: Splash) {
  if (s.n >= MAX_N - 56) return;
  const ids: number[] = [];
  for (let r = 0; r < 7; r++) for (let c = 0; c < 8; c++) {
    const id = spawn(s, SP_W / 2 + (c - 3.5) * 5, TY0 + 8 - r * 5, 0, 140);
    if (id >= 0) ids.push(id);
  }
  s.pourIds = ids;
  s.events.push('pour');
}

// --- Scene ----------------------------------------------------------------

const mix = (a: string, b: string, t: number) => {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const na = parseInt(pa[1], 16), nb = parseInt(pb[1], 16);
  const ch = (sh: number) => Math.round(((na >> sh & 255) * (1 - t) + (nb >> sh & 255) * t));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};
const SPLAT_R = 12;
const wt = (d: number) => { const a = Math.max(0, 1 - Math.abs(d) / SPLAT_R); return a * a; };

function splat(s: Splash) {
  const m = s.mass; m.fill(0);
  for (let i = 0; i < s.n; i++) {
    const gx = (s.x[i] - GX0) / CELL, gy = (s.y[i] - GY0) / CELL;
    const x0 = Math.max(0, Math.floor(gx - 3)), x1 = Math.min(GW - 1, Math.ceil(gx + 3));
    const y0 = Math.max(0, Math.floor(gy - 3)), y1 = Math.min(GH - 1, Math.ceil(gy + 3));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const w = wt((gx - xx) * CELL) * wt((gy - yy) * CELL);
      if (w > 0) m[yy * GW + xx] += w;
    }
  }
}

// Marching squares over the mass grid: filled body path + surface line path.
function msquares(m: Float32Array, iso: number) {
  let fill = '', line = '';
  const val = (x: number, y: number) => m[y * GW + x];
  for (let cy = 0; cy < GH - 1; cy++) for (let cx = 0; cx < GW - 1; cx++) {
    const x0 = GX0 + cx * CELL, y0 = GY0 + cy * CELL, x1 = x0 + CELL, y1 = y0 + CELL;
    const a = val(cx, cy), b = val(cx + 1, cy), c = val(cx + 1, cy + 1), d = val(cx, cy + 1);
    const idx = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (d > iso ? 1 : 0);
    if (idx === 0) continue;
    if (idx === 15) { fill += `M${f2(x0)} ${f2(y0)}L${f2(x1)} ${f2(y0)}L${f2(x1)} ${f2(y1)}L${f2(x0)} ${f2(y1)}Z`; continue; }
    const ix = (v0: number, v1: number) => (iso - v0) / (v1 - v0 || 1e-9);
    const T: [number, number] = [x0 + CELL * ix(a, b), y0];
    const R: [number, number] = [x1, y0 + CELL * ix(b, c)];
    const B: [number, number] = [x0 + CELL * ix(d, c), y1];
    const L: [number, number] = [x0, y0 + CELL * ix(a, d)];
    const TL: [number, number] = [x0, y0], TR: [number, number] = [x1, y0], BR: [number, number] = [x1, y1], BL: [number, number] = [x0, y1];
    const P = (pts: [number, number][]) => 'M' + pts.map(p => `${f2(p[0])} ${f2(p[1])}`).join('L') + 'Z';
    const S = (p: [number, number], q: [number, number]) => `M${f2(p[0])} ${f2(p[1])}L${f2(q[0])} ${f2(q[1])}`;
    switch (idx) {
      case 1: fill += P([BL, L, B]); line += S(L, B); break;
      case 2: fill += P([BR, B, R]); line += S(B, R); break;
      case 3: fill += P([BL, BR, R, L]); line += S(L, R); break;
      case 4: fill += P([TR, R, T]); line += S(R, T); break;
      case 5: fill += P([TR, R, T]) + P([BL, L, B]); line += S(R, T) + S(L, B); break;
      case 6: fill += P([T, TR, BR, B]); line += S(T, B); break;
      case 7: fill += P([BL, BR, TR, T, L]); line += S(L, T); break;
      case 8: fill += P([TL, T, L]); line += S(T, L); break;
      case 9: fill += P([TL, BL, B, T]); line += S(T, B); break;
      case 10: fill += P([TL, T, L]) + P([BR, B, R]); line += S(T, L) + S(B, R); break;
      case 11: fill += P([T, TL, BL, BR, R]); line += S(T, R); break;
      case 12: fill += P([TL, TR, R, L]); line += S(R, L); break;
      case 13: fill += P([TL, TR, R, B, BL]); line += S(R, B); break;
      case 14: fill += P([L, TL, TR, BR, B]); line += S(L, B); break;
    }
  }
  return { fill, line };
}

export function splashScene(s: Splash): SpScene {
  const marks: SpMark[] = [];
  const o = s.o;
  splat(s);
  const iso = 0.5 * REST_CELL;
  const { fill, line } = msquares(s.mass, iso);
  // Bulk surface height for events and the water gradient.
  let top = TY1;
  for (let yy = 0; yy < GH; yy++) {
    let row = 0;
    for (let xx = 0; xx < GW; xx++) row = Math.max(row, s.mass[yy * GW + xx]);
    if (row > iso * 0.8) { top = GY0 + yy * CELL; break; }
  }
  s.bulkTop = top;
  const ag = s.agitation;

  // Night-lab backdrop with a soft top light.
  marks.push({ rect: [0, 0, SP_W, SP_H, 0], grad: { x0: 0, y0: 0, x1: 0, y1: SP_H, stops: [[0, '#101a2e'], [0.6, '#0a1220'], [1, '#05080f']] } });
  marks.push({ path: `M${f2(SP_W / 2 - 120)} 0L${f2(SP_W / 2 + 120)} 0L${f2(SP_W / 2 + 170)} ${f2(SP_H)}L${f2(SP_W / 2 - 170)} ${f2(SP_H)}Z`, grad: { x0: 0, y0: 0, x1: 0, y1: SP_H, stops: [[0, '#26436b'], [1, '#00000000']] }, alpha: 0.16 });
  // Bench the tank stands on.
  marks.push({ rect: [0, TY1 + 14, SP_W, SP_H - TY1 - 14, 0], color: '#0b101c' });
  marks.push({ rect: [0, TY1 + 14, SP_W, 2, 0], color: '#1d2c44' });
  // Tank interior (the back glass).
  marks.push({ rect: [TX0 - 4, TY0 - 4, TX1 - TX0 + 8, TY1 - TY0 + 8, 10], color: '#0d1828' });

  // The water: one smooth body from the density field.
  if (fill) {
    marks.push({ path: fill, grad: { x0: 0, y0: top, x1: 0, y1: TY1, stops: [[0, mix(o.tint, '#ffffff', 0.5)], [0.18, o.tint], [1, mix(o.tint, '#04121f', 0.6)]] }, alpha: 0.94 });
    // Caustic light dancing in the body, brighter the harder it splashes.
    for (let k = 0; k < 3; k++) {
      const cy = TY1 - 26 - k * 34, w = 34 + k * 12;
      const xoff = Math.sin(s.t * (1.3 + k * 0.4) + k * 2.1) * 26;
      marks.push({ path: `M${f2(SP_W / 2 - w + xoff)} ${f2(cy)}q${f2(w / 2)} ${f2(-7 - 5 * ag)} ${f2(w)} 0`, stroke: 4 - k * 0.8, cap: 'round', color: mix(o.tint, '#ffffff', 0.7), alpha: (0.05 + 0.3 * ag) * (1 - k * 0.25), clip: [0] });
    }
    // Crisp surface line with a specular edge.
    if (line) marks.push({ path: line, stroke: 1.4, cap: 'round', color: '#eaf7ff', alpha: 0.38 + 0.2 * ag });
  }
  // Airborne spray reads as separate droplets.
  for (let i = 0; i < s.n; i++) {
    if (s.rho[i] >= REST_RHO * 0.55) continue; // inside the bulk, the smooth body covers it
    marks.push({ circ: [s.x[i], s.y[i], 2.3], color: mix(o.tint, '#ffffff', 0.65), alpha: 0.75 });
  }
  // The stirrer: a soft glow where your finger is.
  if (s.finger.down) {
    const f = s.finger;
    marks.push({ circ: [f.x, f.y, STIR_R + 6], grad: { radial: true, x0: f.x, y0: f.y, radius: STIR_R + 6, x1: 0, y1: 0, stops: [[0, '#ffffff'], [1, '#00000000']] }, alpha: 0.16 });
  }
  // The glass: outline, edge light, rim.
  marks.push({ rect: [TX0 - 4, TY0 - 4, TX1 - TX0 + 8, TY1 - TY0 + 8, 10], stroke: 2, color: '#b9d9f2', alpha: 0.5 });
  marks.push({ rect: [TX0 - 1, TY0 + 6, 3, TY1 - TY0 - 12, 1.5], grad: { x0: 0, y0: TY0, x1: 0, y1: TY1, stops: [[0, '#ffffff'], [1, '#ffffff00']] }, alpha: 0.16 });
  marks.push({ rect: [TX0 - 8, TY0 - 6, TX1 - TX0 + 16, 3, 1.5], color: '#d7ecff', alpha: 0.6 });
  return { marks, clips: fill ? [fill] : [] };
}
