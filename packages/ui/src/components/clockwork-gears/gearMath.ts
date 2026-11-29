/*
  Clockwork gear train, physics core.

  A wound mainspring drives a barrel, three meshed gear pairs and an escape wheel. A lever escapement (pallet fork
  and a sprung balance wheel) lets the escape wheel advance one half tooth every time the balance swings through
  centre, so the whole train ticks forward at a steady rate.

  Every shaft has an angle and an angular velocity. Each meshed pair is a one-sided constraint with backlash: the
  teeth are free until the play is used up, then they exchange an impulse (with a little bounce, which is the click
  you can feel). The escape wheel is bounded by the pallet it rests on. Everything is solved with sequential
  impulses in small sub-steps, so it stays stable at any frame rate.
*/
export const CW = 340;
export const CH = 392;

export type Vec = [number, number];
export type GearEvent = "tick" | "click" | "grab" | "release";

/* ---- layout (scene units) ---- */
export const MODULE = 2.4;
export const TEETH = { barrel: 36, p1: 12, w1: 36, p2: 12, w2: 36, p3: 12, ratchet: 10, crown: 8, escape: 15 } as const;
export const pitchR = (n: number) => (MODULE * n) / 2;

const A_B: Vec = [96, 112];
const dirTo = (a: Vec, deg: number, d: number): Vec => [a[0] + Math.cos((deg * Math.PI) / 180) * d, a[1] + Math.sin((deg * Math.PI) / 180) * d];
const D = pitchR(36) + pitchR(12);
export const CENTER: Record<"barrel" | "s1" | "s2" | "s3", Vec> = (() => {
  const barrel = A_B;
  const s1 = dirTo(barrel, 38, D);
  const s2 = dirTo(s1, 96, D);
  const s3 = dirTo(s2, 22, D);
  return { barrel, s1, s2, s3 };
})();
export const CROWN_ANGLE = -142; // degrees from the barrel centre
export const CROWN_C: Vec = dirTo(A_B, CROWN_ANGLE, pitchR(TEETH.ratchet) + pitchR(TEETH.crown));
export const FORK_PIVOT: Vec = [CENTER.s3[0], CENTER.s3[1] + 36];
export const BALANCE_C: Vec = [CENTER.s3[0], CENTER.s3[1] + 98];
export const BALANCE_R = 30;
export const ESCAPE_R = 22;
export const PALLET_ANGLE = 40; // degrees either side of straight down

/* phase so that a tooth of gear i points at gear j and j shows a gap there */
const ang = (a: Vec, b: Vec) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const norm = (a: number, p: number) => ((a % p) + p) % p;
export const PHASE = (() => {
  const p = (n: number) => (2 * Math.PI) / n;
  const a01 = ang(CENTER.barrel, CENTER.s1);
  const a12 = ang(CENTER.s1, CENTER.s2);
  const a23 = ang(CENTER.s2, CENTER.s3);
  return {
    barrel: norm(a01, p(36)),
    p1: norm(a01 + Math.PI + Math.PI / 12, p(12)),
    w1: norm(a12, p(36)),
    p2: norm(a12 + Math.PI + Math.PI / 12, p(12)),
    w2: norm(a23, p(36)),
    p3: norm(a23 + Math.PI + Math.PI / 12, p(12)),
    ratchet: norm(ang(A_B, CROWN_C), p(10)),
    crown: norm(ang(A_B, CROWN_C) + Math.PI + Math.PI / 8, p(8)),
  };
})();

/* ---- tuning ---- */
const SUB = 10;
const ITER = 8;
const BACKLASH = 0.42; // in tooth-arc units: about 6.7 percent of a tooth pitch each way
const REST = 0.18;
const BETA = 0.25;
const HALF = Math.PI / TEETH.escape; // escape progress per fork flip
const MAX_WIND = 4 * Math.PI * 2;
const SPRING_K = 1360;
const FRICTION = [4, 3, 3, 3];
const BAL_FREQ = 2.5;
const BAL_W2 = (2 * Math.PI * BAL_FREQ) ** 2;
const BAL_DAMP = 1.2;
const MESH: [number, number, number, number][] = [
  [0, 1, TEETH.barrel, TEETH.p1],
  [1, 2, TEETH.w1, TEETH.p2],
  [2, 3, TEETH.w2, TEETH.p3],
];

export type World = {
  th: number[]; // barrel, s1, s2, s3 angles
  om: number[];
  wind: number; // spring wind, radians of the arbor, 0..MAX_WIND
  crown: number; // crown gear angle shown
  arbor: number; // ratchet angle shown
  bal: number;
  balV: number;
  fork: number; // -1 / 1
  forkA: number; // drawn fork angle
  lock: number; // escape progress the wheel is held at
  freeRun: boolean;
  grab: null | { kind: "gear"; shaft: number; a0: number; a1: number; th0: number } | { kind: "crown"; last: number } | { kind: "balance"; last: number; lastT: number };
  events: { e: GearEvent; s: number }[];
  clickAcc: number;
  tickCount: number;
  rate: number; // ticks per second, smoothed
  lastTick: number;
  time: number;
  slowRate: number;
  reduced: boolean;
  frame: number;
};

export function createWorld(): World {
  return {
    th: [0, 0, 0, 0],
    om: [0, 0, 0, 0],
    wind: MAX_WIND * 0.55,
    crown: 0,
    arbor: 0,
    bal: 1.1,
    balV: 0,
    fork: 1,
    forkA: 0.1,
    lock: 0,
    freeRun: false,
    grab: null,
    events: [],
    clickAcc: 0,
    tickCount: 0,
    rate: 0,
    lastTick: -10,
    time: 0,
    slowRate: 1,
    reduced: false,
    frame: 0,
  };
}
export const reset = () => createWorld();

export const windFraction = (w: World) => w.wind / MAX_WIND;
export const escapeProgress = (w: World) => -w.th[3];
export const status = (w: World) => ({
  wind: windFraction(w),
  ticking: w.time - w.lastTick < 0.5 && !w.freeRun,
  rate: w.rate,
  freeRun: w.freeRun,
});
export function setFreeRun(w: World, on: boolean) {
  if (w.freeRun === on) return;
  w.freeRun = on;
  if (!on) {
    // re-engage the escapement at the wheel's current position
    w.lock = escapeProgress(w) + HALF * 0.5;
    w.fork = w.bal >= 0 ? 1 : -1;
  }
}
export function kick(w: World) {
  w.balV += (w.balV >= 0 ? 1 : -1) * 14 + (w.frame % 2 ? 3 : -3);
}
export const busy = (w: World) => w.wind > 1e-3 || w.balV !== 0 || Math.abs(w.bal) > 1e-3 || !!w.grab || w.om.some((v) => Math.abs(v) > 1e-3);

/* ---- one sub-step ---- */
const inertia = [1, 1, 1, 1];
function stepOnce(w: World, h: number) {
  const th = w.th, om = w.om;
  // spring torque on the barrel, friction, hand drag
  const wf = w.wind / MAX_WIND;
  const springT = SPRING_K * (0.35 + 0.65 * wf) * Math.min(1, wf / 0.02);
  om[0] += (springT / inertia[0]) * h;
  for (let i = 0; i < 4; i++) om[i] -= FRICTION[i] * om[i] * h;
  const g = w.grab;
  if (g && g.kind === "gear") {
    const target = g.th0 + (g.a1 - g.a0);
    const tq = Math.max(-60000, Math.min(60000, 400 * (target - th[g.shaft]) - 40 * om[g.shaft]));
    om[g.shaft] += (tq / inertia[g.shaft]) * h;
  }
  // pre-solve velocities for bounce
  const v0 = MESH.map(([i, j, na, nb]) => na * om[i] + nb * om[j]);
  const pLo = () => w.lock - HALF;
  const p0 = -om[3];
  for (let it = 0; it < ITER; it++) {
    for (let k = 0; k < MESH.length; k++) {
      const [i, j, na, nb] = MESH[k];
      const u = na * th[i] + nb * th[j];
      const meff = 1 / ((na * na) / inertia[i] + (nb * nb) / inertia[j]);
      const v = na * om[i] + nb * om[j];
      let l = 0;
      if (u > BACKLASH) {
        const bias = (BETA * (u - BACKLASH)) / h;
        const target = Math.min(-bias, -REST * Math.max(v0[k], 0));
        if (v > target) l = meff * (target - v);
      } else if (u < -BACKLASH) {
        const bias = (BETA * (-BACKLASH - u)) / h;
        const target = Math.max(bias, -REST * Math.min(v0[k], 0));
        if (v < target) l = meff * (target - v);
      }
      if (l !== 0) {
        om[i] += (l * na) / inertia[i];
        om[j] += (l * nb) / inertia[j];
      }
    }
    // escapement: progress p = -th[3]; held between the two pallets
    if (!w.freeRun && !(g && g.kind === "gear")) {
      const p = -th[3];
      const vp = -om[3];
      if (p > w.lock) {
        const bias = (BETA * (p - w.lock)) / h;
        const target = Math.min(-bias, -0.12 * Math.max(p0, 0));
        if (vp > target) om[3] = -target;
      } else if (p < pLo()) {
        const bias = (BETA * (pLo() - p)) / h;
        const target = Math.max(bias, 0);
        if (vp < target) om[3] = -target;
      }
    }
  }
  const b0 = th[0];
  for (let i = 0; i < 4; i++) th[i] += om[i] * h;
  // the spring unwinds by the barrel's net turn forward (jitter inside the backlash costs nothing)
  w.wind = Math.max(0, Math.min(MAX_WIND, w.wind - (th[0] - b0)));
  if (w.wind <= 0 && om[0] > 0) om[0] *= 0.5;
}

function advanceBalance(w: World, dt: number) {
  const g = w.grab;
  if (g && g.kind === "balance") {
    w.balV = 0;
    return;
  }
  // semi-implicit integration of the hairspring oscillator
  const sub = 6;
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    w.balV += (-BAL_W2 * w.bal - BAL_DAMP * w.balV) * h;
    const before = w.bal;
    w.bal += w.balV * h;
    if (!w.freeRun && !(w.grab && w.grab.kind === "gear") && ((before < 0 && w.bal >= 0) || (before > 0 && w.bal <= 0))) flip(w);
  }
  if (Math.abs(w.bal) > 2.6) {
    w.bal = Math.sign(w.bal) * 2.6;
    w.balV *= -0.3;
  }
}
function flip(w: World) {
  w.fork = w.balV >= 0 ? 1 : -1;
  const wound = w.wind / MAX_WIND;
  if (w.wind > 0.02) {
    // released: the wheel runs on to the next pallet, and the impulse goes to the balance
    w.lock += HALF;
    w.balV += Math.sign(w.balV || 1) * 3.4 * (0.55 + 0.45 * Math.min(1, wound * 1.5));
    w.tickCount++;
    const t = w.time;
    const dtk = t - w.lastTick;
    if (dtk > 0.02 && dtk < 2) w.rate = w.rate ? w.rate * 0.7 + (1 / dtk) * 0.3 : 1 / dtk;
    w.lastTick = t;
    w.events.push({ e: "tick", s: Math.min(1, 0.4 + wound) });
  } else {
    // not enough torque to release the wheel: the balance only coasts
    w.balV *= 0.9;
  }
}

export function advance(w: World, dtIn: number) {
  const dt = Math.min(dtIn, 0.05);
  w.time += dt;
  w.frame++;
  const h = dt / SUB;
  for (let i = 0; i < SUB; i++) stepOnce(w, h);
  advanceBalance(w, dt);
  const targetA = 0.1 * w.fork;
  w.forkA += (targetA - w.forkA) * (1 - Math.exp(-dt * 70));
  // the ratchet follows the wind so the gauge reads true
  w.arbor = (w.wind / MAX_WIND) * 4 * Math.PI * 2;
}

/* The scene is laid out in design units and drawn scaled and centred on the 340 x 392 canvas. */
export const VIEW = { s: 1.2, ox: 5.6, oy: -57 };
const toDesign = (x: number, y: number): Vec => [(x - VIEW.ox) / VIEW.s, (y - VIEW.oy) / VIEW.s];

/* ---- hand control ---- */
const dist = (a: Vec, x: number, y: number) => Math.hypot(a[0] - x, a[1] - y);
export function pointerDown(w: World, sx: number, sy: number) {
  const [x, y] = toDesign(sx, sy);
  const g: Vec = CROWN_C;
  if (dist(g, x, y) < 24) {
    w.grab = { kind: "crown", last: Math.atan2(y - g[1], x - g[0]) };
    w.events.push({ e: "grab", s: 0.4 });
    return;
  }
  if (dist(BALANCE_C, x, y) < BALANCE_R + 8) {
    w.grab = { kind: "balance", last: Math.atan2(y - BALANCE_C[1], x - BALANCE_C[0]), lastT: w.time };
    w.events.push({ e: "grab", s: 0.5 });
    return;
  }
  const cs: [number, Vec, number][] = [
    [3, CENTER.s3, pitchR(36) + 4],
    [2, CENTER.s2, pitchR(36) + 4],
    [1, CENTER.s1, pitchR(36) + 4],
    [0, CENTER.barrel, pitchR(36) + 4],
  ];
  let best: number | null = null, bd = 1e9;
  for (const [s, c, r] of cs) {
    const d = dist(c, x, y);
    if (d < r && d < bd) { bd = d; best = s; }
  }
  if (best !== null) {
    const c = [CENTER.barrel, CENTER.s1, CENTER.s2, CENTER.s3][best];
    const a = Math.atan2(y - c[1], x - c[0]);
    w.grab = { kind: "gear", shaft: best, a0: a, a1: a, th0: w.th[best] };
    w.events.push({ e: "grab", s: 0.4 });
  }
}
const wrap = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
export function pointerMove(w: World, sx: number, sy: number) {
  const [x, y] = toDesign(sx, sy);
  const g = w.grab;
  if (!g) return;
  if (g.kind === "crown") {
    const a = Math.atan2(y - CROWN_C[1], x - CROWN_C[0]);
    const d = wrap(a - g.last);
    g.last = a;
    if (d > 0 && w.wind < MAX_WIND) {
      // the click pawl lets the crown turn one way only
      w.crown += d;
      const dw = d * (TEETH.crown / TEETH.ratchet);
      w.wind = Math.min(MAX_WIND, w.wind + dw);
      w.clickAcc += dw;
      const pitch = (2 * Math.PI) / TEETH.ratchet;
      while (w.clickAcc >= pitch) {
        w.clickAcc -= pitch;
        w.events.push({ e: "click", s: 0.5 });
      }
    }
  } else if (g.kind === "balance") {
    const a = Math.atan2(y - BALANCE_C[1], x - BALANCE_C[0]);
    const d = wrap(a - g.last);
    const dtt = Math.max(1e-3, w.time - g.lastT);
    g.last = a;
    g.lastT = w.time;
    w.bal = Math.max(-2.6, Math.min(2.6, w.bal + d));
    w.balV = d / dtt;
  } else {
    const c = [CENTER.barrel, CENTER.s1, CENTER.s2, CENTER.s3][g.shaft];
    g.a1 = g.a0 + wrap(Math.atan2(y - c[1], x - c[0]) - g.a0);
  }
}
export function pointerUp(w: World) {
  const g = w.grab;
  if (!g) return;
  if (g.kind === "balance") {
    w.balV = Math.max(-25, Math.min(25, w.balV));
    if (Math.abs(w.balV) < 1) w.balV = 0;
  } else if (g.kind === "gear") {
    // the escapement locks again wherever the hand left the wheel
    w.lock = escapeProgress(w) + HALF * 0.5;
    w.fork = w.bal >= 0 ? 1 : -1;
  }
  w.grab = null;
  w.events.push({ e: "release", s: 0.3 });
}
