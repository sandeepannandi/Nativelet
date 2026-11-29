/*
  Jenga tower model and physics. No rendering and no React, so the Skia component, the Canvas2D web preview
  and the tests all run the same code.

  Space: y is up, the table is the plane y = 0, one unit is 2.5 cm. A block is 3 x 0.6 x 1 units (a real
  7.5 x 1.5 x 2.5 cm block), so three of them side by side make a square layer. The tower is 18 layers high.

  Physics is a small rigid-body solver: every block is an oriented box with mass and an inertia tensor. Each
  step is split into six sub-steps. In each one we find contacts by testing 26 sample points on the surface of
  one block against the other block, then run sequential impulses with warm starting: a non-penetration impulse
  and Coulomb friction (mu 0.5, wood on wood) per contact. Blocks that have rested for a third of a second go to
  sleep so the standing tower is perfectly still, and wake when something touches them.

  A finger grabs a block at the exact spot it touched and pulls it with a soft spring that has a force limit, so
  a block jammed under the weight of the layers above resists like the real thing and drags the tower with it
  if you yank hard.
*/
export const CW = 340;
export const CH = 392;
export const CX = 170;
export const CY = 178;
export const FOCAL = 520;
export const GRAVITY = 150;
export const LAYERS = 18;
export const BLOCK: V3 = [1.5, 0.298, 0.497];
export const LAYER_H = 0.6;
const SUBSTEPS = 8;
const ITER = 12;
const MU = 0.5;
const MU_PULL = 0.15;
const MARGIN = 0.03;
const SLOP = 0.004;
const LEASH = 0.9;
const BETA = 0.2;

export type V3 = [number, number, number];
export type Q4 = [number, number, number, number]; // x y z w
export type JengaEvent = "grab" | "knock" | "fall" | "release";

export type Body = {
  id: number;
  layer: number;
  pos: V3;
  q: Q4;
  v: V3;
  w: V3;
  half: V3;
  R: number[]; // rotation matrix, row major
  invI: V3; // local inverse inertia (mass 1)
  iw: number[]; // world inverse inertia, row major
  awake: boolean;
  rest: number;
  tint: number; // 0..1 wood variation
  grain: number; // seed for grain lines
  pts: Float64Array; // world positions of the 26 surface samples
  dirs: Float64Array; // outward direction of each sample, in world space
  stamp: number;
};

type Contact = {
  a: number;
  b: number; // -1 is the table
  ra: V3;
  rb: V3;
  n: V3;
  t1: V3;
  t2: V3;
  depth: number;
  kn: number;
  k1: number;
  k2: number;
  jn: number;
  j1: number;
  j2: number;
  vmin: number;
  key: number;
};

export type Camera = { yaw: number; pitch: number; dist: number; ty: number; vyaw: number; vpitch: number };

export type Grab = {
  body: number;
  local: V3;
  target: V3;
  plane: { p: V3; n: V3 };
  acc: V3;
};

type Pointer =
  | null
  | {
      mode: "block" | "orbit";
      x: number;
      y: number;
      lx: number;
      ly: number;
      vx: number;
      vy: number;
    };

export type JengaWorld = {
  bodies: Body[];
  cam: Camera;
  grab: Grab | null;
  pointer: Pointer;
  contacts: Contact[];
  cache: Map<number, [number, number, number]>;
  events: JengaEvent[];
  slowRate: number;
  reduced: boolean;
  seed: number;
  time: number;
  fellFlag: boolean;
};

/* ---------------- small vector helpers ---------------- */
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function mulM(R: number[], v: V3): V3 {
  return [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
}
function mulMT(R: number[], v: V3): V3 {
  return [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
}
function qToM(q: Q4): number[] {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}
function qNorm(q: Q4): Q4 {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
export function quatY(a: number): Q4 {
  return [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
}
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* world inertia: R diag(invI) R^T */
function worldInertia(b: Body) {
  const R = b.R, d = b.invI, o = b.iw;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = R[i * 3] * d[0] * R[j * 3] + R[i * 3 + 1] * d[1] * R[j * 3 + 1] + R[i * 3 + 2] * d[2] * R[j * 3 + 2];
}
const mulI = (iw: number[], v: V3): V3 => mulM(iw, v);

/* ---------------- world ---------------- */
function makeBody(id: number, layer: number, pos: V3, q: Q4, tint: number, grain: number): Body {
  const h = BLOCK;
  const b: Body = {
    id, layer, pos, q, v: [0, 0, 0], w: [0, 0, 0], half: h, R: qToM(q),
    invI: [1 / ((h[1] * h[1] + h[2] * h[2]) / 3), 1 / ((h[0] * h[0] + h[2] * h[2]) / 3), 1 / ((h[0] * h[0] + h[1] * h[1]) / 3)],
    iw: new Array(9).fill(0), awake: false, rest: 0, tint, grain, pts: new Float64Array(78), dirs: new Float64Array(78), stamp: -1,
  };
  worldInertia(b);
  return b;
}

export function buildTower(seed: number): Body[] {
  const r = rng(seed * 977 + 13);
  const out: Body[] = [];
  for (let k = 0; k < LAYERS; k++) {
    for (let j = -1; j <= 1; j++) {
      const y = LAYER_H * k + LAYER_H / 2;
      const even = k % 2 === 0;
      const pos: V3 = even ? [0, y, j * 1.0] : [j * 1.0, y, 0];
      out.push(makeBody(out.length, k, pos, even ? [0, 0, 0, 1] : quatY(Math.PI / 2), r(), r() * 1000));
    }
  }
  return out;
}

export function createWorld(seed = 1): JengaWorld {
  return {
    bodies: buildTower(seed),
    cam: { yaw: 0.62, pitch: 0.36, dist: 20.5, ty: 5.2, vyaw: 0, vpitch: 0 },
    grab: null,
    pointer: null,
    contacts: [],
    cache: new Map(),
    events: [],
    slowRate: 1,
    reduced: false,
    seed,
    time: 0,
    fellFlag: false,
  };
}

export function reset(w: JengaWorld, seed = w.seed + 1): JengaWorld {
  const n = createWorld(seed);
  n.cam = { ...w.cam, vyaw: 0, vpitch: 0 };
  n.slowRate = w.slowRate;
  n.reduced = w.reduced;
  return n;
}

/* ---------------- camera ---------------- */
export function camBasis(c: Camera) {
  const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  const eye: V3 = [c.dist * cp * Math.sin(c.yaw), c.ty + c.dist * sp, -c.dist * cp * Math.cos(c.yaw)];
  const target: V3 = [0, c.ty, 0];
  const fwd = norm(sub(target, eye));
  const right = norm(cross([0, 1, 0], fwd));
  const up = cross(fwd, right);
  return { eye, fwd, right, up };
}
export type Basis = ReturnType<typeof camBasis>;
export function projectB(B: Basis, p: V3): [number, number, number] {
  const d = sub(p, B.eye);
  const z = dot(d, B.fwd);
  const k = FOCAL / Math.max(0.5, z);
  return [CX + dot(d, B.right) * k, CY - dot(d, B.up) * k, z];
}
export function project(w: JengaWorld, p: V3) {
  return projectB(camBasis(w.cam), p);
}
export function rayAt(w: JengaWorld, sx: number, sy: number): { o: V3; d: V3 } {
  const B = camBasis(w.cam);
  const d = norm(add(add(B.fwd, mul(B.right, (sx - CX) / FOCAL)), mul(B.up, -(sy - CY) / FOCAL)));
  return { o: B.eye, d };
}

/* ---------------- picking ---------------- */
export function pickBlock(w: JengaWorld, sx: number, sy: number): { body: number; p: V3; t: number } | null {
  const { o, d } = rayAt(w, sx, sy);
  let best: { body: number; p: V3; t: number } | null = null;
  for (const b of w.bodies) {
    const lo = mulMT(b.R, sub(o, b.pos));
    const ld = mulMT(b.R, d);
    let t0 = 0, t1 = 1e9, ok = true;
    for (let i = 0; i < 3 && ok; i++) {
      if (Math.abs(ld[i]) < 1e-9) {
        if (Math.abs(lo[i]) > b.half[i]) ok = false;
      } else {
        let a = (-b.half[i] - lo[i]) / ld[i], c = (b.half[i] - lo[i]) / ld[i];
        if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, c);
        if (t0 > t1) ok = false;
      }
    }
    if (ok && (!best || t0 < best.t)) best = { body: b.id, p: add(o, mul(d, t0)), t: t0 };
  }
  return best;
}

function wake(b: Body) {
  b.awake = true;
  b.rest = 0;
}

/* ---------------- pointer ---------------- */
export function pointerDown(w: JengaWorld, x: number, y: number): boolean {
  const hit = pickBlock(w, x, y);
  w.cam.vyaw = 0;
  w.cam.vpitch = 0;
  if (hit) {
    const b = w.bodies[hit.body];
    const B = camBasis(w.cam);
    const n = norm([B.fwd[0], 0, B.fwd[2]]);
    w.grab = { body: b.id, local: mulMT(b.R, sub(hit.p, b.pos)), target: hit.p, plane: { p: hit.p, n }, acc: [0, 0, 0] };
    wake(b);
    w.pointer = { mode: "block", x, y, lx: x, ly: y, vx: 0, vy: 0 };
    w.events.push("grab");
    return true;
  }
  w.pointer = { mode: "orbit", x, y, lx: x, ly: y, vx: 0, vy: 0 };
  return false;
}

export function pointerMove(w: JengaWorld, x: number, y: number) {
  const p = w.pointer;
  if (!p) return;
  const dx = x - p.lx, dy = y - p.ly;
  p.lx = x;
  p.ly = y;
  p.vx = p.vx * 0.6 + dx * 0.4;
  p.vy = p.vy * 0.6 + dy * 0.4;
  if (p.mode === "orbit") {
    w.cam.yaw -= dx * 0.011;
    w.cam.pitch = Math.max(0.1, Math.min(1.3, w.cam.pitch + dy * 0.008));
  } else if (w.grab) {
    const { o, d } = rayAt(w, x, y);
    const pl = w.grab.plane;
    const den = dot(d, pl.n);
    if (Math.abs(den) > 1e-4) {
      const t = dot(sub(pl.p, o), pl.n) / den;
      if (t > 0) w.grab.target = add(o, mul(d, t));
    }
  }
}

export function pointerUp(w: JengaWorld) {
  const p = w.pointer;
  if (p && p.mode === "orbit") {
    w.cam.vyaw = -p.vx * 0.011 * 60;
    w.cam.vpitch = p.vy * 0.008 * 60;
  }
  if (w.grab) {
    // Let go with the speed the finger had, so a flick throws the block.
    w.events.push("release");
    w.grab = null;
  }
  w.pointer = null;
}

export function zoom(w: JengaWorld, factor: number) {
  w.cam.dist = Math.max(13, Math.min(36, w.cam.dist / factor));
}

/** Give the table a sharp shove, like bumping it. */
export function shake(w: JengaWorld, strength = 1) {
  const r = rng(w.seed * 31 + Math.floor(w.time * 1000));
  const a = r() * Math.PI * 2;
  for (const b of w.bodies) {
    wake(b);
    b.v = add(b.v, [Math.cos(a) * 14 * strength, 0, Math.sin(a) * 14 * strength]);
  }
}

/* ---------------- collision ---------------- */
const SAMPLES: V3[] = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) SAMPLES.push([x, y, z]);

function tangents(n: V3): [V3, V3] {
  const a: V3 = Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0];
  const t1 = norm(cross(n, a));
  return [t1, cross(n, t1)];
}

function invMass(b: Body | null) {
  return b && b.awake ? 1 : 0;
}

function addContact(w: JengaWorld, a: Body, b: Body | null, p: V3, n: V3, depth: number, idx: number) {
  const ra = sub(p, a.pos);
  const rb = b ? sub(p, b.pos) : ([0, 0, 0] as V3);
  const [t1, t2] = tangents(n);
  const key = (a.id * 56 + (b ? b.id + 1 : 0)) * 64 + idx;
  const c: Contact = { a: a.id, b: b ? b.id : -1, ra, rb, n, t1, t2, depth, kn: 0, k1: 0, k2: 0, jn: 0, j1: 0, j2: 0, vmin: 0, key };
  const eff = (d: V3) => {
    let k = invMass(a) + invMass(b);
    if (a.awake) {
      const rc = cross(ra, d);
      k += dot(cross(mulI(a.iw, rc), ra), d);
    }
    if (b && b.awake) {
      const rc = cross(rb, d);
      k += dot(cross(mulI(b.iw, rc), rb), d);
    }
    return k > 1e-9 ? 1 / k : 0;
  };
  c.kn = eff(n);
  c.k1 = eff(t1);
  c.k2 = eff(t2);
  w.contacts.push(c);
}

function refreshPts(b: Body, force: boolean) {
  if (!force && b.stamp >= 0) return;
  b.stamp = 1;
  const R = b.R, p = b.pos, h = b.half, o = b.pts;
  for (let s = 0; s < 26; s++) {
    const sp = SAMPLES[s];
    const x = sp[0] * h[0], y = sp[1] * h[1], z = sp[2] * h[2];
    o[s * 3] = p[0] + R[0] * x + R[1] * y + R[2] * z;
    o[s * 3 + 1] = p[1] + R[3] * x + R[4] * y + R[5] * z;
    o[s * 3 + 2] = p[2] + R[6] * x + R[7] * y + R[8] * z;
    const il = 1 / Math.hypot(sp[0], sp[1], sp[2]);
    const dx = sp[0] * il, dy = sp[1] * il, dz = sp[2] * il;
    b.dirs[s * 3] = R[0] * dx + R[1] * dy + R[2] * dz;
    b.dirs[s * 3 + 1] = R[3] * dx + R[4] * dy + R[5] * dz;
    b.dirs[s * 3 + 2] = R[6] * dx + R[7] * dy + R[8] * dz;
  }
}

function aabbProj(b: Body, ux: number, uy: number, uz: number) {
  const R = b.R, h = b.half;
  return h[0] * Math.abs(R[0] * ux + R[3] * uy + R[6] * uz) + h[1] * Math.abs(R[1] * ux + R[4] * uy + R[7] * uz) + h[2] * Math.abs(R[2] * ux + R[5] * uy + R[8] * uz);
}

function aabbHalf(b: Body, k: number) {
  const R = b.R, h = b.half;
  return Math.abs(R[k * 3]) * h[0] + Math.abs(R[k * 3 + 1]) * h[1] + Math.abs(R[k * 3 + 2]) * h[2];
}

function detect(w: JengaWorld, dt: number) {
  w.contacts.length = 0;
  const bs = w.bodies;
  const ext = new Float64Array(bs.length * 3);
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (b.awake) worldInertia(b);
    refreshPts(b, b.awake);
    ext[i * 3] = aabbHalf(b, 0) + MARGIN;
    ext[i * 3 + 1] = aabbHalf(b, 1) + MARGIN;
    ext[i * 3 + 2] = aabbHalf(b, 2) + MARGIN;
  }
  for (let i = 0; i < bs.length; i++) {
    const A = bs[i];
    if (A.awake && A.pos[1] - ext[i * 3 + 1] < MARGIN) {
      for (let s = 0; s < 26; s++) {
        const py = A.pts[s * 3 + 1];
        if (py < MARGIN) addContact(w, A, null, [A.pts[s * 3], py, A.pts[s * 3 + 2]], [0, 1, 0], -py, s);
      }
    }
    for (let j = i + 1; j < bs.length; j++) {
      const B = bs[j];
      if (!A.awake && !B.awake) continue;
      if (
        Math.abs(A.pos[0] - B.pos[0]) > ext[i * 3] + ext[j * 3] ||
        Math.abs(A.pos[1] - B.pos[1]) > ext[i * 3 + 1] + ext[j * 3 + 1] ||
        Math.abs(A.pos[2] - B.pos[2]) > ext[i * 3 + 2] + ext[j * 3 + 2]
      )
        continue;
      let hit = false;
      // Separating-axis test over the six face axes: the axis with the smallest overlap is the contact normal.
      const dx = B.pos[0] - A.pos[0], dy = B.pos[1] - A.pos[1], dz = B.pos[2] - A.pos[2];
      let bestO = 1e9, bestOwner = 0, bestK = 0, bestSign = 1, sep = false;
      for (let owner = 0; owner < 2 && !sep; owner++) {
        const U = owner ? B : A;
        for (let k = 0; k < 3; k++) {
          const ux = U.R[k], uy = U.R[3 + k], uz = U.R[6 + k];
          const ra = aabbProj(A, ux, uy, uz), rb = aabbProj(B, ux, uy, uz);
          const dd = dx * ux + dy * uy + dz * uz;
          const o = ra + rb - Math.abs(dd);
          if (o < -MARGIN) {
            sep = true;
            break;
          }
          if (o < bestO - 1e-6) {
            bestO = o;
            bestOwner = owner;
            bestK = k;
            bestSign = dd >= 0 ? 1 : -1; // direction from A to B along this axis
          }
        }
      }
      if (!sep) {
        const Q = bestOwner ? B : A, P = bestOwner ? A : B;
        const R = Q.R, qp = Q.pos, hh = Q.half;
        // normal from Q to P
        const toP = bestOwner ? -bestSign : bestSign;
        const k = bestK;
        const nx = R[k] * toP, ny = R[3 + k] * toP, nz = R[6 + k] * toP;
        const k1 = (k + 1) % 3, k2 = (k + 2) % 3;
        for (let s = 0; s < 26; s++) {
          const px = P.pts[s * 3] - qp[0], py = P.pts[s * 3 + 1] - qp[1], pz = P.pts[s * 3 + 2] - qp[2];
          const h = px * nx + py * ny + pz * nz;
          const depth = hh[k] - h;
          if (depth < -MARGIN || depth > 0.35) continue;
          const l1 = px * R[k1] + py * R[3 + k1] + pz * R[6 + k1];
          const l2 = px * R[k2] + py * R[3 + k2] + pz * R[6 + k2];
          if (Math.abs(l1) > hh[k1] + MARGIN || Math.abs(l2) > hh[k2] + MARGIN) continue;
          hit = true;
          addContact(w, P, Q, [P.pts[s * 3], P.pts[s * 3 + 1], P.pts[s * 3 + 2]], [nx, ny, nz], depth, s);
        }
      }
      if (hit && A.awake !== B.awake) {
        const mover = A.awake ? A : B;
        const grabbed = w.grab && w.grab.body === mover.id;
        const sp2 = mover.v[0] * mover.v[0] + mover.v[1] * mover.v[1] + mover.v[2] * mover.v[2];
        if (grabbed || sp2 > 0.25) wake(A.awake ? B : A);
      }
    }
  }
  void dt;
}

function touching(A: Body, B: Body): boolean {
  for (let pass = 0; pass < 2; pass++) {
    const P = pass ? B : A, Q = pass ? A : B;
    for (const sp of SAMPLES) {
      const p = add(P.pos, mulM(P.R, [sp[0] * P.half[0], sp[1] * P.half[1], sp[2] * P.half[2]]));
      const l = mulMT(Q.R, sub(p, Q.pos));
      if (Q.half[0] - Math.abs(l[0]) > -0.05 && Q.half[1] - Math.abs(l[1]) > -0.05 && Q.half[2] - Math.abs(l[2]) > -0.05) return true;
    }
  }
  return false;
}

/* ---------------- solver ---------------- */
function applyImpulse(w: JengaWorld, c: Contact, P: V3) {
  applyP(w, c, P[0], P[1], P[2]);
}
function applyP(w: JengaWorld, c: Contact, px: number, py: number, pz: number) {
  const a = w.bodies[c.a];
  if (a.awake) {
    const r = c.ra, iw = a.iw, v = a.v, ww = a.w;
    v[0] += px; v[1] += py; v[2] += pz;
    const tx = r[1] * pz - r[2] * py, ty = r[2] * px - r[0] * pz, tz = r[0] * py - r[1] * px;
    ww[0] += iw[0] * tx + iw[1] * ty + iw[2] * tz;
    ww[1] += iw[3] * tx + iw[4] * ty + iw[5] * tz;
    ww[2] += iw[6] * tx + iw[7] * ty + iw[8] * tz;
  }
  if (c.b >= 0) {
    const bb = w.bodies[c.b];
    if (bb.awake) {
      const r = c.rb, iw = bb.iw, v = bb.v, ww = bb.w;
      v[0] -= px; v[1] -= py; v[2] -= pz;
      const tx = r[1] * pz - r[2] * py, ty = r[2] * px - r[0] * pz, tz = r[0] * py - r[1] * px;
      ww[0] -= iw[0] * tx + iw[1] * ty + iw[2] * tz;
      ww[1] -= iw[3] * tx + iw[4] * ty + iw[5] * tz;
      ww[2] -= iw[6] * tx + iw[7] * ty + iw[8] * tz;
    }
  }
}
const RV: V3 = [0, 0, 0];
function relVel(w: JengaWorld, c: Contact): V3 {
  const a = w.bodies[c.a];
  const r = c.ra, v = a.v, ww = a.w;
  let x = v[0] + ww[1] * r[2] - ww[2] * r[1];
  let y = v[1] + ww[2] * r[0] - ww[0] * r[2];
  let z = v[2] + ww[0] * r[1] - ww[1] * r[0];
  if (c.b >= 0) {
    const bb = w.bodies[c.b];
    const q = c.rb, bv = bb.v, bw = bb.w;
    x -= bv[0] + bw[1] * q[2] - bw[2] * q[1];
    y -= bv[1] + bw[2] * q[0] - bw[0] * q[2];
    z -= bv[2] + bw[0] * q[1] - bw[1] * q[0];
  }
  RV[0] = x; RV[1] = y; RV[2] = z;
  return RV;
}

function inv3(m: number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const s = 1 / det;
  return [A * s, -(b * i - c * h) * s, (b * f - c * e) * s, B * s, (a * i - c * g) * s, -(a * f - c * d) * s, C * s, -(a * h - b * g) * s, (a * e - b * d) * s];
}

function solveGrab(w: JengaWorld, dt: number) {
  const g = w.grab;
  if (!g) return;
  const b = w.bodies[g.body];
  if (!b.awake) wake(b);
  const r = mulM(b.R, g.local);
  const p = add(b.pos, r);
  let C = sub(p, g.target);
  const cl = len(C);
  if (cl > LEASH) C = mul(C, LEASH / cl); // the spring never reaches further than the leash, so a yank stays gentle
  const Cdot = add(b.v, cross(b.w, r));
  const freq = 9, zeta = 0.9, omega = 2 * Math.PI * freq;
  const dd = 2 * zeta * omega;
  const k = omega * omega;
  const gamma = 1 / (dt * (dd + dt * k));
  const beta = dt * k * gamma;
  // K = im*I - [r] iI [r] + gamma*I
  const sk = (v: V3) => [0, -v[2], v[1], v[2], 0, -v[0], -v[1], v[0], 0];
  const S = sk(r);
  const iw = b.iw;
  const SI: number[] = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let q = 0; q < 3; q++) SI[i * 3 + j] += S[i * 3 + q] * iw[q * 3 + j];
  const K: number[] = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let s = 0;
    for (let q = 0; q < 3; q++) s += SI[i * 3 + q] * S[j * 3 + q]; // S^T = -S, so  - S iI S == S iI S^T
    K[i * 3 + j] = s;
  }
  K[0] += 1 + gamma;
  K[4] += 1 + gamma;
  K[8] += 1 + gamma;
  const Ki = inv3(K);
  if (!Ki) return;
  const rhs: V3 = [-(Cdot[0] + beta * C[0]) - gamma * g.acc[0], -(Cdot[1] + beta * C[1]) - gamma * g.acc[1], -(Cdot[2] + beta * C[2]) - gamma * g.acc[2]];
  let P = mulM(Ki, rhs);
  const old = g.acc;
  let acc = add(old, P);
  const maxI = GRAVITY * 40 * dt;
  const l = len(acc);
  if (l > maxI) acc = mul(acc, maxI / l);
  P = sub(acc, old);
  g.acc = acc;
  b.v = add(b.v, P);
  b.w = add(b.w, mulI(iw, cross(r, P)));
}

function substep(w: JengaWorld, dt: number) {
  const bs = w.bodies;
  for (const b of bs) {
    if (!b.awake) continue;
    b.v[1] -= GRAVITY * dt;
    const slow = b.v[0] * b.v[0] + b.v[1] * b.v[1] + b.v[2] * b.v[2] < 0.6 && !(w.grab && w.grab.body === b.id);
    const ld = Math.exp(-(slow ? 4 : 0.05) * dt), ad = Math.exp(-(slow ? 8 : 0.25) * dt);
    b.v = mul(b.v, ld);
    b.w = mul(b.w, ad);
  }
  detect(w, dt);
  const cs = w.contacts;
  // warm start / contact setup
  for (const c of cs) {
    const prev = w.cache.get(c.key);
    const a = w.bodies[c.a];
    const vn0 = dot(relVel(w, c), c.n);
    c.vmin = c.depth > 0 ? Math.min(1.0, (BETA / dt) * Math.max(0, c.depth - SLOP)) : c.depth / dt;
    if (prev) {
      c.jn = prev[0] * 1;
      c.j1 = prev[1] * 1;
      c.j2 = prev[2] * 1;
      applyImpulse(w, c, add(add(mul(c.n, c.jn), mul(c.t1, c.j1)), mul(c.t2, c.j2)));
    } else if (vn0 < -8 && a.awake) {
      w.events.push("knock");
      (w as unknown as { lastKnock: number }).lastKnock = Math.min(1, -vn0 / 60);
    }
  }
  if (w.grab) w.grab.acc = [0, 0, 0];
  const gb = w.grab ? w.grab.body : -1;
  for (let it = 0; it < ITER; it++) {
    solveGrab(w, dt);
    for (let ci = 0; ci < cs.length; ci++) {
      const c = cs[ci];
      const n = c.n, t1 = c.t1, t2 = c.t2;
      const m = (gb >= 0 && (c.a === gb || c.b === gb) ? MU_PULL : MU) * c.jn;
      if (c.k1) {
        const rv = relVel(w, c);
        const n1 = Math.max(-m, Math.min(m, c.j1 - (rv[0] * t1[0] + rv[1] * t1[1] + rv[2] * t1[2]) * c.k1));
        const d1 = n1 - c.j1;
        c.j1 = n1;
        if (d1) applyP(w, c, t1[0] * d1, t1[1] * d1, t1[2] * d1);
      }
      if (c.k2) {
        const rv = relVel(w, c);
        const n2 = Math.max(-m, Math.min(m, c.j2 - (rv[0] * t2[0] + rv[1] * t2[1] + rv[2] * t2[2]) * c.k2));
        const d2 = n2 - c.j2;
        c.j2 = n2;
        if (d2) applyP(w, c, t2[0] * d2, t2[1] * d2, t2[2] * d2);
      }
      const rn = relVel(w, c);
      const nn = Math.max(0, c.jn + (c.vmin - (rn[0] * n[0] + rn[1] * n[1] + rn[2] * n[2])) * c.kn);
      const dn = nn - c.jn;
      c.jn = nn;
      if (dn) applyP(w, c, n[0] * dn, n[1] * dn, n[2] * dn);
    }
  }
  w.cache.clear();
  for (const c of cs) if (c.jn > 0) w.cache.set(c.key, [c.jn, c.j1, c.j2]);
  for (const b of bs) {
    if (!b.awake) continue;
    b.pos = add(b.pos, mul(b.v, dt));
    const wv = b.w;
    const q = b.q;
    const dq: Q4 = [
      0.5 * dt * (wv[0] * q[3] + wv[1] * q[2] - wv[2] * q[1]),
      0.5 * dt * (wv[1] * q[3] + wv[2] * q[0] - wv[0] * q[2]),
      0.5 * dt * (wv[2] * q[3] + wv[0] * q[1] - wv[1] * q[0]),
      0.5 * dt * (-wv[0] * q[0] - wv[1] * q[1] - wv[2] * q[2]),
    ];
    b.q = qNorm([q[0] + dq[0], q[1] + dq[1], q[2] + dq[2], q[3] + dq[3]]);
    b.R = qToM(b.q);
  }
}

export function advance(w: JengaWorld, dt: number) {
  const step = Math.min(dt, 1 / 30);
  w.time += step;
  const c = w.cam;
  if (!w.pointer) {
    c.yaw += c.vyaw * step;
    c.pitch = Math.max(0.1, Math.min(1.3, c.pitch + c.vpitch * step));
    const f = Math.exp(-3.2 * step);
    c.vyaw *= f;
    c.vpitch *= f;
    if (Math.abs(c.vyaw) < 0.002) c.vyaw = 0;
    if (Math.abs(c.vpitch) < 0.002) c.vpitch = 0;
  }
  /* The solver is only stable with sub-steps of about 2 ms or less. A slow device hands us a long frame, so
     take more sub-steps of the same size instead of longer ones; otherwise the tower shakes itself apart. */
  const n = Math.max(SUBSTEPS, Math.ceil(step * 480 - 1e-6));
  const h = step / n;
  for (let i = 0; i < n; i++) substep(w, h);
  // sleep
  let anyAwake = false;
  for (const b of w.bodies) {
    if (!b.awake) continue;
    anyAwake = true;
    const sp = b.v[0] * b.v[0] + b.v[1] * b.v[1] + b.v[2] * b.v[2];
    const sw = b.w[0] * b.w[0] + b.w[1] * b.w[1] + b.w[2] * b.w[2];
    const held = w.grab && w.grab.body === b.id;
    if (!held && sp < 0.1 && sw < 0.3) {
      b.rest += step;
      if (b.rest > 0.3) {
        b.awake = false;
        b.v = [0, 0, 0];
        b.w = [0, 0, 0];
      }
    } else b.rest = 0;
  }
  if (!anyAwake) w.cache.clear();
  const st = status(w);
  if (st.fell && !w.fellFlag) {
    w.fellFlag = true;
    w.events.push("fall");
  } else if (!st.fell && w.fellFlag) w.fellFlag = false;
}

export function busy(w: JengaWorld): boolean {
  return w.bodies.some((b) => b.awake) || !!w.pointer || Math.abs(w.cam.vyaw) > 0 || Math.abs(w.cam.vpitch) > 0;
}

/** Settle everything instantly (used by tests and reduced motion). */
export function settle(w: JengaWorld, seconds = 6) {
  for (let i = 0; i < seconds * 60; i++) advance(w, 1 / 60);
}

export function status(w: JengaWorld): { removed: number; onTable: number; height: number; fell: boolean } {
  let removed = 0, onTable = 0, height = 0;
  for (const b of w.bodies) {
    const outside = Math.abs(b.pos[0]) > 2.3 || Math.abs(b.pos[2]) > 2.3;
    if (outside) removed++;
    if (outside && b.pos[1] < 0.65) onTable++;
    if (!outside) height = Math.max(height, b.pos[1] + 0.3);
  }
  return { removed, onTable, height, fell: onTable >= 7 || height < 4 };
}

export function consumeKnock(w: JengaWorld): number {
  const k = (w as unknown as { lastKnock?: number }).lastKnock ?? 0.5;
  (w as unknown as { lastKnock: number }).lastKnock = 0;
  return k;
}
