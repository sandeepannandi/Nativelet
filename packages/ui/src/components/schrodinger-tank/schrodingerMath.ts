// Schrodinger Tank: a 2D quantum wavepacket solved with the split-operator FFT method.
// i dpsi/dt = [-(1/2) laplacian + V] psi, with hbar = m = 1 and a grid spacing of 1.
// One Strang step is exp(-iV dt/2), FFT, exp(-i k^2 dt/2), inverse FFT, exp(-iV dt/2).
// Each factor is a pure phase, so the step is exactly unitary and the norm is
// conserved to round-off. The same module drives the native and web renderers.
export const SQ_N = 128;
export const SQ_SIZE = 320;
const N = SQ_N;
const DT = 0.25;
const STEPS_PER_SECOND = 120;
const TAU = Math.PI * 2;
const SIGMA = 6;

export type Layout = 'double' | 'single' | 'tunnel' | 'free';
export const LAYOUTS: Layout[] = ['double', 'single', 'tunnel', 'free'];
export const LAYOUT_LABEL: Record<Layout, string> = { double: 'Double slit', single: 'Single slit', tunnel: 'Tunnel wall', free: 'Free space' };

export type Tank = {
  t: number; acc: number; layout: Layout; absorb: boolean;
  re: Float64Array; im: Float64Array; V: Float64Array;
  kin: Float64Array; kinIm: Float64Array; mask: Float64Array;
  wr: Float64Array; wi: Float64Array; cosT: Float64Array; sinT: Float64Array;
  exposure: number; aim: { x: number; y: number; px: number; py: number; on: boolean };
  events: string[];
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** In-place iterative radix-2 FFT on length-N strided data. sign -1 forward, +1 inverse (unscaled). */
function fft1(re: Float64Array, im: Float64Array, off: number, stride: number, sign: number, t: Tank) {
  const n = N;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = off + i * stride, b = off + j * stride;
      let x = re[a]; re[a] = re[b]; re[b] = x;
      x = im[a]; im[a] = im[b]; im[b] = x;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const c = t.cosT[k * step], s = sign * t.sinT[k * step];
        const a = off + (i + k) * stride, b = off + (i + k + half) * stride;
        const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

function fft2(t: Tank, re: Float64Array, im: Float64Array, sign: number) {
  for (let y = 0; y < N; y++) fft1(re, im, y * N, 1, sign, t);
  for (let x = 0; x < N; x++) fft1(re, im, x, N, sign, t);
}

/** Potential for a layout: a vertical wall at x = 76 with slits, or a thin low barrier for tunnelling. */
export function buildPotential(layout: Layout, V: Float64Array) {
  V.fill(0);
  const wallX = 76;
  const put = (x0: number, x1: number, y0: number, y1: number, v: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) V[y * N + x] = v;
  };
  if (layout === 'double') {
    put(wallX, wallX + 4, 0, N, 3);
    put(wallX, wallX + 4, 50, 56, 0); put(wallX, wallX + 4, 72, 78, 0);
  } else if (layout === 'single') {
    put(wallX, wallX + 4, 0, N, 3);
    put(wallX, wallX + 4, 58, 70, 0);
  } else if (layout === 'tunnel') {
    put(wallX, wallX + 3, 0, N, 0.4);
  }
}

export function createTank(layout: Layout = 'double', absorb = true): Tank {
  const t: Tank = {
    t: 0, acc: 0, layout, absorb,
    re: new Float64Array(N * N), im: new Float64Array(N * N), V: new Float64Array(N * N),
    kin: new Float64Array(N * N), kinIm: new Float64Array(N * N), mask: new Float64Array(N * N),
    wr: new Float64Array(N * N), wi: new Float64Array(N * N),
    cosT: new Float64Array(N / 2), sinT: new Float64Array(N / 2),
    exposure: 0.0012, aim: { x: 0, y: 0, px: 0, py: 0, on: false }, events: [],
  };
  for (let k = 0; k < N / 2; k++) { t.cosT[k] = Math.cos((TAU * k) / N); t.sinT[k] = Math.sin((TAU * k) / N); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const kx = TAU * (x < N / 2 ? x : x - N) / N, ky = TAU * (y < N / 2 ? y : y - N) / N;
    const ph = -0.5 * (kx * kx + ky * ky) * DT;
    t.kin[y * N + x] = Math.cos(ph); t.kinIm[y * N + x] = Math.sin(ph);
    const e = Math.min(x, N - 1 - x, y, N - 1 - y), w = 12;
    t.mask[y * N + x] = e >= w ? 1 : Math.exp(-0.0035 * (w - e) * (w - e));
  }
  buildPotential(layout, t.V);
  launch(t, 28, 64, 0.8, 0);
  return t;
}

/** Replace the wavefunction with a normalised Gaussian packet at (x0, y0) with momentum (px, py). */
export function launch(t: Tank, x0: number, y0: number, px: number, py: number) {
  let norm = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - x0, dy = y - y0;
    const g = Math.exp(-(dx * dx + dy * dy) / (4 * SIGMA * SIGMA)), ph = px * x + py * y;
    const i = y * N + x;
    t.re[i] = g * Math.cos(ph); t.im[i] = g * Math.sin(ph);
    norm += g * g;
  }
  const s = 1 / Math.sqrt(norm);
  for (let i = 0; i < N * N; i++) { t.re[i] *= s; t.im[i] *= s; }
  t.events.push('launch');
}

export function setLayout(t: Tank, layout: Layout) {
  t.layout = layout; buildPotential(layout, t.V);
  launch(t, 28, 64, 0.8, 0);
}

export function takeEvents(t: Tank) { const e = t.events; t.events = []; return e; }

/** One Strang step of the split-operator scheme. */
export function stepOnce(t: Tank) {
  const { re, im, V, kin, kinIm } = t, n = N * N;
  const half = (s: number) => {
    for (let i = 0; i < n; i++) {
      if (V[i] === 0) continue;
      const c = Math.cos(-V[i] * DT * 0.5), sn = Math.sin(-V[i] * DT * 0.5);
      const a = re[i], b = im[i];
      re[i] = a * c - b * sn; im[i] = a * sn + b * c;
    }
    return s;
  };
  half(0);
  fft2(t, re, im, -1);
  for (let i = 0; i < n; i++) {
    const a = re[i], b = im[i];
    re[i] = a * kin[i] - b * kinIm[i]; im[i] = a * kinIm[i] + b * kin[i];
  }
  fft2(t, re, im, 1);
  const inv = 1 / n;
  for (let i = 0; i < n; i++) { re[i] *= inv; im[i] *= inv; }
  half(0);
  if (t.absorb) for (let i = 0; i < n; i++) { const m = t.mask[i]; if (m < 1) { re[i] *= m; im[i] *= m; } }
  t.t += DT;
}

export function stepTank(t: Tank, dt: number, reduced = false) {
  t.acc += Math.min(0.05, dt) * (reduced ? 0.5 : 1) * STEPS_PER_SECOND;
  let guard = 0;
  while (t.acc >= 1 && guard++ < 8) { t.acc -= 1; stepOnce(t); }
}

export function norm(t: Tank) { let s = 0; for (let i = 0; i < N * N; i++) s += t.re[i] * t.re[i] + t.im[i] * t.im[i]; return s; }
/** Probability that is right of the wall (x >= 84). */
export function transmitted(t: Tank) { let s = 0; for (let y = 0; y < N; y++) for (let x = 84; x < N; x++) { const i = y * N + x; s += t.re[i] * t.re[i] + t.im[i] * t.im[i]; } return s; }
export function moments(t: Tank) {
  let mx = 0, my = 0, xx = 0, yy = 0, p = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, r = t.re[i] * t.re[i] + t.im[i] * t.im[i]; p += r; mx += r * x; my += r * y; xx += r * x * x; yy += r * y * y; }
  mx /= p; my /= p;
  return { mx, my, sx: Math.sqrt(xx / p - mx * mx), sy: Math.sqrt(yy / p - my * my) };
}

/** Aim a launch: press places the packet, drag sets the momentum, release fires it. */
export function aimStart(t: Tank, x: number, y: number) { t.aim = { x: clamp(x / SQ_SIZE * N, 10, N - 10), y: clamp(y / SQ_SIZE * N, 10, N - 10), px: 0, py: 0, on: true }; }
export function aimMove(t: Tank, x: number, y: number) {
  if (!t.aim.on) return;
  const dx = (x / SQ_SIZE * N - t.aim.x) / 40, dy = (y / SQ_SIZE * N - t.aim.y) / 40, m = Math.hypot(dx, dy) || 1e-9;
  const p = clamp(m * 1.0, 0, 1.2);
  t.aim.px = (dx / m) * p; t.aim.py = (dy / m) * p;
}
export function aimEnd(t: Tank) {
  if (!t.aim.on) return;
  const a = t.aim; t.aim.on = false;
  const p = Math.hypot(a.px, a.py);
  if (p < 0.12) launch(t, a.x, a.y, 0.6, 0); else launch(t, a.x, a.y, a.px, a.py);
}

/** RGBA pixels of the field: hue is the phase of psi, brightness is |psi|^2. */
export function tankPixels(t: Tank, out: Uint8ClampedArray) {
  let mx = 0;
  for (let i = 0; i < N * N; i++) { const r = t.re[i] * t.re[i] + t.im[i] * t.im[i]; if (r > mx) mx = r; }
  t.exposure += (clamp(mx * 0.9, 0.0002, 0.01) - t.exposure) * 0.08;
  for (let i = 0; i < N * N; i++) {
    const rho = t.re[i] * t.re[i] + t.im[i] * t.im[i];
    const b = Math.sqrt(Math.min(1, rho / t.exposure));
    const h = (Math.atan2(t.im[i], t.re[i]) / TAU + 1) % 1 * 6, f = h - Math.floor(h), q = 1 - f;
    let r = 0, g = 0, bl = 0;
    switch (Math.floor(h) % 6) { case 0: r = 1; g = f; break; case 1: r = q; g = 1; break; case 2: g = 1; bl = f; break; case 3: g = q; bl = 1; break; case 4: r = f; bl = 1; break; default: r = 1; bl = q; }
    const wall = clamp(t.V[i] / 3, 0, 1) * 0 + (t.V[i] > 0 ? (t.V[i] > 1 ? 0.55 : 0.3) : 0);
    const k = i * 4, base = 0.05 + 0.1 * b;
    out[k] = Math.round(255 * (clamp(base * 0.4 + (0.2 + 0.8 * r) * b * 0.95, 0, 1) * (1 - wall) + 0.78 * wall));
    out[k + 1] = Math.round(255 * (clamp(base * 0.5 + (0.2 + 0.8 * g) * b * 0.95, 0, 1) * (1 - wall) + 0.82 * wall));
    out[k + 2] = Math.round(255 * (clamp(base + (0.2 + 0.8 * bl) * b * 0.95, 0, 1) * (1 - wall) + 0.9 * wall));
    out[k + 3] = 255;
  }
}
