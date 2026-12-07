// Storm Rod: a charged wand that sheds real lightning toward brass ground
// rods. The discharge is the dielectric breakdown model (Niemeyer-Pietronero-
// Wiesmann 1984): the channel is held at potential 0, the rods at 1, the
// Laplace field between them is relaxed by warm-started SOR, and the channel
// grows into boundary cells with probability proportional to phi^eta. Growth
// runs in fast bursts, so the stepped leader crosses in a fraction of a
// second; contact fires a return stroke that races back up the tree, then an
// afterglow with dart leaders, like a real flash. Plain TypeScript: the same
// drawing list feeds the native Skia renderer and the web preview.
export const SR_W = 320;
export const SR_H = 440;
const CELL = 5;
const GW = SR_W / CELL; // 64
const GH = SR_H / CELL; // 88
const STEP = 1 / 120;
const ROD_TIP_Y = 366;
const ROD_BASE_Y = 406;
const ROD_XS = [70, 160, 250];
const SWEEPS = 14;     // SOR sweeps per growth step; the field is warm-started
const RATE = 480;      // leader growth, cells per second at speed 1
const RET_SPEED = 2600; // return stroke front, px per second along the tree
const AFTER_T = 1.15;  // afterglow duration, seconds
const MAX_CELLS = 1600; // a leader that cannot connect decays and restrikes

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

export type StormPhase = 'leader' | 'return' | 'afterglow';
export type Storm = {
  t: number; acc: number; rng: number; o: StormOptions;
  phi: Float32Array; chan: Uint8Array; ground: Uint8Array;
  parent: Int32Array; rank: Int32Array; order: number[];
  rootDist: Float32Array; age: Float32Array; retBright: Uint8Array;
  cand: number[]; candPos: Int32Array;
  growAcc: number; fade: number; flash: number;
  phase: StormPhase; retFront: number; maxDist: number; afterT: number; lastDart: number; reseedT: number;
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
    rootDist: new Float32Array(GW * GH), age: new Float32Array(GW * GH), retBright: new Uint8Array(GW * GH),
    cand: [], candPos: new Int32Array(GW * GH).fill(-1),
    growAcc: 0, fade: 1, flash: 0,
    phase: 'leader', retFront: 0, maxDist: 0, afterT: 0, lastDart: 0, reseedT: 0,
    strikeAt: null,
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
  for (const i of s.order) { s.chan[i] = 0; s.parent[i] = -1; s.rank[i] = -1; s.retBright[i] = 0; }
  s.order = []; s.cand = []; s.candPos.fill(-1);
}

function seedAt(s: Storm, x: number, y: number) {
  clearChannel(s);
  const root = cellAt(x, y);
  s.chan[root] = 1; s.rank[root] = 0; s.order.push(root);
  s.rootDist[root] = 0; s.age[root] = s.t; s.maxDist = 0;
  for (const nb of NBS(s, root)) if (nb >= 0) addCand(s, nb);
  for (let k = 0; k < 70; k++) sweep(s); // cold start: solve the field fully once
  s.fade = 1; s.phase = 'leader';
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
  const diag = Math.abs(pick - parent) !== 1 && Math.abs(pick - parent) !== GW;
  s.chan[pick] = 1; s.parent[pick] = parent; s.rank[pick] = s.order.length; s.order.push(pick);
  s.rootDist[pick] = s.rootDist[parent] + (diag ? CELL * 1.4143 : CELL);
  if (s.rootDist[pick] > s.maxDist) s.maxDist = s.rootDist[pick];
  s.age[pick] = s.t;
  removeCand(s, pick);
  for (const nb of NBS(s, pick)) if (nb >= 0) addCand(s, nb);
  if (struck >= 0) { // contact: fire the return stroke back up the tree
    s.phase = 'return';
    s.retFront = 0; s.flash = 2.3;
    s.strikeAt = { x: cellX(struck), y: cellY(struck) };
    computeCounts(s);
    s.events.push('strike');
  }
}

/** Press to place the wand: the arc restrikes from your finger. */
export function stormTouch(s: Storm, x: number, y: number) {
  s.touched = true;
  s.wand.down = true; s.wand.x = clamp(x, 8, SR_W - 8); s.wand.y = clamp(y, 8, SR_H - 8);
  if (s.phase === 'leader') seedAt(s, s.wand.x, s.wand.y);
}

/** Drag the wand. Move it fast and the channel tears free and restrikes at the new spot. */
export function stormMove(s: Storm, x: number, y: number) {
  s.wand.x = clamp(x, 8, SR_W - 8); s.wand.y = clamp(y, 8, SR_H - 8);
  if (!s.wand.down || s.phase !== 'leader') return;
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
  if (s.phase === 'return') { // the return stroke races from the rod back to the wand
    s.retFront += RET_SPEED * s.o.speed * dt;
    for (const i of s.order) if (s.rootDist[i] <= s.retFront) s.retBright[i] = 1;
    s.flash = Math.max(0, s.flash - dt * 3.2);
    if (s.retFront >= s.maxDist + CELL * 4) { s.phase = 'afterglow'; s.afterT = AFTER_T; s.lastDart = 0; }
    return;
  }
  if (s.phase === 'afterglow') { // cooling channel, with dart leaders re-striking the path
    s.afterT -= dt;
    s.lastDart += dt;
    if (s.lastDart > 0.24) { s.lastDart = 0; s.flash = Math.max(s.flash, 0.85); s.events.push('dart'); }
    s.flash = Math.max(0, s.flash - dt * 4.2);
    if (s.afterT <= 0) { clearChannel(s); s.phase = 'leader'; s.reseedT = 0.3; }
    return;
  }
  if (s.reseedT > 0) { // brief quiet between flashes
    s.reseedT -= dt;
    if (s.reseedT <= 0 && active) seedAt(s, s.wand.x, s.wand.y);
    return;
  }
  if (!active) { s.fade = Math.max(0, s.fade - dt / 0.5); return; }
  s.fade = Math.min(1, s.fade + dt / 0.3);
  s.growAcc += dt * RATE * s.o.speed; // burst growth: the leader crosses in a fraction of a second
  const steps = Math.min(10, Math.floor(s.growAcc));
  s.growAcc -= steps;
  for (let k = 0; k < steps && s.phase === 'leader'; k++) {
    grow(s);
    if (s.order.length >= MAX_CELLS) { seedAt(s, s.wand.x, s.wand.y); s.events.push('restrike'); break; }
  }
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
  const fl = Math.min(1.6, Math.max(0, s.flash)); // return-stroke brightness; can exceed 1
  const skyL = Math.min(1, fl * 0.55);            // thunder-flash sky illumination
  marks.push({ rect: [0, 0, SR_W, SR_H, 0], grad: { x0: 0, y0: 0, x1: 0, y1: SR_H, stops: [[0, mix('#1b2033', '#93a3d8', skyL)], [0.55, mix('#10142a', '#b9c4ea', skyL)], [1, mix('#07080f', '#eef1ff', skyL)]] } });
  for (let k = 0; k < 14; k++) { // distant rain, drifting
    const rx = ((k * 97 + 31) % 320), ry = ((k * 61 + s.t * 130) % 470) - 15;
    marks.push({ path: `M${f2(rx)} ${f2(ry)}l${f2(-2.5)} ${f2(11)}`, stroke: 1, color: '#aebaff', alpha: 0.05 + skyL * 0.12 });
  }
  marks.push({ rect: [0, ROD_BASE_Y + 14, SR_W, SR_H - ROD_BASE_Y - 14, 0], color: mix('#0a0c14', '#ccd5f2', skyL * 0.9) });
  for (const rx of ROD_XS) { // brass ground rods; the hit rod keeps glowing into the afterglow
    const hit = s.strikeAt && Math.abs(s.strikeAt.x - rx) < 14 ? Math.min(1, fl * (0.4 + 0.6 * (s.phase === 'afterglow' ? s.afterT / AFTER_T : 1))) : 0;
    if (hit > 0.02) marks.push({ path: ellipsePath(rx, ROD_TIP_Y + 2, 26 + 24 * hit, 18 + 18 * hit), grad: { radial: true, x0: rx, y0: ROD_TIP_Y + 2, radius: 48, x1: 0, y1: 0, stops: [[0, '#ffffff'], [0.35, o.arc], [1, '#00000000']] }, alpha: hit });
    marks.push({ rect: [rx - 3, ROD_TIP_Y, 6, ROD_BASE_Y - ROD_TIP_Y, 3], grad: { x0: rx - 3, y0: 0, x1: rx + 3, y1: 0, stops: [[0, mix('#8a6d3b', '#ffffff', hit * 0.6)], [0.4, mix('#e8c876', '#ffffff', hit * 0.6)], [1, mix('#5e4a26', '#dde4ff', hit * 0.6)]] } });
    marks.push({ path: `M${f2(rx)} ${f2(ROD_TIP_Y - 6)}L${f2(rx - 3.5)} ${f2(ROD_TIP_Y + 1)}L${f2(rx + 3.5)} ${f2(ROD_TIP_Y + 1)}Z`, color: mix('#f4dfa0', '#ffffff', hit * 0.7) });
    marks.push({ rect: [rx - 9, ROD_BASE_Y, 18, 8, 3], color: mix('#3d3f4a', '#e8ecff', skyL * 0.5) });
  }
  // The discharge. Three passes per taper class: a wide bloom, the arc colour,
  // and a white-hot core. Width decays with the square root of the downstream
  // cell count, so the leader trunk reads thickest and twigs taper to filaments.
  const len = s.order.length;
  if (len > 1) {
    computeCounts(s);
    const flick = 0.85 + 0.15 * Math.sin(s.t * 47) * Math.sin(s.t * 31 + 1.7);
    const dim = s.phase === 'afterglow'
      ? (0.2 + 0.8 * (s.afterT / AFTER_T)) * flick + fl * 0.25
      : 0.6 * s.fade * flick;
    const hot = s.phase === 'return' ? 1.5 : dim;
    const widths = [1.4, 1.9, 2.5, 3.2, 4.2];
    const clsOf = (c: number) => { const w = Math.sqrt(c); return w < 1.5 ? 0 : w < 2.6 ? 1 : w < 4.5 ? 2 : w < 8 ? 3 : 4; };
    const jit = (i: number) => ((Math.imul(i, 2654435761) >>> 8) % 1000) / 1000 - 0.5;
    const buckets = new Map<string, { d: string; stroke: number; color: string; alpha: number }>();
    let front = -1;
    for (let k = 1; k < len; k++) {
      const i = s.order[k], p = s.parent[i];
      const cls = clsOf(s.counts[i]);
      const swept = s.retBright[i] > 0;
      if (swept && (front < 0 || s.rootDist[i] > s.rootDist[front])) front = i;
      if (s.phase === 'leader' && s.counts[i] < 3) continue; // twigs show no bloom
      const x1 = cellX(p), y1 = cellY(p), x2 = cellX(i), y2 = cellY(i);
      const mx = (x1 + x2) / 2 + jit(i) * 4.5, my = (y1 + y2) / 2 + jit(i * 7 + 3) * 4.5;
      const seg = `M${f2(x1)} ${f2(y1)}L${f2(mx)} ${f2(my)}L${f2(x2)} ${f2(y2)}`;
      const isTip = s.phase === 'leader' && s.t - s.age[i] < 0.22; // fresh tips crackle brighter
      for (const pass of [0, 1, 2]) {
        if (pass === 2 && s.phase === 'return' && !swept) continue; // core follows the return front
        const base = s.phase === 'return' ? (swept ? hot : dim) : (isTip ? Math.min(1.4, dim * 1.9) : (pass === 0 ? dim : Math.max(dim, hot * 0.9)));
        if (pass === 0 && base < 0.05) continue;
        const key = pass + '|' + cls + '|' + (swept ? 1 : 0) + '|' + (isTip ? 1 : 0);
        let b = buckets.get(key);
        if (!b) {
          const w = widths[cls];
          b = pass === 0
            ? { d: '', stroke: w * 3.4, color: o.arc, alpha: clamp(0.3 * base, 0, 0.5) }
            : pass === 1
              ? { d: '', stroke: w, color: mix(o.arc, '#ffffff', clamp(0.3 + fl * 0.35, 0, 0.85)), alpha: clamp(0.88 * base, 0, 1) }
              : { d: '', stroke: Math.max(0.7, w * 0.45), color: '#ffffff', alpha: clamp(base, 0, 1) };
          buckets.set(key, b);
        }
        b.d += seg;
      }
    }
    buckets.forEach(b => { if (b.d) marks.push({ path: b.d, stroke: b.stroke, cap: 'round', color: b.color, alpha: b.alpha }); });
    if (s.phase === 'return' && front >= 0) { // blinding bloom riding the return-stroke front
      marks.push({ path: ellipsePath(cellX(front), cellY(front), 34, 34), grad: { radial: true, x0: cellX(front), y0: cellY(front), radius: 36, x1: 0, y1: 0, stops: [[0, '#ffffff'], [0.4, mix(o.arc, '#ffffff', 0.5)], [1, '#00000000']] }, alpha: Math.min(1, fl * 0.75) });
    }
  }
  const wx = s.wand.x, wy = s.wand.y;
  if (o.wand && (s.wand.down || !s.touched)) { // chrome wand with a live corona
    marks.push({ path: ellipsePath(wx, wy, 16 + fl * 10, 16 + fl * 10), grad: { radial: true, x0: wx, y0: wy, radius: 16 + fl * 10, x1: 0, y1: 0, stops: [[0, mix(o.arc, '#ffffff', 0.5)], [1, '#00000000']] }, alpha: clamp(0.5 * s.fade + fl * 0.4, 0, 1) });
    marks.push({ circ: [wx, wy, 9], grad: { radial: true, x0: wx - 3, y0: wy - 3.5, radius: 12, x1: 0, y1: 0, stops: [[0, '#f5f7fa'], [0.45, '#9aa3ae'], [1, '#3a4048']] } });
    marks.push({ circ: [wx, wy, 9], stroke: 1, color: '#23262e', alpha: 0.9 });
    marks.push({ circ: [wx - 3, wy - 3.5, 2.1], color: '#ffffff', alpha: 0.95 });
  }
  if (s.strikeAt && fl > 0.05) marks.push({ path: ellipsePath(s.strikeAt.x, s.strikeAt.y, 60 * fl + 30, 44 * fl + 24), grad: { radial: true, x0: s.strikeAt.x, y0: s.strikeAt.y, radius: 60 * fl + 30, x1: 0, y1: 0, stops: [[0, '#ffffff'], [0.35, o.arc], [1, '#00000000']] }, alpha: Math.min(1, fl * 0.6) });
  if (fl > 0) marks.push({ rect: [0, 0, SR_W, SR_H, 0], color: '#ffffff', alpha: Math.min(0.45, fl * 0.2) });
  return { marks, clips: [] };
}
