/* Waitlist Envelope: paper, wax and the card that comes out of it.
 *
 * An email field on a slip of paper under an envelope that is closed with a
 * wax seal. Press the button and a brass stamp comes down on the seal, the wax
 * takes the impression, the seal cracks, the flap swings open on its crease
 * under its own weight, and the card inside slides out, tips over the lip and
 * lands face up on the envelope.
 *
 * Nothing here eases from pose to pose. The flap is a body on a bistable
 * crease with inertia and damping, the card is pushed by its own bend and held
 * back by friction, the wax breaks into pieces that fall and settle, and the
 * envelope rocks on its bottom edge when the flap hits its stop. This module
 * holds the state, that physics and the scene, with no Skia and no React in it,
 * so the phone and the web preview draw the same list of marks.
 */

export const WL_W = 420;
export const WL_H = 404;

/* The envelope. It stands on its bottom edge, leaning back a little. */
export const WL_ENV_W = 252;
export const WL_ENV_H = 164;
export const WL_ENV_LEFT = (WL_W - WL_ENV_W) / 2;
export const WL_ENV_TOP = 128;
export const WL_ENV_BOTTOM = WL_ENV_TOP + WL_ENV_H;
export const WL_FLAP_H = 92;
export const WL_ENV_R = 5;

/* The seal sits on the flap's point when the flap is folded down. */
export const WL_SEAL_X = WL_W / 2;
export const WL_SEAL_Y = WL_ENV_TOP + WL_FLAP_H - 5;
export const WL_SEAL_R = 17;

/* The card inside the pocket. */
export const WL_CARD_W = 216;
export const WL_CARD_H = 112;
export const WL_CARD_LEFT = (WL_W - WL_CARD_W) / 2;
export const WL_CARD_R = 8;
/** How far it slides before its weight takes it over the lip. */
export const WL_CARD_OUT = WL_CARD_H;
/** Where its top edge ends up once it has fallen flat on the envelope. */
export const WL_CARD_LAND_TOP = WL_ENV_TOP + 62;

/* The slip with the field, and the button on it. */
export const WL_FIELD_TOP = 318;
export const WL_FIELD_H = 44;
export const WL_FIELD_LEFT = 50;
export const WL_FIELD_W = 320;
export const WL_FIELD_R = 12;
export const WL_KEY_W = 118;
export const WL_KEY_H = 34;
/** The typed text sits here, and so does the native field over it. */
export const WL_TEXT_LEFT = WL_FIELD_LEFT + 16;
export const WL_TEXT_TOP = WL_FIELD_TOP + 13;
export const WL_TEXT_W = WL_FIELD_W - WL_KEY_W - 34;
export const WL_TEXT_H = 22;

/* The beats of the seal, in seconds from the press. */
export const WL_STAMP_LAND = 0.16;
export const WL_PRESS_END = 0.27;
export const WL_STAMP_UP_END = 0.45;
export const WL_CRACK_AT = 0.62;
export const WL_CARD_AT = 0.76;

const STAGE = '#f6f6f7';
const PAPER = '#e4e2dd';
const PAPER_BACK = '#e2e0da';
const PAPER_FACE = '#eceae5';
const PAPER_INNER = '#d6d3cc';
const PAPER_EDGE = 'rgba(24,24,27,0.16)';
const INK = '#18181b';
const MUTED = '#71717a';
const WAX = '#a3352a';
const WAX_DARK = '#77241c';
const WAX_LIGHT = '#c25a45';
const BRASS = '#c9a94e';
const BRASS_DARK = '#8e7128';
const CARD = '#ffffff';
const GREEN = '#3f7f57';
const RED = '#b91c1c';

/* One step of the physics, in seconds. Fixed, so a slow phone and a fast one
 * follow the same path, and a test can step it exactly. */
const H = 1 / 240;

/* The flap on its crease: a double well, so 0 (folded down) and pi (open) are
 * both rests and the middle is a barrier the crack has to push it over. */
const FLAP_A = 96;
const FLAP_B = 12;
const FLAP_C = 3.1;
const FLAP_STOP = 0.3;
const FLAP_KICK = 26;

/* The envelope rocking on its bottom edge. */
const ROCK_K = 132;
const ROCK_C = 10.5;

/* The card: pushed by its own bend, held back by friction. */
const G = 980;
const CARD_PUSH = 900;
const CARD_BASE = 380;
const CARD_DECAY = 2.4;
const CARD_FLUTTER = 500;
const CARD_MU_S = 0.52;
const CARD_MU_K = 0.34;

export type WlPhase = 'idle' | 'typing' | 'sealing' | 'open' | 'refused';
export type WlError = 'empty' | 'format' | null;

export type WlShard = {
  /** The wedge of the seal this piece is, as two angles in radians. */
  a: number;
  b: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  rotV: number;
  rest: boolean;
};

export type WlSim = {
  text: string;
  phase: WlPhase;
  valid: boolean;
  error: WlError;
  /** Seconds since the component started. */
  t: number;
  /** Seconds since the press, or -1. */
  since: number;
  /** Leftover time, so the fixed step never loses a fraction. */
  acc: number;
  /** The flap: 0 folded down over the front, pi standing open. */
  theta: number;
  omega: number;
  /** The envelope's tilt on its bottom edge, in radians. */
  rock: number;
  rockV: number;
  /** How far the card has come out of the pocket, in points. */
  out: number;
  outV: number;
  falling: boolean;
  fallY: number;
  fallV: number;
  bounces: number;
  cardRot: number;
  /** The wax: how much of it there is, how hard it is pressed, how far it has cooled. */
  wax: number;
  press: number;
  cool: number;
  cracked: boolean;
  shards: WlShard[];
  /** The stamp: 0 up, 1 pressed against the seal. */
  stamp: number;
  /** The rim of the field: 0 plain, 1 green. */
  rim: number;
  shake: number;
  shakeT: number;
  /** The address the card is for. */
  sent: string;
  reduced: boolean;
  landed: boolean;
  /** The request came back and took the address. */
  accepted: boolean;
  /** Seconds the card spent held by friction, which the tests look at. */
  stuck: number;
  /** How many separate slides the card made. */
  fits: number;
};

export function wlCreate(reduced = false): WlSim {
  return {
    text: '',
    phase: 'idle',
    valid: false,
    error: null,
    t: 0,
    since: -1,
    acc: 0,
    theta: 0,
    omega: 0,
    rock: 0,
    rockV: 0,
    out: 0,
    outV: 0,
    falling: false,
    fallY: 0,
    fallV: 0,
    bounces: 0,
    cardRot: 0,
    wax: 1,
    press: 0,
    cool: 0,
    cracked: false,
    shards: [],
    stamp: 0,
    rim: 0,
    shake: 0,
    shakeT: 0,
    sent: '',
    reduced,
    landed: false,
    accepted: false,
    stuck: 0,
    fits: 0,
  };
}

/** A real address: one @, something on both sides, a dot in the domain, a last
 *  label of two characters or more, no spaces, no leading, trailing or doubled
 *  dots, and the length limits an address actually has. */
export function wlValid(raw: string): boolean {
  const v = raw.trim();
  if (!v || v.length > 254) return false;
  if (/\s/.test(v)) return false;
  const at = v.indexOf('@');
  if (at <= 0 || at !== v.lastIndexOf('@')) return false;
  const local = v.slice(0, at);
  const domain = v.slice(at + 1);
  if (!local || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!domain || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false;
  if (!domain.includes('.')) return false;
  const labels = domain.split('.');
  const tld = labels[labels.length - 1];
  if (tld.length < 2) return false;
  if (!/^[A-Za-z0-9.-]+$/.test(domain)) return false;
  if (!/^[A-Za-z0-9._%+-]+$/.test(local)) return false;
  return true;
}

/** The name the card is for: the part before the @, with dots, dashes and
 *  underscores opened out into words. */
export function wlName(raw: string): string {
  const local = raw.trim().split('@')[0] || '';
  const words = local.split(/[._\-+]+/).filter(Boolean);
  if (!words.length) return 'there';
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

export function wlFocus(s: WlSim) {
  if (s.phase === 'sealing' || s.phase === 'open') return;
  if (s.phase === 'idle' || s.phase === 'refused') s.phase = 'typing';
  s.error = null;
}

export function wlBlur(s: WlSim) {
  if (s.phase === 'typing') s.phase = 'idle';
}

export function wlType(s: WlSim, text: string) {
  if (s.phase === 'sealing' || s.phase === 'open') return;
  s.text = text;
  s.valid = wlValid(text);
  if (s.error === 'format' && s.valid) s.error = null;
}

/** Press the button. A wrong address shakes the slip and seals nothing. */
export function wlSubmit(s: WlSim): boolean {
  if (s.phase === 'sealing' || s.phase === 'open') return false;
  if (!s.text.trim()) {
    s.error = 'empty';
    s.shake = 7;
    s.shakeT = 0;
    return false;
  }
  if (!wlValid(s.text)) {
    s.error = 'format';
    s.shake = 7;
    s.shakeT = 0;
    return false;
  }
  s.error = null;
  s.phase = 'sealing';
  s.since = 0;
  s.acc = 0;
  s.sent = s.text.trim();
  s.theta = 0;
  s.omega = 0;
  s.out = 0;
  s.outV = 0;
  s.falling = false;
  s.fallY = 0;
  s.fallV = 0;
  s.bounces = 0;
  s.wax = 1;
  s.press = 0;
  s.cool = 1;
  s.cracked = false;
  s.shards = [];
  s.landed = false;
  s.accepted = false;
  s.stuck = 0;
  s.fits = 0;
  if (s.reduced) wlSnap(s);
  return true;
}

/** The request came back: nothing to do but say so, the envelope has already
 *  opened on its own. */
export function wlAccepted(s: WlSim) {
  s.accepted = true;
}

/** The request failed. The card goes back and the slip says so. */
export function wlRejected(s: WlSim) {
  s.phase = 'refused';
  s.error = 'format';
  s.shake = 7;
  s.shakeT = 0;
  s.since = -1;
  s.theta = 0;
  s.omega = 0;
  s.out = 0;
  s.outV = 0;
  s.falling = false;
  s.fallY = 0;
  s.fallV = 0;
  s.wax = 0;
  s.press = 0;
  s.cool = 0;
  s.cracked = false;
  s.shards = [];
  s.stamp = 0;
  s.landed = false;
}

export function wlReset(s: WlSim) {
  const reduced = s.reduced;
  Object.assign(s, wlCreate(reduced));
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (x: number) => 1 - (1 - x) * (1 - x);
const easeIn = (x: number) => x * x;

/** Reduced motion: the same end, reached at once. */
function wlSnap(s: WlSim) {
  s.phase = 'open';
  s.since = WL_CARD_AT;
  s.stamp = 0;
  s.wax = 1;
  s.press = 0;
  s.cool = 1;
  s.cracked = true;
  s.theta = Math.PI;
  s.omega = 0;
  s.out = WL_CARD_OUT;
  s.falling = false;
  s.fallY = WL_CARD_LAND_TOP - (WL_ENV_TOP + 2 - WL_CARD_OUT);
  s.fallV = 0;
  s.cardRot = 0;
  s.landed = true;
  s.accepted = true;
  s.shards = [];
}

export function wlStep(s: WlSim, dt: number) {
  const step = Math.min(0.05, Math.max(0, dt));
  if (s.reduced) return;
  s.acc += step;
  while (s.acc >= H) {
    wlTick(s, H);
    s.acc -= H;
  }
}

function wlTick(s: WlSim, h: number) {
  s.t += h;
  if (s.since >= 0) s.since += h;

  const wantRim = s.valid && s.phase !== 'open' ? 1 : 0;
  s.rim += (wantRim - s.rim) * Math.min(1, h * 9);
  if (s.shake > 0.05) {
    s.shakeT += h;
    s.shake *= Math.max(0, 1 - h * 3.6);
  } else {
    s.shake = 0;
  }

  if (s.phase !== 'sealing' && s.phase !== 'open') return;

  const t = s.since;

  /* the stamp comes down, presses, and lifts again */
  const down = easeOut(clamp01(t / WL_STAMP_LAND));
  const up = easeIn(clamp01((t - WL_PRESS_END) / (WL_STAMP_UP_END - WL_PRESS_END)));
  s.stamp = t < WL_PRESS_END ? down : 1 - up;
  s.wax = clamp01(t / (WL_STAMP_LAND + 0.04));
  s.press = t < WL_PRESS_END ? Math.sin(Math.PI * clamp01((t - WL_STAMP_LAND * 0.8) / (WL_PRESS_END - WL_STAMP_LAND * 0.8))) : 0;
  s.cool = clamp01((t - WL_STAMP_UP_END) / 0.16);

  if (!s.cracked && t >= WL_CRACK_AT) crack(s);

  if (s.cracked) {
    /* the flap on its crease */
    const tau = -FLAP_A * Math.sin(2 * s.theta) - FLAP_B * Math.sin(s.theta) - FLAP_C * s.omega;
    s.omega += tau * h;
    s.theta += s.omega * h;
    if (s.theta >= Math.PI) {
      s.theta = Math.PI;
      if (s.omega > 1.6) {
        s.omega = -s.omega * FLAP_STOP;
        s.rockV += 1.15;
      } else {
        s.omega = 0;
      }
    }
    if (s.theta <= 0) {
      s.theta = 0;
      if (s.omega < -1.6) s.omega = -s.omega * 0.25;
      else s.omega = 0;
    }

    /* the envelope rocking on its bottom edge */
    s.rockV += (-ROCK_K * s.rock - ROCK_C * s.rockV) * h;
    s.rock += s.rockV * h;

    if (t >= WL_CARD_AT && s.theta > 2.3 && !s.falling) wlSlide(s, h, t);
    if (s.falling) wlFall(s, h);
  }

  for (const sh of s.shards) wlShardStep(sh, h);
}

/** The seal gives way: three pieces of wax, a kick for the flap, a knock into
 *  the envelope. */
function crack(s: WlSim) {
  s.cracked = true;
  s.omega = FLAP_KICK;
  s.rockV += 1.6;
  const cuts = [0.4, 2.4, 4.3, 6.2832];
  s.shards = [];
  for (let i = 0; i < 3; i++) {
    const a = cuts[i];
    const b = cuts[i + 1];
    const mid = (a + b) / 2;
    s.shards.push({
      a,
      b,
      x: WL_SEAL_X + Math.cos(mid) * 6,
      y: WL_SEAL_Y + Math.sin(mid) * 5,
      vx: Math.cos(mid) * (26 + i * 7),
      vy: -34 - i * 5,
      rot: 0,
      rotV: (i % 2 === 0 ? 1 : -1) * (2.4 + i * 0.7),
      rest: false,
    });
  }
}

function wlShardStep(sh: WlShard, h: number) {
  if (sh.rest) return;
  sh.vy += G * h;
  sh.x += sh.vx * h;
  sh.y += sh.vy * h;
  sh.rot += sh.rotV * h;
  const floor = WL_ENV_BOTTOM - 14 + sh.a * 1.5;
  if (sh.y > floor) {
    sh.y = floor;
    if (sh.vy > 60) {
      sh.vy = -sh.vy * 0.26;
      sh.vx *= 0.6;
      sh.rotV *= 0.5;
    } else {
      sh.vy = 0;
      sh.vx *= 0.82;
      sh.rotV *= 0.82;
      if (Math.abs(sh.vx) < 3 && Math.abs(sh.rotV) < 0.4) {
        sh.vx = 0;
        sh.rotV = 0;
        sh.rest = true;
      }
    }
  }
}

/** The card, pushed by its own bend and held back by friction. */
function wlSlide(s: WlSim, h: number, t: number) {
  const lean = 0.06 + s.rock;
  const push = CARD_BASE + CARD_PUSH * Math.exp(-CARD_DECAY * (t - WL_CARD_AT));
  const flutter = CARD_FLUTTER * Math.sin(2 * Math.PI * 5.5 * t) * Math.exp(-0.9 * (t - WL_CARD_AT));
  const drive = push + G * Math.sin(lean);
  /* the pocket grips the card hardest while most of it is still inside */
  const grip = 1 - Math.min(1, s.out / WL_CARD_OUT);
  const normal = Math.max(1, G * Math.cos(lean) * (1 + 0.9 * grip) + flutter * (0.35 + grip));
  const moving = Math.abs(s.outV) > 3;
  if (!moving && drive < CARD_MU_S * normal) {
    s.outV = 0;
    s.stuck += h;
    return;
  }
  if (!moving) s.fits += 1;
  const dir = s.outV < 0 ? -1 : 1;
  s.outV += (drive - dir * CARD_MU_K * normal) * h;
  if (s.outV < 0) s.outV = 0;
  s.out += s.outV * h;
  if (s.out >= WL_CARD_OUT) {
    s.out = WL_CARD_OUT;
    s.falling = true;
    s.fallV = 30;
  }
}

/** It has come out past its middle, so it tips over the lip and falls. */
function wlFall(s: WlSim, h: number) {
  const top = WL_ENV_TOP + 2 - s.out;
  s.fallV += G * 0.62 * h;
  s.fallY += s.fallV * h;
  if (top + s.fallY >= WL_CARD_LAND_TOP) {
    s.fallY = WL_CARD_LAND_TOP - top;
    if (s.fallV > 90 && s.bounces < 2) {
      s.fallV = -s.fallV * 0.22;
      s.bounces += 1;
      s.rockV += 0.32;
    } else {
      s.fallV = 0;
      s.cardRot = 0;
      if (!s.landed) {
        s.landed = true;
        s.phase = 'open';
      }
    }
  }
  s.cardRot = Math.max(0, Math.min(3, s.fallV / 240));
}

export function wlDescribe(s: WlSim): string {
  if (s.phase === 'open') return `Waitlist Envelope: sealed and opened. A card for ${s.sent} has come out of the envelope.`;
  if (s.phase === 'sealing') return `Waitlist Envelope: sealing ${s.sent} with wax.`;
  if (s.phase === 'refused') return 'Waitlist Envelope: the waitlist did not take the address, so the envelope stayed shut.';
  if (s.error === 'empty') return 'Waitlist Envelope: the slip is empty, so nothing was sealed.';
  if (s.error === 'format') return `Waitlist Envelope: ${s.text} is not an address, so nothing was sealed.`;
  if (s.phase === 'typing') return s.valid ? `Waitlist Envelope: typing ${s.text}. The address is complete.` : `Waitlist Envelope: typing ${s.text || 'nothing yet'}.`;
  return s.valid ? `Waitlist Envelope: ${s.text} is ready to seal.` : 'Waitlist Envelope: write an address on the slip, then seal it.';
}

export type WlStop = [number, string];

export type WlXf = { deg: number; cx: number; cy: number; dx: number };

export type WlMark =
  | {
      k: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      r?: number;
      fill?: string;
      lin?: WlStop[];
      rad?: WlStop[];
      stroke?: string;
      sw?: number;
      a?: number;
      xf?: WlXf;
    }
  | { k: 'path'; d: string; fill?: string; stroke?: string; sw?: number; a?: number; xf?: WlXf }
  | { k: 'circle'; x: number; y: number; r: number; fill?: string; lin?: WlStop[]; rad?: WlStop[]; stroke?: string; sw?: number; a?: number; xf?: WlXf }
  | { k: 'glow'; x: number; y: number; rx: number; ry: number; color: string; a: number }
  | {
      k: 'text';
      x: number;
      y: number;
      s: string;
      size: number;
      color: string;
      weight?: 'normal' | 'medium' | 'semibold';
      align?: 'left' | 'center' | 'right';
      mono?: boolean;
      ls?: number;
      a?: number;
      xf?: WlXf;
    };

/** Deterministic paper fibre: the same strands in the same places every run,
 *  and in both renderers. */
const FIBRES: { x: number; y: number; len: number; deg: number; a: number }[] = (() => {
  let seed = 20261228;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const out: { x: number; y: number; len: number; deg: number; a: number }[] = [];
  for (let i = 0; i < 90; i++) {
    out.push({
      x: WL_ENV_LEFT + 8 + rnd() * (WL_ENV_W - 16),
      y: WL_ENV_TOP + 8 + rnd() * (WL_ENV_H - 16),
      len: 3 + rnd() * 9,
      deg: -32 + rnd() * 64,
      a: 0.05 + rnd() * 0.07,
    });
  }
  return out;
})();

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixHex = (a: string, b: string, t: number) => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(lerp((pa >> 16) & 255, (pb >> 16) & 255, t));
  const g = Math.round(lerp((pa >> 8) & 255, (pb >> 8) & 255, t));
  const bl = Math.round(lerp(pa & 255, pb & 255, t));
  return `rgb(${r},${g},${bl})`;
};

/** The whole component as marks. One function, so both renderers agree. */
export function wlScene(s: WlSim): WlMark[] {
  const m: WlMark[] = [];
  const cx = WL_W / 2;
  const wob = s.shake > 0 ? Math.sin(s.shakeT * 46) * s.shake : 0;
  const rockDeg = (s.rock * 180) / Math.PI;
  const xf: WlXf = { deg: rockDeg, cx, cy: WL_ENV_BOTTOM, dx: wob };

  /* stage */
  m.push({ k: 'rect', x: 0, y: 0, w: WL_W, h: WL_H, fill: STAGE });
  m.push({ k: 'glow', x: 150, y: 40, rx: 300, ry: 240, color: '255,252,244', a: 0.75 });
  m.push({ k: 'glow', x: cx, y: WL_ENV_BOTTOM + 6, rx: 150, ry: 17, color: '92,74,50', a: 0.22 });

  /* the flap, when it has gone past standing, sits behind the envelope */
  if (s.theta > Math.PI / 2) m.push(...flapMarks(s, xf));

  /* the envelope's back, then the card, then its face */
  m.push({
    k: 'rect',
    x: WL_ENV_LEFT,
    y: WL_ENV_TOP,
    w: WL_ENV_W,
    h: WL_ENV_H,
    r: WL_ENV_R,
    lin: [
      [0, PAPER_BACK],
      [1, '#dcdad4'],
    ],
    stroke: PAPER_EDGE,
    sw: 1,
    xf,
  });

  if (s.out > 0.5 && !s.falling) {
    const top = WL_ENV_TOP + 2 - s.out;
    m.push(...cardMarks(s, top, 0, xf));
  }

  /* the face of the envelope */
  m.push({
    k: 'rect',
    x: WL_ENV_LEFT,
    y: WL_ENV_TOP,
    w: WL_ENV_W,
    h: WL_ENV_H,
    r: WL_ENV_R,
    lin: [
      [0, PAPER_FACE],
      [1, PAPER],
    ],
    xf,
  });
  /* the fold at the bottom of the face, and the two seams up the sides */
  m.push({
    k: 'path',
    d: `M ${WL_ENV_LEFT + 4} ${WL_ENV_BOTTOM - 16} L ${cx} ${WL_ENV_BOTTOM - 2} L ${WL_ENV_LEFT + WL_ENV_W - 4} ${WL_ENV_BOTTOM - 16}`,
    stroke: 'rgba(24,24,27,0.14)',
    sw: 1,
    xf,
  });
  m.push({
    k: 'rect',
    x: WL_ENV_LEFT,
    y: WL_ENV_TOP,
    w: WL_ENV_W,
    h: WL_ENV_H,
    r: WL_ENV_R,
    stroke: PAPER_EDGE,
    sw: 1,
    xf,
  });
  for (const f of FIBRES) {
    m.push({
      k: 'path',
      d: `M ${f.x} ${f.y} l ${Math.cos((f.deg * Math.PI) / 180) * f.len} ${Math.sin((f.deg * Math.PI) / 180) * f.len}`,
      stroke: `rgba(24,24,27,${(f.a * 0.6).toFixed(3)})`,
      sw: 0.8,
      xf,
    });
  }

  /* the address, written on the face once it is a real one */
  const inkA = s.valid ? Math.min(1, s.rim * 1.2) : 0;
  if (inkA > 0.02) {
    m.push({ k: 'text', x: WL_ENV_LEFT + 22, y: WL_ENV_BOTTOM - 34, s: 'TO', size: 8, color: MUTED, weight: 'semibold', ls: 1.6, a: inkA, xf });
    m.push({
      k: 'text',
      x: WL_ENV_LEFT + 22,
      y: WL_ENV_BOTTOM - 18,
      s: s.text.trim().length > 30 ? `${s.text.trim().slice(0, 29)}…` : s.text.trim(),
      size: 11.5,
      color: INK,
      weight: 'medium',
      a: inkA,
      xf,
    });
  }

  /* the flap, folded down, and the seal on its point */
  if (s.theta <= Math.PI / 2) m.push(...flapMarks(s, xf));
  if (!s.cracked) m.push(...sealMarks(s, xf));
  else for (const sh of s.shards) m.push(shardMark(sh, xf));

  /* the card once it is out and falling, in front of the face */
  if (s.out > 0.5 && s.falling) {
    const top = WL_ENV_TOP + 2 - s.out + s.fallY;
    m.push(...cardMarks(s, top, s.cardRot, xf));
  }

  /* the stamp, when it is in the room */
  if (s.stamp > 0.001) m.push(...stampMarks(s));

  /* the slip, the field and the button */
  m.push(...slipMarks(s));

  return m;
}

function flapMarks(s: WlSim, xf: WlXf): WlMark[] {
  const m: WlMark[] = [];
  const theta = s.theta;
  const apexY = WL_ENV_TOP + WL_FLAP_H * Math.cos(theta);
  const open = clamp01((Math.PI - theta) / Math.PI);
  const face = mixHex(PAPER_INNER, '#eceae5', 1 - open);
  const shade = 0.5 + 0.5 * Math.cos(theta);
  const out: WlMark[] = [];

  if (theta > Math.PI / 2) {
    /* open: the flap's shadow falls across the top of the face */
    out.push({ k: 'glow', x: WL_W / 2, y: WL_ENV_TOP + 10, rx: 118, ry: 26, color: '24,24,27', a: 0.10 });
  }
  out.push({
    k: 'path',
    d: `M ${WL_ENV_LEFT} ${WL_ENV_TOP} L ${WL_W / 2} ${apexY} L ${WL_ENV_LEFT + WL_ENV_W} ${WL_ENV_TOP} Z`,
    fill: face,
    stroke: 'rgba(24,24,27,0.18)',
    sw: 1,
    xf,
  });
  out.push({
    k: 'path',
    d: `M ${WL_ENV_LEFT} ${WL_ENV_TOP} L ${WL_W / 2} ${apexY} L ${WL_ENV_LEFT + WL_ENV_W} ${WL_ENV_TOP}`,
    stroke: `rgba(255,255,255,${(0.30 * shade).toFixed(3)})`,
    sw: 1.2,
    xf,
  });
  /* the crease itself: a dark line, and a lit edge under it */
  out.push({ k: 'path', d: `M ${WL_ENV_LEFT + 2} ${WL_ENV_TOP} L ${WL_ENV_LEFT + WL_ENV_W - 2} ${WL_ENV_TOP}`, stroke: 'rgba(24,24,27,0.24)', sw: 1.1, xf });
  out.push({ k: 'path', d: `M ${WL_ENV_LEFT + 2} ${WL_ENV_TOP + 1.6} L ${WL_ENV_LEFT + WL_ENV_W - 2} ${WL_ENV_TOP + 1.6}`, stroke: 'rgba(255,255,255,0.7)', sw: 1, xf });
  m.push(...out);
  return m;
}

function sealMarks(s: WlSim, xf: WlXf): WlMark[] {
  const m: WlMark[] = [];
  if (s.wax <= 0.01) return m;
  const r = WL_SEAL_R * (0.7 + 0.3 * s.wax);
  const squashX = 1 + s.press * 0.14;
  const squashY = 1 - s.press * 0.2;
  const rx = r * squashX;
  const ry = r * squashY;
  const cool = s.cool;
  const body = mixHex(WAX_LIGHT, WAX, 0.35 + 0.65 * cool);
  m.push({ k: 'glow', x: WL_SEAL_X + 2, y: WL_SEAL_Y + 5, rx: rx * 1.25, ry: ry * 0.9, color: '80,40,30', a: 0.22 * s.wax });
  m.push({
    k: 'rect',
    x: WL_SEAL_X - rx,
    y: WL_SEAL_Y - ry,
    w: rx * 2,
    h: ry * 2,
    r: rx,
    rad: [
      [0, mixHex(body, '#ffffff', 0.22 - s.press * 0.1)],
      [0.55, body],
      [1, WAX_DARK],
    ],
    xf,
  });
  /* the impression: a ring and a small crest, deeper the harder the press */
  m.push({ k: 'circle', x: WL_SEAL_X, y: WL_SEAL_Y, r: rx * 0.62, stroke: `rgba(60,20,16,${(0.28 + s.press * 0.3).toFixed(3)})`, sw: 1.2, xf });
  m.push({ k: 'circle', x: WL_SEAL_X, y: WL_SEAL_Y, r: rx * 0.6, stroke: `rgba(255,220,200,${(0.16 + s.press * 0.2).toFixed(3)})`, sw: 0.8, xf });
  const d = rx * 0.32;
  m.push({
    k: 'path',
    d: `M ${WL_SEAL_X} ${WL_SEAL_Y - d} L ${WL_SEAL_X + d * 0.8} ${WL_SEAL_Y} L ${WL_SEAL_X} ${WL_SEAL_Y + d} L ${WL_SEAL_X - d * 0.8} ${WL_SEAL_Y} Z`,
    stroke: `rgba(60,20,16,${(0.3 + s.press * 0.35).toFixed(3)})`,
    sw: 1,
    xf,
  });
  /* the wet shine while it is still hot */
  m.push({ k: 'glow', x: WL_SEAL_X - rx * 0.32, y: WL_SEAL_Y - ry * 0.4, rx: rx * 0.34, ry: ry * 0.24, color: '255,235,220', a: 0.4 * (1 - cool * 0.6) });
  return m;
}

function shardMark(sh: WlShard, xf: WlXf): WlMark {
  const r = WL_SEAL_R;
  const a0 = sh.a + sh.rot;
  const a1 = sh.b + sh.rot;
  const p0 = `${sh.x + Math.cos(a0) * r} ${sh.y + Math.sin(a0) * r}`;
  const p1 = `${sh.x + Math.cos(a1) * r} ${sh.y + Math.sin(a1) * r}`;
  return {
    k: 'path',
    d: `M ${sh.x} ${sh.y} L ${p0} A ${r} ${r} 0 0 1 ${p1} Z`,
    fill: WAX,
    stroke: WAX_DARK,
    sw: 0.8,
    xf,
  };
}

function cardMarks(s: WlSim, top: number, rot: number, xf: WlXf): WlMark[] {
  const m: WlMark[] = [];
  const left = WL_CARD_LEFT;
  const w = WL_CARD_W;
  const h = WL_CARD_H;
  const cxf = { deg: xf.deg + rot, cx: WL_W / 2, cy: top + h / 2, dx: xf.dx };
  m.push({ k: 'glow', x: WL_W / 2 + 3, y: top + h + 8, rx: w * 0.52, ry: 10, color: '24,24,27', a: 0.18 });
  m.push({
    k: 'rect',
    x: left,
    y: top,
    w,
    h,
    r: WL_CARD_R,
    lin: [
      [0, CARD],
      [1, '#f6f6f7'],
    ],
    stroke: 'rgba(24,24,27,0.18)',
    sw: 1,
    xf: cxf,
  });
  m.push({ k: 'rect', x: left + 1, y: top + 1, w: w - 2, h: 2, r: 1, fill: 'rgba(255,255,255,0.7)', xf: cxf });
  m.push({ k: 'text', x: left + 22, y: top + 28, s: 'WAITLIST', size: 8, color: MUTED, weight: 'semibold', ls: 1.8, xf: cxf });
  m.push({ k: 'text', x: left + 22, y: top + 52, s: "You're on the list.", size: 17, color: INK, weight: 'semibold', xf: cxf });
  m.push({ k: 'text', x: left + 22, y: top + 72, s: s.sent.length > 34 ? `${s.sent.slice(0, 33)}…` : s.sent, size: 11, color: GREEN, weight: 'medium', xf: cxf });
  m.push({ k: 'path', d: `M ${left + 22} ${top + 84} L ${left + w - 22} ${top + 84}`, stroke: 'rgba(24,24,27,0.12)', sw: 1, xf: cxf });
  m.push({ k: 'text', x: left + 22, y: top + 100, s: 'We will write when your invite is ready.', size: 10, color: MUTED, xf: cxf });
  m.push({ k: 'circle', x: left + w - 26, y: top + 26, r: 7, fill: WAX, xf: cxf });
  m.push({ k: 'circle', x: left + w - 26, y: top + 26, r: 3.4, stroke: 'rgba(255,255,255,0.6)', sw: 0.9, xf: cxf });
  return m;
}

function stampMarks(s: WlSim): WlMark[] {
  const m: WlMark[] = [];
  const press = s.press;
  const gap = (1 - s.stamp) * 74;
  const w = 74;
  const h = 34;
  const x = WL_W / 2 - w / 2;
  const y = WL_SEAL_Y - WL_SEAL_R - h - gap + press * 2;
  /* its shadow on the paper, tightening as it comes down */
  m.push({ k: 'glow', x: WL_W / 2 + 4, y: WL_SEAL_Y + 6, rx: 46 + gap * 0.4, ry: 12 + gap * 0.1, color: '70,52,32', a: 0.10 + s.stamp * 0.14 });
  m.push({
    k: 'rect',
    x,
    y,
    w,
    h,
    r: 5,
    lin: [
      [0, mixHex(BRASS, '#ffffff', 0.28)],
      [0.45, BRASS],
      [1, BRASS_DARK],
    ],
    stroke: 'rgba(90,70,26,0.5)',
    sw: 1,
  });
  m.push({ k: 'rect', x: x + 5, y: y + 4, w: w - 10, h: 2, r: 1, fill: 'rgba(255,246,214,0.55)' });
  m.push({ k: 'rect', x: x + w / 2 - 13, y: y - 16, w: 26, h: 18, r: 6, lin: [[0, mixHex(BRASS, '#ffffff', 0.2)], [1, BRASS_DARK]], stroke: 'rgba(90,70,26,0.45)', sw: 1 });
  m.push({ k: 'circle', x: WL_W / 2, y: y - 20, r: 9, lin: [[0, mixHex(BRASS, '#ffffff', 0.4)], [1, BRASS_DARK]], stroke: 'rgba(90,70,26,0.45)', sw: 1 });
  return m;
}

function slipMarks(s: WlSim): WlMark[] {
  const m: WlMark[] = [];
  const locked = s.phase === 'sealing' || s.phase === 'open';
  m.push({ k: 'glow', x: WL_W / 2, y: WL_FIELD_TOP + WL_FIELD_H + 8, rx: 160, ry: 12, color: '92,74,50', a: 0.12 });
  m.push({
    k: 'rect',
    x: WL_FIELD_LEFT,
    y: WL_FIELD_TOP,
    w: WL_FIELD_W,
    h: WL_FIELD_H,
    r: WL_FIELD_R,
    fill: '#ffffff',
    stroke: s.error ? RED : s.phase === 'typing' ? 'rgba(24,24,27,0.55)' : 'rgba(24,24,27,0.18)',
    sw: s.error ? 1.6 : 1.1,
  });
  /* the rule the address is written on */
  m.push({ k: 'path', d: `M ${WL_TEXT_LEFT - 4} ${WL_FIELD_TOP + 34} L ${WL_TEXT_LEFT + WL_TEXT_W + 6} ${WL_FIELD_TOP + 34}`, stroke: 'rgba(24,24,27,0.10)', sw: 1 });

  /* The typed address is not drawn and neither is the placeholder: a real field
     sits over this rectangle and owns the text, the placeholder, the caret and
     the keyboard, so this is a field you can type into rather than a picture of
     one. */

  const keyX = WL_FIELD_LEFT + WL_FIELD_W - WL_KEY_W - 6;
  const keyY = WL_FIELD_TOP + (WL_FIELD_H - WL_KEY_H) / 2;
  const label = s.phase === 'open' ? 'Sealed' : s.phase === 'sealing' ? 'Sealing' : 'Seal it';
  m.push({
    k: 'rect',
    x: keyX,
    y: keyY,
    w: WL_KEY_W,
    h: WL_KEY_H,
    r: 8,
    fill: locked ? GREEN : '#1c1c1f',
    stroke: 'rgba(255,255,255,0.10)',
    sw: 1,
    lin: locked
      ? [
          [0, '#4a9068'],
          [1, GREEN],
        ]
      : [
          [0, '#4b4b51'],
          [1, '#1c1c1f'],
        ],
  });
  m.push({ k: 'text', x: keyX + WL_KEY_W / 2, y: keyY + 22, s: label, size: 12, color: '#fafafa', weight: 'semibold', align: 'center' });
  if (locked) m.push({ k: 'circle', x: keyX + 16, y: keyY + WL_KEY_H / 2, r: 3, fill: 'rgba(255,255,255,0.85)' });

  const note = s.phase === 'open' ? 'Sealed. Check your inbox.' : s.error === 'empty' ? 'Write an address first.' : s.error === 'format' ? 'That is not an address.' : s.valid ? 'Ready to seal.' : '';
  if (note) {
    m.push({ k: 'text', x: WL_W / 2, y: WL_FIELD_TOP + WL_FIELD_H + 24, s: note, size: 11, color: s.error ? RED : s.valid ? GREEN : MUTED, weight: 'medium', align: 'center' });
  }
  return m;
}
