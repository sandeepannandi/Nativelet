/* Vernier caliper: geometry, slide mechanics and draw marks. No React, no Skia.
 *
 * The object is a stainless 0-75 mm vernier caliper on a bench. The beam
 * carries the main scale; the slider carries the vernier, a knurled thumb
 * roller that drives it through a screw, a lock screw and a mechanical
 * counter.
 *
 * The slide is a mechanism, not a value the finger sets:
 *
 *   - Gripped directly, it follows the hand one to one, so you can take hold
 *     of the jaw anywhere and move it. Let go and it is a mass on a beam with
 *     Coulomb friction: it runs on a little and stops dead, the way a slide
 *     does, rather than gliding to a halt.
 *   - The thumb roller is a screw. One turn of the roller (12 mm of pitch)
 *     moves the slide 12 mm, so dragging the rim moves the slide about a
 *     quarter of the finger's travel and the knurling turns under your thumb.
 *     That is what makes the last hundredth easy to land.
 *   - The jaws are steel. Driving them shut ends in a hard stop with a bounce
 *     and a shiver, not a soft clamp.
 *   - The lock screw clamps the slide to the beam. Locked, the slide will not
 *     move, whatever the hand does, and the counter keeps its reading.
 *   - A vernier caliper carries a zero error: wear puts the vernier's zero a
 *     few hundredths off the jaw face, so a shut instrument reads a little
 *     over zero. The zero screw on the slider takes that out, at any opening.
 *
 * The reading is real metrology. The main scale is millimetres. The vernier
 * has fifty divisions over 49 mm, so each division is 0.98 mm and the
 * resolution is 0.02 mm: the division that lines up with a main-scale line
 * says which hundredth you are on. The counter shows the same number.
 */

export const CP_W = 400;
export const CP_H = 244;

/** Measuring range, mm. A 75 mm caliper: small enough to draw the whole
 *  instrument, long enough for the vernier to have somewhere to live. */
export const CP_RANGE = 75;
/** Pixels per millimetre on the beam. */
export const CP_SCALE = 2.6;
/** x of the fixed measuring face with the jaws shut. */
export const CP_X0 = 42;
/** Vernier length, mm: fifty divisions of 0.98 mm. */
export const CP_VERNIER_MM = 49;
/** Resolution, mm: one vernier division. */
export const CP_RES = 0.02;
/** Thumb roller pitch: one turn moves the slide this far, mm. */
export const CP_PITCH = 12;
/** Thumb roller radius on screen, px. */
export const CP_WHEEL_R = 12.5;
/** Beam edges. */
export const CP_BEAM_TOP = 88;
export const CP_BEAM_BOT = 138;
/** Right end of the beam. */
export const CP_BEAM_R = CP_X0 + (CP_RANGE + CP_VERNIER_MM + 6) * CP_SCALE;

const FRICTION = 900;   // Coulomb friction on the slide, mm/s^2
const VISCOUS = 5;      // and a little viscous drag, 1/s
const STOP_E = 0.02;    // steel on steel: the jaws meet and stay met
const SUB = 1 / 240;

export type CpGrad = { x0: number; y0: number; x1?: number; y1?: number; radial?: boolean; radius?: number; stops: [number, string][] };
export type CpXform = { rot?: number; sx?: number; sy?: number; px?: number; py?: number; ox: number; oy: number };

export type CpMark =
  | { k: 'group'; m: [number, number, number, number, number, number]; marks: CpMark[] }
  | { k: 'clip'; x: number; y: number; w: number; h: number; marks: CpMark[] }
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: string | CpGrad; stroke?: string; sw?: number; alpha?: number; xf?: CpXform }
  | { k: 'circ'; x: number; y: number; r: number; fill?: string | CpGrad; stroke?: string; sw?: number; alpha?: number; xf?: CpXform }
  | { k: 'path'; d: string; fill?: string | CpGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: CpXform }
  | { k: 'poly'; pts: number[]; fill?: string | CpGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: CpXform };

export type CpSim = {
  /** Sim clock, seconds. */
  t: number;
  /** Opening between the measuring faces, mm. */
  open: number;
  /** Slide velocity, mm/s. */
  vel: number;
  /** Instrument zero error, mm: the reading is the opening plus this. */
  zeroErr: number;
  /** The lock screw, and how far its clamp has closed (0..1). */
  locked: boolean;
  lock: number;
  /** Decays after the lock screw turns, the zero screw turns, the jaws meet. */
  lockFlash: number;
  zeroFlash: number;
  contact: number;
  /** What the pointer is holding, if anything. */
  held: 'slider' | 'wheel' | null;
  /** Last thing the user did, for the spoken description. */
  touched: string;
};

export function cpCreate(zeroError = 0.04): CpSim {
  return {
    t: 0,
    open: 0,
    vel: 0,
    zeroErr: zeroError,
    locked: false,
    lock: 0,
    lockFlash: 0,
    zeroFlash: 0,
    contact: 0,
    held: null,
    touched: '',
  };
}

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** What the instrument reads, mm: the opening corrected by its zero error. */
export const cpReading = (s: CpSim) => clamp(s.open + s.zeroErr, 0, CP_RANGE);

/** Where the vernier's zero sits on the main scale, mm. */
export const cpVernierZero = (s: CpSim) => cpReading(s);

/**
 * Which vernier division lines up with a main-scale line, and how well.
 * Division i sits at reading + i * 0.98 mm; the one that lands on a whole
 * millimetre says which hundredth the instrument is on.
 */
export function cpCoincide(reading: number): { index: number; residual: number } {
  let index = 0;
  let residual = 1;
  for (let i = 0; i < 50; i++) {
    const pos = reading + i * (CP_VERNIER_MM / 50);
    const d = Math.abs(pos - Math.round(pos));
    if (d < residual) {
      residual = d;
      index = i;
    }
  }
  return { index, residual };
}

/** The reading rounded to the instrument's resolution, mm. */
export const cpQuantise = (reading: number) => Math.round(reading / CP_RES) * CP_RES;

/* --------------------------------------------------------------- mechanism */

export function cpGrabSlider(s: CpSim) {
  if (s.locked) {
    s.touched = 'the slide is locked';
    return;
  }
  s.held = 'slider';
  s.vel = 0;
  s.touched = 'held the slider';
}

export function cpGrabWheel(s: CpSim) {
  if (s.locked) {
    s.touched = 'the slide is locked';
    return;
  }
  s.held = 'wheel';
  s.vel = 0;
  s.touched = 'turned the thumb roller';
}

/** Drag the slider: the hand sets the opening directly, mm. */
export function cpDragSlider(s: CpSim, open: number) {
  if (s.locked) return;
  s.open = clamp(open, 0, CP_RANGE);
}

/** Drag the thumb roller by an angle in radians: a screw, so the slide moves
 *  by the pitch per turn rather than by the finger. */
export function cpDragWheel(s: CpSim, dAngle: number) {
  if (s.locked) return;
  s.open = clamp(s.open + (dAngle * CP_PITCH) / TAU, 0, CP_RANGE);
}

/** Let go, carrying the hand's velocity (mm/s). */
export function cpRelease(s: CpSim, vel = 0) {
  if (s.held) s.vel = clamp(vel, -600, 600);
  s.held = null;
}

/** Tap the lock screw. */
export function cpToggleLock(s: CpSim) {
  s.locked = !s.locked;
  if (s.locked) {
    s.vel = 0;
    s.held = null;
  }
  s.lockFlash = 1;
  s.touched = s.locked ? 'locked the slide' : 'released the lock screw';
}

/** Tap the zero screw: the vernier is set to read zero at this opening. */
export function cpZero(s: CpSim) {
  s.zeroErr = -s.open;
  s.zeroFlash = 1;
  s.touched = 'zeroed the vernier';
}

/** One step of the mechanism. */
export function cpStep(s: CpSim, dt: number) {
  const step = Math.min(0.1, Math.max(0, dt));
  let left = step;
  while (left > 1e-6) {
    const h = Math.min(SUB, left);
    cpSubstep(s, h);
    left -= h;
  }
  s.t += step;
}

function cpSubstep(s: CpSim, h: number) {
  if (!s.locked && s.held === null) {
    // A mass on a beam: Coulomb friction stops it dead, viscous drag softens
    // the last few millimetres.
    const drag = FRICTION * h;
    const visc = s.vel * VISCOUS * h;
    const decel = drag + Math.abs(visc);
    if (Math.abs(s.vel) <= decel) s.vel = 0;
    else s.vel -= Math.sign(s.vel) * decel;
    s.open += s.vel * h;
  } else if (s.held === null) {
    s.vel = 0;
  }

  // Steel jaws meeting steel: a hard stop with a small bounce.
  if (s.open < 0) {
    s.open = 0;
    if (s.vel < -8) {
      s.contact = Math.min(1, -s.vel / 240);
      s.vel = -s.vel * STOP_E;
    } else s.vel = 0;
  } else if (s.open > CP_RANGE) {
    s.open = CP_RANGE;
    if (s.vel > 8) {
      s.contact = Math.min(1, s.vel / 240);
      s.vel = -s.vel * STOP_E;
    } else s.vel = 0;
  }

  // The clamp closes over about an eighth of a second.
  const target = s.locked ? 1 : 0;
  s.lock += (target - s.lock) * Math.min(1, h * 22);
  s.lockFlash = Math.max(0, s.lockFlash - h * 2.4);
  s.zeroFlash = Math.max(0, s.zeroFlash - h * 2);
  s.contact = Math.max(0, s.contact - h * 5);
}

/** Thumb roller angle, radians: the roller is geared to the slide, no slip. */
export const cpWheelAngle = (s: CpSim) => (s.open / CP_PITCH) * TAU;

/** What the caliper says, for a screen reader or a caption. */
export function cpDescribe(s: CpSim): string {
  const r = cpReading(s);
  const mm = Math.floor(r + 1e-9);
  const hundredths = Math.round((r - mm) * 100);
  const parts: string[] = [`Reading ${mm}.${String(hundredths).padStart(2, '0')} millimetres.`];
  if (s.locked) parts.push('The slide is locked.');
  if (Math.abs(s.zeroErr) > 0.005) {
    parts.push(`Zero error ${s.zeroErr > 0 ? 'plus' : 'minus'} ${Math.abs(s.zeroErr).toFixed(2)} millimetres.`);
  }
  if (s.held === 'wheel') parts.push('Turning the thumb roller.');
  if (s.contact > 0.05) parts.push('The jaws have closed.');
  return parts.join(' ');
}

/* ---------------------------------------------------------------- drawing */

const INK = '#2b3035';
const BENCH: CpGrad = { x0: 0, y0: 0, x1: 0, y1: CP_H, stops: [[0, '#e9e4d8'], [0.5, '#ded7c8'], [1, '#cbc3b1']] };
const STEEL: CpGrad = { x0: 0, y0: CP_BEAM_TOP, x1: 0, y1: CP_BEAM_BOT, stops: [[0, '#f4f7fa'], [0.12, '#dde3e9'], [0.45, '#bcc4cc'], [0.78, '#9aa2ab'], [1, '#7d858e']] };
const STEEL_DARK: CpGrad = { x0: 0, y0: CP_BEAM_TOP, x1: 0, y1: CP_BEAM_BOT, stops: [[0, '#d8dee4'], [0.3, '#b3bac2'], [1, '#7f868f']] };
const JAW: CpGrad = { x0: 0, y0: 70, x1: 0, y1: 204, stops: [[0, '#eef2f6'], [0.3, '#ccd3da'], [0.72, '#a6aeb6'], [1, '#7f878f']] };
const SLIDER: CpGrad = { x0: 0, y0: 84, x1: 0, y1: 152, stops: [[0, '#e4e9ee'], [0.2, '#ccd3da'], [0.7, '#aeb6be'], [1, '#8b939b']] };
const BRASS: CpGrad = { x0: 0, y0: 0, x1: 0, y1: 18, stops: [[0, '#f3dcaa'], [0.45, '#d3ab6b'], [1, '#9a7434']] };
const FACE: CpGrad = { x0: 0, y0: 140, x1: 0, y1: 196, stops: [[0, '#ffffff'], [0.5, '#eef3f6'], [1, '#c9d2d8']] };

/* A stroke font, so every numeral is a path and both renderers draw the same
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
  m: [[0, 6, 0, 2.6], [0, 3.4, 0.7, 2.5, 1.5, 2.5, 1.9, 3.2, 1.9, 6], [1.9, 3.4, 2.6, 2.5, 3.4, 2.5, 3.9, 3.2, 3.9, 6]],
};

/** A string drawn as stroked paths on the 4x6 grid, centred on (x, y). */
function cpText(str: string, x: number, y: number, h: number, color: string, weight = 0.15): CpMark[] {
  const out: CpMark[] = [];
  const k = h / 6;
  const adv = 4.9 * k;
  const w = str.length * adv;
  let cx = x - w / 2 + adv / 2;
  for (const ch of str) {
    if (ch === '.') {
      out.push({ k: 'circ', x: cx, y: y + 2.5 * k, r: Math.max(0.5, h * 0.09), fill: color });
    } else {
      const g = GLYPH[ch];
      if (g) {
        for (const pl of g) {
          let d = '';
          for (let i = 0; i < pl.length; i += 2) {
            d += `${i === 0 ? 'M' : 'L'}${(cx + (pl[i] - 2) * k).toFixed(2)} ${(y + (pl[i + 1] - 3) * k).toFixed(2)} `;
          }
          out.push({ k: 'path', d: d.trim(), stroke: color, sw: Math.max(0.4, h * weight), cap: 'round' });
        }
      }
    }
    cx += adv;
  }
  return out;
}

/** Engraved text: the cut, and the burr of light along its lower edge. */
function cpEngrave(str: string, x: number, y: number, h: number, alpha = 1): CpMark[] {
  const out = cpText(str, x, y + 0.45, h, '#ffffff', 0.16);
  for (const m of out) if ('alpha' in m) m.alpha = 0.42 * alpha;
  const cut = cpText(str, x, y, h, INK, 0.15);
  for (const m of cut) if ('alpha' in m) m.alpha = 0.9 * alpha;
  return [...out, ...cut];
}

const mm = (v: number) => CP_X0 + v * CP_SCALE;

export function cpScene(s: CpSim): { marks: CpMark[] } {
  const marks: CpMark[] = [];
  const reading = cpReading(s);
  const xj = mm(s.open);       // the moving measuring face
  const xv = mm(reading);      // the vernier's zero, which is where it reads
  const beamR = CP_BEAM_R;

  // Deterministic grain: the bench and the brushed steel are the same every
  // frame, so only the instrument moves.
  const hash = (i: number, k: number) => {
    const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };

  // --- the bench: a pale surface, warm in the light from the upper left
  marks.push({ k: 'rect', x: 0, y: 0, w: CP_W, h: CP_H, fill: BENCH });
  for (let i = 0; i < 90; i++) {
    const y = hash(i, 1) * CP_H;
    const x = hash(i, 2) * CP_W;
    marks.push({ k: 'path', d: `M${x.toFixed(1)} ${y.toFixed(1)} h${(8 + hash(i, 3) * 26).toFixed(1)}`, stroke: hash(i, 4) > 0.5 ? '#ffffff' : '#8a8375', sw: 0.7, alpha: 0.07 });
  }

  // --- the shadow the instrument casts on the bench
  for (let i = 0; i < 10; i++) {
    marks.push({ k: 'rect', x: 30 - i * 2.4, y: 196 - i * 1.2, w: beamR - 24 + i * 4.8, h: 16 + i * 2.4, r: 8 + i * 2, fill: '#6d6252', alpha: 0.036 });
  }
  marks.push({ k: 'rect', x: 34, y: 202, w: beamR - 30, h: 9, r: 4, fill: '#5d5344', alpha: 0.07 });
  // a soft pool of light on the bench behind the instrument
  for (let i = 0; i < 6; i++) {
    marks.push({ k: 'circ', x: 196, y: 116, r: 250 - i * 18, fill: '#fffdf4', alpha: 0.022 });
  }

  // --- the depth rod: it runs in a groove in the beam and comes out of the
  // end block, so only the last few millimetres of travel are ever in frame
  {
    const len = Math.min(s.open * CP_SCALE, 17);
    if (len > 0.4) {
      marks.push({ k: 'rect', x: beamR - 6, y: 128.2, w: len + 6, h: 6.4, r: 3, fill: '#5c6167', alpha: 0.26 });
      marks.push({ k: 'rect', x: beamR - 6, y: 125.4, w: len + 6, h: 5.6, r: 2.8, fill: { x0: 0, y0: 125, x1: 0, y1: 132, stops: [[0, '#f4f7fa'], [0.4, '#ccd4db'], [1, '#939ba3']] } });
      marks.push({ k: 'rect', x: beamR - 6, y: 126, w: len + 6, h: 1, fill: '#ffffff', alpha: 0.8 });
    }
  }

  // --- the beam
  // its top face, seen slightly from above: the beam is a bar, not a line
  marks.push({ k: 'rect', x: 26, y: 81, w: beamR - 26, h: 7, fill: { x0: 0, y0: 81, x1: 0, y1: 88, stops: [[0, '#fbfdff'], [0.55, '#eef2f6'], [1, '#d5dbe1']] } });
  marks.push({ k: 'rect', x: 26, y: 81, w: beamR - 26, h: 0.9, fill: '#ffffff', alpha: 0.85 });
  marks.push({ k: 'rect', x: 26, y: 87.2, w: beamR - 26, h: 0.9, fill: '#9aa1a9', alpha: 0.5 });
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_TOP, w: beamR - 26, h: CP_BEAM_BOT - CP_BEAM_TOP, fill: STEEL });
  // brushed steel: fine horizontal lines, denser near the middle
  for (let i = 0; i < 46; i++) {
    const y = CP_BEAM_TOP + 2 + hash(i, 5) * (CP_BEAM_BOT - CP_BEAM_TOP - 4);
    const x = 26 + hash(i, 6) * 240;
    marks.push({ k: 'path', d: `M${x.toFixed(1)} ${y.toFixed(1)} h${(40 + hash(i, 7) * 90).toFixed(1)}`, stroke: hash(i, 8) > 0.55 ? '#ffffff' : '#5f666d', sw: 0.6, alpha: 0.05 });
  }
  // chamfered edges: a lit top edge, a dark lower one
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_TOP, w: beamR - 26, h: 1.6, fill: '#ffffff', alpha: 0.7 });
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_TOP + 1.6, w: beamR - 26, h: 1.2, fill: '#7d848c', alpha: 0.35 });
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_BOT - 2.2, w: beamR - 26, h: 1.4, fill: '#4b525a', alpha: 0.45 });
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_BOT - 0.8, w: beamR - 26, h: 0.8, fill: '#eef2f5', alpha: 0.3 });
  // a sheen down the face and the depth-rod groove along the bottom edge
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_TOP + 3, w: beamR - 26, h: 9, fill: '#ffffff', alpha: 0.12 });
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_BOT - 9, w: beamR - 26, h: 6, fill: '#5f666d', alpha: 0.08 });
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_BOT - 6.4, w: beamR - 26, h: 3.6, fill: { x0: 0, y0: CP_BEAM_BOT - 6.4, x1: 0, y1: CP_BEAM_BOT - 2.8, stops: [[0, '#6a7178'], [0.4, '#565d64'], [1, '#c8cfd6']] } });
  marks.push({ k: 'rect', x: 26, y: CP_BEAM_BOT - 6.6, w: beamR - 26, h: 0.7, fill: '#ffffff', alpha: 0.45 });

  // --- the main scale: millimetres, fives longer, tens numbered
  for (let i = 0; i <= CP_RANGE; i++) {
    const x = mm(i);
    const major = i % 10 === 0;
    const mid = i % 5 === 0;
    const len = major ? 15 : mid ? 11 : 7;
    marks.push({ k: 'path', d: `M${x.toFixed(2)} ${CP_BEAM_TOP + 3} L${x.toFixed(2)} ${(CP_BEAM_TOP + 3 + len).toFixed(2)}`, stroke: '#ffffff', sw: 0.7, alpha: 0.4 });
    marks.push({ k: 'path', d: `M${(x - 0.15).toFixed(2)} ${CP_BEAM_TOP + 2.6} L${(x - 0.15).toFixed(2)} ${(CP_BEAM_TOP + 2.6 + len).toFixed(2)}`, stroke: INK, sw: major ? 1.05 : mid ? 0.85 : 0.7, alpha: major ? 0.95 : 0.8 });
  }
  for (let i = 0; i <= CP_RANGE; i += 10) {
    marks.push(...cpEngrave(String(i), mm(i) + (i === 0 ? 3.2 : 0), CP_BEAM_TOP + 24, 6.6));
  }
  marks.push(...cpEngrave('mm', beamR - 16, CP_BEAM_TOP + 24, 5.4, 0.9));

  // --- the end block the depth rod comes out of
  marks.push({ k: 'rect', x: beamR - 15, y: 84, w: 15, h: 58, r: 2, fill: STEEL_DARK });
  marks.push({ k: 'rect', x: beamR - 15, y: 84, w: 15, h: 1.4, fill: '#ffffff', alpha: 0.6 });
  marks.push({ k: 'rect', x: beamR - 15, y: 140.6, w: 15, h: 1.4, fill: '#4b525a', alpha: 0.5 });
  marks.push({ k: 'circ', x: beamR - 7, y: 128.4, r: 3.4, fill: '#3d4349' });
  marks.push({ k: 'circ', x: beamR - 7, y: 128.4, r: 3.4, stroke: '#e8eef3', sw: 0.7, alpha: 0.5 });

  // --- the fixed jaw, one casting with the beam's left end
  {
    const shiver = s.contact * 0.35 * Math.sin(s.t * 90);
    const fx = 26 + shiver;
    // the shadow it drops on the bench
    marks.push({ k: 'rect', x: fx + 3, y: 200, w: 22, h: 7, r: 3, fill: '#6d6252', alpha: 0.09 });
    // the blade: a vertical measuring face, the outside falling away to a thin tip
    marks.push({ k: 'poly', pts: [fx - 10, 138, fx + 16, 138, fx + 16, 190, fx + 12.6, 199, fx + 5, 199, fx - 6.4, 180, fx - 10, 150], fill: JAW });
    marks.push({ k: 'path', d: `M${fx - 9.6} 148 L${fx - 6} 179 L${fx + 5} 198`, stroke: '#ffffff', sw: 1.2, alpha: 0.38 });
    marks.push({ k: 'path', d: `M${fx + 3.8} 198 L${fx + 11.6} 198`, stroke: '#4b525a', sw: 1.2, alpha: 0.45 });
    // the measuring face: hardened, ground, the only really flat thing here
    marks.push({ k: 'rect', x: fx + 13.2, y: 146, w: 2.8, h: 42, fill: FACE });
    marks.push({ k: 'path', d: `M${fx + 16} 146 L${fx + 16} 188`, stroke: '#5a6168', sw: 0.9, alpha: 0.9 });
    marks.push({ k: 'rect', x: fx + 13.2, y: 146, w: 0.9, h: 42, fill: '#ffffff', alpha: 0.85 });
    // the upper jaw: a slim hook, its inside-measuring face on the outside
    marks.push({ k: 'rect', x: fx, y: 76, w: 16, h: 22, r: 2.5, fill: JAW });
    marks.push({ k: 'rect', x: fx, y: 76, w: 16, h: 1.1, fill: '#ffffff', alpha: 0.5 });
    marks.push({ k: 'rect', x: fx, y: 79, w: 2.4, h: 16, fill: FACE });
    marks.push({ k: 'rect', x: fx + 14.4, y: 79, w: 1.6, h: 16, fill: '#4e555c', alpha: 0.2 });
    // the jaw stands in front of the beam, so it shades it
    marks.push({ k: 'rect', x: fx + 16, y: 90, w: 5, h: 48, fill: '#3f464d', alpha: 0.1 });
  }

  // --- the slider: it rides the beam, so it throws a shadow on it and its top
  // lip hooks over the beam's edge
  {
    const px = xj;
    // shadow under the slider, on the beam
    marks.push({ k: 'rect', x: px + 2, y: CP_BEAM_TOP + 2.5, w: 142, h: 7, fill: '#3f464d', alpha: 0.16 });
    marks.push({ k: 'rect', x: px + 2, y: CP_BEAM_BOT - 2, w: 142, h: 5, fill: '#3f464d', alpha: 0.2 });

    // the body: a plate over the lower band of the beam, with lips top and bottom
    marks.push({ k: 'rect', x: px, y: 116, w: 140, h: 36, r: 1.5, fill: SLIDER });
    marks.push({ k: 'rect', x: px, y: 114.4, w: 140, h: 1.8, fill: '#f4f8fb', alpha: 0.55 });
    marks.push({ k: 'rect', x: px, y: 83.5, w: 140, h: 6.5, r: 1.5, fill: SLIDER });
    // machined edges
    marks.push({ k: 'rect', x: px, y: 83.5, w: 140, h: 1.2, fill: '#ffffff', alpha: 0.7 });
    marks.push({ k: 'rect', x: px, y: 116, w: 140, h: 1.1, fill: '#ffffff', alpha: 0.55 });
    marks.push({ k: 'rect', x: px, y: 115.2, w: 140, h: 1.2, fill: '#5f666d', alpha: 0.5 });
    marks.push({ k: 'rect', x: px, y: 150.6, w: 140, h: 2, fill: '#4b525a', alpha: 0.45 });
    marks.push({ k: 'path', d: `M${px} 86 L${px} 151`, stroke: '#ffffff', sw: 0.9, alpha: 0.5 });
    marks.push({ k: 'path', d: `M${px + 140} 86 L${px + 140} 151`, stroke: '#4b525a', sw: 0.9, alpha: 0.5 });
    // two screws holding the plate to the casting
    for (const sx of [px + 9, px + 133]) {
      marks.push({ k: 'circ', x: sx, y: 119, r: 2.4, fill: '#9aa2aa' });
      marks.push({ k: 'circ', x: sx, y: 119, r: 2.4, stroke: '#5f666d', sw: 0.6, alpha: 0.8 });
      marks.push({ k: 'path', d: `M${sx - 1.5} 119 L${sx + 1.5} 119`, stroke: '#3f464d', sw: 0.8, alpha: 0.9 });
    }

    // --- the vernier: fifty divisions over 49 mm, so one division is 0.98 mm
    for (let i = 0; i <= 50; i++) {
      const x = xv + i * (CP_VERNIER_MM / 50) * CP_SCALE;
      const len = i === 0 ? 12 : i % 5 === 0 ? 9.5 : 6;
      marks.push({ k: 'path', d: `M${x.toFixed(2)} 134 L${x.toFixed(2)} ${(134 - len).toFixed(2)}`, stroke: '#ffffff', sw: 0.6, alpha: 0.35 });
      marks.push({ k: 'path', d: `M${(x - 0.12).toFixed(2)} 134 L${(x - 0.12).toFixed(2)} ${(134 - len).toFixed(2)}`, stroke: INK, sw: i === 0 ? 1.05 : 0.7, alpha: 0.92 });
    }
    // the vernier's own edge, so the two scales never read as one field
    marks.push({ k: 'rect', x: px, y: 120.4, w: 140, h: 1, fill: '#5f666d', alpha: 0.35 });
    for (let i = 0; i < 10; i++) {
      const x = xv + i * 5 * (CP_VERNIER_MM / 50) * CP_SCALE;
      marks.push(...cpEngrave(String(i), x, 140, 5, 0.95));
    }

    // --- the moving jaw, cast with the slider
    marks.push({ k: 'rect', x: px + 5, y: 200, w: 22, h: 7, r: 3, fill: '#6d6252', alpha: 0.09 });
    marks.push({ k: 'poly', pts: [px, 138, px + 26, 138, px + 30, 150, px + 30, 180, px + 19.4, 199, px + 11.6, 199, px + 6, 190, px, 190], fill: JAW });
    marks.push({ k: 'path', d: `M${px + 29.6} 148 L${px + 29.6} 179 L${px + 19} 198`, stroke: '#ffffff', sw: 1.2, alpha: 0.34 });
    marks.push({ k: 'path', d: `M${px + 4.4} 198 L${px + 12.2} 198`, stroke: '#4b525a', sw: 1.2, alpha: 0.45 });
    marks.push({ k: 'rect', x: px, y: 146, w: 2.8, h: 42, fill: FACE });
    marks.push({ k: 'path', d: `M${px} 146 L${px} 188`, stroke: '#5a6168', sw: 0.9, alpha: 0.9 });
    marks.push({ k: 'rect', x: px + 1.9, y: 146, w: 0.9, h: 42, fill: '#ffffff', alpha: 0.85 });
    marks.push({ k: 'rect', x: px, y: 76, w: 16, h: 22, r: 2.5, fill: JAW });
    marks.push({ k: 'rect', x: px, y: 76, w: 16, h: 1.1, fill: '#ffffff', alpha: 0.5 });
    marks.push({ k: 'rect', x: px + 13.6, y: 79, w: 2.4, h: 16, fill: FACE });
    marks.push({ k: 'rect', x: px, y: 79, w: 1.6, h: 16, fill: '#4e555c', alpha: 0.2 });
    marks.push({ k: 'rect', x: px + 16, y: 90, w: 5, h: 26, fill: '#3f464d', alpha: 0.12 });

    // --- the counter: a mechanical digit counter on the slider
    {
      const hx = px + 50;
      const wx = hx + 5;
      const wy = 64;
      const ww = 48;
      const wh = 15;
      marks.push({ k: 'rect', x: hx + 1.5, y: 59, w: 58, h: 29, r: 3, fill: '#3a4046', alpha: 0.3 });
      // the housing stands on a stem bolted to the slider
      marks.push({ k: 'rect', x: hx + 24, y: 83, w: 10, h: 7, fill: '#2b3137' });
      marks.push({ k: 'rect', x: hx + 24, y: 83, w: 1.2, h: 7, fill: '#8f979f', alpha: 0.6 });
      marks.push({ k: 'rect', x: hx + 4, y: 85, w: 50, h: 4, fill: '#3f464d', alpha: 0.22 });
      marks.push({ k: 'rect', x: hx, y: 56, w: 58, h: 29, r: 3, fill: { x0: 0, y0: 56, x1: 0, y1: 85, stops: [[0, '#4c535a'], [0.35, '#2e343a'], [1, '#1b2025']] } });
      marks.push({ k: 'rect', x: hx, y: 56, w: 58, h: 1.2, fill: '#b9c2ca', alpha: 0.5 });
      marks.push({ k: 'rect', x: hx + 2, y: 82, w: 54, h: 2.4, fill: '#0d1013', alpha: 0.6 });
      marks.push({ k: 'rect', x: wx - 1.6, y: wy - 1.6, w: ww + 3.2, h: wh + 3.2, r: 2, fill: BRASS });
      marks.push({ k: 'rect', x: wx - 1.6, y: wy - 1.6, w: ww + 3.2, h: 0.9, fill: '#f7e6bd', alpha: 0.8 });
      marks.push({ k: 'rect', x: wx, y: wy, w: ww, h: wh, r: 1, fill: '#12161a' });
      marks.push({ k: 'rect', x: wx, y: wy, w: ww, h: 5, fill: '#000000', alpha: 0.45 });

      const k = 8.6 / 6;
      const adv = 4.9 * k;
      const x0 = wx + 6.5 + adv / 2;
      const cell = 9.4;
      const yMid = wy + wh / 2 + 0.6;
      const cols: Array<{ v: number; f: number }> = [
        { v: Math.floor(reading / 10) % 10, f: (reading / 10) % 1 },
        { v: Math.floor(reading) % 10, f: reading % 1 },
        { v: Math.floor(reading * 10) % 10, f: (reading * 10) % 1 },
        { v: Math.floor(reading * 100) % 10, f: (reading * 100) % 1 },
      ];
      const rolling: CpMark[] = [];
      const xAt = (i: number) => (i < 2 ? x0 + i * adv : x0 + (i + 1) * adv);
      for (let i = 0; i < 4; i++) {
        const c = cols[i];
        const f = i === 0 ? 0 : Math.min(1, Math.max(0, (c.f - 0.72) / 0.28));
        const d0 = String(c.v);
        const d1 = String((c.v + 1) % 10);
        rolling.push(...cpText(d0, xAt(i), yMid + f * cell, 8.6, '#f2efe6', 0.16));
        rolling.push(...cpText(d1, xAt(i), yMid + f * cell - cell, 8.6, '#f2efe6', 0.16));
      }
      rolling.push(...cpText('.', x0 + 2 * adv, yMid, 8.6, '#f2efe6', 0.16));
      marks.push({ k: 'clip', x: wx, y: wy + 0.4, w: ww, h: wh - 0.8, marks: rolling });
      marks.push({ k: 'rect', x: wx, y: wy, w: ww, h: 3.6, fill: '#ffffff', alpha: 0.1 });
    }

    // --- the lock screw: knurled brass, on top of the slider
    {
      const cx = px + 36;
      const cy = 74;
      const turn = s.lock * 0.55 + s.lockFlash * 0.12;
      marks.push({ k: 'rect', x: cx - 5, y: cy + 6, w: 10, h: 10, fill: '#7d858d' });
      marks.push({ k: 'circ', x: cx, y: cy + 1.5, r: 10.4, fill: '#2b3036', alpha: 0.35 });
      marks.push({ k: 'circ', x: cx, y: cy, r: 9.6, fill: BRASS });
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * TAU + turn;
        const p0 = [cx + Math.sin(a) * 5.2, cy - Math.cos(a) * 5.2];
        const p1 = [cx + Math.sin(a) * 9.3, cy - Math.cos(a) * 9.3];
        marks.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: i % 2 ? '#6d4f22' : '#ffeec4', sw: 0.85, alpha: i % 2 ? 0.42 : 0.45 });
      }
      marks.push({ k: 'circ', x: cx, y: cy, r: 9.6, stroke: '#6d4f22', sw: 0.8, alpha: 0.7 });
      marks.push({ k: 'circ', x: cx, y: cy, r: 4.6, fill: { x0: cx, y0: cy - 4.6, x1: cx, y1: cy + 4.6, stops: [[0, '#fff0cc'], [1, '#b0863f']] } });
      marks.push({ k: 'path', d: `M${cx - 3.4} ${cy} L${cx + 3.4} ${cy}`, stroke: '#5d4319', sw: 1.5, alpha: 0.8, cap: 'round' });
      marks.push({ k: 'circ', x: cx - 3.2, y: cy - 3.4, r: 2.6, fill: '#ffffff', alpha: 0.35 });
      marks.push({ k: 'rect', x: px + 20, y: CP_BEAM_TOP + 1, w: 34, h: 3 + s.lock * 3, r: 1, fill: '#7f868e', alpha: 0.55 });
    }

    // --- the zero screw: small, slotted brass, on the plate
    {
      const cx = px + 127;
      const cy = 143;
      marks.push({ k: 'circ', x: cx, y: cy + 1, r: 5.4, fill: '#3f464d', alpha: 0.35 });
      marks.push({ k: 'circ', x: cx, y: cy, r: 5, fill: BRASS });
      marks.push({ k: 'circ', x: cx, y: cy, r: 5, stroke: '#6d4f22', sw: 0.7, alpha: 0.7 });
      const a = s.zeroFlash * 1.4;
      marks.push({ k: 'path', d: `M${(cx - Math.cos(a) * 3.4).toFixed(2)} ${(cy - Math.sin(a) * 3.4).toFixed(2)} L${(cx + Math.cos(a) * 3.4).toFixed(2)} ${(cy + Math.sin(a) * 3.4).toFixed(2)}`, stroke: '#5d4319', sw: 1.1, alpha: 0.85 });
      marks.push({ k: 'circ', x: cx - 1.6, y: cy - 1.8, r: 1.5, fill: '#ffffff', alpha: 0.4 });
    }

    // --- the thumb roller: knurled, geared to the slide, so it turns as it moves
    {
      const cx = px + 36;
      const cy = 158;
      const r = 12;
      const a0 = cpWheelAngle(s);
      marks.push({ k: 'rect', x: cx - r - 2, y: cy - r - 1, w: 2 * r + 4, h: 2 * r + 3, r: 3, fill: '#5a6168', alpha: 0.25 });
      marks.push({ k: 'circ', x: cx, y: cy + 1.6, r: r + 0.8, fill: '#2f353b', alpha: 0.4 });
      marks.push({ k: 'circ', x: cx, y: cy, r, fill: { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r, stops: [[0, '#e3e9ee'], [0.4, '#b6bec6'], [1, '#7b838b']] } });
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU + a0;
        const p0 = [cx + Math.sin(a) * 6.6, cy - Math.cos(a) * 6.6];
        const p1 = [cx + Math.sin(a) * (r - 0.6), cy - Math.cos(a) * (r - 0.6)];
        marks.push({ k: 'path', d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} L${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`, stroke: i % 2 ? '#565d64' : '#ffffff', sw: 0.85, alpha: i % 2 ? 0.34 : 0.5 });
      }
      marks.push({ k: 'circ', x: cx, y: cy, r, stroke: '#5a6168', sw: 0.9, alpha: 0.8 });
      marks.push({ k: 'circ', x: cx, y: cy, r: 5.6, fill: { x0: cx, y0: cy - 5.6, x1: cx, y1: cy + 5.6, stops: [[0, '#f6f9fb'], [1, '#a8b0b8']] } });
      marks.push({ k: 'circ', x: cx, y: cy, r: 1.8, fill: '#5a6168', alpha: 0.7 });
      marks.push({ k: 'path', d: `M${cx - r * 0.55} ${cy - r * 0.62} A${r * 0.82} ${r * 0.82} 0 0 1 ${cx + r * 0.1} ${cy - r * 0.86}`, stroke: '#ffffff', sw: 1.6, alpha: 0.35, cap: 'round' });
    }
  }

  // --- light: a warm specular along the beam's top edge and a soft sheen
  marks.push({ k: 'rect', x: 30, y: CP_BEAM_TOP + 2, w: beamR - 34, h: 2.2, fill: '#ffffff', alpha: 0.16 });
  marks.push({ k: 'rect', x: 30, y: CP_BEAM_TOP + 30, w: beamR - 34, h: 6, fill: '#ffffff', alpha: 0.05 });

  return { marks };
}
