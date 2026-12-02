// Lava lamp: wax blobs rise when hot, cool near the top and sink back into a pool on the heater.
// The solver is plain TypeScript. It feeds the native Skia renderer and the web preview the
// same drawing list, so both look the same. The wax surface is an iso-contour of a metaball field.
export const LL_W = 320;
export const LL_H = 560;
export const CX = LL_W / 2;
export const TOP = 86;
export const FLOOR = 470;
export const MAX_BLOBS = 9;
const STEP = 1 / 120;
const CELL = 5;
const NX = Math.ceil(LL_W / CELL) + 1;
const NY = Math.ceil(LL_H / CELL) + 1;
const SUPPORT = 2.0; // kernel reach in blob radii
const THR = 0.42; // field value where an isolated blob has exactly its radius: (1 - 1/4)^3
const TAU = Math.PI * 2;
const G = 92; // px/s^2 per unit of buoyancy
const MIN_EMIT = 3200;

export type Blob = { id: number; x: number; y: number; vx: number; vy: number; r: number; T: number; st: number; vst: number; ph: number; grp: number; lock: number; kick: number };
export type Lamp = {
  t: number; acc: number; rng: number; nextId: number;
  blobs: Blob[]; pool: number; poolT: number; heat: number; events: string[];
  touch: { x: number; y: number } | null; emitIn: number;
};
export type LlGrad = { radial?: boolean; radius?: number; x0: number; y0: number; x1: number; y1: number; stops: [number, string][] };
export type LlMark = { path?: string; rect?: [number, number, number, number, number]; circ?: [number, number, number]; color?: string; grad?: LlGrad; alpha?: number; stroke?: number; cap?: 'round' | 'butt'; clip?: number[]; evenodd?: boolean };
export type LlScene = { marks: LlMark[]; clips: string[] };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

/** Half width of the glass at height y: narrow at the neck, wide at the base. */
export function halfWidth(y: number) {
  const u = clamp((y - TOP) / (FLOOR - TOP), 0, 1);
  return 56 + 52 * Math.pow(u, 0.8);
}

function rand(s: Lamp) { // mulberry32
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const area = (r: number) => Math.PI * r * r;
const radiusOf = (a: number) => Math.sqrt(a / Math.PI);

function newBlob(s: Lamp, x: number, y: number, r: number, T: number): Blob {
  return { id: s.nextId++, x, y, vx: 0, vy: 0, r, T, st: 0, vst: 0, ph: rand(s) * TAU, grp: 0, lock: 0, kick: 0 };
}

export function createLl(seed = 7): Lamp {
  const s: Lamp = { t: 0, acc: 0, rng: seed, nextId: 1, blobs: [], pool: 9800, poolT: 0.55, heat: 0.6, events: [], touch: null, emitIn: 0 };
  const a = newBlob(s, CX - 18, 300, 27, 0.78); a.vy = -6;
  const b = newBlob(s, CX + 30, 212, 19, 0.6); b.vy = -3;
  const c = newBlob(s, CX - 40, 152, 15, 0.4); c.vy = 5;
  s.blobs.push(a, b, c);
  return s;
}

export function llSetHeat(s: Lamp, v: number) { s.heat = clamp(v, 0, 1); }
export function takeEvents(s: Lamp) { const e = s.events; s.events = []; return e; }
export function poolTop(s: Lamp) { return FLOOR - s.pool / (2 * halfWidth(FLOOR - 20)) - 3; }

function emit(s: Lamp) {
  if (s.blobs.length >= MAX_BLOBS || s.pool < MIN_EMIT + 2600) return false;
  const a = clamp(s.pool * (0.17 + 0.16 * rand(s)), 1100, 3300);
  const r = radiusOf(a);
  const hw = halfWidth(FLOOR - 30) - r - 14;
  const x = CX + (rand(s) * 2 - 1) * hw * 0.8;
  const b = newBlob(s, x, poolTop(s) - r * 0.2, r, 1);
  b.vy = -4; s.pool -= a; s.poolT = 0.15; s.blobs.push(b);
  return true;
}

function mergePair(s: Lamp, i: number, j: number) {
  const a = s.blobs[i], b = s.blobs[j];
  const A = area(a.r), B = area(b.r), S = A + B;
  const m = newBlob(s, (a.x * A + b.x * B) / S, (a.y * A + b.y * B) / S, radiusOf(S), (a.T * A + b.T * B) / S);
  m.vx = (a.vx * A + b.vx * B) / S; m.vy = (a.vy * A + b.vy * B) / S;
  m.st = (a.st * A + b.st * B) / S; m.vst = (a.vst * A + b.vst * B) / S + 2.2; m.ph = a.ph;
  s.blobs.splice(j, 1); s.blobs.splice(i, 1, m);
  s.events.push('merge');
}

function splitBlob(s: Lamp, i: number) {
  const b = s.blobs[i], A = area(b.r);
  const fa = 0.56 + 0.08 * rand(s), up = A * fa, dn = A - up;
  const ru = radiusOf(up), rd = radiusOf(dn);
  const sep = 0.7 * (ru + rd) * 0.9;
  const grp = s.nextId + 1000;
  const u = newBlob(s, b.x + (rand(s) - 0.5) * 3, b.y - sep * 0.45, ru, Math.min(1, b.T + 0.05));
  const d = newBlob(s, b.x, b.y + sep * 0.55, rd, b.T * 0.6);
  u.vy = b.vy - 9; d.vy = b.vy + 8; u.vx = b.vx; d.vx = b.vx + (rand(s) - 0.5) * 3;
  u.grp = d.grp = grp; u.lock = d.lock = s.t + 2.6;
  u.kick = d.kick = 1;
  s.blobs.splice(i, 1, u, d);
  s.events.push('split');
}

function step(s: Lamp, dt: number) {
  s.t += dt;
  const heat = s.heat, bl = s.blobs;
  // pool warms on the heater and sheds a blob when it is hot enough
  s.poolT = clamp(s.poolT + dt * (0.02 + 0.075 * heat), 0, 1.2);
  if (s.touch && s.touch.y > poolTop(s) - 30 && s.touch.y < FLOOR + 20) s.poolT += dt * 0.35;
  s.emitIn -= dt;
  if (s.poolT >= 1 && s.emitIn <= 0) { if (emit(s)) s.emitIn = 4; }
  const floorZone = FLOOR - 26;
  for (const b of bl) {
    const u = clamp((b.y - TOP) / (FLOOR - TOP), 0, 1);
    const amb = 0.62 * u;
    const k = 0.035 + 0.4 / b.r;
    b.T += (amb - b.T) * k * dt;
    if (b.y + b.r > floorZone) b.T += (0.3 + 0.7 * heat) * dt;
    if (u < 0.3) b.T -= 0.16 * dt * (0.3 - u) / 0.3;
    // a touch warms nearby wax
    if (s.touch) {
      const d = Math.hypot(b.x - s.touch.x, b.y - s.touch.y), reach = 60 + b.r;
      if (d < reach) {
        const w = 1 - d / reach;
        b.T += 0.9 * w * dt;
        b.vx += (s.touch.x - b.x) * 1.6 * w * dt;
        b.vy += (s.touch.y - b.y) * 1.6 * w * dt;
      }
    }
    b.T = clamp(b.T, 0, 1);
    const buoy = b.T - 0.46;
    const drag = 0.9 + 14 / b.r;
    b.vy += (-(buoy < 0 ? buoy * 1.7 : buoy) * G - drag * b.vy) * dt;
    const sway = Math.sin(s.t * 0.31 + b.ph) * 9 + Math.sin(s.t * 0.83 + b.ph * 2) * 4;
    b.vx += (sway - drag * 1.3 * b.vx) * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    // stretch follows speed, spring-damped so it wobbles
    const target = clamp(Math.abs(b.vy) / 70, 0, 0.3);
    const accel = (target - b.st) * 60 - b.vst * 5.5;
    b.vst += accel * dt; b.st += b.vst * dt; b.st = clamp(b.st, -0.12, 0.4);
    b.kick = Math.max(0, b.kick - dt * 0.5);
    // glass walls and ceiling
    const hw = halfWidth(b.y) - b.r * 0.96 - 3;
    if (b.x < CX - hw) { b.x = CX - hw; if (b.vx < 0) b.vx *= -0.2; }
    if (b.x > CX + hw) { b.x = CX + hw; if (b.vx > 0) b.vx *= -0.2; }
    const ceil = TOP + b.r * 0.95 + 6;
    if (b.y < ceil) { b.y = ceil; if (b.vy < 0) b.vy *= -0.1; b.T -= 0.25 * dt; }
  }
  // blobs pull toward each other a little and merge when their centres meet
  for (let i = 0; i < bl.length; i++) {
    for (let j = i + 1; j < bl.length; j++) {
      const a = bl[i], b = bl[j];
      const locked = a.grp && a.grp === b.grp && s.t < a.lock;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, R = a.r + b.r;
      if (!locked && d < R * 0.58) {
        if (Math.hypot(a.r, b.r) < 41) { mergePair(s, i, j); i = bl.length; break; }
        const push = (R * 0.58 - d) * 6 * dt; a.x -= (dx / d) * push; a.y -= (dy / d) * push; b.x += (dx / d) * push; b.y += (dy / d) * push;
      }
      if (!locked && d < R * 1.5) {
        const f = (1 - d / (R * 1.5)) * 4;
        const ma = area(a.r), mb = area(b.r);
        a.vx += (dx / d) * f * (mb / (ma + mb)) * dt; a.vy += (dy / d) * f * (mb / (ma + mb)) * dt;
        b.vx -= (dx / d) * f * (ma / (ma + mb)) * dt; b.vy -= (dy / d) * f * (ma / (ma + mb)) * dt;
      }
    }
  }
  // a big blob that has cooled a little on the way up pinches in two
  for (let i = 0; i < bl.length; i++) {
    const b = bl[i];
    const u = (b.y - TOP) / (FLOOR - TOP);
    const big = b.r > 33, mid = b.r > 23 && b.vy < -3 && u < 0.68 && u > 0.2 && b.T < 0.7;
    if ((big || mid) && bl.length < MAX_BLOBS && s.t > b.lock && rand(s) < dt * (big ? 1.2 : 0.3)) { splitBlob(s, i); break; }
  }
  // cooled blobs that reach the pool sink into it
  const pt = poolTop(s);
  for (let i = bl.length - 1; i >= 0; i--) {
    const b = bl[i];
    if (b.y + b.r * 0.55 >= pt && b.T < 0.62 && b.vy >= -1.5) { s.pool += area(b.r); bl.splice(i, 1); s.poolT = Math.max(0, s.poolT - 0.15); s.events.push('settle'); }
    else if (b.y + b.r > FLOOR - 4) { b.y = FLOOR - 4 - b.r; if (b.vy > 0) b.vy *= -0.1; }
  }
  if (!bl.length && s.pool > MIN_EMIT) { s.poolT = Math.max(s.poolT, 1); s.emitIn = Math.min(s.emitIn, 0); }
}

export function stepLl(s: Lamp, dt: number, reduce = false) {
  s.acc += reduce ? dt * 0.4 : dt;
  let n = 0;
  while (s.acc >= STEP && n < 20) { step(s, STEP); s.acc -= STEP; n++; }
  if (n === 20) s.acc = 0;
}

export function llTouch(s: Lamp, x: number, y: number) {
  s.touch = { x, y };
  let hit = false;
  for (const b of s.blobs) if (Math.hypot(b.x - x, b.y - y) < b.r + 14) { b.T = Math.min(1, b.T + 0.5); b.vst += 1.4; hit = true; }
  return hit ? 'warm' : 'heat';
}
export function llMove(s: Lamp, x: number, y: number) { if (s.touch) s.touch = { x, y }; }
export function llRelease(s: Lamp) { s.touch = null; }
/** Stir: a gentle shove and a little heat so the lamp wakes up. */
export function llStir(s: Lamp) {
  for (const b of s.blobs) { b.vx += (rand(s) - 0.5) * 30; b.vy -= 8 + rand(s) * 12; b.T = Math.min(1, b.T + 0.25); b.vst += 1.5; }
  s.poolT = Math.min(1.2, s.poolT + 0.4); s.emitIn = Math.min(s.emitIn, 0.4);
}

type Fb = { x: number; y: number; r: number; sx: number; sy: number; T: number };
export function fieldBlobs(s: Lamp): Fb[] {
  const out: Fb[] = [];
  for (const b of s.blobs) {
    const st = clamp(b.st, -0.12, 0.4);
    const sy = 1 + st, sx = 1 / Math.sqrt(sy);
    out.push({ x: b.x, y: b.y, r: b.r, sx, sy, T: b.T });
  }
  // the pool is a row of overlapping wax lumps lying on the heater
  const hwf = halfWidth(FLOOR - 16), n = 7;
  const h = s.pool / (2 * hwf);
  const rp = Math.max(10, h * 0.72);
  for (let k = 0; k < n; k++) {
    const x = CX - hwf + 4 + (k + 0.5) * ((2 * hwf - 8) / n);
    const wave = Math.sin(s.t * 0.7 + k * 1.7) * 1.8 + Math.sin(s.t * 1.3 + k * 0.9) * 0.8;
    out.push({ x, y: FLOOR - h + rp * 0.95 + wave, r: rp, sx: 1.25, sy: 0.9, T: s.poolT });
  }
  return out;
}

export function buildField(fb: Fb[]) {
  const f = new Float32Array(NX * NY);
  for (const b of fb) {
    const Rx = b.r * SUPPORT * b.sx, Ry = b.r * SUPPORT * b.sy;
    const i0 = Math.max(0, Math.floor((b.x - Rx) / CELL)), i1 = Math.min(NX - 1, Math.ceil((b.x + Rx) / CELL));
    const j0 = Math.max(0, Math.floor((b.y - Ry) / CELL)), j1 = Math.min(NY - 1, Math.ceil((b.y + Ry) / CELL));
    const R2 = b.r * SUPPORT * b.r * SUPPORT;
    for (let j = j0; j <= j1; j++) {
      const dy = (j * CELL - b.y) / b.sy;
      for (let i = i0; i <= i1; i++) {
        const dx = (i * CELL - b.x) / b.sx;
        const q = 1 - (dx * dx + dy * dy) / R2;
        if (q > 0) f[j * NX + i] += q * q * q;
      }
    }
  }
  // keep the border empty so every contour closes
  for (let i = 0; i < NX; i++) { f[i] = 0; f[(NY - 1) * NX + i] = 0; }
  for (let j = 0; j < NY; j++) { f[j * NX] = 0; f[j * NX + NX - 1] = 0; }
  return f;
}

// segment tables per marching-squares case; edges: 0 top, 1 right, 2 bottom, 3 left
const CASES: number[][][] = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [], [[0, 2]], [[3, 2]], [[2, 3]], [[0, 2]], [], [[1, 2]], [[1, 3]], [[0, 1]], [[3, 0]], []];

/** Iso-contour of the field as closed, smoothed SVG loops. */
export function contourPath(f: Float32Array, thr: number) {
  const pts = new Map<number, [number, number]>();
  const adj = new Map<number, number[]>();
  const edge = (k: number, i: number, j: number): number => {
    // top: H(i,j), bottom: H(i,j+1), left: V(i,j), right: V(i+1,j)
    const id = k === 0 ? 2 * (j * NX + i) : k === 2 ? 2 * ((j + 1) * NX + i) : k === 3 ? 2 * (j * NX + i) + 1 : 2 * (j * NX + i + 1) + 1;
    if (!pts.has(id)) {
      if (k === 0 || k === 2) {
        const jj = k === 0 ? j : j + 1, a = f[jj * NX + i], b = f[jj * NX + i + 1];
        const t = (thr - a) / (b - a || 1e-9);
        pts.set(id, [(i + t) * CELL, jj * CELL]);
      } else {
        const ii = k === 3 ? i : i + 1, a = f[j * NX + ii], b = f[(j + 1) * NX + ii];
        const t = (thr - a) / (b - a || 1e-9);
        pts.set(id, [ii * CELL, (j + t) * CELL]);
      }
    }
    return id;
  };
  const link = (a: number, b: number) => {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  };
  for (let j = 0; j < NY - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const a = f[j * NX + i], b = f[j * NX + i + 1], c = f[(j + 1) * NX + i + 1], d = f[(j + 1) * NX + i];
      const idx = (a >= thr ? 1 : 0) | (b >= thr ? 2 : 0) | (c >= thr ? 4 : 0) | (d >= thr ? 8 : 0);
      if (idx === 0 || idx === 15) continue;
      let segs = CASES[idx];
      if (idx === 5 || idx === 10) {
        const centre = (a + b + c + d) / 4 >= thr;
        if (idx === 5) segs = centre ? [[0, 1], [3, 2]] : [[3, 0], [1, 2]];
        else segs = centre ? [[3, 0], [1, 2]] : [[0, 1], [3, 2]];
      }
      for (const [e1, e2] of segs) link(edge(e1, i, j), edge(e2, i, j));
    }
  }
  const seen = new Set<number>();
  let out = '';
  for (const start of Array.from(adj.keys())) {
    if (seen.has(start)) continue;
    const loop: number[] = [];
    let prev = -1, cur = start, guard = 0;
    while (guard++ < 5000) {
      seen.add(cur); loop.push(cur);
      const nb = adj.get(cur)!;
      const pick = nb.length > 1 && nb[0] === prev ? nb[1] : nb[0];
      prev = cur; cur = pick;
      if (cur === start) break;
    }
    if (loop.length < 3) continue;
    const p = loop.map(id => pts.get(id)!);
    const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m0 = mid(p[p.length - 1], p[0]);
    out += `M${f2(m0[0])} ${f2(m0[1])}`;
    for (let k = 0; k < p.length; k++) {
      const m = mid(p[k], p[(k + 1) % p.length]);
      out += `Q${f2(p[k][0])} ${f2(p[k][1])} ${f2(m[0])} ${f2(m[1])}`;
    }
    out += 'Z';
  }
  return out;
}

function glassPath(inset = 0) {
  let d = '';
  const ys: number[] = [];
  for (let y = TOP; y <= FLOOR; y += 8) ys.push(y);
  if (ys[ys.length - 1] !== FLOOR) ys.push(FLOOR);
  const L = (y: number) => CX - halfWidth(y) + inset, R = (y: number) => CX + halfWidth(y) - inset;
  d += `M${f2(L(TOP))} ${TOP + 6}Q${f2(L(TOP))} ${TOP} ${f2(L(TOP) + 8)} ${TOP}L${f2(R(TOP) - 8)} ${TOP}Q${f2(R(TOP))} ${TOP} ${f2(R(TOP))} ${TOP + 6}`;
  for (const y of ys) if (y > TOP) d += `L${f2(R(y))} ${y}`;
  d += `Q${f2(R(FLOOR))} ${FLOOR + 16} ${f2(R(FLOOR) - 18)} ${FLOOR + 16}L${f2(L(FLOOR) + 18)} ${FLOOR + 16}Q${f2(L(FLOOR))} ${FLOOR + 16} ${f2(L(FLOOR))} ${FLOOR}`;
  for (let k = ys.length - 1; k >= 0; k--) if (ys[k] > TOP) d += `L${f2(L(ys[k]))} ${ys[k]}`;
  return d + 'Z';
}

const lin = (x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): LlGrad => ({ x0, y0, x1, y1, stops });
const rad = (x: number, y: number, radius: number, stops: [number, string][]): LlGrad => ({ radial: true, radius, x0: x, y0: y, x1: 0, y1: 0, stops });

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const waxAt = (T: number) => { // warm wax: deeper pink when cool, orange-gold when hot
  const r = Math.round(lerp(236, 255, T)), g = Math.round(lerp(58, 168, T)), b = Math.round(lerp(104, 64, T));
  return `rgb(${r},${g},${b})`;
};

export function llScene(s: Lamp): LlScene {
  const marks: LlMark[] = [];
  const clips: string[] = [glassPath(1.5)];
  const fb = fieldBlobs(s);
  const field = buildField(fb);
  const main = contourPath(field, THR);
  const g1 = contourPath(field, 0.17), g2 = contourPath(field, 0.07);
  const glow = 0.6 + 0.4 * s.heat;
  // room and the light the lamp throws on it
  marks.push({ rect: [0, 0, LL_W, LL_H, 0], grad: lin(0, 0, 0, LL_H, [[0, '#0b0813'], [1, '#1b0f1c']]) });
  marks.push({ circ: [CX, 330, 290], grad: rad(CX, 330, 290, [[0, `rgba(255,120,70,${f2(0.2 * glow)})`], [0.55, `rgba(190,60,90,${f2(0.09 * glow)})`], [1, 'rgba(120,30,90,0)']]) });
  // glass interior: violet liquid lit from below
  marks.push({ path: clips[0], grad: lin(0, TOP, 0, FLOOR + 16, [[0, '#251653'], [0.55, '#3a2070'], [1, '#7b2d63']]), clip: [0] });
  marks.push({ circ: [CX, FLOOR + 6, 170], grad: rad(CX, FLOOR + 6, 170, [[0, `rgba(255,170,90,${f2(0.55 * glow)})`], [0.45, `rgba(255,100,70,${f2(0.2 * glow)})`], [1, 'rgba(255,90,60,0)']]), clip: [0] });
  // soft halos around the wax
  if (g2) marks.push({ path: g2, color: 'rgb(255,110,100)', alpha: 0.1 * glow, clip: [0], evenodd: true });
  if (g1) marks.push({ path: g1, color: 'rgb(255,130,100)', alpha: 0.17 * glow, clip: [0], evenodd: true });
  if (main) {
    const ci = clips.push(main) - 1;
    marks.push({ path: main, grad: lin(0, TOP, 0, FLOOR, [[0, '#d92d6c'], [0.5, '#ee4a63'], [1, '#ff8d3d']]), clip: [0], evenodd: true });
    // inner light: each lump glows where the heater light reaches it
    marks.push({ circ: [CX, FLOOR + 10, 150], grad: rad(CX, FLOOR + 10, 150, [[0, `rgba(255,226,140,${f2(0.55 + 0.3 * s.poolT)})`], [0.6, 'rgba(255,160,80,0.25)'], [1, 'rgba(255,120,80,0)']]), clip: [0, ci] });
    for (let bi = 0; bi < s.blobs.length; bi++) {
      const b = fb[bi];
      const R = b.r * 1.15;
      marks.push({ circ: [b.x, b.y + b.r * 0.3, R], grad: rad(b.x, b.y + b.r * 0.3, R, [[0, `rgba(255,232,150,${f2(0.2 + 0.6 * b.T)})`], [0.55, `rgba(255,170,90,${f2(0.12 + 0.3 * b.T)})`], [1, 'rgba(255,120,80,0)']]), clip: [0, ci] });
      marks.push({ circ: [b.x - b.r * 0.22, b.y - b.r * 0.34, b.r * 0.55], grad: rad(b.x - b.r * 0.22, b.y - b.r * 0.34, b.r * 0.55, [[0, 'rgba(255,255,255,0.22)'], [1, 'rgba(255,255,255,0)']]), clip: [0, ci] });
    }
    marks.push({ path: main, color: 'rgb(255,214,170)', alpha: 0.4, stroke: 1.4, clip: [0], evenodd: true });
    marks.push({ path: main, color: 'rgb(120,10,60)', alpha: 0.22, stroke: 5, clip: [0, ci], evenodd: true });
  }
  // glass: edge shading and reflections
  marks.push({ path: clips[0], grad: lin(CX - 112, 0, CX + 112, 0, [[0, 'rgba(0,0,0,0.5)'], [0.2, 'rgba(0,0,0,0.05)'], [0.5, 'rgba(0,0,0,0)'], [0.82, 'rgba(0,0,0,0.08)'], [1, 'rgba(0,0,0,0.55)']]), clip: [0] });
  marks.push({ path: `M${CX - halfWidth(TOP + 20) + 12} ${TOP + 22}L${CX - halfWidth(FLOOR - 40) + 18} ${FLOOR - 50}`, color: 'rgb(255,255,255)', alpha: 0.2, stroke: 7, cap: 'round', clip: [0] });
  marks.push({ path: `M${CX - halfWidth(TOP + 20) + 24} ${TOP + 30}L${CX - halfWidth(FLOOR - 40) + 30} ${FLOOR - 120}`, color: 'rgb(255,255,255)', alpha: 0.1, stroke: 3, cap: 'round', clip: [0] });
  marks.push({ path: `M${CX + halfWidth(TOP + 20) - 10} ${TOP + 50}L${CX + halfWidth(FLOOR - 40) - 14} ${FLOOR - 70}`, color: 'rgb(255,200,170)', alpha: 0.14, stroke: 3, cap: 'round', clip: [0] });
  marks.push({ path: glassPath(0), color: 'rgb(255,255,255)', alpha: 0.22, stroke: 1.2 });
  // metal cap and base
  const hT = halfWidth(TOP);
  marks.push({ path: `M${CX - hT - 4} ${TOP + 4}L${CX - hT + 8} ${TOP - 30}Q${CX} ${TOP - 52} ${CX + hT - 8} ${TOP - 30}L${CX + hT + 4} ${TOP + 4}Z`, grad: lin(CX - hT, 0, CX + hT, 0, [[0, '#4a3a38'], [0.28, '#c9b49a'], [0.5, '#8b776a'], [0.8, '#d7c3a8'], [1, '#3a2c2c']]) });
  marks.push({ rect: [CX - 14, TOP - 52, 28, 12, 6], grad: lin(CX - 14, 0, CX + 14, 0, [[0, '#3a2c2c'], [0.4, '#d7c3a8'], [1, '#3a2c2c']]) });
  const hB = halfWidth(FLOOR);
  marks.push({ path: `M${CX - hB - 2} ${FLOOR + 6}L${CX + hB + 2} ${FLOOR + 6}L${CX + hB + 34} ${LL_H - 18}Q${CX + hB + 34} ${LL_H - 4} ${CX + hB + 16} ${LL_H - 4}L${CX - hB - 16} ${LL_H - 4}Q${CX - hB - 34} ${LL_H - 4} ${CX - hB - 34} ${LL_H - 18}Z`, grad: lin(CX - hB - 34, 0, CX + hB + 34, 0, [[0, '#3c2e2e'], [0.22, '#cdb89d'], [0.45, '#8a7568'], [0.72, '#d9c5aa'], [1, '#352828']]) });
  marks.push({ rect: [CX - hB - 6, FLOOR + 4, 2 * hB + 12, 10, 5], grad: lin(0, FLOOR, 0, FLOOR + 14, [[0, '#e9d7bd'], [1, '#6c5a4f']]) });
  marks.push({ path: `M${CX - hB - 12} ${FLOOR + 80}L${CX + hB + 12} ${FLOOR + 80}`, color: 'rgb(0,0,0)', alpha: 0.18, stroke: 3 });
  return { marks, clips };
}
