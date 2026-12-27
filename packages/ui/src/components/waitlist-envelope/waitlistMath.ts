/* Waitlist envelope: state, motion and scene.

   This file is our own implementation. The geometry below was measured off the
   reference component's rendered output rather than taken from its source, and
   the numbers are recorded in MEASUREMENTS.md next to this file. The motion is
   a spring integrator written here: the envelope's lift, its tilt, the flap's
   fold angle, the letter's rise and the button's press are all simulated, so a
   change of state mid-flight curves out of the current velocity instead of
   jumping between fixed poses.

   Nothing in this file knows about Skia, Canvas2D or React: wlScene(sim)
   returns a flat list of marks, and both renderers draw that list. */

export const WL_W = 420;
export const WL_H = 320;

/* measured: the paper's box and the slot the field sits in */
export const WL_ENV_W = 240;
export const WL_ENV_H = 150;
export const WL_ENV_TOP = 64;
export const WL_FLAP = 88;
export const WL_LETTER_W = 228;
export const WL_LETTER_H = 142;
export const WL_LETTER_TOP = 6;

/* measured: the field and the key inside it */
export const WL_FIELD_TOP = 190;
export const WL_FIELD_H = 48;
export const WL_FIELD_R = 10;
export const WL_BUTTON_H = 32;
export const WL_BUTTON_W = 112;
export const WL_BUTTON_R = 6;
export const WL_FIELD_PAD = 16;

/* measured off the reference's own submit, then tuned by eye: the field is
   gone in a quarter second, the paper is in its slot by 0.9, the flap has
   turned by 1.4, the letter is out and settled by 2.1 */
export const WL_FIELD_OUT = 0.26;
export const WL_DROP_AT = 0.08;
export const WL_DROP_TIME = 0.72;
export const WL_FLAP_AT = 0.72;
export const WL_FLAP_TIME = 0.58;
export const WL_LETTER_AT = 1.14;
export const WL_CAPTION_AT = 1.7;
export const WL_SHAKE_TIME = 0.42;

export const WL_GREEN = '#34c759';
export const WL_RED = '#ff3b30';

/* our own address rule: exactly one @, a dotted domain with a real last label,
   no whitespace, no empty labels, and the length limits an address has. */
const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/;
export function wlValid(text: string): boolean {
  const value = text.trim();
  if (value.length === 0 || value.length > 254) return false;
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@')) return false;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.length > 64 || !LOCAL.test(local)) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  if (labels.some((label) => label.length === 0 || label.length > 63)) return false;
  if (labels.some((label) => label.startsWith('-') || label.endsWith('-'))) return false;
  if (!/^[A-Za-z]{2,}$/.test(labels[labels.length - 1])) return false;
  return /^[A-Za-z0-9-]+$/.test(labels[0]) && !domain.includes('..');
}

/* ---------- the spring ---------- */

type Spring = { x: number; v: number };

const spring = (x = 0): Spring => ({ x, v: 0 });

/** semi-implicit Euler, substepped so a slow frame cannot blow it up */
function stepSpring(s: Spring, target: number, k: number, c: number, dt: number) {
  const steps = Math.min(8, Math.max(1, Math.ceil(dt / 0.008)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const a = -k * (s.x - target) - c * s.v;
    s.v += a * h;
    s.x += s.v * h;
  }
}

const settled = (s: Spring, target: number) => Math.abs(s.x - target) < 0.02 && Math.abs(s.v) < 0.02;

/* ---------- the state ---------- */

export type WlPhase = 'idle' | 'pending' | 'error' | 'success';

export type WlSim = {
  phase: WlPhase;
  text: string;
  valid: boolean;
  focused: boolean;
  /** seconds since the address was accepted; -1 until then */
  t: number;
  /** seconds since a refusal; -1 when not shaking */
  shake: number;
  opened: boolean;
  sent: string;
  reduced: boolean;
  lift: Spring;
  tilt: Spring;
  fold: Spring;
  rise: Spring;
  press: Spring;
  /** the rim's slow drift, in degrees */
  drift: number;
  /** a one-shot kick on the rim's sheen, in degrees, decaying to 0 */
  kick: number;
  /** 0..1 how green or red the rim is, eased */
  tone: number;
  /** the line printed on the letter, and the one under the paper */
  title: string;
  caption: string;
};

export function wlCreate(reduced = false, title = 'You joined the waitlist.', caption = 'We will let you know when it is your turn.'): WlSim {
  return {
    phase: 'idle',
    text: '',
    valid: false,
    focused: false,
    t: -1,
    shake: -1,
    opened: false,
    sent: '',
    reduced,
    lift: spring(0),
    tilt: spring(-4),
    fold: spring(0),
    rise: spring(0),
    press: spring(0),
    drift: 0,
    kick: 0,
    tone: 0,
    title,
    caption,
  };
}

export const wlTrim = (text: string) => text.trim();

export function wlType(s: WlSim, text: string) {
  if (s.phase === 'success' || s.phase === 'pending') return;
  const wasValid = s.valid;
  s.text = text;
  s.valid = wlValid(text);
  if (s.valid !== wasValid) s.kick = 120;
  if (s.phase === 'error') s.phase = 'idle';
}

export function wlFocus(s: WlSim) {
  if (s.phase === 'success' || s.phase === 'pending') return;
  s.focused = true;
  s.kick = 60;
}

export function wlBlur(s: WlSim) {
  s.focused = false;
}

export function wlSubmit(s: WlSim): boolean {
  if (s.phase === 'pending' || s.phase === 'success') return false;
  s.press.x = 1;
  s.press.v = -6;
  if (!s.valid) {
    s.phase = 'error';
    s.shake = 0;
    return false;
  }
  s.phase = 'pending';
  s.sent = wlTrim(s.text);
  s.t = 0;
  return true;
}

export function wlAccepted(s: WlSim) {
  if (s.phase !== 'pending') return;
  s.phase = 'success';
  if (s.t < 0) s.t = 0;
}

export function wlRejected(s: WlSim) {
  if (s.phase !== 'pending') return;
  s.phase = 'error';
  s.t = -1;
  s.shake = 0;
}

export function wlReset(s: WlSim) {
  s.phase = 'idle';
  s.text = '';
  s.valid = false;
  s.t = -1;
  s.shake = -1;
  s.opened = false;
  s.sent = '';
  s.fold.x = 0;
  s.fold.v = 0;
  s.rise.x = 0;
  s.rise.v = 0;
}

/* ---------- the clock ---------- */

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** the lift and tilt each state asks for; the springs do the rest */
function pose(s: WlSim) {
  if (s.phase === 'error') return { lift: 7, tilt: -4.6 };
  if (s.phase === 'pending') return { lift: 20, tilt: -1.6 };
  if (s.valid) return { lift: 14, tilt: -2.4 };
  if (s.focused) return { lift: 6, tilt: -3.4 };
  return { lift: 0, tilt: -4 };
}

export function wlStep(s: WlSim, dt: number) {
  const d = Math.min(0.05, Math.max(0.001, dt));
  const k = s.reduced ? 4000 : 1;
  const want = pose(s);

  // the address has been taken: the paper drops into its slot
  let liftTarget = want.lift;
  let tiltTarget = want.tilt;
  if (s.phase === 'success') {
    const p = s.t <= 0 ? 0 : Math.min(1, s.t / WL_DROP_TIME);
    // a small lift of the paper before it settles, then it is in the slot
    liftTarget = 20 + (46 - 20) * easeOut(p) + (p < 0.35 ? -10 * Math.sin((p / 0.35) * Math.PI) : 0);
    tiltTarget = -1.6 * (1 - easeOut(p));
  }
  stepSpring(s.lift, liftTarget, 210 * k, 24 * Math.sqrt(k), d);
  stepSpring(s.tilt, tiltTarget, 180 * k, 22 * Math.sqrt(k), d);
  stepSpring(s.press, 0, 420 * k, 26 * Math.sqrt(k), d);

  // the flap turns on its own spring once the paper is nearly in the slot
  const flapTarget = s.phase === 'success' && s.t >= WL_FLAP_AT ? 180 : 0;
  stepSpring(s.fold, flapTarget, 150 * k, 17 * Math.sqrt(k), d);

  // the letter comes out once the flap is past two thirds of its turn
  const letterTarget = s.phase === 'success' && s.fold.x > 110 ? 1 : 0;
  stepSpring(s.rise, letterTarget, 130 * k, 13 * Math.sqrt(k), d);

  if (s.phase === 'success') s.t = Math.min(6, s.t + d);
  if (s.shake >= 0) {
    s.shake += d;
    if (s.shake > WL_SHAKE_TIME) s.shake = -1;
  }
  s.drift = (s.drift + (d * 360) / 9) % 360;
  if (s.kick > 0) s.kick = Math.max(0, s.kick - d * 420);

  const toneTarget = s.phase === 'error' ? 1 : s.valid ? 1 : 0;
  s.tone += (toneTarget - s.tone) * Math.min(1, d * 12);

  if (!s.opened && s.rise.x > 0.9) s.opened = true;
}

export function wlDescribe(s: WlSim): string {
  if (s.phase === 'success') return `Joined the waitlist as ${s.sent}.`;
  if (s.phase === 'pending') return 'Joining the waitlist.';
  if (s.phase === 'error') return 'That address was not accepted.';
  if (s.valid) return 'Address looks right. Press join.';
  return 'Enter your email to join the waitlist.';
}

/* ---------- the scene ---------- */

export type WlXf = { rot: number; cx: number; cy: number; dx: number; dy: number };
export type WlStop = [number, string];

export type WlMark =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r: number; fill?: string; stroke?: string; sw?: number; lin?: WlStop[]; sweep?: { angle: number; stops: WlStop[] }; shadow?: { dy: number; blur: number; color: string }; a?: number; xf?: WlXf }
  | { k: 'path'; d: string; fill?: string; stroke?: string; sw?: number; lin?: WlStop[]; a?: number; xf?: WlXf }
  | { k: 'text'; x: number; y: number; s: string; size: number; color: string; align?: 'left' | 'center' | 'right'; weight?: 'normal' | 'medium' | 'semibold'; mono?: boolean; ls?: number; a?: number; xf?: WlXf }
  | { k: 'glow'; x: number; y: number; rx: number; ry: number; color: string; a: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const envLeft = (WL_W - WL_ENV_W) / 2;

/** our own flap outline: a soft V with a rounded tip, drawn as one edge that
    runs corner to corner, so the fill and the crease light share one path */
function flapEdge(w: number, depth: number): string {
  const cx = w / 2;
  return `M0 0 C${w * 0.2} ${depth * 0.42} ${cx - w * 0.16} ${depth * 0.82} ${cx - 3} ${depth - 2.5} Q${cx} ${depth + 0.5} ${cx + 3} ${depth - 2.5} C${cx + w * 0.16} ${depth * 0.82} ${w * 0.8} ${depth * 0.42} ${w} 0`;
}

const flapFill = (w: number, depth: number) => `${flapEdge(w, depth)} L0 0 Z`;

/** the same edge standing up above the hinge, for the flap past ninety degrees:
    the inside face seen from the front, foreshortened by the fold angle */
function flapUp(w: number, depth: number, up: number): string {
  const k = up / depth;
  const cx = w / 2;
  const y = (v: number) => (-(v * k)).toFixed(2);
  return `M0 0 C${w * 0.2} ${y(depth * 0.42)} ${cx - w * 0.16} ${y(depth * 0.82)} ${cx - 3} ${y(depth - 2.5)} Q${cx} ${y(depth + 0.5)} ${cx + 3} ${y(depth - 2.5)} C${cx + w * 0.16} ${y(depth * 0.82)} ${w * 0.8} ${y(depth * 0.42)} ${w} 0 Z`;
}

/** our own pinking-shear edge: a zigzag of our own pitch and depth, top and
    sides only, because the bottom of the letter never leaves the pocket */
function pinkedEdge(w: number, h: number, pitch: number, depth: number): string {
  const pts: string[] = [];
  const teeth = Math.floor(w / pitch);
  for (let i = 0; i <= teeth; i++) {
    const x = (i / teeth) * w;
    pts.push(`${x.toFixed(2)} ${i % 2 ? 0 : depth}`);
  }
  const side = Math.floor(h / pitch);
  for (let i = 1; i <= side; i++) {
    const y = depth + (i / side) * (h - depth * 2);
    pts.push(`${(w - (i % 2 ? 0 : depth)).toFixed(2)} ${y.toFixed(2)}`);
  }
  pts.push(`${w} ${h}`, `0 ${h}`);
  for (let i = side; i >= 1; i--) {
    const y = depth + (i / side) * (h - depth * 2);
    pts.push(`${(i % 2 ? 0 : depth).toFixed(2)} ${y.toFixed(2)}`);
  }
  return `M${pts.join(' L')} Z`;
}

/** the paper's fibres: a fixed, seeded scatter, so it never crawls */
function fibres(w: number, h: number): string {
  let seed = 0x9e3779b9;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const parts: string[] = [];
  for (let i = 0; i < 22; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 4 + rand() * 12;
    const rise = (rand() - 0.5) * 2.4;
    parts.push(`M${x.toFixed(1)} ${y.toFixed(1)} l${len.toFixed(1)} ${rise.toFixed(1)}`);
  }
  return parts.join(' ');
}

export function wlScene(s: WlSim): WlMark[] {
  const marks: WlMark[] = [];
  const success = s.phase === 'success';
  const pending = s.phase === 'pending';
  const error = s.phase === 'error';
  const tone = error ? WL_RED : s.valid ? WL_GREEN : null;
  const toneA = s.tone;

  const shakeX =
    s.shake >= 0 ? Math.sin((s.shake / WL_SHAKE_TIME) * Math.PI * 5) * 7 * (1 - s.shake / WL_SHAKE_TIME) : 0;

  const envY = WL_ENV_TOP + s.lift.x;
  const xf: WlXf = { rot: s.tilt.x, cx: WL_ENV_W / 2, cy: WL_ENV_H / 2, dx: envLeft, dy: envY };

  // ---- the warm pool the envelope sits in, brighter as it is used
  marks.push({ k: 'glow', x: WL_W / 2, y: WL_FIELD_TOP + 2, rx: 210, ry: 44, color: 'rgba(255,168,86,0.34)', a: success ? 0 : s.valid ? 1 : s.focused ? 0.8 : 0.55 });

  // ---- the shadow on the ground, which only appears once the paper is in
  if (success) {
    const g = clamp01((s.t - 1.2) / 0.7);
    if (g > 0) marks.push({ k: 'glow', x: WL_W / 2, y: 266, rx: 132 * lerp(0.55, 1, g), ry: 11, color: 'rgba(0,0,0,0.22)', a: g });
  }

  // ---- the paper: back face, then the letter, then the pocket's front
  marks.push({ k: 'rect', x: 0, y: 0, w: WL_ENV_W, h: WL_ENV_H, r: 3, lin: [[0, '#f6f4f0'], [1, '#e5e2db']], shadow: { dy: 9, blur: 20, color: 'rgba(58,46,28,0.20)' }, xf });

  const foldDeg = s.fold.x;
  const foldRad = (Math.min(180, Math.max(0, foldDeg)) * Math.PI) / 180;
  const open = foldDeg > 90;
  if (open) {
    // the inside of the flap, standing up above the hinge, foreshortened by
    // the fold angle: our own projection rather than a switch between two states
    const up = WL_FLAP * Math.cos(Math.PI - foldRad); // 0 at 90deg, depth at 180deg
    marks.push({ k: 'path', d: flapUp(WL_ENV_W, WL_FLAP, up), lin: [[0, '#efece6'], [1, '#dbd7cf']], xf });
    marks.push({ k: 'path', d: flapUp(WL_ENV_W, WL_FLAP, up).replace(/ Z$/, ''), stroke: '#cfcac1', sw: 1, a: 0.9, xf });
    marks.push({ k: 'path', d: `M0 0 H${WL_ENV_W}`, stroke: '#ffffff', sw: 1, a: 0.9, xf });
  }

  if (s.rise.x > 0.001) {
    // the letter, springing out of the pocket with a little overshoot
    const riseY = 74 * s.rise.x;
    const sway = Math.sin(s.rise.x * 6) * 0.5 * (1 - Math.min(1, s.rise.x));
    const cardXf: WlXf = { rot: s.tilt.x * (1 - Math.min(1, s.rise.x)) + sway, cx: WL_ENV_W / 2, cy: WL_ENV_H / 2, dx: envLeft, dy: envY - riseY };
    const cardA = clamp01(s.rise.x * 1.4);
    const lift = clamp01((s.t - WL_LETTER_AT) / 0.5);
    marks.push({ k: 'rect', x: WL_LETTER_TOP, y: 0, w: WL_LETTER_W, h: WL_LETTER_H, r: 2, fill: '#fdfcfa', shadow: { dy: 6 + lift * 3, blur: 16 - lift * 5, color: `rgba(0,0,0,${0.18 + lift * 0.08})` }, a: cardA, xf: cardXf });
    marks.push({ k: 'path', d: pinkedEdge(WL_LETTER_W, WL_LETTER_H, 2.6, 1.4), fill: '#fdfcfa', a: cardA, xf: { ...cardXf, dx: cardXf.dx + WL_LETTER_TOP } });
    marks.push({ k: 'path', d: fibres(WL_LETTER_W, WL_LETTER_H), stroke: 'rgba(120,105,80,0.035)', sw: 0.7, a: cardA, xf: { ...cardXf, dx: cardXf.dx + WL_LETTER_TOP } });

    const textA = clamp01((s.t - WL_LETTER_AT - 0.16) / 0.4);
    if (textA > 0) {
      marks.push({ k: 'text', x: WL_ENV_W / 2, y: 24, s: s.sent, size: 10, color: '#a3a3a3', align: 'center', mono: true, a: textA, xf: cardXf });
      const ruleA = clamp01((s.t - WL_LETTER_AT - 0.22) / 0.45);
      const w = 34 * ruleA;
      if (w > 0.5) marks.push({ k: 'rect', x: WL_ENV_W / 2 - w / 2, y: 36, w, h: 1, r: 0, fill: '#d9d9dd', xf: cardXf });
    }
    const titleA = clamp01((s.t - WL_LETTER_AT - 0.26) / 0.45);
    if (titleA > 0) {
      marks.push({ k: 'text', x: WL_ENV_W / 2, y: 60, s: s.title, size: 15, color: '#171717', align: 'center', weight: 'medium', a: titleA, xf: cardXf });
    }
  }

  // the pocket's front face, and the flap while it is still shut
  marks.push({ k: 'rect', x: 0, y: 0, w: WL_ENV_W, h: WL_ENV_H, r: 3, lin: [[0, '#f4f2ee'], [1, '#e4e1da']], xf });
  if (open) {
    marks.push({ k: 'path', d: `M0 0 H${WL_ENV_W} L${WL_ENV_W} 9 Q${WL_ENV_W / 2} 20 0 9 Z`, lin: [[0, '#f0eee8'], [1, '#e3e0d9']], xf });
  }
  // the folds the pocket's own corners make, and the paper's fibre
  marks.push({ k: 'path', d: `M${WL_ENV_W / 2} ${WL_FLAP - 4} L0 ${WL_ENV_H - 3}`, stroke: '#dedbd3', sw: 1, a: 0.8, xf });
  marks.push({ k: 'path', d: `M${WL_ENV_W / 2} ${WL_FLAP - 4} L${WL_ENV_W} ${WL_ENV_H - 3}`, stroke: '#dedbd3', sw: 1, a: 0.8, xf });
  marks.push({ k: 'path', d: fibres(WL_ENV_W, WL_ENV_H), stroke: 'rgba(120,105,80,0.035)', sw: 0.7, xf });

  if (!open) {
    // the flap, folded down: its own outline, lit from the fold and shadowed
    // under the tip, with the shading following how far it has turned
    const shade = clamp01(foldDeg / 90);
    const flap = flapFill(WL_ENV_W, WL_FLAP);
    marks.push({ k: 'path', d: flap, lin: [[0, '#fbf9f5'], [1, lerpColor('#f1eee7', '#e7e3da', shade)]], xf });
    marks.push({ k: 'path', d: `M0 0 H${WL_ENV_W}`, stroke: '#ffffff', sw: 1, a: 0.95, xf });
    marks.push({ k: 'path', d: flapEdge(WL_ENV_W, WL_FLAP), stroke: 'rgba(86,72,50,0.07)', sw: 4, xf });
    marks.push({ k: 'path', d: flapEdge(WL_ENV_W, WL_FLAP), stroke: '#d9d5cd', sw: 1, xf });
  }
  marks.push({ k: 'rect', x: 0, y: 0, w: WL_ENV_W, h: WL_ENV_H, r: 3, stroke: 'rgba(0,0,0,0.07)', sw: 1, xf });

  // ---- the caption, under the paper
  const capA = success ? clamp01((s.t - WL_CAPTION_AT) / 0.5) : 0;
  if (capA > 0) marks.push({ k: 'text', x: WL_W / 2, y: 294, s: s.caption, size: 13, color: '#71717a', align: 'center', a: capA });

  // ---- the field, which dissolves once the address is taken
  const fieldOut = success ? clamp01((s.t - 0.02) / WL_FIELD_OUT) : 0;
  const fieldA = 1 - fieldOut;
  if (fieldA > 0.01) {
    const left = (WL_W - WL_W) / 2 + shakeX;
    const top = WL_FIELD_TOP + fieldOut * 8;
    const fw = WL_W * (1 - fieldOut * 0.02);
    const fh = WL_FIELD_H * (1 - fieldOut * 0.02);

    if (tone) {
      marks.push({ k: 'glow', x: WL_W / 2, y: top + fh / 2, rx: 245, ry: 42, color: tone === WL_RED ? 'rgba(255,59,48,0.24)' : 'rgba(52,199,89,0.24)', a: fieldA * toneA });
    }
    // the rim: a metal sweep that drifts, and kicks when the state changes
    const base: WlStop[] = [[0, '#ffffff'], [0.18, '#b8b8bf'], [0.4, '#ffffff'], [0.62, '#cfcfd6'], [0.82, '#ffffff'], [1, '#ffffff']];
    const stops = tone
      ? base.map(([at, c], i): WlStop => [at, lerpColor(c, tone, toneA * (i === 1 || i === 3 ? 0.85 : 0.35))])
      : base;
    marks.push({ k: 'rect', x: left, y: top, w: fw, h: fh, r: WL_FIELD_R, sweep: { angle: s.drift + s.kick, stops }, shadow: { dy: 14, blur: 26, color: 'rgba(0,0,0,0.20)' }, a: fieldA });
    marks.push({ k: 'rect', x: left + 1, y: top + 1, w: fw - 2, h: fh - 2, r: WL_FIELD_R - 1, lin: [[0, '#ffffff'], [1, '#f6f6f7']], a: fieldA });

    // the key: its own press physics, the arrow sliding in, the ring turning
    const bw = WL_BUTTON_W;
    const bh = WL_BUTTON_H * (1 - s.press.x * 0.03);
    const bx = left + fw - bw - 8;
    const by = top + (fh - bh) / 2;
    const ready = s.valid && !pending;
    marks.push({ k: 'rect', x: bx, y: by, w: bw, h: bh, r: WL_BUTTON_R, lin: [[0, '#4e4e55'], [1, '#1b1b1f']], shadow: { dy: 2 + s.press.x * 2, blur: 6 + s.press.x * 4, color: 'rgba(0,0,0,0.26)' }, a: fieldA });
    marks.push({ k: 'text', x: bx + 12, y: by + bh / 2 + 4.5, s: pending ? 'Joining…' : 'Join waitlist', size: 13, color: '#fafafa', weight: 'semibold', ls: -0.13, a: fieldA });
    if (pending) {
      // the ring keeps turning while the request runs, and eases out when it lands
      marks.push({ k: 'path', d: arcPath(bx + bw - 16, by + bh / 2, 6, s.drift * 7, 280), stroke: 'rgba(250,250,250,0.92)', sw: 1.6, a: fieldA });
    }
    if (ready) {
      const slide = clamp01((s.tone + (s.valid ? 1 : 0)) / 2);
      marks.push({ k: 'path', d: `M${bx + bw - 19 + (1 - slide) * 4} ${by + 16} h9 M${bx + bw - 14 + (1 - slide) * 4} ${by + 12.5} l3.5 3.5 -3.5 3.5`, stroke: '#fafafa', sw: 1.6, a: fieldA * slide });
    }
  }

  return marks;
}

/** a partial ring, for the button's spinner */
function arcPath(cx: number, cy: number, r: number, from: number, sweep: number): string {
  const steps = 26;
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((from + (sweep * i) / steps) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join(' L')}`;
}

/** mix two hex colours, for the rim's tint and the flap's shading */
function lerpColor(a: string, b: string, t: number): string {
  const pa = hex(a);
  const pb = hex(b);
  const c = pa.map((v, i) => Math.round(lerp(v, pb[i], clamp01(t))));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function hex(value: string): number[] {
  const v = value.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
