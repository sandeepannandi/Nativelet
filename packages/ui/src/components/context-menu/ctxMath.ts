// Physics and scene math for the Context Menu component, shared by the web
// preview, the native Skia renderer and the node tests. Pure TypeScript: no
// DOM, no React, no Skia.
//
// Model: every moving part is a damped harmonic oscillator (a spring)
// integrated with sub-stepped semi-implicit Euler. Long-press is a linear
// hold clock; the pop, the card lift, the backdrop dim/blur and the staggered
// menu cascade are all spring-driven, so every curve has real overshoot and
// settles instead of ending on a keyframe.

export const CTX_W = 340;
export const CTX_H = 440;
export const HOLD_S = 0.45;
export const CARD = { x: 52, y: 110, w: 236, h: 150, r: 20 };
export const MENU_W = 196;
export const MENU_R = 16;
export const ITEM_H = 44;
export const ITEM_PAD = 8;
export const MENU_H = 4 * ITEM_H + 2 * ITEM_PAD;

// 24x24 stroke icons.
export const REPLY = 'M10 8V4l-7 7 7 7v-4c4 0 7 1.5 9 5-1-5-3-9-9-11Z';
export const COPY = 'M9 9h11v11H9Z M5 15H4V4h11v1';
export const PIN = 'M12 17v5 M8 3h8l-1 7 3 3H6l3-7Z';
export const TRASH = 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6';
export const ITEMS: readonly { label: string; icon: string; red: boolean }[] = [
  { label: 'Reply', icon: REPLY, red: false },
  { label: 'Copy', icon: COPY, red: false },
  { label: 'Pin', icon: PIN, red: false },
  { label: 'Delete', icon: TRASH, red: true },
];

export type CtxPhase = 'idle' | 'hold' | 'open' | 'close';

export type CtxFrame = {
  /** Backdrop blur radius in points and dim overlay opacity (0..1 of its max). */
  blur: number;
  dim: number;
  card: { cx: number; cy: number; w: number; h: number; r: number; scale: number };
  menu: { x: number; y: number; w: number; h: number; scale: number; alpha: number };
  items: { alpha: number; dy: number; flash: number }[];
  /** "Press and hold" hint opacity. */
  hint: number;
  picked: number;
  phase: CtxPhase;
};

class Spring {
  x: number;
  v = 0;
  t: number;
  private k: number;
  private c: number;
  constructor(x: number, target: number, k: number, c: number) {
    this.x = x;
    this.t = target;
    this.k = k;
    this.c = c;
  }
  to(t: number) {
    this.t = t;
  }
  snap() {
    this.x = this.t;
    this.v = 0;
  }
  step(dt: number) {
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.x - this.t) - this.c * this.v;
      this.v += a * h;
      this.x += this.v * h;
    }
  }
  get settled() {
    return Math.abs(this.x - this.t) < 0.004 && Math.abs(this.v) < 0.01;
  }
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

const ITEM_STAGGER = 0.045;
const ITEM_STAGGER_OUT = 0.024;

export class CtxSim {
  phase: CtxPhase = 'idle';
  holdT = 0;
  openT = 0;
  closeT = 0;
  picked = -1;
  private dim = new Spring(0, 0, 170, 24);
  private lift = new Spring(0, 0, 240, 21);
  private scale = new Spring(1, 1, 300, 18);
  private menu = new Spring(0, 0, 340, 24);
  private items = ITEMS.map(() => new Spring(0, 0, 430, 25));

  /** Finger went down on the card. */
  press() {
    if (this.phase === 'idle') this.phase = 'hold';
  }
  /** Finger came up before the hold completed: cancel the press. */
  release() {
    if (this.phase === 'hold') this.phase = 'idle';
  }
  /** Open immediately (keyboard access, tests). */
  forceOpen() {
    if (this.phase === 'idle' || this.phase === 'hold') {
      this.phase = 'open';
      this.openT = 0;
      this.holdT = HOLD_S;
    }
  }
  /** Tap on the backdrop: close without picking. */
  dismiss() {
    if (this.phase === 'open') {
      this.phase = 'close';
      this.closeT = 0;
    }
  }
  /** Tap a menu row: flash it, then close. */
  pick(i: number) {
    if (this.phase === 'open' && i >= 0 && i < ITEMS.length) {
      this.picked = i;
      this.phase = 'close';
      this.closeT = 0;
    }
  }

  step(dt: number, reduced = false) {
    dt = Math.min(dt, 0.05);
    if (dt <= 0) return;
    if (this.phase === 'hold') {
      this.holdT += dt;
      if (this.holdT >= HOLD_S) {
        this.holdT = HOLD_S;
        this.phase = 'open';
        this.openT = 0;
      }
    } else if (this.phase === 'idle') {
      if (this.holdT > 0) this.holdT = Math.max(0, this.holdT - dt * 3);
    } else if (this.phase === 'open') {
      this.openT += dt;
    } else if (this.phase === 'close') {
      this.closeT += dt;
    }

    const opening = this.phase === 'open';
    const closing = this.phase === 'close';
    this.dim.to(opening ? 1 : 0);
    this.lift.to(opening ? 1 : 0);
    this.scale.to(opening ? 1.035 : 1);
    this.menu.to(opening ? 1 : 0);
    const n = ITEMS.length;
    for (let i = 0; i < n; i++) {
      if (opening) this.items[i].to(this.openT - i * ITEM_STAGGER > 0 ? 1 : 0);
      else if (closing) this.items[i].to(this.closeT - (n - 1 - i) * ITEM_STAGGER_OUT > 0 ? 0 : 1);
      else this.items[i].to(0);
    }
    if (closing) {
      this.dim.to(this.closeT > 0.06 ? 0 : 1);
      this.menu.to(this.closeT > 0.02 ? 0 : 1);
    }
    if (reduced) {
      this.dim.snap();
      this.lift.snap();
      this.scale.snap();
      this.menu.snap();
      this.items.forEach(s => s.snap());
    }
    this.dim.step(dt);
    this.lift.step(dt);
    this.scale.step(dt);
    this.menu.step(dt);
    this.items.forEach(s => s.step(dt));

    if (closing && this.closeT > 0.7 && this.dim.settled && this.lift.settled && this.menu.settled) {
      this.phase = 'idle';
      this.picked = -1;
      this.holdT = 0;
    }
  }

  frame(): CtxFrame {
    const holdProg = this.phase === 'hold' ? clamp01(this.holdT / HOLD_S) : clamp01(this.holdT / HOLD_S);
    // While holding, the card squeezes down; on open the spring pops it past 1.
    const squash = this.phase === 'open' || this.phase === 'close' ? 0 : 0.055 * holdProg;
    const lift = clamp01(this.lift.x);
    const cx = CTX_W / 2;
    const cy = lerp(CARD.y + CARD.h / 2, 146, this.lift.x);
    const scale = this.scale.x - squash;
    const cardBottom = cy + (CARD.h * scale) / 2;
    const menuScale = 0.72 + 0.28 * this.menu.x;
    const items = this.items.map((s, i) => {
      const p = clamp01(s.x);
      let flash = 0;
      if (this.picked === i && this.phase === 'close') {
        flash = clamp01(this.closeT * 14) * (this.closeT < 0.18 ? 1 : clamp01(1 - (this.closeT - 0.18) * 5));
      }
      return { alpha: p, dy: (1 - p) * 12, flash };
    });
    return {
      blur: 14 * clamp01(this.dim.x),
      dim: 0.42 * clamp01(this.dim.x),
      card: { cx, cy, w: CARD.w, h: CARD.h, r: CARD.r, scale },
      menu: {
        x: cx - MENU_W / 2,
        y: cardBottom + 10,
        w: MENU_W,
        h: MENU_H,
        scale: menuScale,
        alpha: clamp01(this.menu.x),
      },
      items,
      hint: 1 - clamp01(this.dim.x),
      picked: this.picked,
      phase: this.phase,
    };
  }
}

/** Rest-layout hit test for the card (scene coordinates). */
export function inCard(x: number, y: number) {
  return x >= CARD.x && x <= CARD.x + CARD.w && y >= CARD.y && y <= CARD.y + CARD.h;
}

/** Hit test against the open menu. Returns the item index or -1. */
export function hitItem(f: CtxFrame, x: number, y: number) {
  if (f.phase !== 'open') return -1;
  const m = f.menu;
  if (x < m.x || x > m.x + m.w) return -1;
  for (let i = 0; i < ITEMS.length; i++) {
    const y0 = m.y + ITEM_PAD + i * ITEM_H;
    if (y >= y0 && y <= y0 + ITEM_H) return i;
  }
  return -1;
}
