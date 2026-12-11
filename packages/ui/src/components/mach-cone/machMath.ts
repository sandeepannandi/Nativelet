/* Mach Cone — headless math and scene builder.
 *
 * A point source flies a closed path at a set speed and emits a wavefront at a
 * fixed rate. Each front is a circle centred where the source was at the moment
 * it was emitted, growing at the wave speed, so the picture is nothing but the
 * retarded emission history. Below the wave speed the fronts spread evenly in
 * front of the source; above it they pile up ahead of it and their envelope is
 * the shock cone, whose half-angle is asin(c / v). The cone is never drawn: it
 * is the tangent line that every front shares, and the additive brightness at
 * the tangency points is where they crowd together.
 *
 * Shared by the React Native component and the web preview.
 */

export const MC_W = 320;
export const MC_H = 440;

/** Wave speed in pixels per second. The source speed is set as a multiple of it. */
export const MC_WAVE = 92;

const CX = MC_W / 2;
const CY = MC_H / 2;
const PATH_A = 118;
const PATH_B = 26;

export type Pt = { x: number; y: number };

export type McOptions = {
  /** Source speed in multiples of the wave speed. 1 is the sound barrier. */
  mach: number;
  /** Seconds between emissions. */
  emitEvery: number;
  /** Seconds a front stays on screen. */
  maxAge: number;
  /** Draw the faint dot grid. */
  showGrid: boolean;
};

export const MC_DEFAULTS: McOptions = { mach: 1.6, emitEvery: 0.05, maxAge: 2.2, showGrid: true };

export const MC_PRESETS = {
  sub: { mach: 0.7 },
  sonic: { mach: 1.05 },
  super: { mach: 1.8 },
  fast: { mach: 2.7 },
} satisfies Record<string, Partial<McOptions>>;

export type McFront = { x: number; y: number; t0: number };

export type McState = {
  options: McOptions;
  t: number;
  theta: number;
  source: Pt;
  prev: Pt;
  vel: Pt;
  fronts: McFront[];
  emitAcc: number;
  version: number;
};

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

/** Fresh fronts run warm, old ones cool: the air at a shock is the hot part. */
function frontColor(life: number): string {
  // life 1 is a brand new front: warm. life 0 is one about to fade: cool blue.
  const t = clamp(1 - life, 0, 1);
  const r = Math.round(255 + (127 - 255) * t);
  const g = Math.round(232 + (208 - 232) * t);
  const b = Math.round(198 + (255 - 198) * t);
  return `rgb(${r},${g},${b})`;
}

/** Where the source is at path phase theta: a long shallow sweep that stays inside the card. */
export function pathPoint(theta: number): Pt {
  return { x: CX + PATH_A * Math.sin(theta), y: CY + PATH_B * Math.sin(2 * theta) };
}

/** How fast the path phase moves per pixel travelled, so the source holds a constant speed. */
export function pathScale(theta: number): number {
  const dx = PATH_A * Math.cos(theta);
  const dy = 2 * PATH_B * Math.cos(2 * theta);
  return Math.hypot(dx, dy) || 1;
}

export function sourceSpeed(mach: number): number {
  return Math.max(0, mach) * MC_WAVE;
}

export function createMachCone(options?: Partial<McOptions>): McState {
  const s: McState = {
    options: { ...MC_DEFAULTS, ...options },
    t: 0,
    theta: 0,
    source: pathPoint(0),
    prev: pathPoint(0),
    vel: { x: 0, y: 0 },
    fronts: [],
    emitAcc: 0,
    version: 0,
  };
  // Start with a filled frame so the first look is not an empty card.
  const warm = 1.8;
  for (let t = 0; t < warm; t += 1 / 60) stepMach(s, 1 / 60);
  return s;
}

export function machSetOptions(s: McState, options: Partial<McOptions>) {
  s.options = { ...s.options, ...options };
  s.version += 1;
}

export function machReset(s: McState) {
  s.t = 0;
  s.theta = 0;
  s.source = pathPoint(0);
  s.prev = s.source;
  s.vel = { x: 0, y: 0 };
  s.fronts = [];
  s.emitAcc = 0;
  s.version += 1;
}

/** Advance the source and let it emit. Each front remembers only where and when it was born. */
export function stepMach(s: McState, dt: number) {
  const d = clamp(dt, 0, 0.05);
  if (!(d > 0)) return;
  s.t += d;
  const v = sourceSpeed(s.options.mach);
  s.theta += (v / pathScale(s.theta)) * d;
  const p = pathPoint(s.theta);
  s.prev = s.source;
  s.source = p;
  s.vel = { x: (p.x - s.prev.x) / d, y: (p.y - s.prev.y) / d };

  s.emitAcc += d;
  let guard = 0;
  while (s.emitAcc >= s.options.emitEvery && guard < 40) {
    s.emitAcc -= s.options.emitEvery;
    s.fronts.push({ x: p.x, y: p.y, t0: s.t });
    guard += 1;
  }
  if (s.fronts.length && s.t - s.fronts[0].t0 > s.options.maxAge) {
    s.fronts = s.fronts.filter((f) => s.t - f.t0 <= s.options.maxAge);
  }
  s.version += 1;
}

/** Radius of a front now: the wave speed times the time since it was emitted. */
export function frontRadius(s: McState, f: McFront): number {
  return MC_WAVE * (s.t - f.t0);
}

/**
 * The cone, read off the picture rather than assumed. `theory` is asin(c / v).
 * `measured` is the angle at the source to the tangent of the newest front old
 * enough to have left the source behind, which is the same line by construction
 * if the fronts really are circles of radius c * age.
 */
export function machConeAngle(s: McState): { mach: number; measured: number | null; theory: number | null } {
  const v = sourceSpeed(s.options.mach);
  const theory = v > MC_WAVE ? Math.asin(MC_WAVE / v) : null;
  let measured: number | null = null;
  for (let i = s.fronts.length - 1; i >= 0; i -= 1) {
    const f = s.fronts[i];
    const age = s.t - f.t0;
    if (age < 0.12) continue;
    const r = MC_WAVE * age;
    const d = Math.hypot(s.source.x - f.x, s.source.y - f.y);
    if (d > r) {
      measured = Math.asin(r / d);
      break;
    }
  }
  return { mach: s.options.mach, measured, theory };
}

/** One tangent point from the source to a front: the edge of the shock cone. */
export function machTangent(s: McState, f: McFront): Pt | null {
  const r = frontRadius(s, f);
  const dx = f.x - s.source.x;
  const dy = f.y - s.source.y;
  const d = Math.hypot(dx, dy);
  if (!(d > r) || d === 0) return null;
  const a = (d * d - r * r) / d;
  const h = (r * Math.sqrt(d * d - r * r)) / d;
  const ux = dx / d;
  const uy = dy / d;
  return { x: s.source.x + ux * a - uy * h, y: s.source.y + uy * a + ux * h };
}

export type McScene = { marks: McMark[]; version: number; source: Pt; fronts: number; cone: ReturnType<typeof machConeAngle> };

export function machScene(s: McState): McScene {
  const marks: McMark[] = [];
  const { maxAge } = s.options;

  marks.push({
    rect: [0, 0, MC_W, MC_H, 18],
    grad: {
      radial: true,
      x0: CX,
      y0: CY,
      radius: MC_H * 0.72,
      stops: [
        [0, '#0d131c'],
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

  for (const f of s.fronts) {
    const age = s.t - f.t0;
    const r = MC_WAVE * age;
    if (r < 0.5) continue;
    const life = clamp(1 - age / maxAge, 0, 1);
    const fall = 1 / (1 + r / 240);
    const a = Math.pow(life, 1.3) * fall * 0.62;
    if (a < 0.01) continue;
    const color = frontColor(life);
    marks.push({ circ: [f.x, f.y, r], stroke: 3.6, color: '#2f7fa8', alpha: a * 0.3, plus: true });
    marks.push({ circ: [f.x, f.y, r], stroke: 1.2, color, alpha: a, plus: true });
  }

  const speed = Math.hypot(s.vel.x, s.vel.y);
  if (speed > 1) {
    const ux = s.vel.x / speed;
    const uy = s.vel.y / speed;
    const len = Math.min(34, speed * 0.09);
    marks.push({
      path: `M ${s.source.x.toFixed(2)} ${s.source.y.toFixed(2)} L ${(s.source.x - ux * len).toFixed(2)} ${(s.source.y - uy * len).toFixed(2)}`,
      stroke: 2.6,
      color: '#ffcf8a',
      alpha: 0.6,
      cap: 'round',
      plus: true,
    });
  }

  marks.push({
    circ: [s.source.x, s.source.y, 13],
    grad: {
      radial: true,
      x0: s.source.x,
      y0: s.source.y,
      radius: 13,
      stops: [
        [0, 'rgba(255,248,232,0.95)'],
        [0.4, 'rgba(255,206,138,0.4)'],
        [1, 'rgba(255,190,110,0)'],
      ],
    },
    alpha: 0.95,
    plus: true,
  });
  marks.push({ circ: [s.source.x, s.source.y, 2.6], color: '#fffdf6' });

  return { marks, version: s.version, source: { ...s.source }, fronts: s.fronts.length, cone: machConeAngle(s) };
}

export function machStats(s: McState) {
  const v = sourceSpeed(s.options.mach);
  return {
    mach: s.options.mach,
    speed: v,
    wave: MC_WAVE,
    fronts: s.fronts.length,
    coneDeg: (machConeAngle(s).measured ?? 0) * (180 / Math.PI),
    theoryDeg: (machConeAngle(s).theory ?? 0) * (180 / Math.PI),
  };
}
