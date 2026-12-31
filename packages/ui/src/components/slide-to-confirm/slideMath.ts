/**
 * Slide to Confirm - the model, the inputs and the scene.
 *
 * A checkout confirm control. The knob rides a machined track; a magnet sits in
 * the socket at the right end. Drag the knob and it follows your finger on a
 * damped spring, so it lags a little and settles when you stop. Get within the
 * field and the magnet takes over: the knob creeps ahead of your finger, leans
 * toward the socket and, if you are close enough, clicks in by itself.
 *
 * Nothing here is a tween between two poses:
 *  - the knob is a spring, not an offset, so a fast drag and a slow one feel
 *    different and a stop leaves a small settle;
 *  - the magnet is a real force inside a capture radius, added to the same
 *    spring, so a held finger inside the field is carried in without moving;
 *  - release outside the field springs back and the track takes the impact,
 *    wobbling and settling instead of snapping;
 *  - the socket is a detent: once the knob crosses it, the knob bounces off the
 *    seat, rings the track and only then confirms.
 */

export type ScGrad = {
  radial?: boolean;
  x0: number;
  y0: number;
  x1?: number;
  y1?: number;
  radius?: number;
  stops: [number, string][];
};

export type ScShadow = { color: string; blur: number; dx: number; dy: number };

export type ScMark =
  | { k: 'group'; m: number[]; marks: ScMark[]; alpha?: number }
  | {
      k: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      r?: number;
      fill?: string | ScGrad;
      stroke?: string;
      sw?: number;
      alpha?: number;
      shadow?: ScShadow;
    }
  | {
      k: 'circ';
      x: number;
      y: number;
      r: number;
      fill?: string | ScGrad;
      stroke?: string;
      sw?: number;
      alpha?: number;
      shadow?: ScShadow;
    }
  | {
      k: 'path';
      d: string;
      fill?: string | ScGrad;
      stroke?: string;
      sw?: number;
      cap?: 'round' | 'butt';
      alpha?: number;
      shadow?: ScShadow;
    }
  | {
      k: 'text';
      text: string;
      x: number;
      y: number;
      size: number;
      weight?: 400 | 600;
      fill: string;
      align?: 'left' | 'center' | 'right';
      alpha?: number;
    };

/* ------------------------------------------------------------------ stage */

export const SC_W = 360;
export const SC_H = 220;

/** The track: a capsule with a machined well inside it. */
export const SC_TRACK = { x: 20, y: 124, w: 320, h: 56 };
export const SC_KNOB_R = 22;
export const SC_KNOB_Y = SC_TRACK.y + SC_TRACK.h / 2;
/** Where the knob rests. */
export const SC_START = SC_TRACK.x + 28;
/** The socket the knob seats into. */
export const SC_LATCH = SC_TRACK.x + SC_TRACK.w - 28;
export const SC_TRAVEL = SC_LATCH - SC_START;

/** How far from the socket the magnet starts to bite, in points. */
export const SC_CAPTURE = 62;
/** Release closer than this and the magnet takes the knob in by itself. */
export const SC_HOLD = 44;
/** The knob is grabbed only inside this radius around it. */
export const SC_GRAB_R = SC_KNOB_R + 16;

export const SC_INK = '#09090b';
export const SC_MUTED = '#71717a';
export const SC_PAPER = '#ffffff';
export const SC_HAIR = '#e4e4e7';
export const SC_WELL = ['#f4f4f5', '#f4f4f5'] as const;
export const SC_BRASS = '#a1a1aa';
export const SC_ACCENT = '#18181b';

/* ---------------------------------------------------------------- physics */

const K_DRAG = 260;
const C_DRAG = 27;
const K_RETURN = 180;
const C_RETURN = 12;
const K_LATCH = 1500;
const C_LATCH = 30;
/** The magnet is a 1/d^2 pull, so it is gentle at the edge of the field and violent near the socket. */
const MAGNET_K = 3.0e6;
const MAGNET_MAX = 30000;

export type ScPhase = 'idle' | 'drag' | 'return' | 'latch' | 'confirmed';

export type ScRing = { t: number; from: number };

export type ScState = {
  /** Knob centre, in stage points. */
  x: number;
  /** Knob velocity, points per second. */
  v: number;
  /** Where the finger is, once the drag offset is taken out. */
  target: number;
  dragging: boolean;
  grab: number;
  phase: ScPhase;
  /** 0..1 magnetic field strength at the knob, smoothed for drawing. */
  field: number;
  /** 0..1 how much the knob leans into the field. */
  lean: number;
  /** 0..1 how far the knob is seated in the socket. */
  seat: number;
  /** Seconds since the knob seated. */
  confirmT: number;
  /** 0..1 how much of the track the confirm fill covers. */
  fill: number;
  /** Track elasticity, in points. */
  wobble: number;
  wobbleV: number;
  rings: ScRing[];
  time: number;
  /** How many times the control has confirmed. */
  latches: number;
  /** How many times it has been reset. */
  resets: number;
  seed: number;
};

export function scCreate(seed = 0x51de0c0f): ScState {
  return {
    x: SC_START,
    v: 0,
    target: SC_START,
    dragging: false,
    grab: 0,
    phase: 'idle',
    field: 0,
    lean: 0,
    seat: 0,
    confirmT: 0,
    fill: 0,
    wobble: 0,
    wobbleV: 0,
    rings: [],
    time: 0,
    latches: 0,
    resets: 0,
    seed,
  };
}

/** Distance from the knob to the socket. */
export function scDistance(s: ScState) {
  return Math.max(0, SC_LATCH - s.x);
}

/** How far along the track the knob is, 0 at rest and 1 in the socket. */
export function scProgress(s: ScState) {
  return clamp01((s.x - SC_START) / SC_TRAVEL);
}

/**
 * The magnet's pull at a knob position, 0..1. It grows quadratically as the
 * knob nears the socket and is exactly zero outside the capture radius.
 */
export function scFieldAt(x: number) {
  const d = SC_LATCH - x;
  if (d >= SC_CAPTURE) return 0;
  if (d <= 0) return 1;
  const t = 1 - d / SC_CAPTURE;
  return t * t;
}

/** The magnet's pull at a knob position, in points per second squared. */
export function scMagnetAt(x: number) {
  const d = Math.max(8, SC_LATCH - x);
  return Math.min(MAGNET_MAX, MAGNET_K / (d * d));
}

/** True when a release here is inside the magnet's hold. */
export function scHolds(x: number) {
  return SC_LATCH - x <= SC_HOLD;
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

/* ----------------------------------------------------------------- inputs */

/** Grab the knob. Returns false when the press missed it, so the caller can ignore the drag. */
export function scDragBegin(s: ScState, x: number, y: number = SC_KNOB_Y) {
  if (s.phase === 'latch' || s.phase === 'confirmed') return false;
  const dx = x - s.x;
  const dy = y - SC_KNOB_Y;
  if (Math.hypot(dx, dy) > SC_GRAB_R) return false;
  s.dragging = true;
  s.phase = 'drag';
  s.grab = x - s.x;
  s.target = s.x;
  s.v = 0;
  return true;
}

/** Move the finger. The knob chases it; the magnet adds its own pull. */
export function scDragTo(s: ScState, x: number) {
  if (!s.dragging) return;
  s.target = clamp(x - s.grab, SC_START, SC_LATCH);
}

/**
 * Let go. Inside the hold the magnet takes the knob; outside, the knob springs
 * back and the track takes the hit.
 */
export function scDragEnd(s: ScState, velocity = 0) {
  if (!s.dragging) return;
  s.dragging = false;
  s.v = clamp(velocity, -2600, 2600);
  if (scHolds(s.x)) {
    s.phase = 'latch';
    s.v = Math.max(s.v, 0) + 320;
  } else {
    s.phase = 'return';
    s.wobbleV += -Math.min(90, Math.abs(s.v) * 0.05);
  }
}

/** A tap anywhere on the card. It only does something once the control has confirmed. */
export function scTap(s: ScState, x: number, y: number): 'reset' | 'none' {
  if (s.phase !== 'confirmed') return 'none';
  if (x < 0 || x > SC_W || y < 0 || y > SC_H) return 'none';
  scReset(s);
  return 'reset';
}

/** Confirm without a gesture, for an accessibility activation or a keyboard press. */
export function scConfirm(s: ScState) {
  if (s.phase === 'confirmed' || s.phase === 'latch') return;
  s.dragging = false;
  s.phase = 'latch';
  s.x = Math.min(s.x, SC_LATCH - 1);
  s.v = 1100;
  s.wobbleV += 10;
}

/** Send the knob back to the start and drain the fill. */
export function scReset(s: ScState) {
  if (s.phase === 'idle') return;
  s.phase = 'return';
  s.dragging = false;
  s.seat = 0;
  s.v = 0;
  s.wobbleV += 22;
  s.resets += 1;
}

/* ------------------------------------------------------------------- step */

export type ScStepOptions = { reduced?: boolean };

export function scStep(s: ScState, dt: number, opts: ScStepOptions = {}) {
  const step = Math.min(0.034, Math.max(0, dt));
  if (step === 0) return;
  const reduced = !!opts.reduced;
  s.time += step;

  const fieldTarget = s.phase === 'confirmed' ? 0 : scFieldAt(s.x);
  s.field += (fieldTarget - s.field) * Math.min(1, step * 14);
  s.lean += ((s.phase === 'confirmed' ? 0 : scFieldAt(s.x)) - s.lean) * Math.min(1, step * 10);

  if (s.phase === 'drag') {
    let a = -K_DRAG * (s.x - s.target) - C_DRAG * s.v;
    a += scMagnetAt(s.x);
    s.v += a * step;
    s.x += s.v * step;
    if (s.x <= SC_START) {
      s.x = SC_START;
      if (s.v < 0) s.v = 0;
    }
    if (s.x >= SC_LATCH) {
      s.x = SC_LATCH;
      if (s.v > 0) s.v = 0;
    }
    // The magnet can take the knob out of the finger's hand.
    if (s.x >= SC_LATCH - 1.2) {
      s.dragging = false;
      s.phase = 'latch';
    }
  } else if (s.phase === 'return') {
    const a = -K_RETURN * (s.x - SC_START) - (reduced ? 2 * Math.sqrt(K_RETURN) : C_RETURN) * s.v;
    s.v += a * step;
    s.x += s.v * step;
    if (s.x <= SC_START) {
      s.x = SC_START;
      if (s.v < -40) {
        s.wobbleV -= Math.min(140, -s.v * 0.45);
        s.v = -s.v * 0.3;
      } else if (s.v < 0) s.v = 0;
    }
    if (Math.abs(s.x - SC_START) < 0.4 && Math.abs(s.v) < 8) {
      s.x = SC_START;
      s.v = 0;
      s.phase = 'idle';
    }
    s.seat = Math.max(0, s.seat - step * 4);
  } else if (s.phase === 'latch') {
    const a = -K_LATCH * (s.x - SC_LATCH) - C_LATCH * s.v + scMagnetAt(s.x) * 0.15;
    s.v += a * step;
    s.x += s.v * step;
    if (s.x >= SC_LATCH) {
      s.x = SC_LATCH;
      if (!s.seat) {
        // First contact: the knob hits the seat, bounces once and rings the track.
        const hit = Math.max(0, s.v);
        s.seat = 0.0001;
        s.rings.push({ t: 0, from: SC_LATCH });
        s.wobbleV += 30;
        s.v = -hit * (reduced ? 0 : 0.18);
        s.confirmT = 0;
      } else {
        s.v = 0;
      }
    }
    if (s.seat > 0) {
      s.seat = Math.min(1, s.seat + step * 5);
      s.confirmT += step;
      s.x = SC_LATCH;
      if (s.confirmT > (reduced ? 0.06 : 0.14)) {
        s.phase = 'confirmed';
        s.latches += 1;
        s.fill = Math.max(s.fill, 0.04);
      }
    }
  } else if (s.phase === 'confirmed') {
    s.confirmT += step;
    s.fill = Math.min(1, s.fill + step * (reduced ? 8 : 3.6));
    s.seat = 1;
    s.x = SC_LATCH;
    s.v = 0;
  }

  if (s.phase !== 'confirmed') {
    s.fill = Math.max(0, s.fill - step * 3.2);
  }

  // The track is elastic: an impact rings it and it settles.
  s.wobbleV += (-150 * s.wobble - 10 * s.wobbleV) * step;
  s.wobble += s.wobbleV * step;
  s.wobble = clamp(s.wobble, -7, 7);

  for (const r of s.rings) r.t += step;
  s.rings = s.rings.filter((r) => r.t < 0.8);
}

/* -------------------------------------------------------------- geometry */

function rot(ox: number, oy: number, angle: number, tx = 0, ty = 0): number[] {
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  return [c, sn, -sn, c, tx + ox - (ox * c - oy * sn), ty + oy - (ox * sn + oy * c)];
}

function chevronPath(cx: number, cy: number, dir: number, size: number, gap: number) {
  // Two chevrons pointing right (dir = 1) or left (dir = -1).
  const a = `M${(cx - size * dir).toFixed(2)} ${(cy - size).toFixed(2)}L${(cx + size * 0.15 * dir).toFixed(2)} ${cy.toFixed(2)}L${(cx - size * dir).toFixed(2)} ${(cy + size).toFixed(2)}`;
  const b = `M${(cx - size * dir + gap * dir).toFixed(2)} ${(cy - size).toFixed(2)}L${(cx + size * 0.15 * dir + gap * dir).toFixed(2)} ${cy.toFixed(2)}L${(cx - size * dir + gap * dir).toFixed(2)} ${(cy + size).toFixed(2)}`;
  return `${a}${b}`;
}

function checkPath(cx: number, cy: number, size: number) {
  return `M${(cx - size).toFixed(2)} ${(cy + size * 0.06).toFixed(2)}L${(cx - size * 0.28).toFixed(2)} ${(cy + size * 0.72).toFixed(2)}L${(cx + size).toFixed(2)} ${(cy - size * 0.62).toFixed(2)}`;
}

/** The knob's radius right now: it shrinks a little as it seats into the socket. */
export function scKnobRadius(s: ScState) {
  return SC_KNOB_R * (1 - 0.07 * s.seat);
}

/* ----------------------------------------------------------------- scene */

/** A single chevron, the way lucide draws one. */
function chevron(cx: number, cy: number, size: number, dir: number) {
  return `M${(cx - size * 0.35 * dir).toFixed(2)} ${(cy - size).toFixed(2)}L${(cx + size * 0.65 * dir).toFixed(2)} ${cy.toFixed(2)}L${(cx - size * 0.35 * dir).toFixed(2)} ${(cy + size).toFixed(2)}`;
}

export function scScene(s: ScState): { marks: ScMark[]; phase: ScPhase; progress: number } {
  const marks: ScMark[] = [];
  const knobR = scKnobRadius(s);
  const knobY = SC_KNOB_Y;
  const progress = scProgress(s);
  const fill = clamp01(s.fill);
  const field = s.field;
  const seat = clamp01(s.seat);
  const T = SC_TRACK;

  /* the card: one hairline border, one quiet shadow */
  marks.push({ k: 'rect', x: 0.5, y: 0.5, w: SC_W - 1, h: SC_H - 1, r: 12, fill: SC_PAPER, stroke: SC_HAIR, sw: 1 });
  marks.push({ k: 'text', text: 'Total', x: 20, y: 40, size: 12, weight: 400, fill: SC_MUTED });
  marks.push({ k: 'text', text: '\u20b92,480', x: 20, y: 78, size: 28, weight: 600, fill: SC_INK });
  marks.push({ k: 'text', text: 'Order 1042', x: SC_W - 20, y: 40, size: 12, weight: 400, fill: SC_MUTED, align: 'right' });
  marks.push({ k: 'rect', x: SC_W - 132, y: 54, w: 112, h: 24, r: 999, fill: '#f4f4f5' });
  marks.push({ k: 'text', text: 'HDFC \u00b7\u00b7\u00b7\u00b7 4242', x: SC_W - 76, y: 70, size: 10, weight: 400, fill: SC_MUTED, align: 'center' });

  const control: ScMark[] = [];

  /* the track */
  control.push({ k: 'rect', x: T.x, y: T.y, w: T.w, h: T.h, r: T.h / 2, fill: '#f4f4f5' });
  control.push({ k: 'rect', x: T.x + 0.5, y: T.y + 0.5, w: T.w - 1, h: T.h - 1, r: (T.h - 1) / 2, stroke: SC_HAIR, sw: 1 });

  /* the trail the knob leaves behind it */
  if (s.x > SC_START + 1 && fill < 0.99) {
    control.push({ k: 'rect', x: SC_START - 12, y: T.y + 8, w: s.x - SC_START + 12, h: T.h - 16, r: (T.h - 16) / 2, fill: '#e4e4e7', alpha: 1 - fill });
  }

  /* the confirm fill sweeps in from the socket */
  if (fill > 0.002) {
    const ww = T.w - 8;
    const wh = T.h - 8;
    const cw = ww * fill;
    control.push({ k: 'rect', x: T.x + 4 + ww - cw, y: T.y + 4, w: cw, h: wh, r: wh / 2, fill: SC_ACCENT });
  }

  /* the label, centred in the track */
  const labelAlpha = (1 - clamp01(progress * 2.6)) * (1 - fill);
  if (labelAlpha > 0.01) {
    control.push({ k: 'text', text: 'Slide to confirm', x: T.x + T.w / 2, y: knobY + 4.5, size: 13, weight: 400, fill: SC_MUTED, align: 'center', alpha: labelAlpha });
  }
  if (fill > 0.45) {
    control.push({ k: 'text', text: 'Confirmed', x: T.x + T.w / 2, y: knobY + 4.5, size: 13, weight: 600, fill: '#ffffff', align: 'center', alpha: clamp01((fill - 0.45) / 0.35) });
  }

  /* the socket: a muted well, and a ring that tightens as the magnet takes hold */
  const socketR = 22;
  if (s.seat < 0.25) {
    control.push({ k: 'circ', x: SC_LATCH, y: knobY, r: socketR, fill: '#fafafa' });
    control.push({ k: 'circ', x: SC_LATCH, y: knobY, r: socketR - 0.5, stroke: SC_HAIR, sw: 1 });
  }
  if (field > 0.01 && s.phase !== 'confirmed') {
    control.push({ k: 'circ', x: SC_LATCH, y: knobY, r: socketR + 5 + field * 3, stroke: '#d4d4d8', sw: 1.5, alpha: 0.35 + field * 0.5 });
  }

  /* the knob: a solid control that leans into the field and inverts when it seats */
  const lean = s.phase === 'confirmed' ? 0 : s.lean * 0.12;
  const body = '#ffffff';
  const edge = mix('#d4d4d8', '#ffffff', seat);
  const knob: ScMark[] = [];
  knob.push({
    k: 'circ',
    x: s.x,
    y: knobY + 1,
    r: knobR,
    fill: 'rgba(9,9,11,0.08)',
    shadow: { color: `rgba(9,9,11,${(0.10 + field * 0.10).toFixed(2)})`, blur: 8 + field * 6, dx: 0, dy: 2 },
  });
  knob.push({ k: 'circ', x: s.x, y: knobY, r: knobR, fill: body });
  knob.push({ k: 'circ', x: s.x, y: knobY, r: knobR - 0.5, stroke: edge, sw: 1 });
  knob.push({
    k: 'group',
    m: rot(s.x, knobY, lean),
    marks: [
      { k: 'path', d: chevron(s.x + 0.6, knobY, 4.6, 1), stroke: SC_INK, sw: 1.8, cap: 'round', alpha: 1 - clamp01(seat * 2) },
      { k: 'path', d: checkPath(s.x, knobY, 5.2), stroke: SC_INK, sw: 2, cap: 'round', alpha: clamp01((seat - 0.3) / 0.5) },
    ],
  });
  control.push({ k: 'group', m: [1, 0, 0, 1, 0, 0], marks: knob });

  marks.push({ k: 'group', m: [1, 0, 0, 1, s.wobble, 0], marks: control });

  return { marks, phase: s.phase, progress };
}

function hexToRgb(hex: string) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function mix(a: string, b: string, t: number) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const k = clamp01(t);
  const c = (x: number, y: number) => Math.round(x + (y - x) * k);
  return `rgb(${c(A.r, B.r)},${c(A.g, B.g)},${c(A.b, B.b)})`;
}

/* ----------------------------------------------------------- description */

/** A plain sentence for screen readers, kept in step with the state. */
export function scDescribe(s: ScState) {
  if (s.phase === 'confirmed') return `Confirmed. ${s.latches === 1 ? 'Once' : `${s.latches} times`} so far. Tap to reset.`;
  if (s.phase === 'latch') return 'The magnet has caught the knob and is pulling it into the socket.';
  if (s.phase === 'drag') {
    const pct = Math.round(scProgress(s) * 100);
    if (scHolds(s.x)) return `Held by the magnet at ${pct} percent. Let go and it will confirm.`;
    return `Sliding, ${pct} percent of the way.`;
  }
  if (s.phase === 'return') return 'Springing back to the start.';
  return 'Ready. Slide the knob to the socket at the right end to confirm.';
}
