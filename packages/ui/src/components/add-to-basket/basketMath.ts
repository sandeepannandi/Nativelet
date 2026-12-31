/**
 * Add to Basket - the model, the inputs and the scene.
 *
 * A shop list with a basket bar under it. Press Add and the row's thumbnail
 * lifts out, is thrown along a cubic Bezier into the basket, spins down to a
 * third of its size and drops behind the rim; the basket takes the weight,
 * squashes and rings back, and the count and the total tick over.
 *
 * Nothing is a tween between two poses:
 *  - the arc is solved from the row's own position and the basket's mouth on
 *    every frame, so a flight keeps its course while the list scrolls under it;
 *  - the basket is a damped spring that takes one impulse per catch, so two
 *    catches in quick succession stack instead of restarting;
 *  - the list is a real scroller with momentum, rubber-band ends and a spring
 *    back, not a clamped offset.
 *
 * Flights live in stage coordinates. That is the whole reason the list can be
 * scrolled mid-flight: the row moves, the item in the air does not.
 */


/* ------------------------------------------------------- the product line */

export type BaProduct = {
  id: string;
  name: string;
  price: string;
  /** The photograph, keyed by file name; each renderer resolves it to an asset. */
  photo: string;
};

export const BA_PRODUCTS: BaProduct[] = [
  { id: 'mug', name: 'Stoneware Mug', price: '\u20b9680', photo: 'mug' },
  { id: 'throw', name: 'Wool Throw', price: '\u20b92,400', photo: 'throw' },
  { id: 'candle', name: 'Scented Candle', price: '\u20b91,150', photo: 'candle' },
  { id: 'notebook', name: 'Cedar Notebook', price: '\u20b9420', photo: 'notebook' },
  { id: 'glass', name: 'Glass Tumbler', price: '\u20b9890', photo: 'glass' },
  { id: 'tote', name: 'Linen Tote', price: '\u20b9950', photo: 'tote' },
  { id: 'planter', name: 'Ceramic Planter', price: '\u20b91,320', photo: 'planter' },
  { id: 'soap', name: 'Cedar Soap', price: '\u20b9260', photo: 'soap' },
];

export const BA_INK = '#22211d';
export const BA_MUTED = '#8a8375';
export const BA_HAIR = '#ece7db';
export const BA_PAPER = '#fffdf9';
export const BA_WOOD = ['#d2a271', '#a4713f'] as const;
export const BA_RIM = '#bb8550';
export const BA_MOUTH = '#5b3a20';

export type BaGrad = {
  radial?: boolean;
  x0: number;
  y0: number;
  x1?: number;
  y1?: number;
  radius?: number;
  stops: [number, string][];
};

export type BaMark =
  | { k: 'group'; m: number[]; marks: BaMark[]; alpha?: number }
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: string | BaGrad; stroke?: string; sw?: number; alpha?: number; shadow?: BaShadow }
  | { k: 'circ'; x: number; y: number; r: number; fill?: string | BaGrad; stroke?: string; sw?: number; alpha?: number; shadow?: BaShadow }
  | { k: 'path'; d: string; fill?: string | BaGrad; stroke?: string; sw?: number; cap?: 'round' | 'butt'; alpha?: number; shadow?: BaShadow }
  | { k: 'img'; src: string; x: number; y: number; w: number; h: number; r?: number; alpha?: number }
  | { k: 'text'; text: string; x: number; y: number; size: number; weight?: 400 | 600; fill: string; align?: 'left' | 'center' | 'right'; alpha?: number };

export type BaShadow = { color: string; blur: number; dx: number; dy: number };

export function baProductAt(index: number): BaProduct {
  return BA_PRODUCTS[((index % BA_PRODUCTS.length) + BA_PRODUCTS.length) % BA_PRODUCTS.length];
}

export const BA_W = 360;
export const BA_H = 460;
export const BA_ROW_H = 76;
export const BA_PAD_TOP = 0;
export const BA_PAD_BOTTOM = 24;
export const BA_THUMB = 44;
export const BA_THUMB_X = 16;
export const BA_ADD_W = 62;
export const BA_ADD_H = 30;
export const BA_ADD_X = BA_W - 16 - BA_ADD_W;
export const BA_BAR_H = 80;
export const BA_LIST_H = BA_H - BA_BAR_H;

/** The basket: a woven half-basket sitting in the bar, mouth up. */
export const BA_BASKET = { cx: 296, rimY: 398, botY: 448, halfTop: 38, halfBot: 28 };
/** Keep the current flight target and badge placement while restoring the drawing. */
export const BA_MOUTH_AT = { x: 291.24, y: 410.16 };
export const BA_BASKET_BADGE = { x: 326, y: 386 };

export function baContentHeight() {
  return BA_PAD_TOP + BA_PRODUCTS.length * BA_ROW_H + BA_PAD_BOTTOM;
}

export function baMaxScroll() {
  return Math.max(0, baContentHeight() - BA_LIST_H);
}

export function baRowTop(index: number) {
  return BA_PAD_TOP + index * BA_ROW_H;
}

export function baAddRect(index: number) {
  return { x: BA_ADD_X, y: baRowTop(index) + (BA_ROW_H - BA_ADD_H) / 2, w: BA_ADD_W, h: BA_ADD_H };
}

export function baThumbRect(index: number) {
  return { x: BA_THUMB_X, y: baRowTop(index) + (BA_ROW_H - BA_THUMB) / 2, w: BA_THUMB, h: BA_THUMB };
}

export function baBasketRect() {
  return { x: BA_BASKET.cx - 50, y: BA_BASKET.rimY - 22, w: 100, h: 84 };
}

export type BaFlight = {
  id: number;
  index: number;
  /** Seconds of flight so far, 0 to 1. */
  t: number;
  /** Seconds the whole flight takes. */
  dur: number;
  /** Seconds to wait before it leaves the row. */
  delay: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  spin: number;
  dir: number;
};

export type BaState = {
  seed: number;
  /** Milliseconds of simulated time. */
  clock: number;
  scrollY: number;
  vel: number;
  dragging: boolean;
  dragY: number;
  dragScroll: number;
  moved: number;
  flights: BaFlight[];
  /** How many of each row's items are in the air: the row shows the gap. */
  out: number[];
  count: number;
  total: number;
  landed: number;
  squash: number;
  squashV: number;
  pop: number;
  popV: number;
  /** Seconds since the last catch, -1 when nothing has landed. */
  ripple: number;
  flash: number[];
  nextId: number;
  /** When the last thrown item is due to land, in milliseconds. */
  lastArrive: number;
};

export function baCreate(seed = 0x5eed1a7): BaState {
  return {
    seed,
    clock: 0,
    scrollY: 0,
    vel: 0,
    dragging: false,
    dragY: 0,
    dragScroll: 0,
    moved: 0,
    flights: [],
    out: BA_PRODUCTS.map(() => 0),
    count: 0,
    total: 0,
    landed: 0,
    squash: 0,
    squashV: 0,
    pop: 0,
    popV: 0,
    ripple: -1,
    flash: BA_PRODUCTS.map(() => 0),
    nextId: 1,
    lastArrive: -10000,
  };
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rubber(d: number) {
  return 120 * (1 - 1 / ((d * 0.55) / 120 + 1));
}

function rubberClamp(y: number) {
  const max = baMaxScroll();
  if (y < 0) return -rubber(-y);
  if (y > max) return max + rubber(y - max);
  return y;
}

function money(n: number) {
  const s = String(Math.round(n));
  if (s.length <= 3) return s;
  const head = s.slice(0, -3);
  const tail = s.slice(-3);
  return head.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + tail;
}

export function baMoney(n: number) {
  return '\u20b9' + money(n);
}

function priceOf(p: BaProduct) {
  return Number(p.price.replace(/[^0-9]/g, '')) || 0;
}

/* ---------------------------------------------------------------- inputs */

export function baScrollBegin(s: BaState, y: number) {
  s.dragging = true;
  s.vel = 0;
  s.dragY = y;
  s.dragScroll = s.scrollY;
  s.moved = 0;
}

export function baScrollTo(s: BaState, y: number) {
  const next = s.dragScroll + (s.dragY - y);
  s.moved = Math.max(s.moved, Math.abs(y - s.dragY));
  s.scrollY = rubberClamp(next);
}

/** A wheel or trackpad nudge: the same rubber ends, with a little carry. */
export function baWheel(s: BaState, dy: number) {
  s.dragging = false;
  s.scrollY = rubberClamp(s.scrollY + dy);
  s.vel = dy * 6;
}

export function baScrollEnd(s: BaState, velocity: number) {
  s.dragging = false;
  // velocity is points per second with the finger moving down, so the content
  // follows the finger the other way.
  s.vel = -velocity;
}

export type BaHit = { kind: 'add' | 'basket' | 'none'; index: number };

export function baTap(s: BaState, x: number, y: number): BaHit {
  const box = baBasketRect();
  if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return { kind: 'basket', index: -1 };
  if (y >= BA_LIST_H) return { kind: 'none', index: -1 };
  const contentY = y + s.scrollY;
  for (let i = 0; i < BA_PRODUCTS.length; i += 1) {
    const add = baAddRect(i);
    if (contentY >= add.y && contentY <= add.y + add.h && x >= add.x && x <= add.x + add.w) return { kind: 'add', index: i };
    const thumb = baThumbRect(i);
    if (contentY >= thumb.y && contentY <= thumb.y + thumb.h && x >= thumb.x && x <= thumb.x + thumb.w) return { kind: 'add', index: i };
  }
  return { kind: 'none', index: -1 };
}

/**
 * Throw the row's item at the basket. Returns the flight, or null when Reduce
 * Motion is on and the item is simply counted.
 */
export function baAdd(s: BaState, index: number, reduced = false): BaFlight | null {
  const i = ((index % BA_PRODUCTS.length) + BA_PRODUCTS.length) % BA_PRODUCTS.length;
  s.flash[i] = 1;
  if (reduced) {
    s.count += 1;
    s.total += priceOf(baProductAt(i));
    s.landed += 1;
    s.popV += 5.5;
    s.ripple = 0;
    s.lastArrive = s.clock + 150;
    return null;
  }

  const id = s.nextId++;
  const rnd = mulberry32(s.seed + id * 2654435761);
  const thumb = baThumbRect(i);
  const x0 = thumb.x + BA_THUMB / 2;
  const y0 = thumb.y + BA_THUMB / 2 - s.scrollY;
  const jitterX = (rnd() - 0.5) * 12;
  const jitterY = (rnd() - 0.5) * 4;
  const x1 = BA_MOUTH_AT.x + jitterX;
  const y1 = BA_MOUTH_AT.y + jitterY;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  // The bow leans the arc sideways so two items from neighbouring rows do not
  // ride the same line. It alternates by row, which keeps repeated taps on one
  // row on one path and merely one behind the other in time.
  const nx = dist > 1 ? -dy / dist : 0;
  const bow = (id % 2 === 0 ? 1 : -1) * Math.min(58, 16 + dist * 0.1);
  // The arc rises above the higher of the two ends, and never above the card.
  const apex = Math.min(190, 78 + dist * 0.36, Math.max(16, Math.min(y0, y1) - 10));

  // A thrown object leaves the hand fast, and two items must not arrive on
  // top of each other. Arrivals are what matter - the last stretch of every
  // flight converges on the same mouth - so departures are pulled forward or
  // pushed back until each catch is at least 150 ms after the one before it.
  const dur = Math.min(0.82, Math.max(0.5, 0.4 + dist / 1500));
  const arrive = Math.max(s.clock + dur * 1000, s.lastArrive + 150);
  const delay = (arrive - dur * 1000 - s.clock) / 1000;
  s.lastArrive = arrive;

  const flight: BaFlight = {
    id,
    index: i,
    t: 0,
    dur,
    delay,
    x0,
    y0,
    x1,
    y1,
    c1x: x0 + dx * 0.16 + nx * bow,
    c1y: y0 - apex,
    c2x: x0 + dx * 0.74 + nx * bow * 0.5,
    c2y: y0 + dy * 0.4 - apex * 0.45,
    spin: 2.1 + rnd() * 1.5,
    dir: id % 2 === 0 ? 1 : -1,
  };
  s.flights.push(flight);
  s.out[i] += 1;
  return flight;
}

/* ------------------------------------------------------------------ step */

export type BaStepOptions = { reduced?: boolean };

export function baStep(s: BaState, dt: number, _opts: BaStepOptions = {}) {
  const step = Math.max(0, Math.min(0.05, dt));
  if (step === 0) return;
  s.clock += step * 1000;

  const max = baMaxScroll();
  if (!s.dragging) {
    if (s.scrollY < 0 || s.scrollY > max) {
      const target = Math.min(max, Math.max(0, s.scrollY));
      s.vel += (-150 * (s.scrollY - target) - 24 * s.vel) * step;
      s.scrollY += s.vel * step;
      if (Math.abs(s.scrollY - target) < 0.3 && Math.abs(s.vel) < 6) {
        s.scrollY = target;
        s.vel = 0;
      }
    } else if (Math.abs(s.vel) > 2) {
      s.scrollY += s.vel * step;
      s.vel *= Math.exp(-3.1 * step);
      if (Math.abs(s.vel) < 8) s.vel = 0;
    }
  }

  for (const f of s.flights) {
    if (f.delay > 0) {
      f.delay -= step;
      continue;
    }
    f.t += step / f.dur;
    if (f.t >= 1) {
      f.t = 1;
      s.count += 1;
      s.total += priceOf(baProductAt(f.index));
      s.landed += 1;
      s.out[f.index] = Math.max(0, s.out[f.index] - 1);
      // One impulse per catch. The spring below rings it out.
      s.squashV += 8.5;
      s.popV += 6.4;
      s.ripple = 0;
    }
  }
  if (s.flights.some((f) => f.t >= 1)) s.flights = s.flights.filter((f) => f.t < 1);

  // Fixed substeps keep a slow phone on the same curve as a fast one.
  const n = Math.max(1, Math.ceil(step / (1 / 240)));
  const h = step / n;
  for (let k = 0; k < n; k += 1) {
    s.squashV += (-240 * s.squash - 14 * s.squashV) * h;
    s.squash += s.squashV * h;
    s.popV += (-310 * s.pop - 19 * s.popV) * h;
    s.pop += s.popV * h;
  }
  s.squash = Math.max(-0.5, Math.min(1.3, s.squash));
  s.pop = Math.max(-0.6, Math.min(1.2, s.pop));

  if (s.ripple >= 0) {
    s.ripple += step;
    if (s.ripple > 0.52) s.ripple = -1;
  }
  for (let i = 0; i < s.flash.length; i += 1) s.flash[i] = Math.max(0, s.flash[i] - step / 0.24);
}

/* ------------------------------------------------------------------ pose */

export type BaPose = { x: number; y: number; rot: number; scale: number; alpha: number };

const smooth = (t: number) => t * t * (3 - 2 * t);

export function baPose(f: BaFlight): BaPose {
  const t = Math.max(0, Math.min(1, f.t));
  // A throw leaves fast and arrives slowly; the arc itself carries the height,
  // so the parameter only shapes speed along it.
  const u = Math.pow(t, 0.86);
  const v = 1 - u;
  const x =
    v * v * v * f.x0 + 3 * v * v * u * f.c1x + 3 * v * u * u * f.c2x + u * u * u * f.x1;
  const y =
    v * v * v * f.y0 + 3 * v * v * u * f.c1y + 3 * v * u * u * f.c2y + u * u * u * f.y1;
  // It lifts a touch as it leaves the row, then shrinks into the basket.
  const scale = 1.06 - 0.72 * smooth(Math.pow(t, 0.78));
  const rot = f.dir * f.spin * (1 - Math.pow(1 - t, 3));
  const alpha = t > 0.94 ? Math.max(0, 1 - (t - 0.94) / 0.06) : 1;
  return { x, y, rot, scale, alpha };
}

/* ----------------------------------------------------------------- scene */

function rect(x: number, y: number, w: number, h: number, fill: string, r = 0, extra: Partial<BaMark> = {}): BaMark {
  return { k: 'rect', x, y, w, h, r, fill, ...(extra as object) } as BaMark;
}

function text(t: string, x: number, y: number, size: number, fill: string, weight: 400 | 600 = 400, align: 'left' | 'center' | 'right' = 'left', alpha = 1): BaMark {
  return { k: 'text', text: t, x, y, size, weight, fill, align, alpha };
}

function ellipse(cx: number, cy: number, rx: number, ry: number) {
  return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
}

function basketMarks(_s: BaState): BaMark[] {
  const { cx, rimY, botY, halfTop, halfBot } = BA_BASKET;
  const marks: BaMark[] = [];
  const body = `M${cx - halfTop + 1} ${rimY} C${cx - halfTop + 4} ${rimY + 16} ${cx - halfBot - 5} ${botY - 9} ${cx - halfBot} ${botY} L${cx + halfBot} ${botY} C${cx + halfBot + 5} ${botY - 9} ${cx + halfTop - 4} ${rimY + 16} ${cx + halfTop - 1} ${rimY} Z`;
  marks.push({
    k: 'path',
    d: body,
    fill: { x0: cx, y0: rimY, x1: cx, y1: botY, stops: [[0, '#d9a874'], [0.55, BA_WOOD[0]], [1, BA_WOOD[1]]] },
    shadow: { color: 'rgba(60,40,20,0.22)', blur: 14, dx: 0, dy: 6 },
  });
  // Woven bands, sagging with the wall.
  for (let k = 1; k <= 3; k += 1) {
    const y = rimY + (botY - rimY) * (k / 4.2);
    const f = (y - rimY) / (botY - rimY);
    const hw = halfTop + (halfBot - halfTop) * f - 4;
    marks.push({ k: 'path', d: `M${cx - hw} ${y} Q${cx} ${y + 2.6} ${cx + hw} ${y}`, fill: 'none', stroke: '#7d5127', sw: 1.2, alpha: 0.26 });
    marks.push({ k: 'path', d: `M${cx - hw} ${y + 2.2} Q${cx} ${y + 4.8} ${cx + hw} ${y + 2.2}`, fill: 'none', stroke: '#efc79a', sw: 0.9, alpha: 0.25 });
  }
  for (let k = -2; k <= 2; k += 1) {
    const x = cx + k * 14;
    marks.push({ k: 'path', d: `M${x} ${rimY + 3} L${cx + k * 10} ${botY - 2}`, fill: 'none', stroke: '#7d5127', sw: 0.9, alpha: 0.18 });
  }
  // The rim is a ring seen from slightly above: a lit outer edge, a dark mouth.
  marks.push({ k: 'path', d: ellipse(cx, rimY, halfTop + 1, 9), fill: BA_RIM });
  marks.push({ k: 'path', d: ellipse(cx, rimY + 0.6, halfTop - 2, 7.4), fill: '#c08b56' });
  marks.push({ k: 'path', d: ellipse(cx, rimY + 0.4, halfTop - 6, 5.6), fill: '#432a15' });
  marks.push({ k: 'path', d: `M${cx - halfTop + 3} ${rimY - 4.4} Q${cx} ${rimY - 8.6} ${cx + halfTop - 3} ${rimY - 4.4}`, fill: 'none', stroke: '#f0d0a6', sw: 1.3, alpha: 0.55, cap: 'round' });
  // The front wall's lip, so a caught item drops behind something.
  marks.push({ k: 'path', d: `M${cx - halfTop + 2} ${rimY + 1} Q${cx} ${rimY + 7.4} ${cx + halfTop - 2} ${rimY + 1}`, fill: 'none', stroke: '#8a5a2c', sw: 1.1, alpha: 0.28 });
  return marks;
}

export function baScene(s: BaState): { marks: BaMark[]; count: number } {
  const marks: BaMark[] = [];
  marks.push(rect(0, 0, BA_W, BA_H, BA_PAPER, 0));

  // The list, in content coordinates shifted by the scroll.
  for (let i = 0; i < BA_PRODUCTS.length; i += 1) {
    const p = baProductAt(i);
    const top = baRowTop(i) - s.scrollY;
    if (top > BA_LIST_H + 4 || top + BA_ROW_H < -4) continue;
    const add = baAddRect(i);
    const thumb = baThumbRect(i);
    const thumbY = thumb.y - s.scrollY;
    const out = s.out[i] > 0;
    const flash = s.flash[i];

    if (i < BA_PRODUCTS.length - 1) {
      marks.push(rect(16, top + BA_ROW_H - 0.5, BA_W - 32, 1, BA_HAIR));
    }
    // The row shows the product's photograph. While the item is in the air the
    // row shows the gap it left, so the photo steps back to a faint print.
    marks.push({ k: 'img', src: p.photo, x: thumb.x, y: thumbY, w: BA_THUMB, h: BA_THUMB, r: 14, alpha: out ? 0.14 : 1 });
    if (out) marks.push({ k: 'rect', x: thumb.x, y: thumbY, w: BA_THUMB, h: BA_THUMB, r: 14, stroke: '#ded7c6', sw: 1 });

    marks.push(text(p.name, 76, top + 33, 14.5, BA_INK, 600));
    marks.push(text(p.price, 76, top + 52, 12.5, BA_MUTED, 400));

    const pillTop = add.y - s.scrollY;
    const inset = flash * 1.6;
    marks.push(rect(add.x + inset, pillTop + inset, add.w - inset * 2, add.h - inset * 2, flash > 0.5 ? '#3a3730' : BA_INK, 15));
    marks.push(text('Add', add.x + add.w / 2, pillTop + add.h / 2 + 4.4, 12.5, '#fffdf9', 600, 'center'));
  }

  // The basket bar sits over the list, so a row can scroll under it.
  marks.push(rect(0, BA_LIST_H, BA_W, BA_BAR_H, BA_PAPER));
  marks.push(rect(0, BA_LIST_H, BA_W, 1, BA_HAIR));
  marks.push(text(s.count === 1 ? '1 item' : `${s.count} items`, 20, BA_LIST_H + 30, 12, BA_MUTED, 400));
  marks.push(text(baMoney(s.total), 20, BA_LIST_H + 57, 18, BA_INK, 600));

  // Flights go over the bar's paper and behind the basket's front wall.
  for (const f of s.flights) {
    if (f.delay > 0) continue;
    const pose = baPose(f);
    const p = baProductAt(f.index);
    const cos = Math.cos(pose.rot);
    const sin = Math.sin(pose.rot);
    const sc = pose.scale;
    const m = [cos * sc, sin * sc, -sin * sc, cos * sc, pose.x, pose.y];
    marks.push({
      k: 'group',
      m,
      alpha: pose.alpha,
      marks: [
        { k: 'img', src: p.photo, x: -BA_THUMB / 2, y: -BA_THUMB / 2, w: BA_THUMB, h: BA_THUMB, r: 14 },
      ],
    });
  }

  // The basket, squashed about its foot.
  const sx = 1 + 0.15 * s.squash;
  const sy = 1 - 0.19 * s.squash;
  const px = BA_BASKET.cx;
  const py = BA_BASKET.botY;
  marks.push({ k: 'group', m: [sx, 0, 0, sy, px - sx * px, py - sy * py], marks: basketMarks(s) });

  if (s.ripple >= 0) {
    const e = Math.min(1, s.ripple / 0.52);
    const r = 12 + 34 * e;
    marks.push({ k: 'path', d: ellipse(BA_MOUTH_AT.x, BA_MOUTH_AT.y, r, r * 0.4), fill: 'none', stroke: '#ffffff', sw: 2, alpha: 0.5 * (1 - e) });
    marks.push({ k: 'path', d: ellipse(BA_MOUTH_AT.x, BA_MOUTH_AT.y, r * 0.6, r * 0.24), fill: 'none', stroke: '#e9c79a', sw: 1.4, alpha: 0.35 * (1 - e) });
  }

  // The count, which takes the same impulse as the basket but rings longer.
  const badgeX = BA_BASKET_BADGE.x;
  const badgeY = BA_BASKET_BADGE.y;
  const pop = 1 + 0.42 * s.pop;
  if (s.count > 0) marks.push({
    k: 'group',
    m: [pop, 0, 0, pop, badgeX - pop * badgeX, badgeY - pop * badgeY],
    marks: [
      { k: 'circ', x: badgeX, y: badgeY, r: 12.5, fill: BA_INK, shadow: { color: 'rgba(40,30,15,0.25)', blur: 8, dx: 0, dy: 3 } },
      text(s.count > 99 ? '99+' : String(s.count), badgeX, badgeY + 4.2, 11.5, '#fffdf9', 600, 'center'),
    ],
  });

  return { marks, count: s.count };
}

export function baDescribe(s: BaState) {
  const item = s.count === 1 ? '1 item' : `${s.count} items`;
  return `Shop list with ${BA_PRODUCTS.length} products and a basket holding ${item}, ${baMoney(s.total)}. Press Add on a product and it flies into the basket.`;
}
