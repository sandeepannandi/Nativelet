/* Wooden drawer: geometry, slide dynamics and draw marks. No React, no Skia.
 *
 * The component is a drawer in a cabinet that works as a real surface: the
 * panel inside it is a settings panel you can actually press.
 *
 * The slide is a mass on a spring with friction, not a value driven by the
 * finger:
 *
 *   - While you hold it the finger only sets a target. The drawer chases that
 *     target through a stiff spring and damper, so it has weight: it lags a
 *     fast flick, and a slow hand moves it smoothly.
 *   - Let go and Coulomb friction stops it in a few centimetres. A real drawer
 *     stays where you leave it; it does not slide home on its own.
 *   - At the end of its travel the runners hit a hard stop. The drawer rebounds
 *     with a small restitution and the front panel rings at its own frequency
 *     for a moment: that is the knock.
 *   - Pushed back, the last few millimetres are taken by the catch, which pulls
 *     it in and lets it settle, so it seats instead of stopping proud.
 */

export const DW_W = 320;
export const DW_H = 406;

/** Full travel of the drawer, in scene units of front-panel motion. */
export const DW_TRAVEL = 108;

/** The cabinet face, and the opening the drawer comes out of. */
export const DW_CAB = { x0: 22, y0: 96, x1: 298, y1: 290, r: 10 };
export const DW_FRAME = 24;
export const DW_OPEN = { x0: 46, y0: 124, x1: 274, y1: 262 };
/** The drawer front when closed. */
export const DW_FRONT = { x0: 40, y0: 118, x1: 280, y1: 268, r: 6 };
/** How much the front grows, and how far it comes down, at full travel. */
export const DW_GROW_X = 4;
export const DW_GROW_Y = 4;
/** The routed finger pull, in front-panel local coordinates. */
export const DW_PULL = { cx: 160, y: 52, w: 118, h: 15, r: 7.5 };

/** Slide dynamics. */
const DW_K = 1500;          // finger spring, per unit of target error
const DW_C = 34;            // finger damper: light enough that a flick arrives at the stop with speed
const DW_FRICTION = 320;    // Coulomb friction, units per second squared
const DW_REST = 0.26;       // restitution at the open stop
const DW_CLOSE_REST = 0.10; // restitution when it hits the cabinet shut
const DW_CATCH_ZONE = 5;    // the catch only takes the last few units
const DW_CATCH_K = 3200;
const DW_CATCH_C = 96;
const DW_KNOCK_HZ = 21;     // the panel's ring, Hz
const DW_KNOCK_DECAY = 15;  // per second
const DW_CAB_HZ = 7;        // the cabinet rocking on its feet, Hz
const DW_CAB_DECAY = 5.5;
const DW_V_MAX = 400;       // nothing legitimate moves faster than this
const DW_SUB = 1 / 240;     // physics substep

/** Rows of controls on the drawer's floor. */
export const DW_ROWS = 3;
export const DW_ROW_V = [0.21, 0.5, 0.79];

export type DwGrad = { x0: number; y0: number; x1?: number; y1?: number; radial?: boolean; radius?: number; stops: [number, string][] };
export type DwXform = { rot?: number; sx?: number; sy?: number; px?: number; py?: number; ox: number; oy: number };

export type DwMark =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: string | DwGrad; stroke?: string; sw?: number; alpha?: number; xf?: DwXform }
  | { k: 'circ'; x: number; y: number; r: number; fill?: string | DwGrad; stroke?: string; sw?: number; alpha?: number; xf?: DwXform }
  | { k: 'path'; d: string; fill?: string | DwGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: DwXform }
  | { k: 'poly'; pts: number[]; fill?: string | DwGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: DwXform };

export type DwSim = {
  /** Sim clock, seconds. */
  t: number;
  /** How far the drawer is out, scene units, 0 closed to DW_TRAVEL. */
  x: number;
  v: number;
  /** The finger is down and setting the target. */
  held: boolean;
  /** Where the finger has asked the drawer to be. */
  target: number;
  /** Knock and cabinet rock, both decaying. */
  knockT: number;
  knockAmp: number;
  cabShake: number;
  /** The panel's own state, because it is a surface, not a picture. */
  toggle: boolean;
  segment: number;
  slider: number;
  /** The last control touched, for the accessible text and for tests. */
  touched: string;
};

export function dwCreate(): DwSim {
  return { t: 0, x: 0, v: 0, held: false, target: 0, knockT: 0, knockAmp: 0, cabShake: 0, toggle: true, segment: 0, slider: 0.45, touched: '' };
}

export const dwOpen = (s: DwSim) => Math.max(0, Math.min(1, s.x / DW_TRAVEL));

/** The finger asks for a position; it does not set one. */
export function dwSetTarget(s: DwSim, target: number) {
  s.held = true;
  s.target = Math.max(0, Math.min(DW_TRAVEL, target));
}

export function dwGrab(s: DwSim) {
  s.held = true;
  s.target = s.x;
}

export function dwRelease(s: DwSim) {
  s.held = false;
}

/** One physics step. Substepped, so a slow frame cannot let the drawer through
 * its stop. */
export function dwStep(s: DwSim, dt: number) {
  const span = Math.max(0, Math.min(0.05, dt));
  let left = span;
  while (left > 1e-6) {
    const h = Math.min(DW_SUB, left);
    left -= h;
    dwSubstep(s, h);
  }
  s.t += span;
  const k = Math.exp(-DW_KNOCK_DECAY * span);
  s.knockAmp = s.knockAmp > 0.002 ? s.knockAmp * k : 0;
  s.knockT += span;
  s.cabShake = s.cabShake > 0.002 ? s.cabShake * Math.exp(-DW_CAB_DECAY * span) : 0;
}

function dwSubstep(s: DwSim, h: number) {
  let a = 0;
  if (s.held) {
    a = DW_K * (s.target - s.x) - DW_C * s.v;
  } else {
    const catching = s.x < DW_CATCH_ZONE && s.v <= 1;
    if (catching) a += DW_CATCH_K * (0 - s.x) - DW_CATCH_C * s.v;
    // Coulomb friction: it holds the drawer where it was left, and it is the
    // reason a drawer does not slide home on its own.
    if (Math.abs(s.v) > 0.5) a -= Math.sign(s.v) * DW_FRICTION;
    else if (Math.abs(a) < DW_FRICTION) {
      s.v = 0;
      a = 0;
    }
  }
  s.v = Math.max(-DW_V_MAX, Math.min(DW_V_MAX, s.v + a * h));
  s.x += s.v * h;

  if (s.x >= DW_TRAVEL) {
    const impact = s.v;
    s.x = DW_TRAVEL;
    if (impact > 0) {
      // a fast arrival hits the stop and rebounds; pressing slowly against it
      // just rests there, which is what a real runner does.
      if (impact > 12) {
        s.v = -impact * DW_REST;
        dwKnock(s, impact / 120);
      } else s.v = 0;
    }
  } else if (s.x <= 0) {
    const impact = -s.v;
    s.x = 0;
    if (impact > 0) {
      if (impact > 12) {
        s.v = impact * DW_CLOSE_REST;
        dwKnock(s, impact / 260);
      } else s.v = 0;
    }
  }
}

function dwKnock(s: DwSim, amount: number) {
  if (amount <= 0.03) return;
  s.knockAmp = Math.min(1.6, Math.max(s.knockAmp, amount));
  s.knockT = 0;
  s.cabShake = Math.min(1, Math.max(s.cabShake, amount * 0.8));
}

/* ------------------------------------------------------------------ geometry */

export type DwInterior = { bl: [number, number]; br: [number, number]; fl: [number, number]; fr: [number, number]; top: number };

/** The floor of the drawer, as a trapezoid: the back edge sits inside the
 * opening, the front edge rides with the panel. */
export function dwInterior(s: DwSim): DwInterior {
  const f = dwOpen(s);
  const fl = DW_FRONT.x0 - DW_GROW_X * f + 8;
  const fr = DW_FRONT.x1 + DW_GROW_X * f - 8;
  const top = Math.max(DW_OPEN.y0 + 2, DW_FRONT.y0 + DW_TRAVEL * f - 2);
  return { bl: [DW_OPEN.x0 + 4, DW_OPEN.y0 + 2], br: [DW_OPEN.x1 - 4, DW_OPEN.y0 + 2], fl: [fl, top], fr: [fr, top], top };
}

/** Bilinear point on the drawer floor: u across, v from the back edge to the front. */
export function dwPoint(i: DwInterior, u: number, v: number): [number, number] {
  const lx = i.bl[0] + (i.fl[0] - i.bl[0]) * v;
  const ly = i.bl[1] + (i.fl[1] - i.bl[1]) * v;
  const rx = i.br[0] + (i.fr[0] - i.br[0]) * v;
  const ry = i.br[1] + (i.fr[1] - i.br[1]) * v;
  return [lx + (rx - lx) * u, ly + (ry - ly) * u];
}

function dwQuad(i: DwInterior, u0: number, v0: number, u1: number, v1: number): number[] {
  const a = dwPoint(i, u0, v0);
  const b = dwPoint(i, u1, v0);
  const c = dwPoint(i, u1, v1);
  const d = dwPoint(i, u0, v1);
  return [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]];
}

function dwRoundQuad(i: DwInterior, u0: number, v0: number, u1: number, v1: number, rad: number): string {
  const p = dwQuad(i, u0, v0, u1, v1);
  const ax = p[0], ay = p[1], bx = p[2], by = p[3], cx = p[4], cy = p[5], dx = p[6], dy = p[7];
  const r = Math.max(0, Math.min(rad, Math.abs(bx - ax) / 2, Math.abs(dy - ay) / 2));
  return (
    `M ${ax + r} ${ay} L ${bx - r} ${by} Q ${bx} ${by} ${bx} ${by + r}` +
    ` L ${cx} ${cy - r} Q ${cx} ${cy} ${cx - r} ${cy}` +
    ` L ${dx + r} ${dy} Q ${dx} ${dy} ${dx} ${dy - r}` +
    ` L ${ax} ${ay + r} Q ${ax} ${ay} ${ax + r} ${ay} Z`
  );
}

/* ------------------------------------------------------------------ the wood */

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Grain for a board, as vertical paths in local coordinates. Deterministic, so
 * the grain does not crawl while the drawer moves. */
export function dwGrain(seed: number, w: number, h: number, count = 11): string[] {
  const rnd = prng(seed);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = w * (0.06 + 0.88 * rnd());
    const amp = w * (0.01 + 0.035 * rnd());
    const y0 = -h * 0.02;
    const y1 = h * 1.02;
    const x1 = x + (rnd() - 0.5) * w * 0.05;
    out.push(
      `M ${x.toFixed(2)} ${y0.toFixed(2)} C ${(x + amp).toFixed(2)} ${(h * 0.34).toFixed(2)} ` +
        `${(x - amp).toFixed(2)} ${(h * 0.68).toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`
    );
  }
  return out;
}

const CAB_GRAIN = dwGrain(17, DW_CAB.x1 - DW_CAB.x0, DW_CAB.y1 - DW_CAB.y0, 24);
const FRONT_GRAIN = dwGrain(41, DW_FRONT.x1 - DW_FRONT.x0, DW_FRONT.y1 - DW_FRONT.y0, 22);
const FRONT_LIGHT = dwGrain(97, DW_FRONT.x1 - DW_FRONT.x0, DW_FRONT.y1 - DW_FRONT.y0, 9);
const FLOOR_GRAIN = dwGrain(73, 200, 90, 7);

const STAGE: DwGrad = { x0: 0, y0: 0, x1: 60, y1: DW_H, stops: [[0, '#faf7ef'], [1, '#eae3d3']] };
const OAK: DwGrad = { x0: DW_CAB.x0, y0: 0, x1: DW_CAB.x1, y1: 0, stops: [[0, '#d3a870'], [0.45, '#c3945c'], [1, '#a87c48']] };
const OAK_V: DwGrad = { x0: 0, y0: DW_CAB.y0, x1: 0, y1: DW_CAB.y1, stops: [[0, '#dcb47e'], [0.6, '#c99a62'], [1, '#b58753']] };
const FRONT_WOOD: DwGrad = { x0: DW_FRONT.x0, y0: DW_FRONT.y0, x1: DW_FRONT.x1, y1: DW_FRONT.y1, stops: [[0, '#e3ba82'], [0.35, '#cfa066'], [0.75, '#bd8c53'], [1, '#a5783f']] };
const CARCASS: DwGrad = { x0: DW_CAB.x0, y0: 0, x1: DW_CAB.x1, y1: 0, stops: [[0, '#b98c58'], [0.5, '#ab7d4a'], [1, '#96693c']] };
const CAVITY: DwGrad = { x0: 0, y0: DW_OPEN.y0, x1: 0, y1: DW_OPEN.y1, stops: [[0, '#2a1c10'], [0.5, '#3a2716'], [1, '#241708']] };

/* ------------------------------------------------------------------ drawing */

export function dwScene(s: DwSim): { marks: DwMark[] } {
  const marks: DwMark[] = [];
  const f = dwOpen(s);
  const i = dwInterior(s);
  const knock = s.knockAmp > 0 ? s.knockAmp * Math.sin(2 * Math.PI * DW_KNOCK_HZ * s.knockT) : 0;
  const rock = s.cabShake > 0 ? s.cabShake * Math.sin(2 * Math.PI * DW_CAB_HZ * s.t) : 0;
  const cab = (n: number) => n + rock * 1.1;
  const bl = i.bl, br = i.br, fl = i.fl, fr = i.fr;
  const depth = Math.max(0, i.top - bl[1]);

  // the room: a wall, a floor, and the light coming in from the left
  const FLOOR_Y = 296;
  marks.push({ k: 'rect', x: 0, y: 0, w: DW_W, h: DW_H, r: 18, fill: STAGE });
  marks.push({ k: 'circ', x: 62, y: 24, r: 150, fill: { x0: 62, y0: 24, radial: true, radius: 150, stops: [[0, '#fffdf6'], [1, '#fffdf600']] }, alpha: 0.75 });
  marks.push({ k: 'rect', x: 0, y: FLOOR_Y, w: DW_W, h: DW_H - FLOOR_Y, fill: { x0: 0, y0: FLOOR_Y, x1: 0, y1: DW_H, stops: [[0, '#d9c9ab'], [0.25, '#cfbd9d'], [1, '#bda98a']] } });
  for (let k = 0; k < 7; k++) {
    const fy = FLOOR_Y + 8 + k * 14;
    marks.push({ k: 'rect', x: 0, y: fy, w: DW_W, h: 0.8, fill: '#8f7a58', alpha: 0.10 });
  }
  marks.push({ k: 'rect', x: 0, y: FLOOR_Y - 9, w: DW_W, h: 9, fill: { x0: 0, y0: FLOOR_Y - 9, x1: 0, y1: FLOOR_Y, stops: [[0, '#efe6d2'], [1, '#cdbb9b']] } });
  marks.push({ k: 'rect', x: 0, y: FLOOR_Y - 1, w: DW_W, h: 2, fill: '#8f7a58', alpha: 0.25 });
  marks.push({ k: 'rect', x: DW_CAB.x0 - 6, y: DW_CAB.y1 - 6, w: DW_CAB.x1 - DW_CAB.x0 + 26, h: 34, r: 17, fill: '#6b5330', alpha: 0.16 });
  marks.push({ k: 'rect', x: DW_CAB.x0 + 6, y: DW_CAB.y1 - 10, w: DW_CAB.x1 - DW_CAB.x0 - 6, h: 22, r: 11, fill: '#5a4526', alpha: 0.20 });

  // carcass, a shade darker than the drawer front so the front reads as its own board
  marks.push({ k: 'rect', x: cab(DW_CAB.x0), y: DW_CAB.y0, w: DW_CAB.x1 - DW_CAB.x0, h: DW_CAB.y1 - DW_CAB.y0, r: DW_CAB.r, fill: CARCASS });
  for (const d of CAB_GRAIN) marks.push({ k: 'path', d, stroke: '#5a3b1c', sw: 1.7, alpha: 0.15, xf: { ox: cab(DW_CAB.x0), oy: DW_CAB.y0 } });

  // the cavity: a dark box with a back wall and its own shadow
  marks.push({ k: 'rect', x: cab(DW_OPEN.x0), y: DW_OPEN.y0, w: DW_OPEN.x1 - DW_OPEN.x0, h: DW_OPEN.y1 - DW_OPEN.y0, r: 3, fill: CAVITY });
  marks.push({ k: 'rect', x: cab(DW_OPEN.x0), y: DW_OPEN.y0, w: DW_OPEN.x1 - DW_OPEN.x0, h: 14, r: 3, fill: '#150d06', alpha: 0.8 });

  // the drawer box: two side walls, a front lip and the floor
  const wallL = [cab(bl[0] - 7), bl[1], cab(bl[0]), bl[1], cab(fl[0]), fl[1], cab(fl[0] - 7), fl[1]];
  const wallR = [cab(br[0]), br[1], cab(br[0] + 7), br[1], cab(fr[0] + 7), fr[1], cab(fr[0]), fr[1]];
  marks.push({ k: 'poly', pts: wallL, fill: '#7d5730' });
  marks.push({ k: 'poly', pts: wallR, fill: '#6a4826' });
  const floorGrad: DwGrad = { x0: 0, y0: bl[1], x1: 0, y1: fl[1], stops: [[0, '#6f4b28'], [0.35, '#a67a49'], [1, '#d3a86f']] };
  marks.push({ k: 'poly', pts: [cab(bl[0]), bl[1], cab(br[0]), br[1], cab(fr[0]), fr[1], cab(fl[0]), fl[1]], fill: floorGrad });
  for (let g = 0; g < FLOOR_GRAIN.length; g++) {
    const u = 0.08 + 0.84 * (g / Math.max(1, FLOOR_GRAIN.length - 1));
    const a = dwPoint(i, u, 0.02);
    const b = dwPoint(i, u, 0.98);
    marks.push({ k: 'path', d: `M ${cab(a[0]).toFixed(1)} ${a[1].toFixed(1)} L ${cab(b[0]).toFixed(1)} ${b[1].toFixed(1)}`, stroke: '#3c2610', sw: 0.8, alpha: 0.10 });
  }
  // the front lip of the box, and the dark under the back wall
  marks.push({ k: 'poly', pts: [cab(fl[0]), fl[1], cab(fr[0]), fr[1], cab(fr[0]), fl[1] + 7, cab(fl[0]), fl[1] + 7], fill: '#8a6034' });
  marks.push({ k: 'poly', pts: [cab(fl[0]), fl[1] + 7, cab(fr[0]), fr[1] + 7, cab(fr[0]), fl[1] + 9, cab(fl[0]), fl[1] + 9], fill: '#3c2610', alpha: 0.35 });
  marks.push({ k: 'poly', pts: [cab(bl[0]), bl[1], cab(br[0]), br[1], cab(br[0]), bl[1] + Math.min(12, depth * 0.16), cab(bl[0]), bl[1] + Math.min(12, depth * 0.16)], fill: '#1c1208', alpha: 0.5 });

  // the panel's contents, only worth drawing once there is room to see them
  if (depth > 12) dwControls(marks, s, i, cab);

  // the top board of the cabinet, a plank sitting proud of the carcass
  marks.push({ k: 'rect', x: cab(DW_CAB.x0 - 6), y: DW_CAB.y0 - 10, w: DW_CAB.x1 - DW_CAB.x0 + 12, h: 14, r: 3, fill: { x0: 0, y0: DW_CAB.y0 - 10, x1: 0, y1: DW_CAB.y0 + 4, stops: [[0, '#dcb37c'], [1, '#b8894f']] } });
  marks.push({ k: 'rect', x: cab(DW_CAB.x0 - 6), y: DW_CAB.y0 - 10, w: DW_CAB.x1 - DW_CAB.x0 + 12, h: 2, r: 1, fill: '#f8e0b8', alpha: 0.6 });
  marks.push({ k: 'rect', x: cab(DW_CAB.x0 - 6), y: DW_CAB.y0 + 2, w: DW_CAB.x1 - DW_CAB.x0 + 12, h: 3, r: 1.5, fill: '#4a3118', alpha: 0.28 });

  // the face frame: stiles and rails, with a chamfer on the outside and a seam inside
  const stile = DW_FRAME;
  const topRail = DW_OPEN.y0 - DW_CAB.y0;
  const botRail = DW_CAB.y1 - DW_OPEN.y1;
  dwBoard(marks, cab(DW_CAB.x0), DW_CAB.y0, stile, DW_CAB.y1 - DW_CAB.y0, 9);
  dwBoard(marks, cab(DW_CAB.x1 - stile), DW_CAB.y0, stile, DW_CAB.y1 - DW_CAB.y0, 29);
  dwBoard(marks, cab(DW_CAB.x0), DW_CAB.y0, DW_CAB.x1 - DW_CAB.x0, topRail, 47);
  dwBoard(marks, cab(DW_CAB.x0), DW_OPEN.y1, DW_CAB.x1 - DW_CAB.x0, botRail, 61);
  // the shadow the frame drops into the opening
  marks.push({ k: 'rect', x: cab(DW_OPEN.x0), y: DW_OPEN.y0, w: 2.5, h: depth, fill: '#241708', alpha: 0.4 });
  marks.push({ k: 'rect', x: cab(DW_OPEN.x1 - 2.5), y: DW_OPEN.y0, w: 2.5, h: depth, fill: '#241708', alpha: 0.4 });

  // the drawer front, nearer the viewer
  const fx = DW_FRONT.x0 - DW_GROW_X * f;
  const fy = DW_FRONT.y0 + DW_TRAVEL * f + knock;
  const fw = DW_FRONT.x1 - DW_FRONT.x0 + 2 * DW_GROW_X * f;
  const fh = DW_FRONT.y1 - DW_FRONT.y0 + DW_GROW_Y * f;
  marks.push({ k: 'rect', x: fx + 5, y: fy - 9, w: fw, h: 12, r: 6, fill: '#3a2716', alpha: 0.10 + 0.10 * f });
  // the shadow under the panel only appears once the panel is out in the room
  if (f > 0.02) {
    marks.push({ k: 'rect', x: fx + 7, y: fy + fh - 2 + 6 * f, w: fw, h: 16 * f + 4, r: 10, fill: '#5c4a30', alpha: 0.16 * f });
    marks.push({ k: 'rect', x: fx + 3, y: fy + fh - 5 + 5 * f, w: fw, h: 10 * f + 3, r: 7, fill: '#5c4a30', alpha: 0.14 * f });
  }
  marks.push({ k: 'rect', x: fx, y: fy, w: fw, h: fh, r: DW_FRONT.r, fill: FRONT_WOOD });
  const fxf: DwXform = { ox: fx, oy: fy, sx: fw / (DW_FRONT.x1 - DW_FRONT.x0), sy: fh / (DW_FRONT.y1 - DW_FRONT.y0) };
  for (const d of FRONT_GRAIN) marks.push({ k: 'path', d, stroke: '#5a3b1c', sw: 1.7, alpha: 0.15, xf: fxf });
  for (const d of FRONT_LIGHT) marks.push({ k: 'path', d, stroke: '#fbe8c8', sw: 2.6, alpha: 0.12, xf: fxf });
  marks.push({ k: 'rect', x: fx, y: fy, w: fw, h: 2.4, r: 1.2, fill: '#f8e0b8', alpha: 0.65 });
  marks.push({ k: 'rect', x: fx, y: fy + fh - 3.4, w: fw, h: 3.4, r: 1.7, fill: '#5c3f22', alpha: 0.42 });
  marks.push({ k: 'rect', x: fx + 1.4, y: fy + 2.4, w: 1.6, h: fh - 5, r: 0.8, fill: '#f8e0b8', alpha: 0.22 });
  marks.push({ k: 'rect', x: fx + fw - 3, y: fy + 2.4, w: 1.6, h: fh - 5, r: 0.8, fill: '#3c2610', alpha: 0.20 });
  marks.push({ k: 'rect', x: fx + 9, y: fy + 9, w: fw - 18, h: fh - 18, r: 4, stroke: '#3c2610', sw: 1.6, alpha: 0.16 });
  marks.push({ k: 'rect', x: fx + 9, y: fy + 10.6, w: fw - 18, h: fh - 18, r: 4, stroke: '#f8e0b8', sw: 1.2, alpha: 0.18 });
  const pcy = fy + DW_PULL.y * (fh / (DW_FRONT.y1 - DW_FRONT.y0));
  marks.push({ k: 'rect', x: fx + fw / 2 - DW_PULL.w / 2, y: pcy - DW_PULL.h / 2, w: DW_PULL.w, h: DW_PULL.h, r: DW_PULL.r, fill: { x0: 0, y0: pcy - DW_PULL.h / 2, x1: 0, y1: pcy + DW_PULL.h / 2, stops: [[0, '#2f1d0b'], [1, '#6b4a28']] } });
  marks.push({ k: 'rect', x: fx + fw / 2 - DW_PULL.w / 2, y: pcy + DW_PULL.h / 2 - 2, w: DW_PULL.w, h: 2, r: 1, fill: '#e8c79a', alpha: 0.45 });

  return { marks };
}

function dwBoard(marks: DwMark[], x: number, y: number, w: number, h: number, seed: number) {
  marks.push({ k: 'rect', x, y, w, h, r: 2, fill: OAK_V });
  const g = dwGrain(seed, w, h, 9);
  for (const d of g) marks.push({ k: 'path', d, stroke: '#5a3b1c', sw: 1.5, alpha: 0.13, xf: { ox: x, oy: y } });
  marks.push({ k: 'rect', x, y, w, h: 1.6, r: 0.8, fill: '#f2d8ad', alpha: 0.45 });
  marks.push({ k: 'rect', x, y, w: 1.4, h, r: 0.7, fill: '#f2d8ad', alpha: 0.3 });
}

/** The panel inside the drawer: a toggle, a segmented choice and a slider, all
 * drawn in the drawer's own plane so they sit on the floor rather than on top
 * of the picture. */
function dwControls(marks: DwMark[], s: DwSim, i: DwInterior, cab: (n: number) => number) {
  const quad = (u0: number, u1: number, v0: number, v1: number): number[] => {
    const p = dwQuad(i, u0, v0, u1, v1);
    return [cab(p[0]), p[1], cab(p[2]), p[3], cab(p[4]), p[5], cab(p[6]), p[7]];
  };
  // an ellipse lying on the drawer floor, for anything turned
  const oval = (u: number, v: number, ru: number, rv: number): string => {
    const c = dwPoint(i, u, v);
    const a = dwPoint(i, u + ru, v);
    const b = dwPoint(i, u, v + rv);
    const rx = Math.abs(a[0] - c[0]);
    const ry = Math.abs(b[1] - c[1]);
    const cx = cab(c[0]);
    return `M ${(cx - rx).toFixed(2)} ${c[1].toFixed(2)} a ${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(2 * rx).toFixed(2)} 0 a ${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(-2 * rx).toFixed(2)} 0 Z`;
  };

  // the maker's plate: a brass strip let into the floor, with the burn marks of
  // a stamping iron rather than a row of text
  const plate = dwQuad(i, 0.06, 0.46, 0.44, 0.56);
  marks.push({ k: 'poly', pts: [cab(plate[0]), plate[1], cab(plate[2]), plate[3], cab(plate[4]), plate[5], cab(plate[6]), plate[7]], fill: '#b08a44' });
  marks.push({ k: 'poly', pts: [cab(plate[0]), plate[1], cab(plate[2]), plate[3], cab(plate[4]), plate[5], cab(plate[6]), plate[7]], fill: '#f0d9a4', alpha: 0.18 });
  for (let k = 0; k < 4; k++) {
    const u0 = 0.1 + 0.08 * k;
    const burn = dwQuad(i, u0, 0.485, u0 + 0.045, 0.535);
    marks.push({ k: 'poly', pts: [cab(burn[0]), burn[1], cab(burn[2]), burn[3], cab(burn[4]), burn[5], cab(burn[6]), burn[7]], fill: '#3a2610', alpha: 0.5 });
  }

  // a turned knob on the right: three notches, turned by the hand
  const knobU = 0.8;
  const knobV = 0.3;
  const kc = dwPoint(i, knobU, knobV);
  marks.push({ k: 'path', d: oval(knobU, knobV, 0.085, 0.2), fill: '#2a1a08', alpha: 0.28 });
  marks.push({ k: 'path', d: oval(knobU, knobV, 0.078, 0.185), fill: { x0: kc[0] - 12, y0: 0, x1: kc[0] + 12, y1: 0, stops: [[0, '#e0b983'], [0.45, '#c1915a'], [1, '#8d6231']] } });
  marks.push({ k: 'path', d: oval(knobU, knobV, 0.055, 0.13), fill: '#a97c46', alpha: 0.85 });
  marks.push({ k: 'path', d: oval(knobU, knobV, 0.03, 0.07), fill: '#7d5730' });
  const notch = -0.9 + s.segment * 0.9;
  const kp = dwPoint(i, knobU + Math.cos(notch) * 0.055, knobV + Math.sin(notch) * 0.13);
  marks.push({ k: 'path', d: `M ${cab(kc[0]).toFixed(1)} ${kc[1].toFixed(1)} L ${cab(kp[0]).toFixed(1)} ${kp[1].toFixed(1)}`, stroke: '#3a2610', sw: 1.6, alpha: 0.55 });
  for (let k = 0; k < 3; k++) {
    const a = -0.9 + k * 0.9;
    const dp = dwPoint(i, knobU + Math.cos(a) * 0.098, knobV + Math.sin(a) * 0.23);
    marks.push({ k: 'path', d: oval(knobU + Math.cos(a) * 0.098, knobV + Math.sin(a) * 0.23, 0.012, 0.028), fill: k === s.segment ? '#efe0c2' : '#4a3320', alpha: k === s.segment ? 0.9 : 0.45 });
    void dp;
  }

  // a brass latch on the left: two positions, and it clicks between them
  const latchU = 0.18;
  const latchV = 0.3;
  const lq = dwQuad(i, latchU - 0.09, latchV - 0.12, latchU + 0.09, latchV + 0.12);
  marks.push({ k: 'poly', pts: [cab(lq[0]), lq[1], cab(lq[2]), lq[3], cab(lq[4]), lq[5], cab(lq[6]), lq[7]], fill: '#3a2610', alpha: 0.35 });
  const off = s.toggle ? 0.045 : -0.045;
  const bq = dwQuad(i, latchU - 0.075 + off, latchV - 0.085, latchU + 0.075 + off, latchV + 0.085);
  marks.push({ k: 'poly', pts: [cab(bq[0]), bq[1], cab(bq[2]), bq[3], cab(bq[4]), bq[5], cab(bq[6]), bq[7]], fill: '#c8a154' });
  marks.push({ k: 'poly', pts: [cab(bq[0]), bq[1], cab(bq[2]), bq[3], cab(bq[4]), bq[5], cab(bq[6]), bq[7]], fill: '#f6e3b4', alpha: 0.25 });
  const grip = dwQuad(i, latchU - 0.075 + off, latchV - 0.02, latchU + 0.075 + off, latchV + 0.02);
  marks.push({ k: 'poly', pts: [cab(grip[0]), grip[1], cab(grip[2]), grip[3], cab(grip[4]), grip[5], cab(grip[6]), grip[7]], fill: '#3a2610', alpha: 0.4 });

  // a lever on a brass runner at the front: the only thing with a track
  const railV = 0.76;
  const rail = dwQuad(i, 0.3, railV - 0.035, 0.94, railV + 0.035);
  marks.push({ k: 'poly', pts: [cab(rail[0]), rail[1], cab(rail[2]), rail[3], cab(rail[4]), rail[5], cab(rail[6]), rail[7]], fill: '#8a6a33', alpha: 0.55 });
  const track = dwQuad(i, 0.3, railV - 0.012, 0.94, railV + 0.012);
  marks.push({ k: 'poly', pts: [cab(track[0]), track[1], cab(track[2]), track[3], cab(track[4]), track[5], cab(track[6]), track[7]], fill: '#2a1a08', alpha: 0.45 });
  const lu = 0.3 + 0.64 * s.slider;
  const lc = dwPoint(i, lu, railV);
  marks.push({ k: 'path', d: oval(lu, railV, 0.06, 0.14), fill: '#2a1a08', alpha: 0.3 });
  marks.push({ k: 'path', d: oval(lu, railV, 0.052, 0.12), fill: { x0: lc[0] - 8, y0: 0, x1: lc[0] + 8, y1: 0, stops: [[0, '#dcb27a'], [1, '#a97c46']] } });
  marks.push({ k: 'path', d: oval(lu, railV, 0.02, 0.05), fill: '#7d5730' });
}

/* ------------------------------------------------------------------ the panel */

/** Which control a point on the drawer floor lands on, and what a press does to
 * it. Returns the control's name, or '' for a miss. */
export function dwPressAt(s: DwSim, x: number, y: number): string {
  const i = dwInterior(s);
  if (i.top - i.bl[1] < 8) return '';
  const v = (y - i.bl[1]) / (i.top - i.bl[1]);
  if (v < 0.02 || v > 0.98) return '';
  const lx = i.bl[0] + (i.fl[0] - i.bl[0]) * v;
  const rx = i.br[0] + (i.fr[0] - i.br[0]) * v;
  const u = (x - lx) / Math.max(1e-6, rx - lx);
  if (u < 0 || u > 1) return '';
  if (Math.abs(u - 0.8) < 0.13 && Math.abs(v - 0.3) < 0.22) {
    s.segment = (s.segment + 1) % 3;
    s.touched = `knob at the ${['first', 'second', 'third'][s.segment]} notch`;
    return 'knob';
  }
  if (Math.abs(u - 0.18) < 0.13 && Math.abs(v - 0.3) < 0.2) {
    s.toggle = !s.toggle;
    s.touched = `latch ${s.toggle ? 'over' : 'home'}`;
    return 'latch';
  }
  if (Math.abs(v - 0.76) < 0.14 && u > 0.26 && u < 0.96) {
    s.slider = Math.max(0, Math.min(1, (u - 0.3) / 0.64));
    s.touched = `lever ${Math.round(s.slider * 100)}% along its runner`;
    return 'lever';
  }
  return '';
}

/** A short sentence for the accessible label. */
export function dwDescribe(s: DwSim): string {
  const pct = Math.round(dwOpen(s) * 100);
  const row = s.touched ? ` Last touched: ${s.touched}.` : '';
  const notch = ['first', 'second', 'third'][s.segment];
  return `Drawer ${pct}% open. Knob at the ${notch} notch, latch ${s.toggle ? 'over' : 'home'}, lever ${Math.round(s.slider * 100)}% along its runner.${row}`;
}
