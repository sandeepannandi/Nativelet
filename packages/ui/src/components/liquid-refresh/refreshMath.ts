// Liquid pull-to-refresh: a thin film of water lines the top edge of the screen.
// Pulling the list drags a drop out of that film on a neck that thins as it
// stretches. The same solver and the same drawing list feed the native Skia
// renderer and the web preview.
export const LQ_W = 360;
export const LQ_H = 620;
export const ROW_X = 16;
export const ROW_W = 328;
export const ROW_H = 68;
export const PITCH = 78;
export const ROW_TOP = 18;
export const TRIGGER = 150; // finger travel (px) that arms a refresh
export const MAX_REACH = 180; // asymptote of the rubber band (content offset, px)
export const HOLD_Y = 96; // where the list parks while refreshing
export const BAR_H = 7; // resting thickness of the water film
export const NECK_MAX = 74;
const STEP = 1 / 240;
const CELL = 2;

export type Pt = { x: number; y: number };
export type LqMark = {
  path?: string;
  /** x, y, width, height, corner radius: drawn natively, no path parsing. */
  rect?: [number, number, number, number, number];
  /** cx, cy, r */
  circ?: [number, number, number];
  color?: string;
  stroke?: number;
  cap?: 'round';
  alpha?: number;
  grad?: { radial?: boolean; radius?: number; x0: number; y0: number; x1: number; y1: number; stops: [number, string][] };
  /** Draw only inside the water. */
  clip?: boolean;
  /** With clip: also keep only what falls inside this path. */
  clipTo?: string;
  /** Scale then translate: x' = sx*x + tx, y' = sy*y + ty. */
  xf?: [number, number, number, number];
};
export type LqScene = { marks: LqMark[]; blob: string };
export type LqPhase = 'idle' | 'drag' | 'refresh' | 'release' | 'finish';
export type LqState = {
  phase: LqPhase;
  t: number;
  acc: number;
  fy: number; fx: number; startX: number;
  yc: number; vc: number;
  yd: number; vd: number; xd: number; vx: number;
  R: number;
  a2: number; v2: number; a3: number; v3: number; a4: number; v4: number;
  satT: number; satR: number;
  armed: boolean;
  refreshT: number;
  rows: number[]; nextId: number; ins: number; vins: number; inserted: boolean;
  br: number; bv: number; absorbed: boolean;
  events: string[];
};

export function createLq(): LqState {
  return {
    phase: 'idle', t: 0, acc: 0, fy: 0, fx: 0, startX: LQ_W / 2,
    yc: 0, vc: 0, yd: -40, vd: 0, xd: LQ_W / 2, vx: 0, R: 0.01,
    a2: 0, v2: 0, a3: 0, v3: 0, a4: 0, v4: 0, satT: 0.5, satR: 0,
    armed: false, refreshT: 0,
    rows: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], nextId: 10, ins: 0, vins: 0, inserted: false,
    br: 0, bv: 0, absorbed: false, events: [],
  };
}

/** Rubber band: the list follows the finger with growing resistance. */
export function rubber(f: number) { return f <= 0 ? 0 : MAX_REACH * (1 - Math.exp(-f / MAX_REACH)); }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

export function lqTouch(s: LqState, x: number): 'grab' | 'busy' {
  if (s.phase === 'refresh' || s.phase === 'finish') return 'busy';
  s.phase = 'drag'; s.startX = x; s.fx = x; s.fy = 0; s.armed = false; s.inserted = false; s.absorbed = false;
  return 'grab';
}
/** dx, dy: finger travel since the touch began. */
export function lqDrag(s: LqState, dx: number, dy: number) {
  if (s.phase !== 'drag') return;
  s.fx = s.startX + dx; s.fy = Math.max(0, dy);
}
export function lqRelease(s: LqState) {
  if (s.phase !== 'drag') return;
  if (s.armed) { s.phase = 'refresh'; s.refreshT = 0; s.v2 += 5.5; s.v3 += 2.4; s.events.push('refresh'); }
  else { s.phase = 'release'; s.absorbed = false; s.v2 += 2.5; s.events.push('cancel'); }
}
/** Start a refresh without a finger (button or accessibility action). */
export function lqBegin(s: LqState) {
  if (s.phase === 'refresh' || s.phase === 'finish') return;
  s.phase = 'refresh'; s.refreshT = 0; s.armed = true; s.inserted = false; s.absorbed = false;
  s.xd = LQ_W / 2; s.v2 += 5.5; s.events.push('refresh');
}
/** The work is done: the drop returns to the film and the list settles. */
export function lqFinish(s: LqState) {
  if (s.phase !== 'refresh') return;
  s.phase = 'finish'; s.armed = false; s.absorbed = false; s.events.push('finish');
}

function spring(x: number, v: number, target: number, k: number, zeta: number, dt: number) {
  const a = k * (target - x) - 2 * zeta * Math.sqrt(k) * v;
  v += a * dt; x += v * dt;
  return [x, v] as const;
}

function stepOnce(s: LqState, dt: number, reduce: boolean) {
  s.t += dt;
  const z = reduce ? 1.6 : 1;
  const leaving = s.phase === 'finish' || s.phase === 'release';
  // ---- the list ----
  let ycT = 0, kc = 650, zc = 0.9;
  if (s.phase === 'drag') {
    ycT = rubber(s.fy);
    if (!s.armed && s.fy >= TRIGGER) { s.armed = true; s.v2 += 3.5; s.events.push('armed'); }
    else if (s.armed && s.fy < TRIGGER - 10) { s.armed = false; s.events.push('disarmed'); }
  } else if (s.phase === 'refresh') { ycT = HOLD_Y; kc = 520; zc = 0.5 * z; s.refreshT += dt; }
  else { kc = 170; zc = 0.58 * z; }
  [s.yc, s.vc] = spring(s.yc, s.vc, ycT, kc, Math.min(zc, 1.2), dt);
  if (s.yc < 0) { s.yc = 0; s.vc = Math.abs(s.vc) * 0.28; }

  // ---- the drop ----
  const dragging = s.phase === 'drag';
  const retract = leaving && s.yd - s.R < 10;
  const Rt = retract || s.phase === 'idle' ? 0.01
    : s.phase === 'refresh' ? 22.5 + 1.1 * Math.sin(s.t * 6.2)
    : leaving ? s.R
    : 12 + 14 * smooth(s.yc / 100) + (s.armed ? 1.6 : 0);
  const rate = Rt < s.R ? (dragging ? 7 : 5.5) : 14;
  s.R += (Rt - s.R) * (1 - Math.exp(-rate * dt));
  let ydT = s.yc - s.R - 5;
  if (leaving) ydT = Math.min(ydT, -s.R * 0.9 - 2);
  const zd = dragging ? 0.27 : s.phase === 'refresh' ? 0.2 * z : 0.34 * z;
  const prevVd = s.vd;
  [s.yd, s.vd] = spring(s.yd, s.vd, ydT, leaving ? 150 : 420, Math.min(zd, 1.2), dt);
  const ay = (s.vd - prevVd) / dt;
  let xdT = LQ_W / 2;
  if (dragging) xdT = LQ_W / 2 + clamp((s.fx - s.startX) * 0.6, -120, 120);
  else if (s.phase === 'refresh') xdT = LQ_W / 2 + Math.sin(s.refreshT * 3.3) * 5 * Math.exp(-s.refreshT * 0.15);
  const prevVx = s.vx;
  [s.xd, s.vx] = spring(s.xd, s.vx, xdT, 230, 0.3, dt);
  const ax = (s.vx - prevVx) / dt;

  // ---- surface-tension modes of the drop ----
  const neckLen = Math.max(0, s.yd - s.R);
  const sN = clamp(neckLen / NECK_MAX, 0, 1.3);
  const t2 = 0.11 * Math.pow(sN, 1.25) + (s.phase === 'refresh' ? 0.045 * Math.sin(s.t * 6.2 + 1.2) : 0);
  [s.a2, s.v2] = spring(s.a2, s.v2, t2, (2 * Math.PI * 3.1) ** 2, 0.1, dt);
  [s.a3, s.v3] = spring(s.a3, s.v3, 0, (2 * Math.PI * 5.0) ** 2, 0.09, dt);
  [s.a4, s.v4] = spring(s.a4, s.v4, 0, (2 * Math.PI * 7.4) ** 2, 0.09, dt);
  s.v3 += clamp(ax, -4000, 4000) * dt * 0.0011;
  s.v4 += clamp(ay, -5000, 5000) * dt * 0.00005;

  // ---- the bead on the neck (Plateau-Rayleigh) ----
  const beadT = dragging && sN > 0.55 ? clamp((sN - 0.55) / 0.45, 0, 1) : 0;
  s.satR += (beadT * 3.1 - s.satR) * (1 - Math.exp(-(beadT > 0 ? 6 : 12) * dt));
  s.satT += ((dragging ? 0.52 : 0.96) - s.satT) * (1 - Math.exp(-(dragging ? 5 : 11) * dt));

  // ---- the film ----
  if (!s.absorbed && leaving && s.yd - s.R < 7 && s.R < 24) { s.absorbed = true; s.bv += s.phase === 'finish' ? 46 : 28; }
  [s.br, s.bv] = spring(s.br, s.bv, 0, (2 * Math.PI * 4.6) ** 2, 0.16, dt);

  // ---- a new row slides in once the list is back ----
  if (s.phase === 'finish' && !s.inserted && s.yc < 26 && s.R < 3) {
    s.inserted = true; s.rows.unshift(s.nextId++); if (s.rows.length > 14) s.rows.pop(); s.ins = 1; s.vins = 0;
  }
  [s.ins, s.vins] = spring(s.ins, s.vins, 0, 190, 0.55 * Math.min(z, 1.2), dt);
  if (s.ins < 0) { s.ins = 0; s.vins = 0; }

  // ---- phase end ----
  if (leaving && s.yc < 0.4 && Math.abs(s.vc) < 3 && s.R < 1.5 && s.ins < 0.01 && Math.abs(s.vins) < 0.05 && Math.abs(s.v2) < 0.3 && s.yd < 0) {
    s.phase = 'idle'; s.yc = 0; s.vc = 0; s.ins = 0; s.vins = 0; s.a2 = s.a3 = s.a4 = 0; s.v2 = s.v3 = s.v4 = 0; s.R = 0.01;
  }
}

export function stepLq(s: LqState, dt: number, reduce = false) {
  s.acc += Math.min(dt, 0.05);
  let n = 0;
  while (s.acc >= STEP && n < 24) { stepOnce(s, STEP, reduce); s.acc -= STEP; n++; }
}
export function takeEvents(s: LqState): string[] { const e = s.events; s.events = []; return e; }

// ---------------------------------------------------------------- geometry
type Geo = {
  barY: number;
  px: number[]; py: number[]; pr: number[]; // neck polyline and radii
  dx: number; dy: number; dr: number; a2: number; a3: number; a4: number; ph: number;
  sx: number; sy: number; sr: number;
  drop: boolean;
};

function smin(a: number, b: number, k: number) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }

function sdSeg(px: number, py: number, ax: number, ay: number, ra: number, bx: number, by: number, rb: number) {
  const dx = bx - ax, dy = by - ay, h = Math.hypot(dx, dy);
  if (h < 1e-6) return Math.hypot(px - ax, py - ay) - Math.max(ra, rb);
  const ux = dx / h, uy = dy / h, qx = px - ax, qy = py - ay;
  const u = qx * ux + qy * uy, v = Math.abs(-qx * uy + qy * ux);
  const b = (ra - rb) / h;
  if (Math.abs(b) >= 0.999) return Math.min(Math.hypot(qx, qy) - ra, Math.hypot(px - bx, py - by) - rb);
  const a = Math.sqrt(1 - b * b), k = -b * v + a * u;
  if (k < 0) return Math.hypot(v, u) - ra;
  if (k > a * h) return Math.hypot(v, u - h) - rb;
  return a * v + b * u - ra;
}

const NECK_N = 9;
export function geometry(s: LqState): Geo {
  const barY = BAR_H + s.br;
  const dropR = Math.max(0, s.R);
  const drop = dropR > 1.2;
  const xa = LQ_W / 2, ya = -10;
  const xd = s.xd, yd = s.yd;
  const neckLen = Math.max(0, yd - dropR);
  const sN = clamp(neckLen / NECK_MAX, 0, 1.4);
  const rn = 1.5 + 7.2 * Math.pow(Math.max(0, 1 - sN), 1.7);
  // curved neck: the lower end trails the drop sideways
  const sway = (xd - xa) * 0.12 - s.vx * 0.012;
  const cx = xa + (xd - xa) * 0.18 + sway, cy = (ya + yd) * 0.52;
  const ex = xd, ey = yd - dropR * 0.3;
  const px: number[] = [], py: number[] = [], pr: number[] = [];
  for (let i = 0; i <= NECK_N; i++) {
    const t = i / NECK_N, u = 1 - t;
    px.push(u * u * xa + 2 * u * t * cx + t * t * ex);
    py.push(u * u * ya + 2 * u * t * cy + t * t * ey);
    pr.push(rn * (1 + 1.3 * Math.pow(u, 4) + 0.45 * Math.pow(t, 4)));
  }
  const k = Math.round(NECK_N * clamp(s.satT, 0, 1));
  return {
    barY, px, py, pr, dx: xd, dy: yd, dr: dropR,
    a2: s.a2, a3: s.a3, a4: s.a4, ph: s.t * 0.7,
    sx: px[k], sy: py[k], sr: s.satR, drop,
  };
}

function field(x: number, y: number, g: Geo) {
  const bar = y - g.barY;
  let neck = 1e9;
  if (g.drop) for (let i = 0; i < NECK_N; i++) neck = Math.min(neck, sdSeg(x, y, g.px[i], g.py[i], g.pr[i], g.px[i + 1], g.py[i + 1], g.pr[i + 1]));
  let d = smin(bar, neck, 15);
  if (g.drop) {
    const dx = x - g.dx, dy = y - g.dy, dist = Math.hypot(dx, dy);
    const th = Math.atan2(dx, -dy);
    const r = g.dr * (1 + g.a2 * Math.cos(2 * th) + g.a3 * Math.cos(3 * th + g.ph) + g.a4 * Math.cos(4 * th));
    let dd = dist - r;
    if (g.sr > 0.6) dd = smin(dd, Math.hypot(x - g.sx, y - g.sy) - g.sr, 7);
    d = smin(d, dd, 12);
  }
  return d;
}

/** Marching squares on the water field; returns closed polylines. */
function contours(g: Geo): number[][] {
  let xmin = LQ_W / 2, xmax = LQ_W / 2, ymax = g.barY + 4;
  if (g.drop) {
    for (let i = 0; i <= NECK_N; i++) { xmin = Math.min(xmin, g.px[i] - g.pr[i]); xmax = Math.max(xmax, g.px[i] + g.pr[i]); }
    xmin = Math.min(xmin, g.dx - g.dr * 1.5); xmax = Math.max(xmax, g.dx + g.dr * 1.5);
    ymax = Math.max(ymax, g.dy + g.dr * 1.6 + 4);
  }
  const x0 = -8, y0 = -8;
  const nx = Math.ceil((LQ_W + 16) / CELL), ny = Math.ceil((ymax + 14 - y0) / CELL);
  const W1 = nx + 1;
  const val = new Float32Array(W1 * (ny + 1));
  const bandEnd = g.barY + 36;
  for (let j = 0; j <= ny; j++) {
    const y = y0 + j * CELL;
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * CELL;
      let v: number;
      if (y < g.barY - 12) v = -12;
      else if (y < bandEnd) v = (x > xmin - 40 && x < xmax + 40) ? field(x, y, g) : y - g.barY;
      else v = (x > xmin - 22 && x < xmax + 22) ? field(x, y, g) : 9;
      if (i === 0 || j === 0 || i === nx || j === ny) v = Math.max(v, 1);
      val[j * W1 + i] = v;
    }
  }
  const sa: number[] = [], sb: number[] = [];
  const H = (i: number, j: number) => 2 * (j * W1 + i), V = (i: number, j: number) => 2 * (j * W1 + i) + 1;
  const pairs: Record<number, number[]> = {
    1: [3, 0], 2: [0, 1], 3: [3, 1], 4: [1, 2], 6: [0, 2], 7: [3, 2], 8: [2, 3], 9: [2, 0], 11: [2, 1], 12: [1, 3], 13: [1, 0], 14: [0, 3],
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v0 = val[j * W1 + i], v1 = val[j * W1 + i + 1], v2 = val[(j + 1) * W1 + i + 1], v3 = val[(j + 1) * W1 + i];
    const idx = (v0 < 0 ? 1 : 0) | (v1 < 0 ? 2 : 0) | (v2 < 0 ? 4 : 0) | (v3 < 0 ? 8 : 0);
    if (idx === 0 || idx === 15) continue;
    const e = [H(i, j), V(i + 1, j), H(i, j + 1), V(i, j)];
    let list: number[][];
    if (idx === 5 || idx === 10) {
      const center = (v0 + v1 + v2 + v3) / 4 < 0;
      if (idx === 5) list = center ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
      else list = center ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]];
    } else list = [pairs[idx]];
    for (const [p, q] of list) { sa.push(e[p]); sb.push(e[q]); }
  }
  const at = new Map<number, number[]>();
  const add = (k: number, n: number) => { const a = at.get(k); if (a) a.push(n); else at.set(k, [n]); };
  for (let n = 0; n < sa.length; n++) { add(sa[n], n); add(sb[n], n); }
  const pt = (id: number): [number, number] => {
    const vert = id >> 1, vertical = id & 1, j = Math.floor(vert / W1), i = vert - j * W1;
    const a = val[vert], b = vertical ? val[vert + W1] : val[vert + 1];
    const t = a / (a - b || 1e-9);
    return vertical ? [x0 + i * CELL, y0 + (j + t) * CELL] : [x0 + (i + t) * CELL, y0 + j * CELL];
  };
  const used = new Uint8Array(sa.length);
  const loops: number[][] = [];
  for (let n0 = 0; n0 < sa.length; n0++) {
    if (used[n0]) continue;
    const loop: number[] = [];
    let n = n0, from = sa[n0];
    for (let guard = 0; guard < 6000; guard++) {
      used[n] = 1;
      const to = sa[n] === from ? sb[n] : sa[n];
      const [px, py] = pt(to); loop.push(px, py);
      const next = (at.get(to) || []).find(m => !used[m]);
      if (next === undefined) break;
      from = to; n = next;
    }
    if (loop.length >= 8) loops.push(loop);
  }
  return loops;
}

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
function loopPath(l: number[]): string {
  const n = l.length / 2;
  const mx = (i: number) => (l[(i % n) * 2] + l[((i + 1) % n) * 2]) / 2, my = (i: number) => (l[(i % n) * 2 + 1] + l[((i + 1) % n) * 2 + 1]) / 2;
  let d = `M${f1(mx(0))} ${f1(my(0))}`;
  for (let i = 1; i <= n; i++) d += `Q${f1(l[(i % n) * 2])} ${f1(l[(i % n) * 2 + 1])} ${f1(mx(i))} ${f1(my(i))}`;
  return d + 'Z';
}

// ---------------------------------------------------------------- drawing
const rgba = (r: number, g: number, b: number, a: number) => `rgba(${r},${g},${b},${a})`;
function rr(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  return `M${f1(x + r)} ${f1(y)}H${f1(x + w - r)}Q${f1(x + w)} ${f1(y)} ${f1(x + w)} ${f1(y + r)}V${f1(y + h - r)}Q${f1(x + w)} ${f1(y + h)} ${f1(x + w - r)} ${f1(y + h)}H${f1(x + r)}Q${f1(x)} ${f1(y + h)} ${f1(x)} ${f1(y + h - r)}V${f1(y + r)}Q${f1(x)} ${f1(y)} ${f1(x + r)} ${f1(y)}Z`;
}
function circle(cx: number, cy: number, r: number) {
  return `M${f1(cx - r)} ${f1(cy)}A${f1(r)} ${f1(r)} 0 1 0 ${f1(cx + r)} ${f1(cy)}A${f1(r)} ${f1(r)} 0 1 0 ${f1(cx - r)} ${f1(cy)}Z`;
}
function ellipse(cx: number, cy: number, rx: number, ry: number, rot: number) {
  const c = Math.cos(rot), s = Math.sin(rot), p = (a: number) => [cx + rx * Math.cos(a) * c - ry * Math.sin(a) * s, cy + rx * Math.cos(a) * s + ry * Math.sin(a) * c];
  const pts = Array.from({ length: 24 }, (_, i) => p(i / 24 * Math.PI * 2));
  return 'M' + pts.map(q => `${f1(q[0])} ${f1(q[1])}`).join('L') + 'Z';
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const n = 18; let d = '';
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; d += (i ? 'L' : 'M') + `${f1(cx + r * Math.cos(a))} ${f1(cy + r * Math.sin(a))}`; }
  return d;
}

const PALETTE = ['#5b7cfa', '#ef6a5b', '#2fb486', '#e9a23b', '#a259e6', '#2b9fd8', '#e0547f', '#4aa35a'];
function hash(n: number) { let h = Math.imul(n + 1, 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return h >>> 0; }

function rowMarks(s: LqState, out: LqMark[], lo = -1e9, hi = 1e9) {
  for (let i = 0; i < s.rows.length; i++) {
    const id = s.rows[i];
    const o = s.yc * (1 - 0.03 * Math.min(i, 12)) - PITCH * s.ins;
    const y = ROW_TOP + i * PITCH + o;
    if (y > Math.min(LQ_H + 10, hi) || y < Math.max(-ROW_H, lo - ROW_H - 4)) continue;
    const h = hash(id), col = PALETTE[h % PALETTE.length];
    const sc = 1 + 0.0007 * s.yc * Math.max(0, 1 - i / 9);
    const hh = ROW_H * sc;
    out.push({ rect: [ROW_X - 1, y + 3, ROW_W + 2, hh, 18], color: '#243a46', alpha: 0.05 });
    out.push({ rect: [ROW_X, y + 1.5, ROW_W, hh, 17], color: '#243a46', alpha: 0.06 });
    out.push({ rect: [ROW_X, y, ROW_W, hh, 16], color: '#ffffff' });
    const cy = y + hh / 2;
    out.push({ circ: [ROW_X + 34, cy, 21], grad: { x0: ROW_X + 20, y0: cy - 21, x1: ROW_X + 48, y1: cy + 21, stops: [[0, col], [1, '#243a46']] } });
    out.push({ circ: [ROW_X + 34, cy, 21], color: '#ffffff', alpha: 0.12 });
    const w1 = 120 + (h >> 4) % 90, w2 = 90 + (h >> 9) % 80;
    out.push({ rect: [ROW_X + 70, cy - 15, w1, 10, 5], color: '#2a3b45' });
    out.push({ rect: [ROW_X + 70, cy + 3, w2, 8, 4], color: '#a9b6bd' });
    out.push({ rect: [ROW_X + ROW_W - 58, cy - 10, 42, 20, 10], color: col, alpha: 0.16 });
    out.push({ rect: [ROW_X + ROW_W - 50, cy - 3, 26, 6, 3], color: col, alpha: 0.7 });
  }
}

export function lqScene(s: LqState): LqScene {
  const marks: LqMark[] = [];
  marks.push({ rect: [0, 0, LQ_W, LQ_H, 0], grad: { x0: 0, y0: 0, x1: 0, y1: LQ_H, stops: [[0, '#f4f6f8'], [1, '#e4e9ed']] } });
  rowMarks(s, marks);
  const g = geometry(s);
  const loops = contours(g);
  const blob = loops.map(loopPath).join('');
  if (!blob) return { marks, blob: '' };
  const { dx, dy, dr } = g;
  const hasDrop = g.drop && dr > 2;
  // soft cast shadow, built from widening strokes instead of a blur
  for (const [w, a] of [[30, 0.006], [26, 0.007], [22, 0.008], [18, 0.009], [14, 0.01], [10, 0.012], [6, 0.014], [3, 0.016]] as const) marks.push({ path: blob, color: '#12404f', stroke: w, alpha: a, xf: [1, 1, 3, 8] });
  marks.push({ path: blob, color: '#12404f', alpha: 0.05, xf: [1, 1, 3, 8] });
  if (hasDrop) {
    // light focused through the drop lands in the middle of its shadow
    const cx = dx + 6, cy = dy + dr * 1.05 + 10;
    marks.push({ path: ellipse(cx, cy, dr * 0.6, dr * 0.3, 0), grad: { radial: true, radius: dr * 0.62, x0: cx, y0: cy, x1: 0, y1: 0, stops: [[0, rgba(255, 255, 255, 0.85)], [1, rgba(255, 255, 255, 0)]] } });
  }
  // the water hides the shadow that falls on the surface around it
  marks.push({ path: blob, color: '#f1f5f7', alpha: 0.92 });
  // what the water sits on, seen through it: flipped and magnified like a real drop
  if (hasDrop) {
    const lens = circle(dx, dy, dr * 0.97);
    const blobAt = (cx: number, cy: number, r: number, c: [number, number, number], a: number) => marks.push({ rect: [cx - r, cy - r, r * 2, r * 2, 0], clip: true, clipTo: lens, grad: { radial: true, radius: r, x0: cx, y0: cy, x1: 0, y1: 0, stops: [[0, rgba(c[0], c[1], c[2], a)], [0.55, rgba(c[0], c[1], c[2], a * 0.45)], [1, rgba(c[0], c[1], c[2], 0)]] } });
    // the world behind a water drop is flipped, squashed and blurred: soft shapes, no hard edges
    marks.push({ rect: [dx - dr * 2, dy - dr * 2, dr * 4, dr * 4, 0], color: '#e8f0f3', clip: true, clipTo: lens, alpha: 0.85 });
    blobAt(dx, dy - dr * 0.5, dr * 0.95, [255, 255, 255], 0.75);
    blobAt(dx - dr * 0.38, dy - dr * 0.4, dr * 0.42, [64, 170, 140], 0.4);
    blobAt(dx + dr * 0.22, dy - dr * 0.3, dr * 0.5, [42, 59, 69], 0.26);
    blobAt(dx + dr * 0.1, dy + dr * 0.5, dr * 0.7, [190, 205, 214], 0.35);
  }
  // body tint, deeper where the water is thick
  marks.push({ path: `M-20 -20H${LQ_W + 20}V${f1(dy + dr + 30)}H-20Z`, clip: true, grad: { x0: 0, y0: 0, x1: 0, y1: Math.max(20, dy + dr), stops: [[0, rgba(60, 150, 175, 0.5)], [0.5, rgba(70, 165, 190, 0.26)], [1, rgba(40, 130, 160, 0.3)]] } });
  if (hasDrop) {
    const rad = dr * 1.45;
    marks.push({ path: circle(dx, dy, rad + 10), clip: true, grad: { radial: true, radius: rad, x0: dx - dr * 0.22, y0: dy - dr * 0.3, x1: 0, y1: 0, stops: [[0, rgba(215, 245, 255, 0.28)], [0.38, rgba(90, 175, 200, 0.18)], [0.58, rgba(25, 100, 130, 0.45)], [0.72, rgba(10, 70, 100, 0.62)], [0.8, rgba(10, 70, 100, 0)], [1, rgba(10, 70, 100, 0)]] } });
    // bright crescent where the bottom of the drop focuses light
    marks.push({ path: arc(dx, dy, dr * 0.8, 0.28, Math.PI - 0.28), color: rgba(200, 245, 255, 1), stroke: Math.max(2, dr * 0.2), cap: 'round', alpha: 0.28, clip: true });
    marks.push({ path: arc(dx, dy, dr * 0.84, 0.5, Math.PI - 0.5), color: '#ffffff', stroke: Math.max(1.2, dr * 0.07), cap: 'round', alpha: 0.32, clip: true });
  }
  // rim: water is darker and more reflective at grazing angles
  const rimW = hasDrop ? clamp(dr * 0.26, 2.2, 7) : 4;
  const shade = (a0: number, a1: number) => ({ radial: true, radius: dr * 1.75, x0: dx + dr * 0.55, y0: dy + dr * 0.6, x1: 0, y1: 0, stops: [[0, rgba(6, 55, 80, a1)], [0.55, rgba(6, 55, 80, a1 * 0.8)], [1, rgba(6, 55, 80, a0)]] as [number, string][] });
  const rimG = hasDrop ? shade(0.06, 0.62) : undefined;
  marks.push({ path: blob, stroke: rimW, color: rgba(6, 55, 80, 1), alpha: hasDrop ? undefined : 0.2, grad: rimG, clip: true });
  marks.push({ path: blob, stroke: rimW * 0.45, color: rgba(6, 55, 80, 1), alpha: hasDrop ? undefined : 0.2, grad: rimG, clip: true });
  // film: lower lip highlight
  marks.push({ path: `M-10 ${f1(g.barY - 2.4)}H${LQ_W + 10}`, color: '#ffffff', stroke: 1.7, alpha: 0.5, clip: true });
  // neck highlight
  if (g.drop && g.pr[5] > 1.6) {
    let d = '';
    for (let i = 3; i <= 7; i++) d += (d ? 'L' : 'M') + `${f1(g.px[i] - g.pr[i] * 0.42)} ${f1(g.py[i])}`;
    marks.push({ path: d, color: '#ffffff', stroke: Math.max(1, g.pr[5] * 0.5), cap: 'round', alpha: 0.7, clip: true });
  }
  if (hasDrop) {
    marks.push({ path: ellipse(dx - dr * 0.38, dy - dr * 0.44, dr * 0.34, dr * 0.13, -0.62), color: '#ffffff', alpha: 0.92, clip: true });
    marks.push({ path: ellipse(dx + dr * 0.42, dy + dr * 0.5, dr * 0.16, dr * 0.07, 0.7), color: '#ffffff', alpha: 0.35, clip: true });
    marks.push({ path: circle(dx - dr * 0.1, dy - dr * 0.66, Math.max(1, dr * 0.07)), color: '#ffffff', alpha: 0.75, clip: true });
    marks.push({ path: arc(dx, dy, dr * 0.8, -0.35, 0.55), color: '#ffffff', stroke: Math.max(1.2, dr * 0.1), cap: 'round', alpha: 0.28, clip: true });
  }
  // crisp edge
  marks.push({ path: blob, stroke: 1.1, color: rgba(8, 60, 85, 1), alpha: hasDrop ? undefined : 0.3, grad: hasDrop ? shade(0.05, 0.5) : undefined });
  return { marks, blob };
}
