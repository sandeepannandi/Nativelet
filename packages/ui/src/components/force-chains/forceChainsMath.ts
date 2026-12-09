/* Force Chains: a photoelastic granular pile.
   Pure TypeScript solver and optical model, no rendering dependencies.
   Discs are solved as 2D rigid bodies with sequential impulses; the colour
   field is the Flamant stress solution for each disc summed over its contacts,
   read through a polariscope. */

export const FC_W = 320;
export const FC_H = 440;
export const FC_PLATE = { x: 10, y: 10, w: 300, h: 420 };

const LEFT = FC_PLATE.x;
const RIGHT = FC_PLATE.x + FC_PLATE.w;
const TOP = FC_PLATE.y;
const FLOOR = FC_PLATE.y + FC_PLATE.h;

const H = 1 / 240;
const G = 700;
const MU = 0.55;
const SLOP = 0.06;
const BETA = 0.2;
const R_BIG = 18.5;
const R_SMALL = 11.5;

export type FcPolarizer = "circular" | "linear";

export type FcOptions = {
  /** Stress-optic gain: fringe order per unit of principal-stress difference. */
  gain: number;
  polarizer: FcPolarizer;
  /** Analyzer axis for the linear polariscope, radians. */
  analyzer: number;
};

export const FC_DEFAULTS: FcOptions = { gain: 0.06, polarizer: "circular", analyzer: 0 };

export const FC_PRESETS = {
  field: { gain: 0.06, polarizer: "circular" as FcPolarizer },
  stress: { gain: 0.11, polarizer: "circular" as FcPolarizer },
  isoclinic: { gain: 0.06, polarizer: "linear" as FcPolarizer, analyzer: 0.5 },
};

export type FcOptContact = { x: number; y: number; fx: number; fy: number };

/** One hop of a load path: from a disc centre (or a wall contact) through the
 * contact point to the other disc centre (or the other wall contact). */
export type FcLink = { ax: number; ay: number; bx: number; by: number; f: number };

export type FcDisc = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  av: number;
  r: number;
  m: number;
  im: number;
  ii: number;
  big: boolean;
  /** Contact points and the force each contact applies to this disc. */
  opt: FcOptContact[];
  peak: number;
};

export type FcRaster = { w: number; h: number; data: Uint8ClampedArray; scale: number; version: number };

export type FcSim = {
  discs: FcDisc[];
  jaw: number;
  jawTarget: number;
  jawHeld: boolean;
  grab: number;
  grabDX: number;
  grabDY: number;
  pointer: { x: number; y: number } | null;
  time: number;
  options: FcOptions;
  seed: number;
  dirty: boolean;
  raster: FcRaster | null;
  pressed: boolean;
  restJaw: number;
  contacts: number;
  jawForce: number;
  meanForce: number;
  peakForce: number;
  /** Live contact points with the normal force each one carries, world units. */
  contactPts: { x: number; y: number; f: number }[];
  /** Load paths through the contact network: centre to contact to centre. */
  links: FcLink[];
};

type Ct = {
  /** Wall id (-1 left, -2 floor, -3 jaw, -4 top) or disc index. */
  i: number;
  j: number;
  nx: number;
  ny: number;
  px: number;
  py: number;
  pen: number;
  jn: number;
  jt: number;
};

function mulberry32(a: number) {
  let s = a >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeDisc(x: number, y: number, r: number): FcDisc {
  const m = r * r * 0.35;
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    a: 0,
    av: 0,
    r,
    m,
    im: 1 / m,
    ii: 1 / (0.5 * m * r * r),
    big: r > (R_BIG + R_SMALL) / 2,
    opt: [],
    peak: 0,
  };
}

function layout(sim: FcSim, count: number) {
  const rnd = mulberry32(sim.seed);
  const ds = sim.discs;
  let y = FLOOR - R_BIG - 1;
  let row = 0;
  while (y > TOP + R_BIG * 0.7 && ds.length < count) {
    let x = LEFT + 2 + rnd() * 7;
    let big = row % 2 === 0;
    while (ds.length < count) {
      const r = big ? R_BIG : R_SMALL;
      if (x + 2 * r > RIGHT - 1) break;
      ds.push(makeDisc(x + r, y + (rnd() - 0.5) * 0.6, r));
      x += 2 * r + 1.6;
      big = !big;
    }
    y -= 28.5;
    row++;
  }
}

export function createForceChains(seed = 7, options: Partial<FcOptions> = {}, count = 132): FcSim {
  const sim: FcSim = {
    discs: [],
    jaw: RIGHT,
    jawTarget: RIGHT,
    jawHeld: false,
    grab: -1,
    grabDX: 0,
    grabDY: 0,
    pointer: null,
    time: 0,
    options: { ...FC_DEFAULTS, ...options },
    seed,
    dirty: true,
    raster: null,
    pressed: false,
    restJaw: RIGHT,
    contacts: 0,
    jawForce: 0,
    meanForce: 0,
    peakForce: 0,
    contactPts: [],
    links: [],
  };
  layout(sim, count);
  charge(sim);
  sim.dirty = true;
  return sim;
}

function pileTop(sim: FcSim) {
  let top = FLOOR;
  for (const d of sim.discs) if (d.y - d.r < top) top = d.y - d.r;
  return top;
}

function charge(sim: FcSim) {
  for (let k = 0; k < 420; k++) substep(sim, H);
  let guard = 0;
  while (guard++ < 90) {
    sim.jawTarget = sim.jaw - 2;
    let cts: Ct[] = [];
    for (let k = 0; k < 26; k++) cts = substep(sim, H);
    let pen = 0;
    for (const c of cts) if (c.pen > pen) pen = c.pen;
    if (pileTop(sim) < TOP + 24 || pen > 1.6 || sim.jaw <= LEFT + 152) break;
  }
  sim.restJaw = sim.jaw;
  for (let k = 0; k < 90; k++) substep(sim, H);
  for (const d of sim.discs) {
    d.vx = 0;
    d.vy = 0;
    d.av = 0;
  }
  sim.jawTarget = sim.jaw;
  const cts = substep(sim, H);
  updateOptics(sim, cts, H, 1);
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function buildContacts(sim: FcSim): Ct[] {
  const ds = sim.discs;
  const out: Ct[] = [];
  const cell = 40;
  const cols = Math.ceil(FC_W / cell) + 2;
  const rows = Math.ceil(FC_H / cell) + 2;
  const heads = new Int32Array(cols * rows).fill(-1);
  const next = new Int32Array(ds.length).fill(-1);
  const cellOf = (v: number, n: number) => clamp(Math.floor(v / cell) + 1, 0, n - 1);
  for (let i = 0; i < ds.length; i++) {
    const k = cellOf(ds[i].y, rows) * cols + cellOf(ds[i].x, cols);
    next[i] = heads[k];
    heads[k] = i;
  }
  for (let i = 0; i < ds.length; i++) {
    const a = ds[i];
    const cx = cellOf(a.x, cols);
    const cy = cellOf(a.y, rows);
    for (let gy = cy - 1; gy <= cy + 1; gy++) {
      if (gy < 0 || gy >= rows) continue;
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        if (gx < 0 || gx >= cols) continue;
        for (let j = heads[gy * cols + gx]; j !== -1; j = next[j]) {
          if (j <= i) continue;
          const b = ds[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const rr = a.r + b.r;
          const d2 = dx * dx + dy * dy;
          const reach = rr + 0.5;
          if (d2 >= reach * reach || d2 < 1e-6) continue;
          const dist = Math.sqrt(d2);
          const nx = dx / dist;
          const ny = dy / dist;
          const pen = Math.max(0, rr - dist);
          const px = a.x + nx * (a.r - pen * 0.5);
          const py = a.y + ny * (a.r - pen * 0.5);
          out.push({ i, j, nx, ny, px, py, pen, jn: 0, jt: 0 });
        }
      }
    }
  }
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i];
    const pl = LEFT + d.r - d.x;
    if (pl > -0.5) out.push({ i: -1, j: i, nx: 1, ny: 0, px: LEFT, py: d.y, pen: Math.max(0, pl), jn: 0, jt: 0 });
    const pr = d.x + d.r - sim.jaw;
    if (pr > -0.5) out.push({ i: -3, j: i, nx: -1, ny: 0, px: sim.jaw, py: d.y, pen: Math.max(0, pr), jn: 0, jt: 0 });
    const pf = d.y + d.r - FLOOR;
    if (pf > -0.5) out.push({ i: -2, j: i, nx: 0, ny: -1, px: d.x, py: FLOOR, pen: Math.max(0, pf), jn: 0, jt: 0 });
    const pt = TOP - (d.y - d.r);
    if (pt > -0.5) out.push({ i: -4, j: i, nx: 0, ny: 1, px: d.x, py: TOP, pen: Math.max(0, pt), jn: 0, jt: 0 });
  }
  return out;
}

function solveVelocities(sim: FcSim, cts: Ct[], h: number) {
  const ds = sim.discs;
  for (const c of cts) {
    const bi = c.i >= 0 ? ds[c.i] : null;
    const bj = c.j >= 0 ? ds[c.j] : null;
    const rix = bi ? c.px - bi.x : 0;
    const riy = bi ? c.py - bi.y : 0;
    const rjx = bj ? c.px - bj.x : 0;
    const rjy = bj ? c.py - bj.y : 0;
    const vix = bi ? bi.vx - bi.av * riy : 0;
    const viy = bi ? bi.vy + bi.av * rix : 0;
    const vjx = bj ? bj.vx - bj.av * rjy : 0;
    const vjy = bj ? bj.vy + bj.av * rjx : 0;
    const rvx = vjx - vix;
    const rvy = vjy - viy;
    const nx = c.nx;
    const ny = c.ny;
    const cn = rix * ny - riy * nx;
    const cj = rjx * ny - rjy * nx;
    const kn = (bi ? bi.im + bi.ii * cn * cn : 0) + (bj ? bj.im + bj.ii * cj * cj : 0);
    if (kn <= 0) continue;
    const vn = rvx * nx + rvy * ny;
    const bias = (BETA * Math.max(0, c.pen - SLOP)) / h;
    const target = Math.max(0, c.jn + (-vn + bias) / kn);
    const dJn = target - c.jn;
    c.jn = target;
    if (dJn !== 0) {
      const jx = dJn * nx;
      const jy = dJn * ny;
      if (bj) {
        bj.vx += bj.im * jx;
        bj.vy += bj.im * jy;
        bj.av += bj.ii * (rjx * jy - rjy * jx);
      }
      if (bi) {
        bi.vx -= bi.im * jx;
        bi.vy -= bi.im * jy;
        bi.av -= bi.ii * (rix * jy - riy * jx);
      }
    }
    const tx = -ny;
    const ty = nx;
    const cn2 = rix * ty - riy * tx;
    const cj2 = rjx * ty - rjy * tx;
    const kt = (bi ? bi.im + bi.ii * cn2 * cn2 : 0) + (bj ? bj.im + bj.ii * cj2 * cj2 : 0);
    if (kt <= 0) continue;
    const vt = rvx * tx + rvy * ty;
    const lim = MU * c.jn;
    const jt = clamp(c.jt + -vt / kt, -lim, lim);
    const dJt = jt - c.jt;
    c.jt = jt;
    if (dJt !== 0) {
      const jx = dJt * tx;
      const jy = dJt * ty;
      if (bj) {
        bj.vx += bj.im * jx;
        bj.vy += bj.im * jy;
        bj.av += bj.ii * (rjx * jy - rjy * jx);
      }
      if (bi) {
        bi.vx -= bi.im * jx;
        bi.vy -= bi.im * jy;
        bi.av -= bi.ii * (rix * jy - riy * jx);
      }
    }
  }
}

function correctPositions(sim: FcSim, cts: Ct[]) {
  const ds = sim.discs;
  for (const c of cts) {
    if (c.pen <= SLOP) continue;
    const bi = c.i >= 0 ? ds[c.i] : null;
    const bj = c.j >= 0 ? ds[c.j] : null;
    const wsum = (bi ? bi.im : 0) + (bj ? bj.im : 0);
    if (wsum <= 0) continue;
    const corr = (c.pen - SLOP) * 0.6;
    if (bj) {
      bj.x += (corr * bj.im * c.nx) / wsum;
      bj.y += (corr * bj.im * c.ny) / wsum;
    }
    if (bi) {
      bi.x -= (corr * bi.im * c.nx) / wsum;
      bi.y -= (corr * bi.im * c.ny) / wsum;
    }
  }
}

function clampInside(sim: FcSim) {
  for (let i = 0; i < sim.discs.length; i++) {
    const d = sim.discs[i];
    if (i === sim.grab) continue;
    if (d.x - d.r < LEFT) d.x = LEFT + d.r;
    if (d.x + d.r > sim.jaw) d.x = sim.jaw - d.r;
    if (d.y + d.r > FLOOR) d.y = FLOOR - d.r;
    if (d.y - d.r < TOP) d.y = TOP + d.r;
  }
}

function substep(sim: FcSim, h: number): Ct[] {
  const ds = sim.discs;
  const dj = sim.jawTarget - sim.jaw;
  const maxStep = 520 * h;
  sim.jaw += clamp(dj, -maxStep, maxStep);
  for (const d of ds) d.vy += G * h;
  if (sim.grab >= 0 && sim.pointer) {
    const d = ds[sim.grab];
    const nx = sim.pointer.x + sim.grabDX;
    const ny = sim.pointer.y + sim.grabDY;
    d.vx = (nx - d.x) / h;
    d.vy = (ny - d.y) / h;
    d.x = nx;
    d.y = ny;
  }
  const cts = buildContacts(sim);
  for (let it = 0; it < 6; it++) solveVelocities(sim, cts, h);
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i];
    if (i === sim.grab) {
      d.av *= 0.85;
      continue;
    }
    d.x += d.vx * h;
    d.y += d.vy * h;
    d.a += d.av * h;
    d.vx *= 0.9995;
    d.vy *= 0.9995;
    d.av *= 0.996;
  }
  for (let it = 0; it < 2; it++) correctPositions(sim, cts);
  clampInside(sim);
  return cts;
}

function updateOptics(sim: FcSim, cts: Ct[], h: number, blend: number) {
  const ds = sim.discs;
  const fresh: FcOptContact[][] = ds.map(() => []);
  for (const c of cts) {
    const bi = c.i >= 0 ? ds[c.i] : null;
    const bj = c.j >= 0 ? ds[c.j] : null;
    const fx = (c.jn * c.nx + c.jt * -c.ny) / h;
    const fy = (c.jn * c.ny + c.jt * c.nx) / h;
    if (bj) fresh[c.j].push({ x: c.px, y: c.py, fx, fy });
    if (bi) fresh[c.i].push({ x: c.px, y: c.py, fx: -fx, fy: -fy });
  }
  let changed = false;
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i];
    const old = d.opt;
    const list: FcOptContact[] = [];
    let peak = 0;
    for (const n of fresh[i]) {
      let ox = 0;
      let oy = 0;
      let found = false;
      for (const o of old) {
        const dx = o.x - n.x;
        const dy = o.y - n.y;
        if (dx * dx + dy * dy < 64) {
          ox = o.fx;
          oy = o.fy;
          found = true;
          break;
        }
      }
      const fx = found ? ox + (n.fx - ox) * blend : n.fx;
      const fy = found ? oy + (n.fy - oy) * blend : n.fy;
      list.push({ x: n.x, y: n.y, fx, fy });
      const mag = Math.hypot(fx, fy);
      if (mag > peak) peak = mag;
    }
    if (Math.abs(peak - d.peak) > Math.max(400, d.peak * 0.02)) changed = true;
    d.peak = peak;
    d.opt = list;
  }
  let motion = 0;
  for (const d of ds) motion += Math.abs(d.vx) + Math.abs(d.vy);
  if (motion > 6 || changed || sim.jaw !== sim.jawTarget || sim.grab >= 0) sim.dirty = true;
  let sum = 0;
  let peak = 0;
  let count = 0;
  let jawForce = 0;
  for (const c of cts) if (c.i === -3) jawForce += c.jn / h;
  sim.jawForce = jawForce;
  const pts: { x: number; y: number; f: number }[] = [];
  for (const c of cts) {
    const fn = c.jn / h;
    if (fn > 0) pts.push({ x: c.px, y: c.py, f: fn });
  }
  sim.contactPts = pts;
  const links: FcLink[] = [];
  for (const c of cts) {
    const fn = c.jn / h;
    if (fn <= 0) continue;
    const bi = c.i >= 0 ? ds[c.i] : null;
    const bj = c.j >= 0 ? ds[c.j] : null;
    links.push({
      ax: bi ? bi.x : c.px,
      ay: bi ? bi.y : c.py,
      bx: bj ? bj.x : c.px,
      by: bj ? bj.y : c.py,
      f: fn,
    });
  }
  sim.links = links;
  for (const d of ds) {
    for (const o of d.opt) {
      const mag = Math.hypot(o.fx, o.fy);
      sum += mag;
      count++;
      if (mag > peak) peak = mag;
    }
  }
  sim.contacts = count;
  sim.meanForce = count ? sum / count : 0;
  sim.peakForce = peak;
}

export function stepForceChains(sim: FcSim, dt: number, reduced = false) {
  const span = clamp(dt, 0, 0.05);
  if (span <= 0) return;
  const steps = clamp(Math.round(span / H), 1, 8);
  const h = span / steps;
  let cts: Ct[] = [];
  for (let k = 0; k < steps; k++) cts = substep(sim, h);
  sim.time += span;
  updateOptics(sim, cts, h, reduced ? 1 : 0.4);
}

export function forceChainsTouch(sim: FcSim, x: number, y: number): boolean {
  sim.pointer = { x, y };
  if (Math.abs(x - sim.jaw) < 24 && y > TOP && y < FLOOR) {
    sim.jawHeld = true;
    sim.jawTarget = clamp(x, sim.restJaw - 34, RIGHT);
    sim.dirty = true;
    return true;
  }
  for (let i = sim.discs.length - 1; i >= 0; i--) {
    const d = sim.discs[i];
    const dx = x - d.x;
    const dy = y - d.y;
    const reach = d.r + 7;
    if (dx * dx + dy * dy <= reach * reach) {
      sim.grab = i;
      sim.grabDX = d.x - x;
      sim.grabDY = d.y - y;
      sim.dirty = true;
      return true;
    }
  }
  return false;
}

export function forceChainsMove(sim: FcSim, x: number, y: number) {
  sim.pointer = { x, y };
  if (sim.jawHeld) sim.jawTarget = clamp(x, sim.restJaw - 34, RIGHT);
  sim.dirty = true;
}

export function forceChainsRelease(sim: FcSim) {
  sim.grab = -1;
  sim.jawHeld = false;
  sim.pointer = null;
  sim.dirty = true;
}

export function forceChainsPress(sim: FcSim, on: boolean) {
  sim.pressed = on;
  sim.jawTarget = on ? Math.max(LEFT + 150, sim.restJaw - 28) : sim.restJaw;
  sim.dirty = true;
}

export function forceChainsSetPolarizer(sim: FcSim, polarizer: FcPolarizer) {
  sim.options.polarizer = polarizer;
  sim.dirty = true;
}

export function forceChainsSetOptions(sim: FcSim, options: Partial<FcOptions>) {
  sim.options = { ...sim.options, ...options };
  sim.dirty = true;
}

export function forceChainsReset(sim: FcSim, seed = sim.seed) {
  sim.seed = seed;
  sim.discs = [];
  sim.grab = -1;
  sim.jaw = RIGHT;
  sim.jawTarget = RIGHT;
  sim.pressed = false;
  sim.jawHeld = false;
  sim.pointer = null;
  sim.time = 0;
  sim.raster = null;
  sim.dirty = true;
  layout(sim, 132);
  charge(sim);
}

/* ---- optics ------------------------------------------------------------ */

const MAXD = 2400;

/**
 * White-light fringe colour. A crossed circular polariscope extinguishes each
 * wavelength by sin^2(pi d / lambda), so integrating that over the visible
 * spectrum gives the tint sequence real photoelastic fringes show: black at
 * zero, then grey, white, yellow, red, violet, blue, green as the retardation
 * climbs. Precomputed once into a lookup table.
 */
const FRINGE_LUT = (() => {
  const lut = new Float32Array((MAXD + 2) * 3);
  const raw = new Float32Array((MAXD + 2) * 3);
  const lam: number[] = [];
  const cr: number[] = [];
  const cg: number[] = [];
  const cb: number[] = [];
  for (let w = 400; w <= 700; w += 5) {
    let r = 0;
    let g = 0;
    let b = 0;
    if (w < 440) {
      r = -(w - 440) / 60;
      b = 1;
    } else if (w < 490) {
      g = (w - 440) / 50;
      b = 1;
    } else if (w < 510) {
      g = 1;
      b = -(w - 510) / 20;
    } else if (w < 580) {
      r = (w - 510) / 70;
      g = 1;
    } else if (w < 645) {
      r = 1;
      g = -(w - 645) / 65;
    } else {
      r = 1;
    }
    let f = 1;
    if (w > 700) f = 0.3 + (0.7 * (780 - w)) / 80;
    else if (w < 420) f = 0.3 + (0.7 * (w - 380)) / 40;
    lam.push(w);
    cr.push(r * f);
    cg.push(g * f);
    cb.push(b * f);
  }
  let mr = 0;
  let mg = 0;
  let mb = 0;
  for (let i = 0; i <= MAXD + 1; i++) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let k = 0; k < lam.length; k++) {
      const sn = Math.sin((Math.PI * i) / lam[k]);
      const v = sn * sn;
      sr += cr[k] * v;
      sg += cg[k] * v;
      sb += cb[k] * v;
    }
    raw[i * 3] = sr;
    raw[i * 3 + 1] = sg;
    raw[i * 3 + 2] = sb;
    if (sr > mr) mr = sr;
    if (sg > mg) mg = sg;
    if (sb > mb) mb = sb;
  }
  for (let i = 0; i <= MAXD + 1; i++) {
    lut[i * 3] = raw[i * 3] / mr;
    lut[i * 3 + 1] = raw[i * 3 + 1] / mg;
    lut[i * 3 + 2] = raw[i * 3 + 2] / mb;
  }
  return lut;
})();

const GAMMA = new Uint8Array(256);
for (let i = 0; i < 256; i++) GAMMA[i] = Math.round(Math.pow(i / 255, 1.3) * 255);

/** Fringe colour for a retardation in nanometres, crossed white-light polariscope. */
export function fcFringeColor(delta: number): [number, number, number] {
  const d = clamp(delta, 0, MAXD);
  const i0 = d | 0;
  const f = d - i0;
  const o = i0 * 3;
  return [
    FRINGE_LUT[o] * (1 - f) + FRINGE_LUT[o + 3] * f,
    FRINGE_LUT[o + 1] * (1 - f) + FRINGE_LUT[o + 4] * f,
    FRINGE_LUT[o + 2] * (1 - f) + FRINGE_LUT[o + 5] * f,
  ];
}

export function forceChainsRaster(sim: FcSim, scale = 1): FcRaster {
  const w = Math.max(32, Math.round(FC_W * scale));
  const h = Math.max(44, Math.round(FC_H * scale));
  const cached = sim.raster;
  if (cached && cached.scale === scale && cached.w === w && cached.h === h && !sim.dirty) return cached;

  const data = new Uint8ClampedArray(w * h * 4);
  const ds = sim.discs;
  const cell = 18;
  const cols = Math.ceil(FC_W / cell) + 1;
  const rows = Math.ceil(FC_H / cell) + 1;
  const buckets: number[][] = new Array(cols * rows);
  for (let i = 0; i < buckets.length; i++) buckets[i] = [];
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i];
    const x0 = clamp(Math.floor((d.x - d.r) / cell), 0, cols - 1);
    const x1 = clamp(Math.floor((d.x + d.r) / cell), 0, cols - 1);
    const y0 = clamp(Math.floor((d.y - d.r) / cell), 0, rows - 1);
    const y1 = clamp(Math.floor((d.y + d.r) / cell), 0, rows - 1);
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) buckets[gy * cols + gx].push(i);
  }

  const n = ds.length;
  const start = new Int32Array(n + 1);
  let total = 0;
  for (let i = 0; i < n; i++) total += ds[i].opt.length;
  const cX = new Float32Array(total);
  const cY = new Float32Array(total);
  const cFx = new Float32Array(total);
  const cFy = new Float32Array(total);
  let fill = 0;
  for (let i = 0; i < n; i++) {
    start[i] = fill;
    const list = ds[i].opt;
    for (let q = 0; q < list.length; q++) {
      cX[fill] = list[q].x;
      cY[fill] = list[q].y;
      cFx[fill] = list[q].fx;
      cFy[fill] = list[q].fy;
      fill++;
    }
  }
  start[n] = fill;

  const gain = sim.options.gain * Math.sqrt(260000 / Math.max(90000, sim.meanForce));
  const linear = sim.options.polarizer === "linear";
  const ana = sim.options.analyzer;
  const k2 = -2 / Math.PI;
  const inv = 1 / scale;
  const lut = FRINGE_LUT;

  const ord = new Float32Array(w * h);
  const isoc = new Float32Array(w * h);
  const msk = new Uint8Array(w * h);

  for (let py = 0; py < h; py++) {
    const wy = (py + 0.5) * inv;
    const gy = clamp(Math.floor(wy / cell), 0, rows - 1);
    for (let px = 0; px < w; px++) {
      const wx = (px + 0.5) * inv;
      const list = buckets[gy * cols + clamp(Math.floor(wx / cell), 0, cols - 1)];
      let hit = -1;
      for (let k = 0; k < list.length; k++) {
        const d = ds[list[k]];
        const dx = wx - d.x;
        const dy = wy - d.y;
        const rr = d.r - 0.5;
        if (dx * dx + dy * dy <= rr * rr) {
          hit = list[k];
          break;
        }
      }
      if (hit < 0) continue;
      const q0 = start[hit];
      const q1 = start[hit + 1];
      if (q0 === q1) continue;
      let sxx = 0;
      let syy = 0;
      let sxy = 0;
      for (let q = q0; q < q1; q++) {
        const dx = wx - cX[q];
        const dy = wy - cY[q];
        let d2 = dx * dx + dy * dy;
        if (d2 < 2.56) d2 = 2.56;
        const rinv = 1 / Math.sqrt(d2);
        const ux = dx * rinv;
        const uy = dy * rinv;
        const kk = k2 * (cFx[q] * ux + cFy[q] * uy) * rinv;
        sxx += kk * ux * ux;
        syy += kk * uy * uy;
        sxy += kk * ux * uy;
      }
      const dxx = sxx - syy;
      const dsig = Math.sqrt(dxx * dxx + 4 * sxy * sxy);
      const idx = py * w + px;
      ord[idx] = dsig * gain;
      msk[idx] = 1;
      if (linear) {
        const phi = 0.5 * Math.atan2(2 * sxy, dxx);
        const s = Math.sin(2 * (phi - ana));
        isoc[idx] = s * s;
      }
    }
  }

  // The field is singular at a contact, so at pixel scale the orders there alias
  // into confetti. Average the retardation over the patch the camera would
  // resolve: the bands come out smooth and the loaded path stays a thread.
  const sm = new Float32Array(w * h);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i = py * w + px;
      if (!msk[i]) continue;
      let sum = 0;
      let cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const y = py + dy;
        if (y < 0 || y >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const x = px + dx;
          if (x < 0 || x >= w) continue;
          const j = y * w + x;
          if (!msk[j]) continue;
          sum += ord[j];
          cnt++;
        }
      }
      sm[i] = cnt ? sum / cnt : ord[i];
    }
  }

  for (let i = 0; i < w * h; i++) {
    if (!msk[i]) continue;
    const order = sm[i];
    const delta = order > MAXD ? MAXD : order;
    const i0 = delta | 0;
    const f = delta - i0;
    const lo = i0 * 3;
    let r = lut[lo] * (1 - f) + lut[lo + 3] * f;
    let g = lut[lo + 1] * (1 - f) + lut[lo + 4] * f;
    let b = lut[lo + 2] * (1 - f) + lut[lo + 5] * f;
    if (linear) {
      const m = isoc[i];
      r *= m;
      g *= m;
      b *= m;
    }
    const o = i * 4;
    data[o] = GAMMA[(r * 255) | 0] * 0.56;
    data[o + 1] = GAMMA[(g * 255) | 0] * 0.56;
    data[o + 2] = GAMMA[(b * 255) | 0] * 0.56;
    data[o + 3] = 255;
  }

  // Load paths through the contact network: each link runs from a disc centre
  // through the contact point it carries to the next disc centre, weighted by
  // the normal force there. The fringes sit on these paths, so drawing the paths
  // turns a row of separate stars into one continuous chain.
  const links = sim.links;
  if (links.length) {
    // Reference force is the 60th percentile of the contacts, so the whole pile
    // shows its load paths and the few chains carrying most of it still stand out.
    const fs = links.map((l) => l.f).sort((a, b) => a - b);
    const fref = Math.max(1, fs[Math.floor(fs.length * 0.8)]);
    const s2 = 1 / (2 * 3.0 * 3.0);
    const pad = Math.ceil(4.2 * scale) + 1;
    for (let i = 0; i < links.length; i++) {
      const L = links[i];
      const t = L.f / fref;
      const u = clamp((t - 0.7) / 1.0, 0, 1);
      const amp = 0.06 + 0.72 * (u * u * (3 - 2 * u));
      if (amp < 0.04) continue;
      const wCore = 0.72 + 0.5 * u;
      const s1 = 1 / (2 * wCore * wCore);
      const ax = L.ax * scale;
      const ay = L.ay * scale;
      const bx = L.bx * scale;
      const by = L.by * scale;
      const vx = bx - ax;
      const vy = by - ay;
      const vv = vx * vx + vy * vy;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - pad));
      const x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + pad));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - pad));
      const y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + pad));
      const inv2 = 1 / (scale * scale);
      for (let y = y0; y <= y1; y++) {
        const qy = y + 0.5 - ay;
        for (let x = x0; x <= x1; x++) {
          const qx = x + 0.5 - ax;
          let u = vv > 0 ? (qx * vx + qy * vy) / vv : 0;
          if (u < 0) u = 0;
          else if (u > 1) u = 1;
          const dx = qx - vx * u;
          const dy = qy - vy * u;
          const d2 = (dx * dx + dy * dy) * inv2;
          const g1 = Math.exp(-d2 * s1);
          const g2 = Math.exp(-d2 * s2);
          if (g2 < 0.02 && g1 < 0.02) continue;
          const o = (y * w + x) * 4;
          const core = amp * g1;
          const halo = amp * 0.5 * g2;
          data[o] += core * 255 + halo * 116;
          data[o + 1] += core * 250 + halo * 168;
          data[o + 2] += core * 236 + halo * 255;
          data[o + 3] = 255;
        }
      }
    }
  }

  // The discs nearly touch, so the field at a contact bridges the thin gap
  // between them: stamp the contact singularity with the force it carries so a
  // chain runs on from disc to disc instead of stopping at every rim.
  const pts = sim.contactPts;
  if (pts.length) {
    let fmax = 1;
    for (let i = 0; i < pts.length; i++) if (pts[i].f > fmax) fmax = pts[i].f;
    const ref = fmax * 0.5;
    const sig2 = 1 / (2 * 1.7 * 1.7);
    const rad = Math.max(2, Math.ceil(5 * scale));
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const t = p.f > ref ? 1 : p.f / ref;
      const a = t * t * (3 - 2 * t) * 0.8;
      if (a < 0.04) continue;
      const cx = p.x * scale;
      const cy = p.y * scale;
      const x0 = Math.max(0, Math.floor(cx - rad));
      const x1 = Math.min(w - 1, Math.ceil(cx + rad));
      const y0 = Math.max(0, Math.floor(cy - rad));
      const y1 = Math.min(h - 1, Math.ceil(cy + rad));
      for (let y = y0; y <= y1; y++) {
        const dy = (y + 0.5 - cy) / scale;
        for (let x = x0; x <= x1; x++) {
          const dx = (x + 0.5 - cx) / scale;
          const g2 = Math.exp(-(dx * dx + dy * dy) * sig2);
          if (g2 < 0.03) continue;
          const o = (y * w + x) * 4;
          const v = a * g2;
          data[o] += v * 240;
          data[o + 1] += v * 232;
          data[o + 2] += v * 210;
          data[o + 3] = 255;
        }
      }
    }
  }
  sim.raster = { w, h, data, scale, version: (cached ? cached.version : 0) + 1 };
  sim.dirty = false;
  return sim.raster;
}

/* ---- scene ------------------------------------------------------------- */

export type FcMark = {
  color?: string;
  alpha?: number;
  rect?: [number, number, number, number, number];
  circ?: [number, number, number];
  path?: string;
  stroke?: number;
  cap?: "round";
  /** Drawn above the fringe field rather than under it. */
  over?: boolean;
  grad?: { radial?: boolean; x0: number; y0: number; radius?: number; x1?: number; y1?: number; stops: [number, string][] };
};

export type FcScene = { marks: FcMark[]; raster: FcRaster };

export function forceChainsScene(sim: FcSim, scale = 1): FcScene {
  const marks: FcMark[] = [];
  marks.push({ rect: [0, 0, FC_W, FC_H, 0], grad: { radial: true, x0: FC_W / 2, y0: FC_H / 2, radius: FC_H * 0.72, stops: [[0, "#141a24"], [1, "#080a0f"]] } });
  marks.push({ rect: [FC_PLATE.x, FC_PLATE.y, FC_PLATE.w, FC_PLATE.h, 10], grad: { radial: true, x0: FC_W / 2, y0: FC_H * 0.42, radius: FC_H * 0.7, stops: [[0, "#1a2130"], [1, "#0c1017"]] } });
  marks.push({ rect: [FC_PLATE.x, FC_PLATE.y, FC_PLATE.w, FC_PLATE.h, 10], stroke: 1, color: "#2b3446", alpha: 0.9 });

  for (const d of sim.discs) {
    marks.push({
      circ: [d.x, d.y, d.r],
      grad: { radial: true, x0: d.x - d.r * 0.3, y0: d.y - d.r * 0.35, radius: d.r * 1.5, stops: [[0, "#2a3346"], [0.65, "#1b2231"], [1, "#12171f"]] },
    });
    marks.push({ circ: [d.x, d.y, d.r], stroke: 0.9, color: "#8fa4c8", alpha: 0.18 });
    marks.push({
      path: `M ${(d.x - d.r * 0.62).toFixed(1)} ${(d.y - d.r * 0.62).toFixed(1)} A ${(d.r * 0.88).toFixed(1)} ${(d.r * 0.88).toFixed(1)} 0 0 1 ${(d.x - d.r * 0.1).toFixed(1)} ${(d.y - d.r * 0.9).toFixed(1)}`,
      stroke: 1.6,
      cap: "round",
      color: "#dfe8ff",
      alpha: 0.1,
    });
  }

  marks.push({ rect: [FC_PLATE.x - 9, FC_PLATE.y - 9, 9, FC_PLATE.h + 18, 2], grad: { radial: false, x0: FC_PLATE.x - 9, y0: 0, x1: FC_PLATE.x, y1: 0, stops: [[0, "#39445c"], [1, "#1b2230"]] } });
  marks.push({ rect: [FC_PLATE.x - 9, FC_PLATE.y - 9, FC_PLATE.w + 18, 9, 2], grad: { radial: false, x0: 0, y0: FC_PLATE.y - 9, x1: 0, y1: FC_PLATE.y, stops: [[0, "#3a465e"], [1, "#1b2230"]] } });
  marks.push({ rect: [FC_PLATE.x - 9, FLOOR, FC_PLATE.w + 18, 9, 2], grad: { radial: false, x0: 0, y0: FLOOR, x1: 0, y1: FLOOR + 9, stops: [[0, "#1b2230"], [1, "#39445c"]] } });
  const jx = sim.jaw;
  marks.push({ rect: [jx, FC_PLATE.y - 9, 10, FC_PLATE.h + 18, 2], grad: { radial: false, x0: jx, y0: 0, x1: jx + 10, y1: 0, stops: [[0, "#c8d2e6"], [0.45, "#8d99b3"], [1, "#39445c"]] } });
  marks.push({ rect: [jx, FC_PLATE.y - 9, 1.4, FC_PLATE.h + 18, 1], color: "#eef3ff", alpha: 0.5 });
  for (let k = 0; k < 14; k++) {
    const y = FC_PLATE.y + 10 + k * 29;
    marks.push({ rect: [jx + 4.5, y, 4, 16, 1.5], color: "#2c3648", alpha: 0.55 });
  }
  marks.push({ over: true, rect: [0, 0, FC_W, FC_H, 0], grad: { radial: true, x0: FC_W / 2, y0: FC_H / 2, radius: FC_H * 0.62, stops: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0.55)"]] } });
  return { marks, raster: forceChainsRaster(sim, scale) };
}

export function forceChainsStats(sim: FcSim) {
  let maxOverlap = 0;
  for (let i = 0; i < sim.discs.length; i++) {
    const a = sim.discs[i];
    for (let j = i + 1; j < sim.discs.length; j++) {
      const b = sim.discs[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const pen = a.r + b.r - Math.hypot(dx, dy);
      if (pen > maxOverlap) maxOverlap = pen;
    }
  }
  let minX = Infinity;
  let maxX = -Infinity;
  for (const d of sim.discs) {
    if (d.x < minX) minX = d.x;
    if (d.x > maxX) maxX = d.x;
  }
  return {
    discs: sim.discs.length,
    contacts: sim.contacts,
    jawForce: sim.jawForce,
    meanForce: sim.meanForce,
    peakForce: sim.peakForce,
    jaw: sim.jaw,
    width: maxX - minX,
    maxOverlap,
    time: sim.time,
  };
}
