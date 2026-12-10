/* Fourier Epicycles — headless math and scene builder.
 *
 * Draw a stroke, take its discrete Fourier transform, and rebuild the stroke
 * from a chain of rotating circles. The circle for harmonic k has radius
 * |c_k| and turns k times per loop, so the chain's tip retraces the drawing.
 * Nothing here is keyframed: the circles are the coefficients of the drawn
 * path, and the trace is the sum of the chosen terms.
 *
 * Shared by the React Native component and the web preview.
 */

export const FE_W = 320;
export const FE_H = 440;

const TAU = Math.PI * 2;
const CX = FE_W / 2;
const CY = FE_H * 0.46;

export type Pt = { x: number; y: number };

export type FeOptions = {
  /** How many epicycles are kept. The strongest coefficients come first. */
  harmonics: number;
  /** Steady speed, in loops per second. */
  loopsPerSecond: number;
  /** Seconds to spin up to that speed, so the chain has weight. */
  spinUp: number;
  /** Draw the stroke the user actually drew, faintly, behind the machine. */
  showGuide: boolean;
  /** Draw the epicycle rings and the arm between them. */
  showCircles: boolean;
};

export const FE_DEFAULTS: FeOptions = {
  harmonics: 48,
  loopsPerSecond: 0.34,
  spinUp: 0.6,
  showGuide: true,
  showCircles: true,
};

export const FE_PRESETS = {
  simple: { harmonics: 10, loopsPerSecond: 0.44 },
  trace: { harmonics: 48, loopsPerSecond: 0.34 },
  detail: { harmonics: 110, loopsPerSecond: 0.28 },
} satisfies Record<string, Partial<FeOptions>>;

export type Coeff = { k: number; re: number; im: number; mag: number; phase: number };

export type FeMark = {
  path?: string;
  rect?: [number, number, number, number, number];
  circ?: [number, number, number];
  stroke?: number;
  color?: string;
  alpha?: number;
  cap?: 'butt' | 'round';
  grad?: {
    radial: boolean;
    x0: number;
    y0: number;
    x1?: number;
    y1?: number;
    radius?: number;
    stops: [number, string][];
  };
  over?: boolean;
};

export type FeState = {
  options: FeOptions;
  /** The stroke as drawn, in canvas coordinates. */
  stroke: Pt[];
  /** The same stroke resampled evenly by arc length, closed into a loop. */
  curve: Pt[];
  /** Full spectrum of the centred curve, scaled to fit the stage. */
  coeffs: Coeff[];
  /** The kept harmonics, strongest first. */
  chosen: Coeff[];
  /** Where the chain is anchored, after centring. */
  anchor: Pt;
  /** The curve rebuilt from the kept harmonics, one loop's worth of points. */
  trace: Pt[];
  /** RMS reconstruction error of the kept harmonics, relative to the path size. */
  error: number;
  /** Loops completed since the stroke was set. Fractional while running. */
  phase: number;
  elapsed: number;
  version: number;
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Resample a polyline to `n` points spaced evenly by arc length, closed into a loop. */
export function resampleClosed(points: Pt[], n: number): Pt[] {
  const pts: Pt[] = [];
  for (const p of points) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-9) pts.push({ x: p.x, y: p.y });
  }
  if (pts.length < 2) return pts.length ? Array.from({ length: n }, () => ({ ...pts[0] })) : [];
  const first = pts[0];
  const last = pts[pts.length - 1];
  const closed = Math.hypot(last.x - first.x, last.y - first.y) > 1e-9;
  const loop = closed ? [...pts, { x: first.x, y: first.y }] : pts;

  const cum = [0];
  for (let i = 1; i < loop.length; i += 1) {
    cum.push(cum[i - 1] + Math.hypot(loop[i].x - loop[i - 1].x, loop[i].y - loop[i - 1].y));
  }
  const total = cum[cum.length - 1];
  if (!(total > 0)) return Array.from({ length: n }, () => ({ ...pts[0] }));

  const out: Pt[] = [];
  let seg = 1;
  for (let i = 0; i < n; i += 1) {
    const target = (i / n) * total;
    while (seg < cum.length - 1 && cum[seg] < target) seg += 1;
    const a = loop[seg - 1];
    const b = loop[seg];
    const span = cum[seg] - cum[seg - 1];
    const u = span > 0 ? (target - cum[seg - 1]) / span : 0;
    out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  }
  return out;
}

/** Discrete Fourier transform of a closed curve of points, every frequency from -N/2 to N/2-1. */
export function dft(samples: Pt[]): Coeff[] {
  const n = samples.length;
  if (!n) return [];
  const out: Coeff[] = [];
  const lo = -Math.floor(n / 2);
  const hi = Math.ceil(n / 2) - 1;
  for (let k = lo; k <= hi; k += 1) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i += 1) {
      const a = (-TAU * k * i) / n;
      const c = Math.cos(a);
      const s = Math.sin(a);
      re += samples[i].x * c - samples[i].y * s;
      im += samples[i].x * s + samples[i].y * c;
    }
    re /= n;
    im /= n;
    out.push({ k, re, im, mag: Math.hypot(re, im), phase: Math.atan2(im, re) });
  }
  return out;
}

/** The value of the series at parameter t, in loops (t = 1 is one full loop). */
export function reconstruct(coeffs: Coeff[], t: number): Pt {
  let x = 0;
  let y = 0;
  for (const c of coeffs) {
    const a = TAU * c.k * t + c.phase;
    x += c.mag * Math.cos(a);
    y += c.mag * Math.sin(a);
  }
  return { x, y };
}

/** The kept harmonics, strongest first. The constant term is left out; it is only the offset. */
export function selectTop(coeffs: Coeff[], count: number): Coeff[] {
  return coeffs
    .filter((c) => c.k !== 0)
    .sort((a, b) => b.mag - a.mag)
    .slice(0, Math.max(0, Math.floor(count)));
}

/**
 * One frame of the machine: the centre of every circle, the radius it turns on,
 * and where its tip lands. Circles come out largest first, anchored at `anchor`.
 */
export function chainAt(coeffs: Coeff[], t: number, anchor: Pt = { x: 0, y: 0 }): { circles: { x: number; y: number; r: number }[]; tip: Pt } {
  const circles: { x: number; y: number; r: number }[] = [];
  let x = anchor.x;
  let y = anchor.y;
  for (const c of coeffs) {
    const a = TAU * c.k * t + c.phase;
    circles.push({ x, y, r: c.mag });
    x += c.mag * Math.cos(a);
    y += c.mag * Math.sin(a);
  }
  return { circles, tip: { x, y } };
}

/** Sample one loop of the series built from these harmonics. */
export function traceCurve(coeffs: Coeff[], samples = 720): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < samples; i += 1) out.push(reconstruct(coeffs, i / samples));
  return out;
}

function pathFrom(points: Pt[], offsetX = 0, offsetY = 0): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x + offsetX} ${points[0].y + offsetY}`;
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i];
    d += ` L ${(p.x + offsetX).toFixed(2)} ${(p.y + offsetY).toFixed(2)}`;
  }
  return d;
}

/** A closed trefoil-ish Lissajous figure, used until the user draws. */
export function defaultStroke(): Pt[] {
  const pts: Pt[] = [];
  const n = 300;
  for (let i = 0; i < n; i += 1) {
    const u = (i / n) * TAU;
    const r = 64 + 62 * Math.cos(5 * u);
    pts.push({ x: CX + r * Math.cos(u), y: CY + r * Math.sin(u) });
  }
  return pts;
}

function rebuild(s: FeState) {
  const n = 512;
  const curve = resampleClosed(s.stroke, n);
  s.curve = curve;
  if (curve.length < 8) {
    s.coeffs = [];
    s.chosen = [];
    s.trace = [];
    s.error = 0;
    s.version += 1;
    return;
  }
  let mx = 0;
  let my = 0;
  for (const p of curve) {
    mx += p.x;
    my += p.y;
  }
  mx /= curve.length;
  my /= curve.length;
  const centred = curve.map((p) => ({ x: p.x - mx, y: p.y - my }));

  const coeffs = dft(centred);
  const chosen = selectTop(coeffs, s.options.harmonics);

  const raw = traceCurve(chosen, 720);
  let maxR = 1e-6;
  for (const p of raw) maxR = Math.max(maxR, Math.hypot(p.x, p.y));
  const limit = Math.min(FE_W * 0.42, FE_H * 0.32);
  const scale = maxR > limit ? limit / maxR : 1;

  const scaled = coeffs.map((c) => ({ ...c, re: c.re * scale, im: c.im * scale, mag: c.mag * scale }));
  s.coeffs = scaled;
  s.chosen = selectTop(scaled, s.options.harmonics);
  s.anchor = { x: CX, y: CY };
  s.trace = traceCurve(s.chosen, 720);

  // How far the kept harmonics sit from the path they are drawn from.
  let err = 0;
  let size = 0;
  for (let i = 0; i < centred.length; i += 1) {
    const p = reconstruct(s.chosen, i / centred.length);
    err += (p.x - centred[i].x * scale) ** 2 + (p.y - centred[i].y * scale) ** 2;
    size += (centred[i].x * scale) ** 2 + (centred[i].y * scale) ** 2;
  }
  s.error = size > 0 ? Math.sqrt(err / size) : 0;
  s.version += 1;
}

export function createFourierEpicycles(options?: Partial<FeOptions>): FeState {
  const s: FeState = {
    options: { ...FE_DEFAULTS, ...options },
    stroke: defaultStroke(),
    curve: [],
    coeffs: [],
    chosen: [],
    anchor: { x: CX, y: CY },
    trace: [],
    error: 0,
    phase: 0,
    elapsed: 0,
    version: 0,
  };
  rebuild(s);
  return s;
}

/** Replace the drawn stroke. The phase restarts so the new path draws itself from the start. */
export function feSetStroke(s: FeState, points: Pt[]) {
  if (points.length < 4) return;
  s.stroke = points.map((p) => ({ x: p.x, y: p.y }));
  s.phase = 0;
  s.elapsed = 0;
  rebuild(s);
}

/** Go back to the sample curve. */
export function feReset(s: FeState) {
  s.stroke = defaultStroke();
  s.phase = 0;
  s.elapsed = 0;
  rebuild(s);
}

/** Draw the same path again from the start. */
export function feReplay(s: FeState) {
  s.phase = 0;
  s.elapsed = 0;
}

export function feSetOptions(s: FeState, options: Partial<FeOptions>) {
  const before = s.options.harmonics;
  s.options = { ...s.options, ...options };
  if (s.options.harmonics !== before) rebuild(s);
}

/** Advance the machine. The speed eases in, so the chain starts from rest. */
export function stepFe(s: FeState, dt: number) {
  if (!s.chosen.length) return;
  const step = clamp(dt, 0, 0.05);
  s.elapsed += step;
  const ramp = smoothstep(s.elapsed / Math.max(0.05, s.options.spinUp));
  s.phase += s.options.loopsPerSecond * ramp * step;
}

export type FeScene = { marks: FeMark[]; version: number; tip: Pt; loops: number };

export function feScene(s: FeState): FeScene {
  const marks: FeMark[] = [];
  const t = s.phase;
  const loops = Math.floor(t);

  marks.push({
    rect: [0, 0, FE_W, FE_H, 18],
    grad: {
      radial: true,
      x0: CX,
      y0: CY,
      radius: FE_H * 0.75,
      stops: [
        [0, '#12161f'],
        [1, '#080a0e'],
      ],
    },
  });

  // Instrument mat: a few concentric rings and crosshair through the anchor.
  for (const r of [26, 52, 78, 104]) {
    marks.push({ circ: [s.anchor.x, s.anchor.y, r], stroke: 0.6, color: '#2a3354', alpha: 0.5 });
  }
  marks.push({ path: `M ${s.anchor.x - 120} ${s.anchor.y} L ${s.anchor.x + 120} ${s.anchor.y}`, stroke: 0.5, color: '#28324a', alpha: 0.6 });
  marks.push({ path: `M ${s.anchor.x} ${s.anchor.y - 130} L ${s.anchor.x} ${s.anchor.y + 130}`, stroke: 0.5, color: '#28324a', alpha: 0.6 });

  if (s.options.showGuide && s.curve.length > 1) {
    marks.push({ path: pathFrom(s.curve) + ' Z', stroke: 1, color: '#2c3646', alpha: 0.55, cap: 'round' });
  }

  const { circles, tip } = chainAt(s.chosen, t % 1, s.anchor);

  if (s.options.showCircles) {
    for (let i = circles.length - 1; i >= 0; i -= 1) {
      const c = circles[i];
      if (c.r < 0.6) continue;
      const weight = clamp(c.r / 22, 0, 1);
      marks.push({ circ: [c.x, c.y, c.r], stroke: 0.8, color: '#9db2d4', alpha: 0.16 + 0.44 * weight });
    }
    const arm: Pt[] = [{ x: s.anchor.x, y: s.anchor.y }];
    for (const c of circles) arm.push({ x: c.x, y: c.y });
    arm.push(tip);
    marks.push({ path: pathFrom(arm), stroke: 0.7, color: '#7d8fb3', alpha: 0.3 });
  }

  const shown = t >= 1 ? s.trace.length : Math.max(2, Math.floor(t * s.trace.length));
  if (shown >= 2) {
    const d = pathFrom(s.trace.slice(0, shown), s.anchor.x, s.anchor.y);
    marks.push({ path: d, stroke: 7, color: '#f0a63c', alpha: 0.1, cap: 'round' });
    marks.push({ path: d, stroke: 3.2, color: '#f6bd63', alpha: 0.5, cap: 'round' });
    marks.push({ path: d, stroke: 1.5, color: '#fff4dc', alpha: 0.95, cap: 'round' });
  }

  marks.push({
    circ: [tip.x, tip.y, 11],
    grad: {
      radial: true,
      x0: tip.x,
      y0: tip.y,
      radius: 11,
      stops: [
        [0, 'rgba(255,252,240,0.95)'],
        [0.4, 'rgba(255,214,150,0.45)'],
        [1, 'rgba(255,190,110,0)'],
      ],
    },
    alpha: 0.9,
    over: true,
  });
  marks.push({ circ: [tip.x, tip.y, 2.2], color: '#fffdf6', over: true });
  marks.push({ circ: [s.anchor.x, s.anchor.y, 1.6], color: '#8ea6cc', alpha: 0.5, over: true });

  return { marks, version: s.version * 1000 + Math.round(t * 720), tip, loops };
}

export function feStats(s: FeState) {
  return {
    harmonics: s.chosen.length,
    kept: s.chosen.length,
    available: s.coeffs.length,
    error: s.error,
    loops: Math.floor(s.phase),
    phase: s.phase % 1,
  };
}
