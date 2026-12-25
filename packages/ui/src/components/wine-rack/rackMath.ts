/* Wine Rack — headless geometry, rolling dynamics and draw marks. No React, no Skia.
 *
 * A wooden cellar rack: three stepped treads, a shaped cradle block on each,
 * and a bottle lying in every cradle with its axis across the rack.
 *
 * Nothing is keyframed. A bottle is a cylinder in a shaped cradle, and the only
 * thing a finger does is move the bottle's contact point along the cradle's own
 * surface:
 *
 *   - The cradle is a real profile: a back wall, a scoop cut to the bottle's
 *     radius, a front lip, then the tread and a rail at its edge. The bottle's
 *     centre is the offset curve of that profile, so it rides up the scoop,
 *     over the lip, down onto the tread and up against the rail.
 *   - Rolling is rolling: the turn is the contact distance over the radius, so
 *     a label comes round exactly as far as the bottle travels. Bottles are
 *     stored label down in a cellar, and the label turns up as one is drawn out.
 *   - The dynamics are a rolling cylinder, not a spring: 1.5 v dv/ds =
 *     -g dH/ds - rolling resistance - drag, with the profile's own slope doing
 *     the work. Released inside the scoop a bottle rolls back and settles in
 *     the notch; released past the lip it rolls out and comes to rest on the
 *     rail. A static threshold, not a spring, is what stops it.
 *   - The lip is cut away under the shoulder and the neck: the cut-out is the
 *     reason the shoulder clears as the body climbs over the lip, and the tests
 *     measure that gap with the cut-out in place and without it.
 */

export const WR_W = 320;
export const WR_H = 430;

export type V3 = { x: number; y: number; z: number };
export type P2 = { x: number; y: number };

/** A fill in card points: a linear gradient, a radial one, or a flat colour. */
export type Fill =
  | string
  | { lin: [number, number, number, number]; stops: [number, string][] }
  | { rad: [number, number, number]; stops: [number, string][] };

export type Mark =
  | { k: 'poly'; pts: P2[]; fill: Fill; alpha?: number }
  | { k: 'line'; a: P2; b: P2; color: string; w: number; alpha?: number }
  | { k: 'circ'; c: P2; r: number; fill: Fill; alpha?: number }
  | { k: 'text'; x: number; y: number; size: number; color: string; text: string; align?: 'left' | 'center' | 'right'; rot?: number; weight?: number; alpha?: number };

/* ------------------------------------------------------------------ camera */

/** Eye height above the bench, distance in front of it, focal length. */
const EY = 322;
const EZ = 700;
const FOC = 795;
const CX = 160;
const CY = 58;

/** Project a world point to the card. +y is up, +z is toward the viewer. */
export function wrProject(p: V3): P2 {
  const depth = EZ - p.z;
  return { x: CX + (FOC * p.x) / depth, y: CY - (FOC * (p.y - EY)) / depth };
}

const rad = (d: number) => (d * Math.PI) / 180;
export const WR_DEG = rad;

/* ------------------------------------------------------------------- rack */

/** Interior half width, the side boards, and the board thickness. */
export const RACK_HALF = 118;
export const CHEEK = 0;
export const CHEEK_HALF = RACK_HALF + CHEEK;
export const TREAD_T = 14;
export const PLINTH_H = 12;
export const BACK_Z = -268;

/** Three treads, each further back and higher than the one in front of it. */
export type Tread = { y: number; z0: number; z1: number };
export const TREADS: Tread[] = [
  { y: 60, z0: -30, z1: 82 },
  { y: 106, z0: -142, z1: -30 },
  { y: 152, z0: -254, z1: -142 },
];

/** The scoop cut into a tread: how deep, how far its centre sits from the back. */
export const SCOOP_D = 7;
export const SCOOP_U = 26;
/** The tread tips forward by this much over its run, so a rolled-out bottle
 *  comes to rest against the rail instead of stopping where it landed. */
export const TREAD_TIP = 4.2;
/** The rail at the front edge of a tread. */
export const RAIL_H = 10;
export const RAIL_T = 7;
/** The neck saddle: the hook under the neck that the neck sits in. */
export const SADDLE_X0 = 62;
export const SADDLE_X1 = 92;
export const SADDLE_H = 12;
export const SADDLE_CUT = 4;
export const SADDLE_D = 28;

/* ---------------------------------------------------------------- bottles */

export type BottleSpec = {
  /** Also the name of the label art the adapters print. */
  id: string;
  name: string;
  vintage: string;
  appellation: string;
  producer: string;
  glass: string;
  glassLit: string;
  wine: string;
  labelPaper: string;
  labelInk: string;
  band: string;
};

export const R = 23;
/** Body, shoulder and neck, along x. The neck points to +x. */
export const BODY_X0 = -92;
export const BODY_X1 = 24.5;
export const SHOULDER_X1 = 46;
export const NECK_X1 = 93;
export const NECK_R = 7.4;
/** How far the label reaches around the bottle, either side of its centre. */
export const LABEL_HALF = rad(58);
/** Where the label's centre sits at rest: round the underside, label down. */
export const LABEL_REST = rad(166);

export const BOTTLES: BottleSpec[] = [
  { id: 'cotes', name: 'CÔTES DU RHÔNE', vintage: '2019', appellation: 'RHÔNE VALLEY', producer: 'DOMAINE DE LA JANASSE', glass: '#1d2b22', glassLit: '#84ad90', wine: '#2a0d16', labelPaper: '#efe4c8', labelInk: '#2b2118', band: '#8e2f28' },
  { id: 'rioja', name: 'RIOJA RESERVA', vintage: '2016', appellation: 'RIOJA ALTA', producer: 'BODEGAS MUGA', glass: '#171a1d', glassLit: '#808e96', wine: '#2b0a12', labelPaper: '#f1e9d2', labelInk: '#241d17', band: '#8a6b2f' },
  { id: 'chablis', name: 'CHABLIS', vintage: '2021', appellation: 'BURGUNDY', producer: 'DOMAINE WILLIAM FÈVRE', glass: '#28361f', glassLit: '#aac084', wine: '#4a4416', labelPaper: '#f2ead6', labelInk: '#221f1a', band: '#4a5f70' },
];

/* ---------------------------------------------------------------- profile */

/** The scoop's radius: the bottle fits with a hair of clearance, so it sits in
 *  the notch instead of rocking in a bowl too wide for it. */
export const SCOOP_R = R + 1.5;

export type Profile = {
  /** The centre path: where the bottle's axis sits along the cradle. */
  hz: number[];
  hy: number[];
  /** Arc length along the centre path, zero at the bottom of the scoop. */
  s: number[];
  scoop: { zc: number; bottom: number; half: number };
  sMin: number;
  sMax: number;
  h0: number;
};

/** Where the scoop sits in a tread, and how far it reaches either way. */
export function scoopBox(t: Tread) {
  const zc = t.z0 + SCOOP_U;
  const half = Math.sqrt(SCOOP_R * SCOOP_R - (SCOOP_R - SCOOP_D) ** 2);
  return { zc, half, bottom: t.y - SCOOP_D, yc: t.y - SCOOP_D + SCOOP_R };
}

/** The surface a bottle rides on, from the back of the tread to the rail. */
function surface(t: Tread): P2[] {
  const sb = scoopBox(t);
  const aMax = Math.asin(sb.half / SCOOP_R);
  const railZ = t.z1 - RAIL_T;
  const pts: P2[] = [{ x: t.z0, y: t.y }, { x: sb.zc - sb.half, y: t.y }];
  for (let i = 1; i <= 30; i += 1) {
    const a = -aMax + (2 * aMax * i) / 30;
    pts.push({ x: sb.zc + SCOOP_R * Math.sin(a), y: sb.yc - SCOOP_R * Math.cos(a) });
  }
  for (let i = 1; i <= 4; i += 1) {
    const f = i / 4;
    pts.push({ x: sb.zc + sb.half + (railZ - sb.zc - sb.half) * f, y: t.y - TREAD_TIP * f });
  }
  return pts;
}

/** Offset the surface by the bottle's radius, rounding every convex corner with
 *  the arc the centre really follows, then resample it evenly by arc length. */
export function wrProfile(t: Tread): Profile {
  const sb = scoopBox(t);
  const pts = surface(t);
  const path: P2[] = [];
  const push = (p: P2) => {
    const last = path[path.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-6) path.push(p);
  };
  const norm = (a: P2, b: P2): P2 => {
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
  };
  for (let i = 0; i < pts.length - 1; i += 1) {
    const n = norm(pts[i], pts[i + 1]);
    const a = { x: pts[i].x + R * n.x, y: pts[i].y + R * n.y };
    const b = { x: pts[i + 1].x + R * n.x, y: pts[i + 1].y + R * n.y };
    if (i === 0) push(a);
    push(b);
    if (i + 2 >= pts.length) break;
    const n2 = norm(pts[i + 1], pts[i + 2]);
    const turn = (pts[i + 1].x - pts[i].x) * (pts[i + 2].y - pts[i + 1].y) - (pts[i + 1].y - pts[i].y) * (pts[i + 2].x - pts[i + 1].x);
    if (turn < 0) {
      // Convex: the centre swings round the corner on an arc of the radius.
      const a0 = Math.atan2(n.y, n.x);
      const a1 = Math.atan2(n2.y, n2.x);
      let d = a1 - a0;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      for (let k = 1; k < 8; k += 1) {
        const ang = a0 + (d * k) / 8;
        push({ x: pts[i + 1].x + R * Math.cos(ang), y: pts[i + 1].y + R * Math.sin(ang) });
      }
    }
  }
  const cum = [0];
  for (let i = 1; i < path.length; i += 1) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const total = cum[cum.length - 1];
  const n = Math.max(2, Math.round(total / 0.6));
  const hz: number[] = [];
  const hy: number[] = [];
  let j = 0;
  for (let i = 0; i <= n; i += 1) {
    const want = (total * i) / n;
    while (j < cum.length - 2 && cum[j + 1] < want) j += 1;
    const f = (want - cum[j]) / (cum[j + 1] - cum[j] || 1);
    hz.push(path[j].x + (path[j + 1].x - path[j].x) * f);
    hy.push(path[j].y + (path[j + 1].y - path[j].y) * f);
  }
  let rest = 0;
  let bestD = Infinity;
  for (let i = 0; i < hz.length; i += 1) {
    const d = Math.abs(hz[i] - sb.zc);
    if (d < bestD) {
      bestD = d;
      rest = i;
    }
  }
  const s = new Array(hz.length).fill(0);
  for (let i = rest + 1; i < hz.length; i += 1) s[i] = s[i - 1] + Math.hypot(hz[i] - hz[i - 1], hy[i] - hy[i - 1]);
  for (let i = rest - 1; i >= 0; i -= 1) s[i] = s[i + 1] - Math.hypot(hz[i + 1] - hz[i], hy[i + 1] - hy[i]);
  const railZ = t.z1 - RAIL_T;
  const reach = Math.sqrt(Math.max(0, R * R - (R - RAIL_H) ** 2));
  let sMax = s[s.length - 1];
  for (let i = 0; i < hz.length; i += 1) if (hz[i] <= railZ - reach) sMax = s[i];
  return { hz, hy, s, scoop: { zc: sb.zc, bottom: sb.bottom, half: sb.half }, sMin: s[0], sMax, h0: hy[rest] };
}

/* ------------------------------------------------------------------ state */

export type Bottle = { s: number; v: number; lift: number; vlift: number };
export type WrState = {
  bottles: Bottle[];
  profiles: Profile[];
  /** Bottle under the pointer, or -1. */
  hover: number;
  /** Bottle being dragged, or -1. */
  held: number;
  drag: { i: number; y0: number; s0: number } | null;
  /** Seconds simulated. */
  t: number;
};

export function wrInit(): WrState {
  const profiles = TREADS.map(wrProfile);
  return { bottles: BOTTLES.map(() => ({ s: 0, v: 0, lift: 0, vlift: 0 })), profiles, hover: -1, held: -1, drag: null, t: 0 };
}

/** A sample of the cradle's centre path at arc length s. */
export function wrAt(p: Profile, s: number) {
  const n = p.s.length;
  if (s <= p.s[0]) return { z: p.hz[0], h: p.hy[0], dh: 0 };
  if (s >= p.s[n - 1]) return { z: p.hz[n - 1], h: p.hy[n - 1], dh: 0 };
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p.s[mid] <= s) lo = mid;
    else hi = mid;
  }
  const d = p.s[hi] - p.s[lo] || 1;
  const t = (s - p.s[lo]) / d;
  return {
    z: p.hz[lo] + (p.hz[hi] - p.hz[lo]) * t,
    h: p.hy[lo] + (p.hy[hi] - p.hy[lo]) * t,
    dh: (p.hy[hi] - p.hy[lo]) / d,
  };
}

/** Where a bottle's axis sits in the world, and how far it has turned. */
export function wrPose(st: WrState, i: number) {
  const b = st.bottles[i];
  const at = wrAt(st.profiles[i], b.s);
  return { x: 0, y: at.h + b.lift, z: at.z, turn: b.s / R, dh: at.dh, lift: b.lift };
}

/** The card rectangle a bottle covers, for the pointer hit test. */
export function wrBox(st: WrState, i: number) {
  const p = wrPose(st, i);
  const pts: P2[] = [];
  for (const x of [BODY_X0, BODY_X1]) for (const dy of [-R, R]) for (const dz of [-R, R]) pts.push(wrProject({ x, y: p.y + dy, z: p.z + dz }));
  for (const x of [SHOULDER_X1, NECK_X1]) for (const dy of [-NECK_R, NECK_R]) for (const dz of [-NECK_R, NECK_R]) pts.push(wrProject({ x, y: p.y + dy, z: p.z + dz }));
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(12, Math.max(...xs) - x), h: Math.max(14, Math.max(...ys) - y) };
}

/** The bottle under a card point, nearest the viewer first, or -1. */
export function wrPick(st: WrState, x: number, y: number): number {
  const order = st.bottles.map((_, i) => i).sort((a, b) => wrPose(st, b).z - wrPose(st, a).z);
  for (const i of order) {
    const r = wrBox(st, i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i;
  }
  return -1;
}

/* ------------------------------------------------------------ interaction */

/** Card points of drag per point of contact travel. */
export const DRAG = 1;
/** How far a hovered bottle lifts off its cradle, in points. */
export const HOVER_LIFT = 5;
const K_S = 1000;
const C_S = 52;
const K_LIFT = 210;
const C_LIFT = 23;
/** Gravity, rolling resistance and the static threshold, in scene points. */
const G = 1500;
const MU_R = 0.012;
const MU_S = 0.02;
const V_STOP = 3.5;
const SUB = 1 / 240;

export function wrHover(st: WrState, x: number, y: number): number {
  if (st.held >= 0) return st.hover;
  st.hover = wrPick(st, x, y);
  return st.hover;
}

export function wrGrab(st: WrState, x: number, y: number): number {
  const i = wrPick(st, x, y);
  if (i < 0) return -1;
  st.held = i;
  st.hover = i;
  st.drag = { i, y0: y, s0: st.bottles[i].s };
  st.bottles[i].v = 0;
  return i;
}

/** Where the finger has asked the bottle's contact to sit. */
export function wrDragTarget(st: WrState, y: number): number {
  const d = st.drag;
  if (!d) return 0;
  const p = st.profiles[d.i];
  return Math.max(p.sMin, Math.min(p.sMax, d.s0 + (y - d.y0) * DRAG));
}

/** Dragging down the card rolls the bottle out of the cradle. The finger sets a
 *  target and the bottle chases it through a stiff spring, so it has weight. */
export function wrDrag(st: WrState, x: number, y: number, dt = 1 / 60): void {
  const d = st.drag;
  if (!d || d.i !== st.held) return;
  void x;
  const b = st.bottles[d.i];
  const target = wrDragTarget(st, y);
  const n = Math.max(1, Math.round(dt / SUB));
  const h = dt / n;
  for (let k = 0; k < n; k += 1) {
    b.v += (K_S * (target - b.s) - C_S * b.v) * h;
    b.s += b.v * h;
  }
}

export function wrRelease(st: WrState): void {
  st.held = -1;
  st.drag = null;
}

export function wrReset(st: WrState): void {
  const fresh = wrInit();
  st.bottles = fresh.bottles;
  st.profiles = fresh.profiles;
  st.hover = -1;
  st.held = -1;
  st.drag = null;
}

/* ---------------------------------------------------------------- dynamics */

/** One substep of a rolling bottle on its cradle. */
function roll(p: Profile, b: Bottle, dt: number): void {
  const at = wrAt(p, b.s);
  // Rolling cylinder: the effective mass is 1.5 m, gravity acts along the
  // centre path, and rolling resistance and air drag take the rest.
  let a = (-G * at.dh) / 1.5 - 2 * b.v;
  if (Math.abs(b.v) > V_STOP) a -= Math.sign(b.v) * (MU_R * G) / 1.5;
  b.v += a * dt;
  b.s += b.v * dt;
  if (b.s <= p.sMin) {
    b.s = p.sMin;
    b.v = b.v < -2 ? -b.v * 0.1 : 0;
  }
  if (b.s >= p.sMax) {
    b.s = p.sMax;
    b.v = b.v > 2 ? -b.v * 0.05 : 0;
  }
  // The scoop is snug: a bottle that has stopped in it is captured by the
  // notch instead of being left rocking on the arc.
  const now = wrAt(p, b.s);
  if (Math.abs(b.v) < V_STOP) {
    if (Math.abs(now.z - p.scoop.zc) < p.scoop.half * 0.9) {
      b.v = 0;
      b.s = 0;
    } else if (Math.abs(now.dh) < MU_S) {
      b.v = 0;
    }
  }
}

/** Advance the rack by dt seconds. */
export function wrStep(st: WrState, dt: number): void {
  const n = Math.max(1, Math.min(8, Math.round(dt / SUB)));
  const h = dt / n;
  for (let k = 0; k < n; k += 1) {
    for (let i = 0; i < st.bottles.length; i += 1) {
      const b = st.bottles[i];
      const held = st.held === i;
      if (!held) roll(st.profiles[i], b, h);
      const want = held ? 0.7 : st.hover === i && st.held < 0 ? HOVER_LIFT : 0;
      b.vlift += (K_LIFT * (want - b.lift) - C_LIFT * b.vlift) * h;
      b.lift += b.vlift * h;
    }
  }
  st.t += dt;
}

/** Run the rack for `seconds` at a fixed step, for the tests. */
export function wrSettle(st: WrState, seconds = 4, h = 1 / 240): void {
  const steps = Math.round(seconds / h);
  for (let i = 0; i < steps; i += 1) wrStep(st, h);
}

/* ----------------------------------------------------------- neck saddle */

/** The saddle's notch: the neck's radius plus a hair, cut round the neck's own
 *  axis where it rests. */
export const NOTCH_R = NECK_R + 1.2;
/** The neck's axis at rest, above the tread. */
export function neckAxisY(t: Tread): number {
  return t.y - SCOOP_D + R;
}
/** Half the notch's width where it meets the saddle's top. */
export function notchHalf(t: Tread): number {
  return Math.sqrt(Math.max(0, NOTCH_R * NOTCH_R - (t.y + SADDLE_H - neckAxisY(t)) ** 2));
}

/** The vertical gap between the neck and the saddle's front shoulder at this
 *  pose. The shoulder is cut down to SADDLE_CUT so the neck passes over it as
 *  the bottle is drawn out. `cut` off measures the shoulder at full height. */
export function wrNeckGap(st: WrState, i: number, cut = true): number {
  const t = TREADS[i];
  const p = wrPose(st, i);
  const zc = scoopBox(t).zc;
  const shoulderZ = zc + notchHalf(t);
  const shoulderY = t.y + (cut ? SADDLE_CUT : SADDLE_H);
  const d = p.z - shoulderZ;
  if (Math.abs(d) >= NECK_R) return Infinity;
  return p.y - Math.sqrt(NECK_R * NECK_R - d * d) - shoulderY;
}

/** How far the neck's underside sits above the saddle's notch floor at rest. */
export function wrNeckSeat(st: WrState, i: number): number {
  const t = TREADS[i];
  const p = wrPose(st, i);
  const zc = scoopBox(t).zc;
  const d = p.z - zc;
  if (Math.abs(d) >= NOTCH_R) return -Infinity;
  return p.y - Math.sqrt(NECK_R * NECK_R - d * d) - (neckAxisY(t) - NOTCH_R);
}

/** Does the neck still sit inside the saddle's notch, below its back shoulder? */
export function wrNeckHeld(st: WrState, i: number): boolean {
  const t = TREADS[i];
  const p = wrPose(st, i);
  const zc = scoopBox(t).zc;
  return Math.abs(p.z - zc) < notchHalf(t) && p.y - NECK_R < t.y + SADDLE_H;
}

/* ----------------------------------------------------------------- colour */

type Rgb = [number, number, number];

/** Read either #rrggbb or an rgb() string, so colours can be mixed repeatedly. */
const hexRgb = (c: string): Rgb => {
  if (c.startsWith('rgb')) {
    const p = c.slice(4, -1).split(',').map((v) => Math.round(parseFloat(v)));
    return [p[0] || 0, p[1] || 0, p[2] || 0];
  }
  const h = c.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

/** Multiply a colour's channels, for shading. */
export function shade(hex: string, k: number): string {
  const [r, g, b] = hexRgb(hex);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** Blend two colours; `other` may be a hex string or channels. */
export function mix(hex: string, other: string | Rgb, t: number): string {
  const [r, g, b] = hexRgb(hex);
  const o = typeof other === 'string' ? hexRgb(other) : other;
  const k = Math.max(0, Math.min(1, t));
  const f = (a: number, c: number) => Math.round(a + (c - a) * k);
  return `rgb(${f(r, o[0])},${f(g, o[1])},${f(b, o[2])})`;
}

const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a: V3): V3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/** One lamp, high and to the left, and the eye it all reflects toward. */
const LIGHT = norm({ x: -0.44, y: 0.84, z: 0.38 });
const EYE: V3 = { x: 0, y: EY, z: EZ };

/** Lambert with a floor, so nothing goes to black. */
export const litOf = (n: V3) => 0.58 + 0.52 * Math.max(0, dot(n, LIGHT));

/** A tight highlight where the surface turns the lamp toward the eye. */
export function specOf(n: V3, at: V3): number {
  const v = norm(sub(EYE, at));
  const h = norm({ x: LIGHT.x + v.x, y: LIGHT.y + v.y, z: LIGHT.z + v.z });
  const d = Math.max(0, dot(n, h));
  // A tight core with a broad sheen under it, the way a round bottle catches a
  // window: one hard line and a soft bloom either side of it.
  return d ** 20 + 0.05 * d ** 3;
}

/** Deterministic noise, so grain and condensation never crawl. */
export function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------- wood */

export const OAK = '#b98552';
export const OAK_DARK = '#7b512c';
export const OAK_LIGHT = '#d3a877';

/** Grain on a board: straight runs of fibre along the board's length, with a
 *  little wander, drawn in the board's own plane. */
function grain(out: Mark[], seed: number, n: number, from: V3, to: V3, across: V3, spread: number) {
  const rnd = prng(seed);
  for (let i = 0; i < n; i += 1) {
    const t = (i + 0.5 + (rnd() - 0.5) * 0.6) / n;
    const off = (t - 0.5) * spread;
    const wob = (rnd() - 0.5) * spread * 0.06;
    const a = { x: from.x + across.x * off + wob, y: from.y + across.y * off, z: from.z + across.z * off };
    const b = { x: to.x + across.x * (off + wob * 2), y: to.y + across.y * (off + wob * 2), z: to.z + across.z * (off + wob * 2) };
    out.push({ k: 'line', a: wrProject(a), b: wrProject(b), color: i % 3 ? OAK_DARK : OAK_LIGHT, w: i % 4 ? 0.7 : 1.1, alpha: i % 3 ? 0.28 : 0.2 });
  }
}

/* ------------------------------------------------------------------ stage */

const quad = (out: Mark[], pts: V3[], fill: Fill, alpha?: number) => out.push({ k: 'poly', pts: pts.map(wrProject), fill, alpha });

/** A board's face: shaded by its own normal, with a gradient across the board
 *  so a flat face still reads as timber, the fibre drawn along its length, and
 *  a lit bevel at the top edge and a shadowed seam at the bottom. */
function board(out: Mark[], pts: V3[], normal: V3, base: string, seed: number, runs: number, along: 'x' | 'y') {
  const lit = litOf(normal);
  const a = wrProject(pts[0]);
  const b = wrProject(pts[1]);
  const c = wrProject(pts[2]);
  const d = wrProject(pts[3]);
  out.push({
    k: 'poly',
    pts: [a, b, c, d],
    fill: { lin: [a.x, a.y, c.x, c.y], stops: [[0, shade(base, lit * 1.07)], [0.55, shade(base, lit)], [1, shade(base, lit * 0.88)]] },
  });
  if (along === 'x') grain(out, seed, runs, pts[0], pts[1], { x: 0, y: pts[2].y - pts[0].y, z: pts[2].z - pts[0].z }, 1);
  else grain(out, seed, runs, pts[0], pts[3], { x: pts[1].x - pts[0].x, y: 0, z: 0 }, 1);
  // A lit edge where the light catches the arris, and a shadow where the face
  // turns away from it.
  const edge = (p: P2, q: P2, color: string, alpha: number, w: number) => out.push({ k: 'line', a: p, b: q, color, w, alpha });
  edge(a, b, '#f0d4ab', 0.5, 1.1);
  edge(d, c, '#2a1a0c', 0.28, 1.2);
}

function pushStage(out: Mark[]) {
  out.push({ k: 'poly', pts: [{ x: 0, y: 0 }, { x: WR_W, y: 0 }, { x: WR_W, y: WR_H }, { x: 0, y: WR_H }], fill: { lin: [0, 0, 40, WR_H], stops: [[0, '#fdfbf4'], [0.5, '#f5efe1'], [1, '#e9dfca']] } });
  out.push({ k: 'circ', c: { x: 96, y: 52 }, r: 220, fill: { rad: [96, 52, 220], stops: [[0, '#fffdf6'], [1, '#fffdf600']] }, alpha: 0.85 });
  // The bench the rack stands on, and the light that pools on it.
  const floor: V3[] = [
    { x: -340, y: 0, z: -300 },
    { x: 340, y: 0, z: -300 },
    { x: 340, y: 0, z: 210 },
    { x: -340, y: 0, z: 210 },
  ];
  quad(out, floor, { lin: [0, 340, 0, 430], stops: [[0, '#e7dcc4'], [0.45, '#efe6d2'], [1, '#f6efe0']] });
  out.push({ k: 'line', a: wrProject({ x: -340, y: 0, z: -300 }), b: wrProject({ x: 340, y: 0, z: -300 }), color: '#cbbb9b', w: 1, alpha: 0.5 });
  // The rack's own shadow on the bench, so the gaps between the treads read as
  // depth rather than as sky.
  quad(out, [
    { x: -CHEEK_HALF - 8, y: 0.3, z: BACK_Z },
    { x: CHEEK_HALF + 8, y: 0.3, z: BACK_Z },
    { x: CHEEK_HALF + 8, y: 0.3, z: TREADS[0].z1 + 6 },
    { x: -CHEEK_HALF - 8, y: 0.3, z: TREADS[0].z1 + 6 },
  ], '#3a2814', 0.3);
}

/** The board the rack stands against. */
function pushBack(out: Mark[]) {
  quad(out, [
    { x: -CHEEK_HALF, y: 0, z: BACK_Z },
    { x: CHEEK_HALF, y: 0, z: BACK_Z },
    { x: CHEEK_HALF, y: 188, z: BACK_Z },
    { x: -CHEEK_HALF, y: 188, z: BACK_Z },
  ], { lin: [0, 100, 0, 300], stops: [[0, '#8d6238'], [1, '#7a5230']] });
  grain(out, 11, 26, { x: -CHEEK_HALF, y: 188, z: BACK_Z }, { x: -CHEEK_HALF, y: 0, z: BACK_Z }, { x: 1, y: 0, z: 0 }, 1);
}

/** The front edge of a tread board, and the shadow it casts on the one below. */
function pushRiser(out: Mark[], t: Tread, k: number) {
  board(out, [
    { x: -RACK_HALF, y: t.y - TREAD_T, z: t.z1 },
    { x: RACK_HALF, y: t.y - TREAD_T, z: t.z1 },
    { x: RACK_HALF, y: t.y, z: t.z1 },
    { x: -RACK_HALF, y: t.y, z: t.z1 },
  ], { x: 0, y: 0, z: 1 }, OAK, 31 + k, 7, 'x');
  out.push({ k: 'line', a: wrProject({ x: -RACK_HALF, y: t.y, z: t.z1 }), b: wrProject({ x: RACK_HALF, y: t.y, z: t.z1 }), color: '#e8c9a0', w: 1.2, alpha: 0.8 });
  if (k > 0) {
    const below = TREADS[k - 1].y;
    quad(out, [
      { x: -RACK_HALF, y: below + 0.5, z: t.z1 + 2 },
      { x: RACK_HALF, y: below + 0.5, z: t.z1 + 2 },
      { x: RACK_HALF, y: below + 0.5, z: t.z1 + 34 },
      { x: -RACK_HALF, y: below + 0.5, z: t.z1 + 34 },
    ], '#3a2412', 0.22);
  }
}

/** One tread: its top face, the scoop cut into it, the rail and the saddle. */
function pushTread(out: Mark[], t: Tread, k: number) {
  const sb = scoopBox(t);
  const front = t.y - TREAD_TIP;
  // Top face, split around the scoop so the groove can be shaded on its own.
  quad(out, [
    { x: -RACK_HALF, y: t.y, z: t.z0 },
    { x: RACK_HALF, y: t.y, z: t.z0 },
    { x: RACK_HALF, y: t.y, z: sb.zc - sb.half },
    { x: -RACK_HALF, y: t.y, z: sb.zc - sb.half },
  ], shade(OAK, litOf({ x: 0, y: 1, z: 0 }) * 1.02));
  quad(out, [
    { x: -RACK_HALF, y: t.y, z: sb.zc + sb.half },
    { x: RACK_HALF, y: t.y, z: sb.zc + sb.half },
    { x: RACK_HALF, y: front, z: t.z1 - RAIL_T },
    { x: -RACK_HALF, y: front, z: t.z1 - RAIL_T },
  ], { lin: [0, wrProject({ x: 0, y: t.y, z: sb.zc }).y, 0, wrProject({ x: 0, y: front, z: t.z1 }).y], stops: [[0, shade(OAK, 1.06)], [1, shade(OAK, 0.94)]] });
  grain(out, 51 + k, 13, { x: -RACK_HALF, y: t.y + 0.1, z: t.z0 + 4 }, { x: -RACK_HALF, y: t.y + 0.1, z: sb.zc - sb.half }, { x: 1, y: 0, z: 0 }, 1);
  // The scoop: a groove cut to the bottle's radius, darker the deeper it goes.
  const aMax = Math.asin(sb.half / SCOOP_R);
  const N = 14;
  for (let i = 0; i < N; i += 1) {
    const a0 = -aMax + (2 * aMax * i) / N;
    const a1 = -aMax + (2 * aMax * (i + 1)) / N;
    const am = (a0 + a1) / 2;
    const n = { x: 0, y: Math.cos(am), z: -Math.sin(am) };
    const lit = litOf(n);
    quad(out, [
      { x: -RACK_HALF, y: sb.yc - SCOOP_R * Math.cos(a0), z: sb.zc + SCOOP_R * Math.sin(a0) },
      { x: RACK_HALF, y: sb.yc - SCOOP_R * Math.cos(a0), z: sb.zc + SCOOP_R * Math.sin(a0) },
      { x: RACK_HALF, y: sb.yc - SCOOP_R * Math.cos(a1), z: sb.zc + SCOOP_R * Math.sin(a1) },
      { x: -RACK_HALF, y: sb.yc - SCOOP_R * Math.cos(a1), z: sb.zc + SCOOP_R * Math.sin(a1) },
    ], shade(mix(OAK, '#3a2415', 0.42), lit * 0.95));
  }
  // The end of the board: end grain, a shade darker, so the tread reads as a
  // piece of timber with two ends rather than as a shelf running off the card.
  for (const sgn of [-1, 1]) {
    const x = sgn * RACK_HALF;
    quad(out, [
      { x, y: t.y - TREAD_T, z: t.z0 },
      { x, y: t.y - TREAD_T, z: t.z1 },
      { x, y: t.y, z: t.z1 },
      { x, y: t.y, z: t.z0 },
    ], mix(OAK_DARK, '#4a2f16', 0.25));
    for (let i = 1; i < 5; i += 1) {
      const zz = t.z0 + ((t.z1 - t.z0) * i) / 5;
      out.push({ k: 'line', a: wrProject({ x, y: t.y - TREAD_T + 1, z: zz }), b: wrProject({ x, y: t.y - 1, z: zz }), color: '#e0b98a', w: 0.6, alpha: 0.18 });
    }
  }
  // The groove's end walls, in shadow at the cheeks.
  for (const s of [-1, 1]) {
    const pts: P2[] = [{ x: wrProject({ x: s * RACK_HALF, y: t.y, z: sb.zc - sb.half }).x, y: wrProject({ x: s * RACK_HALF, y: t.y, z: sb.zc - sb.half }).y }];
    for (let i = 0; i <= 12; i += 1) {
      const a = -aMax + (2 * aMax * i) / 12;
      const q = wrProject({ x: s * RACK_HALF, y: sb.yc - SCOOP_R * Math.cos(a), z: sb.zc + SCOOP_R * Math.sin(a) });
      pts.push(q);
    }
    pts.push({ x: wrProject({ x: s * RACK_HALF, y: t.y, z: sb.zc + sb.half }).x, y: wrProject({ x: s * RACK_HALF, y: t.y, z: sb.zc + sb.half }).y });
    out.push({ k: 'poly', pts, fill: mix(OAK, '#2a1a0e', 0.62), alpha: 0.9 });
  }
}

/** The rail a rolled-out bottle rests against, and the saddle under the neck. */
function pushFittings(out: Mark[], t: Tread, k: number) {
  const front = t.y - TREAD_TIP;
  const railZ = t.z1 - RAIL_T;
  board(out, [
    { x: -RACK_HALF, y: front, z: t.z1 },
    { x: RACK_HALF, y: front, z: t.z1 },
    { x: RACK_HALF, y: front + RAIL_H, z: t.z1 },
    { x: -RACK_HALF, y: front + RAIL_H, z: t.z1 },
  ], { x: 0, y: 0, z: 1 }, OAK_LIGHT, 71 + k, 5, 'x');
  quad(out, [
    { x: -RACK_HALF, y: front + RAIL_H, z: railZ },
    { x: RACK_HALF, y: front + RAIL_H, z: railZ },
    { x: RACK_HALF, y: front + RAIL_H, z: t.z1 },
    { x: -RACK_HALF, y: front + RAIL_H, z: t.z1 },
  ], shade(OAK_LIGHT, litOf({ x: 0, y: 1, z: 0 }) * 1.08));
  out.push({ k: 'line', a: wrProject({ x: -RACK_HALF, y: front + RAIL_H, z: railZ }), b: wrProject({ x: RACK_HALF, y: front + RAIL_H, z: railZ }), color: '#f0d6ab', w: 1, alpha: 0.65 });

  // The saddle: a hook under the neck, high at the back and cut down at the
  // front so the neck rides out of it as the bottle is drawn forward.
  const sb = scoopBox(t);
  const hw = notchHalf(t);
  const floorY = neckAxisY(t) - NOTCH_R;
  const top = t.y + SADDLE_H;
  const cut = t.y + SADDLE_CUT;
  const z0 = sb.zc - SADDLE_D / 2;
  const z1 = sb.zc + SADDLE_D / 2;
  quad(out, [
    { x: SADDLE_X0, y: t.y, z: z1 },
    { x: SADDLE_X1, y: t.y, z: z1 },
    { x: SADDLE_X1, y: cut, z: z1 },
    { x: SADDLE_X0, y: cut, z: z1 },
  ], shade(OAK_LIGHT, 0.86));
  quad(out, [
    { x: SADDLE_X0, y: cut, z: z1 },
    { x: SADDLE_X1, y: cut, z: z1 },
    { x: SADDLE_X1, y: cut, z: sb.zc + hw },
    { x: SADDLE_X0, y: cut, z: sb.zc + hw },
  ], shade(OAK_LIGHT, litOf({ x: 0, y: 1, z: 0 }) * 1.04));
  quad(out, [
    { x: SADDLE_X0, y: floorY, z: sb.zc - hw },
    { x: SADDLE_X1, y: floorY, z: sb.zc - hw },
    { x: SADDLE_X1, y: floorY, z: sb.zc + hw },
    { x: SADDLE_X0, y: floorY, z: sb.zc + hw },
  ], mix(OAK, '#33200f', 0.5));
  quad(out, [
    { x: SADDLE_X0, y: top, z: z0 },
    { x: SADDLE_X1, y: top, z: z0 },
    { x: SADDLE_X1, y: top, z: sb.zc - hw },
    { x: SADDLE_X0, y: top, z: sb.zc - hw },
  ], shade(OAK_LIGHT, litOf({ x: 0, y: 1, z: 0 }) * 1.1));
  quad(out, [
    { x: SADDLE_X0, y: floorY, z: z0 },
    { x: SADDLE_X1, y: floorY, z: z0 },
    { x: SADDLE_X1, y: top, z: z0 },
    { x: SADDLE_X0, y: top, z: z0 },
  ], shade(OAK, 0.8));
}

/** The plinth the rack stands on, and its shadow. */
function pushFrame(out: Mark[]) {
  const frontZ = TREADS[0].z1;
  const px = RACK_HALF + 6;
  board(out, [
    { x: -px, y: 0, z: frontZ + 10 },
    { x: px, y: 0, z: frontZ + 10 },
    { x: px, y: PLINTH_H, z: frontZ + 10 },
    { x: -px, y: PLINTH_H, z: frontZ + 10 },
  ], { x: 0, y: 0, z: 1 }, OAK_DARK, 113, 7, 'x');
  quad(out, [
    { x: -px, y: PLINTH_H, z: frontZ - 14 },
    { x: px, y: PLINTH_H, z: frontZ - 14 },
    { x: px, y: PLINTH_H, z: frontZ + 10 },
    { x: -px, y: PLINTH_H, z: frontZ + 10 },
  ], shade(OAK, 0.94));
  quad(out, [
    { x: -px - 12, y: 0.4, z: frontZ + 4 },
    { x: px + 12, y: 0.4, z: frontZ + 4 },
    { x: px + 26, y: 0.4, z: frontZ + 46 },
    { x: -px - 26, y: 0.4, z: frontZ + 46 },
  ], '#5b452a', 0.2);
}

/* ----------------------------------------------------------------- scene */

/** Build the card: the bench, the rack, and every bottle where it has rolled to. */
export function wrScene(st: WrState): Mark[] {
  const out: Mark[] = [];
  pushStage(out);
  pushBack(out);
  for (let k = TREADS.length - 1; k >= 0; k -= 1) {
    const t = TREADS[k];
    // The shadow the board above throws on the tread below it, and the dark
    // seam where two boards meet.
    if (k > 0) {
      const below = TREADS[k - 1].y;
      quad(out, [
        { x: -RACK_HALF, y: below + 0.4, z: t.z1 + 1 },
        { x: RACK_HALF, y: below + 0.4, z: t.z1 + 1 },
        { x: RACK_HALF, y: below + 0.4, z: t.z1 + 26 },
        { x: -RACK_HALF, y: below + 0.4, z: t.z1 + 26 },
      ], '#2a1a0c', 0.34);
    }
    pushTread(out, t, k);
    pushFittings(out, t, k);
    pushBottleShadow(out, st, k);
    pushBottle(out, st, k);
    pushRiser(out, TREADS[k], k);
  }
  pushFrame(out);
  return out;
}

/* ---------------------------------------------------------------- bottles */

const TAU = Math.PI * 2;

/** A point on a cylinder lying along x. */
const cyl = (x: number, y: number, z: number, r: number, th: number): V3 => ({ x, y: y + r * Math.sin(th), z: z + r * Math.cos(th) });
const cylNormal = (th: number): V3 => ({ x: 0, y: Math.sin(th), z: Math.cos(th) });

/** The shadow a bottle lays on its tread, soft at the edges. */
function pushBottleShadow(out: Mark[], st: WrState, i: number) {
  const p = wrPose(st, i);
  const t = TREADS[i];
  const lift = Math.min(1, p.lift / HOVER_LIFT);
  const z0 = Math.max(t.z0 + 2, p.z - R * 0.85);
  const z1 = Math.min(t.z1 - RAIL_T - 1, p.z + R * 1.25);
  if (z1 <= z0) return;
  quad(out, [
    { x: BODY_X0 - 2, y: t.y + 0.3, z: z0 },
    { x: NECK_X1, y: t.y + 0.3, z: z0 },
    { x: NECK_X1, y: t.y + 0.3, z: z1 },
    { x: BODY_X0 - 2, y: t.y + 0.3, z: z1 },
  ], mix('#4a3a22', '#8a6a44', lift * 0.5), 0.34 - lift * 0.12);
}

/** One bottle: dark glass, a printed label and its condensation. */
function pushBottle(out: Mark[], st: WrState, i: number) {
  const spec = BOTTLES[i];
  const p = wrPose(st, i);
  const turn = p.turn;
  const eye = EYE;
  const centre = { x: 0, y: p.y, z: p.z };

  // The body, as a strip of quads round the circumference. The glass is dark
  // and thin, so what you see is the wine lying along the bottom, the far wall
  // lit through it, the tread showing warm through the lower glass, a bright
  // meniscus where the wine meets the glass, and a tight specular band.
  const N = 72;
  const bodyQuads: { depth: number; marks: Mark[] }[] = [];
  const wineLevel = p.y - R * 0.34;
  for (let k = 0; k < N; k += 1) {
    const a0 = (TAU * k) / N;
    const a1 = (TAU * (k + 1)) / N;
    const am = (a0 + a1) / 2;
    const n = cylNormal(am);
    const at = cyl(0, p.y, p.z, R, am);
    const v = norm(sub(eye, at));
    if (dot(n, v) <= 0.02) continue;
    const sp = specOf(n, at);
    const rim = (1 - Math.abs(dot(n, v))) ** 3;
    const down = Math.max(0, -n.y);
    const warm = Math.exp(-((am - 2.35) ** 2) / 0.55) * Math.max(0, n.z);
    // A bottle is dark through the middle, where the wine and both walls
    // swallow the light, and glows green only where the wall turns edge-on.
    let c = mix(spec.wine, spec.glass, 0.3 + 0.3 * down);
    c = mix(c, spec.glassLit, 0.85 * rim * rim + 0.05);
    c = mix(c, '#8a6640', 0.12 * warm);
    c = mix(c, '#fff6e2', Math.min(0.9, 0.9 * sp));
    const yAt = p.y + R * Math.sin(am);
    const meniscus = Math.exp(-(((yAt - wineLevel) / 1.1) ** 2)) * Math.max(0, dot(n, v));
    c = mix(c, '#c9a06a', 0.5 * meniscus);
    const p0 = wrProject(cyl(BODY_X0, p.y, p.z, R, a0));
    const p1 = wrProject(cyl(BODY_X1, p.y, p.z, R, a0));
    const p2 = wrProject(cyl(BODY_X1, p.y, p.z, R, a1));
    const p3 = wrProject(cyl(BODY_X0, p.y, p.z, R, a1));
    bodyQuads.push({ depth: at.z, marks: [{ k: 'poly', pts: [p0, p1, p2, p3], fill: c }] });
  }
  bodyQuads.sort((a, b) => a.depth - b.depth);
  for (const q of bodyQuads) out.push(...q.marks);

  // The window: one hard streak and a soft one beside it, running the length
  // of the body the way a light catches a round bottle.
  for (const [a, w, alpha] of [[0.62, 0.055, 0.85], [0.86, 0.12, 0.28]] as [number, number, number][]) {
    const q: P2[] = [
      wrProject(cyl(BODY_X0 + 4, p.y, p.z, R + 0.3, a - w)),
      wrProject(cyl(BODY_X1 - 2, p.y, p.z, R + 0.3, a - w)),
      wrProject(cyl(BODY_X1 - 2, p.y, p.z, R + 0.3, a + w)),
      wrProject(cyl(BODY_X0 + 4, p.y, p.z, R + 0.3, a + w)),
    ];
    out.push({ k: 'poly', pts: q, fill: '#fffaf0', alpha });
  }
  // Depth: the glass goes dark where the body turns away at either end, and
  // the lit rail of the rack shows in it low down.
  const depthBands: [number, number, number, number][] = [
    [LABEL_X0 - 10, LABEL_X1 + 8, 0.12, 0],
  ];
  for (const [x0, x1, a, dark] of depthBands) {
    for (let k = 0; k < 40; k += 1) {
      const t0 = (TAU * k) / 40;
      const t1 = (TAU * (k + 1)) / 40;
      const am = (t0 + t1) / 2;
      const n = cylNormal(am);
      const at = cyl(0, p.y, p.z, R, am);
      const facing = dot(n, sub(EYE, at));
      if (facing <= 0.02) continue;
      if (dark && facing < 0.3) continue;
      if (!dark && n.y > -0.35) continue;
      const fall = dark ? 1 : Math.max(0, -n.y - 0.35) / 0.65;
      out.push({
        k: 'poly',
        pts: [
          wrProject(cyl(x0, p.y, p.z, R + 0.15, t0)),
          wrProject(cyl(x1, p.y, p.z, R + 0.15, t0)),
          wrProject(cyl(x1, p.y, p.z, R + 0.15, t1)),
          wrProject(cyl(x0, p.y, p.z, R + 0.15, t1)),
        ],
        fill: dark ? '#080b09' : '#d8b483',
        alpha: a * fall * (dark ? 0.35 + 0.65 * facing : 1),
      });
    }
  }
  // The label, wrapped round the glass and turning with it.
  pushLabel(out, spec, p, turn);

  // The shoulder, from the body's radius down to the neck.
  const SN = 44;
  for (let k = 0; k < SN; k += 1) {
    const a0 = (TAU * k) / SN;
    const a1 = (TAU * (k + 1)) / SN;
    const am = (a0 + a1) / 2;
    const n = cylNormal(am);
    const at = cyl(0, p.y, p.z, R, am);
    if (dot(n, sub(eye, at)) <= 0.02) continue;
    const v = norm(sub(eye, at));
    const sp = specOf(n, at);
    const rim = (1 - Math.abs(dot(n, v))) ** 3;
    // The shoulder is glass over wine too: dark through the middle, glowing
    // only where it turns edge-on to the lamp.
    let c = mix(spec.wine, spec.glass, 0.34 + 0.3 * Math.max(0, -n.y));
    c = mix(c, spec.glassLit, 0.7 * rim * rim + 0.05);
    c = mix(c, '#fff6e2', Math.min(0.85, 0.85 * sp));
    const q = [
      wrProject(cyl(BODY_X1, p.y, p.z, R, a0)),
      wrProject(cyl(SHOULDER_X1, p.y, p.z, NECK_R, a0)),
      wrProject(cyl(SHOULDER_X1, p.y, p.z, NECK_R, a1)),
      wrProject(cyl(BODY_X1, p.y, p.z, R, a1)),
    ];
    out.push({ k: 'poly', pts: q, fill: c });
  }
  pushNeck(out, spec, p, turn);
}

/** Where the label's paper starts and ends along the bottle. */
export const LABEL_X0 = -58;
export const LABEL_X1 = 6;

/** The printed label: a laid-paper ground with its own mottle and edge shade,
 *  printed rules, a crest, and the type a grower's label actually carries -
 *  producer, appellation, vintage, and the controlled-appellation line. */
function pushLabel(out: Mark[], spec: BottleSpec, p: ReturnType<typeof wrPose>, turn: number) {
  const a0 = LABEL_REST - turn - LABEL_HALF;
  const a1 = LABEL_REST - turn + LABEL_HALF;
  const N = 24;
  for (let k = 0; k < N; k += 1) {
    const t0 = a0 + ((a1 - a0) * k) / N;
    const t1 = a0 + ((a1 - a0) * (k + 1)) / N;
    const am = (t0 + t1) / 2;
    const n = cylNormal(am);
    const at = cyl(0, p.y, p.z, R, am);
    const facing = dot(n, sub(EYE, at));
    if (facing <= 0.02) continue;
    const lit = litOf(n);
    const sp = specOf(n, at);
    // Laid paper: the stock itself, a fine mottle in the pulp, and the shade
    // that gathers where the sheet curls away from the glass at its edges.
    const edge = Math.abs(am - (a0 + a1) / 2) / LABEL_HALF;
    const mottle = (((k * 2654435761) >>> 8) % 100) / 100 - 0.5;
    let paper = mix(mix(spec.labelPaper, '#6d6455', 0.55 - 0.45 * lit), '#fffdf2', 0.35 * sp);
    paper = mix(paper, '#8b7f68', 0.05 * mottle);
    paper = mix(paper, '#6b6151', 0.16 * Math.max(0, edge - 0.78) / 0.22);
    const q = [
      wrProject(cyl(LABEL_X0, p.y, p.z, R + 0.2, t0)),
      wrProject(cyl(LABEL_X1, p.y, p.z, R + 0.2, t0)),
      wrProject(cyl(LABEL_X1, p.y, p.z, R + 0.2, t1)),
      wrProject(cyl(LABEL_X0, p.y, p.z, R + 0.2, t1)),
    ];
    out.push({ k: 'poly', pts: q, fill: paper });
    // The printed frame, a hairline inset from the sheet's edge.
    const ink = mix(spec.labelInk, paper, 0.25);
    for (const [lo, hi] of [[0.09, 0.12], [0.88, 0.91]] as [number, number][]) {
      const u0 = a0 + (a1 - a0) * lo;
      const u1 = a0 + (a1 - a0) * hi;
      if (am < u0 || am > u1) continue;
      out.push({
        k: 'poly',
        pts: [
          wrProject(cyl(LABEL_X0 + 4, p.y, p.z, R + 0.28, t0)),
          wrProject(cyl(LABEL_X1 - 4, p.y, p.z, R + 0.28, t0)),
          wrProject(cyl(LABEL_X1 - 4, p.y, p.z, R + 0.28, t1)),
          wrProject(cyl(LABEL_X0 + 4, p.y, p.z, R + 0.28, t1)),
        ],
        fill: ink,
        alpha: 0.55,
      });
    }
    // The grower's band down the sheet's base edge, in the wine's colour.
    const band = [
      wrProject(cyl(LABEL_X0 + 1.5, p.y, p.z, R + 0.25, t0)),
      wrProject(cyl(LABEL_X0 + 6, p.y, p.z, R + 0.25, t0)),
      wrProject(cyl(LABEL_X0 + 6, p.y, p.z, R + 0.25, t1)),
      wrProject(cyl(LABEL_X0 + 1.5, p.y, p.z, R + 0.25, t1)),
    ];
    out.push({ k: 'poly', pts: band, fill: mix(spec.band, '#000000', 0.45 - 0.35 * lit) });
  }
  // Type, only while the label is turned far enough toward the light to read.
  const ac = LABEL_REST - turn;
  const n = cylNormal(ac);
  const at = cyl(0, p.y, p.z, R, ac);
  const facing = dot(n, sub(EYE, at));
  if (facing < 0.42) return;
  const mid = (LABEL_X0 + LABEL_X1) / 2;
  const left = wrProject(cyl(LABEL_X0 + 12, p.y, p.z, R + 0.3, ac));
  const right = wrProject(cyl(LABEL_X1 - 7, p.y, p.z, R + 0.3, ac));
  const room = Math.hypot(right.x - left.x, right.y - left.y);
  const size = Math.max(3.8, Math.min(7.6, room * 0.2));
  const alpha = Math.min(1, (facing - 0.42) * 2.4);
  const ink = spec.labelInk;
  const line = (off: number, s: number, text: string, weight: number, a: number, col = ink) => {
    const pt = wrProject(cyl(mid, p.y, p.z, R + 0.35, ac + off));
    out.push({ k: 'text', x: pt.x, y: pt.y, size: Math.max(2.4, s), color: col, text, align: 'center', weight, alpha: a });
  };
  // A crest, then the grower, a rule, the appellation, the year, and the
  // controlled-appellation line at the foot.
  const crest = wrProject(cyl(mid, p.y, p.z, R + 0.3, ac + 0.52));
  const d = size * 0.32;
  out.push({
    k: 'poly',
    pts: [{ x: crest.x, y: crest.y - d }, { x: crest.x + d * 0.8, y: crest.y }, { x: crest.x, y: crest.y + d }, { x: crest.x - d * 0.8, y: crest.y }],
    fill: mix(spec.band, ink, 0.35),
    alpha: alpha * 0.85,
  });
  line(0.36, size * 0.34, spec.producer, 600, alpha * 0.9);
  line(0.0, size, spec.name, 700, alpha);
  line(-0.3, size * 0.62, spec.vintage, 600, alpha * 0.92);
  line(-0.5, size * 0.24, `APPELLATION ${spec.name} CONTRÔLÉE`, 400, alpha * 0.8);
}

/** The neck, its capsule and the lip, and the punt's rim at the base. */
function pushNeck(out: Mark[], spec: BottleSpec, p: ReturnType<typeof wrPose>, turn: number) {
  void turn;
  const N = 40;
  for (let k = 0; k < N; k += 1) {
    const a0 = (TAU * k) / N;
    const a1 = (TAU * (k + 1)) / N;
    const am = (a0 + a1) / 2;
    const n = cylNormal(am);
    const at = cyl(0, p.y, p.z, NECK_R, am);
    if (dot(n, sub(EYE, at)) <= 0.02) continue;
    const lit = litOf(n);
    const sp = specOf(n, at);
    const glass = mix(mix(spec.glass, spec.glassLit, 0.22 * lit), '#ffffff', 0.55 * sp);
    out.push({
      k: 'poly',
      pts: [
        wrProject(cyl(SHOULDER_X1, p.y, p.z, NECK_R, a0)),
        wrProject(cyl(NECK_X1 - 28, p.y, p.z, NECK_R, a0)),
        wrProject(cyl(NECK_X1 - 28, p.y, p.z, NECK_R, a1)),
        wrProject(cyl(SHOULDER_X1, p.y, p.z, NECK_R, a1)),
      ],
      fill: glass,
    });
    // The capsule: foil over the last stretch of the neck, catching the lamp.
    const rimN = (1 - Math.abs(dot(n, norm(sub(EYE, at))))) ** 3;
    // Foil is a metal skin: dark at the turn, a hard window where the lamp hits.
    const foil = mix(mix(spec.band, '#2a1410', 0.35 + 0.4 * rimN), '#fff3dc', Math.min(0.95, 0.35 * sp + 0.75 * sp * sp));
    out.push({
      k: 'poly',
      pts: [
        wrProject(cyl(NECK_X1 - 28, p.y, p.z, NECK_R + 0.7, a0)),
        wrProject(cyl(NECK_X1 - 2, p.y, p.z, NECK_R + 0.7, a0)),
        wrProject(cyl(NECK_X1 - 2, p.y, p.z, NECK_R + 0.7, a1)),
        wrProject(cyl(NECK_X1 - 28, p.y, p.z, NECK_R + 0.7, a1)),
      ],
      fill: foil,
    });
    out.push({
      k: 'poly',
      pts: [
        wrProject(cyl(NECK_X1 - 2, p.y, p.z, NECK_R + 1.1, a0)),
        wrProject(cyl(NECK_X1 + 1, p.y, p.z, NECK_R + 1.1, a0)),
        wrProject(cyl(NECK_X1 + 1, p.y, p.z, NECK_R + 1.1, a1)),
        wrProject(cyl(NECK_X1 - 2, p.y, p.z, NECK_R + 1.1, a1)),
      ],
      fill: mix(spec.band, '#ffffff', 0.25 + 0.6 * sp),
    });
    // The cork's cut end inside the lip: the stopper is there, under the foil.
    out.push({
      k: 'poly',
      pts: [
        wrProject(cyl(NECK_X1 + 1, p.y, p.z, NECK_R - 0.6, a0)),
        wrProject(cyl(NECK_X1 + 2.2, p.y, p.z, NECK_R - 0.6, a0)),
        wrProject(cyl(NECK_X1 + 2.2, p.y, p.z, NECK_R - 0.6, a1)),
        wrProject(cyl(NECK_X1 + 1, p.y, p.z, NECK_R - 0.6, a1)),
      ],
      fill: mix(mix('#b98a5e', '#6b4a2c', 0.45 - 0.35 * lit), '#f4e2c6', 0.35 * sp),
    });
    // A crisp shadow where the foil is cut at the capsule's bottom edge.
    out.push({
      k: 'poly',
      pts: [
        wrProject(cyl(NECK_X1 - 30, p.y, p.z, NECK_R + 0.9, a0)),
        wrProject(cyl(NECK_X1 - 28, p.y, p.z, NECK_R + 0.9, a0)),
        wrProject(cyl(NECK_X1 - 28, p.y, p.z, NECK_R + 0.9, a1)),
        wrProject(cyl(NECK_X1 - 30, p.y, p.z, NECK_R + 0.9, a1)),
      ],
      fill: '#20100c',
      alpha: 0.45,
    });
  }
  // The rim of the punt at the base, a dark edge with one lit line.
  const a = wrProject(cyl(BODY_X0, p.y, p.z, R, -Math.PI / 2));
  const b = wrProject(cyl(BODY_X0, p.y, p.z, R, Math.PI / 2));
  out.push({ k: 'line', a, b, color: '#0b0f0c', w: 1.6, alpha: 0.5 });
}

/** Condensation: beads on the cold glass, each with its own little highlight. */
function pushDroplets(out: Mark[], p: ReturnType<typeof wrPose>, seed: number) {
  const rnd = prng(seed);
  for (let k = 0; k < 70; k += 1) {
    const x = BODY_X0 + 6 + rnd() * (BODY_X1 - BODY_X0 - 10);
    const th = rnd() * TAU;
    const r = 0.7 + rnd() * 1.5;
    const n = cylNormal(th);
    const at = cyl(0, p.y, p.z, R, th);
    if (dot(n, sub(EYE, at)) <= 0.08) continue;
    const c = wrProject(cyl(x, p.y, p.z, R + 0.4, th));
    out.push({ k: 'circ', c, r: r * 1.25, fill: '#0d1512', alpha: 0.3 });
    out.push({ k: 'circ', c: { x: c.x - r * 0.28, y: c.y - r * 0.34 }, r: r * 0.72, fill: '#ffffff', alpha: 0.5 });
  }
}

/** How squarely the printed label faces the viewer, from -1 to 1. The bottle is
 *  stored label away from the rack's front and the roll brings it round. */
export function wrLabelFacing(st: WrState, i: number): number {
  const p = wrPose(st, i);
  const a = LABEL_REST - p.turn;
  const n = cylNormal(a);
  const at = cyl(0, p.y, p.z, R, a);
  return dot(n, norm(sub(EYE, at)));
}
