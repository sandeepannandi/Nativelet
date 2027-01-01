/**
 * Fitting Room: the cloth, the body and the state machine, with no three.js and
 * no React in here so it can be tested on its own.
 *
 *   node --test packages/ui/src/components/fitting-room/fittingMath.test.mjs
 *
 * The garment is a tube of particles hanging from a shoulder line, solved with
 * position-based dynamics. The body is a surface of revolution, so collision is
 * a radial push-out against two radii at the particle's own height.
 */

export type BodyProfile = { rx: number; rz: number };

/* A dress form is slimmer than the knots above would suggest once the garment
   sits on it with ease; one scale here keeps the profile and the collider in
   step with each other. */
const WIDTH_SCALE = 0.86;

/* The dress form: half-widths in x and z at a set of heights. A form is not a
   person - it is a shape a garment can be pinned to - so the profile is the
   garment's reference surface as much as the collider. */
const BODY_KNOTS: { y: number; rx: number; rz: number }[] = [
  { y: 0.50, rx: 0.250, rz: 0.180 },
  { y: 0.62, rx: 0.288, rz: 0.204 },
  { y: 0.74, rx: 0.304, rz: 0.214 },
  { y: 0.86, rx: 0.272, rz: 0.192 },
  { y: 1.00, rx: 0.214, rz: 0.152 },
  { y: 1.10, rx: 0.248, rz: 0.176 },
  { y: 1.20, rx: 0.276, rz: 0.196 },
  { y: 1.28, rx: 0.268, rz: 0.184 },
  { y: 1.34, rx: 0.238, rz: 0.158 },
  { y: 1.40, rx: 0.186, rz: 0.128 },
  { y: 1.46, rx: 0.108, rz: 0.096 },
  { y: 1.54, rx: 0.086, rz: 0.080 },
];

export const BODY_BOTTOM = BODY_KNOTS[0].y;
export const BODY_TOP = BODY_KNOTS[BODY_KNOTS.length - 1].y;

function hermite(a: number, b: number, ta: number, tb: number, s: number): number {
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * a +
    (s3 - 2 * s2 + s) * ta +
    (-2 * s3 + 3 * s2) * b +
    (s3 - s2) * tb
  );
}

/** Half-widths of the form at height y, clamped above and below its ends. */
export function bodyRadiusAt(y: number): BodyProfile {
  if (y <= BODY_KNOTS[0].y) return { rx: BODY_KNOTS[0].rx * WIDTH_SCALE, rz: BODY_KNOTS[0].rz * WIDTH_SCALE };
  const last = BODY_KNOTS[BODY_KNOTS.length - 1];
  if (y >= last.y) return { rx: last.rx * WIDTH_SCALE, rz: last.rz * WIDTH_SCALE };
  let i = 0;
  while (i < BODY_KNOTS.length - 2 && y > BODY_KNOTS[i + 1].y) i++;
  const k0 = BODY_KNOTS[Math.max(0, i - 1)];
  const k1 = BODY_KNOTS[i];
  const k2 = BODY_KNOTS[i + 1];
  const k3 = BODY_KNOTS[Math.min(BODY_KNOTS.length - 1, i + 2)];
  const h = k2.y - k1.y;
  const s = (y - k1.y) / h;
  const m1 = ((k2.rx - k0.rx) / (k2.y - k0.y)) * h;
  const m2 = ((k3.rx - k1.rx) / (k3.y - k1.y)) * h;
  const n1 = ((k2.rz - k0.rz) / (k2.y - k0.y)) * h;
  const n2 = ((k3.rz - k1.rz) / (k3.y - k1.y)) * h;
  return {
    rx: Math.max(0.02, hermite(k1.rx, k2.rx, m1, m2, s) * WIDTH_SCALE),
    rz: Math.max(0.02, hermite(k1.rz, k2.rz, n1, n2, s) * WIDTH_SCALE),
  };
}

/**
 * A fabric, as the handful of numbers the solver actually feels. Weight on its
 * own does not change how a cloth hangs - what changes it is weight against
 * bending stiffness - so `gravity` is a weight-to-stiffness ratio rather than
 * a mass.
 */
export type Material = {
  id: string;
  /** weight against bending stiffness: higher hangs straighter and tauter */
  gravity: number;
  /** how far a thread gives before the strain limiter stops it */
  stretch: number;
  /** how far the weave gives along the diagonal */
  shear: number;
  /** bending resistance: silk folds at a breath, knit holds a soft roll */
  bend: number;
  /** tangential damping at a contact, so cloth catches instead of sliding */
  friction: number;
  /** how fast a fold becomes the fabric's new shape */
  crease: number;
};

export const MATERIALS: Record<string, Material> = {
  silk: { id: "silk", gravity: 0.94, stretch: 0.010, shear: 0.022, bend: 0.09, friction: 0.34, crease: 0.0007 },
  crepe: { id: "crepe", gravity: 1.0, stretch: 0.014, shear: 0.024, bend: 0.30, friction: 0.55, crease: 0.0014 },
  knit: { id: "knit", gravity: 1.07, stretch: 0.026, shear: 0.032, bend: 0.58, friction: 0.72, crease: 0.0021 },
};

export type GarmentSpec = {
  id: string;
  name: string;
  material: Material;
  /** fabric colour, as a hex number for three */
  color: number;
  /** where the hem hangs */
  hemY: number;
  /** how far the shoulder line sits above the body's own shoulder */
  topY: number;
  /** how far the neckline drops at the front and the back */
  frontDrop: number;
  backDrop: number;
  /** air between fabric and body */
  ease: number;
  /** extra radius added toward the hem, so it falls away from the hips */
  flare: number;
};

export const GARMENTS: GarmentSpec[] = [
  {
    id: "sage",
    name: "sage slip",
    material: MATERIALS.silk,
    color: 0x8d9c86,
    hemY: 0.58,
    topY: 1.40,
    frontDrop: 0.20,
    backDrop: 0.13,
    ease: 0.013,
    flare: 0.075,
  },
  {
    id: "clay",
    name: "clay dress",
    material: MATERIALS.crepe,
    color: 0xb2755e,
    hemY: 0.74,
    topY: 1.38,
    frontDrop: 0.14,
    backDrop: 0.10,
    ease: 0.014,
    flare: 0.045,
  },
  {
    id: "ink",
    name: "ink column",
    material: MATERIALS.knit,
    color: 0x3d4250,
    hemY: 0.44,
    topY: 1.41,
    frontDrop: 0.24,
    backDrop: 0.16,
    ease: 0.012,
    flare: 0.055,
  },
];

export const NU = 36;
export const NV = 18;

/** Height of the garment's top edge at an angle round the body. */
export function topEdgeY(spec: GarmentSpec, theta: number): number {
  const c = Math.cos(theta);
  const front = c > 0 ? c * c : 0;
  const back = c < 0 ? c * c : 0;
  return spec.topY - spec.frontDrop * front - spec.backDrop * back;
}

export type Cloth = {
  spec: GarmentSpec;
  nu: number;
  nv: number;
  count: number;
  pos: Float32Array;
  prev: Float32Array;
  rest: Float32Array;
  indices: Uint32Array;
  pairs: Uint32Array;
  stiff: Float32Array;
  pinIndex: Int32Array;
  pinTarget: Float32Array;
  pinCount: number;
  grab: number;
  grabTarget: Float32Array;
  /** the patch of cloth a hand actually holds */
  grabIndex: Int32Array;
  grabWeight: Float32Array;
  grabOffset: Float32Array;
  /** 1 where the constraint is a diagonal, which takes shear rather than tension */
  shearMask: Uint8Array;
  /** constraint indices that resist bending, and the lengths they were cut at */
  bendIndex: Uint32Array;
  restCut: Float32Array;
  /** how far the fabric is pushed off the body, in world units */
  margin: number;
};

function pairKey(a: number, b: number): number {
  return a < b ? a * 100000 + b : b * 100000 + a;
}

/**
 * Build the garment's rest shape: a tube whose top edge follows the neckline and
 * whose radius is the body's own, plus ease, plus a flare toward the hem.
 */
export function createCloth(spec: GarmentSpec, nu = NU, nv = NV): Cloth {
  const count = nu * nv;
  const pos = new Float32Array(count * 3);
  const rest = new Float32Array(count * 3);

  for (let v = 0; v < nv; v++) {
    const t = v / (nv - 1);
    for (let u = 0; u < nu; u++) {
      const theta = (u / nu) * Math.PI * 2;
      const yTop = topEdgeY(spec, theta);
      // denser rows near the top, where the neckline curve is
      const y = yTop + (spec.hemY - yTop) * Math.pow(t, 0.92);
      const body = bodyRadiusAt(y);
      const flare = spec.flare * Math.max(0, t - 0.55) / 0.45;
      const rx = body.rx + spec.ease + flare;
      const rz = body.rz + spec.ease + flare;
      const i = (v * nu + u) * 3;
      const x = rx * Math.sin(theta);
      const z = rz * Math.cos(theta);
      rest[i] = x;
      rest[i + 1] = y;
      rest[i + 2] = z;
      pos[i] = x;
      pos[i + 1] = y;
      pos[i + 2] = z;
    }
  }

  const indices: number[] = [];
  for (let v = 0; v < nv - 1; v++) {
    for (let u = 0; u < nu; u++) {
      const a = v * nu + u;
      const b = v * nu + ((u + 1) % nu);
      const c = (v + 1) * nu + u;
      const d = (v + 1) * nu + ((u + 1) % nu);
      indices.push(a, c, b, b, c, d);
    }
  }

  const seen = new Set<number>();
  const pairs: number[] = [];
  const stiff: number[] = [];
  const bend: number[] = [];
  const shear: number[] = [];
  const add = (a: number, b: number, k: number, diagonal = false) => {
    const key = pairKey(a, b);
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push(a, b);
    stiff.push(k);
    shear.push(diagonal ? 1 : 0);
    if (k < 0.5) bend.push(pairs.length / 2 - 1);
  };
  const bendK = spec.material.bend;
  for (let v = 0; v < nv; v++) {
    for (let u = 0; u < nu; u++) {
      const i = v * nu + u;
      const right = v * nu + ((u + 1) % nu);
      add(i, right, 1);
      if (v + 1 < nv) {
        const down = (v + 1) * nu + u;
        const diagR = (v + 1) * nu + ((u + 1) % nu);
        const diagL = (v + 1) * nu + ((u + nu - 1) % nu);
        add(i, down, 1);
        add(i, diagR, 1, true);
        add(i, diagL, 1, true);
        if (v + 2 < nv) add(i, (v + 2) * nu + u, bendK);
        if (u + 2 < nu + 1) add(i, v * nu + ((u + 2) % nu), bendK);
      }
    }
  }

  return {
    spec,
    nu,
    nv,
    count,
    pos,
    prev: new Float32Array(pos),
    rest,
    indices: new Uint32Array(indices),
    pairs: new Uint32Array(pairs),
    stiff: new Float32Array(stiff),
    shearMask: new Uint8Array(shear),
    pinIndex: new Int32Array(0),
    pinTarget: new Float32Array(0),
    pinCount: 0,
    grab: -1,
    grabTarget: new Float32Array(3),
    grabIndex: new Int32Array(0),
    grabWeight: new Float32Array(0),
    grabOffset: new Float32Array(0),
    bendIndex: new Uint32Array(bend),
    restCut: new Float32Array(0),
    margin: 0.012,
  };
}

/** Pin the shoulder line, or let it go. */
export function setWorn(cloth: Cloth, worn: boolean, offsetY = 0, offsetX = 0, offsetZ = 0): void {
  if (!worn) {
    cloth.pinIndex = new Int32Array(0);
    cloth.pinTarget = new Float32Array(0);
    cloth.pinCount = 0;
    return;
  }
  const idx: number[] = [];
  const target: number[] = [];
  for (let u = 0; u < cloth.nu; u++) {
    const theta = (u / cloth.nu) * Math.PI * 2;
    const side = Math.abs(Math.sin(theta));
    if (side < 0.72) continue;
    const i = u;
    idx.push(i);
    target.push(cloth.pos[i * 3] + offsetX, cloth.pos[i * 3 + 1] + offsetY, cloth.pos[i * 3 + 2] + offsetZ);
  }
  cloth.pinIndex = new Int32Array(idx);
  cloth.pinTarget = new Float32Array(target);
  cloth.pinCount = idx.length;
}

/** Pin the whole top edge where it hangs, so gravity can drape the rest. */
export function setHanging(cloth: Cloth, hanging: boolean): void {
  if (!hanging) {
    setWorn(cloth, false);
    return;
  }
  const idx: number[] = [];
  const target: number[] = [];
  for (let u = 0; u < cloth.nu; u++) {
    const i = u;
    idx.push(i);
    target.push(cloth.pos[i * 3], cloth.pos[i * 3 + 1], cloth.pos[i * 3 + 2]);
  }
  cloth.pinIndex = new Int32Array(idx);
  cloth.pinTarget = new Float32Array(target);
  cloth.pinCount = idx.length;
}

const HAND_RADIUS = 0.075;

export function setGrab(cloth: Cloth, index: number, x: number, y: number, z: number): void {
  cloth.grab = index;
  cloth.grabTarget[0] = x;
  cloth.grabTarget[1] = y;
  cloth.grabTarget[2] = z;
  const pos = cloth.pos;
  const idx: number[] = [];
  const weight: number[] = [];
  const offset: number[] = [];
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    const dx = pos[k] - x;
    const dy = pos[k + 1] - y;
    const dz = pos[k + 2] - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > HAND_RADIUS) continue;
    idx.push(i);
    weight.push(1 - d / HAND_RADIUS);
    offset.push(dx, dy, dz);
  }
  if (!idx.length) {
    // the finger landed between particles: hold the nearest one
    let best = index;
    let bestD = Infinity;
    for (let i = 0; i < cloth.count; i++) {
      const k = i * 3;
      const d = Math.hypot(pos[k] - x, pos[k + 1] - y, pos[k + 2] - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    idx.push(best);
    weight.push(1);
    offset.push(pos[best * 3] - x, pos[best * 3 + 1] - y, pos[best * 3 + 2] - z);
  }
  cloth.grabIndex = new Int32Array(idx);
  cloth.grabWeight = new Float32Array(weight);
  cloth.grabOffset = new Float32Array(offset);
}

export function clearGrab(cloth: Cloth): void {
  cloth.grab = -1;
  cloth.grabIndex = new Int32Array(0);
  cloth.grabWeight = new Float32Array(0);
  cloth.grabOffset = new Float32Array(0);
}

/** Move every particle by the same offset, with no velocity left behind. */
export function translateCloth(cloth: Cloth, dx: number, dy: number, dz: number): void {
  const p = cloth.pos;
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    p[k] += dx;
    p[k + 1] += dy;
    p[k + 2] += dz;
  }
  cloth.prev.set(p);
}

export type StepOptions = {
  gravity?: number;
  damping?: number;
  iterations?: number;
  selfCollide?: boolean;
};

/** One step of the solver. Fixed dt is expected; callers clamp it. */
export function stepCloth(cloth: Cloth, dt: number, opts: StepOptions = {}): void {
  const material = cloth.spec.material;
  const g = (opts.gravity ?? -3.4) * material.gravity;
  const damping = opts.damping ?? 0.985;
  const iterations = opts.iterations ?? 4;
  const pos = cloth.pos;
  const prev = cloth.prev;
  const gdt = g * dt * dt;

  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    const x = pos[k];
    const y = pos[k + 1];
    const z = pos[k + 2];
    pos[k] = x + (x - prev[k]) * damping;
    pos[k + 1] = y + (y - prev[k + 1]) * damping + gdt;
    pos[k + 2] = z + (z - prev[k + 2]) * damping;
    prev[k] = x;
    prev[k + 1] = y;
    prev[k + 2] = z;
  }

  if (cloth.grab >= 0) {
    const k = cloth.grab * 3;
    pos[k] += (cloth.grabTarget[0] - pos[k]) * 0.6;
    pos[k + 1] += (cloth.grabTarget[1] - pos[k + 1]) * 0.6;
    pos[k + 2] += (cloth.grabTarget[2] - pos[k + 2]) * 0.6;
  }

  const pairs = cloth.pairs;
  const stiff = cloth.stiff;
  const restLen = restLengths(cloth);
  for (let it = 0; it < iterations; it++) {
    for (let c = 0; c < stiff.length; c++) {
      const a = pairs[c * 2] * 3;
      const b = pairs[c * 2 + 1] * 3;
      const dx = pos[b] - pos[a];
      const dy = pos[b + 1] - pos[a + 1];
      const dz = pos[b + 2] - pos[a + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-7) continue;
      const k = stiff[c];
      const diff = ((d - restLen[c]) / d) * 0.5 * k;
      pos[a] += dx * diff;
      pos[a + 1] += dy * diff;
      pos[a + 2] += dz * diff;
      pos[b] -= dx * diff;
      pos[b + 1] -= dy * diff;
      pos[b + 2] -= dz * diff;
    }
    applyPins(cloth);
    applyGrab(cloth);
    collideBody(cloth);
    limitStrain(cloth);
  }

  crease(cloth, dt);
  if (opts.selfCollide) collideSelf(cloth);
  applyPins(cloth);
  for (let n = 0; n < 6; n++) limitStrain(cloth);
}

/**
 * A thread gives only so far. Anything past the fabric's own strain is pulled
 * straight back to it, which is what stops the garment growing under its own
 * weight and lets silk and knit hang differently.
 */
export function limitStrain(cloth: Cloth): void {
  const pos = cloth.pos;
  const pairs = cloth.pairs;
  const rest = restLengths(cloth);
  const limit = cloth.spec.material.stretch;
  const shearLimit = cloth.spec.material.shear;
  for (let c = 0; c < cloth.stiff.length; c++) {
    // bend pairs are the fabric folding, not a thread giving; they are free
    if (cloth.stiff[c] < 0.5) continue;
    const stretch = cloth.shearMask[c] ? shearLimit : limit;
    const a = pairs[c * 2] * 3;
    const b = pairs[c * 2 + 1] * 3;
    const dx = pos[b] - pos[a];
    const dy = pos[b + 1] - pos[a + 1];
    const dz = pos[b + 2] - pos[a + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-7) continue;
    const max = rest[c] * (1 + stretch);
    const min = rest[c] * (1 - stretch * 0.7);
    if (d <= max && d >= min) continue;
    const target = d > max ? max : min;
    const diff = ((target - d) / d) * 0.5;
    pos[a] -= dx * diff;
    pos[a + 1] -= dy * diff;
    pos[a + 2] -= dz * diff;
    pos[b] += dx * diff;
    pos[b + 1] += dy * diff;
    pos[b + 2] += dz * diff;
  }
}

/**
 * A fold left alone becomes the fabric's shape: bend rest lengths creep toward
 * the bend they are actually held in, so creases stay where the cloth was
 * folded instead of springing flat the moment it is let go.
 */
export function crease(cloth: Cloth, dt: number): void {
  if (cloth.spec.material.crease <= 0 || cloth.bendIndex.length === 0) return;
  if (clothMotion(cloth) > 0.004) return;
  const rest = restLengths(cloth);
  const pos = cloth.pos;
  const k = Math.min(0.5, cloth.spec.material.crease * dt * 60);
  for (let n = 0; n < cloth.bendIndex.length; n++) {
    const c = cloth.bendIndex[n];
    const a = cloth.pairs[c * 2] * 3;
    const b = cloth.pairs[c * 2 + 1] * 3;
    const dx = pos[b] - pos[a];
    const dy = pos[b + 1] - pos[a + 1];
    const dz = pos[b + 2] - pos[a + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const cut = cloth.restCut[c];
    const next = rest[c] + (d - rest[c]) * k;
    rest[c] = Math.max(cut * 0.86, Math.min(cut * 1.14, next));
  }
}

const REST_CACHE = new WeakMap<Cloth, Float32Array>();

/** Rest length of every constraint, computed once per cloth. */
function restLengths(cloth: Cloth): Float32Array {
  let cache = REST_CACHE.get(cloth);
  if (cache) return cache;
  cache = new Float32Array(cloth.stiff.length);
  const r = cloth.rest;
  for (let c = 0; c < cloth.stiff.length; c++) {
    const i = cloth.pairs[c * 2] * 3;
    const j = cloth.pairs[c * 2 + 1] * 3;
    const dx = r[j] - r[i];
    const dy = r[j + 1] - r[i + 1];
    const dz = r[j + 2] - r[i + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    cache[c] = d > 1e-6 ? d : 1e-6;
  }
  if (cloth.restCut.length !== cache.length) cloth.restCut = Float32Array.from(cache);
  REST_CACHE.set(cloth, cache);
  return cache;
}

/**
 * The cut fabric takes the body's shape once it is on. Threads settle to the
 * length the form gives them, so what a hand does afterwards is measured
 * against the worn garment rather than the flat cut.
 */
export function settleRest(cloth: Cloth): void {
  cloth.rest.set(cloth.pos);
  REST_CACHE.delete(cloth);
  restLengths(cloth);
}

/**
 * The shoulder carries the garment's weight; it does not weld the cloth in
 * place. Height is held firmly, sideways only loosely, so the seam can slide
 * along the shoulder the way a strap does instead of tearing at the thread.
 */
function applyPins(cloth: Cloth): void {
  for (let p = 0; p < cloth.pinCount; p++) {
    const i = cloth.pinIndex[p] * 3;
    cloth.pos[i] += (cloth.pinTarget[p * 3] - cloth.pos[i]) * 0.12;
    cloth.pos[i + 1] += (cloth.pinTarget[p * 3 + 1] - cloth.pos[i + 1]) * 0.92;
    cloth.pos[i + 2] += (cloth.pinTarget[p * 3 + 2] - cloth.pos[i + 2]) * 0.12;
  }
}

/**
 * A hand holds a patch of cloth, not a point: every particle inside the hand
 * is pulled toward where it started relative to the fingers, most strongly at
 * the centre, so the fabric gathers and stretches the way cloth does.
 */
function applyGrab(cloth: Cloth): void {
  if (cloth.grab < 0) return;
  const pos = cloth.pos;
  for (let n = 0; n < cloth.grabIndex.length; n++) {
    const i = cloth.grabIndex[n] * 3;
    const w = cloth.grabWeight[n];
    const tx = cloth.grabTarget[0] + cloth.grabOffset[n * 3];
    const ty = cloth.grabTarget[1] + cloth.grabOffset[n * 3 + 1];
    const tz = cloth.grabTarget[2] + cloth.grabOffset[n * 3 + 2];
    const k = 0.85 * (0.35 + 0.65 * w);
    pos[i] += (tx - pos[i]) * k;
    pos[i + 1] += (ty - pos[i + 1]) * k;
    pos[i + 2] += (tz - pos[i + 2]) * k;
  }
}

/** Push every particle back out to the form's surface at its own height. */
export function collideBody(cloth: Cloth): void {
  const pos = cloth.pos;
  const m = cloth.margin;
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    const y = pos[k + 1];
    if (y < BODY_BOTTOM - 0.02 || y > BODY_TOP + 0.02) continue;
    const body = bodyRadiusAt(y);
    const ex = body.rx + m;
    const ez = body.rz + m;
    const nx = pos[k] / ex;
    const nz = pos[k + 2] / ez;
    const d = nx * nx + nz * nz;
    if (d >= 1 || d < 1e-9) continue;
    const s = 1 / Math.sqrt(d);
    const px = pos[k] * s;
    const pz = pos[k + 2] * s;
    pos[k] = px;
    pos[k + 2] = pz;
    // catch the fabric on the form: kill most of the tangential motion
    const f = cloth.spec.material.friction;
    if (f > 0) {
      const vx = pos[k] - cloth.prev[k];
      const vy = pos[k + 1] - cloth.prev[k + 1];
      const vz = pos[k + 2] - cloth.prev[k + 2];
      const nx = px / (ex * ex);
      const nz = pz / (ez * ez);
      const nl = Math.hypot(nx, nz) || 1;
      const ux = nx / nl;
      const uz = nz / nl;
      const vn = vx * ux + vz * uz;
      const keep = 1 - f;
      cloth.prev[k] = pos[k] - (vn * ux + (vx - vn * ux) * keep);
      cloth.prev[k + 1] = pos[k + 1] - vy * keep;
      cloth.prev[k + 2] = pos[k + 2] - (vn * uz + (vz - vn * uz) * keep);
    }
  }
}

const HASH = new Map<number, number[]>();
const MIN_GAP = 0.019;

/** A cheap push-apart so the fabric does not pass through itself. */
export function collideSelf(cloth: Cloth): void {
  HASH.clear();
  const pos = cloth.pos;
  const cell = 0.03;
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    const key =
      (Math.floor(pos[k] / cell) + 64) * 100000 +
      (Math.floor(pos[k + 1] / cell) + 64) * 100 +
      (Math.floor(pos[k + 2] / cell) + 64);
    const bucket = HASH.get(key);
    if (bucket) bucket.push(i);
    else HASH.set(key, [i]);
  }
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    const cx = Math.floor(pos[k] / cell) + 64;
    const cy = Math.floor(pos[k + 1] / cell) + 64;
    const cz = Math.floor(pos[k + 2] / cell) + 64;
    for (let ax = -1; ax <= 1; ax++) {
      for (let ay = -1; ay <= 1; ay++) {
        for (let az = -1; az <= 1; az++) {
          const bucket = HASH.get((cx + ax) * 100000 + (cy + ay) * 100 + (cz + az));
          if (!bucket) continue;
          for (let n = 0; n < bucket.length; n++) {
            const j = bucket[n];
            if (j <= i) continue;
            const jk = j * 3;
            const dx = pos[jk] - pos[k];
            const dy = pos[jk + 1] - pos[k + 1];
            const dz = pos[jk + 2] - pos[k + 2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > MIN_GAP * MIN_GAP) continue;
            if (d2 < 1e-9) {
              // exactly on top of each other: separate along a fixed axis
              pos[k] -= MIN_GAP * 0.5;
              pos[jk] += MIN_GAP * 0.5;
              continue;
            }
            const d = Math.sqrt(d2);
            const push = ((MIN_GAP - d) / d) * 0.5;
            pos[k] -= dx * push;
            pos[k + 1] -= dy * push;
            pos[k + 2] -= dz * push;
            pos[jk] += dx * push;
            pos[jk + 1] += dy * push;
            pos[jk + 2] += dz * push;
          }
        }
      }
    }
  }
}

export function clothCentroid(cloth: Cloth, out = new Float32Array(3)): Float32Array {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  const pos = cloth.pos;
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    out[0] += pos[k];
    out[1] += pos[k + 1];
    out[2] += pos[k + 2];
  }
  out[0] /= cloth.count;
  out[1] /= cloth.count;
  out[2] /= cloth.count;
  return out;
}

/** Mean distance a particle moved last step: how alive the fabric still is. */
export function clothMotion(cloth: Cloth): number {
  const pos = cloth.pos;
  const prev = cloth.prev;
  let total = 0;
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    const dx = pos[k] - prev[k];
    const dy = pos[k + 1] - prev[k + 1];
    const dz = pos[k + 2] - prev[k + 2];
    total += Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  return total / cloth.count;
}

export type Release = "worn" | "return";

/**
 * What a released garment does next: settle onto the form if it was dropped on
 * it, otherwise go back to the rail.
 */
export function fitRelease(centroid: ArrayLike<number>, formY = 1.0): Release {
  const radial = Math.sqrt(centroid[0] * centroid[0] + centroid[2] * centroid[2]);
  const height = centroid[1];
  if (radial < 0.34 && height > formY - 0.34 && height < formY + 0.55) return "worn";
  return "return";
}

export type Camera = { azimuth: number; polar: number; radius: number; vAzimuth: number; vPolar: number };

export function createCamera(): Camera {
  return { azimuth: 0.30, polar: 1.30, radius: 3.4, vAzimuth: 0, vPolar: 0 };
}

export function orbitCamera(cam: Camera, dx: number, dy: number): void {
  cam.azimuth -= dx * 0.008;
  cam.polar = clamp(cam.polar + dy * 0.006, 0.62, 1.42);
  cam.vAzimuth = -dx * 0.008;
  cam.vPolar = dy * 0.006;
}

export function coastCamera(cam: Camera, dt: number): void {
  if (Math.abs(cam.vAzimuth) < 1e-5 && Math.abs(cam.vPolar) < 1e-5) return;
  cam.azimuth += cam.vAzimuth * dt * 60;
  cam.polar = clamp(cam.polar + cam.vPolar * dt * 60, 0.62, 1.42);
  cam.vAzimuth *= 0.94;
  cam.vPolar *= 0.94;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Where the camera sits for the current orbit, looking at the form's chest. */
export function cameraPosition(cam: Camera, out = new Float32Array(3)): Float32Array {
  const r = cam.radius;
  const sp = Math.sin(cam.polar);
  out[0] = FORM_TARGET[0] + Math.sin(cam.azimuth) * sp * r;
  out[1] = FORM_TARGET[1] + Math.cos(cam.polar) * r;
  out[2] = FORM_TARGET[2] + Math.cos(cam.azimuth) * sp * r;
  return out;
}

/** The point the scene is framed on: left of the form, so the rail is in shot. */
export const FORM_TARGET: [number, number, number] = [-0.55, 0.95, 0];

export const CAMERA_FOV = 36;

/** The rail: three hooks in a row behind and left of the form. */
export const RAIL = { z: -0.42, topY: 1.52, spacing: 0.50, firstX: -1.45 };

export function railSlot(index: number): { x: number; y: number; z: number; rotY: number } {
  return {
    x: RAIL.firstX + index * RAIL.spacing,
    y: RAIL.topY,
    z: RAIL.z,
    rotY: 0,
  };
}

/** Set a cloth down at a rail slot: rest shape, rotated, hung from the bar. */
export function placeCloth(cloth: Cloth, x: number, y: number, z: number, rotY: number): void {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  let top = -Infinity;
  for (let i = 0; i < cloth.count; i++) top = Math.max(top, cloth.rest[i * 3 + 1]);
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    const rx = cloth.rest[k];
    const ry = cloth.rest[k + 1];
    const rz = cloth.rest[k + 2];
    cloth.pos[k] = rx * cos + rz * sin + x;
    cloth.pos[k + 1] = ry + (y - top);
    cloth.pos[k + 2] = -rx * sin + rz * cos + z;
  }
  cloth.prev.set(cloth.pos);
}
