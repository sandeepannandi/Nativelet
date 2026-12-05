// Smoke Flow: colourful smoke stirred by your finger, solved with Jos Stam's
// stable-fluids method for the incompressible Navier-Stokes equations.
// One step: add forces and dye, vorticity confinement, semi-Lagrangian advection
// of velocity and dye, then a pressure projection (Jacobi Poisson solve) that
// makes the velocity field divergence-free. Dye fades by exponential dissipation
// and diffuses through a small implicit solve plus the advection interpolation.
// The same module drives the native renderer, the web preview and the tests.
export const SF_N = 112;
export const SF_SIZE = 320;
const N = SF_N;
const STEP = 1 / 60;
const VORTICITY = 2.4;   // confinement strength: keeps the vortices tight
const BUOYANCY = 4.5;    // warm smoke rises, in cells/s^2 per unit density
const FADE = 0.32;       // dye dissipation rate, 1/s
const DIFFUSE = 0.00012; // dye diffusion coefficient
const JACOBI_P = 26;     // pressure iterations
const JACOBI_D = 4;      // dye diffusion iterations
const TAU = Math.PI * 2;

export type SmokeOptions = {
  /** A thin incense stream that sways on its own so the panel is alive. Default true. */
  ambient: boolean;
  /** How strongly dye-laden air rises. 0 turns buoyancy off. */
  buoyancy: number;
  /** Dye dissipation rate per second. Higher fades smoke sooner. */
  fade: number;
  /** Vorticity confinement strength. Higher keeps swirls tighter and longer-lived. */
  vorticity: number;
};
export const SMOKE_DEFAULTS: SmokeOptions = { ambient: true, buoyancy: BUOYANCY, fade: FADE, vorticity: VORTICITY };

export type Flow = {
  t: number; acc: number; o: SmokeOptions;
  u: Float32Array; v: Float32Array; u0: Float32Array; v0: Float32Array;
  p: Float32Array; div: Float32Array; w: Float32Array;
  r: Float32Array; g: Float32Array; b: Float32Array;
  r0: Float32Array; g0: Float32Array; b0: Float32Array;
  finger: { x: number; y: number; px: number; py: number; on: boolean };
  hue: number; sway: number;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const IX = (x: number, y: number) => x + y * N;

export function createFlow(options: Partial<SmokeOptions> = {}): Flow {
  const o: SmokeOptions = { ...SMOKE_DEFAULTS, ...options };
  const f = (n: number) => new Float32Array(n);
  return {
    t: 0, acc: 0, o,
    u: f(N * N), v: f(N * N), u0: f(N * N), v0: f(N * N),
    p: f(N * N), div: f(N * N), w: f(N * N),
    r: f(N * N), g: f(N * N), b: f(N * N),
    r0: f(N * N), g0: f(N * N), b0: f(N * N),
    finger: { x: 0, y: 0, px: 0, py: 0, on: false }, hue: 0.58, sway: 0,
  };
}

/** Change options while the flow runs. */
export function flowSetOptions(s: Flow, patch: Partial<SmokeOptions>) { s.o = { ...s.o, ...patch }; }

/** Clear all smoke and calm the air. */
export function clearFlow(s: Flow) {
  s.r.fill(0); s.g.fill(0); s.b.fill(0);
  s.u.fill(0); s.v.fill(0);
}

/** Hue to RGB, each channel 0..1. */
export function hueRgb(h: number): [number, number, number] {
  const x = ((h % 1) + 1) % 1 * 6, f = x - Math.floor(x), q = 1 - f;
  switch (Math.floor(x) % 6) {
    case 0: return [1, f, 0.08];
    case 1: return [q, 1, 0.08];
    case 2: return [0.08, 1, f];
    case 3: return [0.08, q, 1];
    case 4: return [f, 0.08, 1];
    default: return [1, 0.08, q];
  }
}

/** Gaussian splat of dye and momentum, in grid cells. */
export function splat(s: Flow, x: number, y: number, vx: number, vy: number, amount: number, hue: number) {
  const [cr, cg, cb] = hueRgb(hue);
  const rd = 2.1, rv = 2.8;
  const x0 = clamp(Math.floor(x - rv - 1), 1, N - 2), x1 = clamp(Math.ceil(x + rv + 1), 1, N - 2);
  const y0 = clamp(Math.floor(y - rv - 1), 1, N - 2), y1 = clamp(Math.ceil(y + rv + 1), 1, N - 2);
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const dx = i - x, dy = j - y, d2 = dx * dx + dy * dy, k = IX(i, j);
    const gd = Math.exp(-d2 / (rd * rd)) * amount;
    s.r[k] = Math.min(3, s.r[k] + gd * cr);
    s.g[k] = Math.min(3, s.g[k] + gd * cg);
    s.b[k] = Math.min(3, s.b[k] + gd * cb);
    const gv = Math.exp(-d2 / (rv * rv));
    s.u[k] += vx * gv; s.v[k] += vy * gv;
  }
}

/** Press a finger into the smoke. Coordinates are scene points (0..SF_SIZE). */
export function stirStart(s: Flow, x: number, y: number) {
  const gx = clamp(x / SF_SIZE, 0, 1) * (N - 1), gy = clamp(y / SF_SIZE, 0, 1) * (N - 1);
  s.finger = { x: gx, y: gy, px: gx, py: gy, on: true };
}

/** Drag: the finger pushes air along its path and leaves a trail of dye. */
export function stirMove(s: Flow, x: number, y: number) {
  const f = s.finger;
  if (!f.on) return;
  const gx = clamp(x / SF_SIZE, 0, 1) * (N - 1), gy = clamp(y / SF_SIZE, 0, 1) * (N - 1);
  const dx = gx - f.x, dy = gy - f.y, dist = Math.hypot(dx, dy);
  if (dist < 0.05) return;
  const steps = Math.min(12, Math.ceil(dist / 1.2));
  const cvx = clamp(dx * 26, -160, 160), cvy = clamp(dy * 26, -160, 160);
  for (let i = 1; i <= steps; i++) {
    const px = f.x + dx * (i / steps), py = f.y + dy * (i / steps);
    splat(s, px, py, cvx, cvy, 1.15, s.hue + dist * 0.004 * (i / steps));
  }
  s.hue += dist * 0.004;
  f.x = gx; f.y = gy;
}

export function stirEnd(s: Flow) { s.finger.on = false; }

function setBnd(f: Float32Array, b: number) {
  for (let i = 1; i < N - 1; i++) {
    f[IX(i, 0)] = b === 2 ? -f[IX(i, 1)] : f[IX(i, 1)];
    f[IX(i, N - 1)] = b === 2 ? -f[IX(i, N - 2)] : f[IX(i, N - 2)];
    f[IX(0, i)] = b === 1 ? -f[IX(1, i)] : f[IX(1, i)];
    f[IX(N - 1, i)] = b === 1 ? -f[IX(N - 2, i)] : f[IX(N - 2, i)];
  }
  f[IX(0, 0)] = 0.5 * (f[IX(1, 0)] + f[IX(0, 1)]);
  f[IX(0, N - 1)] = 0.5 * (f[IX(1, N - 1)] + f[IX(0, N - 2)]);
  f[IX(N - 1, 0)] = 0.5 * (f[IX(N - 2, 0)] + f[IX(N - 1, 1)]);
  f[IX(N - 1, N - 1)] = 0.5 * (f[IX(N - 2, N - 1)] + f[IX(N - 1, N - 2)]);
}

/** Jacobi solve of (I - a*laplacian) x = x0, used for the pressure Poisson equation (a=-1... c=4 form). */
function linSolve(x: Float32Array, x0: Float32Array, a: number, c: number, iters: number, b: number) {
  const inv = 1 / c;
  for (let k = 0; k < iters; k++) {
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      x[IX(i, j)] = (x0[IX(i, j)] + a * (x[IX(i - 1, j)] + x[IX(i + 1, j)] + x[IX(i, j - 1)] + x[IX(i, j + 1)])) * inv;
    }
    setBnd(x, b);
  }
}

/** Pressure projection: make the velocity field divergence-free. */
function project(u: Float32Array, v: Float32Array, p: Float32Array, div: Float32Array) {
  const h = 1 / N;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    div[IX(i, j)] = -0.5 * h * (u[IX(i + 1, j)] - u[IX(i - 1, j)] + v[IX(i, j + 1)] - v[IX(i, j - 1)]);
    p[IX(i, j)] = 0;
  }
  setBnd(div, 0); setBnd(p, 0);
  linSolve(p, div, 1, 4, JACOBI_P, 0);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    u[IX(i, j)] -= 0.5 * (p[IX(i + 1, j)] - p[IX(i - 1, j)]) / h;
    v[IX(i, j)] -= 0.5 * (p[IX(i, j + 1)] - p[IX(i, j - 1)]) / h;
  }
  setBnd(u, 1); setBnd(v, 2);
}

/** Vorticity confinement: push the field back toward its own rotation centres. */
function confine(s: Flow, dt: number) {
  const { u, v, w } = s;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    w[IX(i, j)] = 0.5 * (v[IX(i + 1, j)] - v[IX(i - 1, j)] - (u[IX(i, j + 1)] - u[IX(i, j - 1)]));
  }
  const eps = s.o.vorticity;
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
    const dwx = 0.5 * (Math.abs(w[IX(i + 1, j)]) - Math.abs(w[IX(i - 1, j)]));
    const dwy = 0.5 * (Math.abs(w[IX(i, j + 1)]) - Math.abs(w[IX(i, j - 1)]));
    const len = Math.hypot(dwx, dwy) + 1e-5, wij = w[IX(i, j)];
    u[IX(i, j)] += dt * eps * (dwy / len) * wij;
    v[IX(i, j)] -= dt * eps * (dwx / len) * wij;
  }
}

/** Semi-Lagrangian advection: trace the cell back through the velocity field and sample. */
function advect(dst: Float32Array, src: Float32Array, u: Float32Array, v: Float32Array, dt: number, b: number, decay = 1) {
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = IX(i, j);
    const x = clamp(i - dt * u[k], 0.5, N - 1.5), y = clamp(j - dt * v[k], 0.5, N - 1.5);
    const i0 = Math.floor(x), j0 = Math.floor(y), fx = x - i0, fy = y - j0;
    dst[k] = decay * (
      src[IX(i0, j0)] * (1 - fx) * (1 - fy) + src[IX(i0 + 1, j0)] * fx * (1 - fy) +
      src[IX(i0, j0 + 1)] * (1 - fx) * fy + src[IX(i0 + 1, j0 + 1)] * fx * fy);
  }
  setBnd(dst, b);
}

function substep(s: Flow, dt: number) {
  s.hue += dt * 0.045;
  if (s.o.ambient) { // incense stream: a thin swaying source near the floor
    s.sway += dt;
    const ex = N * 0.5 + Math.sin(s.sway * 0.7) * 7 + Math.sin(s.sway * 1.9) * 2.5;
    splat(s, ex, N - 7, Math.sin(s.sway * 1.3) * 6, -26, 0.5, s.hue);
  }
  confine(s, dt);
  const buo = s.o.buoyancy * dt;
  if (buo !== 0) for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = IX(i, j);
    s.v[k] -= buo * (s.r[k] + s.g[k] + s.b[k]) * 0.333;
  }
  // Velocity: advect, then project to divergence-free.
  s.u0.set(s.u); s.v0.set(s.v);
  advect(s.u, s.u0, s.u0, s.v0, dt, 1);
  advect(s.v, s.v0, s.u0, s.v0, dt, 2);
  project(s.u, s.v, s.p, s.div);
  // Dye: advect with the clean field, fade, diffuse a little.
  const decay = Math.exp(-s.o.fade * dt);
  s.r0.set(s.r); advect(s.r, s.r0, s.u, s.v, dt, 0, decay);
  s.g0.set(s.g); advect(s.g, s.g0, s.u, s.v, dt, 0, decay);
  s.b0.set(s.b); advect(s.b, s.b0, s.u, s.v, dt, 0, decay);
  const a = DIFFUSE * dt * N * N, c = 1 + 4 * a;
  s.r0.set(s.r); linSolve(s.r, s.r0, a, c, JACOBI_D, 0);
  s.g0.set(s.g); linSolve(s.g, s.g0, a, c, JACOBI_D, 0);
  s.b0.set(s.b); linSolve(s.b, s.b0, a, c, JACOBI_D, 0);
  s.t += dt;
}

export function stepFlow(s: Flow, dt: number, reduced = false) {
  s.acc += Math.min(0.05, dt) * (reduced ? 0.35 : 1);
  let guard = 0;
  while (s.acc >= STEP && guard++ < 4) { s.acc -= STEP; substep(s, STEP); }
}

/** Mean absolute divergence of the velocity field (test helper). */
export function divergence(s: Flow): number {
  let sum = 0, n = 0;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    sum += Math.abs(0.5 * (s.u[IX(i + 1, j)] - s.u[IX(i - 1, j)] + s.v[IX(i, j + 1)] - s.v[IX(i, j - 1)]));
    n++;
  }
  return sum / n;
}

/** Total dye in the panel (test helper). */
export function totalDye(s: Flow): number {
  let sum = 0;
  for (let i = 0; i < N * N; i++) sum += s.r[i] + s.g[i] + s.b[i];
  return sum;
}

/** Total enstrophy: the sum of squared curl, a measure of how swirly the flow is (test helper). */
export function enstrophy(s: Flow): number {
  let sum = 0;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const w = 0.5 * (s.v[IX(i + 1, j)] - s.v[IX(i - 1, j)] - (s.u[IX(i, j + 1)] - s.u[IX(i, j - 1)]));
    sum += w * w;
  }
  return sum;
}

/** RGBA pixels of the smoke: Beer-Lambert opacity falloff, hue from the dye mix, gradient-lit. */
export function flowPixels(s: Flow, out: Uint8ClampedArray) {
  const LX = -0.5, LY = -0.86; // light from the top-left, like a lamp
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = IX(x, y);
    const r = s.r[k], g = s.g[k], b = s.b[k];
    const d = r + g + b;
    const bright = 1 - Math.exp(-d * 0.9);            // natural density falloff
    const inv = d > 1e-4 ? 1 / d : 0;
    const xm = clamp(x, 1, N - 2), ym = clamp(y, 1, N - 2);
    const gx = (s.r[IX(xm + 1, ym)] + s.g[IX(xm + 1, ym)] + s.b[IX(xm + 1, ym)]) - (s.r[IX(xm - 1, ym)] + s.g[IX(xm - 1, ym)] + s.b[IX(xm - 1, ym)]);
    const gy = (s.r[IX(xm, ym + 1)] + s.g[IX(xm, ym + 1)] + s.b[IX(xm, ym + 1)]) - (s.r[IX(xm, ym - 1)] + s.g[IX(xm, ym - 1)] + s.b[IX(xm, ym - 1)]);
    const lit = clamp(1 - 0.55 * (gx * LX + gy * LY), 0.45, 1.6);
    const bg = 0.045 + 0.03 * (y / N);                // deep charcoal room
    const mix = bright * lit;
    const i = k * 4;
    out[i] = Math.round(255 * clamp(bg * 0.9 + r * inv * mix, 0, 1));
    out[i + 1] = Math.round(255 * clamp(bg + g * inv * mix, 0, 1));
    out[i + 2] = Math.round(255 * clamp(bg * 1.25 + b * inv * mix, 0, 1));
    out[i + 3] = 255;
  }
}
