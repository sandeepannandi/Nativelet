/* Bookshelf — headless math and scene builder.
 *
 * A row of cloth-bound books stands on a wooden shelf, spines out. Every book
 * is interactive and every book is the same book as far as the solver is
 * concerned; nothing is scripted for one volume.
 *
 *  1. Hover a spine and that book tips forward out of the row, the way a book
 *     leans when you hook its top edge. Move away and it settles back.
 *  2. Press a spine and drag: the book slides out on a damped spring that
 *     follows the finger. The two neighbours close the gap it leaves, in
 *     proportion to how much of the book is out of the row, driven by the
 *     book's own depth rather than by a clock. Push it back and they open up.
 *  3. Once a book is clear of the row it turns about its own vertical axis and
 *     presents its front cover, and it stays out until you push it back. While
 *     you hold it, sideways drag turns it yourself; let go and it settles to
 *     face you.
 *
 * Nothing is keyframed: hover, pull, turn and the neighbours are all damped
 * springs, and the drag drives the pull and the turn directly.
 */

export const BS_W = 320;
export const BS_H = 440;

export type V3 = { x: number; y: number; z: number };
export type P2 = { x: number; y: number };

/** A linear gradient in card points: [x0, y0, x1, y1] and colour stops. */
export type Fill = string | { lin: [number, number, number, number]; stops: [number, string][] };

export type Mark =
  | { k: 'poly'; pts: P2[]; fill: Fill; alpha?: number }
  | { k: 'line'; a: P2; b: P2; color: string; w: number; alpha?: number }
  | { k: 'text'; x: number; y: number; size: number; color: string; text: string; align?: 'left' | 'center' | 'right'; rot?: number; weight?: number };

/* ------------------------------------------------------------------ camera */

/** Eye height above the shelf plane, distance in front of it, focal length. */
const EY = 120;
const EZ = 620;
const FOC = 620;
const CX = 160;
const CY = 210;

/** Project a world point to the card. +y is up, +z is toward the viewer. */
export function bsProject(p: V3): P2 {
  const depth = EZ - p.z;
  return { x: CX + (FOC * p.x) / depth, y: CY - (FOC * (p.y - EY)) / depth };
}

/* ------------------------------------------------------------------ shelf */

/** Shelf plank: from the back of the shelf to the front lip, and how thick. */
export const SHELF_BACK = -96;
export const SHELF_FRONT = 108;
export const SHELF_THICK = 13;
export const SHELF_HALF = 128;

/* ------------------------------------------------------------------- books */

export type Motif = 'rule' | 'panel' | 'roundel' | 'arch';

export type BookSpec = {
  id: string;
  title: string;
  author: string;
  /** Cloth colour of the spine, boards and jacket ground. */
  cloth: string;
  /** Foil colour for the spine type and the jacket device. */
  foil: string;
  /** Thickness across the spine, in points. */
  w: number;
  h: number;
  /** Cover width, front to back. */
  d: number;
  /** What the jacket prints under the type. */
  motif: Motif;
  /** A second ink for the jacket's panel, when the motif uses one. */
  ink?: string;
};

/** Nine books, sized and coloured like a real shelf rather than a uniform row. */
export const BS_BOOKS: BookSpec[] = [
  { id: 'walden', title: 'WALDEN', author: 'THOREAU', cloth: '#5b6248', foil: '#e6d9a8', w: 26, h: 132, d: 82, motif: 'rule' },
  { id: 'meditations', title: 'MEDITATIONS', author: 'AURELIUS', cloth: '#2f3a4a', foil: '#d8c48a', w: 22, h: 138, d: 84, motif: 'roundel' },
  { id: 'art-of-war', title: 'THE ART OF WAR', author: 'SUN TZU', cloth: '#b5452f', foil: '#f0dfae', w: 18, h: 126, d: 78, motif: 'panel', ink: '#8e3222' },
  { id: 'middlemarch', title: 'MIDDLEMARCH', author: 'GEORGE ELIOT', cloth: '#e3d7b8', foil: '#6b4a2a', w: 34, h: 136, d: 88, motif: 'arch' },
  { id: 'moby-dick', title: 'MOBY-DICK', author: 'MELVILLE', cloth: '#1f4e79', foil: '#e8dcae', w: 30, h: 140, d: 86, motif: 'panel', ink: '#173c5d' },
  { id: 'frankenstein', title: 'FRANKENSTEIN', author: 'SHELLEY', cloth: '#3b3b3b', foil: '#cfc8ae', w: 24, h: 128, d: 80, motif: 'roundel' },
  { id: 'the-prince', title: 'THE PRINCE', author: 'MACHIAVELLI', cloth: '#d9a93f', foil: '#4a3a12', w: 20, h: 130, d: 80, motif: 'rule' },
  { id: 'odyssey', title: 'THE ODYSSEY', author: 'HOMER', cloth: '#7a3b2e', foil: '#e8d7a6', w: 28, h: 136, d: 86, motif: 'arch' },
  { id: 'essays', title: 'ESSAYS', author: 'MONTAIGNE', cloth: '#4a5a55', foil: '#e2d6ab', w: 24, h: 134, d: 84, motif: 'roundel' },
];

export type Slot = { x0: number; x1: number; w: number };

/** Even row: the books stand shoulder to shoulder with a hair between them. */
export function bsSlots(books: BookSpec[] = BS_BOOKS): Slot[] {
  const gap = 1.4;
  const total = books.reduce((a, b) => a + b.w, 0) + gap * (books.length - 1);
  let x = -total / 2;
  return books.map((b) => {
    const slot = { x0: x, x1: x + b.w, w: b.w };
    x += b.w + gap;
    return slot;
  });
}

/* ---------------------------------------------------------------- dynamics */

/** How far a book can be pulled out of the row, in points. */
export const PULL_MAX = 88;
/** A book is out of the row once it is past this much of its own depth. */
export function bsClearZ(b: BookSpec): number {
  return b.d * 0.7;
}
/** How far a hovered book leans out of the row, and how far it tips. */
export const HOVER_Z = 13;
export const HOVER_TILT = (6 * Math.PI) / 180;
/** Where a book rests once it has been let go clear of the row: near the lip,
 *  but far enough back that the turned book still stands on the plank. */
export const REST_Z = 34;
/** The turn that presents a book's front cover to the viewer. */
export const PRESENT_YAW = -Math.PI / 2;

/** Springs: stiff enough to follow the finger, damped so nothing rings. */
const KZ = 190;
const KYAW = 110;
const KTILT = 150;
const KN = 60;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export type BookState = {
  /** How far out of the row, toward the viewer. */
  z: number;
  vz: number;
  /** Turn about the book's own vertical axis. 0 is spine out. */
  yaw: number;
  vyaw: number;
  /** A small tip forward, for the hover. */
  tilt: number;
  vtilt: number;
  /** Latched: the book was let go clear of the row and rests out of it. */
  out: boolean;
};

export type BsState = {
  books: BookSpec[];
  slots: Slot[];
  book: BookState[];
  /** Per-book sideways displacement, from a neighbour's freed slot. */
  off: number[];
  voff: number[];
  /** Index under the pointer, or -1. */
  hover: number;
  /** Index being dragged, or -1. */
  held: number;
  /** Where the drag started and what it has asked for. */
  drag: { i: number; y0: number; z0: number; x0: number; yaw0: number } | null;
  /** Seconds simulated, for the tests and for reproducibility. */
  t: number;
};

export function bsInit(books: BookSpec[] = BS_BOOKS): BsState {
  const n = books.length;
  return {
    books,
    slots: bsSlots(books),
    book: books.map(() => ({ z: 0, vz: 0, yaw: 0, vyaw: 0, tilt: 0, vtilt: 0, out: false })),
    off: new Array(n).fill(0),
    voff: new Array(n).fill(0),
    hover: -1,
    held: -1,
    drag: null,
    t: 0,
  };
}

/** How far a book has left the row, 0 at home and 1 fully out. */
export function bsClearance(s: BsState, i: number): number {
  const c = bsClearZ(s.books[i]);
  const t = clamp(s.book[i].z / c, 0, 1);
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------- interaction */

const boxCorners = (b: BookSpec): V3[] => {
  const out: V3[] = [];
  for (const y of [0, b.h]) for (const z of [-b.d / 2, b.d / 2]) for (const x of [-b.w / 2, b.w / 2]) out.push({ x, y, z });
  return out;
};

/** The card rectangle a book covers, for the pointer hit test. */
export function bsBox(s: BsState, i: number): { x: number; y: number; w: number; h: number } {
  const st = s.book[i];
  const cx = (s.slots[i].x0 + s.slots[i].x1) / 2 + s.off[i];
  const pts = boxCorners(s.books[i]).map((p) => bsProject(place(p, st, cx)));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(10, Math.max(...xs) - x), h: Math.max(16, Math.max(...ys) - y) };
}

/** The book under a card point, nearest first, or -1. */
export function bsPick(s: BsState, x: number, y: number): number {
  const order = s.books
    .map((_, i) => i)
    .sort((a, b) => s.book[b].z - s.book[a].z || b - a);
  for (const i of order) {
    const r = bsBox(s, i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i;
  }
  return -1;
}

/** Point the pointer is over, for the hover lift. */
export function bsHover(s: BsState, x: number, y: number): number {
  if (s.held >= 0) return s.hover;
  s.hover = bsPick(s, x, y);
  return s.hover;
}

/** Take hold of the book under the pointer. Returns its index, or -1. */
export function bsGrab(s: BsState, x: number, y: number): number {
  const i = bsPick(s, x, y);
  if (i < 0) return -1;
  const st = s.book[i];
  s.held = i;
  s.hover = i;
  st.out = false;
  s.drag = { i, y0: y, z0: st.z, x0: x, yaw0: st.yaw };
  return i;
}

/** Move the held book: down the card pulls it out, sideways turns it. */
export function bsDrag(s: BsState, x: number, y: number): void {
  const d = s.drag;
  if (!d || d.i !== s.held) return;
  const st = s.book[d.i];
  st.z = clamp(d.z0 + (y - d.y0), 0, PULL_MAX);
  // Sideways drag turns the book about its own axis, so the cover can be
  // brought round by hand instead of waiting for the settle.
  st.yaw = clamp(d.yaw0 + (x - d.x0) * 0.011, PRESENT_YAW * 1.15, -PRESENT_YAW * 0.15);
}

/** Let go. A book left clear of the row stays out and turns to face you. */
export function bsRelease(s: BsState): void {
  const i = s.held;
  s.held = -1;
  s.drag = null;
  if (i < 0) return;
  s.book[i].out = s.book[i].z > bsClearZ(s.books[i]);
}

/** Put every book back, in one step. */
export function bsReset(s: BsState): void {
  const fresh = bsInit(s.books);
  s.book = fresh.book;
  s.off = fresh.off;
  s.voff = fresh.voff;
  s.hover = -1;
  s.held = -1;
  s.drag = null;
}

/** Advance the shelf by dt seconds. */
export function bsStep(s: BsState, dt: number): void {
  for (let i = 0; i < s.books.length; i += 1) {
    const st = s.book[i];
    const held = s.held === i;
    const targetZ = held ? st.z : st.out ? REST_Z : s.hover === i && s.held < 0 ? HOVER_Z : 0;
    const targetYaw = held ? st.yaw : st.out ? PRESENT_YAW : 0;
    const targetTilt = held ? 0 : !st.out && s.hover === i ? HOVER_TILT : 0;
    if (!held) {
      st.vz += (KZ * (targetZ - st.z) - 2 * Math.sqrt(KZ) * st.vz) * dt;
      st.z = clamp(st.z + st.vz * dt, 0, PULL_MAX);
    } else {
      st.vz = 0;
    }
    st.vyaw += (KYAW * (targetYaw - st.yaw) - 2 * Math.sqrt(KYAW) * st.vyaw) * dt;
    st.yaw += st.vyaw * dt;
    st.vtilt += (KTILT * (targetTilt - st.tilt) - 2 * Math.sqrt(KTILT) * st.vtilt) * dt;
    st.tilt += st.vtilt * dt;
  }

  // Neighbours: the two books either side of an open gap lean into it, by half
  // the freed book's thickness scaled by how far it has cleared.
  for (let i = 0; i < s.books.length; i += 1) {
    if (s.book[i].out || s.held === i) continue;
    let want = 0;
    for (const j of [i - 1, i + 1]) {
      if (j < 0 || j >= s.books.length) continue;
      const open = s.held === j || s.book[j].out;
      if (!open) continue;
      want += (s.books[j].w / 2 + 1.4) * bsClearance(s, j) * (j < i ? -1 : 1);
    }
    s.voff[i] += (KN * (want - s.off[i]) - 2 * Math.sqrt(KN) * s.voff[i]) * dt;
    s.off[i] += s.voff[i] * dt;
  }
  s.t += dt;
}

/** Run the shelf for `seconds` at a fixed step. */
export function bsSettle(s: BsState, seconds = 4, h = 1 / 240): void {
  const steps = Math.round(seconds / h);
  for (let i = 0; i < steps; i += 1) bsStep(s, h);
}

/* -------------------------------------------------------------- transforms */

const rad = (d: number) => (d * Math.PI) / 180;

/** Tilt about the shelf's horizontal axis: the book leans toward the viewer. */
function pitch(p: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
}

/** Turn about the vertical axis: the book comes round to face you. */
function yaw(p: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c };
}

/** Local book point to world, given its state and where its slot puts it. */
function place(p: V3, st: BookState, cx: number): V3 {
  const q = yaw(pitch(p, st.tilt), st.yaw);
  return { x: q.x + cx, y: q.y, z: q.z + st.z };
}

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a: V3): V3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

const EYE_PT: V3 = { x: 0, y: EY, z: EZ };
const LIGHT = norm({ x: -0.45, y: 0.78, z: 0.44 });

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function shade(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * amount)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function mix(hex: string, other: Rgb, t: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (a: number, c: number) => Math.round(a + (c - a) * t);
  return `rgb(${f(r, other[0])},${f(g, other[1])},${f(b, other[2])})`;
}

/** Lambert term for a face, lifted so nothing goes fully black. */
function litOf(normal: V3): number {
  return 0.62 + 0.5 * Math.max(0, dot(normal, LIGHT));
}

type Face = { pts: V3[]; normal: V3 };

/** The six faces of a book's box, in local coordinates, corners anticlockwise. */
function boxFaces(w: number, h: number, d: number): Face[] {
  const x0 = -w / 2;
  const x1 = w / 2;
  const z0 = -d / 2;
  const z1 = d / 2;
  const P = (x: number, y: number, z: number): V3 => ({ x, y, z });
  return [
    // +x: the front cover.
    { pts: [P(x1, 0, z1), P(x1, 0, z0), P(x1, h, z0), P(x1, h, z1)], normal: P(1, 0, 0) },
    // -x: the back cover.
    { pts: [P(x0, 0, z0), P(x0, 0, z1), P(x0, h, z1), P(x0, h, z0)], normal: P(-1, 0, 0) },
    // +z: the spine.
    { pts: [P(x0, 0, z1), P(x1, 0, z1), P(x1, h, z1), P(x0, h, z1)], normal: P(0, 0, 1) },
    // -z: the fore-edge, where the pages open.
    { pts: [P(x1, 0, z0), P(x0, 0, z0), P(x0, h, z0), P(x1, h, z0)], normal: P(0, 0, -1) },
    // +y: the head, page block up.
    { pts: [P(x0, h, z1), P(x1, h, z1), P(x1, h, z0), P(x0, h, z0)], normal: P(0, 1, 0) },
    // -y: the tail.
    { pts: [P(x0, 0, z0), P(x1, 0, z0), P(x1, 0, z1), P(x0, 0, z1)], normal: P(0, 0 - 1, 0) },
  ];
}

const PAPER: Rgb = [246, 241, 228];
const WALL = '#f4f1e8';

/* ------------------------------------------------------------- type on faces */

/**
 * Set type on a face given its bottom-left corner and its two edge vectors.
 * The baseline follows u, and the type is turned over if u points leftward, so
 * a spine or a cover never reads upside down in any pose.
 */
function faceText(
  marks: Mark[],
  c0: P2,
  u: P2,
  v: P2,
  fu: number,
  fv: number,
  text: string,
  size: number,
  color: string,
  weight: number,
  reads: 'up' | 'right',
): void {
  // The baseline runs along u. Turn the string over when that direction points
  // the wrong way on the card: a spine's baseline must run up the card and a
  // cover's must run to the right, whatever pose the book is in. Testing the
  // direction rather than the cosine of the angle keeps vertical type stable,
  // where cos is near zero and a hair of perspective would flip it.
  const flip = reads === 'up' ? (u.y > 0 ? Math.PI : 0) : u.x < 0 ? Math.PI : 0;
  const rot = Math.atan2(u.y, u.x) + flip;
  marks.push({ k: 'text', x: c0.x + u.x * fu + v.x * fv, y: c0.y + u.y * fu + v.y * fv, size, color, text, rot, align: 'center', weight });
}

/** Upper-case serif sets about 0.72 of its size per character. */
const CHAR = 0.72;

/** The largest size at which `text` fits `room` card points. */
const fitSize = (text: string, room: number, cap: number, floor: number) =>
  Math.max(floor, Math.min(cap, room / Math.max(1, text.length * CHAR)));

/* ------------------------------------------------------------------ scene */

/**
 * Build the draw list for the card: wall, shelf, then every book sorted back to
 * front, each with its own spine and, when it has come round, its jacket.
 */
export function bsScene(s: BsState): Mark[] {
  const out: Mark[] = [];

  out.push({ k: 'poly', pts: [{ x: 0, y: 0 }, { x: BS_W, y: 0 }, { x: BS_W, y: BS_H }, { x: 0, y: BS_H }], fill: { lin: [0, 0, 0, BS_H], stops: [[0, '#fbf9f3'], [0.55, WALL], [1, '#e6e0d2']] } });

  const shelfTop: V3[] = [
    { x: -SHELF_HALF, y: 0, z: SHELF_BACK },
    { x: SHELF_HALF, y: 0, z: SHELF_BACK },
    { x: SHELF_HALF, y: 0, z: SHELF_FRONT },
    { x: -SHELF_HALF, y: 0, z: SHELF_FRONT },
  ];
  const shelfFront: V3[] = [
    { x: -SHELF_HALF, y: 0, z: SHELF_FRONT },
    { x: SHELF_HALF, y: 0, z: SHELF_FRONT },
    { x: SHELF_HALF, y: -SHELF_THICK, z: SHELF_FRONT },
    { x: -SHELF_HALF, y: -SHELF_THICK, z: SHELF_FRONT },
  ];
  out.push({ k: 'poly', pts: shelfTop.map(bsProject), fill: shade('#b98f5e', litOf({ x: 0, y: 1, z: 0 })) });
  for (let i = 0; i < 11; i += 1) {
    const zz = SHELF_BACK + ((i + 0.5) / 11) * (SHELF_FRONT - SHELF_BACK);
    out.push({ k: 'line', a: bsProject({ x: -SHELF_HALF, y: 0, z: zz }), b: bsProject({ x: SHELF_HALF, y: 0, z: zz }), color: i % 2 ? '#8f6739' : '#c79c69', w: 0.7, alpha: 0.32 });
  }
  out.push({ k: 'poly', pts: shelfFront.map(bsProject), fill: shade('#a87d4d', 0.92) });
  out.push({ k: 'line', a: bsProject({ x: -SHELF_HALF, y: 0, z: SHELF_FRONT }), b: bsProject({ x: SHELF_HALF, y: 0, z: SHELF_FRONT }), color: '#e2c69b', w: 1.6 });

  // Every book, far to near. Shadows first so a shadow never lands on a book.
  const order = s.books.map((_, i) => i).sort((a, b) => s.book[a].z - s.book[b].z || a - b);
  for (const i of order) pushContact(out, s, i);
  for (const i of order) pushBook(out, s, i);
  return out;
}

/** The shadow a book casts on the shelf, tight at its foot and soft outward. */
function pushContact(out: Mark[], s: BsState, i: number): void {
  const b = s.books[i];
  const st = s.book[i];
  const cx = (s.slots[i].x0 + s.slots[i].x1) / 2 + s.off[i];
  const spread = (b.w / 2) * 0.9;
  // Never let the shadow spill past the end of the plank: a shadow that hangs in
  // the air reads as a slab, not as a shadow.
  const x0 = Math.max(-SHELF_HALF + 2, cx - spread);
  const x1 = Math.min(SHELF_HALF - 2, cx + spread);
  if (x1 <= x0) return;
  const quad: V3[] = [
    { x: x0, y: 0.6, z: st.z - b.d / 2 - 5 },
    { x: x1, y: 0.6, z: st.z - b.d / 2 - 5 },
    { x: x1, y: 0.6, z: st.z + b.d / 2 + 8 },
    { x: x0, y: 0.6, z: st.z + b.d / 2 + 8 },
  ];
  const open = st.out || s.held === i || st.z > 0.5;
  out.push({ k: 'poly', pts: quad.map(bsProject), fill: '#4a3a24', alpha: open ? 0.3 : 0.2 });
}

/** One book: its box, its spine, and its jacket when the cover comes round. */
function pushBook(out: Mark[], s: BsState, i: number): void {
  const b = s.books[i];
  const st = s.book[i];
  const cx = (s.slots[i].x0 + s.slots[i].x1) / 2 + s.off[i];

  const drawn: { depth: number; marks: Mark[] }[] = [];
  for (const f of boxFaces(b.w, b.h, b.d)) {
    const world = f.pts.map((p) => place(p, st, cx));
    const normal = yaw(pitch(f.normal, st.tilt), st.yaw);
    const centre = world.reduce((a, p) => add(a, p), { x: 0, y: 0, z: 0 });
    const c = { x: centre.x / 4, y: centre.y / 4, z: centre.z / 4 };
    if (dot(normal, sub(EYE_PT, c)) <= 0) continue;

    const screen = world.map(bsProject);
    const u = { x: screen[1].x - screen[0].x, y: screen[1].y - screen[0].y };
    const v = { x: screen[3].x - screen[0].x, y: screen[3].y - screen[0].y };
    const lit = litOf(normal);
    const marks: Mark[] = [];
    const kind = faceKind(normal, st);

    if (kind === 'spine') {
      marks.push({ k: 'poly', pts: screen, fill: { lin: [screen[0].x, screen[0].y, screen[1].x, screen[1].y], stops: [[0, shade(b.cloth, lit * 0.78)], [0.34, shade(b.cloth, lit * 1.08)], [0.62, shade(b.cloth, lit * 1.0)], [1, shade(b.cloth, lit * 0.7)]] } });
      // Weave: fine lines along the spine, faint enough to read as cloth.
      for (let g = 1; g < 7; g += 1) {
        const t = g / 7;
        marks.push({ k: 'line', a: { x: screen[0].x + u.x * t, y: screen[0].y + u.y * t }, b: { x: screen[3].x + u.x * t, y: screen[3].y + u.y * t }, color: g % 2 ? '#ffffff' : '#000000', w: 0.6, alpha: 0.05 });
      }
      const spineLen = Math.hypot(v.x, v.y);
      const spineWide = Math.hypot(u.x, u.y);
      // A spine is tall and narrow: the string has to fit its length, and the
      // glyphs have to fit its width, so the size is the smaller of the two.
      const titleSize = fitSize(b.title, spineLen * 0.6, Math.min(8.4, spineWide * 0.52), 4.2);
      const authorSize = fitSize(b.author, spineLen * 0.24, Math.min(titleSize * 0.82, spineWide * 0.4), 3.6);
      // Title above the middle, author below it, both centred across the spine.
      faceText(marks, screen[0], v, u, 0.61, 0.5, b.title, titleSize, b.foil, 700, 'up');
      faceText(marks, screen[0], v, u, 0.235, 0.5, b.author, authorSize, shade(b.foil, 0.86), 600, 'up');
      // Head and tail bands, across the spine's own width.
      for (const t of [0.9, 0.1]) {
        marks.push({ k: 'line', a: { x: screen[0].x + v.x * t, y: screen[0].y + v.y * t }, b: { x: screen[1].x + v.x * t, y: screen[1].y + v.y * t }, color: shade(b.foil, 0.7), w: 1.1, alpha: 0.5 });
      }
    } else if (kind === 'cover') {
      pushJacket(marks, b, screen, u, v, lit);
    } else if (kind === 'head') {
      marks.push({ k: 'poly', pts: screen, fill: mix('#efe7d4', PAPER, 0.45) });
      for (let g = 1; g < 12; g += 1) {
        const t = g / 12;
        marks.push({ k: 'line', a: { x: screen[0].x + u.x * t, y: screen[0].y + u.y * t }, b: { x: screen[3].x + u.x * t, y: screen[3].y + u.y * t }, color: g % 3 ? '#cbbfa4' : '#b3a68a', w: 0.5, alpha: 0.45 });
      }
    } else if (kind === 'tail') {
      marks.push({ k: 'poly', pts: screen, fill: shade(b.cloth, lit * 0.72) });
    } else if (kind === 'fore-edge') {
      marks.push({ k: 'poly', pts: screen, fill: { lin: [screen[0].x, screen[0].y, screen[1].x, screen[1].y], stops: [[0, '#efe4cd'], [1, '#ddcfb2']] } });
      for (let g = 1; g < 9; g += 1) {
        const t = g / 9;
        marks.push({ k: 'line', a: { x: screen[0].x + v.x * t, y: screen[0].y + v.y * t }, b: { x: screen[1].x + v.x * t, y: screen[1].y + v.y * t }, color: '#c9bda2', w: 0.5, alpha: 0.4 });
      }
    } else {
      marks.push({ k: 'poly', pts: screen, fill: shade(b.cloth, lit * 0.86) });
    }
    drawn.push({ depth: c.z, marks });
  }

  drawn.sort((a, b2) => a.depth - b2.depth);
  for (const d of drawn) out.push(...d.marks);
}

/** Which face of the book this is, from its own turned axes. */
function faceKind(normal: V3, st: BookState): 'cover' | 'back' | 'spine' | 'fore-edge' | 'head' | 'tail' | 'other' {
  const axes = {
    cover: yaw(pitch({ x: 1, y: 0, z: 0 }, st.tilt), st.yaw),
    spine: yaw(pitch({ x: 0, y: 0, z: 1 }, st.tilt), st.yaw),
    up: yaw(pitch({ x: 0, y: 1, z: 0 }, st.tilt), st.yaw),
  };
  if (dot(normal, axes.up) > 0.9) return 'head';
  if (dot(normal, axes.up) < -0.9) return 'tail';
  if (dot(normal, axes.cover) > 0.9) return 'cover';
  if (dot(normal, axes.cover) < -0.9) return 'back';
  if (dot(normal, axes.spine) > 0.9) return 'spine';
  if (dot(normal, axes.spine) < -0.9) return 'fore-edge';
  return 'other';
}

/** A printed jacket: cloth ground, foil frame, the type, and the book's device. */
function pushJacket(marks: Mark[], b: BookSpec, screen: P2[], u: P2, v: P2, lit: number): void {
  const W = Math.hypot(u.x, u.y);
  const H = Math.hypot(v.x, v.y);
  marks.push({ k: 'poly', pts: screen, fill: { lin: [screen[0].x, screen[0].y, screen[3].x, screen[3].y], stops: [[0, shade(b.cloth, lit * 1.1)], [0.55, shade(b.cloth, lit * 1.0)], [1, shade(b.cloth, lit * 0.84)]] } });
  const at = (fu: number, fv: number): P2 => ({ x: screen[0].x + u.x * fu + v.x * fv, y: screen[0].y + u.y * fu + v.y * fv });
  const inset = 0.085;
  // Foil frame, drawn as four rules just inside the edge of the board.
  const corners = [at(inset, inset), at(1 - inset, inset), at(1 - inset, 1 - inset), at(inset, 1 - inset)];
  for (let i = 0; i < 4; i += 1) {
    const a = corners[i];
    const c = corners[(i + 1) % 4];
    marks.push({ k: 'line', a, b: c, color: shade(b.foil, 0.92), w: 1.1, alpha: 0.8 });
  }

  const motif = b.motif;
  if (motif === 'panel') {
    const p0 = at(inset * 2.4, 0.12);
    const p1 = at(1 - inset * 2.4, 0.12);
    const p2 = at(1 - inset * 2.4, 0.46);
    const p3 = at(inset * 2.4, 0.46);
    marks.push({ k: 'poly', pts: [p0, p1, p2, p3], fill: shade(b.ink ?? b.cloth, lit * 0.86) });
    marks.push({ k: 'line', a: p3, b: p2, color: shade(b.foil, 0.9), w: 1, alpha: 0.7 });
  } else if (motif === 'roundel') {
    const c = at(0.5, 0.28);
    const r = Math.min(W, H) * 0.13;
    const ring: P2[] = [];
    for (let k = 0; k < 22; k += 1) {
      const a = (k / 22) * Math.PI * 2;
      ring.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
    }
    for (let k = 0; k < ring.length; k += 1) {
      const a = ring[k];
      const c2 = ring[(k + 1) % ring.length];
      marks.push({ k: 'line', a, b: c2, color: shade(b.foil, 0.9), w: 0.8, alpha: 0.5 });
    }
    marks.push({ k: 'line', a: { x: c.x - r, y: c.y }, b: { x: c.x + r, y: c.y }, color: shade(b.foil, 0.9), w: 1, alpha: 0.75 });
    marks.push({ k: 'line', a: { x: c.x, y: c.y - r }, b: { x: c.x, y: c.y + r }, color: shade(b.foil, 0.9), w: 1, alpha: 0.55 });
  } else if (motif === 'arch') {
    for (const t of [0.2, 0.24]) {
      const a = at(inset * 2.2, t);
      const c = at(1 - inset * 2.2, t);
      marks.push({ k: 'line', a, b: c, color: shade(b.foil, 0.88), w: 0.9, alpha: 0.6 });
    }
  } else {
    const a = at(inset * 2.2, 0.3);
    const c = at(1 - inset * 2.2, 0.3);
    marks.push({ k: 'line', a, b: c, color: shade(b.foil, 0.9), w: 1.2, alpha: 0.7 });
    const d = at(inset * 2.2, 0.34);
    const e = at(1 - inset * 2.2, 0.34);
    marks.push({ k: 'line', a: d, b: e, color: shade(b.foil, 0.9), w: 0.7, alpha: 0.45 });
  }

  const titleSize = fitSize(b.title, W * 0.78, Math.min(11, H * 0.1), 4.6);
  const authorSize = fitSize(b.author, W * 0.5, Math.min(titleSize * 0.62, H * 0.05), 3.9);
  faceText(marks, screen[0], u, v, 0.5, 0.66, b.title, titleSize, b.foil, 700, 'right');
  faceText(marks, screen[0], u, v, 0.5, 0.57, b.author, authorSize, shade(b.foil, 0.88), 600, 'right');
  const ruleY = 0.13;
  marks.push({ k: 'line', a: at(0.32, ruleY), b: at(0.68, ruleY), color: shade(b.foil, 0.85), w: 0.9, alpha: 0.6 });
}

export const BS_DEG = rad;
