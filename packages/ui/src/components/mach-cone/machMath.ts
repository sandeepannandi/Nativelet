/* Mach Cone — headless math and scene builder.
 *
 * A source holds still in the frame and the medium streams past it at the
 * source speed, which is a straight run seen from the moving source. It emits a
 * wavefront on a fixed clock; each front is a circle whose centre recedes with
 * the medium at v and whose radius grows at the wave speed c. So a front born
 * `age` ago sits a distance v*age behind the source with radius c*age, and the
 * tangent from the source to it is at asin(c*age / v*age) = asin(c/v): the shock
 * cone, exact at every speed, with no path curvature to blur it.
 *
 * Below Mach 1 the source is inside every front it has emitted, so there is no
 * tangent and no cone; above it the fronts pile up ahead of the source and the
 * envelope is the cone. Nothing draws that envelope: it is the tangent line the
 * fronts share, and the additive blend makes it the brightest thing on screen.
 *
 * Shared by the React Native component and the web preview.
 */

export const MC_W = 320;
export const MC_H = 440;

/** Wave speed in pixels per second. The source speed is set as a multiple of it. */
export const MC_WAVE = 92;

/** Where the source sits in the frame. The cone opens away from it. */
export const MC_SOURCE = { x: MC_W * 0.76, y: MC_H * 0.5 };

export type Pt = { x: number; y: number };

export type McOptions = {
  /** Source speed in multiples of the wave speed. 1 is the sound barrier. */
  mach: number;
  /** Seconds between emissions. */
  emitEvery: number;
  /** Seconds a front stays on screen. */
  maxAge: number;
  /** Seconds a front takes to fade in, so the apex does not turn into mush. */
  fadeIn: number;
  /** Draw the faint dot grid. */
  showGrid: boolean;
};

export const MC_DEFAULTS: McOptions = { mach: 1.6, emitEvery: 0.085, maxAge: 2.4, fadeIn: 0.3, showGrid: true };

export const MC_PRESETS = {
  sub: { mach: 0.7 },
  sonic: { mach: 1.05 },
  super: { mach: 1.8 },
  fast: { mach: 2.7 },
} satisfies Record<string, Partial<McOptions>>;

export type McFront = { t0: number };

export type McState = {
  options: McOptions;
  /** The speed the field is actually drawn at: eased towards options.mach so a
      speed change opens or closes the cone instead of snapping it. */
  machLive: number;
  t: number;
  fronts: McFront[];
  emitAcc: number;
  version: number;
};

/** Time constant for easing towards a new speed, in seconds. */
const MACH_EASE = 0.4;

export type McMark = {
  path?: string;
  rect?: [number, number, number, number, number];
  circ?: [number, number, number];
  stroke?: number;
  color?: string;
  alpha?: number;
  cap?: 'butt' | 'round';
  plus?: boolean;
  grad?: {
    radial: boolean;
    x0: number;
    y0: number;
    x1?: number;
    y1?: number;
    radius?: number;
    stops: [number, string][];
  };
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Fresh fronts run warm, old ones cool: the air at a shock is the hot part. */
function frontColor(life: number): string {
  const t = clamp(1 - life, 0, 1);
  const r = Math.round(255 + (127 - 255) * t);
  const g = Math.round(232 + (208 - 232) * t);
  const b = Math.round(198 + (255 - 198) * t);
  return `rgb(${r},${g},${b})`;
}

export function sourceSpeed(mach: number): number {
  return Math.max(0, mach) * MC_WAVE;
}

/** Where a front's centre is now: the medium has carried it away from the source. */
export function frontCentre(s: McState, f: McFront): Pt {
  return { x: MC_SOURCE.x - sourceSpeed(s.machLive) * (s.t - f.t0), y: MC_SOURCE.y };
}

/** Radius of a front now: the wave speed times the time since it was emitted. */
export function frontRadius(s: McState, f: McFront): number {
  return MC_WAVE * (s.t - f.t0);
}

export function createMachCone(options?: Partial<McOptions>): McState {
  const s: McState = {
    options: { ...MC_DEFAULTS, ...options },
    machLive: (options && options.mach) ?? MC_DEFAULTS.mach,
    t: 0,
    fronts: [],
    emitAcc: 0,
    version: 0,
  };
  // Fill the frame before the first look, so the card is never an empty stage.
  for (let t = 0; t < s.options.maxAge; t += 1 / 60) stepMach(s, 1 / 60);
  return s;
}

export function machSetOptions(s: McState, options: Partial<McOptions>) {
  s.options = { ...s.options, ...options };
  s.version += 1;
}

export function machReset(s: McState) {
  s.t = 0;
  s.fronts = [];
  s.emitAcc = 0;
  s.version += 1;
}

/** Advance the clock and let the source emit. A front remembers only when it was born. */
export function stepMach(s: McState, dt: number) {
  const d = clamp(dt, 0, 0.05);
  if (!(d > 0)) return;
  s.t += d;
  const target = s.options.mach;
  s.machLive += (target - s.machLive) * (1 - Math.exp(-d / MACH_EASE));
  if (Math.abs(target - s.machLive) < 1e-4) s.machLive = target;
  s.emitAcc += d;
  let guard = 0;
  while (s.emitAcc >= s.options.emitEvery && guard < 40) {
    s.emitAcc -= s.options.emitEvery;
    s.fronts.push({ t0: s.t });
    guard += 1;
  }
  if (s.fronts.length && s.t - s.fronts[0].t0 > s.options.maxAge) {
    s.fronts = s.fronts.filter((f) => s.t - f.t0 <= s.options.maxAge);
  }
  s.version += 1;
}

/** The tangent point from the source to a front: one edge of the shock cone. */
export function machTangent(s: McState, f: McFront): Pt | null {
  const r = frontRadius(s, f);
  const c = frontCentre(s, f);
  const dx = c.x - MC_SOURCE.x;
  const dy = c.y - MC_SOURCE.y;
  const d = Math.hypot(dx, dy);
  if (!(d > r) || d === 0) return null;
  const a = (d * d - r * r) / d;
  const h = (r * Math.sqrt(d * d - r * r)) / d;
  const ux = dx / d;
  const uy = dy / d;
  return { x: MC_SOURCE.x + ux * a - uy * h, y: MC_SOURCE.y + uy * a + ux * h };
}

/**
 * The cone, measured off the picture rather than assumed. `measured` is the
 * angle at the source between the line to a front's centre and the tangent to
 * that front, taken from the actual tangent point. `theory` is asin(c / v).
 */
export function machConeAngle(s: McState): { mach: number; measured: number | null; theory: number | null } {
  const v = sourceSpeed(s.machLive);
  const theory = v > MC_WAVE ? Math.asin(MC_WAVE / v) : null;
  let measured: number | null = null;
  for (let i = s.fronts.length - 1; i >= 0; i -= 1) {
    const f = s.fronts[i];
    const age = s.t - f.t0;
    if (age < 0.1) continue;
    const touch = machTangent(s, f);
    if (!touch) continue;
    const c = frontCentre(s, f);
    const toCentre = Math.atan2(c.y - MC_SOURCE.y, c.x - MC_SOURCE.x);
    const toTouch = Math.atan2(touch.y - MC_SOURCE.y, touch.x - MC_SOURCE.x);
    let diff = Math.abs(toTouch - toCentre);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    measured = diff;
    break;
  }
  return { mach: s.machLive, measured, theory };
}

export type McScene = { marks: McMark[]; version: number; source: Pt; fronts: number; cone: ReturnType<typeof machConeAngle> };

export function machScene(s: McState): McScene {
  const marks: McMark[] = [];
  const { maxAge, fadeIn } = s.options;
  const v = sourceSpeed(s.machLive);

  marks.push({
    rect: [0, 0, MC_W, MC_H, 18],
    grad: {
      radial: true,
      x0: MC_SOURCE.x,
      y0: MC_SOURCE.y,
      radius: MC_H * 0.78,
      stops: [
        [0, '#0e141e'],
        [1, '#05070b'],
      ],
    },
  });

  if (s.options.showGrid) {
    for (let y = 24; y < MC_H - 12; y += 26) {
      for (let x = 20; x < MC_W - 8; x += 26) {
        marks.push({ circ: [x, y, 0.75], color: '#1f2a3d', alpha: 0.7 });
      }
    }
  }

  // The line the medium streams along, so the cone has an axis to sit on.
  marks.push({ path: `M 8 ${MC_SOURCE.y} L ${MC_SOURCE.x} ${MC_SOURCE.y}`, stroke: 0.6, color: '#233149', alpha: 0.75 });
  marks.push({ circ: [MC_SOURCE.x, MC_SOURCE.y, 1.6], color: '#8ea6cc', alpha: 0.35 });

  for (const f of s.fronts) {
    const age = s.t - f.t0;
    const r = MC_WAVE * age;
    if (r < 8) continue;
    const life = clamp(1 - age / maxAge, 0, 1);
    const born = smoothstep(age / Math.max(0.001, fadeIn));
    const fall = 1 / (1 + r / 260);
    const a = born * Math.pow(life, 1.1) * fall * 0.74;
    if (a < 0.012) continue;
    const c = frontCentre(s, f);
    const color = frontColor(life);
    marks.push({ circ: [c.x, c.y, r], stroke: 4.6, color: '#2f7fa8', alpha: a * 0.24, plus: true });
    marks.push({ circ: [c.x, c.y, r], stroke: 1.35, color, alpha: a, plus: true });
  }

  // The source, with the medium streaming past it towards the left.
  marks.push({
    path: `M ${MC_SOURCE.x.toFixed(2)} ${MC_SOURCE.y.toFixed(2)} L ${(MC_SOURCE.x - Math.min(40, v * 0.14)).toFixed(2)} ${MC_SOURCE.y.toFixed(2)}`,
    stroke: 2.8,
    color: '#ffcf8a',
    alpha: 0.55,
    cap: 'round',
    plus: true,
  });
  marks.push({
    circ: [MC_SOURCE.x, MC_SOURCE.y, 14],
    grad: {
      radial: true,
      x0: MC_SOURCE.x,
      y0: MC_SOURCE.y,
      radius: 14,
      stops: [
        [0, 'rgba(255,248,232,0.95)'],
        [0.4, 'rgba(255,206,138,0.42)'],
        [1, 'rgba(255,190,110,0)'],
      ],
    },
    alpha: 0.95,
    plus: true,
  });
  marks.push({ circ: [MC_SOURCE.x, MC_SOURCE.y, 2.8], color: '#fffdf6' });

  return { marks, version: s.version, source: { ...MC_SOURCE }, fronts: s.fronts.length, cone: machConeAngle(s) };
}

export function machStats(s: McState) {
  const v = sourceSpeed(s.machLive);
  const cone = machConeAngle(s);
  return {
    mach: s.machLive,
    target: s.options.mach,
    speed: v,
    wave: MC_WAVE,
    fronts: s.fronts.length,
    coneDeg: ((cone.measured ?? 0) * 180) / Math.PI,
    theoryDeg: ((cone.theory ?? 0) * 180) / Math.PI,
  };
}
