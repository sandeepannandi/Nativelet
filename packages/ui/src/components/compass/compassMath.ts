/* Liquid compass: geometry, card dynamics and draw marks. No React, no Skia.
 *
 * The object is a hand-bearing compass: a black lacquered brass body, a
 * knurled bezel you turn to put its marker on a bearing, a graduated verge
 * ring, and under the glass a printed card floating in fluid.
 *
 * The card is a physical card, not an animation:
 *
 *   - It hangs on a pivot in liquid, so it is a damped oscillator with a real
 *     period and a real damping ratio. Flick it and it swings past north,
 *     comes back, and settles in about three seconds; it never snaps.
 *   - The restoring torque is magnetic, so it goes as sin of the angle rather
 *     than the angle: a big deflection swings more slowly than a small one,
 *     the way a card does when you spin it.
 *   - The card seeks world north. Turning the case does not turn the card;
 *     the card stays where it is and the case turns around it, so the reading
 *     under the lubber line is the case's heading.
 *   - Tilt the instrument and the card reads wrong. A card that is not level
 *     is pulled by the vertical component of the earth's field: the error goes
 *     as atan(tan(dip) sin(tilt)), it is worst when the tilt is across the
 *     heading and zero when the tilt is along it, and it changes sign when you
 *     heel the other way. That is the dip error, and it is the reason a real
 *     compass has to be held flat.
 *   - The bubble in the fluid runs to the high side, heavily damped: it lags
 *     your hand and settles slowly instead of following it.
 *
 * The bezel has 2 degree detents with a click, and it springs into a detent
 * rather than sitting between two.
 */

export const CS_W = 320;
export const CS_H = 336;

/** Centre of the instrument, and its radii from the outside in. */
export const CS_C = { x: 160, y: 166 };
export const CS_R_OUT = 132;
export const CS_R_GRIP_IN = 117;
export const CS_R_GRAD_IN = 101;
export const CS_R_GLASS = 101;
export const CS_R_CARD = 88;

/** Bezel detent, radians: 2 degrees. */
export const CS_DETENT = (2 * Math.PI) / 180;
/** Magnetic dip the card is calibrated for, radians. Mid-latitude, about 45 degrees. */
export const CS_DIP = (45 * Math.PI) / 180;
/** Largest tilt the instrument will show, radians: 17 degrees. */
export const CS_TILT_MAX = 0.3;

const CARD_HZ = 0.5;        // card period, 2.0 s undamped
const CARD_ZETA = 0.45;     // fluid damping: two visible overshoots
const BEZEL_K = 900;        // the bezel springs into its detent
const BEZEL_C = 40;
const BUB_K = 60;           // bubble: overdamped in fluid
const BUB_C = 18;
const BUB_R = 92;           // how far the bubble can run from the centre
const TILT_LAG = 8;         // the hand follows the pointer with a short lag
const TAP_KICK = 2.4;       // rad/s given to the card by a tap on the glass
const SUB = 1 / 240;        // physics substep

export type CsGrad = { x0: number; y0: number; x1?: number; y1?: number; radial?: boolean; radius?: number; stops: [number, string][] };
export type CsXform = { rot?: number; sx?: number; sy?: number; px?: number; py?: number; ox: number; oy: number };

export type CsMark =
  | { k: 'group'; m: [number, number, number, number, number, number]; marks: CsMark[] }
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: string | CsGrad; stroke?: string; sw?: number; alpha?: number; xf?: CsXform }
  | { k: 'circ'; x: number; y: number; r: number; fill?: string | CsGrad; stroke?: string; sw?: number; alpha?: number; xf?: CsXform }
  | { k: 'path'; d: string; fill?: string | CsGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: CsXform }
  | { k: 'poly'; pts: number[]; fill?: string | CsGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: CsXform };

export type CsSim = {
  /** Sim clock, seconds. */
  t: number;
  /** Card angle in the world, radians, clockwise from north. The card points north at 0. */
  card: number;
  cardV: number;
  /** Case heading in the world, radians. Only the card shows it. */
  heading: number;
  /** Bezel marker angle in the case frame, radians. */
  bezel: number;
  bezelV: number;
  bezelTarget: number;
  /** Detent clicks so far, and the decay of the last one. */
  clicks: number;
  click: number;
  /** Tilt of the instrument, radians: +x is heeled to the right, +y toward the user. */
  tiltX: number;
  tiltY: number;
  tiltTX: number;
  tiltTY: number;
  /** Bubble position in the case frame, scene units from the centre. */
  bubX: number;
  bubY: number;
  bubVX: number;
  bubVY: number;
  /** Decay of the ring a tap leaves on the glass. */
  tap: number;
  /** Where the fluid has been dragged to, radians: it lags the case and catches up. */
  swirl: number;
  /** What the pointer is holding, if anything. */
  held: 'card' | 'bezel' | null;
  /** Last thing the user did, for the spoken description. */
  touched: string;
};

export function csCreate(): CsSim {
  return {
    t: 0,
    card: 0,
    cardV: 0,
    heading: 0,
    bezel: 0,
    bezelV: 0,
    bezelTarget: 0,
    clicks: 0,
    click: 0,
    tiltX: 0,
    tiltY: 0,
    tiltTX: 0,
    tiltTY: 0,
    bubX: 0,
    bubY: 0,
    bubVX: 0,
    bubVY: 0,
    tap: 0,
    swirl: 0,
    held: null,
    touched: '',
  };
}

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** Degrees, wrapped into 0..360. */
export const csDeg = (rad: number) => {
  const d = ((rad * 180) / Math.PI) % 360;
  return d < 0 ? d + 360 : d;
};
const wrapPi = (a: number) => {
  let r = a % TAU;
  if (r > Math.PI) r -= TAU;
  if (r < -Math.PI) r += TAU;
  return r;
};

/** Heading under the lubber line: the case heading, which is the card's offset from north. */
export const csReading = (s: CsSim) => csDeg(s.heading - s.card);
/** Bearing the bezel marker is sitting on. */
export const csBearing = (s: CsSim) => csDeg(s.heading - s.card + s.bezel);
/** Size of the tilt, radians. */
export const csTiltMag = (s: CsSim) => Math.hypot(s.tiltX, s.tiltY);

/**
 * Dip error at the current tilt, radians. Worst when the instrument is heeled
 * across the heading, zero when it is heeled along it.
 */
export function csDipError(s: CsSim): number {
  const mag = Math.min(CS_TILT_MAX, csTiltMag(s));
  if (mag < 1e-6) return 0;
  // Azimuth of the tilt in the world, clockwise from north.
  const az = Math.atan2(s.tiltX, -s.tiltY) + s.heading;
  return Math.atan(Math.tan(CS_DIP) * Math.sin(mag)) * Math.sin(az);
}

/**
 * Where the air wants to be: on the high side of the bowl, on the ring of fluid
 * round the card. Level, there is no high side, so it sits at the top of the
 * bowl the way a bubble trap does.
 */
export function bubbleTarget(s: CsSim): [number, number] {
  const mag = Math.min(CS_TILT_MAX, csTiltMag(s));
  const a = mag < 0.026 ? 0 : Math.atan2(-s.tiltX, s.tiltY);
  return [Math.sin(a) * BUB_R, -Math.cos(a) * BUB_R];
}

/** Card equilibrium: world north, pulled off by the dip error. */
function cardEquilibrium(s: CsSim) {
  return csDipError(s);
}

/** Point the instrument: tilt targets from the pointer or from the device's motion sensor. */
export function csTilt(s: CsSim, x: number, y: number) {
  s.tiltTX = clamp(x, -CS_TILT_MAX, CS_TILT_MAX);
  s.tiltTY = clamp(y, -CS_TILT_MAX, CS_TILT_MAX);
}

/** Turn the case: the hand's angle in radians, taken as a delta. */
export function csTurn(s: CsSim, delta: number) {
  s.heading = wrapPi(s.heading + delta);
}

export function csGrabCase(s: CsSim) {
  s.held = 'card';
  s.touched = 'turned the case';
}

export function csGrabBezel(s: CsSim) {
  s.held = 'bezel';
  s.touched = 'turned the bezel';
}

/** Drag the bezel to an absolute angle in the case frame. It snaps to its detents. */
export function csDragBezel(s: CsSim, angle: number) {
  const snapped = Math.round(wrapPi(angle) / CS_DETENT) * CS_DETENT;
  if (Math.abs(snapped - s.bezelTarget) > CS_DETENT * 0.5) {
    s.clicks += Math.round(Math.abs(snapped - s.bezelTarget) / CS_DETENT);
    s.click = 1;
  }
  s.bezelTarget = snapped;
}

export function csRelease(s: CsSim) {
  s.held = null;
}

/** A tap on the glass: the card takes a kick and rings down. */
export function csTap(s: CsSim) {
  s.cardV += TAP_KICK;
  s.tap = 1;
  s.touched = 'tapped the glass';
}

/** One physics step. */
export function csStep(s: CsSim, dt: number) {
  const step = Math.min(0.1, Math.max(0, dt));
  let left = step;
  while (left > 1e-6) {
    const h = Math.min(SUB, left);
    csSubstep(s, h);
    left -= h;
  }
  s.t += step;
}

function csSubstep(s: CsSim, h: number) {
  // The hand follows the pointer with a short lag, so the tilt arrives after it.
  const lag = Math.min(1, h * TILT_LAG);
  s.tiltX += (s.tiltTX - s.tiltX) * lag;
  s.tiltY += (s.tiltTY - s.tiltY) * lag;

  // Card: a damped oscillator on a magnetic restoring torque.
  const w = TAU * CARD_HZ;
  const err = s.card - cardEquilibrium(s);
  const acc = -w * w * Math.sin(err) - 2 * CARD_ZETA * w * s.cardV;
  s.cardV += acc * h;
  s.cardV = clamp(s.cardV, -60, 60);
  s.card = wrapPi(s.card + s.cardV * h);

  // Bezel: springs into the detent it was dragged to.
  const be = s.bezelTarget - s.bezel;
  const bacc = BEZEL_K * be - BEZEL_C * s.bezelV;
  s.bezelV += bacc * h;
  s.bezel += s.bezelV * h;
  // The fluid is dragged round by the case and catches up slowly.
  s.swirl += wrapPi(s.heading - s.swirl) * Math.min(1, h * 2.2);
  s.click = Math.max(0, s.click - h * 6);
  s.tap = Math.max(0, s.tap - h * 2.2);

  // Bubble: the air runs to the high side, overdamped in the fluid.
  const [tx, ty] = bubbleTarget(s);
  const ax = BUB_K * (tx - s.bubX) - BUB_C * s.bubVX;
  const ay = BUB_K * (ty - s.bubY) - BUB_C * s.bubVY;
  s.bubVX += ax * h;
  s.bubVY += ay * h;
  s.bubX += s.bubVX * h;
  s.bubY += s.bubVY * h;
}

/* ---------------------------------------------------------------- drawing */

const BLACK = '#17191c';
const LACQUER: CsGrad = { x0: 96, y0: 74, radius: 210, radial: true, stops: [[0, '#4a4e54'], [0.45, '#2a2d31'], [1, '#121417']] };
const GRIP: CsGrad = { x0: 96, y0: 74, radius: 200, radial: true, stops: [[0, '#3c4045'], [0.6, '#232629'], [1, '#101214']] };
const RING: CsGrad = { x0: 96, y0: 74, radius: 190, radial: true, stops: [[0, '#1a1d20'], [1, '#0b0d0f']] };
const CARD_FILL: CsGrad = { x0: 120, y0: 100, radius: 150, radial: true, stops: [[0, '#2c3035'], [0.7, '#1a1d21'], [1, '#111316']] };
const BRASS: CsGrad = { x0: 100, y0: 70, x1: 220, y1: 260, stops: [[0, '#f0d49b'], [0.45, '#c39a5c'], [1, '#8a6634']] };
const BUBBLE: CsGrad = { x0: 150, y0: 60, radius: 9, radial: true, stops: [[0, '#ffffff'], [0.55, '#eef5f4'], [1, '#c3d4d4']] };

const WHITE = '#f1eee4';

/* A stroke font, so the numerals are paths and both renderers draw the same
 * thing without a font file. Glyphs live on a 4 wide by 6 tall grid. */
const GLYPH: Record<string, number[][]> = {
  '0': [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]],
  '1': [[1, 1, 2, 0, 2, 6], [1, 6, 3, 6]],
  '2': [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2.2, 0, 6, 4, 6]],
  '3': [[0, 0, 4, 0, 2, 2.6], [2, 2.6, 3.4, 2.9, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
  '4': [[3.2, 6, 3.2, 0, 0, 4, 4, 4]],
  '5': [[4, 0, 0, 0, 0, 2.6, 2.6, 2.6, 4, 3.4, 4, 5, 3, 6, 1, 6, 0, 5]],
  '6': [[3.4, 0, 1.4, 0, 0, 1.2, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3.4, 3, 2.6, 0, 2.6]],
  '7': [[0, 0, 4, 0, 1.6, 6]],
  '8': [[1, 0, 3, 0, 4, 1, 4, 2, 3, 2.7, 1, 2.7, 0, 2, 0, 1, 1, 0], [1, 2.7, 0, 3.4, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3.4, 3, 2.7]],
  '9': [[0.6, 6, 2.6, 6, 4, 4.8, 4, 1, 3, 0, 1, 0, 0, 1, 0, 2.6, 1, 3.4, 4, 3.4]],
  N: [[0, 6, 0, 0, 4, 6, 4, 0]],
  E: [[4, 0, 0, 0, 0, 6, 4, 6], [0, 3, 2.6, 3]],
  S: [[4, 1, 3, 0, 1, 0, 0, 1, 0, 2, 1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
  W: [[0, 0, 1, 6, 2, 2.2, 3, 6, 4, 0]],
};

/** A string drawn as stroked paths, centred on (x, y), turned by `rot`. */
function csText(str: string, x: number, y: number, h: number, rot: number, color: string, weight = 0.16): CsMark[] {
  const out: CsMark[] = [];
  const k = h / 6;
  const adv = 4.9 * k;
  const w = str.length * adv;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  let cx = -w / 2 + adv / 2;
  for (const ch of str) {
    const g = GLYPH[ch];
    if (g) {
      for (const pl of g) {
        let d = '';
        for (let i = 0; i < pl.length; i += 2) {
          const lx = cx + (pl[i] - 2) * k;
          const ly = (pl[i + 1] - 3) * k;
          const px = x + lx * cos - ly * sin;
          const py = y + lx * sin + ly * cos;
          d += `${i === 0 ? 'M' : 'L'}${px.toFixed(2)} ${py.toFixed(2)} `;
        }
        out.push({ k: 'path', d: d.trim(), stroke: color, sw: Math.max(0.5, h * weight), cap: 'round' });
      }
    }
    cx += adv;
  }
  return out;
}

/** A point on the instrument: bearing angle clockwise from up, radius from the centre. */
const pt = (a: number, r: number): [number, number] => [CS_C.x + Math.sin(a) * r, CS_C.y - Math.cos(a) * r];

export function csScene(s: CsSim): { marks: CsMark[] } {
  const cx = CS_C.x;
  const cy = CS_C.y;
  const marks: CsMark[] = [];
  const tilt = Math.min(CS_TILT_MAX, csTiltMag(s));
  const tdir = tilt > 1e-6 ? Math.atan2(s.tiltX, -s.tiltY) : 0;
  const lit = -0.9; // the light comes from the upper left, at about -50 degrees

  // A small deterministic hash, so the patina and the paper are the same every
  // frame and every run: the surface is fixed, only the instrument moves.
  const hash = (i: number, k: number) => {
    const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };

  // The contact shadow stays on the surface while the instrument tilts: the
  // light does not move, so the shadow widens and slides away from the light.
  const lift = 1 + tilt * 0.4;
  const shx = cx + 10 - Math.sin(tdir) * tilt * 30;
  const shy = cy + CS_R_OUT + 13 - Math.cos(tdir) * tilt * 7;
  for (let i = 0; i < 9; i++) {
    marks.push({ k: 'circ', x: shx, y: shy, r: (128 - i * 5.5) * lift, fill: '#3a2f21', alpha: 0.038 });
  }
  marks.push({ k: 'circ', x: shx, y: shy - 2, r: 92 * lift, fill: '#241d13', alpha: 0.05 });

  // The instrument itself is one group, rotated about the two screen axes and
  // projected, so a heel is the object turning in three dimensions rather than
  // the drawing being sheared.
  const sx = Math.cos(s.tiltX) * (1 + tilt * 0.05);
  const sy = Math.cos(s.tiltY) * (1 + tilt * 0.05);
  const sk = Math.sin(s.tiltY) * Math.sin(s.tiltX);
  const m: [number, number, number, number, number, number] = [sx, sk, 0, sy, cx - sx * cx, cy - sy * cy];

  const body: CsMark[] = [];
  const pt = (a: number, r: number): [number, number] => [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
  const line = (a0: number, r0: number, a1: number, r1: number, stroke: string, sw: number, alpha = 1) => {
    const p0 = pt(a0, r0);
    const p1 = pt(a1, r1);
    body.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke, sw, alpha });
  };

  // --- the case: lacquered brass with a chamfer, patina and a machined edge
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT, fill: LACQUER });
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT - 1.1, stroke: '#c3cad2', sw: 1.3, alpha: 0.4 });
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT - 2.6, stroke: '#0a0c0f', sw: 1.6, alpha: 0.55 });
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT - 4.4, stroke: '#8d949c', sw: 1.1, alpha: 0.28 });
  for (let i = 0; i < 30; i++) {
    const a = hash(i, 1) * TAU;
    const r = CS_R_OUT - 8 - hash(i, 2) * 6;
    const p = pt(a, r);
    body.push({ k: 'circ', x: p[0], y: p[1], r: 2 + hash(i, 3) * 5, fill: '#6b5a3c', alpha: 0.05 });
  }

  // --- the knurled bezel: each rib is a raised ridge with a lit edge and a
  // shadowed one, which is what makes knurling read as relief
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GRIP_IN, fill: GRIP });
  const RIBS = 96;
  for (let i = 0; i < RIBS; i++) {
    const a = (i / RIBS) * TAU + s.bezel;
    const step = TAU / RIBS;
    line(a - step * 0.18, CS_R_GRIP_IN + 2, a - step * 0.18, CS_R_OUT - 3.5, '#b6bec6', 1.5, 0.62);
    line(a + step * 0.16, CS_R_GRIP_IN + 2, a + step * 0.16, CS_R_OUT - 3.5, '#04060a', 1.7, 0.62);
    if (i % 4 === 0) line(a, CS_R_GRIP_IN + 2, a, CS_R_OUT - 3.5, '#3c4147', 0.8, 0.35);
  }
  // The click shivers the ring for a moment.
  const shiver = s.click * 0.5;
  body.push({ k: 'circ', x: cx + shiver * Math.sin(s.bezel), y: cy - shiver * Math.cos(s.bezel), r: CS_R_GRIP_IN + 0.5, stroke: '#05070a', sw: 1.8, alpha: 0.9 });

  // --- the bezel marker: brass, set into the ring, with its own shadow
  {
    const a = s.bezel;
    const p0 = pt(a, CS_R_GRIP_IN - 1.5);
    const p1 = pt(a - 0.08, CS_R_GRIP_IN + 12);
    const p2 = pt(a + 0.08, CS_R_GRIP_IN + 12);
    const pts = [p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]];
    body.push({ k: 'poly', pts: pts.map((v, i) => v + (i % 2 ? 0.9 : 0.6)), fill: '#1a1409', alpha: 0.5 });
    body.push({ k: 'poly', pts, fill: BRASS });
    body.push({ k: 'poly', pts, stroke: '#6d4f27', sw: 0.7, alpha: 0.8 });
  }

  // --- the bezel overhangs the bowl and drops a shadow onto it
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GRIP_IN - 1, fill: RING });
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GRIP_IN - 1, stroke: '#000000', sw: 5, alpha: 0.35 });

  // --- the fixed verge ring: two degree hairlines, tens, and degrees every thirty
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * TAU;
    const major = i % 15 === 0;
    const mid = i % 5 === 0;
    const p0 = pt(a, CS_R_GRAD_IN + 1.5);
    const p1 = pt(a, CS_R_GRAD_IN + (major ? 12 : mid ? 7 : 3.6));
    body.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: major ? '#f2f5f4' : '#b6bdc2', sw: major ? 1.3 : 0.5, alpha: major ? 0.95 : 0.34 });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const n = i * 3;
    const p = pt(a, CS_R_GRAD_IN + 23);
    body.push(...csText(`${n < 10 ? '0' : ''}${n}`, p[0], p[1], 6.2, a, '#e2e6e5', 0.17));
  }

  // --- brass glass rim
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS, stroke: '#8a6a38', sw: 3.4 });
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 1.7, stroke: '#e8cd96', sw: 1, alpha: 0.7 });
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 3.4, fill: { x0: cx - 40, y0: cy - 50, radius: 130, radial: true, stops: [[0, '#28323c'], [0.65, '#131b21'], [1, '#0a0f13']] } });
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 3.4, fill: '#a8c9cf', alpha: 0.1 });

  // --- the fluid: a meniscus where it climbs the rim, and a slow swirl that
  // lags the case when you turn it
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 5.2, stroke: '#dff0f2', sw: 2.2, alpha: 0.1 });
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 6.4, stroke: '#0a1015', sw: 1.2, alpha: 0.35 });
  {
    const lag = wrapPi(s.swirl - s.heading);
    for (let i = 0; i < 5; i++) {
      const r = CS_R_CARD + 2 + i * 2.2;
      const a0 = s.swirl + i * 0.9;
      const a1 = a0 + 0.9 + lag * 2.2;
      const p0 = pt(a0, r);
      const p1 = pt(a1, r);
      body.push({ k: 'path', d: `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`, stroke: '#cfe6ea', sw: 1.1, alpha: 0.05 + Math.min(0.1, Math.abs(lag) * 0.15) });
    }
  }

  // --- the card: printed, floating just above the bowl floor
  const cardRot = s.card - s.heading;
  const cp = (a: number, r: number): [number, number] => [Math.sin(a) * r, -Math.cos(a) * r];
  const card: CsMark[] = [];
  // the shadow the card throws on the bowl floor, just outside its own edge
  card.push({ k: 'circ', x: 0.8, y: 1.6, r: CS_R_CARD + 1.6, fill: '#04070a', alpha: 0.5 });
  card.push({ k: 'circ', x: 0, y: 0, r: CS_R_CARD, fill: CARD_FILL });
  // printed ticks: two degrees, with tens and thirties longer, and the slight
  // unevenness of ink on a printed card
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * TAU;
    const major = i % 15 === 0;
    const mid = i % 5 === 0;
    const jitter = 0.82 + hash(i, 7) * 0.18;
    const p0 = cp(a, CS_R_CARD - 2.5);
    const p1 = cp(a, CS_R_CARD - (major ? 13 : mid ? 8 : 4.5));
    card.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: WHITE, sw: major ? 1.4 : mid ? 0.9 : 0.55, alpha: (major ? 0.95 : mid ? 0.8 : 0.62) * jitter });
  }
  // the index line at north, printed from the letter out towards the rim
  {
    const p0 = cp(0, 34);
    const p1 = cp(0, CS_R_CARD - 14);
    card.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: '#f6e3b6', sw: 1.1, alpha: 0.9 });
  }
  // the rose: printed in two tones, the way a card is, rather than drawn as
  // lines, so it reads as ink on a dark card
  const point = (a: number, len: number, half: number, tone: string, other: string) => {
    const tip = cp(a, len);
    const l = cp(a - half / len, len * 0.3);
    const r = cp(a + half / len, len * 0.3);
    const back = cp(a, 7);
    card.push({ k: 'poly', pts: [tip[0], tip[1], l[0], l[1], back[0], back[1]], fill: tone });
    card.push({ k: 'poly', pts: [tip[0], tip[1], r[0], r[1], back[0], back[1]], fill: other });
  };
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    point(a, 52, 12, i === 0 ? '#f6e3b6' : WHITE, i === 0 ? '#c9b184' : '#a5a297');
    point(a + Math.PI / 4, 32, 7.5, WHITE, '#8e8b81');
  }
  card.push({ k: 'circ', x: 0, y: 0, r: 11, stroke: '#8e8b81', sw: 0.7, alpha: 0.6 });
  const letters: Array<[number, string, number]> = [
    [0, 'N', 11],
    [Math.PI / 2, 'E', 9.5],
    [Math.PI, 'S', 9.5],
    [(3 * Math.PI) / 2, 'W', 9.5],
  ];
  for (const [a, ch, h] of letters) {
    const p = cp(a, 62);
    card.push(...csText(ch, p[0], p[1], h, a, a === 0 ? '#f6e3b6' : WHITE, 0.17));
  }
  for (let i = 0; i < 12; i++) {
    if (i % 3 === 0) continue;
    const a = (i / 12) * TAU;
    const n = i * 3;
    const p = cp(a, 62);
    card.push(...csText(`${n < 10 ? '0' : ''}${n}`, p[0], p[1], 7.2, a, WHITE, 0.17));
  }
  // paper and ink: a faint grain over the print
  for (let i = 0; i < 110; i++) {
    const a = hash(i, 11) * TAU;
    const r = Math.sqrt(hash(i, 12)) * (CS_R_CARD - 4);
    const p = cp(a, r);
    card.push({ k: 'circ', x: p[0], y: p[1], r: 0.4 + hash(i, 13) * 0.9, fill: hash(i, 14) > 0.5 ? '#ffffff' : '#000000', alpha: 0.035 });
  }
  card.push({ k: 'circ', x: 0, y: 0, r: 5.4, fill: BRASS });
  card.push({ k: 'circ', x: 0, y: 0, r: 2.1, fill: '#2a2118' });
  // the card's own edge catches the light
  card.push({ k: 'circ', x: 0, y: 0, r: CS_R_CARD - 0.4, stroke: '#5c646b', sw: 0.9, alpha: 0.7 });
  for (const mk of card) body.push({ ...mk, xf: { rot: cardRot, ox: cx, oy: cy } } as CsMark);

  // --- refraction: the card's edge seen through the fluid, offset from it
  {
    const off = 1.4 + tilt * 6;
    const p = pt(tdir, CS_R_CARD + off);
    body.push({ k: 'circ', x: p[0], y: p[1], r: CS_R_CARD + off, stroke: '#cfe6ea', sw: 1.2, alpha: 0.12 });
  }

  // --- the bubble
  const bubR = 5.2;
  const bub = bubbleTarget(s);
  body.push({ k: 'circ', x: cx + bub[0], y: cy + bub[1], r: bubR + 1.7, fill: '#05090c', alpha: 0.5 });
  body.push({ k: 'circ', x: cx + bub[0], y: cy + bub[1], r: bubR, fill: BUBBLE });
  body.push({ k: 'circ', x: cx + bub[0], y: cy + bub[1], r: bubR, stroke: '#ffffff', sw: 0.9, alpha: 0.75 });
  body.push({ k: 'circ', x: cx + bub[0] - 1.5, y: cy + bub[1] - 1.6, r: 1.5, fill: '#ffffff', alpha: 0.95 });

  // --- the lubber line on the glass, with its brass index
  {
    const p0 = pt(0, CS_R_CARD + 2);
    const p1 = pt(0, CS_R_GLASS - 3);
    body.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: '#f6e9c8', sw: 1.4, alpha: 0.95 });
    const t0 = pt(0, CS_R_GLASS - 5);
    const t1 = pt(-0.045, CS_R_GLASS - 12);
    const t2 = pt(0.045, CS_R_GLASS - 12);
    body.push({ k: 'poly', pts: [t0[0], t0[1], t1[0], t1[1], t2[0], t2[1]], fill: '#dcc08a', alpha: 0.95 });
  }

  // --- the glass dome: thickness at the edge, the bezel reflected across it,
  // an edge catch, and a specular that slides as the instrument is heeled
  body.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 4.8, stroke: '#05080b', sw: 4.6, alpha: 0.4 });
  {
    const ra = lit + Math.PI + s.tiltX * 1.6;
    const r0 = CS_R_GLASS - 22;
    const r1 = CS_R_GLASS - 7;
    const p0 = pt(ra - 0.7, r1);
    const p1 = pt(ra + 0.7, r1);
    const p2 = pt(ra + 0.7, r0);
    const p3 = pt(ra - 0.7, r0);
    body.push({ k: 'poly', pts: [p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]], fill: '#cfe0e6', alpha: 0.07 });
  }
  {
    const a0 = lit - 0.75 + s.tiltX * 1.4;
    const p0 = pt(a0, CS_R_GLASS - 6);
    const p1 = pt(a0 + 1.5, CS_R_GLASS - 6);
    body.push({ k: 'path', d: `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A${CS_R_GLASS - 6} ${CS_R_GLASS - 6} 0 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`, stroke: '#ffffff', sw: 2.6, alpha: 0.3 });
  }
  {
    const hx = cx - 30 - s.tiltX * 58;
    const hy = cy - 40 - s.tiltY * 58;
    body.push({ k: 'path', d: `M${(hx - 44).toFixed(1)} ${(hy + 38).toFixed(1)} A74 58 -34 0 1 ${(hx + 30).toFixed(1)} ${(hy - 26).toFixed(1)}`, stroke: '#f2fafc', sw: 20, alpha: 0.035, cap: 'round' });
    body.push({ k: 'path', d: `M${(hx - 38).toFixed(1)} ${(hy + 32).toFixed(1)} A66 52 -34 0 1 ${(hx + 24).toFixed(1)} ${(hy - 22).toFixed(1)}`, stroke: '#ffffff', sw: 5, alpha: 0.1, cap: 'round' });
    body.push({ k: 'path', d: `M${(hx - 26).toFixed(1)} ${(hy + 24).toFixed(1)} A58 44 -34 0 1 ${(hx + 8).toFixed(1)} ${(hy - 20).toFixed(1)}`, stroke: '#ffffff', sw: 1.8, alpha: 0.22, cap: 'round' });
    body.push({ k: 'circ', x: hx + 16, y: hy - 26, r: 2.2, fill: '#ffffff', alpha: 0.5 });
  }

  // A tap leaves a ring running out across the glass.
  if (s.tap > 0.01) {
    body.push({ k: 'circ', x: cx, y: cy, r: 30 + (1 - s.tap) * 66, stroke: '#ffffff', sw: 1.4, alpha: s.tap * 0.28 });
  }

  marks.push({ k: 'group', m, marks: body });
  return { marks };
}

/** What the compass says, for a screen reader or a caption. */
export function csDescribe(s: CsSim): string {
  const head = Math.round(csReading(s)) % 360;
  const bear = Math.round(csBearing(s)) % 360;
  const mag = csTiltMag(s);
  const dip = Math.abs((csDipError(s) * 180) / Math.PI);
  const parts: string[] = [`Heading ${String(head).padStart(3, '0')}°, marker on ${String(bear).padStart(3, '0')}°.`];
  if (mag > 0.02) {
    parts.push(`Tilted ${Math.round((mag * 180) / Math.PI)}°, dip error ${dip.toFixed(1)}°.`);
  } else {
    parts.push('Level.');
  }
  if (Math.abs(s.cardV) > 0.06) parts.push('The card is still settling.');
  return parts.join(' ');
}
