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
const CARD_FILL: CsGrad = { x0: 120, y0: 100, radius: 150, radial: true, stops: [[0, '#24272b'], [0.7, '#14161a'], [1, '#0c0e11']] };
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
  const marks: CsMark[] = [];
  const cx = CS_C.x;
  const cy = CS_C.y;
  const tilt = csTiltMag(s);
  const tdir = tilt > 1e-6 ? Math.atan2(s.tiltX, -s.tiltY) : 0;

  // The shadow sits on the paper and does not turn with the instrument. It
  // leans away from the light as the instrument is heeled.
  const sx = cx + 7 - Math.sin(tdir) * tilt * 30;
  const sy = cy + CS_R_OUT + 10;
  for (let i = 0; i < 7; i++) {
    marks.push({ k: 'circ', x: sx, y: sy, r: 124 - i * 7, fill: '#3f3324', alpha: 0.035 });
  }

  // Body and grip.
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT, fill: LACQUER });
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT - 0.8, stroke: '#8b9099', sw: 1.1, alpha: 0.5 });
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT - 4, stroke: '#05070a', sw: 2.4, alpha: 0.5 });
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_GRIP_IN, fill: GRIP });

  // The knurled bezel turns with the marker: that is how you see it move.
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * TAU + s.bezel;
    const p0 = pt(a, CS_R_GRIP_IN + 1.5);
    const p1 = pt(a, CS_R_OUT - 3);
    marks.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: i % 2 ? '#9aa2ab' : '#4b5057', sw: 1.7, alpha: 0.6 });
  }
  // A rim of light down the top left of the grip, and shadow round the bottom.
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT - 6.5, stroke: '#c9d0d8', sw: 2.2, alpha: 0.16 });
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_OUT - 2, stroke: '#000000', sw: 1.6, alpha: 0.35 });
  // The click makes the bezel shiver for a moment.
  const shiver = s.click * 0.6;
  marks.push({ k: 'circ', x: cx + shiver * Math.sin(s.bezel), y: cy - shiver * Math.cos(s.bezel), r: CS_R_GRIP_IN + 0.5, stroke: '#0a0c0e', sw: 1.6, alpha: 0.9 });

  // Bezel marker: a brass index that points in at the bearing it is set to.
  {
    const a = s.bezel;
    const p0 = pt(a, CS_R_GRIP_IN - 1);
    const p1 = pt(a - 0.075, CS_R_GRIP_IN + 11);
    const p2 = pt(a + 0.075, CS_R_GRIP_IN + 11);
    marks.push({ k: 'poly', pts: [p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]], fill: BRASS });
    marks.push({ k: 'poly', pts: [p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]], stroke: '#6d4f27', sw: 0.6, alpha: 0.7 });
  }

  // Fixed verge ring: graduations and degrees, every five and every thirty.
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_GRIP_IN - 1, fill: RING });
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const major = i % 6 === 0;
    const p0 = pt(a, CS_R_GRAD_IN + 1.5);
    const p1 = pt(a, CS_R_GRAD_IN + (major ? 11 : 5.5));
    marks.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: major ? '#eef1f1' : '#9aa1a6', sw: major ? 1.5 : 0.8, alpha: major ? 0.95 : 0.6 });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const n = i * 3;
    const label = `${n < 10 ? '0' : ''}${n}`;
    const p = pt(a, CS_R_GRAD_IN + 22);
    marks.push(...csText(label, p[0], p[1], 6.4, a, '#dfe3e2', 0.17));
  }

  // Glass rim in brass, then the bowl.
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS, stroke: '#8a6a38', sw: 3.2 });
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 1.6, stroke: '#e3c78e', sw: 0.9, alpha: 0.65 });
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 3.2, fill: { x0: cx - 40, y0: cy - 50, radius: 130, radial: true, stops: [[0, '#26303a'], [0.65, '#121a20'], [1, '#0a0f13']] } });
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 3.2, fill: '#9dc0c6', alpha: 0.09 });

  // The card, drawn in its own frame so it turns as one piece. Marks are in
  // card-local coordinates and the transform places them on the instrument.
  const cardRot = s.card - s.heading;
  const cp = (a: number, r: number): [number, number] => [Math.sin(a) * r, -Math.cos(a) * r];
  const card: CsMark[] = [];
  card.push({ k: 'circ', x: 0, y: 0, r: CS_R_CARD, fill: CARD_FILL });
  card.push({ k: 'circ', x: 0, y: 0, r: CS_R_CARD - 0.6, stroke: '#3a4046', sw: 0.8, alpha: 0.8 });
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const major = i % 6 === 0;
    const p0 = cp(a, CS_R_CARD - 3);
    const p1 = cp(a, CS_R_CARD - (major ? 12 : 6.5));
    card.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: WHITE, sw: major ? 1.5 : 0.7, alpha: major ? 0.95 : 0.6 });
  }
  // The rose: four long points and four short ones, each split light and dark.
  const point = (a: number, len: number, half: number, lit: boolean) => {
    const tip = cp(a, len);
    const l = cp(a - half / len, len * 0.3);
    const r = cp(a + half / len, len * 0.3);
    const back = cp(a, 6);
    card.push({ k: 'poly', pts: [tip[0], tip[1], l[0], l[1], back[0], back[1]], fill: lit ? WHITE : '#0b0d10' });
    card.push({ k: 'poly', pts: [tip[0], tip[1], r[0], r[1], back[0], back[1]], fill: lit ? '#0b0d10' : WHITE });
  };
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    point(a, 50, 8.5, i === 0);
    point(a + Math.PI / 4, 30, 6, i === 0);
  }
  const letters: Array<[number, string, number]> = [
    [0, 'N', 11],
    [Math.PI / 2, 'E', 10],
    [Math.PI, 'S', 10],
    [(3 * Math.PI) / 2, 'W', 10],
  ];
  for (const [a, ch, h] of letters) {
    const p = cp(a, 66);
    card.push(...csText(ch, p[0], p[1], h, a, a === 0 ? '#f6e3b6' : WHITE, 0.17));
  }
  for (let i = 0; i < 12; i++) {
    if (i % 3 === 0) continue;
    const a = (i / 12) * TAU;
    const n = i * 3;
    const p = cp(a, 66);
    card.push(...csText(`${n < 10 ? '0' : ''}${n}`, p[0], p[1], 7.4, a, WHITE, 0.17));
  }
  card.push({ k: 'circ', x: 0, y: 0, r: 5.2, fill: BRASS });
  card.push({ k: 'circ', x: 0, y: 0, r: 2, fill: '#2a2118' });
  for (const m of card) marks.push({ ...m, xf: { rot: cardRot, ox: cx, oy: cy } } as CsMark);

  // The bubble sits in the fluid round the card, at the high side of the bowl.
  const bubR = 5.2;
  const bub = bubbleTarget(s);
  marks.push({ k: 'circ', x: cx + bub[0], y: cy + bub[1], r: bubR + 1.6, fill: '#0a0f12', alpha: 0.55 });
  marks.push({ k: 'circ', x: cx + bub[0], y: cy + bub[1], r: bubR, fill: BUBBLE });
  marks.push({ k: 'circ', x: cx + bub[0], y: cy + bub[1], r: bubR, stroke: '#ffffff', sw: 0.9, alpha: 0.75 });
  marks.push({ k: 'circ', x: cx + bub[0] - 1.5, y: cy + bub[1] - 1.6, r: 1.5, fill: '#ffffff', alpha: 0.95 });

  // Lubber line on the glass, at the top, with its brass index.
  {
    const p0 = pt(0, CS_R_CARD + 2);
    const p1 = pt(0, CS_R_GLASS - 3);
    marks.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: '#f3e6c4', sw: 1.5, alpha: 0.95 });
    const t0 = pt(0, CS_R_GLASS - 5);
    const t1 = pt(-0.045, CS_R_GLASS - 12);
    const t2 = pt(0.045, CS_R_GLASS - 12);
    marks.push({ k: 'poly', pts: [t0[0], t0[1], t1[0], t1[1], t2[0], t2[1]], fill: '#d9bd85', alpha: 0.95 });
  }

  // Dome highlights. They slide as the instrument is heeled, because the
  // light does not move.
  // The dome sits inside the rim: a shadow where the glass meets the bowl, and
  // one reflection that slides as the instrument is heeled.
  marks.push({ k: 'circ', x: cx, y: cy, r: CS_R_GLASS - 4.6, stroke: '#05080b', sw: 4.5, alpha: 0.35 });
  const hx = cx - 34 - s.tiltX * 46;
  const hy = cy - 44 - s.tiltY * 46;
  // A soft sheen across the dome, and a tighter one along the rim. Both slide
  // as the instrument is heeled, because the light does not move.
  marks.push({ k: 'path', d: `M${(hx - 40).toFixed(1)} ${(hy + 34).toFixed(1)} A70 70 0 0 1 ${(hx + 26).toFixed(1)} ${(hy - 30).toFixed(1)}`, stroke: '#eaf3f7', sw: 22, alpha: 0.03, cap: 'round' });
  marks.push({ k: 'path', d: `M${(hx - 36).toFixed(1)} ${(hy + 30).toFixed(1)} A66 66 0 0 1 ${(hx + 22).toFixed(1)} ${(hy - 26).toFixed(1)}`, stroke: '#ffffff', sw: 5, alpha: 0.05, cap: 'round' });
  marks.push({ k: 'path', d: `M${(hx - 24).toFixed(1)} ${(hy + 26).toFixed(1)} A92 92 0 0 1 ${(hx + 18).toFixed(1)} ${(hy - 22).toFixed(1)}`, stroke: '#ffffff', sw: 3.5, alpha: 0.11, cap: 'round' });

  // A tap leaves a ring running out across the glass.
  if (s.tap > 0.01) {
    marks.push({ k: 'circ', x: cx, y: cy, r: 30 + (1 - s.tap) * 66, stroke: '#ffffff', sw: 1.4, alpha: s.tap * 0.28 });
  }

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
