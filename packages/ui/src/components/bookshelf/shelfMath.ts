/* Bookshelf — headless math and scene builder.
 *
 * A row of cloth-bound books stands on a wooden shelf, spines out. Pull one out
 * and three things happen in order, and only in that order:
 *
 *  1. The book slides out of the row on a damped spring, so the pull follows the
 *     finger and settles without overshoot. The two neighbours close the gap it
 *     leaves, and they close it in proportion to how much of the book is out of
 *     the row: their displacement is driven by the book's own depth, not by a
 *     clock. Put the book back and they open up again.
 *
 *  2. Once the book is clear of the row it is standing free on the shelf, and it
 *     falls over sideways: a pendulum about the bottom edge of its spine, with
 *     gravity as the only driver and damping in the joint. It comes to rest on
 *     its side, flat on the shelf.
 *
 *  3. The cover hangs on a hinge along the spine. While the book is upright that
 *     hinge is vertical, so gravity cannot open the cover and the book stays shut
 *     (there is a test for exactly that). Once the book has fallen, the hinge is
 *     horizontal and the cover swings down under its own weight until the joint
 *     stops it, leaving the book open face up.
 *
 * Nothing is keyframed: the pull is a spring, the fall is a pendulum, the cover
 * is a second pendulum hanging off the first, and the neighbours are springs fed
 * by the pulled book's depth. Putting a book back is the hand doing it, which the
 * drag drives directly.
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
export const SHELF_BACK = -46;
export const SHELF_FRONT = 105;
export const SHELF_THICK = 13;
export const SHELF_HALF = 128;

/* ------------------------------------------------------------------- books */

export type BookSpec = {
  id: string;
  title: string;
  author: string;
  /** Cloth colour of the spine and boards. */
  cloth: string;
  /** Foil colour for the spine type. */
  foil: string;
  /** Thickness across the spine, in points. */
  w: number;
  h: number;
  /** Front-to-back depth. */
  d: number;
};

/** Nine books, sized and coloured like a real shelf rather than a uniform row. */
export const BS_BOOKS: BookSpec[] = [
  { id: 'walden', title: 'WALDEN', author: 'THOREAU', cloth: '#5b6248', foil: '#e6d9a8', w: 28, h: 132, d: 25 },
  { id: 'meditations', title: 'MEDITATIONS', author: 'AURELIUS', cloth: '#2f3a4a', foil: '#d8c48a', w: 24, h: 138, d: 25 },
  { id: 'art-of-war', title: 'THE ART OF WAR', author: 'SUN TZU', cloth: '#b5452f', foil: '#f0dfae', w: 20, h: 126, d: 24 },
  { id: 'middlemarch', title: 'MIDDLEMARCH', author: 'ELIOT', cloth: '#e3d7b8', foil: '#6b4a2a', w: 36, h: 136, d: 26 },
  { id: 'moby-dick', title: 'MOBY-DICK', author: 'MELVILLE', cloth: '#1f4e79', foil: '#e8dcae', w: 33, h: 140, d: 26 },
  { id: 'frankenstein', title: 'FRANKENSTEIN', author: 'SHELLEY', cloth: '#3b3b3b', foil: '#cfc8ae', w: 26, h: 128, d: 24 },
  { id: 'the-prince', title: 'THE PRINCE', author: 'MACHIAVELLI', cloth: '#d9a93f', foil: '#4a3a12', w: 22, h: 130, d: 24 },
  { id: 'odyssey', title: 'THE ODYSSEY', author: 'HOMER', cloth: '#7a3b2e', foil: '#e8d7a6', w: 31, h: 136, d: 26 },
];

/** Which book the pull acts on. The wide pale one, so the cover reads. */
export const BS_PULLED = 4;

export type Slot = { x0: number; x1: number; w: number };

/** Even row: the books stand shoulder to shoulder with a hair between them. */
export function bsSlots(books: BookSpec[] = BS_BOOKS): Slot[] {
  const gap = 1.2;
  const total = books.reduce((a, b) => a + b.w + gap, -gap);
  let x = -total / 2 + 8;
  return books.map((b) => {
    const s = { x0: x, x1: x + b.w, w: b.w };
    x += b.w + gap;
    return s;
  });
}

/* ---------------------------------------------------------------- dynamics */

/** How far a book can be pulled out of the row, in points. */
export const PULL_MAX = 70;
/** The book is out of the row once it is past its own depth, plus a little. */
export function bsClearZ(b: BookSpec): number {
  return b.d + 6;
}
/** Pull spring: stiff enough to follow the finger, damped so it never rings. */
const KZ = 190;
const CZ = 2 * Math.sqrt(KZ);
/** The fall: a pendulum about the spine's bottom edge. */
const FALL_K = 12.5;
const FALL_DAMP = 2.6;
/** The cover: a pendulum hanging off the spine hinge. */
const COVER_K = 15;
const COVER_DAMP = 2.4;
/** The hinge stops the cover a little past square. */
export const PHI_MAX = (104 * Math.PI) / 180;
/** The lean a book starts its fall from: it is never perfectly balanced. */
export const LEAN = (0.6 * Math.PI) / 180;
/** Below this the book is still upright enough that the hinge is near vertical. */
export const GAMMA_OPEN = (7 * Math.PI) / 180;
const GAMMA_MAX = Math.PI / 2;
/** Neighbour springs: soft, so the row opens and closes like a row of books. */
const KN = 60;
const CN = 2 * Math.sqrt(KN);

export type BsState = {
  books: BookSpec[];
  slots: Slot[];
  pulled: number;
  /** How far the pulled book is out of the row. */
  z: number;
  vz: number;
  /** How far the pulled book has fallen over, from upright. */
  gamma: number;
  vgamma: number;
  /** How far the cover has swung open on its hinge. */
  phi: number;
  vphi: number;
  /** Per-book sideways displacement, from the pulled book's freed slot. */
  off: number[];
  voff: number[];
  /** Seconds simulated, for the tests and for reproducibility. */
  t: number;
};

export function bsInit(): BsState {
  const books = BS_BOOKS;
  const n = books.length;
  return {
    books,
    slots: bsSlots(books),
    pulled: BS_PULLED,
    z: 0,
    vz: 0,
    gamma: 0,
    vgamma: 0,
    phi: 0,
    vphi: 0,
    off: new Array(n).fill(0),
    voff: new Array(n).fill(0),
    t: 0,
  };
}

/** Drag input. `pull` is 0 at home and 1 fully out; `open` asks for the fall. */
export type BsInput = { pull: number; release: boolean };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** How much of the book is out of the row, 0 at home and 1 once it is clear. */
export function bsClearance(s: BsState): number {
  const c = bsClearZ(s.books[s.pulled]);
  const t = clamp(s.z / c, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Gravity torque on the book about the bottom edge of its spine. */
export function bsFallTorque(gamma: number): number {
  return FALL_K * Math.sin(gamma);
}

/**
 * Gravity torque on the cover about the spine hinge. The hinge is only
 * horizontal when the book has fallen, so the torque scales with sin(gamma):
 * upright, the cover cannot fall open, which is what a real book does.
 */
export function bsCoverTorque(gamma: number, phi: number): number {
  if (gamma < GAMMA_OPEN) return 0;
  return COVER_K * Math.sin(gamma) * Math.cos(phi);
}

/**
 * Advance the shelf by dt seconds. `pull` drives the book out and back; the fall
 * and the cover are integrated from gravity, and the neighbours follow the gap.
 */
export function bsStep(s: BsState, input: BsInput, dt: number): void {
  const book = s.books[s.pulled];
  const clear = bsClearZ(book);

  // 1. The pull: a damped spring toward where the finger has taken the book.
  const target = clamp(input.pull, 0, 1) * PULL_MAX;
  const az = KZ * (target - s.z) - CZ * s.vz;
  s.vz += az * dt;
  s.z = clamp(s.z + s.vz * dt, 0, PULL_MAX);
  if (s.z <= 0 && s.vz < 0) s.vz = 0;
  if (s.z >= PULL_MAX && s.vz > 0) s.vz = 0;

  // 2. The fall. The book only leaves the row once it is clear of it; after
  //    that gravity takes it over, and the hand putting it back stands it up.
  const free = s.z > clear;
  if (free && input.release && s.gamma === 0 && s.vgamma === 0) {
    // A book never comes to rest perfectly balanced on the edge of its spine: it
    // always starts from a fraction of a degree of lean. Without this the fall
    // sits exactly on the unstable equilibrium and never begins.
    s.gamma = LEAN;
  }
  if (free && input.release) {
    // Out and released: gravity, damped in the joint, stopping at the shelf.
    const ag = bsFallTorque(s.gamma) - FALL_DAMP * s.vgamma;
    s.vgamma += ag * dt;
    s.gamma += s.vgamma * dt;
    if (s.gamma >= GAMMA_MAX) {
      s.gamma = GAMMA_MAX;
      s.vgamma = Math.min(0, -0.12 * s.vgamma);
    }
  } else {
    // Still in the row, or being pushed home: the hand holds it upright.
    const kg = 160;
    const cg = 2 * Math.sqrt(kg);
    const ag = kg * (0 - s.gamma) - cg * s.vgamma;
    s.vgamma += ag * dt;
    s.gamma = Math.max(0, s.gamma + s.vgamma * dt);
  }
  s.gamma = clamp(s.gamma, 0, GAMMA_MAX);

  // 3. The cover on its hinge, a pendulum driven by the book's own tilt.
  if (!free || !input.release) {
    // The hand is holding the book, so it closes the cover as it puts it back.
    const kp = 150;
    const cp = 2 * Math.sqrt(kp);
    s.vphi += (kp * (0 - s.phi) - cp * s.vphi) * dt;
    s.phi += s.vphi * dt;
    if (s.phi < 0) {
      s.phi = 0;
      s.vphi = 0;
    }
  } else {
    const ap = bsCoverTorque(s.gamma, s.phi) - COVER_DAMP * s.vphi;
    s.vphi += ap * dt;
    s.phi = s.phi + s.vphi * dt;
    if (s.phi >= PHI_MAX) {
      s.phi = PHI_MAX;
      s.vphi = Math.min(0, -0.2 * s.vphi);
    }
    if (s.phi <= 0) {
      s.phi = 0;
      s.vphi = Math.max(0, -0.2 * s.vphi);
    }
  }

  // 4. The neighbours close the gap the book leaves, driven by its depth.
  const share = (book.w / 2) * bsClearance(s);
  for (let i = 0; i < s.books.length; i += 1) {
    if (i === s.pulled) continue;
    // Only the books either side of the gap move: nothing pushes the rest.
    const adjacent = i === s.pulled - 1 || i === s.pulled + 1;
    const dir = i < s.pulled ? 1 : -1;
    const want = adjacent ? dir * share : 0;
    const an = KN * (want - s.off[i]) - CN * s.voff[i];
    s.voff[i] += an * dt;
    s.off[i] += s.voff[i] * dt;
  }
  s.t += dt;
}

/** Run the shelf for `seconds` at a fixed step, with a fixed input. */
export function bsSettle(s: BsState, input: BsInput, seconds = 4, h = 1 / 240): void {
  const steps = Math.round(seconds / h);
  for (let i = 0; i < steps; i += 1) bsStep(s, input, h);
}

/* -------------------------------------------------------------- geometry */

const rad = (d: number) => (d * Math.PI) / 180;

/** Rotate about the depth axis (the book falling over sideways). */
function roll(p: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c, z: p.z };
}

/** Rotate about the shelf's horizontal axis, used for the open cover. */
function pitch(p: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
}

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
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

type Face = { pts: V3[]; color: string; normal: V3 };

/** The six faces of an axis-aligned box, in local coordinates. */
function boxFaces(cx: number, cy: number, cz: number, w: number, h: number, d: number): Face[] {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  const P = (x: number, y: number, z: number): V3 => ({ x, y, z });
  return [
    { pts: [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], color: '#fff', normal: P(0, 0, 1) },
    { pts: [P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)], color: '#fff', normal: P(-1, 0, 0) },
    { pts: [P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0)], color: '#fff', normal: P(1, 0, 0) },
    { pts: [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], color: '#fff', normal: P(0, 1, 0) },
    { pts: [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], color: '#fff', normal: P(0, -1, 0) },
    { pts: [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], color: '#fff', normal: P(0, 0, -1) },
  ];
}

const PAPER: Rgb = [246, 241, 228];
const WALL = '#f4f1e8';

/* ------------------------------------------------------------------ scene */

/**
 * Build the draw list for the card: wall, shelf, then every book sorted back to
 * front, with the pulled book rolled by its fall and its cover on the hinge.
 */
export function bsScene(s: BsState): Mark[] {
  const out: Mark[] = [];

  // Back wall, pale, with the shelf's own light falling off downwards.
  out.push({ k: 'poly', pts: [{ x: 0, y: 0 }, { x: BS_W, y: 0 }, { x: BS_W, y: BS_H }, { x: 0, y: BS_H }], fill: { lin: [0, 0, 0, BS_H], stops: [[0, '#fbf9f3'], [0.55, WALL], [1, '#e6e0d2']] } });

  // The shelf: a plank seen from slightly above, so its top face is visible.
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
  const woodTop = shade('#b98f5e', litOf({ x: 0, y: 1, z: 0 }));
  const woodFront = shade('#a87d4d', 0.92);
  out.push({ k: 'poly', pts: shelfTop.map(bsProject), fill: woodTop });
  // Grain: a few long streaks along the plank, following the projection.
  for (let i = 0; i < 9; i += 1) {
    const zz = SHELF_BACK + ((i + 0.5) / 9) * (SHELF_FRONT - SHELF_BACK);
    const a = bsProject({ x: -SHELF_HALF, y: 0, z: zz });
    const b = bsProject({ x: SHELF_HALF, y: 0, z: zz });
    out.push({ k: 'line', a, b, color: i % 2 ? '#8f6739' : '#c79c69', w: 0.7, alpha: 0.35 });
  }
  out.push({ k: 'poly', pts: shelfFront.map(bsProject), fill: woodFront });
  // The lit lip of the plank.
  const lipA = bsProject({ x: -SHELF_HALF, y: 0, z: SHELF_FRONT });
  const lipB = bsProject({ x: SHELF_HALF, y: 0, z: SHELF_FRONT });
  out.push({ k: 'line', a: lipA, b: lipB, color: '#e2c69b', w: 1.6 });

  // Books, back to front. The pulled book is last because it is nearest.
  const order = s.books.map((_, i) => i).filter((i) => i !== s.pulled);
  for (const i of order) {
    pushContact(out, s, i);
    pushBook(out, s, i, false);
  }
  pushContact(out, s, s.pulled);
  pushBook(out, s, s.pulled, true);

  // A soft shadow of the row on the shelf's back, under the books.
  return out;
}

/** The shadow a book casts on the shelf, tight at its foot and soft outward. */
function pushContact(out: Mark[], s: BsState, i: number): void {
  const b = s.books[i];
  const slot = s.slots[i];
  const cx = (slot.x0 + slot.x1) / 2 + s.off[i];
  const zc = i === s.pulled ? s.z : 0;
  const spread = b.w * 0.62;
  const quad: V3[] = [
    { x: cx - spread, y: 0.6, z: zc - b.d / 2 - 6 },
    { x: cx + spread, y: 0.6, z: zc - b.d / 2 - 6 },
    { x: cx + spread, y: 0.6, z: zc + b.d / 2 + 9 },
    { x: cx - spread, y: 0.6, z: zc + b.d / 2 + 9 },
  ];
  out.push({ k: 'poly', pts: quad.map(bsProject), fill: '#4a3a24', alpha: i === s.pulled ? 0.3 : 0.22 });
}

/** One book: its box, its spine type, and the cover if it has fallen open. */
function pushBook(out: Mark[], s: BsState, i: number, isPulled: boolean): void {
  const b = s.books[i];
  const slot = s.slots[i];
  const cx = (slot.x0 + slot.x1) / 2 + s.off[i];
  const zc = isPulled ? s.z : 0;

  // The pivot for the fall is the bottom edge of the spine: the book turns
  // about the line where its spine meets the shelf.
  const pivot: V3 = { x: cx, y: 0, z: zc + b.d / 2 };
  const gamma = isPulled ? s.gamma : 0;

  const faces = boxFaces(0, b.h / 2, 0, b.w, b.h, b.d).map((f) => {
    const pts = f.pts.map((p) => add(roll(p, gamma), pivot));
    const normal = roll(f.normal, gamma);
    return { pts, normal };
  });

  const drawn: { depth: number; marks: Mark[] }[] = [];

  for (const f of faces) {
    const centre = f.pts.reduce((a, p) => add(a, p), { x: 0, y: 0, z: 0 });
    const c = { x: centre.x / 4, y: centre.y / 4, z: centre.z / 4 };
    const toEye = sub(EYE_PT, c);
    if (dot(f.normal, toEye) <= 0) continue;
    const screen = f.pts.map(bsProject);
    const marks: Mark[] = [];

    // Which face is this? Compare the normal against the book's own axes.
    const spine = Math.abs(dot(f.normal, roll({ x: 0, y: 0, z: 1 }, gamma))) > 0.9;
    const top = Math.abs(dot(f.normal, roll({ x: 0, y: 1, z: 0 }, gamma))) > 0.9;
    const side = Math.abs(dot(f.normal, roll({ x: 1, y: 0, z: 0 }, gamma))) > 0.9;
    const lit = litOf(f.normal);

    if (spine) {
      // Cloth spine: a round, so the light falls off toward both edges.
      const a = screen[0];
      const bpt = screen[1];
      marks.push({
        k: 'poly',
        pts: screen,
        fill: { lin: [a.x, a.y, bpt.x, bpt.y], stops: [[0, shade(b.cloth, lit * 0.78)], [0.34, shade(b.cloth, lit * 1.08)], [0.62, shade(b.cloth, lit * 1.0)], [1, shade(b.cloth, lit * 0.7)]] },
      });
      // Weave: fine lines across the spine, and the joint grooves.
      const n = 7;
      for (let g = 1; g < n; g += 1) {
        const t = g / n;
        const p0 = { x: a.x + (bpt.x - a.x) * t, y: a.y + (bpt.y - a.y) * t };
        const p1 = { x: screen[3].x + (screen[2].x - screen[3].x) * t, y: screen[3].y + (screen[2].y - screen[3].y) * t };
        marks.push({ k: 'line', a: p0, b: p1, color: g % 2 ? '#ffffff' : '#000000', w: 0.6, alpha: 0.055 });
      }
      // Foil type, set along the spine.
      const up = { x: screen[3].x - screen[0].x, y: screen[3].y - screen[0].y };
      const rot0 = Math.atan2(up.y, up.x);
      // Letter the spine the right way up whatever the book is doing: a spine
      // that has fallen points its own type sideways, so the baseline turns over.
      const rot = Math.cos(rot0) < 0 ? rot0 + Math.PI : rot0;
      const size = Math.max(3.4, Math.min(6.4, (Math.hypot(up.x, up.y) * 0.62) / Math.max(4, b.title.length * 0.6)));
      const foilTop = { x: screen[0].x + up.x * 0.78, y: screen[0].y + up.y * 0.78 };
      marks.push({ k: 'text', x: foilTop.x, y: foilTop.y, size, color: b.foil, text: b.title, rot, weight: 700 });
      const foilBot = { x: screen[0].x + up.x * 0.2, y: screen[0].y + up.y * 0.2 };
      const sizeBot = Math.max(3, Math.min(size * 0.78, (Math.hypot(up.x, up.y) * 0.3) / Math.max(4, b.author.length * 0.62)));
      marks.push({ k: 'text', x: foilBot.x, y: foilBot.y, size: sizeBot, color: shade(b.foil, 0.82), text: b.author, rot, weight: 600 });
      // Head and tail bands.
      for (const t of [0.86, 0.14]) {
        const p0 = { x: a.x + (bpt.x - a.x) * 0.5 + (screen[3].x - screen[0].x) * t, y: a.y + (bpt.y - a.y) * 0.5 + (screen[3].y - screen[0].y) * t };
        const p1 = { x: p0.x + (bpt.x - a.x), y: p0.y + (bpt.y - a.y) };
        marks.push({ k: 'line', a: p0, b: p1, color: shade(b.foil, 0.7), w: 1.1, alpha: 0.55 });
      }
    } else if (top) {
      // The page block: paper edges stacked, with the boards on either side.
      marks.push({ k: 'poly', pts: screen, fill: mix('#efe7d4', PAPER, 0.4) });
      for (let g = 1; g < 13; g += 1) {
        const t = g / 13;
        const p0 = { x: screen[0].x + (screen[1].x - screen[0].x) * t, y: screen[0].y + (screen[1].y - screen[0].y) * t };
        const p1 = { x: screen[3].x + (screen[2].x - screen[3].x) * t, y: screen[3].y + (screen[2].y - screen[3].y) * t };
        marks.push({ k: 'line', a: p0, b: p1, color: g % 3 ? '#cbbfa4' : '#b3a68a', w: 0.6, alpha: 0.5 });
      }
    } else if (side) {
      // A board: cloth over board, a hair darker than the spine. Once the cover
      // has left the book, the face underneath is page one, not a board.
      if (isPulled && s.phi > 0.05 && dot(f.normal, roll({ x: 1, y: 0, z: 0 }, gamma)) > 0.9) {
        marks.push({ k: 'poly', pts: screen, fill: { lin: [screen[0].x, screen[0].y, screen[2].x, screen[2].y], stops: [[0, '#fbf6ea'], [1, '#efe6d2']] } });
        for (let g = 1; g < 9; g += 1) {
          const t = 0.18 + (g / 9) * 0.72;
          const p0 = { x: screen[0].x + (screen[1].x - screen[0].x) * t, y: screen[0].y + (screen[1].y - screen[0].y) * t };
          const p1 = { x: screen[3].x + (screen[2].x - screen[3].x) * t, y: screen[3].y + (screen[2].y - screen[3].y) * t };
          marks.push({ k: 'line', a: p0, b: p1, color: '#c9bda2', w: 0.5, alpha: 0.5 });
        }
      } else {
        marks.push({ k: 'poly', pts: screen, fill: shade(b.cloth, lit * 0.9) });
      }
    } else {
      marks.push({ k: 'poly', pts: screen, fill: shade(b.cloth, lit * 0.8) });
    }
    drawn.push({ depth: c.z, marks });
  }

  // The cover, hinged along the spine's edge. It only swings once the book has
  // fallen far enough for the hinge to be off vertical, which is why the torque
  // above is scaled by sin(gamma).
  if (isPulled && s.phi > 0.02) {
    // The hinge runs along the book's height axis, on the spine side of the
    // board that opens.
    const axis = roll({ x: 0, y: 1, z: 0 }, gamma);
    const hingeBase = add(roll({ x: b.w / 2, y: 0, z: b.d / 2 }, gamma), pivot);
    // Across the cover, at rest, is the book's own depth direction, pointing in.
    const radial0 = roll({ x: 0, y: 0, z: 1 }, gamma);
    const k = cross(axis, radial0);
    const c0 = Math.cos(s.phi);
    const s0 = Math.sin(s.phi);
    const radial = norm({
      x: radial0.x * c0 + k.x * s0,
      y: radial0.y * c0 + k.y * s0,
      z: radial0.z * c0 + k.z * s0,
    });
    const corners: V3[] = [];
    for (const [u, v] of [[0, 0], [b.h, 0], [b.h, b.d], [0, b.d]] as [number, number][]) {
      corners.push(add(hingeBase, { x: axis.x * u + radial.x * v, y: axis.y * u + radial.y * v, z: axis.z * u + radial.z * v }));
    }
    const screen = corners.map(bsProject);
    const centre = corners.reduce((a, p) => add(a, p), { x: 0, y: 0, z: 0 });
    const c = { x: centre.x / 4, y: centre.y / 4, z: centre.z / 4 };
    const toEye = sub(EYE_PT, c);
    const faceNormal = norm(cross({ x: axis.x * b.h, y: axis.y * b.h, z: axis.z * b.h }, { x: radial.x * b.d, y: radial.y * b.d, z: radial.z * b.d }));
    const inside = dot(faceNormal, toEye) < 0;
    const marks: Mark[] = [];
    if (inside) {
      // The inside of the cover: the endpaper, a warm paper tone.
      marks.push({ k: 'poly', pts: screen, fill: { lin: [screen[0].x, screen[0].y, screen[2].x, screen[2].y], stops: [[0, '#efe4cd'], [1, '#ddcfb2']] } });
    } else {
      marks.push({ k: 'poly', pts: screen, fill: shade(b.cloth, litOf(faceNormal) * 1.02) });
      const ux = { x: screen[1].x - screen[0].x, y: screen[1].y - screen[0].y };
      // Letter the cover the right way up: on the far side of the swing the
      // spine runs right to left, so the type turns over with it.
      const flip = Math.cos(Math.atan2(ux.y, ux.x)) < 0 ? Math.PI : 0;
      const rot = Math.atan2(ux.y, ux.x) + flip;
      marks.push({ k: 'text', x: (screen[0].x + screen[1].x) / 2, y: (screen[0].y + screen[1].y) / 2, size: 6.4, color: b.foil, text: b.title, rot, align: 'center', weight: 700 });
      marks.push({ k: 'text', x: (screen[3].x + screen[2].x) / 2, y: (screen[3].y + screen[2].y) / 2, size: 4.4, color: shade(b.foil, 0.8), text: b.author, rot, align: 'center' });
    }
    drawn.push({ depth: c.z + 1, marks });
  }

  drawn.sort((a, b2) => a.depth - b2.depth);
  for (const d of drawn) out.push(...d.marks);
}

/** Where the pulled book sits on the card, for the adapter's hit test. */
export function bsHitBox(s: BsState): { x: number; y: number; w: number; h: number } {
  const b = s.books[s.pulled];
  const slot = s.slots[s.pulled];
  const cx = (slot.x0 + slot.x1) / 2;
  const zc = s.z;
  const tl = bsProject({ x: cx - b.w / 2, y: b.h, z: zc + b.d / 2 });
  const br = bsProject({ x: cx + b.w / 2, y: 0, z: zc + b.d / 2 });
  return { x: tl.x, y: tl.y, w: Math.max(12, br.x - tl.x), h: Math.max(20, br.y - tl.y) };
}

export const BS_DEG = rad;
