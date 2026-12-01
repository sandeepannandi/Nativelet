// Soap bubble: blow it, let it drift, watch the film swirl and drain, poke it to pop.
// The solver is plain TypeScript. It feeds the native Skia renderer and the web
// preview the same drawing list, so both look the same.
export const BB_W = 360;
export const BB_H = 560;
export const MAX_R = 96;
export const WAND_R = 22;
export const MAX_BUBBLES = 7;
const STEP = 1 / 120;
const GRAV = 46; // px/s^2, bubbles are almost weightless
const DRAG = 1.15; // terminal fall speed GRAV / DRAG, about 40 px/s
const FLOOR = BB_H - 10;
const NPTS = 52;
const TAU = Math.PI * 2;

// Surface oscillation modes (cos, sin) for n = 2, 3, 4: frequency in Hz and damping ratio.
const MODE_HZ = [2.4, 4.1, 6.2];
const MODE_ZETA = [0.07, 0.09, 0.12];

export type Pt = { x: number; y: number };
export type BbGrad = { radial?: boolean; radius?: number; x0: number; y0: number; x1: number; y1: number; stops: [number, string][] };
export type BbMark = {
  /** SVG path data. */
  path?: string;
  /** x, y, width, height, corner radius. */
  rect?: [number, number, number, number, number];
  /** cx, cy, r */
  circ?: [number, number, number];
  color?: string;
  stroke?: number;
  cap?: 'round';
  alpha?: number;
  grad?: BbGrad;
  /** Index into scene.clips: draw only inside that bubble. */
  clip?: number;
};
export type BbScene = { marks: BbMark[]; clips: string[] };

export type Bubble = {
  id: number;
  x: number; y: number; vx: number; vy: number;
  r: number;
  /** [cos, sin] amplitude and velocity for modes 2, 3, 4. */
  a: number[]; v: number[];
  age: number; life: number; seed: number;
  spin: number;
  held: boolean;
  poke: { ang: number; t: number } | null;
  floorT: number;
  born: number;
};
export type Drop = { x: number; y: number; vx: number; vy: number; r: number; t: number; life: number };
export type Shard = { x: number; y: number; vx: number; vy: number; ang: number; w: number; len: number; t: number; life: number; hue: number };
export type Ring = { x: number; y: number; r: number; t: number; life: number };
export type BbState = {
  t: number; acc: number; nextId: number;
  bubbles: Bubble[]; drops: Drop[]; shards: Shard[]; rings: Ring[];
  blow: { id: number; fx: number; fy: number; hist: { t: number; x: number; y: number }[] } | null;
  rng: number;
  events: string[];
};

export function createBb(seed = 7): BbState {
  return { t: 0, acc: 0, nextId: 1, bubbles: [], drops: [], shards: [], rings: [], blow: null, rng: seed >>> 0, events: [] };
}
function rand(s: BbState) {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export function takeEvents(s: BbState) { const e = s.events; s.events = []; return e; }

function makeBubble(s: BbState, x: number, y: number, r: number): Bubble {
  return {
    id: s.nextId++, x, y, vx: 0, vy: 0, r,
    a: [0, 0, 0, 0, 0, 0], v: [0, 0, 0, 0, 0, 0],
    age: 0, life: 17 + rand(s) * 12, seed: rand(s) * 100, spin: (rand(s) < 0.5 ? -1 : 1) * (0.5 + rand(s) * 0.6),
    held: false, poke: null, floorT: 0, born: 0,
  };
}

/** Outline radius factor at angle th. */
function radiusAt(b: Bubble, th: number) {
  let k = 1;
  for (let n = 0; n < 3; n++) k += b.a[n * 2] * Math.cos((n + 2) * th) + b.a[n * 2 + 1] * Math.sin((n + 2) * th);
  if (b.poke) {
    let d = th - b.poke.ang; d = Math.atan2(Math.sin(d), Math.cos(d));
    k -= 0.2 * Math.min(1, b.poke.t / 0.07) * Math.exp(-(d * d) / 0.18);
  }
  return k * b.r;
}

function kick(b: Bubble, n: number, ang: number, amt: number) {
  // n = 2..4: push the (cos, sin) pair so the lobe points along ang
  b.v[(n - 2) * 2] += amt * Math.cos(n * ang);
  b.v[(n - 2) * 2 + 1] += amt * Math.sin(n * ang);
}

export function pop(s: BbState, b: Bubble, reduced = false) {
  const i = s.bubbles.indexOf(b); if (i < 0) return;
  s.bubbles.splice(i, 1);
  if (s.blow && s.blow.id === b.id) s.blow = null;
  s.events.push('pop');
  s.rings.push({ x: b.x, y: b.y, r: b.r, t: 0, life: 0.28 });
  const nDrops = reduced ? 0 : clamp(Math.round(b.r / 3.4), 10, 28);
  for (let k = 0; k < nDrops; k++) {
    const ang = rand(s) * TAU, sp = (110 + rand(s) * 230) * (0.7 + b.r / 160);
    s.drops.push({ x: b.x + Math.cos(ang) * b.r * 0.9, y: b.y + Math.sin(ang) * b.r * 0.9, vx: Math.cos(ang) * sp + b.vx * 0.4, vy: Math.sin(ang) * sp + b.vy * 0.4 - 20, r: 0.9 + rand(s) * 1.9, t: 0, life: 0.45 + rand(s) * 0.5 });
  }
  const nSh = reduced ? 0 : clamp(Math.round(b.r / 14), 3, 7);
  for (let k = 0; k < nSh; k++) {
    const ang = (k / nSh) * TAU + rand(s) * 0.6, sp = 40 + rand(s) * 70;
    s.shards.push({ x: b.x + Math.cos(ang) * b.r * 0.92, y: b.y + Math.sin(ang) * b.r * 0.92, vx: Math.cos(ang) * sp + b.vx * 0.5, vy: Math.sin(ang) * sp + b.vy * 0.5, ang: ang + Math.PI / 2, w: (rand(s) - 0.5) * 6, len: 0.35 + rand(s) * 0.5, t: 0, life: 0.5 + rand(s) * 0.35, hue: rand(s) * 400 + 180 });
  }
}

export function bbPopAll(s: BbState, reduced = false) { for (const b of [...s.bubbles]) pop(s, b, reduced); }

/** A bubble blown with a breath, for the button and keyboard. */
export function bbBlowOne(s: BbState) {
  if (s.bubbles.length >= MAX_BUBBLES) { const old = s.bubbles.find(b => !b.held); if (old) pop(s, old); }
  const r = 30 + rand(s) * 42;
  const b = makeBubble(s, 60 + rand(s) * (BB_W - 120), BB_H - 70, r);
  b.vx = (rand(s) - 0.5) * 50; b.vy = -(80 + rand(s) * 60);
  kick(b, 2, rand(s) * TAU, 1.5); kick(b, 3, rand(s) * TAU, 1.2);
  s.bubbles.push(b); s.events.push('blow');
  return b;
}

/** Pointer down. Returns 'poke' when it hit a bubble, 'blow' when it began blowing one, 'full' when too many bubbles. */
export function bbTouch(s: BbState, x: number, y: number): 'poke' | 'blow' | 'full' {
  for (let i = s.bubbles.length - 1; i >= 0; i--) {
    const b = s.bubbles[i];
    if (b.held) continue;
    const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy);
    if (d < radiusAt(b, Math.atan2(dy, dx)) + 6) { b.poke = { ang: Math.atan2(dy, dx), t: 0 }; return 'poke'; }
  }
  if (s.bubbles.length >= MAX_BUBBLES) return 'full';
  const b = makeBubble(s, x, y, 3); b.held = true;
  s.bubbles.push(b);
  s.blow = { id: b.id, fx: x, fy: y, hist: [{ t: s.t, x, y }] };
  s.events.push('blow');
  return 'blow';
}
export function bbMove(s: BbState, x: number, y: number) {
  const w = s.blow; if (!w) return;
  w.fx = clamp(x, 0, BB_W); w.fy = clamp(y, 0, BB_H);
  w.hist.push({ t: s.t, x: w.fx, y: w.fy });
  while (w.hist.length > 2 && s.t - w.hist[0].t > 0.12) w.hist.shift();
}
export function bbRelease(s: BbState) {
  const w = s.blow; if (!w) return;
  const b = s.bubbles.find(q => q.id === w.id);
  s.blow = null;
  if (!b) return;
  b.held = false;
  if (b.r < 8) { pop(s, b, true); return; }
  const h = w.hist, a = h[0], z = h[h.length - 1], dt = Math.max(0.04, z.t - a.t);
  let vx = ((z.x - a.x) / dt) * 0.55, vy = ((z.y - a.y) / dt) * 0.55;
  const sp = Math.hypot(vx, vy);
  if (sp > 260) { vx *= 260 / sp; vy *= 260 / sp; }
  // a breath carries it a little way up and sideways
  vy -= 34; vx += (rand(s) - 0.5) * 26;
  b.vx = vx; b.vy = vy;
  kick(b, 2, Math.atan2(vy, vx), 0.9 + Math.min(2, sp / 120));
  s.events.push('release');
}

function integrateBubble(s: BbState, b: Bubble, dt: number, reduced: boolean) {
  b.age += dt; b.born += dt;
  const wob = reduced ? 0.35 : 1;
  // surface modes: damped springs forced by flow and the finger
  const sp = Math.hypot(b.vx, b.vy), psi = Math.atan2(b.vy, b.vx);
  for (let n = 0; n < 3; n++) {
    const w0 = TAU * MODE_HZ[n] * Math.sqrt(40 / Math.max(14, b.r)) * 1.6, c = 2 * MODE_ZETA[n] * w0;
    // a falling bubble flattens along its motion, the n = 2 mode rests slightly off round
    const tgt = n === 0 ? -0.045 * Math.min(1, sp / 70) : 0;
    const tc = tgt * Math.cos(2 * psi), ts = tgt * Math.sin(2 * psi);
    for (let q = 0; q < 2; q++) {
      const i = n * 2 + q, rest = q === 0 ? tc : ts;
      b.v[i] += (-w0 * w0 * (b.a[i] - rest) - c * b.v[i]) * dt;
      b.a[i] += b.v[i] * dt;
      b.a[i] = clamp(b.a[i], -0.3, 0.3);
    }
  }
  if (b.poke) { b.poke.t += dt; }
  if (b.held) return;
  // air: gravity, drag, a gentle drifting breeze
  const t = s.t + b.seed;
  const ax = (Math.sin(t * 0.83) * 11 + Math.sin(t * 1.9 + 2) * 5) * wob;
  const ay = Math.sin(t * 0.61 + 1) * 4;
  const px = b.vx, py = b.vy;
  b.vx += (ax - DRAG * b.vx) * dt;
  b.vy += (GRAV + ay - DRAG * b.vy) * dt;
  b.x += b.vx * dt; b.y += b.vy * dt;
  // flow acceleration stretches the bubble along the push
  const accx = (b.vx - px) / dt, accy = (b.vy - py) / dt;
  const am = Math.hypot(accx, accy);
  if (am > 6) { kick(b, 2, Math.atan2(accy, accx), 0.0009 * am * wob); }
  // walls and ceiling: soft, the film rings
  const rr = b.r;
  if (b.x < rr) { b.x = rr; if (b.vx < 0) { kick(b, 2, 0, Math.abs(b.vx) * 0.012 * wob); kick(b, 3, 0, Math.abs(b.vx) * 0.006 * wob); b.vx *= -0.5; } }
  if (b.x > BB_W - rr) { b.x = BB_W - rr; if (b.vx > 0) { kick(b, 2, 0, Math.abs(b.vx) * 0.012 * wob); kick(b, 3, Math.PI / 3, Math.abs(b.vx) * 0.006 * wob); b.vx *= -0.5; } }
  if (b.y < rr) { b.y = rr; if (b.vy < 0) { kick(b, 2, Math.PI / 2, Math.abs(b.vy) * 0.012 * wob); b.vy *= -0.4; } }
  // the floor wets the film: it bounces once or twice, then pops
  if (b.y > FLOOR - rr) {
    b.y = FLOOR - rr;
    if (b.vy > 0) { kick(b, 2, Math.PI / 2, b.vy * 0.014 * wob); kick(b, 4, Math.PI / 2, b.vy * 0.006 * wob); b.vy *= -0.32; if (Math.abs(b.vy) < 12) b.vy = 0; }
    b.floorT += dt;
  } else b.floorT = 0;
}

export function stepBb(s: BbState, dt: number, reduced = false) {
  s.acc += Math.min(dt, 0.1);
  while (s.acc >= STEP) {
    s.acc -= STEP; s.t += STEP;
    const w = s.blow;
    for (const b of [...s.bubbles]) {
      if (w && b.id === w.id) {
        // blowing: the bubble inflates on the wand and follows the finger
        const px = b.x, py = b.y;
        b.x += (w.fx - b.x) * Math.min(1, STEP * 16); b.y += (w.fy - b.y) * Math.min(1, STEP * 16);
        const grow = 36 * Math.pow(Math.max(0.04, 1 - b.r / (MAX_R + 8)), 0.7);
        b.r = Math.min(MAX_R, b.r + grow * STEP);
        const ax = (b.x - px) / STEP, ay = (b.y - py) / STEP;
        b.vx = ax; b.vy = ay;
        if (b.r > 12) kick(b, 2, Math.atan2(ay, ax), Math.min(0.02, Math.hypot(ax, ay) * 0.00005));
        kick(b, 3, s.t * 3, 0.0035 * Math.sin(s.t * 31 + b.seed)); // breath ripples the film
        integrateBubble(s, b, STEP, reduced);
        b.vx = 0; b.vy = 0;
        continue;
      }
      integrateBubble(s, b, STEP, reduced);
      if (b.poke && b.poke.t > 0.075) { pop(s, b, reduced); continue; }
      if (b.floorT > 1.6 || b.age > b.life) pop(s, b, reduced);
    }
    // bubbles that touch merge into one (film area is conserved)
    for (let i = 0; i < s.bubbles.length; i++) {
      for (let j = i + 1; j < s.bubbles.length; j++) {
        const p = s.bubbles[i], q = s.bubbles[j];
        if (p.held || q.held) continue;
        const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d < (p.r + q.r) * 0.96) {
          const m1 = p.r * p.r, m2 = q.r * q.r, m = m1 + m2;
          const r = Math.sqrt(m);
          const ang = Math.atan2(dy, dx);
          p.x = (p.x * m1 + q.x * m2) / m; p.y = (p.y * m1 + q.y * m2) / m;
          p.vx = (p.vx * m1 + q.vx * m2) / m; p.vy = (p.vy * m1 + q.vy * m2) / m;
          p.r = r; p.age = Math.min(p.age, q.age) * 0.5; p.life = Math.max(p.life, q.life);
          for (let k = 0; k < 6; k++) { p.a[k] += q.a[k] * 0.5; p.v[k] += q.v[k] * 0.5; }
          kick(p, 2, ang, 2.6 * (Math.min(m1, m2) / m) + 0.9); kick(p, 3, ang + 0.4, 1.5); kick(p, 4, ang, 1.1);
          s.bubbles.splice(j, 1); j--;
          s.events.push('merge');
          s.rings.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, r: Math.min(p.r, q.r) * 0.6, t: 0, life: 0.22 });
          if (r > MAX_R * 1.38) { pop(s, p, reduced); i--; break; }
        }
      }
    }
    for (const d of s.drops) { d.t += STEP; d.vy += 420 * STEP; d.vx -= d.vx * 2.0 * STEP; d.vy -= d.vy * 0.8 * STEP; d.x += d.vx * STEP; d.y += d.vy * STEP; }
    s.drops = s.drops.filter(d => d.t < d.life && d.y < BB_H + 10);
    for (const h of s.shards) { h.t += STEP; h.vy += 60 * STEP; h.vx -= h.vx * 2.2 * STEP; h.vy -= h.vy * 1.2 * STEP; h.x += h.vx * STEP; h.y += h.vy * STEP; h.ang += h.w * STEP; }
    s.shards = s.shards.filter(h => h.t < h.life);
    for (const g of s.rings) g.t += STEP;
    s.rings = s.rings.filter(g => g.t < g.life);
  }
}

// ---------------------------------------------------------------- film colour
/** Thin-film interference: reflected colour for optical film thickness d (nm), n = 1.33. cosT is the cosine of the ray angle inside the film. */
export function filmRGB(d: number, cosT = 1): [number, number, number, number] {
  const wl = [615, 540, 465];
  const c = wl.map(l => 0.5 * (1 - Math.cos((4 * Math.PI * 1.33 * d * cosT) / l)));
  // thinner than ~50 nm the film goes black (destructive interference)
  const fade = clamp(d / 55, 0, 1);
  const r = c[0] * fade, g = c[1] * fade, b = c[2] * fade;
  const peak = Math.max(r, g, b), lo = Math.min(r, g, b);
  const sat = (v: number) => clamp(lo + (v - lo) * 1.25, 0, 1);
  const alpha = clamp(0.1 + 0.9 * peak, 0.05, 1);
  return [Math.round(255 * sat(r)), Math.round(255 * sat(g)), Math.round(255 * sat(b)), alpha];
}
const rgba = (c: [number, number, number, number]) => `rgba(${c[0]},${c[1]},${c[2]},${c[3].toFixed(3)})`;
const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** Film thickness in nm at bubble-local (u, v), v = -1 at the top. Gravity drains the film, so it is thin on top and the bands lie in horizontal layers that the flow curls. */
function thickness(b: Bubble, u: number, v: number, t: number) {
  const drain = Math.pow(clamp(1 - b.age / b.life, 0, 1), 1.1);
  const tt = t * b.spin;
  // slow vortex: the film is stirred around a drifting centre
  const cx = 0.3 * Math.sin(0.23 * tt + b.seed), cy = 0.25 * Math.cos(0.19 * tt + b.seed * 1.7);
  const du = u - cx, dv = v - cy, rr = du * du + dv * dv;
  const tw = 0.9 * Math.exp(-rr * 1.8) * Math.sin(0.45 * tt + b.seed);
  const cs = Math.cos(tw), sn = Math.sin(tw);
  const uu = cx + du * cs - dv * sn, vv = cy + du * sn + dv * cs;
  // marbling: smooth warp of the layers, strongest where the film is thin and mobile
  const warp = 0.13 * Math.sin(2.0 * uu + 1.4 * Math.sin(1.6 * vv + 0.5 * tt + b.seed) + 0.35 * tt)
    + 0.07 * Math.sin(3.6 * uu - 2.3 * vv - 0.7 * tt + b.seed * 2)
    + 0.035 * Math.sin(7.3 * uu + 5.1 * vv + 0.9 * tt);
  const low = clamp(0.5 + 0.5 * (vv + warp), 0, 1);
  const Dmax = 40 + 620 * drain;
  // thickness grows downward, with a few thicker streamers dropping from the equator
  const streak = 0.05 * Math.sin(9 * uu + 3 * vv + 0.4 * tt + b.seed) * low;
  return Math.max(0, Dmax * (0.03 + 0.97 * Math.pow(low, 1.35) + streak));
}

function outline(b: Bubble) {
  let p = '';
  for (let i = 0; i < NPTS; i++) {
    const th = (i / NPTS) * TAU, r = radiusAt(b, th);
    p += (i ? 'L' : 'M') + f1(b.x + Math.cos(th) * r) + ' ' + f1(b.y + Math.sin(th) * r);
  }
  return p + 'Z';
}

export function bbScene(s: BbState): BbScene {
  const marks: BbMark[] = [], clips: string[] = [];
  // backdrop: a dusky room with a window glow for the film to reflect
  marks.push({ rect: [0, 0, BB_W, BB_H, 0], grad: { x0: 0, y0: 0, x1: 0, y1: BB_H, stops: [[0, '#1d3b4a'], [0.6, '#152c39'], [1, '#0d1c26']] } });
  marks.push({ rect: [0, 0, BB_W, BB_H, 0], grad: { radial: true, radius: 330, x0: 70, y0: 40, x1: 70, y1: 40, stops: [[0, 'rgba(255,244,222,0.34)'], [0.5, 'rgba(190,225,240,0.10)'], [1, 'rgba(190,225,240,0)']] } });
  marks.push({ rect: [0, FLOOR, BB_W, BB_H - FLOOR, 0], color: '#0a161e', alpha: 0.7 });

  const w = s.blow;
  const heldB = w ? s.bubbles.find(q => q.id === w.id) : null;
  if (heldB) {
    // the wand: a loop on a thin stem, fading as the bubble outgrows it
    const wa = clamp(1 - (heldB.r - WAND_R * 1.3) / 40, 0, 1);
    if (wa > 0) {
      const cx = heldB.x, cy = heldB.y;
      marks.push({ path: `M${f1(cx + WAND_R * 0.7)} ${f1(cy + WAND_R * 0.7)}L${f1(cx + 62)} ${f1(cy + 120)}`, color: '#a9bcc4', stroke: 3.2, cap: 'round', alpha: wa });
      marks.push({ circ: [cx, cy, WAND_R], color: '#cfdde2', stroke: 3.4, alpha: wa });
      marks.push({ circ: [cx - 1, cy - 1, WAND_R - 1.7], color: '#ffffff', stroke: 1, alpha: 0.5 * wa });
    }
  }

  for (const b of s.bubbles) {
    const ci = clips.length; clips.push(outline(b));
    const R = b.r, t = s.t;
    // a soap film is almost clear: only a faint tint, so the room shows through
    marks.push({ circ: [b.x, b.y, R], grad: { radial: true, radius: R, x0: b.x, y0: b.y, x1: 0, y1: 0, stops: [[0, 'rgba(190,225,245,0.015)'], [0.8, 'rgba(190,225,245,0.04)'], [1, 'rgba(190,225,245,0.1)']] }, clip: ci });
    // film rows: 2 px strips with integer edges, each a gradient of interference colours across the chord.
    // Colour depends on thickness and on the viewing angle, and the film reflects more toward the rim.
    const rtop = Math.floor(b.y - R * 1.28), rbot = Math.ceil(b.y + R * 1.28), RH = R < 64 ? 1 : 2, rows = Math.ceil((rbot - rtop) / RH);
    for (let j = 0; j < rows; j++) {
      const y0 = rtop + j * RH, vm = clamp((y0 + RH / 2 - b.y) / R, -1.2, 1.2);
      if (Math.abs(vm) >= 1.25) continue;
      const chord = Math.sqrt(Math.max(0.0004, 1.5 - vm * vm));
      const stops: [number, string][] = [];
      const K = 14;
      for (let k = 0; k <= K; k++) {
        const u = -chord + (2 * chord * k) / K;
        const r2 = clamp(u * u + vm * vm, 0, 1.2);
        const cosV = Math.sqrt(Math.max(0, 1 - r2));
        const cosT = Math.sqrt(Math.max(0.2, 1 - r2 / 1.77));
        const c = filmRGB(thickness(b, u, vm, t), cosT);
        const fres = 0.3 + 0.7 * Math.pow(1 - cosV, 2.4);
        stops.push([k / K, rgba([c[0], c[1], c[2], clamp(c[3] * 1.0 * fres, 0, 0.9)])]);
      }
      marks.push({ rect: [b.x - R * chord, y0, R * chord * 2, RH, 0], grad: { x0: b.x - R * chord, y0: 0, x1: b.x + R * chord, y1: 0, stops }, clip: ci });
    }
    // bright grazing edge: the film is nearly a mirror at the rim
    marks.push({ circ: [b.x, b.y, R * 1.02], grad: { radial: true, radius: R * 1.02, x0: b.x, y0: b.y, x1: 0, y1: 0, stops: [[0, 'rgba(255,255,255,0)'], [0.84, 'rgba(225,242,255,0)'], [0.95, 'rgba(225,242,255,0.12)'], [1, 'rgba(255,255,255,0.4)']] }, clip: ci });
    // window reflection: a curved soft-box lune hugging the upper left rim, bright at its core and fading out at the ends
    const lune = (a0: number, a1: number, rr: number, depth: number) => {
      const N = 14; let p = '';
      for (let i = 0; i <= N; i++) { const an = a0 + ((a1 - a0) * i) / N; p += (i ? 'L' : 'M') + f1(b.x + Math.cos(an) * R * rr) + ' ' + f1(b.y + Math.sin(an) * R * rr); }
      const am = (a0 + a1) / 2;
      return p + `Q${f1(b.x + Math.cos(am) * R * (rr - depth * 2))} ${f1(b.y + Math.sin(am) * R * (rr - depth * 2))} ${f1(b.x + Math.cos(a0) * R * rr)} ${f1(b.y + Math.sin(a0) * R * rr)}Z`;
    };
    const dg = (ang: number, k0: number, k1: number, stops: [number, string][]) => ({ x0: b.x + Math.cos(ang) * R * k0, y0: b.y + Math.sin(ang) * R * k0, x1: b.x + Math.cos(ang) * R * k1, y1: b.y + Math.sin(ang) * R * k1, stops });
    const A = -2.35; // up and to the left
    marks.push({ path: lune(A - 0.55, A + 0.5, 0.9, 0.13), grad: dg(A, 0.95, 0.55, [[0, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0.02)']]), clip: ci });
    marks.push({ path: lune(A - 0.3, A + 0.24, 0.88, 0.055), color: '#ffffff', alpha: 0.55, clip: ci });
    // the room seen through the far side of the bubble: a dimmer, warmer, flipped copy at the lower right
    const B = A + Math.PI;
    marks.push({ path: lune(B - 0.5, B + 0.42, 0.88, 0.09), grad: dg(B, 0.95, 0.6, [[0, 'rgba(255,228,190,0.38)'], [1, 'rgba(255,228,190,0)']]), clip: ci });
    // crisp pin-point highlight
    if (b.r > 22) marks.push({ circ: [b.x + Math.cos(A + 0.1) * R * 0.74, b.y + Math.sin(A + 0.1) * R * 0.74, Math.max(1.3, R * 0.03)], color: '#ffffff', alpha: 0.9, clip: ci });
    // thin bright rim
    marks.push({ path: clips[ci], color: '#ffffff', stroke: 0.8, alpha: 0.35 });
  }

  for (const g of s.rings) {
    const k = g.t / g.life;
    marks.push({ circ: [g.x, g.y, g.r * (1 + 0.28 * k)], color: '#dff2ff', stroke: 1.6 * (1 - k) + 0.4, alpha: 0.5 * (1 - k) });
  }
  for (const h of s.shards) {
    const k = h.t / h.life, c = filmRGB(180 + (h.hue % 520));
    const len = 18 * h.len * (1 + 0.4 * k);
    const dx = Math.cos(h.ang) * len, dy = Math.sin(h.ang) * len;
    marks.push({ path: `M${f1(h.x - dx)} ${f1(h.y - dy)}Q${f1(h.x + dy * 0.45)} ${f1(h.y - dx * 0.45)} ${f1(h.x + dx)} ${f1(h.y + dy)}`, color: `rgb(${c[0]},${c[1]},${c[2]})`, stroke: 1.6, cap: 'round', alpha: 0.85 * (1 - k) });
  }
  for (const d of s.drops) {
    const k = d.t / d.life, a = 1 - k * k;
    const sp = Math.hypot(d.vx, d.vy), sx = d.vx / (sp || 1), sy = d.vy / (sp || 1), tail = Math.min(7, sp * 0.014);
    if (tail > 1.5) marks.push({ path: `M${f1(d.x - sx * tail)} ${f1(d.y - sy * tail)}L${f1(d.x)} ${f1(d.y)}`, color: '#cfe8f7', stroke: d.r * 1.3, cap: 'round', alpha: 0.28 * a });
    marks.push({ circ: [d.x, d.y, d.r], color: '#cfe8f7', alpha: 0.62 * a });
    marks.push({ circ: [d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.38], color: '#ffffff', alpha: 0.9 * a });
  }
  return { marks, clips };
}
