/* Waitlist Envelope: the state, the timings and the scene, with no Skia and no
 * React in it.
 *
 * An email field with an envelope tucked behind it. The envelope peeks out when
 * the field takes focus, its rim turns green the moment the address is a real
 * one, it shakes and ducks away when the address is wrong, and on submit the
 * address slides down into it, the flap swings shut, and a card addressed to
 * that person slides out.
 *
 * Every moving part is a function of one clock, so the phone and the web
 * preview cannot be at different points of the same gesture, and the states are
 * a plain machine that a test can walk through.
 */

export const WL_W = 320;
export const WL_H = 360;

/** How long each part of the submit takes, in seconds. */
export const WL_SLIDE_IN = 0.42;
export const WL_FLAP = 0.34;
export const WL_CARD = 0.62;
export const WL_OPENED_AT = WL_SLIDE_IN + WL_FLAP + WL_CARD;

/** The envelope peeks this far out of the field at rest and when focused. */
export const WL_PEEK_IDLE = 30;
export const WL_PEEK_FOCUS = 74;

export type WlPhase = 'idle' | 'focused' | 'submitting' | 'opened';

export type WlError = 'empty' | 'format' | null;

export type WlSim = {
  text: string;
  phase: WlPhase;
  /** Seconds since the field took focus, used for the caret. */
  t: number;
  /** Seconds since submit, or -1. */
  since: number;
  /** 0 at rest, 1 fully peeked. */
  peek: number;
  /** 0 grey rim, 1 green rim. */
  rim: number;
  /** Shake amplitude in points, decays to zero. */
  shake: number;
  shakeT: number;
  error: WlError;
  valid: boolean;
  /** 0 the address is in the field, 1 it is inside the envelope. */
  slide: number;
  /** 0 the flap is open, 1 it is shut. */
  flap: number;
  /** 0 the card is hidden, 1 it is out. */
  card: number;
  /** The address the card is addressed to. */
  sent: string;
};

export function wlCreate(): WlSim {
  return {
    text: '',
    phase: 'idle',
    t: 0,
    since: -1,
    peek: 0,
    rim: 0,
    shake: 0,
    shakeT: 0,
    error: null,
    valid: false,
    slide: 0,
    flap: 0,
    card: 0,
    sent: '',
  };
}

/** A real address check: one @, something either side, a dot in the domain,
 *  a two-letter-or-longer last label, no spaces, no leading or trailing dots,
 *  and the length limits an email actually has. */
export function wlValid(raw: string) {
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
  if (labels.length < 2) return false;
  const tld = labels[labels.length - 1];
  if (tld.length < 2) return false;
  if (!/^[A-Za-z0-9.-]+$/.test(domain)) return false;
  if (!/^[A-Za-z0-9._%+-]+$/.test(local)) return false;
  return true;
}

/** The name the card is addressed to: the part of the address before the @,
 *  with dots and underscores turned into spaces and each word capitalised. */
export function wlName(raw: string) {
  const local = raw.trim().split('@')[0] || '';
  const words = local.split(/[._\-+]+/).filter(Boolean);
  if (!words.length) return 'there';
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

export function wlFocus(s: WlSim) {
  if (s.phase === 'opened' || s.phase === 'submitting') return;
  s.phase = 'focused';
  s.error = null;
  s.shake = 0;
}

export function wlBlur(s: WlSim) {
  if (s.phase === 'focused') s.phase = 'idle';
}

export function wlType(s: WlSim, text: string) {
  if (s.phase === 'submitting' || s.phase === 'opened') return;
  s.text = text;
  s.valid = wlValid(text);
  if (s.error === 'format' && s.valid) s.error = null;
  s.shake = 0;
}

/** Submit. An empty or wrong address shakes the envelope and does not send. */
export function wlSubmit(s: WlSim) {
  if (s.phase === 'submitting' || s.phase === 'opened') return false;
  if (!s.text.trim()) {
    s.error = 'empty';
    s.shake = 9;
    s.shakeT = 0;
    return false;
  }
  if (!wlValid(s.text)) {
    s.error = 'format';
    s.shake = 9;
    s.shakeT = 0;
    return false;
  }
  s.error = null;
  s.phase = 'submitting';
  s.since = 0;
  s.sent = s.text.trim();
  s.slide = 0;
  s.flap = 0;
  s.card = 0;
  return true;
}

/** Start over, back to an empty field. */
export function wlReset(s: WlSim) {
  const fresh = wlCreate();
  Object.assign(s, fresh);
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** One step of the clock. Everything else follows from `since`. */
export function wlStep(s: WlSim, dt: number) {
  const step = Math.min(0.05, Math.max(0, dt));
  s.t += step;

  // the envelope rises on focus and ducks back when it loses it
  const want = s.phase === 'focused' || s.phase === 'submitting' || s.phase === 'opened' ? 1 : 0;
  s.peek += (want - s.peek) * Math.min(1, step * 12);

  // the rim turns green as the address becomes real
  const wantRim = s.valid && s.phase !== 'opened' ? 1 : 0;
  s.rim += (wantRim - s.rim) * Math.min(1, step * 9);

  // a wrong address shakes, and the shake dies away
  if (s.shake > 0.05) {
    s.shakeT += step;
    s.shake *= Math.max(0, 1 - step * 3.4);
  } else {
    s.shake = 0;
  }

  if (s.since >= 0) {
    s.since += step;
    s.slide = ease(clamp01(s.since / WL_SLIDE_IN));
    s.flap = ease(clamp01((s.since - WL_SLIDE_IN) / WL_FLAP));
    s.card = ease(clamp01((s.since - WL_SLIDE_IN - WL_FLAP) / WL_CARD));
    if (s.since >= WL_OPENED_AT) s.phase = 'opened';
  }
}

/** The horizontal wobble the envelope takes when the address is wrong. */
export const wlWobble = (s: WlSim) => (s.shake > 0 ? Math.sin(s.shakeT * 46) * s.shake : 0);

/** The caret's on and off, so the field looks alive while typing. */
export const wlCaretOn = (s: WlSim) => s.phase === 'focused' && Math.floor(s.t * 1.9) % 2 === 0;

export type WlMark =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r: number; fill: string; stroke?: string; sw?: number }
  | { k: 'path'; d: string; fill: string; stroke?: string; sw?: number }
  | { k: 'text'; x: number; y: number; s: string; size: number; color: string; weight?: string; family?: string; align?: 'left' | 'center' | 'right' }
  | { k: 'circle'; x: number; y: number; r: number; fill: string };

const INK = '#1b1a17';
const MUTED = '#8a8579';
const GREEN = '#3f8f5a';
const RED = '#b4462f';
const PAPER = '#f4f1e8';
const ENVELOPE = '#e6ddc8';
const ENVELOPE_DARK = '#d5c9ae';
const CARD = '#fbf8f0';

/** The whole component as marks. One function, so both renderers agree. */
export function wlScene(s: WlSim): WlMark[] {
  const m: WlMark[] = [];
  const cx = WL_W / 2;
  const fieldX = 24;
  const fieldW = WL_W - 48;
  const fieldY = 198;
  const fieldH = 52;
  const peek = WL_PEEK_IDLE + (WL_PEEK_FOCUS - WL_PEEK_IDLE) * s.peek;
  const wob = wlWobble(s);

  // the card that slides out, behind everything
  if (s.card > 0.001) {
    const cardH = 108;
    const y = fieldY - peek - cardH * s.card + 6;
    m.push({ k: 'rect', x: fieldX + 14, y: y + 7, w: fieldW - 28, h: cardH, r: 12, fill: 'rgba(26,22,16,0.10)' });
    m.push({ k: 'rect', x: fieldX + 14, y, w: fieldW - 28, h: cardH, r: 12, fill: CARD, stroke: ENVELOPE_DARK, sw: 1 });
    m.push({ k: 'text', x: fieldX + 34, y: y + 30, s: `To ${wlName(s.sent)}`, size: 13, color: MUTED, weight: '600' });
    m.push({ k: 'text', x: fieldX + 34, y: y + 52, s: s.sent, size: 15, color: INK, weight: '600' });
    m.push({ k: 'text', x: fieldX + 34, y: y + 76, s: 'You are on the list.', size: 13, color: GREEN, weight: '600' });
  }

  // the envelope, tucked behind the field and peeking over its top edge
  const envW = 132;
  const envH = 76;
  const envX = cx - envW / 2 + wob;
  const envY = fieldY - peek;
  const rimCol = s.rim > 0.5 ? GREEN : ENVELOPE_DARK;
  m.push({ k: 'rect', x: envX + 2, y: envY + 5, w: envW, h: envH, r: 9, fill: 'rgba(26,22,16,0.10)' });
  m.push({ k: 'rect', x: envX, y: envY, w: envW, h: envH, r: 9, fill: ENVELOPE });
  const bottomY = envY + envH;
  m.push({ k: 'path', d: `M ${envX + 1} ${envY + 1} L ${cx + wob} ${bottomY - 22} L ${envX + envW - 1} ${envY + 1}`, fill: 'transparent', stroke: ENVELOPE_DARK, sw: 1.2 });
  const flapTip = envY - 34 + s.flap * 58;
  m.push({
    k: 'path',
    d: `M ${envX + 3} ${envY + 2} L ${cx + wob} ${flapTip} L ${envX + envW - 3} ${envY + 2} Z`,
    fill: s.flap > 0.5 ? '#e0d5bb' : '#f1e9d8',
    stroke: rimCol,
    sw: 1.4,
  });
  m.push({ k: 'rect', x: envX, y: envY, w: envW, h: envH, r: 9, fill: 'transparent', stroke: rimCol, sw: 1.4 + s.rim * 0.9 });

  // the address sliding down into the envelope
  if (s.slide > 0 && s.slide < 1) {
    const y = fieldY + 32 + s.slide * (envY + envH - fieldY - 20);
    m.push({ k: 'text', x: cx, y, s: s.sent, size: 14 - s.slide * 6, color: INK, weight: '600', align: 'center' });
  }

  // the field
  const rimColour = s.error ? RED : s.phase === 'focused' ? INK : '#cdc6b6';
  m.push({ k: 'rect', x: fieldX, y: fieldY, w: fieldW, h: fieldH, r: 16, fill: '#fffdf8', stroke: rimColour, sw: s.phase === 'focused' || s.error ? 1.8 : 1.2 });
  // The address itself is not drawn here: a real text field sits over this
  // rectangle and owns the text, the caret, the selection and the keyboard, so
  // the component is a field you can actually type into rather than a picture
  // of one. Only the placeholder is drawn, and only while the field is empty.
  if (!s.text) {
    m.push({ k: 'text', x: fieldX + 18, y: fieldY + 32, s: 'you@example.com', size: 15, color: MUTED, weight: '400' });
  }

  // the button
  const btnY = fieldY + fieldH + 20;
  const label2 = s.phase === 'submitting' ? 'Adding you' : s.phase === 'opened' ? 'You are in' : 'Join the waitlist';
  m.push({ k: 'rect', x: fieldX, y: btnY, w: fieldW, h: 46, r: 23, fill: s.phase === 'opened' ? GREEN : INK });
  m.push({ k: 'text', x: cx, y: btnY + 29, s: label2, size: 15, color: '#fbf8f0', weight: '600', align: 'center' });

  // the message under the field
  const note = s.phase === 'opened' ? '' : s.error === 'empty' ? 'Type an address first.' : s.error === 'format' ? 'That does not look like an email address.' : s.valid ? 'Looks right.' : '';
  if (note) {
    m.push({ k: 'text', x: cx, y: btnY + 74, s: note, size: 12, color: s.error ? RED : GREEN, weight: '600', align: 'center' });
  }
  return m;
}

export function wlDescribe(s: WlSim) {
  if (s.phase === 'opened') return `Waitlist Envelope: opened. A card addressed to ${wlName(s.sent)} has come out of the envelope for ${s.sent}.`;
  if (s.phase === 'submitting') return `Waitlist Envelope: sending ${s.sent}. The address is sliding into the envelope and the flap is swinging shut.`;
  if (s.error === 'empty') return 'Waitlist Envelope: the field is empty, so the envelope shook and stayed where it was.';
  if (s.error === 'format') return `Waitlist Envelope: ${s.text} is not a valid address, so the envelope shook and ducked away.`;
  if (s.phase === 'focused') return s.valid ? `Waitlist Envelope: typing ${s.text}. The address is valid and the envelope rim has turned green.` : `Waitlist Envelope: typing ${s.text || 'nothing yet'}. The envelope has peeked out of the field.`;
  return s.valid ? `Waitlist Envelope: ${s.text} is ready to send.` : 'Waitlist Envelope: an email field with an envelope tucked behind it. Tap the field to start.';
}
