// Storm Rod: a charged wand that sheds fractal lightning toward brass ground
// rods. The solver is the dielectric breakdown model (Niemeyer-Pietronero-
// Wiesmann 1984): the discharge channel is held at potential 0, the rods at 1,
// the Laplace field between them is relaxed by SOR, and the channel grows one
// cell at a time into a boundary cell chosen with probability proportional to
// phi^eta. That single rule produces real Lichtenberg-figure branching. The
// solver is plain TypeScript. It feeds the native Skia renderer and the web
// preview the same drawing list, so both look the same.
export const SR_W = 320;
export const SR_H = 440;
const CELL = 5;
const GW = SR_W / CELL; // 64
const GH = SR_H / CELL; // 88
const STEP = 1 / 120;
const ROD_TIP_Y = 366;
const ROD_BASE_Y = 406;
const ROD_XS = [70, 160, 250];
const SWEEPS = 14;   // SOR sweeps per growth step; the field is warm-started
const RATE = 150;    // growth steps per second at speed 1

/** Everything the storm lets you tune. All fields are optional and can change while it runs. */
export type StormOptions = {
  /** Colour of the arc's glow, as hex. The white-hot core is drawn over it. */
  arc: string;
  /** Branching exponent eta, 0.5 to 2.5. Low eta grows a bushy tree, high eta a sparse, direct one. */
  eta: number;
  /** Growth speed, 0.4 to 2. */
  speed: number;
  /** Draw the chrome wand sphere at the electrode. */
  wand: boolean;
};
export const STORM_DEFAULTS: StormOptions = { arc: '#8f7bff', eta: 1, speed: 1, wand: true };
export const STORM_PRESETS: Record<string, Partial<StormOptions>> = {
  violet: {},
  azure: { arc: '#5db4ff' },
  jade: { arc: '#5dffa8' },
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();
const clampOpt = (o: Partial<StormOptions>): Partial<StormOptions> => {
  const r: Partial<StormOptions> = { ...o };
  const v = r.eta; if (v !== undefined) r.eta = typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0.5, 2.5) : STORM_DEFAULTS.eta;
  const w = r.speed; if (w !== undefined) r.speed = typeof w === 'number' && Number.isFinite(w) ? clamp(w, 0.4, 2) : STORM_DEFAULTS.speed;
  return r;
};

export type Storm = {
  t: number; acc: number; rng: number; o: StormOptions;
  phi: Float32Array; chan: Uint8Array; ground: Uint8Array;
  parent: Int32Array; rank: Int32Array; order: number[];
  cand: number[]; candPos: Int32Array;
  growAcc: number; fade: number; flash: number;
  strikeAt: { x: number; y: number } | null;
  wand: { x: number; y: number; down: boolean };
  touched: boolean;
  counts: Int32Array;
  events: string[];
};
export type SrGrad = { radial?: boolean; radius?: number; x0: number; y0: number; x1: number; y1: number; stops: [number, string][] };
export type SrMark = { path?: string; rect?: [number, number, number, number, number]; circ?: [number, number, number]; color?: string; grad?: SrGrad; alpha?: number; stroke?: number; cap?: 'round' | 'butt'; clip?: number[]; evenodd?: boolean };
export type SrScene = { marks: SrMark[]; clips: string[] };

function rand(s: Storm) { // mulberry32
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const cellAt = (x: number, y: number) => clamp(Math.floor(y / CELL), 1, GH - 2) * GW + clamp(Math.floor(x / CELL), 1, GW - 2);
const cellX = (i: number) => (i % GW) * CELL + CELL / 2;
const cellY = (i: number) => Math.floor(i / GW) * CELL + CELL / 2;

function markGround(s: Storm) {
  s.ground.fill(0);
  for (const rx of ROD_XS) {
    const c0 = clamp(Math.floor((rx - 3) / CELL), 0, GW - 1), c1 = clamp(Math.floor((rx + 3) / CELL), 0, GW - 1);
    const r0 = clamp(Math.floor(ROD_TIP_Y / CELL), 0, GH - 1), r1 = clamp(Math.floor(ROD_BASE_Y / CELL), 0, GH - 1);
    for (let y = r0; y <= r1; y++) for (let x = c0; x <= c1; x++) s.ground[y * GW + x] = 1;
  }
}

export function createStorm(seed = 11, options: Partial<StormOptions> = {}): Storm {
  const o: StormOptions = { ...STORM_DEFAULTS, ...clampOpt(options) };
  const s: Storm = {
    t: 0, acc: 0, rng: seed, o,
    phi: new Float32Array(GW * GH), chan: new Uint8Array(GW * GH), ground: new Uint8Array(GW * GH),
    parent: new Int32Array(GW * GH).fill(-1), rank: new Int32Array(GW * GH).fill(-1), order: [],
    cand: [], candPos: new Int32Array(GW * GH).fill(-1),
    growAcc: 0, fade: 1, flash: 0, strikeAt: null,
    wand: { x: SR_W / 2, y: 96, down: false }, touched: false,
    counts: new Int32Array(GW * GH),
    events: [],
  };
  markGround(s);
  seedAt(s, s.wand.x, s.wand.y); // attract mode: the parked wand is already live
  return s;
}

/** Change any option while the storm runs. Out-of-range values are clamped. */
export function stormSetOptions(s: Storm, patch: Partial<StormOptions>) {
  s.o = { ...s.o, ...clampOpt(patch) } as StormOptions;
}

export function takeStormEvents(s: Storm) { const e = s.events; s.events = []; return e; }

function addCand(s: Storm, i: number) {
  if (s.candPos[i] !== -1 || s.chan[i] || s.ground[i]) return;
  s.candPos[i] = s.cand.length; s.cand.push(i);
}
function removeCand(s: Storm, i: number) {
  const p = s.candPos[i]; if (p === -1) return;
  const last = s.cand.pop() as number;
  if (last !== i) { s.cand[p] = last; s.candPos[last] = p; }
  s.candPos[i] = -1;
}

function clearChannel(s: Storm) {
  for (const i of s.order) { s.chan[i] = 0; s.parent[i] = -1; s.rank[i] = -1; }
  s.order = []; s.cand = []; s.candPos.fill(-1);
}

function seedAt(s: Storm, x: number, y: number) {
  clearChannel(s);
  const root = cellAt(x, y);
  s.chan[root] = 1; s.rank[root] = 0; s.order.push(root);
  for (const nb of NBS(s, root)) if (nb >= 0) addCand(s, nb);
  for (let k = 0; k < 70; k++) sweep(s); // cold start: solve the field fully once
  s.fade = 1;
}

/** One SOR sweep of the Laplace field: channel pinned to 0, rods pinned to 1. */
function sweep(s: Storm) {
  const { phi, chan, ground } = s;
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      if (chan[i]) { phi[i] = 0; continue; }
      if (ground[i]) { phi[i] = 1; continue; }
      const l = x > 0 ? phi[i - 1] : phi[i], r = x < GW - 1 ? phi[i + 1] : phi[i];
      const u = y > 0 ? phi[i - GW] : phi[i], d = y < GH - 1 ? phi[i + GW] : phi[i];
      phi[i] = clamp(phi[i] + 1.8 * ((l + r + u + d) / 4 - phi[i]), 0, 1);
    }
  }
}

const NBS = (s: Storm, i: number) => {
  const cx = i % GW, cy = Math.floor(i / GW);
  const l = cx > 0, r = cx < GW - 1, u = cy > 0, d = cy < GH - 1;
  return [l ? i - 1 : -1, r ? i + 1 : -1, u ? i - GW : -1, d ? i + GW : -1,
    u && l ? i - GW - 1 : -1, u && r ? i - GW + 1 : -1, d && l ? i + GW - 1 : -1, d && r ? i + GW + 1 : -1];
};

/** One DBM growth step: relax the field, then add one boundary cell with probability phi^eta. */
function grow(s: Storm) {
  if (s.cand.length === 0) return;
  for (let k = 0; k < SWEEPS; k++) sweep(s);
  const eta = s.o.eta;
  let tot = 0;
  for (const c of s.cand) tot += Math.pow(s.phi[c], eta);
  if (tot <= 0) return;
  let r = rand(s) * tot, pick = s.cand[s.cand.length - 1];
  for (const c of s.cand) { r -= Math.pow(s.phi[c], eta); if (r <= 0) { pick = c; break; } }
  // The new cell grows out of its newest channel neighbour: arcs fork at tips, not mid-trunk.
  let parent = -1, prank = -1, struck = -1;
  for (const nb of NBS(s, pick)) {
    if (nb < 0) continue;
    if (s.chan[nb] && s.rank[nb] > prank) { parent = nb; prank = s.rank[nb]; }
    if (s.ground[nb]) struck = nb;
  }
  if (parent === -1) return;
  s.chan[pick] = 1; s.parent[pick] = parent; s.rank[pick] = s.order.length; s.order.push(pick);
  removeCand(s, pick);
  for (const nb of NBS(s, pick)) if (nb >= 0) addCand(s, nb);
  if (struck >= 0) { // the channel touched a rod: strike
    s.flash = 1;
    s.strikeAt = { x: cellX(struck), y: cellY(struck) };
    s.events.push('strike');
  }
}

/** Press to place the wand: the arc restrikes from your finger. */
export function stormTouch(s: Storm, x: number, y: number) {
  s.touched = true;
  s.wand.down = true; s.wand.x = clamp(x, 8, SR_W - 8); s.wand.y = clamp(y, 8, SR_H - 8);
  if (s.flash <= 0) seedAt(s, s.wand.x, s.wand.y);
}

/** Drag the wand. Move it fast and the channel tears free and restrikes at the new spot. */
export function stormMove(s: Storm, x: number, y: number) {
  s.wand.x = clamp(x, 8, SR_W - 8); s.wand.y = clamp(y, 8, SR_H - 8);
  if (!s.wand.down || s.flash > 0) return;
  const root = s.order[0];
  if (root === undefined || Math.hypot(cellX(root) - s.wand.x, cellY(root) - s.wand.y) > CELL * 3.2) {
    seedAt(s, s.wand.x, s.wand.y);
    s.events.push('restrike');
  }
}

/** Lift the wand: the channel fades out and the stage stays dark until the next touch. */
export function stormRelease(s: Storm) { s.wand.down = false; }

/** Restrike button: clear the channel and grow a fresh one from the wand. */
export function stormRestrike(s: Storm) {
  s.flash = 0;
  seedAt(s, s.wand.x, s.wand.y);
  s.events.push('restrike');
}

function substep(s: Storm, dt: number) {
  s.t += dt;
  const active = s.wand.down || !s.touched; // attract mode until the first touch
  if (s.flash > 0) { // strike holds, then decays and reseeds
    s.flash -= dt / 0.55;
    if (s.flash <= 0) { s.flash = 0; seedAt(s, s.wand.x, s.wand.y); }
    return;
  }
  if (!active) { s.fade = Math.max(0, s.fade - dt / 0.5); return; }
  s.fade = Math.min(1, s.fade + dt / 0.3);
  s.growAcc += dt * RATE * s.o.speed;
  let steps = Math.floor(s.growAcc);
  s.growAcc -= steps;
  steps = Math.min(steps, 5);
  for (let k = 0; k < steps && s.flash <= 0; k++) grow(s);
}

export function stepStorm(s: Storm, dt: number, reduced = false) {
  s.acc += Math.min(0.05, dt) * (reduced ? 0.55 : 1);
  while (s.acc >= STEP) { s.acc -= STEP; substep(s, STEP); }
}

/** Channel length in cells, for tests and tuning. */
export function stormLength(s: Storm) { return s.order.length; }

/** Trunk thickness per cell: 1 plus the number of channel cells below it. */
function computeCounts(s: Storm) {
  s.counts.fill(0);
  for (let k = s.order.length - 1; k >= 0; k--) {
    const i = s.order[k];
    s.counts[i] += 1;
    const p = s.parent[i];
    if (p >= 0) s.counts[p] += s.counts[i];
  }
}

const mix = (a: string, b: string, t: number) => {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const na = parseInt(pa[1], 16), nb = parseInt(pb[1], 16);
  const ch = (sh: number) => Math.round(((na >> sh & 255) * (1 - t) + (nb >> sh & 255) * t));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

const ellipsePath = (cx: number, cy: number, rx: number, ry: number) => {
  const k = 0.5523;
  return `M${f2(cx - rx)} ${f2(cy)}C${f2(cx - rx)} ${f2(cy - ry * k)} ${f2(cx - rx * k)} ${f2(cy - ry)} ${f2(cx)} ${f2(cy - ry)}C${f2(cx + rx * k)} ${f2(cy - ry)} ${f2(cx + rx)} ${f2(cy - ry * k)} ${f2(cx + rx)} ${f2(cy)}C${f2(cx + rx)} ${f2(cy + ry * k)} ${f2(cx + rx * k)} ${f2(cy + ry)} ${f2(cx)} ${f2(cy + ry)}C${f2(cx - rx * k)} ${f2(cy + ry)} ${f2(cx - rx)} ${f2(cy + ry * k)} ${f2(cx - rx)} ${f2(cy)}Z`;
};

export function stormScene(s: Storm): SrScene {
  const marks: SrMark[] = [];
  const o = s.o;
  const fl = Math.max(0, s.flash);
  // Night sky and a flash that washes the whole stage when the strike lands.
  marks.push({ rect: [0, 0, SR_W, SR_H, 0], grad: { x0: 0, y0: 0, x1: 0, y1: SR_H, stops: [[0, mix('#1b2033', '#7f8fc9', fl * 0.7)], [0.55, mix('#10142a', '#aab6e8', fl * 0.7)], [1, mix('#07080f', '#e8ecff', fl * 0.75)]] } });
  // Distant rain streaks, barely there, drifting.
  for (let k = 0; k < 14; k++) {
    const rx = ((k * 97 + 31) % 320), ry = ((k * 61 + s.t * 130) % 470) - 15;
    marks.push({ path: `M${f2(rx)} ${f2(ry)}l${f2(-2.5)} ${f2(11)}`, stroke: 1, color: '#aebaff', alpha: 0.05 + fl * 0.1 });
  }
  // Floor.
  marks.push({ rect: [0, ROD_BASE_Y + 14, SR_W, SR_H - ROD_BASE_Y - 14, 0], color: mix('#0a0c14', '#c9d2f2', fl * 0.6) });
  // Brass ground rods with a strike glow at the hit rod.
  for (const rx of ROD_XS) {
    const hit = s.strikeAt && Math.abs(s.strikeAt.x - rx) < 14 ? fl : 0;
    if (hit > 0) marks.push({ path: ellipsePath(rx, ROD_TIP_Y + 2, 26 + 22 * hit, 18 + 16 * hit), grad: { radial: true, x0: rx, y0: ROD_TIP_Y + 2, radius: 44, x1: 0, y1: 0, stops: [[0, '#ffffff'], [0.35, o.arc], [1, '#00000000']] }, alpha: hit });
    marks.push({ rect: [rx - 3, ROD_TIP_Y, 6, ROD_BASE_Y - ROD_TIP_Y, 3], grad: { x0: rx - 3, y0: 0, x1: rx + 3, y1: 0, stops: [[0, mix('#8a6d3b', '#ffffff', hit * 0.6)], [0.4, mix('#e8c876', '#ffffff', hit * 0.6)], [1, mix('#5e4a26', '#dde4ff', hit * 0.6)]] } });
    marks.push({ path: `M${f2(rx)} ${f2(ROD_TIP_Y - 6)}L${f2(rx - 3.5)} ${f2(ROD_TIP_Y + 1)}L${f2(rx + 3.5)} ${f2(ROD_TIP_Y + 1)}Z`, color: mix('#f4dfa0', '#ffffff', hit * 0.7) });
    marks.push({ rect: [rx - 9, ROD_BASE_Y, 18, 8, 3], color: mix('#3d3f4a', '#e8ecff', fl * 0.5) });
  }
  // The discharge: each channel cell is a segment to its parent, drawn three
  // times: a wide soft glow, the arc colour, and a white-hot core. Thickness
  // follows the trunk count, so the main channel reads as the leader.
  const len = s.order.length;
  if (len > 1) {
    computeCounts(s);
    const flick = 0.86 + 0.14 * Math.sin(s.t * 47) * Math.sin(s.t * 31 + 1.7); // mains-style flicker
    const bright = s.fade * (0.75 + fl * 0.6) * flick;
    // Each segment is split at a hashed midpoint: the grid disappears and the
    // arc reads as jagged lightning.
    const jit = (i: number) => ((Math.imul(i, 2654435761) >>> 8) % 1000) / 1000 - 0.5;
    for (const pass of [0, 1, 2]) {
      let d = '';
      for (let k = 1; k < len; k++) {
        const i = s.order[k], p = s.parent[i];
        const w = s.counts[i];
        if (pass === 0 && w < 3) continue;   // glow only where real current flows
        const x1 = cellX(p), y1 = cellY(p), x2 = cellX(i), y2 = cellY(i);
        const mx = (x1 + x2) / 2 + jit(i) * 4.5, my = (y1 + y2) / 2 + jit(i * 7 + 3) * 4.5;
        d += `M${f2(x1)} ${f2(y1)}L${f2(mx)} ${f2(my)}L${f2(x2)} ${f2(y2)}`;
      }
      if (!d) continue;
      if (pass === 0) marks.push({ path: d, stroke: 7, cap: 'round', color: o.arc, alpha: 0.3 * bright });
      else if (pass === 1) marks.push({ path: d, stroke: 2.4, cap: 'round', color: mix(o.arc, '#ffffff', 0.3 + fl * 0.5), alpha: 0.9 * bright });
      else marks.push({ path: d, stroke: 1.1, cap: 'round', color: '#ffffff', alpha: bright });
    }
  }
  // The wand: a chrome sphere with a live corona.
  const wx = s.wand.x, wy = s.wand.y;
  const showWand = o.wand && (s.wand.down || !s.touched);
  if (showWand) {
    marks.push({ path: ellipsePath(wx, wy, 16, 16), grad: { radial: true, x0: wx, y0: wy, radius: 16, x1: 0, y1: 0, stops: [[0, mix(o.arc, '#ffffff', 0.5)], [1, '#00000000']] }, alpha: 0.5 * s.fade + fl * 0.4 });
    marks.push({ circ: [wx, wy, 9], grad: { radial: true, x0: wx - 3, y0: wy - 3.5, radius: 12, x1: 0, y1: 0, stops: [[0, '#f5f7fa'], [0.45, '#9aa3ae'], [1, '#3a4048']] } });
    marks.push({ circ: [wx, wy, 9], stroke: 1, color: '#23262e', alpha: 0.9 });
    marks.push({ circ: [wx - 3, wy - 3.5, 2.1], color: '#ffffff', alpha: 0.95 });
  }
  if (fl > 0) marks.push({ rect: [0, 0, SR_W, SR_H, 0], color: '#ffffff', alpha: fl * 0.28 });
  return { marks, clips: [] };
}
