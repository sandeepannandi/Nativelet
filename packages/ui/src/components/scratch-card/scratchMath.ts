/* Scratch Card: the foil, the mask, the crumbs and the reveal, with no Skia and
 * no React in it.
 *
 * A promo card with a strip of grained foil over the code. A finger rubs the
 * foil away a coin-edge at a time, and the foil comes off as crumbs that fall
 * and settle on the card. Past sixty per cent cleared the rest of the strip
 * lifts off in one sweep from the left, the code sharpens as the front passes
 * over it, and the copy pill slides in under it.
 *
 * The strip is a per-cell mask rather than a shape that shrinks: 248 by 70
 * cells, one per layout point, each holding how much foil is left. A brush
 * stamp is a coin's edge - a centre disc with twelve smaller discs around it -
 * and a cell only comes away when the brush covers it and the grain there is
 * low enough, so the torn edge is ragged the way torn foil is. Nothing in here
 * draws; both renderers read the mask and the marks and draw them their own
 * way, and the tests walk the same state.
 *
 * No Math.random anywhere: a seeded generator keeps web, native and tests in
 * agreement frame for frame.
 */

export const SC_W = 320;
export const SC_H = 300;

/** The card. */
export const SC_CARD = { x: 20, y: 60, w: 280, h: 184, r: 18 };
/** The foil strip over the code. */
export const SC_FOIL = { x: 36, y: 118, w: 248, h: 70, r: 10 };
/** Baseline of the code under the foil. */
export const SC_CODE_Y = 161;
export const SC_CODE_SIZE = 20;
export const SC_CODE_LS = 2;
/** The copy pill, which is only there once the code is out. */
export const SC_COPY = { x: 114, y: 196, w: 92, h: 24, r: 12 };
/** The line under the card, and the hint under that. */
export const SC_FOOT_Y = 234;
export const SC_HINT_Y = 272;

/** Mask resolution: one cell per layout point. */
export const SC_CELL = 1;
export const SC_COLS = Math.round(SC_FOIL.w / SC_CELL);
export const SC_ROWS = Math.round(SC_FOIL.h / SC_CELL);

/** Fraction cleared at which the rest of the strip lifts off by itself. */
export const SC_LIFT_AT = 0.6;
/** How long that sweep takes, in seconds. */
export const SC_LIFT_TIME = 0.52;
/** How long the sheen takes to cross the card once the code is out. */
export const SC_SHEEN_TIME = 0.9;
/** How long the pill stays on "Copied". */
export const SC_COPIED_FOR = 1.8;
/** Coin-edge brush radius, in layout points. */
export const SC_BRUSH_R = 12;
/** Largest number of crumbs on the card at once. */
export const SC_MAX_CRUMBS = 110;
/** Floats per crumb: x, y, vx, vy, rotation, spin, size. */
export const SC_CRUMB_STRIDE = 7;

export type ScPhase = 'covered' | 'scratching' | 'lifting' | 'revealed';
export type ScEvent = 'rub' | 'lift' | 'reveal' | 'copy';

export type ScState = {
  /** Foil left per cell, 255 intact to 0 gone, row-major over the strip. */
  mask: Uint8Array;
  /** Cells counted as gone, and the total, for the progress fraction. */
  cleared: number;
  total: number;
  phase: ScPhase;
  /** Seconds since the component was made. */
  t: number;
  /** Seconds into the lift sweep. */
  liftT: number;
  /** How far the lift front has travelled across the strip, in points. */
  frontX: number;
  /** Seconds left on the "Copied" pill, or 0. */
  copyT: number;
  /** Seconds into the sheen, or -1 when it is not running. */
  sheenT: number;
  /** How visible the hint under the card is, 1 to 0. */
  hint: number;
  /** Crumbs, SC_CRUMB_STRIDE floats each. */
  crumbs: Float32Array;
  crumbCount: number;
  /** The code under the foil. */
  code: string;
  /** Where the last stamp was, so a fast drag is a stroke and not dots. */
  lastX: number;
  lastY: number;
  hasLast: boolean;
  /** Seconds since the last rub was reported, for the haptic throttle. */
  rubAge: number;
  /** Foil came away since the last rub was reported. */
  rubHot: boolean;
  /** Something changed this step, so the renderer should rebuild the mask. */
  dirty: boolean;
  seed: number;
};

/** Deterministic noise in [0, 1) from a lattice point. */
export function scHash(x: number, y: number, salt: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Seeded generator, the same one every time for the same seed. */
export function scRand(state: { seed: number }): number {
  state.seed = (state.seed + 0x6d2b79f5) | 0;
  let t = state.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** The grain of the foil at a cell: fine per-cell noise over a slower ripple,
 *  so a torn edge breaks up over a few cells rather than pixel by pixel. */
export function scGrain(col: number, row: number): number {
  const fine = scHash(col, row, 17);
  const coarse = scHash(col >> 2, row >> 2, 29);
  return Math.min(1, Math.max(0, 0.68 * fine + 0.32 * coarse));
}

/** Smooth value noise, used for the wrinkle field in the foil texture. */
export function scValueNoise(x: number, y: number, scale: number, salt: number): number {
  const fx = x / scale;
  const fy = y / scale;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = scHash(x0, y0, salt);
  const b = scHash(x0 + 1, y0, salt);
  const c = scHash(x0, y0 + 1, salt);
  const d = scHash(x0 + 1, y0 + 1, salt);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A card code in four-four-four, from the seed and nothing else. */
export function scMakeCode(seed: number): string {
  const walk = { seed: seed ^ 0x1f3d5b79 };
  const out: string[] = [];
  for (let g = 0; g < 3; g++) {
    let group = '';
    for (let i = 0; i < 4; i++) group += CODE_ALPHABET[Math.floor(scRand(walk) * CODE_ALPHABET.length)];
    out.push(group);
  }
  return out.join(' ');
}

/** The coin-edge brush: a centre disc with twelve around it, as coverage per
 *  cell of the brush box. Built once per radius and shared. */
type Brush = { r: number; box: number; cover: Float32Array };

const brushes = new Map<number, Brush>();

export function scBrush(r: number): Brush {
  const hit = brushes.get(r);
  if (hit) return hit;
  const box = Math.ceil(r * 2) + 1;
  const half = (box - 1) / 2;
  const cover = new Float32Array(box * box);
  const discs: { x: number; y: number; r: number }[] = [{ x: 0, y: 0, r: r * 0.78 }];
  const ring = 12;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2;
    discs.push({ x: Math.cos(a) * r * 0.64, y: Math.sin(a) * r * 0.64, r: r * 0.42 });
  }
  for (let j = 0; j < box; j++) {
    for (let i = 0; i < box; i++) {
      const dx = i - half;
      const dy = j - half;
      let best = 0;
      for (const d of discs) {
        const dist = Math.hypot(dx - d.x, dy - d.y);
        if (dist >= d.r) continue;
        // a soft shoulder a third of the disc wide, so the edge is not a circle
        const c = Math.min(1, (d.r - dist) / (d.r * 0.34));
        if (c > best) best = c;
      }
      cover[j * box + i] = best;
    }
  }
  const brush = { r, box, cover };
  brushes.set(r, brush);
  return brush;
}

/** The strip starts as a full sheet, with its own edge already a little ragged:
 *  a torn-looking foil border rather than a clean rectangle. */
function paintEdge(state: ScState) {
  for (let row = 0; row < SC_ROWS; row++) {
    for (let col = 0; col < SC_COLS; col++) {
      const edge = Math.min(col, row, SC_COLS - 1 - col, SC_ROWS - 1 - row);
      if (edge > 2) continue;
      const g = scGrain(col, row);
      const bite = edge === 0 ? 0.35 : edge === 1 ? 0.55 : 0.78;
      if (g > bite) state.mask[row * SC_COLS + col] = 0;
    }
  }
}

export function scCreate(seed = 0x51c3a7, code?: string): ScState {
  const total = SC_COLS * SC_ROWS;
  const state: ScState = {
    mask: new Uint8Array(total).fill(255),
    cleared: 0,
    total,
    phase: 'covered',
    t: 0,
    liftT: 0,
    frontX: SC_FOIL.x,
    copyT: 0,
    sheenT: -1,
    hint: 1,
    crumbs: new Float32Array(SC_MAX_CRUMBS * SC_CRUMB_STRIDE),
    crumbCount: 0,
    code: code ?? scMakeCode(seed),
    lastX: 0,
    lastY: 0,
    hasLast: false,
    rubAge: 9,
    rubHot: false,
    dirty: true,
    seed,
  };
  paintEdge(state);
  state.cleared = countCleared(state);
  return state;
}

function countCleared(state: ScState): number {
  let n = 0;
  const m = state.mask;
  for (let i = 0; i < m.length; i++) if (m[i] < 128) n++;
  return n;
}

/** 0 covered, 1 every cell gone. */
export function scProgress(state: ScState): number {
  return state.cleared / state.total;
}

/** A new card: fresh foil and a new code, from a new seed. */
export function scReset(state: ScState, seed?: number) {
  const next = scCreate(seed ?? (Math.imul(state.seed, 1664525) + 1013904223) | 0);
  state.mask = next.mask;
  state.cleared = next.cleared;
  state.total = next.total;
  state.phase = 'covered';
  state.t = 0;
  state.liftT = 0;
  state.frontX = SC_FOIL.x;
  state.copyT = 0;
  state.sheenT = -1;
  state.hint = 1;
  state.crumbs = next.crumbs;
  state.crumbCount = 0;
  state.code = next.code;
  state.lastX = 0;
  state.lastY = 0;
  state.hasLast = false;
  state.rubAge = 9;
  state.rubHot = false;
  state.dirty = true;
  state.seed = next.seed;
}

function addCrumb(state: ScState, x: number, y: number, vx: number, vy: number, size: number) {
  let slot = state.crumbCount;
  if (slot >= SC_MAX_CRUMBS) {
    slot = SC_MAX_CRUMBS - 1;
    // recycle the oldest: shift the tail down by one so the newest is last
    state.crumbs.copyWithin(0, SC_CRUMB_STRIDE);
  } else {
    state.crumbCount++;
  }
  const k = slot * SC_CRUMB_STRIDE;
  state.crumbs[k] = x;
  state.crumbs[k + 1] = y;
  state.crumbs[k + 2] = vx;
  state.crumbs[k + 3] = vy;
  state.crumbs[k + 4] = scRand(state) * Math.PI * 2;
  state.crumbs[k + 5] = (scRand(state) - 0.5) * 14;
  state.crumbs[k + 6] = size;
}

/** One brush stamp at a point. Returns how many cells came away. */
export function scStamp(state: ScState, x: number, y: number, pushX = 0, pushY = 0): number {
  if (state.phase !== 'covered' && state.phase !== 'scratching') return 0;
  const brush = scBrush(SC_BRUSH_R);
  const half = (brush.box - 1) / 2;
  const cx = x - SC_FOIL.x;
  const cy = y - SC_FOIL.y;
  const c0 = Math.round(cx - half);
  const r0 = Math.round(cy - half);
  let gone = 0;
  let first = -1;
  for (let j = 0; j < brush.box; j++) {
    const row = r0 + j;
    if (row < 0 || row >= SC_ROWS) continue;
    for (let i = 0; i < brush.box; i++) {
      const col = c0 + i;
      if (col < 0 || col >= SC_COLS) continue;
      const cover = brush.cover[j * brush.box + i];
      if (cover <= 0) continue;
      const k = row * SC_COLS + col;
      if (state.mask[k] === 0) continue;
      const g = scGrain(col, row);
      // The grain sets how far into the shoulder the foil gives way, so the
      // torn edge breaks up over a few cells. Under the middle of the brush
      // the foil always goes, whatever the grain there.
      const reach = cover * (0.86 + 0.3 * g);
      if (reach <= 0.34) continue;
      const x = Math.min(1, Math.max(0, (reach - 0.34) / 0.52));
      const t = x * x * (3 - 2 * x);
      const want = 255 * (1 - t);
      if (want < state.mask[k]) {
        if (state.mask[k] >= 128 && want < 128) {
          gone++;
          state.cleared++;
        }
        state.mask[k] = want;
        if (first < 0) first = k;
      }
    }
  }
  if (gone > 0) {
    state.dirty = true;
    state.rubHot = true;
    state.hint = Math.max(0, state.hint - 0.5);
    if (state.phase === 'covered') state.phase = 'scratching';
    // crumbs come off the torn edge, thrown the way the finger is going
    if (first >= 0 && scRand(state) < 0.4) {
      const col = first % SC_COLS;
      const row = (first / SC_COLS) | 0;
      const n = gone > 6 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        addCrumb(
          state,
          SC_FOIL.x + col + (scRand(state) - 0.5) * 4,
          SC_FOIL.y + row + (scRand(state) - 0.5) * 4,
          pushX * 0.16 + (scRand(state) - 0.5) * 90,
          pushY * 0.16 - 40 - scRand(state) * 60,
          2.2 + scRand(state) * 2.2,
        );
      }
    }
  }
  state.lastX = x;
  state.lastY = y;
  state.hasLast = true;
  return gone;
}

/** A drag: stamps along the segment, spaced closer than the brush so the rub
 *  is a continuous streak rather than a row of dots. */
export function scStroke(state: ScState, x: number, y: number): number {
  const fromX = state.hasLast ? state.lastX : x;
  const fromY = state.hasLast ? state.lastY : y;
  const dx = x - fromX;
  const dy = y - fromY;
  const dist = Math.hypot(dx, dy);
  const step = SC_BRUSH_R * 0.34;
  const n = Math.max(1, Math.ceil(dist / step));
  let gone = 0;
  for (let i = 1; i <= n; i++) {
    const px = fromX + (dx * i) / n;
    const py = fromY + (dy * i) / n;
    gone += scStamp(state, px, py, dx, dy);
  }
  return gone;
}

/** Lift the rest of the foil now, for a screen reader or a Reduce Motion tap. */
export function scReveal(state: ScState, instant = false) {
  if (state.phase === 'revealed' || state.phase === 'lifting') return;
  state.phase = 'lifting';
  state.liftT = instant ? SC_LIFT_TIME : 0;
  state.frontX = instant ? SC_FOIL.x + SC_FOIL.w : SC_FOIL.x;
  if (instant) {
    state.mask.fill(0);
    state.cleared = state.total;
    state.phase = 'revealed';
    state.sheenT = 0;
    state.hint = 0;
    state.dirty = true;
  }
}

/** Take the code, if it is out. Returns null while the foil is still on. */
export function scCopy(state: ScState): string | null {
  if (state.phase !== 'revealed') return null;
  state.copyT = SC_COPIED_FOR;
  return state.code;
}

/** Is a point on the copy pill? */
export function scHitCopy(state: ScState, x: number, y: number): boolean {
  if (state.phase !== 'revealed') return false;
  return (
    x >= SC_COPY.x && x <= SC_COPY.x + SC_COPY.w && y >= SC_COPY.y && y <= SC_COPY.y + SC_COPY.h
  );
}

const easeInOut = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x));

/** One step of the clock: the lift sweep, the crumbs, the sheen, the pill and
 *  the hint. Returns the events worth a haptic tick. */
export function scStep(state: ScState, dt: number, slowMotion = false, reducedMotion = false): ScEvent[] {
  const events: ScEvent[] = [];
  const scale = slowMotion && !reducedMotion ? 0.35 : 1;
  const step = Math.min(0.05, Math.max(0, dt)) * scale;
  state.t += step;
  state.rubAge += step;
  if (state.rubHot && state.rubAge >= 0.06) {
    events.push('rub');
    state.rubAge = 0;
    state.rubHot = false;
  }

  // the hint fades as soon as the foil starts coming off
  if (state.hint > 0 && state.phase !== 'covered') state.hint = Math.max(0, state.hint - step * 2.6);

  // the rest of the strip lifts off in one sweep once enough is gone
  if (state.phase === 'scratching' && scProgress(state) >= SC_LIFT_AT) {
    state.phase = 'lifting';
    state.liftT = 0;
    state.frontX = SC_FOIL.x;
    events.push('lift');
  }
  if (state.phase === 'lifting') {
    state.liftT += reducedMotion ? SC_LIFT_TIME : step;
    const k = Math.min(1, state.liftT / SC_LIFT_TIME);
    state.frontX = SC_FOIL.x + SC_FOIL.w * easeInOut(k);
    const colLimit = Math.floor(state.frontX - SC_FOIL.x);
    for (let row = 0; row < SC_ROWS; row++) {
      const base = row * SC_COLS;
      for (let col = 0; col < colLimit; col++) {
        if (state.mask[base + col] !== 0) {
          state.mask[base + col] = 0;
          state.dirty = true;
        }
      }
    }
    state.cleared = countCleared(state);
    // the sheet sheds a little as it peels
    if (scRand(state) < 0.5) {
      const row = Math.floor(scRand(state) * SC_ROWS);
      addCrumb(
        state,
        state.frontX,
        SC_FOIL.y + row,
        40 + scRand(state) * 60,
        -30 - scRand(state) * 40,
        2.1 + scRand(state) * 2.1,
      );
    }
    if (k >= 1) {
      state.mask.fill(0);
      state.cleared = state.total;
      state.dirty = true;
      state.phase = 'revealed';
      state.hint = 0;
      state.sheenT = reducedMotion ? -1 : 0;
      events.push('reveal');
    }
  }

  // the sheen that crosses the card once the code is out
  if (state.sheenT >= 0) {
    state.sheenT += step;
    if (state.sheenT > SC_SHEEN_TIME) state.sheenT = -1;
  }

  // the pill drops back from "Copied"
  if (state.copyT > 0) {
    state.copyT = Math.max(0, state.copyT - step);
  }

  // crumbs: thrown off the edge, then falling and settling on the card
  const floorY = SC_CARD.y + SC_CARD.h - 3;
  const leftX = SC_CARD.x + 3;
  const rightX = SC_CARD.x + SC_CARD.w - 3;
  for (let s = 0; s < state.crumbCount; s++) {
    const k = s * SC_CRUMB_STRIDE;
    let x = state.crumbs[k];
    let y = state.crumbs[k + 1];
    let vx = state.crumbs[k + 2];
    let vy = state.crumbs[k + 3];
    if (vx === 0 && vy === 0 && y >= floorY) continue;
    vy += 640 * step;
    vx *= 1 - 1.9 * step;
    vy *= 1 - 0.35 * step;
    x += vx * step;
    y += vy * step;
    state.crumbs[k + 4] += state.crumbs[k + 5] * step;
    if (y >= floorY) {
      y = floorY;
      vy *= -0.28;
      vx *= 0.62;
      state.crumbs[k + 5] *= 0.4;
      if (Math.abs(vy) < 14) vy = 0;
      if (Math.abs(vx) < 6) vx = 0;
    }
    if (x < leftX) {
      x = leftX;
      vx = Math.abs(vx) * 0.4;
    }
    if (x > rightX) {
      x = rightX;
      vx = -Math.abs(vx) * 0.4;
    }
    state.crumbs[k] = x;
    state.crumbs[k + 1] = y;
    state.crumbs[k + 2] = vx;
    state.crumbs[k + 3] = vy;
  }
  return events;
}

/** The mask as an alpha texture: 255 where foil is left, 0 where it is gone. */
export function scMaskBytes(state: ScState): Uint8Array {
  return state.mask;
}

/** What a screen reader hears. */
export function scDescribe(state: ScState): string {
  if (state.phase === 'revealed') {
    return state.copyT > 0
      ? `Scratch card: the code ${state.code} is copied.`
      : `Scratch card: the foil is off and the code is ${state.code}.`;
  }
  if (state.phase === 'lifting') return 'Scratch card: enough foil is off, so the rest is lifting away in one sweep.';
  const pct = Math.round(scProgress(state) * 100);
  if (state.phase === 'scratching') return `Scratch card: ${pct} per cent of the foil is rubbed off.`;
  return 'Scratch card: rub the foil strip to reveal the code.';
}

/** Which cell a point falls on, or -1. Used by the tests and the preview. */
export function scCellAt(x: number, y: number): number {
  const col = Math.floor((x - SC_FOIL.x) / SC_CELL);
  const row = Math.floor((y - SC_FOIL.y) / SC_CELL);
  if (col < 0 || col >= SC_COLS || row < 0 || row >= SC_ROWS) return -1;
  return row * SC_COLS + col;
}
