/*
  Rubik's Cube model and physics. No rendering and no React, so the Skia component, the Canvas2D web preview
  and the tests all run the same code.

  Space: the cube sits at the origin and each of the 27 cubies is one unit wide. x is right, y is down and z is
  away from the viewer. The whole cube is turned for the viewer by the quaternion `q`. A layer turn is a spring
  about the layer axis: while a finger holds it the angle follows the finger, and on release the layer coasts on
  its release speed and settles on the nearest quarter turn with a small overshoot, like a real cube clicking
  into place. Cubie positions and orientations are integers once a turn commits, so nothing drifts.
*/
export const CW = 340;
export const CH = 392;
export const CX = 170;
export const CY = 188;
export const FOCAL = 490;
export const DIST = 9.2;
const HALF_PI = Math.PI / 2;

export type V3 = [number, number, number];
export type M3 = [number, number, number, number, number, number, number, number, number];
export type Q4 = [number, number, number, number];
export type Axis = 0 | 1 | 2;
export type CubeEvent = "grab" | "tick" | "snap" | "scramble" | "solved";

export type Sticker = { axis: Axis; sign: 1 | -1; color: string };
export type Cubie = { id: number; pos: V3; m: M3; stickers: Sticker[] };
export type Turn = { axis: Axis; level: -1 | 0 | 1; dir: 1 | -1 };

export type Layer = {
  axis: Axis;
  level: number;
  angle: number;
  vel: number;
  target: number;
  held: boolean;
  k: number; // spring stiffness
  c: number; // damping
  record: boolean; // push to history on commit
  turn: Turn | null; // the move being replayed (for auto moves)
};

type Drag =
  | null
  | {
      mode: "pending" | "layer" | "orbit";
      x0: number;
      y0: number;
      x: number;
      y: number;
      hit: { p: V3; n: Axis; ns: 1 | -1 } | null;
      // layer drag
      axis: Axis;
      level: number;
      sign: number; // sign of rotation about +axis for finger moving along `dir`
      sdx: number;
      sdy: number; // unit screen direction of travel
      scale: number; // radians per pixel
      accum: number; // angle moved since the last advance
      vel: number;
      oaccum: V3;
    };

export type CubeWorld = {
  cubies: Cubie[];
  q: Q4;
  wv: V3; // view-space angular velocity of the whole cube
  layer: Layer | null;
  hist: Turn[];
  queue: { turn: Turn; k: number; record: boolean }[];
  drag: Drag;
  events: CubeEvent[];
  clock: number;
  slowRate: number;
  reduced: boolean;
  moves: number;
  rng: number;
  lastTick: number;
  wasSolved: boolean;
};

export const FACE_COLORS: Record<string, string> = {
  "0,1": "#c8102e",
  "0,-1": "#ff6a13",
  "1,-1": "#f4f2ea",
  "1,1": "#ffd400",
  "2,-1": "#0aa04a",
  "2,1": "#0a4fc4",
};

/* ---------------- small linear algebra ---------------- */
export const ID3: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function mulM(a: M3, b: M3): M3 {
  const r = new Array(9) as M3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
export function mulV(m: M3, v: V3): V3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}
export function axisAngleM(axis: Axis, a: number): M3 {
  const c = Math.cos(a), s = Math.sin(a);
  if (axis === 0) return [1, 0, 0, 0, c, -s, 0, s, c];
  if (axis === 1) return [c, 0, s, 0, 1, 0, -s, 0, c];
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}
export function quatAxis(x: number, y: number, z: number, a: number): Q4 {
  const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l;
  return [Math.cos(a / 2), x * s, y * s, z * s];
}
export function qmul(a: Q4, b: Q4): Q4 {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}
export function qnorm(q: Q4): Q4 {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
export function qM(q: Q4): M3 {
  const [w, x, y, z] = q;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
  ];
}
export function qConj(q: Q4): Q4 {
  return [q[0], -q[1], -q[2], -q[3]];
}
const roundM = (m: M3): M3 => m.map((v) => Math.round(v)) as M3;

export function project(v: V3): [number, number, number] {
  const z = v[2] + DIST;
  return [CX + (FOCAL * v[0]) / z, CY + (FOCAL * v[1]) / z, v[2]];
}

/* ---------------- world ---------------- */
function rand(w: CubeWorld): number {
  w.rng = (w.rng * 1664525 + 1013904223) >>> 0;
  return w.rng / 4294967296;
}

export const START_Q: Q4 = qnorm(qmul(quatAxis(1, 0, 0, 0.52), quatAxis(0, 1, 0, 0.62)));

export function solvedCubies(): Cubie[] {
  const out: Cubie[] = [];
  let id = 0;
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        const pos: V3 = [x, y, z];
        const stickers: Sticker[] = [];
        for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis) {
          if (Math.abs(pos[a]) === 1) {
            const sign = pos[a] > 0 ? 1 : -1;
            stickers.push({ axis: a, sign, color: FACE_COLORS[`${a},${sign}`] });
          }
        }
        out.push({ id: id++, pos, m: ID3, stickers });
      }
  return out;
}

export function createWorld(seed = 1): CubeWorld {
  return {
    cubies: solvedCubies(), q: START_Q, wv: [0, 0, 0], layer: null, hist: [], queue: [], drag: null, events: [], clock: 0,
    slowRate: 1, reduced: false, moves: 0, rng: (seed * 2654435761) >>> 0 || 1, lastTick: 0, wasSolved: true,
  };
}

export function reset(w: CubeWorld): CubeWorld {
  const n = createWorld(1);
  n.q = w.q;
  n.slowRate = w.slowRate;
  n.reduced = w.reduced;
  return n;
}

export function inLayer(c: Cubie, axis: Axis, level: number): boolean {
  return Math.round(c.pos[axis]) === level;
}

/* world sticker normal in cube space */
export function stickerNormal(c: Cubie, s: Sticker): V3 {
  const n: V3 = [0, 0, 0];
  n[s.axis] = s.sign;
  return mulV(c.m, n);
}

export function isSolved(w: CubeWorld): boolean {
  const seen = new Map<string, string>();
  for (const c of w.cubies)
    for (const s of c.stickers) {
      const n = stickerNormal(c, s);
      const key = n.map((v) => Math.round(v)).join(",");
      const prev = seen.get(key);
      if (prev && prev !== s.color) return false;
      seen.set(key, s.color);
    }
  return true;
}

function commit(w: CubeWorld, axis: Axis, level: number, quarters: number) {
  const q = ((quarters % 4) + 4) % 4;
  if (q === 0) return;
  const R = roundM(axisAngleM(axis, q * HALF_PI));
  for (const c of w.cubies) {
    if (!inLayer(c, axis, level)) continue;
    c.pos = mulV(R, c.pos).map((v) => Math.round(v)) as V3;
    c.m = roundM(mulM(R, c.m));
  }
}

function startAuto(w: CubeWorld) {
  const job = w.queue.shift();
  if (!job) return;
  const t = job.turn;
  const stiff = job.k;
  w.layer = {
    axis: t.axis, level: t.level, angle: 0, vel: 0, target: t.dir * HALF_PI, held: false,
    k: stiff, c: 2 * 0.86 * Math.sqrt(stiff), record: job.record, turn: t,
  };
}

function finishLayer(w: CubeWorld) {
  const L = w.layer!;
  const quarters = Math.round(L.target / HALF_PI);
  const axis = L.axis as Axis;
  commit(w, axis, L.level, quarters);
  if (quarters !== 0) {
    w.moves += 1;
    if (L.record) {
      const dir: 1 | -1 = quarters > 0 ? 1 : -1;
      for (let i = 0; i < Math.abs(quarters); i++) w.hist.push({ axis, level: L.level as -1 | 0 | 1, dir });
    }
    w.events.push("snap");
    const now = isSolved(w);
    if (now && !w.wasSolved) w.events.push("solved");
    w.wasSolved = now;
  }
  w.layer = null;
}

/* ---------------- view helpers ---------------- */
export function viewPoint(w: CubeWorld, p: V3): V3 {
  return mulV(qM(w.q), p);
}

/** Ray against the cube's bounding box in cube space. Returns the entry point and face. */
export function pick(w: CubeWorld, sx: number, sy: number): { p: V3; n: Axis; ns: 1 | -1 } | null {
  const qi = qM(qConj(w.q));
  const o = mulV(qi, [0, 0, -DIST]);
  const d = mulV(qi, [(sx - CX) / FOCAL, (sy - CY) / FOCAL, 1]);
  const H = 1.5;
  let t0 = -Infinity, t1 = Infinity, ax: Axis = 0, sg: 1 | -1 = 1;
  for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis) {
    if (Math.abs(d[a]) < 1e-9) {
      if (Math.abs(o[a]) > H) return null;
      continue;
    }
    let ta = (-H - o[a]) / d[a], tb = (H - o[a]) / d[a];
    let s: 1 | -1 = d[a] > 0 ? -1 : 1; // entry face normal points against the ray
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) { t0 = ta; ax = a; sg = s; }
    if (tb < t1) t1 = tb;
  }
  if (t0 > t1 || t1 < 0) return null;
  const p: V3 = [o[0] + d[0] * t0, o[1] + d[1] * t0, o[2] + d[2] * t0];
  return { p, n: ax, ns: sg };
}

/* ---------------- input ---------------- */
export function pointerDown(w: CubeWorld, x: number, y: number): boolean {
  const idle = !w.layer && w.queue.length === 0;
  const hit = idle ? pick(w, x, y) : null;
  w.drag = {
    mode: "pending", x0: x, y0: y, x, y, hit, axis: 0, level: 0, sign: 1, sdx: 1, sdy: 0, scale: 0.01, accum: 0, vel: 0, oaccum: [0, 0, 0],
  };
  w.wv = [0, 0, 0];
  w.events.push("grab");
  return true;
}

const ORBIT_RAD_PER_PX = 0.0105;

function decide(w: CubeWorld, d: NonNullable<Drag>) {
  const dx = d.x - d.x0, dy = d.y - d.y0;
  if (!d.hit) {
    d.mode = "orbit";
    return;
  }
  const { p, n } = d.hit;
  const base = project(viewPoint(w, p));
  let best = -1, bestScore = 0, bestSd: [number, number] = [1, 0];
  for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis) {
    if (a === n) continue;
    const e: V3 = [p[0], p[1], p[2]];
    e[a] += 0.5;
    const pp = project(viewPoint(w, e));
    const sx = pp[0] - base[0], sy = pp[1] - base[1];
    const len = Math.hypot(sx, sy) || 1;
    const score = (dx * sx + dy * sy) / len;
    if (Math.abs(score) > Math.abs(bestScore) || best < 0) {
      best = a; bestScore = score; bestSd = [sx, sy];
    }
  }
  const a = best as Axis;
  const along = bestScore >= 0 ? 1 : -1; // the finger moves along +e_a or -e_a
  // rotation axis = n x (along * e_a). With n = ns * e_n: ns * along * (e_n x e_a)
  const rot = (3 - n - a) as Axis;
  // e_n x e_a = +e_rot when (n, a, rot) is an even permutation of (0,1,2)
  const even = (n + 1) % 3 === a;
  const sgn = d.hit.ns * along * (even ? 1 : -1);
  d.mode = "layer";
  d.axis = rot;
  d.level = p[rot] < -0.5 ? -1 : p[rot] > 0.5 ? 1 : 0;
  d.sign = sgn;
  const sl = Math.hypot(bestSd[0], bestSd[1]) || 1;
  // unit screen vector for travel along +e_a, flipped to the finger's side
  d.sdx = (bestSd[0] / sl) * along;
  d.sdy = (bestSd[1] / sl) * along;
  // 0.5 units cost `sl` pixels: one unit costs 2*sl pixels. The hit point sits about 1.5 units from the axis.
  d.scale = 1 / (3 * sl);
  w.layer = {
    axis: rot, level: d.level, angle: 0, vel: 0, target: 0, held: true, k: 260, c: 2 * 0.82 * Math.sqrt(260), record: true, turn: null,
  };
}

export function pointerMove(w: CubeWorld, x: number, y: number) {
  const d = w.drag;
  if (!d) return;
  const px = d.x, py = d.y;
  d.x = x; d.y = y;
  if (d.mode === "pending") {
    if (Math.hypot(x - d.x0, y - d.y0) < 7) return;
    decide(w, d);
  }
  if (d.mode === "orbit") {
    const dx = x - px, dy = y - py;
    const qd = qnorm(qmul(quatAxis(1, 0, 0, dy * ORBIT_RAD_PER_PX), quatAxis(0, 1, 0, -dx * ORBIT_RAD_PER_PX)));
    w.q = qnorm(qmul(qd, w.q));
    d.oaccum[0] += dy * ORBIT_RAD_PER_PX;
    d.oaccum[1] += -dx * ORBIT_RAD_PER_PX;
  } else if (d.mode === "layer" && w.layer && w.layer.held) {
    const proj = (x - d.x0) * d.sdx + (y - d.y0) * d.sdy;
    const ang = d.sign * proj * d.scale;
    d.accum += ang - w.layer.angle;
    // a soft stop at a few quarter turns keeps a long drag from winding up
    w.layer.angle = ang;
  }
}

export function pointerUp(w: CubeWorld) {
  const d = w.drag;
  w.drag = null;
  if (!d) return;
  if (d.mode === "layer" && w.layer && w.layer.held) {
    const L = w.layer;
    L.held = false;
    // Past about 40% of a quarter (or a quick flick) the layer finishes the turn; less and it springs back.
    const v = L.angle + L.vel * 0.14;
    const n = Math.floor(Math.abs(v) / HALF_PI + 0.6);
    L.target = Math.sign(v) * n * HALF_PI;
    // keep the target inside two quarter turns
    L.target = Math.max(-2 * HALF_PI, Math.min(2 * HALF_PI, L.target));
  }
  // orbit keeps the speed it had; pending (a tap) does nothing
}

/* ---------------- commands ---------------- */
export function invert(t: Turn): Turn {
  return { axis: t.axis, level: t.level, dir: (t.dir * -1) as 1 | -1 };
}

export function busy(w: CubeWorld): boolean {
  return !!w.layer || w.queue.length > 0;
}

export function scramble(w: CubeWorld, count = 22) {
  if (busy(w) || w.drag?.mode === "layer") return false;
  let last: Turn | null = null;
  for (let i = 0; i < count; i++) {
    let t: Turn;
    do {
      t = { axis: Math.floor(rand(w) * 3) as Axis, level: (Math.floor(rand(w) * 3) - 1) as -1 | 0 | 1, dir: rand(w) < 0.5 ? 1 : -1 };
    } while (last && t.axis === last.axis && t.level === last.level);
    last = t;
    w.queue.push({ turn: t, k: 900, record: true });
  }
  w.events.push("scramble");
  return true;
}

export function undo(w: CubeWorld) {
  if (busy(w) || w.drag?.mode === "layer") return false;
  const t = w.hist.pop();
  if (!t) return false;
  w.queue.push({ turn: invert(t), k: 520, record: false });
  return true;
}

/** Replay the whole history backwards. */
export function solve(w: CubeWorld) {
  if (busy(w) || w.drag?.mode === "layer") return false;
  if (!w.hist.length) return false;
  const h = w.hist.slice().reverse();
  w.hist.length = 0;
  for (const t of h) w.queue.push({ turn: invert(t), k: 900, record: false });
  return true;
}

/** Jump straight to the end of every pending move (reduced motion, tests). */
export function settleNow(w: CubeWorld) {
  let guard = 0;
  while ((w.layer || w.queue.length) && guard++ < 400) {
    if (!w.layer) startAuto(w);
    const L = w.layer;
    if (!L) break;
    L.held = false;
    L.angle = L.target;
    L.vel = 0;
    finishLayer(w);
  }
}

/* ---------------- stepping ---------------- */
function step(w: CubeWorld, h: number) {
  const L = w.layer;
  if (!w.drag || w.drag.mode !== "orbit") {
    const sp = Math.hypot(w.wv[0], w.wv[1], w.wv[2]);
    if (sp > 0.02) {
      const qd = quatAxis(w.wv[0], w.wv[1], w.wv[2], sp * h);
      w.q = qnorm(qmul(qd, w.q));
      const f = Math.exp(-2.1 * h);
      w.wv = [w.wv[0] * f, w.wv[1] * f, w.wv[2] * f];
    } else w.wv = [0, 0, 0];
  }
  if (L && !L.held) {
    const acc = L.k * (L.target - L.angle) - L.c * L.vel;
    L.vel += acc * h;
    L.angle += L.vel * h;
    if (Math.abs(L.target - L.angle) < 0.0015 && Math.abs(L.vel) < 0.05) {
      L.angle = L.target;
      finishLayer(w);
    }
  } else if (!L && w.queue.length) {
    startAuto(w);
  }
}

export function advance(w: CubeWorld, dt: number) {
  w.clock += dt;
  const d = w.drag;
  if (d) {
    if (d.mode === "orbit") {
      const k = Math.min(1, dt * 14);
      const target: V3 = [d.oaccum[0] / Math.max(dt, 1e-3), d.oaccum[1] / Math.max(dt, 1e-3), 0];
      w.wv = [w.wv[0] + (target[0] - w.wv[0]) * k, w.wv[1] + (target[1] - w.wv[1]) * k, 0];
      d.oaccum = [0, 0, 0];
    } else if (d.mode === "layer" && w.layer?.held) {
      const k = Math.min(1, dt * 16);
      w.layer.vel += (d.accum / Math.max(dt, 1e-3) - w.layer.vel) * k;
      d.accum = 0;
      // detent clicks every quarter turn, like the cube's catches
      const q = Math.round(w.layer.angle / HALF_PI);
      if (q !== (w as unknown as { lastQ?: number }).lastQ) {
        (w as unknown as { lastQ?: number }).lastQ = q;
        w.events.push("tick");
      }
    }
  }
  if (w.reduced && (w.layer || w.queue.length) && !w.drag) {
    settleNow(w);
    return;
  }
  const h0 = 1 / 240;
  let rem = dt;
  while (rem > 1e-7) {
    const h = Math.min(rem, h0);
    step(w, h);
    rem -= h;
  }
}
