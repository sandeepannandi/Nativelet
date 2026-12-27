/* Waitlist envelope: the state, the timings and the scene.
   Nothing in here knows about Skia, Canvas2D or React, so the native
   component and the web preview draw the same list of marks.

   The geometry is the reference component's own: a 240x150 paper envelope
   at top 64 of a 420x320 field of view, a 48pt field overlapping its lower
   edge, and a letter that rises out of the envelope once the flap is open. */

export const WL_W = 420;
export const WL_H = 320;

export const WL_ENV_W = 240;
export const WL_ENV_H = 150;
export const WL_ENV_TOP = 64;
export const WL_FLAP = 87;
export const WL_TIP_DX = 8;
export const WL_TIP_DY = 6;
export const WL_LETTER_H = 142;
export const WL_LETTER_INSET = 6;
export const WL_LETTER_RISE = 72;

export const WL_FIELD_TOP = 190;
export const WL_FIELD_H = 48;
export const WL_BUTTON_H = 32;

/* one cause and effect chain: the field leaves, the envelope takes the
   address, the flap opens, and the letter answers. */
export const WL_FIELD_OUT = 0.3;
export const WL_FIELD_DELAY = 0.06;
export const WL_DROP_AT = 0.1;
export const WL_DROP = 0.85;
export const WL_FLAP_AT = 0.78;
export const WL_FLAP_TIME = 0.6;
export const WL_LETTER_AT = WL_FLAP_AT + WL_FLAP_TIME;
export const WL_TITLE_AT = WL_LETTER_AT + 0.18;
export const WL_CAPTION_AT = WL_LETTER_AT + 0.32;
export const WL_SHAKE = 0.4;

export const WL_GREEN = '#34c759';
export const WL_RED = '#ff3b30';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type WlPhase = 'idle' | 'pending' | 'error' | 'success';

export type WlSim = {
  phase: WlPhase;
  text: string;
  valid: boolean;
  focused: boolean;
  /** seconds since the press that started the send */
  t: number;
  /** seconds since the shake started, or -1 */
  shakeAt: number;
  /** true once the flap has finished opening and the letter is out */
  opened: boolean;
  sent: string;
  /** 0..1, the rim's slow turn, in degrees */
  sheen: number;
};

export function wlCreate(): WlSim {
  return { phase: 'idle', text: '', valid: false, focused: false, t: -1, shakeAt: -1, opened: false, sent: '', sheen: 0 };
}

export const wlValid = (text: string) => EMAIL.test(text.trim());
export const wlTrim = (text: string) => text.trim();

export function wlType(s: WlSim, text: string) {
  if (s.phase === 'success' || s.phase === 'pending') return;
  s.text = text;
  s.valid = wlValid(text);
  if (s.phase === 'error') s.phase = 'idle';
}

export function wlFocus(s: WlSim) {
  if (s.phase === 'success' || s.phase === 'pending') return;
  s.focused = true;
}

export function wlBlur(s: WlSim) {
  s.focused = false;
}

/** Returns false when the address is not usable, which is when the shake runs. */
export function wlSubmit(s: WlSim): boolean {
  if (s.phase === 'pending' || s.phase === 'success') return false;
  if (!s.valid) {
    s.phase = 'error';
    s.shakeAt = 0;
    return false;
  }
  s.phase = 'pending';
  s.sent = wlTrim(s.text);
  s.t = 0;
  return true;
}

/** onSubmit finished: the envelope takes the address and the letter comes out. */
export function wlAccepted(s: WlSim) {
  if (s.phase !== 'pending') return;
  s.phase = 'success';
  if (s.t < 0) s.t = 0;
}

/** onSubmit threw: back to a red rim and a shake, as the reference does. */
export function wlRejected(s: WlSim) {
  if (s.phase !== 'pending') return;
  s.phase = 'error';
  s.t = -1;
  s.shakeAt = 0;
}

export function wlReset(s: WlSim) {
  s.phase = 'idle';
  s.text = '';
  s.valid = false;
  s.t = -1;
  s.shakeAt = -1;
  s.opened = false;
  s.sent = '';
}

export function wlStep(s: WlSim, dt: number) {
  s.sheen = (s.sheen + (dt * 360) / 7) % 360;
  if (s.phase === 'success') s.t = Math.min(4, s.t + dt);
  if (s.shakeAt >= 0) {
    s.shakeAt += dt;
    if (s.shakeAt > WL_SHAKE) s.shakeAt = -1;
  }
  if (s.phase === 'success' && !s.opened && s.t >= WL_LETTER_AT) s.opened = true;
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

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** progress of a segment that starts at `at` and runs `time` seconds */
const seg = (t: number, at: number, time: number) => clamp01((t - at) / time);

/** keyframe track: times must start at 0 and end at 1 */
function track(t: number, times: number[], values: number[]) {
  if (t <= times[0]) return values[0];
  for (let i = 1; i < times.length; i++) {
    if (t <= times[i]) {
      const k = (t - times[i - 1]) / Math.max(1e-6, times[i] - times[i - 1]);
      return lerp(values[i - 1], values[i], easeOutQuint(k));
    }
  }
  return values[values.length - 1];
}

const envCx = WL_W / 2;
const envCy = WL_ENV_TOP + WL_ENV_H / 2;

/** the envelope's own marks, drawn in its local 0..240 x 0..150 box */
function envelopeBack(a: number, xf: WlXf, flapAngle: number): WlMark[] {
  const out: WlMark[] = [];
  const W = WL_ENV_W;
  const H = WL_ENV_H;
  const F = WL_FLAP;
  const half = W / 2;
  const tipY = F - WL_TIP_DY;

  const frontFlap = `M0 0 H${W} L${half + WL_TIP_DX} ${tipY} Q${half} ${F} ${half - WL_TIP_DX} ${tipY} Z`;
  const flapEdge = `M0 0 L${half - WL_TIP_DX} ${tipY} Q${half} ${F} ${half + WL_TIP_DX} ${tipY} L${W} 0`;

  // the paper body, lit from above, casting its own soft shadow on the stage
  out.push({ k: 'rect', x: 0, y: 0, w: W, h: H, r: 3, lin: [[0, '#f4f2ee'], [1, '#e4e1da']], shadow: { dy: 8, blur: 18, color: 'rgba(60,48,30,0.22)' }, a, xf });

  // the fold from the flap's tip down to the bottom corners
  out.push({ k: 'path', d: `M${half} ${tipY} L0 ${H - 4}`, stroke: '#dedbd3', sw: 1, a: a * 0.85, xf });
  out.push({ k: 'path', d: `M${half} ${tipY} L${W} ${H - 4}`, stroke: '#dedbd3', sw: 1, a: a * 0.85, xf });

  // the open flap: the same paper seen from behind, standing up above the hinge
  if (flapAngle > 90) {
    const squash = Math.abs(Math.cos((flapAngle * Math.PI) / 180));
    const up = F * squash;
    const lining = `M${half - WL_TIP_DX} ${-up + WL_TIP_DY} Q${half} ${-up} ${half + WL_TIP_DX} ${-up + WL_TIP_DY} L${W} 0 H0 Z`;
    out.push({ k: 'path', d: lining, lin: [[0, '#dedbd4'], [1, '#e9e6e0']], a, xf });
    out.push({ k: 'path', d: `M0 0 H${W}`, stroke: '#ffffff', sw: 1, a: a * 0.85, xf });
    out.push({ k: 'path', d: `M0 0 L${half - WL_TIP_DX} ${-up + WL_TIP_DY} Q${half} ${-up} ${half + WL_TIP_DX} ${-up + WL_TIP_DY} L${W} 0`, stroke: '#d6d2ca', sw: 1, a, xf });
  }

  // the open flap: the same paper seen from behind, standing up above the hinge
  if (flapAngle > 90) {
    const squash = Math.abs(Math.cos((flapAngle * Math.PI) / 180));
    const up = F * squash;
    const lining = `M${half - WL_TIP_DX} ${-up + WL_TIP_DY} Q${half} ${-up} ${half + WL_TIP_DX} ${-up + WL_TIP_DY} L${W} 0 H0 Z`;
    out.push({ k: 'path', d: lining, lin: [[0, '#dedbd4'], [1, '#e9e6e0']], a, xf });
    out.push({ k: 'path', d: `M0 0 H${W}`, stroke: '#ffffff', sw: 1, a: a * 0.85, xf });
    out.push({ k: 'path', d: `M0 0 L${half - WL_TIP_DX} ${-up + WL_TIP_DY} Q${half} ${-up} ${half + WL_TIP_DX} ${-up + WL_TIP_DY} L${W} 0`, stroke: '#d6d2ca', sw: 1, a, xf });
  }

  return out;
}

/** the pocket's front face and, while it is shut, the flap: what the letter
    has to come out from behind */
function envelopeFront(a: number, xf: WlXf, flapAngle: number): WlMark[] {
  const out: WlMark[] = [];
  const W = WL_ENV_W;
  const H = WL_ENV_H;
  const F = WL_FLAP;
  const half = W / 2;
  const tipY = F - WL_TIP_DY;
  const frontFlap = `M0 0 H${W} L${half + WL_TIP_DX} ${tipY} Q${half} ${F} ${half - WL_TIP_DX} ${tipY} Z`;
  const flapEdge = `M0 0 L${half - WL_TIP_DX} ${tipY} Q${half} ${F} ${half + WL_TIP_DX} ${tipY} L${W} 0`;

  if (flapAngle > 90) {
    out.push({ k: 'path', d: `M0 0 H${W} L${W} 10 Q${half} 24 0 10 Z`, lin: [[0, '#f2efe9'], [1, '#e2dfd8']], a, xf });
  }
  out.push({ k: 'rect', x: 0, y: 0, w: W, h: H, r: 3, lin: [[0, '#f4f2ee'], [1, '#e4e1da']], a, xf });
  out.push({ k: 'path', d: `M${half} ${tipY} L0 ${H - 4}`, stroke: '#dedbd3', sw: 1, a: a * 0.85, xf });
  out.push({ k: 'path', d: `M${half} ${tipY} L${W} ${H - 4}`, stroke: '#dedbd3', sw: 1, a: a * 0.85, xf });
  if (flapAngle <= 90) {
    out.push({ k: 'path', d: frontFlap, lin: [[0, '#faf8f4'], [1, '#f1eee7']], a, xf });
    out.push({ k: 'path', d: `M0 0 H${W}`, stroke: '#ffffff', sw: 1, a: a * 0.95, xf });
    out.push({ k: 'path', d: flapEdge, stroke: 'rgba(88,74,52,0.10)', sw: 6, a, xf });
    out.push({ k: 'path', d: flapEdge, stroke: '#d6d2c9', sw: 1.2, a, xf });
  }
  out.push({ k: 'rect', x: 0, y: 0, w: W, h: H, r: 3, stroke: 'rgba(0,0,0,0.07)', sw: 1, a, xf });
  return out;
}

/** a partial ring, for the spinner the button shows while a request runs */
function arcPath(cx: number, cy: number, r: number, from: number, sweep: number): string {
  const steps = 24;
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((from + (sweep * i) / steps) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join(' L')}`;
}

/** the pinking-shear outline of the letter, in its own local box */
function pinked(width: number, offset = 0): string {
  const step = 2;
  const depth = 1.6;
  const pts: string[] = [];
  for (let i = 0; i * step <= width; i++) pts.push(`${offset + i * step} ${i % 2 ? 0 : depth}`);
  for (let i = 1; depth + i * step < WL_LETTER_H; i++) pts.push(`${offset + width - (i % 2 ? 0 : depth)} ${depth + i * step}`);
  pts.push(`${offset + width} ${WL_LETTER_H}`, `${offset} ${WL_LETTER_H}`);
  for (let i = Math.floor((WL_LETTER_H - depth) / step); i >= 1; i--) pts.push(`${offset + (i % 2 ? 0 : depth)} ${depth + i * step}`);
  return `M${pts.join(' L')} Z`;
}

export function wlScene(s: WlSim): WlMark[] {
  const marks: WlMark[] = [];
  const success = s.phase === 'success';
  const pending = s.phase === 'pending';
  const error = s.phase === 'error';
  const t = s.t;
  const tone = error ? WL_RED : s.valid ? WL_GREEN : null;

  // ---- the envelope's lift, one step per state, as the reference stages it
  const lift = error
    ? { y: 6, rot: -4.5 }
    : pending
      ? { y: -20, rot: -1.5 }
      : s.valid
        ? { y: -14, rot: -2.5 }
        : s.focused
          ? { y: -6, rot: -3.5 }
          : { y: 0, rot: -4 };

  let envY = lift.y;
  let envRot = lift.rot;
  let shakeX = 0;
  let flapAngle = 0;
  let letterRise = 0;

  if (success) {
    const drop = seg(t, WL_DROP_AT, WL_DROP);
    envY = track(drop, [0, 0.14, 0.45, 1], [-20, -16, -34, 46]);
    envRot = track(drop, [0, 1], [-1.5, 0]);
    flapAngle = track(seg(t, WL_FLAP_AT, WL_FLAP_TIME), [0, 0.78, 1], [0, 186, 180]);
    letterRise = WL_LETTER_RISE * easeOutQuint(seg(t, WL_LETTER_AT, 0.6));
  }

  if (s.shakeAt >= 0) {
    const k = s.shakeAt / WL_SHAKE;
    const i = Math.min(4, Math.floor(k * 5));
    shakeX = [0, -7, 6, -4, 2][i] * (1 - k * 0.5);
  }

  const envLeft = (WL_W - WL_ENV_W) / 2;
  const xf: WlXf = { rot: envRot, cx: WL_ENV_W / 2, cy: WL_ENV_H / 2, dx: envLeft, dy: WL_ENV_TOP + envY };

  // ---- the warm glow the envelope sits in
  const glowA = success ? 0 : s.valid ? 1 : s.focused ? 0.8 : 0.55;
  marks.push({ k: 'glow', x: envCx, y: WL_FIELD_TOP, rx: 200, ry: 40, color: 'rgba(255,176,96,0.30)', a: glowA });

  // ---- the ground shadow, which only appears once the letter is out
  if (success) {
    const g = easeOutQuint(seg(t, WL_LETTER_AT + 0.6, 0.6));
    if (g > 0) marks.push({ k: 'glow', x: envCx, y: 262, rx: 125 * lerp(0.6, 1, g), ry: 12, color: 'rgba(0,0,0,0.30)', a: g });
  }

  // ---- the envelope, then the letter above it once the flap is clear
  const letterVisible = success && t >= WL_LETTER_AT;
  marks.push(...envelopeBack(1, xf, flapAngle));

  if (letterVisible) {
    const cardX = WL_LETTER_INSET;
    const cardW = WL_ENV_W - WL_LETTER_INSET * 2;
    const cardXf: WlXf = { rot: envRot, cx: WL_ENV_W / 2, cy: WL_ENV_H / 2, dx: envLeft, dy: WL_ENV_TOP + envY - letterRise };
    marks.push({ k: 'rect', x: cardX, y: 0, w: cardW, h: WL_LETTER_H, r: 2, fill: '#fdfcfa', shadow: { dy: 6, blur: 10, color: 'rgba(0,0,0,0.22)' }, xf: cardXf });
    marks.push({ k: 'path', d: pinked(cardW, WL_LETTER_INSET), fill: '#fdfcfa', xf: cardXf });

    const emailA = seg(t, WL_TITLE_AT, 0.4);
    if (emailA > 0) {
      marks.push({ k: 'text', x: WL_ENV_W / 2, y: 22, s: s.sent, size: 10, color: '#a3a3a3', align: 'center', mono: true, a: emailA, xf: cardXf });
      const ruleA = easeOutQuint(seg(t, WL_TITLE_AT + 0.04, 0.5));
      if (ruleA > 0) {
        const w = 32 * ruleA;
        marks.push({ k: 'rect', x: WL_ENV_W / 2 - w / 2, y: 34, w, h: 1, r: 0, fill: '#d4d4d8', a: 1, xf: cardXf });
      }
    }
    const titleA = seg(t, WL_TITLE_AT + 0.06, 0.4);
    if (titleA > 0) {
      marks.push({ k: 'text', x: WL_ENV_W / 2, y: 58, s: 'You joined the waitlist.', size: 15, color: '#171717', align: 'center', weight: 'medium', a: titleA, xf: cardXf });
    }
  }

  marks.push(...envelopeFront(1, xf, flapAngle));

  // ---- the caption under the envelope
  const capA = success ? seg(t, WL_CAPTION_AT, 0.45) : 0;
  if (capA > 0) {
    marks.push({ k: 'text', x: envCx, y: 292, s: 'We will let you know when it is your turn.', size: 13, color: '#71717a', align: 'center', a: capA });
  }

  // ---- the field, which leaves once the address is taken
  const fieldOut = success ? easeOutQuint(seg(t, WL_FIELD_DELAY, WL_FIELD_OUT)) : 0;
  const fieldA = 1 - fieldOut;
  if (fieldA > 0.01) {
    const fx = shakeX;
    const fy = fieldOut * 8;
    const scale = 1 - fieldOut * 0.02;
    const fw = WL_W * scale;
    const fh = WL_FIELD_H * scale;
    const left = (WL_W - fw) / 2 + fx;
    const top = WL_FIELD_TOP + fy + (WL_FIELD_H - fh) / 2;

    // the metal rim: a slow conic sheen, tinted green or red when the address answers
    if (tone) marks.push({ k: 'glow', x: WL_W / 2, y: top + fh / 2, rx: 240, ry: 40, color: tone === WL_RED ? 'rgba(255,59,48,0.22)' : 'rgba(52,199,89,0.22)', a: fieldA });

    const stops: WlStop[] = tone
      ? [[0, tone], [0.3, '#ffffff'], [0.55, tone], [0.8, tone], [1, tone]]
      : [[0, '#ffffff'], [0.2, '#a1a1aa'], [0.42, '#ffffff'], [0.6, '#d4d4d8'], [1, '#ffffff']];
    marks.push({ k: 'rect', x: left, y: top, w: fw, h: fh, r: 10, sweep: { angle: s.sheen, stops }, shadow: { dy: 14, blur: 26, color: 'rgba(0,0,0,0.22)' }, a: fieldA });
    if (tone) marks.push({ k: 'rect', x: left + 0.5, y: top + 0.5, w: fw - 1, h: fh - 1, r: 9.5, stroke: tone, sw: 1.2, a: fieldA * 0.9 });

    // the field itself, one hairline inside the rim
    marks.push({ k: 'rect', x: left + 1, y: top + 1, w: fw - 2, h: fh - 2, r: 9, lin: [[0, '#ffffff'], [1, '#f6f6f7']], a: fieldA });

    // the button, inside the field on the right
    const bw = 120;
    const bh = WL_BUTTON_H;
    const bx = left + fw - bw - 8;
    const by = top + (fh - bh) / 2;
    const ready = s.valid && !pending;
    marks.push({ k: 'rect', x: bx, y: by, w: bw, h: bh, r: 6, lin: [[0, '#4b4b51'], [1, '#1c1c1f']], shadow: { dy: 2, blur: 6, color: 'rgba(0,0,0,0.28)' }, a: fieldA });
    marks.push({ k: 'text', x: bx + 14, y: by + 21, s: pending ? 'Joining…' : 'Join waitlist', size: 13, color: '#fafafa', weight: 'semibold', ls: -0.13, a: fieldA });
    if (pending) {
      // the spinner turns on the same clock as the rim's sheen
      marks.push({ k: 'path', d: arcPath(bx + bw - 19, by + 16, 6, s.sheen * 5, 270), stroke: 'rgba(250,250,250,0.9)', sw: 1.6, a: fieldA });
    }
    if (ready) {
      marks.push({ k: 'path', d: `M${bx + bw - 20} ${by + 16} h9 M${bx + bw - 15} ${by + 12.5} l3.5 3.5 -3.5 3.5`, stroke: '#fafafa', sw: 1.6, a: fieldA });
    }
  }

  return marks;
}
