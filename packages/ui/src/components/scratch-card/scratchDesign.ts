/* Scratch Card: the card artwork and the marks that move, as data.
 *
 * Both renderers draw this list: the Skia component with drawRRect, drawPath,
 * drawText and an image, and the web preview with the Canvas2D calls of the
 * same names. The foil itself is the one thing that is not a mark - it is a
 * texture, built here by scFoilTexture so both sides get the same grain.
 */

import {
  SC_CARD,
  SC_CODE_LS,
  SC_CODE_SIZE,
  SC_CODE_Y,
  SC_COPY,
  SC_FOIL,
  SC_FOOT_Y,
  SC_CRUMB_STRIDE,
  SC_HINT_Y,
  SC_LIFT_TIME,
  SC_SHEEN_TIME,
  scGrain,
  scHash,
  scProgress,
  scValueNoise,
  type ScState,
} from './scratchMath';

export const SC_STAGE = '#f3f0e9';
const INK = '#2c3138';
const MUTED = '#7d848d';
const FAINT = '#8d949c';
const HINT = '#8a8579';

export type ScStop = [number, string];

export type ScItem =
  | { k: 'shadow'; x: number; y: number; w: number; h: number; r: number; dy: number; blur: number; color: string }
  | { k: 'vgrad'; x: number; y: number; w: number; h: number; r: number; stops: ScStop[]; alpha?: number; rot?: { cx: number; cy: number; deg: number } }
  | { k: 'hgrad'; x: number; y: number; w: number; h: number; r: number; stops: ScStop[]; alpha?: number; rot?: { cx: number; cy: number; deg: number } }
  | { k: 'rect'; x: number; y: number; w: number; h: number; r: number; fill?: string; stroke?: string; sw?: number; alpha?: number }
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width: number; alpha?: number }
  | { k: 'text'; x: number; y: number; s: string; size: number; color: string; weight?: 'normal' | 'medium' | 'bold'; ls?: number; align?: 'left' | 'center' | 'right'; alpha?: number; clipX?: number; mono?: boolean }
  | { k: 'crumb'; x: number; y: number; size: number; rot: number; alpha: number }
  /** Where the foil strip goes: the renderers cut it with the mask and draw it
   *  here, over the code and under the crumbs. */
  | { k: 'foil' };

/** The foil texture, built once per scale: grain, a wrinkle field, brushed
 *  streaks and the specular that catches on the wrinkles. RGBA, unpremultiplied. */
export function scFoilTexture(scale = 2): { width: number; height: number; data: Uint8Array } {
  const width = Math.round(SC_FOIL.w * scale);
  const height = Math.round(SC_FOIL.h * scale);
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // three scales: the fine grain of rolled foil, long brushed streaks, and
      // a slow wrinkle field whose gradient is what catches the light
      const grain = scHash(x, y, 3);
      const streak = scValueNoise(x * 0.07, y * 3.2, 1, 23);
      const wrinkle = scValueNoise(x, y, 3.2 * scale, 31);
      const wl = scValueNoise(x - 2 * scale, y, 3.2 * scale, 31);
      const wt = scValueNoise(x, y - 2 * scale, 3.2 * scale, 31);
      const nx = wrinkle - wl;
      const ny = wrinkle - wt;
      const lit = Math.max(0, -(nx * 0.7 + ny * 0.7) * 5);
      let v = 0.79 + 0.07 * (grain - 0.5) + 0.08 * (streak - 0.5) + 0.03 * (wrinkle - 0.5) + lit * 0.07;
      // the strip is a touch darker at its rim, so a tear reads
      const edge = Math.min(x, y, width - 1 - x, height - 1 - y) / scale;
      if (edge < 1.5) v *= 0.93 + 0.05 * edge;
      const i = (y * width + x) * 4;
      data[i] = Math.max(0, Math.min(255, v * 244));
      data[i + 1] = Math.max(0, Math.min(255, v * 248 + 2));
      data[i + 2] = Math.max(0, Math.min(255, v * 254 + 4));
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

/** The code, drawn twice by each renderer: a light line one point down and the
 *  dark one on top, which is what makes it look pressed into the metal. */
export function scCodeLayout(state: ScState) {
  return {
    s: state.code,
    x: SC_FOIL.x + SC_FOIL.w / 2,
    y: SC_CODE_Y,
    size: SC_CODE_SIZE,
    ls: SC_CODE_LS,
  };
}

/** The brushed lines of the card face, deterministic. */
function brushedLines(): ScItem[] {
  const out: ScItem[] = [];
  for (let i = 0; i < 54; i++) {
    const y = SC_CARD.y + 6 + scHash(i, 1, 5) * (SC_CARD.h - 12);
    const x0 = SC_CARD.x + 4 + scHash(i, 2, 5) * 40;
    const x1 = SC_CARD.x + SC_CARD.w - 4 - scHash(i, 3, 5) * 60;
    const light = scHash(i, 4, 5) > 0.42;
    out.push({
      k: 'line',
      x1: x0,
      y1: y,
      x2: x1,
      y2: y,
      color: light ? '#ffffff' : '#a9b0b8',
      width: 0.5 + scHash(i, 6, 5) * 0.9,
      alpha: light ? 0.16 + scHash(i, 7, 5) * 0.18 : 0.08 + scHash(i, 8, 5) * 0.12,
    });
  }
  return out;
}

const BRUSHED = brushedLines();

/** The middle of the card, where the hint and the footer are centred. */
const SC_W_HALF = SC_CARD.x + SC_CARD.w / 2;

/** Everything the two renderers draw, in order. The foil is drawn by the
 *  renderers between the code and the crumbs, from the mask. */
export function scDesign(state: ScState): ScItem[] {
  const items: ScItem[] = [];
  const revealed = state.phase === 'revealed';
  const lifting = state.phase === 'lifting';
  const code = scCodeLayout(state);

  // the card, on a lit stage
  items.push({ k: 'shadow', x: SC_CARD.x, y: SC_CARD.y, w: SC_CARD.w, h: SC_CARD.h, r: SC_CARD.r, dy: 12, blur: 22, color: 'rgba(38,34,26,0.20)' });
  items.push({
    k: 'vgrad',
    x: SC_CARD.x,
    y: SC_CARD.y,
    w: SC_CARD.w,
    h: SC_CARD.h,
    r: SC_CARD.r,
    stops: [
      [0, '#f6f8fa'],
      [0.34, '#e7eaee'],
      [0.72, '#d4d9df'],
      [1, '#bfc5cd'],
    ],
  });
  // a soft light from above, and the brushed grain of the metal
  items.push({
    k: 'vgrad',
    x: SC_CARD.x,
    y: SC_CARD.y,
    w: SC_CARD.w,
    h: SC_CARD.h,
    r: SC_CARD.r,
    stops: [
      [0, 'rgba(255,255,255,0.62)'],
      [0.38, 'rgba(255,255,255,0.10)'],
      [1, 'rgba(255,255,255,0)'],
    ],
  });
  for (const line of BRUSHED) items.push(line);

  // the wordmark, the value, the edges
  items.push({ k: 'text', x: SC_CARD.x + 20, y: SC_CARD.y + 28, s: 'NATIVE', size: 11, color: INK, weight: 'bold', ls: 3.4 });
  items.push({ k: 'text', x: SC_CARD.x + 20, y: SC_CARD.y + 41, s: 'GIFT CARD', size: 7.5, color: MUTED, weight: 'medium', ls: 2.2 });
  items.push({ k: 'text', x: SC_CARD.x + SC_CARD.w - 16, y: SC_CARD.y + 30, s: '$25', size: 18, color: INK, weight: 'bold', align: 'right', ls: 0.4 });
  items.push({ k: 'rect', x: SC_CARD.x + 0.5, y: SC_CARD.y + 0.5, w: SC_CARD.w - 1, h: SC_CARD.h - 1, r: SC_CARD.r, stroke: 'rgba(255,255,255,0.85)', sw: 1 });
  items.push({ k: 'rect', x: SC_CARD.x, y: SC_CARD.y, w: SC_CARD.w, h: SC_CARD.h, r: SC_CARD.r, stroke: 'rgba(122,128,136,0.38)', sw: 1 });

  // the recess the code sits in
  items.push({ k: 'rect', x: SC_FOIL.x, y: SC_FOIL.y, w: SC_FOIL.w, h: SC_FOIL.h, r: SC_FOIL.r, fill: '#dfe4e9' });
  items.push({
    k: 'vgrad',
    x: SC_FOIL.x,
    y: SC_FOIL.y,
    w: SC_FOIL.w,
    h: SC_FOIL.h,
    r: SC_FOIL.r,
    stops: [
      [0, 'rgba(96,104,114,0.22)'],
      [0.16, 'rgba(96,104,114,0.04)'],
      [1, 'rgba(255,255,255,0.30)'],
    ],
  });
  items.push({ k: 'rect', x: SC_FOIL.x, y: SC_FOIL.y, w: SC_FOIL.w, h: SC_FOIL.h, r: SC_FOIL.r, stroke: 'rgba(104,111,120,0.30)', sw: 1 });

  // the code: under the foil, and simply there once the foil is off it
  items.push({ k: 'text', x: code.x, y: code.y + 1, s: code.s, size: code.size, color: 'rgba(255,255,255,0.75)', weight: 'bold', ls: code.ls, align: 'center', mono: true });
  items.push({ k: 'text', x: code.x, y: code.y, s: code.s, size: code.size, color: '#3a4149', weight: 'bold', ls: code.ls, align: 'center', mono: true });

  // the foil strip itself, cut by the mask, between the code and the crumbs
  items.push({ k: 'foil' });

  // the copy pill, in as the code comes out
  if (revealed) {
    const copied = state.copyT > 0;
    const label = copied ? 'Copied' : 'Copy code';
    items.push({ k: 'shadow', x: SC_COPY.x, y: SC_COPY.y, w: SC_COPY.w, h: SC_COPY.h, r: SC_COPY.r, dy: 3, blur: 8, color: 'rgba(38,34,26,0.22)' });
    items.push({ k: 'rect', x: SC_COPY.x, y: SC_COPY.y, w: SC_COPY.w, h: SC_COPY.h, r: SC_COPY.r, fill: copied ? '#3f7f57' : INK });
    items.push({
      k: 'text',
      x: SC_COPY.x + SC_COPY.w / 2 + (copied ? 6 : 0),
      y: SC_COPY.y + 16,
      s: label,
      size: 10.5,
      color: '#f8f9fa',
      weight: 'bold',
      ls: 0.7,
      align: 'center',
    });
    if (copied) {
      const cx = SC_COPY.x + SC_COPY.w / 2 - 22;
      const cy = SC_COPY.y + SC_COPY.h / 2;
      items.push({ k: 'line', x1: cx - 3, y1: cy, x2: cx - 0.5, y2: cy + 3, color: '#f8f9fa', width: 1.6 });
      items.push({ k: 'line', x1: cx - 0.5, y1: cy + 3, x2: cx + 4, y2: cy - 3.5, color: '#f8f9fa', width: 1.6 });
    }
  }

  items.push({
    k: 'text',
    x: SC_CARD.x + SC_CARD.w / 2,
    y: SC_FOOT_Y,
    s: 'ONE CARD · ONE CODE · NATIVELET',
    size: 7,
    color: FAINT,
    weight: 'medium',
    ls: 1.3,
    align: 'center',
    alpha: 0.9,
  });

  // the peeling edge, while the rest of the strip comes away
  if (lifting) {
    const k = Math.min(1, state.liftT / SC_LIFT_TIME);
    const x = state.frontX;
    items.push({
      k: 'hgrad',
      x: x - 9,
      y: SC_FOIL.y - 1,
      w: 18,
      h: SC_FOIL.h + 2,
      r: 2,
      stops: [
        [0, 'rgba(255,255,255,0)'],
        [0.45, 'rgba(255,255,255,0.72)'],
        [0.62, 'rgba(255,255,255,0.20)'],
        [1, 'rgba(60,58,52,0.22)'],
      ],
      alpha: 0.9 * (1 - k * 0.35),
    });
    items.push({ k: 'line', x1: x + 3, y1: SC_FOIL.y + 2, x2: x + 3, y2: SC_FOIL.y + SC_FOIL.h - 2, color: 'rgba(52,50,46,0.30)', width: 1 });
  }

  // the sheen that crosses the card once, when the code is out
  if (state.sheenT >= 0) {
    const k = Math.min(1, state.sheenT / SC_SHEEN_TIME);
    const x = SC_CARD.x - 60 + (SC_CARD.w + 140) * k;
    items.push({
      k: 'hgrad',
      x: x - 34,
      y: SC_CARD.y,
      w: 68,
      h: SC_CARD.h,
      r: 0,
      stops: [
        [0, 'rgba(255,255,255,0)'],
        [0.5, `rgba(255,255,255,${(0.30 * Math.sin(Math.PI * k)).toFixed(3)})`],
        [1, 'rgba(255,255,255,0)'],
      ],
      rot: { cx: SC_CARD.x + SC_CARD.w / 2, cy: SC_CARD.y + SC_CARD.h / 2, deg: 12 },
    });
  }

  // the crumbs, over everything, because they sit on top of the card
  for (let s = 0; s < state.crumbCount; s++) {
    const i = s * SC_CRUMB_STRIDE;
    items.push({
      k: 'crumb',
      x: state.crumbs[i],
      y: state.crumbs[i + 1],
      size: state.crumbs[i + 6],
      rot: state.crumbs[i + 4],
      alpha: 1,
    });
  }

  // the hint, until the first rub
  if (state.hint > 0.01) {
    items.push({
      k: 'text',
      x: SC_W_HALF,
      y: SC_HINT_Y,
      s: state.phase === 'covered' ? 'Rub the foil to reveal the code' : 'Keep rubbing',
      size: 11,
      color: HINT,
      weight: 'medium',
      align: 'center',
      alpha: state.hint,
    });
  }

  return items;
}

/** A rough progress figure for a readout, 0 to 100. */
export function scPercent(state: ScState): number {
  return Math.round(scProgress(state) * 100);
}

/** One crumb's colour, so the renderers agree: foil flakes are cool silver on
 *  their lit face and darker underneath. */
export function crumbShade(seedCell: number): { top: string; body: string } {
  const g = scGrain(seedCell % 97, (seedCell >> 3) % 41);
  const v = 196 + Math.round(g * 52);
  return { top: `rgb(${v},${v + 3},${v + 7})`, body: `rgb(${v - 52},${v - 48},${v - 42})` };
}
