/* Slinky Drop — headless solver and scene builder.
 *
 * A slinky hangs from a hook by its top coil. Let go and the bottom of the
 * coil does not fall: it hangs in the air while the collapse travels down,
 * and only then does the whole thing fold up and drop.
 *
 * The model is a chain of point masses joined by linear springs, which is
 * exactly the textbook slinky:
 *
 *  - Node 0 hangs from the hook. Node i sits below node i-1, and the spring
 *    between them is stretched by the weight hanging under it, so the coils
 *    are widest at the top and tightest at the bottom, as they are on a real
 *    slinky.
 *  - Every node feels gravity plus the difference between the tension below
 *    it and the tension above it. At rest that difference is exactly its own
 *    weight, so nothing moves.
 *  - Release only unpins node 0. Nothing else changes, which is the whole
 *    point: the bottom node still has its own weight pulling it down and the
 *    same tension holding it up, so its acceleration is zero and it stays
 *    where it is. The top node is pulled down by the entire weight of the
 *    chain, falls into the slack of the first spring, and that slack runs
 *    down the coil as the collapse front.
 *  - Coils cannot pass through each other: a one-sided minimum length is
 *    projected after each step, so the coil folds into a solid stack rather
 *    than a tangle.
 *
 * Nothing here is keyframed or timed. The delay before the bottom moves is
 * the time the collapse front takes to reach it, which falls out of the
 * stiffness, the mass and gravity.
 */

export const SD_W = 320;
export const SD_H = 440;

export type P2 = { x: number; y: number };

/** A linear or radial gradient in card points. */
export type Fill = string | { lin: [number, number, number, number]; stops: [number, string][] } | { rad: [number, number, number]; stops: [number, string][] };

export type SdMark =
  | { k: 'poly'; pts: P2[]; fill: Fill; alpha?: number }
  | { k: 'path'; d: string; fill?: Fill; stroke?: Fill | string; sw?: number; alpha?: number }
  | { k: 'line'; a: P2; b: P2; color: string; w: number; alpha?: number };

export type SdOptions = {
  /** Coils, one point mass each. */
  segments: number;
  /** Spring constant of one coil-to-coil spring, in scene mass units per point. */
  stiffness: number;
  /** Mass of one coil. */
  mass: number;
  /** Downward acceleration, points per second squared. */
  gravity: number;
  /** Length of one coil-to-coil spring when it carries nothing: the pitch the
   *  ribbon sits at when the coils are resting on each other. */
  natural: number;
  /** Closest two coils can get: the thickness of the ribbon. */
  stack: number;
  /** Radius of the coil. */
  radius: number;
  /** Fraction of velocity shed per second while the coil swings free. */
  damping: number;
};

export const SD_DEFAULTS: SdOptions = {
  segments: 72,
  stiffness: 28000,
  mass: 1,
  gravity: 3000,
  natural: 0.26,
  stack: 0.26,
  radius: 19,
  damping: 0.35,
};

/** Where the top coil hangs, how far down the floor is, both in scene points. */
export const SD_HOOK_Y = 20;
export const SD_FLOOR_Y = 372;

/** Fixed solver step. Small enough for the stiffest spring the options allow. */
export const SD_STEP = 1 / 720;

export type SdState = {
  opts: SdOptions;
  /** Coil positions, top first, in points below the top of the card. */
  y: Float64Array;
  /** Positions at the start of the step, for the velocity update. */
  prev: Float64Array;
  /** Coil velocities, downward positive. */
  v: Float64Array;
  n: number;
  /** True while the hook still holds the top coil. */
  held: boolean;
  /** Seconds since the hook let go. */
  t: number;
  /** Seconds since the last reset, for the idle sway before the drop. */
  idle: number;
  /** Leftover time not yet stepped, so the solve is frame-rate independent. */
  acc: number;
  /** The height the bottom coil started at, and when it first moved off it. */
  bottomY: number;
  bottomMovedAt: number;
  /** Where the middle of the hanging coil sits, for the camera. */
  mid: number;
  /** Bumped whenever the shelf is hung up again, so the renderer can clear. */
  runs: number;
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The length one coil-to-coil spring takes under the weight hanging below it. */
function restLength(opts: SdOptions, below: number): number {
  return opts.natural + (below * opts.mass * opts.gravity) / opts.stiffness;
}

/** Total length of the coil hanging at rest, hook to last coil. */
export function sdHangLength(opts: SdOptions): number {
  let total = 0;
  for (let i = 0; i < opts.segments - 1; i += 1) total += restLength(opts, opts.segments - 1 - i);
  return total;
}

/** Hang the coil: every spring carries the weight below it and nothing moves. */
export function sdInit(options?: Partial<SdOptions>): SdState {
  const opts: SdOptions = { ...SD_DEFAULTS, ...options };
  const n = Math.max(4, Math.round(opts.segments));
  const y = new Float64Array(n);
  const v = new Float64Array(n);
  const prev = new Float64Array(n);
  let at = SD_HOOK_Y;
  y[0] = at;
  for (let i = 0; i < n - 1; i += 1) {
    at += restLength(opts, n - 1 - i);
    y[i + 1] = at;
  }
  const s: SdState = {
    opts: { ...opts, segments: n },
    y,
    v,
    prev,
    n,
    held: true,
    t: 0,
    idle: 0,
    acc: 0,
    bottomY: y[n - 1],
    bottomMovedAt: -1,
    mid: SD_HOOK_Y + (y[n - 1] - SD_HOOK_Y) / 2,
    runs: 0,
  };
  return s;
}

/** Change the slinky while it hangs: stiffer, heavier, longer. Re-hangs it. */
export function sdSetOptions(s: SdState, options: Partial<SdOptions>): void {
  const next = sdInit({ ...s.opts, ...options });
  s.opts = next.opts;
  s.y = next.y;
  s.v = next.v;
  s.prev = next.prev;
  s.n = next.n;
  s.held = true;
  s.t = 0;
  s.idle = 0;
  s.acc = 0;
  s.bottomY = next.bottomY;
  s.bottomMovedAt = -1;
  s.mid = next.mid;
  s.runs += 1;
}

/** Let go of the hook. This is the only input the drop needs. */
export function sdRelease(s: SdState): void {
  if (!s.held) return;
  s.held = false;
  s.t = 0;
  s.bottomMovedAt = -1;
  s.bottomY = s.y[s.n - 1];
}

/** Hang it back up. */
export function sdReset(s: SdState): void {
  const next = sdInit(s.opts);
  s.y = next.y;
  s.v = next.v;
  s.n = next.n;
  s.held = true;
  s.t = 0;
  s.idle = 0;
  s.acc = 0;
  s.bottomY = next.bottomY;
  s.bottomMovedAt = -1;
  s.mid = next.mid;
  s.runs += 1;
}


/**
 * A run of coils that are touching is a solid stack standing on whatever is
 * under it. When that is the floor, the stack is closed up from its foot, which
 * is exact in one sweep and is what makes the collapsed slinky a puck rather
 * than a springy tangle. Runs that are still in the air are left to the
 * pairwise solve, because there the stack is free to move as a whole.
 */
/**
 * A run of coils that have met is a solid stack, so it is closed up to the
 * ribbon's own spacing about its centre, which keeps the run's momentum. The
 * pairwise solve alone lets a long run sag a little further every step under
 * the weight above it; this keeps a packed length of slinky rigid.
 */
function compactRuns(s: SdState): void {
  const { y, n, opts } = s;
  const lmin = opts.stack;
  let i = 0;
  while (i < n - 1) {
    if (y[i + 1] - y[i] >= lmin) {
      i += 1;
      continue;
    }
    let b = i;
    while (b < n - 2 && y[b + 1] - y[b] < lmin) b += 1;
    const a = i;
    const m = b - a + 2;
    if (s.held && a === 0) {
      for (let k = 0; k < m; k += 1) y[a + k] = SD_HOOK_Y + k * lmin;
    } else {
      let mean = 0;
      for (let k = 0; k < m; k += 1) mean += y[a + k];
      mean /= m;
      const span = (m - 1) * lmin;
      for (let k = 0; k < m; k += 1) y[a + k] = mean - span / 2 + k * lmin;
    }
    i = b + 1;
  }
}

function stackOnFloor(s: SdState): void {
  const { y, v, n, opts } = s;
  const lmin = opts.stack;
  // Start at the bottom coil: the stack runs up from whatever is resting on
  // the floor, and it stops the moment the coil leaves the pile.
  let supported = y[n - 1] >= SD_FLOOR_Y - 1e-6;
  for (let i = n - 2; i >= 0 && supported; i -= 1) {
    const len = y[i + 1] - y[i];
    if (len < lmin) y[i] = y[i + 1] - lmin;
    // Coils that are exactly touching are still part of the pile; only a coil
    // that has pulled clear of the one below it ends the run.
    else if (len > lmin + 1e-6) supported = false;
    if (supported) {
      // A coil resting on the coil below it does not creep down through it.
      if (v[i] > v[i + 1]) v[i] = v[i + 1];
      y[i] = Math.min(y[i], y[i + 1] - lmin);
    }
  }
  if (s.held) {
    y[0] = SD_HOOK_Y;
    v[0] = 0;
  }
}

/** One fixed step of the chain. */
function substep(s: SdState, h: number): void {
  const { y, v, n, opts } = s;
  const k = opts.stiffness;
  const m = opts.mass;
  const g = opts.gravity;
  const l0 = opts.natural;
  const lmin = opts.stack;

  // Tension in the spring under each node, and the one above it. A coil is
  // pulled down by the weight below it and up by the spring above it, and at
  // rest those two differ by exactly its own weight, so nothing moves.
  let above = 0;
  for (let i = 0; i < n; i += 1) {
    const below = i < n - 1 ? k * (y[i + 1] - y[i] - l0) : 0;
    if (s.held && i === 0) {
      v[0] = 0;
      y[0] = SD_HOOK_Y;
    } else {
      const a = g + (below - above) / m;
      v[i] += a * h;
    }
    above = below;
  }

  // Integrate, shed a little energy.
  const damp = Math.max(0, 1 - opts.damping * h);
  for (let i = 0; i < n; i += 1) {
    v[i] *= damp;
    y[i] += v[i] * h;
  }

  // The coils cannot pass through each other. The correction is symmetric, so
  // a pair that meets keeps its momentum, and the closing velocity is taken out
  // so they stop rather than bounce.
  for (let pass = 0; pass < 20; pass += 1) {
    for (let i = 0; i < n - 1; i += 1) {
      const len = y[i + 1] - y[i];
      if (len >= lmin) continue;
      const topHeld = s.held && i === 0;
      const w1 = topHeld ? 0 : 1;
      const w = w1 + 1;
      const push = (lmin - len) / w;
      y[i] -= push * w1;
      y[i + 1] += push;
      const closing = v[i + 1] - v[i];
      if (closing < 0) {
        const shared = (v[i] * w1 + v[i + 1]) / w;
        if (w1) v[i] = shared;
        v[i + 1] = shared;
      }
    }
    for (let i = 0; i < n; i += 1) {
      if (y[i] > SD_FLOOR_Y) {
        y[i] = SD_FLOOR_Y;
        if (v[i] > 0) v[i] = 0;
      }
    }
  }
  compactRuns(s);
  for (let i = 0; i < n; i += 1) if (y[i] > SD_FLOOR_Y) y[i] = SD_FLOOR_Y;
  stackOnFloor(s);
  if (s.held) v[0] = 0;
}

/** Advance the drop. Frame-rate independent: the solve runs on a fixed step. */
export function sdStep(s: SdState, dt: number): void {
  const step = clamp(dt, 0, 0.05);
  s.acc += step;
  let guard = 0;
  while (s.acc >= SD_STEP && guard < 600) {
    substep(s, SD_STEP);
    s.acc -= SD_STEP;
    if (!s.held) {
      s.t += SD_STEP;
      const moved = Math.abs(s.y[s.n - 1] - s.bottomY);
      if (s.bottomMovedAt < 0 && moved > 0.5) s.bottomMovedAt = s.t;
    } else {
      s.idle += SD_STEP;
    }
    guard += 1;
  }
}

/** Run the drop for a fixed time, for tests and for baking frames. */
export function sdRun(s: SdState, seconds: number): void {
  const steps = Math.round(seconds / SD_STEP);
  for (let i = 0; i < steps; i += 1) {
    substep(s, SD_STEP);
    if (!s.held) {
      s.t += SD_STEP;
      const moved = Math.abs(s.y[s.n - 1] - s.bottomY);
      if (s.bottomMovedAt < 0 && moved > 0.5) s.bottomMovedAt = s.t;
    } else {
      s.idle += SD_STEP;
    }
  }
}

/** How long the coil is, hook to last coil, right now. */
export function sdLength(s: SdState): number {
  return s.y[s.n - 1] - s.y[0];
}

/** The bottom coil's height above the floor. */
export function sdClearance(s: SdState): number {
  return SD_FLOOR_Y - s.y[s.n - 1];
}

/* ------------------------------------------------------------------ camera */

/** Card centre the coil hangs about, and how far the camera looks down. */
const CX = 160;
const CY = 220;
const TILT = 0.21;
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);

/**
 * Project a coil point. `yDown` is points below the top of the card, `z` is
 * toward the viewer. The camera looks down a little, so the far side of every
 * turn sits higher than the near side and the coil reads as a tube rather than
 * a flat ladder.
 */
export function sdProject(x: number, yDown: number, z: number, mid = 170): P2 {
  const persp = 1 / (1 - z / 1400);
  return { x: CX + x * persp, y: CY + (yDown - mid) * COS + z * SIN * persp };
}

/* ------------------------------------------------------------------- scene */

const pathOf = (pts: P2[]): string => {
  let d = '';
  for (let i = 0; i < pts.length; i += 1) {
    d += (i ? 'L' : 'M') + pts[i].x.toFixed(2) + ' ' + pts[i].y.toFixed(2);
  }
  return d;
};

/** How many points to sample round one turn. Enough that the arc reads as a curve. */
const ARC = 9;

export type SdScene = { marks: SdMark[] };

/**
 * Build the draw list: wall, floor, the coil's shadow, the coil itself, and the
 * hook it hangs from. The coil is drawn as a ribbon: the far half of every turn
 * first, then the near half, so the turns overlap the way a real coil does.
 */
export function sdScene(s: SdState): SdScene {
  const marks: SdMark[] = [];
  const mid = s.mid;
  const R = s.opts.radius;

  // The stage: a pale wall with the light coming from above and a little to the left.
  marks.push({
    k: 'poly',
    pts: [{ x: 0, y: 0 }, { x: SD_W, y: 0 }, { x: SD_W, y: SD_H }, { x: 0, y: SD_H }],
    fill: { lin: [0, 0, 0, SD_H], stops: [[0, '#fdfbf6'], [0.55, '#f4f1e8'], [1, '#e8e2d4']] },
  });

  // Floor: the plane the collapsed coil lands on.
  const floor = sdProject(0, SD_FLOOR_Y, 0, mid).y;
  marks.push({
    k: 'poly',
    pts: [{ x: 0, y: floor }, { x: SD_W, y: floor }, { x: SD_W, y: SD_H }, { x: 0, y: SD_H }],
    fill: { lin: [0, floor, 0, SD_H], stops: [[0, '#efe9da'], [1, '#e0d9c8']] },
  });
  marks.push({ k: 'line', a: { x: 0, y: floor }, b: { x: SD_W, y: floor }, color: '#cfc6b2', w: 1, alpha: 0.9 });

  // The coil's shadow on the floor, thrown by a light above and to the left.
  // It tightens and darkens as the coil comes down onto it.
  const low = s.y[s.n - 1];
  const lift = clamp((SD_FLOOR_Y - low) / (SD_FLOOR_Y - SD_HOOK_Y), 0, 1);
  const shadow = sdProject(0, SD_FLOOR_Y, 0, mid);
  const sr = R * (1.15 + 0.5 * lift);
  marks.push({
    k: 'poly',
    pts: ellipse(shadow.x + 6, shadow.y + 4, sr * 1.35, sr * 0.3),
    fill: { rad: [shadow.x + 6, shadow.y + 4, sr * 1.35], stops: [[0, `rgba(78,66,45,${0.24 + 0.2 * (1 - lift)})`], [0.55, 'rgba(78,66,45,0.09)'], [1, 'rgba(78,66,45,0)']] },
  });

  // The mount: a brass plate on the ceiling, a short stem, and a hook the top
  // coil sits in.
  const cx = sdProject(0, SD_HOOK_Y, 0, mid).x;
  const hookY = sdProject(0, SD_HOOK_Y, 0, mid).y;
  marks.push({
    k: 'poly',
    pts: [
      { x: cx - 15, y: hookY - 34 },
      { x: cx + 15, y: hookY - 34 },
      { x: cx + 15, y: hookY - 27 },
      { x: cx - 15, y: hookY - 27 },
    ],
    fill: { lin: [cx - 15, hookY - 34, cx + 15, hookY - 27], stops: [[0, '#c8b184'], [0.5, '#9d8a5f'], [1, '#7a6a45']] },
  });
  marks.push({ k: 'line', a: { x: cx, y: hookY - 27 }, b: { x: cx, y: hookY - 4 }, color: '#8f7d52', w: 3 });
  const cup: P2[] = [];
  for (let i = 0; i <= 14; i += 1) {
    const a = Math.PI * (i / 14);
    cup.push({ x: cx + Math.cos(a) * 7, y: hookY - 2 + Math.sin(a) * 7 });
  }
  marks.push({
    k: 'path',
    d: pathOf(cup),
    stroke: { lin: [cx - 7, hookY - 2, cx + 7, hookY + 6], stops: [[0, '#e6d3a0'], [0.45, '#a89160'], [1, '#6f5d39']] },
    sw: 2.6,
  });

  // The ribbon: far half of every turn, then the near half.
  const turns = s.n - 1;
  const back: SdMark[] = [];
  const front: SdMark[] = [];
  for (let i = 0; i < turns; i += 1) {
    const y0 = s.y[i];
    const y1 = s.y[i + 1];
    const near: P2[] = [];
    const far: P2[] = [];
    for (let j = 0; j <= ARC; j += 1) {
      const a = (j / ARC) * Math.PI;
      const t = (a / (Math.PI * 2)) % 1;
      const yD = y0 + (y1 - y0) * t;
      // Near half: z > 0, in front of the axis.
      near.push(sdProject(Math.cos(a) * R, yD, Math.sin(a) * R, mid));
      far.push(sdProject(Math.cos(a + Math.PI) * R, yD + (y1 - y0) * 0.5, Math.sin(a + Math.PI) * R, mid));
    }
    // The ribbon has thickness across the coil, not along it: one bright edge
    // and one dark edge per turn is what makes it read as steel.
    const n0 = near[0];
    const n1 = near[near.length - 1];
    front.push({
      k: 'path',
      d: pathOf(near),
      stroke: { lin: [n0.x, n0.y, n1.x, n1.y], stops: [[0, '#fbfcfd'], [0.35, '#d3dae0'], [0.75, '#9aa4ad'], [1, '#7d868f']] },
      sw: 1.9,
    });
    const f0 = far[0];
    const f1 = far[far.length - 1];
    back.push({
      k: 'path',
      d: pathOf(far),
      stroke: { lin: [f0.x, f0.y, f1.x, f1.y], stops: [[0, '#8d969e'], [1, '#5d666e']] },
      sw: 1.9,
    });
  }
  marks.push(...back, ...front);

  // The cut end of the ribbon at the bottom of the coil.
  const endA = sdProject(R, s.y[s.n - 1], 0, mid);
  const endB = sdProject(-R, s.y[s.n - 1], 0, mid);
  marks.push({ k: 'line', a: endA, b: endB, color: '#cfd6dc', w: 1.4, alpha: 0.9 });

  return { marks };
}

/** Points round an ellipse, for the shadow. */
function ellipse(cx: number, cy: number, rx: number, ry: number, n = 28): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    out.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return out;
}
