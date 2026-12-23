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

export const CP_W = 620;
export const CP_H = 330;

/** Measuring range, mm. A 75 mm caliper: small enough to draw the whole
 *  instrument, long enough for the vernier to have somewhere to live. */
export const CP_RANGE = 75;
/** Vernier length, mm: fifty divisions of 0.98 mm. */
export const CP_VERNIER_MM = 49;
/** Resolution, mm: one vernier division. */
export const CP_RES = 0.02;
/** Thumb roller pitch: one turn moves the slide this far, mm. */
export const CP_PITCH = 12;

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

/* The instrument is a solid on a bench, not a flat elevation. Every part is a
 * box or a prism in millimetres: x along the beam, y up from the bench, z out
 * of the scale face. A camera above and to the left of the instrument
 * projects them with a little perspective, and each face is shaded from its
 * own normal, so the beam reads as a bar with four faces, the jaws have a
 * thickness, and the steel picks up the studio above it and the bench below
 * it. The scale is cut into the front face and projected with it. */

type V3 = [number, number, number];

const vadd = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vmul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const vdot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vunit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The camera: above the bench, to the left of the instrument, a little back. */
const CAM_YAW = -0.34;
const CAM_PITCH = 0.40;
const CAM_DIST = 1700;
const CY_ = Math.cos(CAM_YAW);
const SY_ = Math.sin(CAM_YAW);
const CP_ = Math.cos(CAM_PITCH);
const SP_ = Math.sin(CAM_PITCH);
/** The point the camera looks at, in millimetres. */
const FOCUS: V3 = [56, 34, 0];

/** World direction into camera axes. */
function camDir(p: V3): V3 {
  const x1 = p[0] * CY_ + p[2] * SY_;
  const z1 = -p[0] * SY_ + p[2] * CY_;
  return [x1, p[1] * CP_ - z1 * SP_, p[1] * SP_ + z1 * CP_];
}

function camPoint(p: V3): V3 {
  return camDir(vsub(p, FOCUS));
}

/** A world point in scene pixels, before the frame is placed. */
const rawProj = (p: V3): [number, number] => {
  const c = camPoint(p);
  const k = CAM_DIST / (CAM_DIST + c[2]);
  return [c[0] * k, -c[1] * k];
};

/** The frame that holds the whole instrument at every opening. */
const ENVELOPE: V3[] = [];
for (const x of [-26, 145]) for (const y of [-2, 76]) for (const z of [-8, 11]) ENVELOPE.push([x, y, z]);

const FIT = (() => {
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of ENVELOPE) {
    const [x, y] = rawProj(p);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
})();

/** Pixels per millimetre. */
export const CP_SCALE = Math.min((CP_W - 36) / FIT.w, (CP_H - 74) / FIT.h);
const OX = CP_W / 2 - ((FIT.minX + FIT.maxX) / 2) * CP_SCALE;
/** The jaws stand on the bench a little below the middle of the frame. */
const OY = CP_H * 0.775 - rawProj([FOCUS[0], 0, 0])[1] * CP_SCALE;

/** A world point in scene pixels. */
export function cpProject(p: V3): [number, number] {
  const [x, y] = rawProj(p);
  return [OX + CP_SCALE * x, OY + CP_SCALE * y];
}

/** Depth of a world point in camera axes: larger is further away. */
const camDepth = (p: V3) => camPoint(p)[2];

/* --------------------------------------------------------------- materials */

type Mat = { base: string; metal: number; rough: number };

const M_STEEL: Mat = { base: '#c2cad1', metal: 0.95, rough: 0.26 };
const M_STEEL_DK: Mat = { base: '#98a1a9', metal: 0.9, rough: 0.4 };
const M_JAW: Mat = { base: '#ccd3d9', metal: 0.96, rough: 0.2 };
const M_HARD: Mat = { base: '#dbe2e8', metal: 0.98, rough: 0.12 };
const M_BRASS: Mat = { base: '#c79c56', metal: 0.9, rough: 0.28 };
const M_DARK: Mat = { base: '#2f353b', metal: 0.55, rough: 0.5 };
const M_GLASS: Mat = { base: '#10161b', metal: 0.3, rough: 0.12 };

const LIGHT = vunit([-0.44, 0.66, 0.61]);
const HALF = vunit(vadd(LIGHT, [0, 0, 1]));

const hexRgb = (h: string): [number, number, number] => {
  const v = parseInt(h.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const hex2 = (n: number) => {
  const v = Math.max(0, Math.min(255, Math.round(n)));
  return (v < 16 ? '0' : '') + v.toString(16);
};
const rgbHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/** The room the steel reflects: a bright ceiling, a horizon, a dark bench. */
const ENV: Array<[number, string]> = [
  [1, '#f2f6f9'],
  [0.66, '#e9eff4'],
  [0.34, '#dde4ea'],
  [0.08, '#ccd4da'],
  [-0.08, '#c2c6c7'],
  [-0.42, '#8b8577'],
  [-1, '#5c564b'],
];

function envAt(y: number, x = 0): [number, number, number] {
  const side = 1 + Math.max(-0.16, Math.min(0.16, -x * 0.14));
  for (let i = 1; i < ENV.length; i++) {
    if (y >= ENV[i][0]) {
      const a = ENV[i - 1];
      const b = ENV[i];
      const t = (y - b[0]) / (a[0] - b[0] || 1);
      const ca = hexRgb(a[1]);
      const cb = hexRgb(b[1]);
      return [(cb[0] + (ca[0] - cb[0]) * t) * side, (cb[1] + (ca[1] - cb[1]) * t) * side, (cb[2] + (ca[2] - cb[2]) * t) * side];
    }
  }
  const last = hexRgb(ENV[ENV.length - 1][1]);
  return [last[0] * side, last[1] * side, last[2] * side];
}

/** A face's colour: diffuse under the studio light plus what the metal
 *  reflects, with a specular lobe where the light glances off it. */
function shade(mat: Mat, n: V3): string {
  const nc = camDir(n);
  const ndv = Math.max(0, nc[2]);
  const ndl = Math.max(0, vdot(nc, LIGHT));
  const ndh = Math.max(0, vdot(nc, HALF));
  const refl: V3 = [2 * ndv * nc[0], 2 * ndv * nc[1], 2 * ndv * nc[2] - 1];
  const env = envAt(refl[1], refl[0]);
  const base = hexRgb(mat.base);
  const fres = Math.pow(1 - ndv, 4);
  const k = mat.metal * (0.42 + 0.58 * fres);
  const diff = 0.18 + 0.82 * ndl;
  const spec = Math.pow(ndh, 26 + 90 * mat.rough) * (0.45 + 0.75 * fres);
  // a face seen edge-on reflects the horizon in a real instrument, but a flat
  // panel of it reads as glass, so the grazing reflection is damped
  const graze = 0.52 + 0.48 * ndv;
  return rgbHex(
    (base[0] * (1 - k) * diff + env[0] * k * (0.6 + 0.4 * diff)) * graze + 255 * spec * 0.8,
    (base[1] * (1 - k) * diff + env[1] * k * (0.6 + 0.4 * diff)) * graze + 255 * spec * 0.8,
    (base[2] * (1 - k) * diff + env[2] * k * (0.6 + 0.4 * diff)) * graze + 255 * spec * 0.8,
  );
}

const mixHex = (a: string, b: string, t: number): string => {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  return rgbHex(ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t);
};

/* A stroke font, so every numeral is a path and both renderers draw the same
 * thing without a font file. Glyphs live on a 4 wide by 6 tall grid, y down. */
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

/** A plane on the instrument: origin, the two in-plane axes and the normal. */
type Frame = { o: V3; su: V3; sv: V3; n: V3 };

const onFace = (f: Frame, s: number, t: number): V3 => [
  f.o[0] + f.su[0] * s + f.sv[0] * t,
  f.o[1] + f.su[1] * s + f.sv[1] * t,
  f.o[2] + f.su[2] * s + f.sv[2] * t,
];

const faceFront = (o: V3): Frame => ({ o, su: [1, 0, 0], sv: [0, 1, 0], n: [0, 0, 1] });

/** A stroke on a face: two projected points. */
function faceLine(out: CpMark[], f: Frame, s0: number, t0: number, s1: number, t1: number, color: string, sw: number, alpha = 1) {
  const a = cpProject(onFace(f, s0, t0));
  const b = cpProject(onFace(f, s1, t1));
  out.push({ k: 'path', d: `M${a[0].toFixed(2)} ${a[1].toFixed(2)} L${b[0].toFixed(2)} ${b[1].toFixed(2)}`, stroke: color, sw, alpha });
}

/** A filled rectangle lying on a face. */
function faceRect(out: CpMark[], f: Frame, s0: number, t0: number, s1: number, t1: number, fill: string, alpha = 1) {
  const p = [onFace(f, s0, t0), onFace(f, s1, t0), onFace(f, s1, t1), onFace(f, s0, t1)];
  const pts: number[] = [];
  for (const q of p) {
    const [x, y] = cpProject(q);
    pts.push(x, y);
  }
  out.push({ k: 'poly', pts, fill, alpha });
}

/** Text drawn on a face, in millimetres, following its perspective. `t` is the
 *  middle of the glyphs, `h` their height. */
function faceText(out: CpMark[], f: Frame, str: string, s: number, t: number, h: number, color: string, weight = 0.15, alpha = 1) {
  const k = h / 6;
  const adv = 4.9 * k;
  let cs = s - (str.length * adv) / 2 + adv / 2;
  for (const ch of str) {
    if (ch === '.') {
      const [x, y] = cpProject(onFace(f, cs, t - 2.4 * k));
      out.push({ k: 'circ', x, y, r: Math.max(0.45, h * 0.085), fill: color, alpha });
    } else {
      const g = GLYPH[ch];
      if (g) {
        for (const pl of g) {
          let d = '';
          for (let i = 0; i < pl.length; i += 2) {
            const [x, y] = cpProject(onFace(f, cs + (pl[i] - 2) * k, t + (3 - pl[i + 1]) * k));
            d += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)} `;
          }
          out.push({ k: 'path', d: d.trim(), stroke: color, sw: Math.max(0.4, h * weight), cap: 'round', alpha });
        }
      }
    }
    cs += adv;
  }
}

/** A cut mark on a face: the groove, and the lip of light under it. */
function engraveLine(out: CpMark[], f: Frame, s0: number, t0: number, s1: number, t1: number, sw: number, alpha = 1) {
  faceLine(out, f, s0, t0 - 0.26, s1, t1 - 0.26, '#ffffff', sw * 0.8, 0.5 * alpha);
  faceLine(out, f, s0, t0, s1, t1, INK, sw, alpha);
}

function engraveText(out: CpMark[], f: Frame, str: string, s: number, t: number, h: number, alpha = 1) {
  faceText(out, f, str, s, t - 0.3, h, '#ffffff', 0.17, 0.45 * alpha);
  faceText(out, f, str, s, t, h, INK, 0.2, alpha);
}

/* ------------------------------------------------------------------ solids */

const facing = (n: V3) => camDir(n)[2] > 0.015;

function faceMark(out: CpMark[], pts: V3[], fill: string, alpha = 1) {
  const flat: number[] = [];
  for (const p of pts) {
    const [x, y] = cpProject(p);
    flat.push(x, y);
  }
  out.push({ k: 'poly', pts: flat, fill, alpha });
}

/** One face of a solid: shaded, with a soft edge so it separates from its
 *  neighbour instead of melting into it. */
function face(out: CpMark[], pts: V3[], n: V3, mat: Mat, edge = 0.35) {
  if (!facing(n)) return;
  // a side face is seen almost edge-on and catches the horizon in a thin bright
  // strip, which reads as glass; steel sides are darker than that
  const side = Math.abs(n[0]) > 0.9 ? 0.78 : 1;
  const c0 = shade(mat, n);
  const c = side === 1 ? c0 : mixHex(c0, '#2a3138', 0.32);
  faceMark(out, pts, c);
  const flat: number[] = [];
  for (const p of pts) {
    const [x, y] = cpProject(p);
    flat.push(x, y);
  }
  out.push({ k: 'poly', pts: flat, stroke: mixHex(c, '#1b2126', 0.5), sw: 0.55, alpha: edge });
}

/** A rectangular solid. Faces are drawn far to near. */
function box(out: CpMark[], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: Mat, edge = 0.35) {
  const faces: Array<{ pts: V3[]; n: V3; d: number }> = [
    { pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], n: [0, 0, 1], d: 0 },
    { pts: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], n: [0, 0, -1], d: 0 },
    { pts: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], n: [0, 1, 0], d: 0 },
    { pts: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], n: [0, -1, 0], d: 0 },
    { pts: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], n: [1, 0, 0], d: 0 },
    { pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], n: [-1, 0, 0], d: 0 },
  ];
  for (const f of faces) {
    let d = 0;
    for (const p of f.pts) d += camDepth(p);
    f.d = d / 4;
  }
  faces.sort((a, b) => b.d - a.d);
  for (const f of faces) face(out, f.pts, f.n, mat, edge);
}

/** A prism: an outline in the instrument's plane, extruded along z. */
function prism(out: CpMark[], outline: Array<[number, number]>, z0: number, z1: number, mat: Mat, edge = 0.35) {
  // front and back, wound so their normals point out of the solid
  const front = outline.map(([x, y]) => [x, y, z1] as V3);
  const back = outline.map(([x, y]) => [x, y, z0] as V3).reverse();
  face(out, front, [0, 0, 1], mat, edge);
  face(out, back, [0, 0, -1], mat, edge);
  const sides: Array<{ pts: V3[]; n: V3; d: number }> = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    // outward normal of a counter-clockwise outline
    const n = vunit([ey, -ex, 0] as V3);
    const pts: V3[] = [[a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [a[0], a[1], z0]];
    let d = 0;
    for (const p of pts) d += camDepth(p);
    sides.push({ pts, n, d: d / 4 });
  }
  sides.sort((a, b) => b.d - a.d);
  for (const s of sides) face(out, s.pts, s.n, mat, edge);
}

/** A cylinder about the z axis: the rim, then the cap facing the camera. */
function cylZ(out: CpMark[], cx: number, cy: number, r: number, z0: number, z1: number, mat: Mat, segs = 28) {
  const quads: Array<{ pts: V3[]; n: V3; d: number }> = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU;
    const a1 = ((i + 1) / segs) * TAU;
    const p0: V3 = [cx + Math.sin(a0) * r, cy - Math.cos(a0) * r, z1];
    const p1: V3 = [cx + Math.sin(a1) * r, cy - Math.cos(a1) * r, z1];
    const n = vunit([Math.sin((a0 + a1) / 2), -Math.cos((a0 + a1) / 2), 0] as V3);
    const pts: V3[] = [p0, p1, [p1[0], p1[1], z0], [p0[0], p0[1], z0]];
    let d = 0;
    for (const p of pts) d += camDepth(p);
    quads.push({ pts, n, d: d / 4 });
  }
  quads.sort((a, b) => b.d - a.d);
  for (const q of quads) face(out, q.pts, q.n, mat, 0.25);
  const cap: V3[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * TAU;
    cap.push([cx + Math.sin(a) * r, cy - Math.cos(a) * r, z1]);
  }
  face(out, cap, [0, 0, 1], mat, 0.3);
}

/** A cylinder about the y axis: the rim, then the top face. */
function cylY(out: CpMark[], cx: number, cz: number, r: number, y0: number, y1: number, mat: Mat, segs = 24) {
  const quads: Array<{ pts: V3[]; n: V3; d: number }> = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU;
    const a1 = ((i + 1) / segs) * TAU;
    const p0: V3 = [cx + Math.sin(a0) * r, y1, cz + Math.cos(a0) * r];
    const p1: V3 = [cx + Math.sin(a1) * r, y1, cz + Math.cos(a1) * r];
    const n = vunit([Math.sin((a0 + a1) / 2), 0, Math.cos((a0 + a1) / 2)] as V3);
    const pts: V3[] = [p0, p1, [p1[0], y0, p1[2]], [p0[0], y0, p0[2]]];
    let d = 0;
    for (const p of pts) d += camDepth(p);
    quads.push({ pts, n, d: d / 4 });
  }
  quads.sort((a, b) => b.d - a.d);
  for (const q of quads) face(out, q.pts, q.n, mat, 0.25);
  const cap: V3[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * TAU;
    cap.push([cx + Math.sin(a) * r, y1, cz + Math.cos(a) * r]);
  }
  face(out, cap, [0, 1, 0], mat, 0.3);
}

/** Fine lines across a face, so a machined surface has a grain and not a
 *  gradient. Deterministic: the same face is brushed the same every frame. */
function brush(out: CpMark[], f: Frame, s0: number, s1: number, t0: number, t1: number, count: number, seed: number, alpha = 0.05) {
  const hash = (i: number) => {
    const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < count; i++) {
    const t = t0 + hash(i) * (t1 - t0);
    const a = s0 + hash(i + 91) * (s1 - s0);
    const b = a + (s1 - s0) * (0.25 + hash(i + 37) * 0.7);
    const light = hash(i + 53) > 0.5;
    faceLine(out, f, a, t, Math.min(b, s1), t, light ? '#ffffff' : '#3d444b', 0.55, light ? alpha : alpha * 0.9);
  }
}

/* ------------------------------------------------------------------- scene */

const INK = '#20262b';

/** The instrument's millimetre layout, so the parts stay in proportion. */
const BEAM_X0 = -24;
const BEAM_X1 = 140;
const BEAM_Y0 = 38;
const BEAM_Y1 = 58;
const BEAM_Z = 4;
const TIP_Y = 0;
const PLATE_Y0 = 24;
const PLATE_Y1 = 44;
const PLATE_Z = 7.2;
const PLATE_LEN = 58;
const CLAMP_Y0 = 54;
const CLAMP_Y1 = 60;
const COUNTER_Y0 = 60;
const COUNTER_Y1 = 71;
const COUNTER_X0 = 26;
const COUNTER_X1 = 46;
const COUNTER_Z = 8;
const ROLLER_Y = 16;

/** Where the controls are, in millimetres, so a hit test and the drawing
 *  cannot drift apart. */
export const cpHotspots = (s: CpSim) => {
  const o = s.open;
  const pt = (p: V3, r: number) => {
    const [x, y] = cpProject(p);
    return { x, y, r };
  };
  return {
    slider: pt([o + PLATE_LEN * 0.55, (PLATE_Y0 + PLATE_Y1) / 2, PLATE_Z], 15 * CP_SCALE),
    wheel: pt([o + 14, ROLLER_Y, 11.2], 8 * CP_SCALE),
    lock: pt([o + 12, 66, 0], 8.4 * CP_SCALE),
    zero: pt([o + 52, 30, PLATE_Z], 5.6 * CP_SCALE),
    jaw: pt([o, 20, BEAM_Z], 6 * CP_SCALE),
    vernierZero: pt([cpReading(s), 40, PLATE_Z], 3 * CP_SCALE),
  };
};

/** The light, in the instrument's own frame: above, to the left, a little in
 *  front, so the shadow falls to the right and away. */
const LIGHT_W = vunit([-0.34, 0.94, 0.28]);

/** Where a point's shadow lands on the bench. */
const onBench = (p: V3): V3 => {
  const t = p[1] / LIGHT_W[1];
  return [p[0] - LIGHT_W[0] * t, 0, p[2] - LIGHT_W[2] * t];
};

export function cpScene(s: CpSim): { marks: CpMark[] } {
  const marks: CpMark[] = [];
  const open = s.open;
  const reading = cpReading(s);

  // Deterministic grain: the bench and the brushed steel are the same every
  // frame, so only the instrument moves.
  const hash = (i: number, k: number) => {
    const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };

  const baseY = cpProject([FOCUS[0], 0, 0])[1];

  /* --- the bench: a pale surface, lit from the upper left ----------------- */
  marks.push({ k: 'rect', x: 0, y: 0, w: CP_W, h: CP_H, fill: { x0: 0, y0: 0, x1: 0, y1: CP_H, stops: [[0, '#cdc6b7'], [0.18, '#ddd7c9'], [0.52, '#ece7db'], [0.82, '#f4f0e7'], [1, '#f7f4ec']] } });
  for (let i = 0; i < 8; i++) marks.push({ k: 'circ', x: CP_W * 0.3, y: CP_H * 0.22, r: 330 - i * 30, fill: '#fffdf6', alpha: 0.035 });
  for (let i = 0; i < 150; i++) {
    const y = hash(i, 1) * CP_H;
    const x = hash(i, 2) * CP_W;
    marks.push({ k: 'path', d: `M${x.toFixed(1)} ${y.toFixed(1)} h${(5 + hash(i, 3) * 34).toFixed(1)}`, stroke: hash(i, 4) > 0.56 ? '#ffffff' : '#8c8474', sw: 0.7, alpha: 0.045 });
  }

  /* --- the shadow, thrown to the right and away from the light ------------ */
  {
    // one footprint on the bench, offset away from the light and softened by
    // a handful of slightly larger passes: a shadow, not a diagram of one
    const quad = (dx: number, dz: number): number[] => {
      const corners: V3[] = [
        [BEAM_X0 + 6 + dx, 0, -5 + dz],
        [BEAM_X1 + 10 + dx, 0, -5 + dz],
        [BEAM_X1 + 20 + dx, 0, -22 + dz],
        [BEAM_X0 + 14 + dx, 0, -22 + dz],
      ];
      const out: number[] = [];
      for (const c of corners) {
        const [x, y] = cpProject(c);
        out.push(x, y);
      }
      return out;
    };
    for (let k = 13; k >= 0; k--) {
      const base = quad(k * 1.4, -k * 0.5);
      const cx = base.reduce((a, v, i) => (i % 2 === 0 ? a + v : a), 0) / 4;
      const cy = base.reduce((a, v, i) => (i % 2 === 1 ? a + v : a), 0) / 4;
      const grow = 1 + k * 0.012;
      const out: number[] = [];
      for (let i = 0; i < base.length; i += 2) out.push(cx + (base[i] - cx) * grow, cy + (base[i + 1] - cy) * grow);
      marks.push({ k: 'poly', pts: out, fill: '#5a5142', alpha: k === 0 ? 0.07 : 0.008 });
    }
    const w = (BEAM_X1 - BEAM_X0) * CP_SCALE * 0.5;
    const bx = cpProject([FOCUS[0], 0, 0])[0];
    for (let i = 34; i >= 0; i--) {
      const t = i / 34;
      marks.push({ k: 'circ', x: bx + 2, y: baseY - 1, r: w * (0.3 + t * 0.34), fill: '#4a4336', alpha: 0.006 });
    }
    marks.push({ k: 'rect', x: bx - w * 0.44, y: baseY - 2.2, w: w * 0.88, h: 2.4, r: 1.2, fill: '#39332a', alpha: 0.18 });
  }

  /* --- the bench darkens just where the instrument stands ---------------- */
  {
    const bx = cpProject([FOCUS[0], 0, 0])[0];
    const w = (BEAM_X1 - BEAM_X0) * CP_SCALE * 0.5;
    for (let i = 0; i < 7; i++) {
      marks.push({ k: 'rect', x: bx - w * 0.62 - i * 3, y: baseY - 4 + i * 2, w: w * 1.24 + i * 6, h: 6 + i * 2.4, r: 3, fill: '#6b6355', alpha: 0.035 });
    }
  }

  /* --- the beam ---------------------------------------------------------- */
  box(marks, BEAM_X0, BEAM_X1, BEAM_Y0, BEAM_Y1, -BEAM_Z, BEAM_Z, M_STEEL);
  const beamFace = faceFront([0, BEAM_Y0, BEAM_Z + 0.02]);
  brush(marks, beamFace, BEAM_X0 + 2, BEAM_X1 - 2, 1, 19, 46, 3, 0.05);
  faceLine(marks, beamFace, BEAM_X0, 19.4, BEAM_X1, 19.4, '#ffffff', 0.8, 0.5);
  faceLine(marks, beamFace, BEAM_X0, 18.9, BEAM_X1, 18.9, '#5c646b', 0.7, 0.32);
  faceLine(marks, beamFace, BEAM_X0, 0.7, BEAM_X1, 0.7, '#4e555c', 0.8, 0.42);
  faceLine(marks, beamFace, BEAM_X0, 1.2, BEAM_X1, 1.2, '#ffffff', 0.6, 0.28);

  faceRect(marks, beamFace, BEAM_X0 + 1, 11.6, BEAM_X1 - 1, 13.4, '#ffffff', 0.07);
  faceRect(marks, beamFace, BEAM_X0 + 1, 13.4, BEAM_X1 - 1, 14.2, '#ffffff', 0.035);
  faceRect(marks, beamFace, BEAM_X0 + 1, 3.2, BEAM_X1 - 1, 4.6, '#5c646b', 0.06);

  /* --- the main scale: millimetres, fives longer, tens numbered ---------- */
  for (let i = 0; i <= CP_RANGE; i++) {
    const major = i % 10 === 0;
    const mid = i % 5 === 0;
    const len = major ? 6.4 : mid ? 4.4 : 2.9;
    engraveLine(marks, beamFace, i, 6, i, 6 + len, major ? 0.8 : mid ? 0.65 : 0.5, major ? 1 : 0.85);
  }
  for (let i = 0; i <= CP_RANGE; i += 10) {
    engraveText(marks, beamFace, String(i), i + (i === 0 ? 2.4 : 0), 15, 4.4, 1);
  }
  engraveText(marks, beamFace, '0.02 mm', BEAM_X1 - 11, 15.2, 2.6, 0.7);

  /* --- what the slider shades: the plate and the clamp sit proud of the
   *     beam, so they darken it below them ---------------------------------- */
  {
    const o = open;
    for (let i = 0; i < 5; i++) {
      faceRect(marks, beamFace, o - 0.5 - i * 0.4, 0, o + PLATE_LEN + i * 0.4, 5.4 - i * 0.5, '#3f464d', 0.05);
    }
    for (let i = 0; i < 4; i++) {
      faceRect(marks, beamFace, o - 0.4 - i * 0.3, 15.4 - i * 0.4, o + PLATE_LEN + i * 0.3, 19.6, '#3f464d', 0.045);
    }
  }

  /* --- the depth rod ----------------------------------------------------- */
  {
    const len = Math.min(open * 0.62, 13);
    // the collar the rod runs in, bolted to the beam's end
    box(marks, BEAM_X1 - 6, BEAM_X1 + 1.5, 37.4, 46.6, -3.4, 3.4, M_STEEL_DK, 0.45);
    const cf3 = faceFront([0, 37.4, 3.42]);
    faceLine(marks, cf3, BEAM_X1 - 5.4, 8.6, BEAM_X1 + 1, 8.6, '#ffffff', 0.7, 0.5);
    faceLine(marks, cf3, BEAM_X1 - 5.4, 0.6, BEAM_X1 + 1, 0.6, '#4e555c', 0.7, 0.45);
    const [scx, scy] = cpProject([BEAM_X1 - 2.2, 42, 3.44]);
    marks.push({ k: 'circ', x: scx, y: scy, r: 1.6 * CP_SCALE, fill: '#7d858d' });
    marks.push({ k: 'circ', x: scx, y: scy, r: 1.6 * CP_SCALE, stroke: '#3f464d', sw: 0.6, alpha: 0.7 });
    if (len > 0.4) {
      box(marks, BEAM_X1 + 1, BEAM_X1 + 1.6 + len, 40.2, 43.8, -1.5, 1.5, M_STEEL, 0.4);
      // the rod's own shadow on the collar face, so it sits in it
      faceRect(marks, cf3, BEAM_X1 + 0.2, 1.6, BEAM_X1 + 1.4, 7.6, '#3f464d', 0.18);
    }
  }

  /* --- the fixed jaw: one casting with the beam's left end ---------------- */
  {
    const dx = s.contact * 0.16 * Math.sin(s.t * 90);
    prism(marks, [
      [dx + 0, BEAM_Y1],
      [dx - 22, BEAM_Y1],
      [dx - 22, 34],
      [dx - 14, 7],
      [dx - 9, TIP_Y],
      [dx + 0, TIP_Y],
    ], -BEAM_Z, BEAM_Z, M_JAW);
    const jf = faceFront([dx, TIP_Y, BEAM_Z + 0.02]);
    faceRect(marks, jf, -0.9, 0, 0, BEAM_Y0 - TIP_Y, '#e9eff4');
    faceLine(marks, jf, 0, 0, 0, BEAM_Y0 - TIP_Y, '#ffffff', 0.9, 0.6);
    faceLine(marks, jf, -0.9, 0, -0.9, BEAM_Y0 - TIP_Y, '#79828a', 0.7, 0.7);
    faceLine(marks, jf, -8, 1.4, -0.9, 1.4, '#ffffff', 0.7, 0.45);
    faceLine(marks, jf, -10, 3.6, -0.9, 3.6, '#5d666e', 0.6, 0.3);
    brush(marks, jf, -20, -1.5, 5, BEAM_Y0 - TIP_Y - 3, 24, 11, 0.05);
    faceRect(marks, jf, -17, 9, -5, 22, '#9aa3ab', 0.18);
    faceLine(marks, jf, -17, 9, -5, 9, '#ffffff', 0.7, 0.4);
    faceLine(marks, jf, -17, 22, -5, 22, '#5d666e', 0.7, 0.45);
    faceLine(marks, jf, -17, 9, -17, 22, '#5d666e', 0.6, 0.35);
    faceRect(marks, jf, -21.6, 4, -20.2, 34, '#8f979f', 0.35);
    engraveText(marks, jf, 'NATIVE', -11, 27.5, 2.6, 0.8);
    engraveText(marks, jf, '75 mm', -11, 15.5, 2.2, 0.7);
    box(marks, dx - 11, dx, BEAM_Y1 - 2, 64, -BEAM_Z, BEAM_Z, M_JAW);
    const ufj = faceFront([dx, BEAM_Y1, BEAM_Z + 0.02]);
    faceRect(marks, ufj, -11, 4, -9.4, 6, '#e9eff4');
    faceLine(marks, ufj, -9.4, 4, -9.4, 6, '#ffffff', 1, 0.85);
  }

  /* --- the slider: the plate in front of the scale ------------------------ */
  {
    const o = open;
    box(marks, o, o + PLATE_LEN, PLATE_Y0, PLATE_Y1, BEAM_Z, PLATE_Z, M_STEEL, 0.45);
    const pf = faceFront([0, PLATE_Y0, PLATE_Z + 0.02]);
    brush(marks, pf, o + 1, o + PLATE_LEN - 1, 1, 18, 30, 7, 0.05);
    faceLine(marks, pf, o, PLATE_Y1 - PLATE_Y0, o + PLATE_LEN, PLATE_Y1 - PLATE_Y0, '#ffffff', 0.9, 0.6);
    faceLine(marks, pf, o, PLATE_Y1 - PLATE_Y0 - 0.6, o + PLATE_LEN, PLATE_Y1 - PLATE_Y0 - 0.6, '#4e555c', 0.6, 0.38);
    faceLine(marks, pf, o, 0.8, o + PLATE_LEN, 0.8, '#4e555c', 0.8, 0.48);
    faceLine(marks, pf, o + PLATE_LEN, 0.8, o + PLATE_LEN, PLATE_Y1 - PLATE_Y0, '#ffffff', 0.7, 0.42);
    faceLine(marks, pf, o + 0.35, 0, o + 0.35, PLATE_Y1 - PLATE_Y0, '#ffffff', 0.8, 0.5);

    for (const sx of [o + 6, o + PLATE_LEN - 6]) {
      const [px2, py2] = cpProject(onFace(pf, sx, 3.6));
      const r2 = 2.1 * CP_SCALE;
      marks.push({ k: 'circ', x: px2, y: py2, r: r2, fill: '#9aa2aa' });
      marks.push({ k: 'circ', x: px2, y: py2, r: r2, stroke: '#4e555c', sw: 0.6, alpha: 0.6 });
      marks.push({ k: 'circ', x: px2, y: py2 - 0.5, r: r2 * 0.8, fill: '#ffffff', alpha: 0.12 });
      marks.push({ k: 'path', d: `M${(px2 - r2 * 0.55).toFixed(2)} ${(py2 + r2 * 0.3).toFixed(2)} L${(px2 + r2 * 0.55).toFixed(2)} ${(py2 - r2 * 0.3).toFixed(2)}`, stroke: '#3f464d', sw: 0.9, alpha: 0.85 });
    }
    for (let i = 0; i <= 50; i++) {
      const x = reading + i * (CP_VERNIER_MM / 50);
      const len = i === 0 ? 6.6 : i % 5 === 0 ? 5 : 3.2;
      engraveLine(marks, pf, x, PLATE_Y1 - PLATE_Y0, x, PLATE_Y1 - PLATE_Y0 - len, i === 0 ? 0.85 : 0.55, i === 0 ? 1 : 0.85);
    }
    for (let i = 0; i < 10; i++) {
      engraveText(marks, pf, String(i), reading + i * 5 * (CP_VERNIER_MM / 50), 9.2, 2.9, 0.9);
    }
    engraveText(marks, pf, '0.02 mm', o + PLATE_LEN - 9.5, 2.8, 2.4, 0.7);

    box(marks, o, o + PLATE_LEN, CLAMP_Y0, CLAMP_Y1, -6, 6, M_STEEL, 0.45);
    const cf = faceFront([0, CLAMP_Y0, 6.02]);
    brush(marks, cf, o + 1, o + PLATE_LEN - 1, 1, 5, 16, 13, 0.04);
    faceLine(marks, cf, o, 4.6, o + PLATE_LEN, 4.6, '#ffffff', 0.8, 0.45);
    faceLine(marks, cf, o, 1.1, o + PLATE_LEN, 1.1, '#4e555c', 0.7, 0.38);

    faceRect(marks, faceFront([0, PLATE_Y0, BEAM_Z + 0.03]), o - 0.4, -3.4, o + PLATE_LEN + 0.4, 0.6, '#3f464d', 0.1);
    prism(marks, [
      [o, PLATE_Y0 + 0.4],
      [o, TIP_Y],
      [o + 9, TIP_Y],
      [o + 24, 16],
      [o + 24, PLATE_Y0 + 0.4],
    ], -BEAM_Z, BEAM_Z, M_JAW);
    const mf = faceFront([o, TIP_Y, BEAM_Z + 0.02]);
    faceRect(marks, mf, 0, 0, 0.9, PLATE_Y0 - TIP_Y, '#e9eff4');
    faceLine(marks, mf, 0.9, 0, 0.9, PLATE_Y0 - TIP_Y, '#ffffff', 0.9, 0.6);
    faceLine(marks, mf, 0, 0, 0, PLATE_Y0 - TIP_Y, '#79828a', 0.7, 0.7);
    faceLine(marks, mf, 1.4, 1.4, 8, 1.4, '#ffffff', 0.7, 0.4);
    brush(marks, mf, 2.5, 22, 5, PLATE_Y0 - TIP_Y - 3, 18, 17, 0.05);

    box(marks, o, o + 11, BEAM_Y1 - 2, 64, -BEAM_Z, BEAM_Z, M_JAW);
    const uf = faceFront([o, BEAM_Y1, BEAM_Z + 0.02]);
    faceRect(marks, uf, 9.4, 4, 11, 6, '#e9eff4');
    faceLine(marks, uf, 9.4, 4, 9.4, 6, '#ffffff', 1, 0.85);

    {
      const cx = o + 14;
      const cy = ROLLER_Y;
      const r = 7;
      box(marks, cx - 8.4, cx + 8.4, cy - 7.6, cy + 3.4, BEAM_Z, 7.4, M_DARK, 0.4);
      cylZ(marks, cx, cy, r, 7.2, 11.2, M_STEEL, 26);
      const [ccx, ccy] = cpProject([cx, cy, 11.22]);
      const rr = r * CP_SCALE;
      const a0 = cpWheelAngle(s);
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * TAU + a0;
        marks.push({
          k: 'path',
          d: `M${(ccx + Math.sin(a) * rr * 0.5).toFixed(2)} ${(ccy - Math.cos(a) * rr * 0.5).toFixed(2)} L${(ccx + Math.sin(a) * rr * 0.93).toFixed(2)} ${(ccy - Math.cos(a) * rr * 0.93).toFixed(2)}`,
          stroke: i % 2 ? '#4f575e' : '#ffffff',
          sw: 0.85,
          alpha: i % 2 ? 0.28 : 0.4,
        });
      }
      marks.push({ k: 'circ', x: ccx, y: ccy, r: rr * 0.45, fill: { x0: ccx - rr * 0.5, y0: ccy - rr * 0.5, x1: ccx + rr * 0.5, y1: ccy + rr * 0.5, stops: [[0, '#f6f9fb'], [0.55, '#b6bec6'], [1, '#8b939b']] } });
      marks.push({ k: 'circ', x: ccx, y: ccy, r: rr * 0.45, stroke: '#5a6168', sw: 0.7, alpha: 0.5 });
      marks.push({ k: 'circ', x: ccx, y: ccy, r: rr * 0.12, fill: '#5a6168', alpha: 0.6 });
      marks.push({ k: 'path', d: `M${(ccx - rr * 0.6).toFixed(2)} ${(ccy - rr * 0.55).toFixed(2)} A${(rr * 0.8).toFixed(2)} ${(rr * 0.8).toFixed(2)} 0 0 1 ${(ccx + rr * 0.1).toFixed(2)} ${(ccy - rr * 0.86).toFixed(2)}`, stroke: '#ffffff', sw: 1.4, alpha: 0.28, cap: 'round' });
    }

    {
      const cx = o + 12;
      const cy = CLAMP_Y1;
      box(marks, cx - 2.2, cx + 2.2, cy - 1, cy + 1.6, -2.2, 2.2, M_STEEL_DK, 0.4);
      cylY(marks, cx, 0, 5, cy, cy + 4.2, M_BRASS, 24);
      const [tcx, tcy] = cpProject([cx, cy + 4.22, 0]);
      const tr = 5 * CP_SCALE * 0.9;
      const turn = s.lock * 0.5 + s.lockFlash * 0.1;
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * TAU + turn;
        marks.push({
          k: 'path',
          d: `M${(tcx + Math.sin(a) * tr * 0.4).toFixed(2)} ${(tcy - Math.cos(a) * tr * 0.19).toFixed(2)} L${(tcx + Math.sin(a) * tr * 0.95).toFixed(2)} ${(tcy - Math.cos(a) * tr * 0.46).toFixed(2)}`,
          stroke: i % 2 ? '#6d4f22' : '#ffeec4',
          sw: 0.8,
          alpha: i % 2 ? 0.32 : 0.38,
        });
      }
      marks.push({ k: 'circ', x: tcx, y: tcy, r: tr * 0.28, fill: { x0: tcx - 3, y0: tcy - 3, x1: tcx + 3, y1: tcy + 3, stops: [[0, '#fff2cf'], [1, '#b0863f']] } });
      marks.push({ k: 'path', d: `M${(tcx - 2.2).toFixed(2)} ${tcy.toFixed(2)} L${(tcx + 2.2).toFixed(2)} ${tcy.toFixed(2)}`, stroke: '#5d4319', sw: 1.1, alpha: 0.7, cap: 'round' });
    }

    {
      const cx = o + 52;
      const cy = 30;
      cylZ(marks, cx, cy, 2.4, PLATE_Z, PLATE_Z + 0.8, M_BRASS, 18);
      const [sx, sy] = cpProject([cx, cy, PLATE_Z + 0.82]);
      const sr = 2.4 * CP_SCALE;
      const a = s.zeroFlash * 1.4;
      marks.push({ k: 'path', d: `M${(sx - Math.cos(a) * sr * 0.7).toFixed(2)} ${(sy - Math.sin(a) * sr * 0.7).toFixed(2)} L${(sx + Math.cos(a) * sr * 0.7).toFixed(2)} ${(sy + Math.sin(a) * sr * 0.7).toFixed(2)}`, stroke: '#5d4319', sw: 1, alpha: 0.8 });
    }

    {
      const x0 = o + COUNTER_X0;
      const x1 = o + COUNTER_X1;
      box(marks, x0 + 5, x0 + 13, CLAMP_Y1 - 1, COUNTER_Y0 + 2, 0, 5, M_DARK, 0.4);
      box(marks, x0, x1, COUNTER_Y0, COUNTER_Y1, -3, COUNTER_Z, { base: '#4a5158', metal: 0.55, rough: 0.42 }, 0.5);
      const cf2 = faceFront([0, COUNTER_Y0, COUNTER_Z + 0.02]);
      faceLine(marks, cf2, x0 + 1, COUNTER_Y1 - COUNTER_Y0 - 0.7, x1 - 1, COUNTER_Y1 - COUNTER_Y0 - 0.7, '#c3ccd4', 0.7, 0.45);
      const wx0 = x0 + 2.4;
      const wx1 = x1 - 2.4;
      faceRect(marks, cf2, wx0, 2.2, wx1, 9, '#8f6f34');
      faceRect(marks, cf2, wx0 + 0.5, 2.7, wx1 - 0.5, 8.5, '#12161a');
      const cols = [
        { v: Math.floor(reading / 10) % 10, f: (reading / 10) % 1 },
        { v: Math.floor(reading) % 10, f: reading % 1 },
        { v: Math.floor(reading * 10) % 10, f: (reading * 10) % 1 },
        { v: Math.floor(reading * 100) % 10, f: (reading * 100) % 1 },
      ];
      const wf = faceFront([0, COUNTER_Y0, COUNTER_Z + 0.04]);
      const cell = 3.3;
      const xa = wx0 + 2.1;
      const xs = [xa, xa + cell, xa + cell * 2 + 1.9, xa + cell * 3 + 1.9];
      const roll: CpMark[] = [];
      for (let i = 0; i < 4; i++) {
        const c = cols[i];
        const f = i === 0 ? 0 : Math.min(1, Math.max(0, (c.f - 0.74) / 0.26));
        faceText(roll, wf, String(c.v), xs[i], 5.6 + f * cell, 3.4, '#f5f2e9', 0.21);
        faceText(roll, wf, String((c.v + 1) % 10), xs[i], 5.6 + f * cell - cell, 3.4, '#f5f2e9', 0.21);
      }
      faceText(roll, wf, '.', (xs[1] + xs[2]) / 2, 3, 3.2, '#f5f2e9', 0.26);
      const corners = [cpProject(onFace(wf, wx0 + 0.5, 2.7)), cpProject(onFace(wf, wx1 - 0.5, 2.7)), cpProject(onFace(wf, wx1 - 0.5, 8.5)), cpProject(onFace(wf, wx0 + 0.5, 8.5))];
      const cx0 = Math.min(...corners.map((c) => c[0]));
      const cx1 = Math.max(...corners.map((c) => c[0]));
      const cy0 = Math.min(...corners.map((c) => c[1]));
      const cy1 = Math.max(...corners.map((c) => c[1]));
      marks.push({ k: 'clip', x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0, marks: roll });
      const g0 = cpProject(onFace(wf, wx0 + 0.5, 8.5));
      const g1 = cpProject(onFace(wf, wx1 - 0.5, 8.5));
      const g2 = cpProject(onFace(wf, wx1 - 0.5, 5.6));
      const g3 = cpProject(onFace(wf, wx0 + 0.5, 5.9));
      marks.push({ k: 'poly', pts: [g0[0], g0[1], g1[0], g1[1], g2[0], g2[1], g3[0], g3[1]], fill: '#ffffff', alpha: 0.055 });
      faceLine(marks, cf2, wx0, 9, wx1, 9, '#f0d49a', 0.6, 0.6);
    }
  }

  /* --- the last of the light along the beam's top arris ------------------- */
  {
    const a = cpProject([BEAM_X0 + 4, BEAM_Y1, BEAM_Z]);
    const b = cpProject([BEAM_X1 - 6, BEAM_Y1, BEAM_Z]);
    marks.push({ k: 'path', d: `M${a[0].toFixed(1)} ${a[1].toFixed(1)} L${b[0].toFixed(1)} ${b[1].toFixed(1)}`, stroke: '#ffffff', sw: 1.4, alpha: 0.3, cap: 'round' });
  }

  return { marks };
}
