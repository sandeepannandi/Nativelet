/* Seismograph geometry, suspension dynamics and draw marks. No React, no Skia.
 *
 * The instrument is a horizontal seismometer on a spring-mounted shake table:
 *
 *   - The plinth is the ground. Your finger pulls it; let go and its own spring
 *     brings it back, so a flick of the table rings down like a real one.
 *   - A heavy mass hangs from the frame on a spring with a dashpot beside it.
 *     The frame moves with the ground, the mass lags behind it.
 *   - A stylus on the mass rests on a paper drum that turns at a fixed paper
 *     speed. What it draws is the mass's displacement relative to the frame,
 *     which is what a real seismometer records.
 *
 * The recorded signal obeys
 *
 *   x'' = -wn^2 x - 2 zeta wn x' - a_ground
 *
 * with x the mass relative to the frame and a_ground the frame's own
 * acceleration, so the pen tracks the hand below the natural frequency,
 * climbs towards a gain of 1/(2 zeta) at it, and goes quiet above it.
 */

export const SS_W = 320;
export const SS_H = 406;

/** Natural frequency of the suspension, radians per second (0.7 Hz). It sits
 * below anything a hand shakes at, which is how a real seismometer is built:
 * above it the mass stands still in space and the pen draws the ground, below
 * it the mass rides along and the pen has nothing to say. */
export const SS_WN = 2 * Math.PI * 0.7;
/** Damping ratio. Light enough to ring, heavy enough to settle. */
export const SS_ZETA = 0.12;
/** The plinth's own spring and damper against the table. */
export const SS_WF = 60;
export const SS_ZF = 1.0;
/** The hand's own bandwidth: the finger's request is carried at 12 Hz, about as
 * fast as a hand moves, so a pointer reporting once a frame cannot step the
 * ground. Far above the 0.7 Hz suspension, so the physics is untouched. */
export const SS_HAND = 2 * Math.PI * 12;

/** How far the ground can travel inside the frame, in scene units. Wide enough
 * that an ordinary hand shake never reaches the stop, because a plinth pinned
 * against its stop jolts the mass and would be read as the instrument. */
export const SS_GROUND_X = 22;
export const SS_GROUND_Y = 5.5;
/** Relative displacement and velocity stops, so a fling cannot blow up. */
export const SS_X_MAX = 34;
export const SS_V_MAX = 220;
/** The pen's stops, set at the edges of the paper band on the drum. */
export const SS_PEN_MAX = 32;
/** Pen travel per unit of relative displacement. */
export const SS_GAIN = 1;

/** Paper speeds the drum can run at, in scene units per second. */
export const SS_PAPER_SPEEDS = [3, 6, 12] as const;
export const SS_PAPER_DEFAULT = 1;

/** The paper drum. A cylinder turning about a vertical axis, seen from the front. */
export const SS_DRUM = { x: 238, y: 166, r: 56, top: 114, h: 104 };
/** Where the stylus meets the paper, measured down from the drum's top. */
export const SS_PEN_Y = 166;
/** The paper band on the drum, top and bottom. Beyond it the pen has nothing to write on. */
export const SS_PAPER_TOP = 134;
export const SS_PAPER_BOTTOM = 198;
/** Printed time marks every this many seconds of paper. */
export const SS_TIME_MARK = 5;

/** The plinth the whole instrument stands on. */
export const SS_PLINTH = { x: 20, y: 322, w: 280, h: 32, r: 8 };
/** Frame uprights and the cross beam the mass hangs from. */
export const SS_LEFT = { x: 38, y: 82, w: 12, h: 240 };
export const SS_RIGHT = { x: 270, y: 82, w: 12, h: 240 };
export const SS_BEAM = { x: 34, y: 82, w: 252, h: 16, r: 4 };
/** The mass at rest, its spring and its carriage rail. */
export const SS_MASS = { x: 104, y: 180, w: 62, h: 56, r: 8 };
export const SS_SPRING_TOP = 98;
export const SS_RAIL_Y = 272;
/** The dashpot that damps the mass. */
export const SS_POT = { x: 150, y: 254, w: 100, h: 28, r: 10 };

export type SsGrad = { x0: number; y0: number; x1?: number; y1?: number; radial?: boolean; radius?: number; stops: [number, string][] };
export type SsXform = { rot?: number; sx?: number; sy?: number; px?: number; py?: number; ox: number; oy: number };

export type SsMark =
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string | SsGrad; stroke?: string; sw?: number; alpha?: number; xf?: SsXform }
  | { k: "circ"; x: number; y: number; r: number; fill?: string | SsGrad; stroke?: string; sw?: number; alpha?: number; xf?: SsXform }
  | { k: "path"; d: string; fill?: string | SsGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: SsXform }
  | { k: "poly"; pts: number[]; fill?: string; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: SsXform };

/** One inked sample: paper distance behind the stylus, and the pen travel. */
export type SsPoint = { s: number; v: number };

export type SsSim = {
  /** Sim clock, seconds. */
  t: number;
  /** Ground (plinth) displacement and velocity, scene units. */
  gx: number;
  gy: number;
  gvx: number;
  gvy: number;
  /** Where the finger has asked the plinth to go, and where the hand has
   * actually carried it so far. A hand cannot teleport, so the request is
   * carried through a critically damped filter: without it a pointer that
   * reports once a frame would inject a step into the ground every frame. */
  reqX: number;
  reqY: number;
  tx: number;
  ty: number;
  tvx: number;
  tvy: number;
  held: boolean;
  /** Mass displacement relative to the frame, and its velocity. */
  x: number;
  vx: number;
  y: number;
  vy: number;
  /** Paper speed index into SS_PAPER_SPEEDS. */
  paperIdx: number;
  /** Total paper that has passed the stylus, scene units. */
  paperDist: number;
  /** The inked trace, newest last. */
  trace: SsPoint[];
  /** Largest pen travel since the sheet went on, for the caller to read. */
  peak: number;
  /** Frames the pen spent pinned at its stop, and whether it is pinned now. */
  pinned: number;
  atStop: boolean;
};

export function ssCreate(): SsSim {
  return {
    t: 0,
    gx: 0,
    gy: 0,
    gvx: 0,
    gvy: 0,
    reqX: 0,
    reqY: 0,
    tx: 0,
    ty: 0,
    tvx: 0,
    tvy: 0,
    held: false,
    x: 0,
    vx: 0,
    y: 0,
    vy: 0,
    paperIdx: SS_PAPER_DEFAULT,
    paperDist: 0,
    trace: [],
    peak: 0,
    pinned: 0,
    atStop: false,
  };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The finger takes the plinth. Coordinates are scene units from the middle. */
export function ssSetFinger(s: SsSim, dx: number, dy: number) {
  s.held = true;
  s.reqX = clamp(dx, -SS_GROUND_X * 2.4, SS_GROUND_X * 2.4);
  s.reqY = clamp(dy, -SS_GROUND_Y * 2.4, SS_GROUND_Y * 2.4);
}

/** The finger lets go. The plinth's own spring brings it home. */
export function ssReleaseFinger(s: SsSim) {
  s.held = false;
  s.reqX = 0;
  s.reqY = 0;
}

/** Choose a paper speed by index, 0 slow, 1 medium, 2 fast. */
export function ssSetPaper(s: SsSim, index: number) {
  s.paperIdx = clamp(Math.round(index), 0, SS_PAPER_SPEEDS.length - 1);
}

/** Paper speed in scene units per second. */
export function ssPaperSpeed(s: SsSim) {
  return SS_PAPER_SPEEDS[s.paperIdx];
}

/** Lift the stylus and put a fresh sheet on the drum. */
export function ssNewSheet(s: SsSim) {
  s.trace.length = 0;
  s.peak = 0;
  s.pinned = 0;
}

/** How long the paper currently in view covers, in seconds. */
export function ssWindowSeconds(s: SsSim) {
  return (Math.PI * SS_DRUM.r) / ssPaperSpeed(s);
}

/** Pen travel for a given relative displacement, in scene units. */
export function ssPenTravel(s: SsSim) {
  return clamp(SS_GAIN * s.x, -SS_PEN_MAX, SS_PEN_MAX);
}

const SUBSTEP = 1 / 480;
const MAX_SUBSTEPS = 48;

/** Advance the instrument. dt is wall seconds; it is clamped and substepped. */
export function ssStep(s: SsSim, dt: number) {
  const frame = clamp(Number.isFinite(dt) ? dt : 1 / 60, 0, 0.05);
  const n = Math.max(1, Math.min(MAX_SUBSTEPS, Math.ceil(frame / SUBSTEP)));
  const h = frame / n;
  const wn2 = SS_WN * SS_WN;
  const cMass = 2 * SS_ZETA * SS_WN;
  const wc2 = SS_HAND * SS_HAND;
  const cHand = 2 * SS_HAND;
  const wf2 = SS_WF * SS_WF;
  const cBase = 2 * SS_ZF * SS_WF;
  const speed = ssPaperSpeed(s);
  for (let i = 0; i < n; i++) {
    // The hand: the finger's request carried into the plinth at a rate a real
    // hand could manage, so the ground never jumps between frames.
    const handX = wc2 * (s.reqX - s.tx) - cHand * s.tvx;
    const handY = wc2 * (s.reqY - s.ty) - cHand * s.tvy;
    s.tvx += handX * h;
    s.tvy += handY * h;
    s.tx += s.tvx * h;
    s.ty += s.tvy * h;

    // The plinth: pulled towards the hand, or home when it is let go.
    let ax = wf2 * (s.tx - s.gx) - cBase * s.gvx;
    let ay = wf2 * (s.ty - s.gy) - cBase * s.gvy;
    s.gvx += ax * h;
    s.gvy += ay * h;
    s.gx += s.gvx * h;
    s.gy += s.gvy * h;
    if (s.gx > SS_GROUND_X) { s.gx = SS_GROUND_X; if (s.gvx > 0) s.gvx = 0; }
    if (s.gx < -SS_GROUND_X) { s.gx = -SS_GROUND_X; if (s.gvx < 0) s.gvx = 0; }
    if (s.gy > SS_GROUND_Y) { s.gy = SS_GROUND_Y; if (s.gvy > 0) s.gvy = 0; }
    if (s.gy < -SS_GROUND_Y) { s.gy = -SS_GROUND_Y; if (s.gvy < 0) s.gvy = 0; }

    // The mass, in coordinates relative to the frame it hangs in.
    const accX = -wn2 * s.x - cMass * s.vx - ax;
    const accY = -wn2 * s.y - cMass * s.vy - ay;
    s.vx = clamp(s.vx + accX * h, -SS_V_MAX, SS_V_MAX);
    s.vy = clamp(s.vy + accY * h, -SS_V_MAX, SS_V_MAX);
    s.x += s.vx * h;
    s.y += s.vy * h;
    if (s.x > SS_X_MAX) { s.x = SS_X_MAX; if (s.vx > 0) s.vx = 0; }
    if (s.x < -SS_X_MAX) { s.x = -SS_X_MAX; if (s.vx < 0) s.vx = 0; }
    if (s.y > SS_X_MAX) { s.y = SS_X_MAX; if (s.vy > 0) s.vy = 0; }
    if (s.y < -SS_X_MAX) { s.y = -SS_X_MAX; if (s.vy < 0) s.vy = 0; }

    // A blown-up frame is a dead instrument. Never let one through.
    if (!Number.isFinite(s.gx) || !Number.isFinite(s.gy) || !Number.isFinite(s.gvx) || !Number.isFinite(s.gvy) ||
        !Number.isFinite(s.x) || !Number.isFinite(s.vx) || !Number.isFinite(s.y) || !Number.isFinite(s.vy)) {
      s.gx = 0; s.gy = 0; s.gvx = 0; s.gvy = 0; s.x = 0; s.vx = 0; s.y = 0; s.vy = 0;
    }
    s.t += h;
    s.paperDist += speed * h;
  }

  // The pen: the drum carries the paper past it at a fixed speed, so every
  // sample's distance behind the stylus is paper speed times age, exactly.
  const travel = ssPenTravel(s);
  s.atStop = Math.abs(travel) >= SS_PEN_MAX - 1e-9;
  if (s.atStop) s.pinned += 1;
  s.peak = Math.max(s.peak, Math.abs(travel));
  s.trace.push({ s: s.paperDist, v: travel });
  const visible = Math.PI * SS_DRUM.r;
  const drop = s.trace.length > 1200 ? s.trace.length - 1200 : 0;
  if (drop) s.trace.splice(0, drop);
  while (s.trace.length && s.paperDist - s.trace[0].s > visible) s.trace.shift();
}

/** Angle on the drum for a paper distance behind the stylus. */
export function ssAngle(s: SsSim, sample: SsPoint) {
  return (s.paperDist - sample.s) / SS_DRUM.r;
}

/** Screen position of an inked sample on the drum, or null once it is out of view. */
export function ssTracePoint(s: SsSim, sample: SsPoint) {
  const th = ssAngle(s, sample);
  if (Math.abs(th) > Math.PI / 2 + 1e-9) return null;
  return { x: SS_DRUM.x + SS_DRUM.r * Math.sin(th), y: SS_PEN_Y + sample.v, depth: Math.cos(th) };
}

/* ---- drawing ------------------------------------------------------------
 * A drum seismograph of the kind that stood in observatories: a dark cast-iron
 * base, square-section steel posts bolted together, a heavy mass on a helical
 * spring, a vane dipping into a pan of oil for damping, and a smoked-paper
 * drum that a needle scratches a fine pale line through. One light, from the
 * upper left: top faces catch it, right and lower faces fall away, and every
 * shadow falls to the lower right. No gloss, no bevels, no gold.
 */

const INK_LIGHT = "#ece2c8";

const lin = (x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): SsGrad => ({ x0, y0, x1, y1, stops });
const rad = (x0: number, y0: number, radius: number, stops: [number, string][]): SsGrad => ({ x0, y0, radial: true, radius, stops });

const iron = (x0: number, y0: number, x1: number, y1: number): SsGrad =>
  lin(x0, y0, x1, y1, [[0, "#3c4045"], [0.26, "#2b2e32"], [0.62, "#1e2023"], [1, "#141619"]]);
const section = (x0: number, y0: number, x1: number, y1: number): SsGrad =>
  lin(x0, y0, x1, y1, [[0, "#767c83"], [0.16, "#585e65"], [0.52, "#3f444a"], [1, "#282b2f"]]);
const smoked = (x0: number, y0: number, x1: number, y1: number): SsGrad =>
  lin(x0, y0, x1, y1, [[0, "#3a3c41"], [0.32, "#2d2f34"], [0.7, "#232529"], [1, "#1a1c1f"]]);
const oil = (x0: number, y0: number, x1: number, y1: number): SsGrad =>
  lin(x0, y0, x1, y1, [[0, "#2b251b"], [0.4, "#1b1712"], [1, "#100e0a"]]);

function rect(x: number, y: number, w: number, h: number, r: number, fill: string | SsGrad, xf?: SsXform, alpha?: number): SsMark {
  return { k: "rect", x, y, w, h, r, fill, xf, alpha };
}
function line(d: string, stroke: string, sw: number, xf?: SsXform, alpha?: number, cap = "round"): SsMark {
  return { k: "path", d, stroke, sw, xf, alpha, cap };
}
function circ(x: number, y: number, r: number, fill: string | SsGrad, xf?: SsXform, alpha?: number): SsMark {
  return { k: "circ", x, y, r, fill, xf, alpha };
}
function poly(pts: number[], stroke: string, sw: number, xf?: SsXform, alpha?: number): SsMark {
  return { k: "poly", pts, stroke, sw, xf, alpha, cap: "round" };
}

function bolt(marks: SsMark[], x: number, y: number, r: number, xf: SsXform) {
  marks.push(circ(x, y, r, "#2a2c30", xf));
  marks.push(circ(x, y, r * 0.62, "#1b1d20", xf));
  marks.push({ k: "path", d: `M${(x - r * 0.5).toFixed(2)},${(y - r * 0.45).toFixed(2)} A${(r * 0.9).toFixed(2)},${(r * 0.9).toFixed(2)} 0 0 1 ${(x + r * 0.2).toFixed(2)},${(y - r * 0.85).toFixed(2)}`, stroke: "rgba(210,216,222,0.55)", sw: 0.9, xf });
}

function helix(x0: number, y0: number, x1: number, y1: number, turns: number, radius: number) {
  const front: number[] = [];
  const back: number[] = [];
  const total = Math.PI * 2 * turns;
  const cx = (x0 + x1) / 2;
  const step = 0.24;
  for (let a = 0; a <= total; a += step) {
    const t = a / total;
    const y = y0 + (y1 - y0) * t;
    const x = cx + radius * Math.sin(a);
    if (Math.cos(a) >= 0) front.push(x, y);
    else back.push(x, y);
  }
  return { front, back };
}

function tracePoints(s: SsSim) {
  const pts: number[] = [];
  const window = Math.PI * SS_DRUM.r;
  for (let i = 0; i < s.trace.length; i++) {
    const p = s.trace[i];
    const age = s.paperDist - p.s;
    if (age < 0 || age > window) continue;
    const th = age / SS_DRUM.r;
    pts.push(SS_DRUM.x + SS_DRUM.r * Math.sin(th), SS_PEN_Y + p.v);
  }
  return pts;
}

export type SsScene = { marks: SsMark[]; penY: number; traceLength: number };

export function ssScene(s: SsSim): SsScene {
  const marks: SsMark[] = [];
  const ground: SsXform = { ox: s.gx, oy: s.gy };
  const travel = ssPenTravel(s);
  const d = SS_DRUM;
  const left = d.x - d.r;
  const right = d.x + d.r;
  const baseTop = SS_PLINTH.y;

  marks.push(circ(150, 200, 205, rad(150, 200, 205, [[0, "rgba(255,250,236,0.75)"], [0.6, "rgba(255,250,236,0.22)"], [1, "rgba(255,250,236,0)"]])));
  marks.push({ k: "rect", x: SS_PLINTH.x + 6, y: baseTop + SS_PLINTH.h - 3, w: SS_PLINTH.w - 4, h: 16, r: 7, fill: "rgba(46,38,24,0.26)" });
  marks.push({ k: "rect", x: SS_PLINTH.x + 2, y: baseTop + SS_PLINTH.h - 1, w: SS_PLINTH.w - 2, h: 8, r: 4, fill: "rgba(46,38,24,0.14)" });

  marks.push(rect(SS_PLINTH.x, SS_PLINTH.y, SS_PLINTH.w, SS_PLINTH.h, 2, iron(SS_PLINTH.x, SS_PLINTH.y, SS_PLINTH.x, SS_PLINTH.y + SS_PLINTH.h), ground));
  marks.push(rect(SS_PLINTH.x + 1, SS_PLINTH.y + 1, SS_PLINTH.w - 2, 2, 1, "rgba(190,198,206,0.30)", ground));
  marks.push(rect(SS_PLINTH.x + 1, SS_PLINTH.y + SS_PLINTH.h - 4, SS_PLINTH.w - 2, 3, 1, "rgba(8,9,10,0.55)", ground));
  for (const bx of [SS_PLINTH.x + 10, SS_PLINTH.x + 30, SS_PLINTH.x + SS_PLINTH.w - 30, SS_PLINTH.x + SS_PLINTH.w - 10]) {
    bolt(marks, bx, SS_PLINTH.y + 9, 3.4, ground);
  }

  for (const post of [SS_LEFT, SS_RIGHT]) {
    marks.push(rect(post.x - 6, post.y + post.h - 10, post.w + 12, 10, 1, iron(post.x - 6, post.y + post.h - 10, post.x - 6, post.y + post.h), ground));
    bolt(marks, post.x - 2, post.y + post.h - 5, 2.4, ground);
    bolt(marks, post.x + post.w + 2, post.y + post.h - 5, 2.4, ground);
    marks.push(rect(post.x, post.y, post.w, post.h, 0, section(post.x, post.y, post.x + post.w, post.y), ground));
    marks.push(rect(post.x, post.y, 1.6, post.h, 0, "rgba(214,220,226,0.28)", ground));
    marks.push(rect(post.x + post.w - 1.6, post.y, 1.6, post.h, 0, "rgba(6,7,8,0.5)", ground));
    marks.push(rect(post.x - 5, post.y + 4, post.w + 10, 8, 1, iron(post.x - 5, post.y + 4, post.x - 5, post.y + 12), ground));
    bolt(marks, post.x + post.w / 2, post.y + 8, 2.2, ground);
  }

  marks.push(rect(SS_BEAM.x + 2, SS_BEAM.y + SS_BEAM.h, SS_BEAM.w - 4, 5, 2, "rgba(8,9,11,0.35)", ground));
  marks.push(rect(SS_BEAM.x, SS_BEAM.y, SS_BEAM.w, SS_BEAM.h, 1, section(SS_BEAM.x, SS_BEAM.y, SS_BEAM.x, SS_BEAM.y + SS_BEAM.h), ground));
  marks.push(rect(SS_BEAM.x + 1, SS_BEAM.y + 1, SS_BEAM.w - 2, 2, 0.5, "rgba(214,220,226,0.34)", ground));
  marks.push(rect(SS_BEAM.x + 1, SS_BEAM.y + SS_BEAM.h - 2, SS_BEAM.w - 2, 2, 0.5, "rgba(6,7,8,0.5)", ground));
  for (const gx of [SS_BEAM.x + 14, SS_BEAM.x + SS_BEAM.w - 14, SS_MASS.x]) bolt(marks, gx, SS_BEAM.y + SS_BEAM.h / 2, 2.8, ground);

  marks.push(rect(56, SS_RAIL_Y - 2, 196, 5, 0.5, section(56, SS_RAIL_Y - 2, 56, SS_RAIL_Y + 3), ground));
  marks.push(rect(57, SS_RAIL_Y - 1.6, 194, 1.2, 0.5, "rgba(214,220,226,0.30)", ground));
  for (const cx2 of [62, 246]) {
    marks.push(rect(cx2 - 5, SS_RAIL_Y - 6, 10, 13, 1, iron(cx2 - 5, SS_RAIL_Y - 6, cx2 - 5, SS_RAIL_Y + 7), ground));
    bolt(marks, cx2, SS_RAIL_Y, 1.9, ground);
  }

  const panX = 150;
  const panY = 294;
  const panW = 100;
  const panH = 26;
  marks.push(rect(panX - 2, panY + panH - 4, panW + 4, 8, 2, "rgba(40,32,20,0.20)", ground));
  marks.push(rect(panX, panY, panW, panH, 2, iron(panX, panY, panX, panY + panH), ground));
  marks.push(rect(panX + 1, panY + 1, panW - 2, 1.6, 0.8, "rgba(206,213,220,0.34)", ground));
  marks.push(rect(panX + 3, panY + 4, panW - 6, panH - 8, 3, oil(panX, panY + 4, panX, panY + panH - 4), ground));
  marks.push({ k: "path", d: `M${panX + 6},${panY + 6} Q${panX + panW / 2},${panY + 2} ${panX + panW - 6},${panY + 6}`, stroke: "rgba(180,150,96,0.35)", sw: 1.2, xf: ground });

  const carX = SS_MASS.x + s.x;
  marks.push(rect(carX - 12, SS_RAIL_Y - 8, 24, 16, 1.5, iron(carX - 12, SS_RAIL_Y - 8, carX - 12, SS_RAIL_Y + 8), ground));
  marks.push(rect(carX - 11, SS_RAIL_Y - 7, 22, 1.6, 0.8, "rgba(206,213,220,0.30)", ground));
  bolt(marks, carX, SS_RAIL_Y, 2.2, ground);
  marks.push(rect(carX - 2.2, SS_RAIL_Y - 28, 4.4, 20, 0.5, section(carX - 2.2, SS_RAIL_Y - 28, carX + 2.2, SS_RAIL_Y - 8), ground));
  marks.push(rect(carX - 5.5, SS_RAIL_Y + 6, 11, 34, 0.5, lin(carX - 5.5, 0, carX + 5.5, 0, [[0, "#6d737a"], [0.4, "#4a4f55"], [1, "#2a2d31"]]), ground));
  marks.push(rect(carX - 5.5, SS_RAIL_Y + 6, 1.3, 34, 0.5, "rgba(214,220,226,0.45)", ground));
  marks.push(rect(carX - 5.5, SS_RAIL_Y + 34, 11, 6, 0.5, "#202327", ground));

  const mx = SS_MASS.x + s.x;
  const my = SS_MASS.y + s.y;
  const mw = SS_MASS.w;
  const mh = SS_MASS.h;
  marks.push(rect(mx - mw / 2 + 4, my + mh / 2 - 2, mw - 6, 8, 3, "rgba(40,34,22,0.28)", ground));
  marks.push(rect(mx - mw / 2, my - mh / 2, mw, mh, 2, lin(mx - mw / 2, my - mh / 2, mx + mw / 2, my + mh / 2, [[0, "#4a4f55"], [0.22, "#33373c"], [0.6, "#22252a"], [1, "#131518"]]), ground));
  marks.push(rect(mx - mw / 2 + 1, my - mh / 2 + 1, mw - 2, 3.2, 0.6, "rgba(224,230,236,0.55)", ground));
  marks.push({ k: "path", d: `M${(mx - mw / 2 + 1).toFixed(2)},${(my + mh / 2 - 1).toFixed(2)} L${(mx - mw / 2 + 1).toFixed(2)},${(my - mh / 2 + 1).toFixed(2)} L${(mx + mw / 2 - 1).toFixed(2)},${(my - mh / 2 + 1).toFixed(2)}`, stroke: "rgba(226,232,238,0.5)", sw: 1.1, xf: ground });
  marks.push({ k: "path", d: `M${(mx + mw / 2 - 1).toFixed(2)},${(my - mh / 2 + 1).toFixed(2)} L${(mx + mw / 2 - 1).toFixed(2)},${(my + mh / 2 - 1).toFixed(2)} L${(mx - mw / 2 + 1).toFixed(2)},${(my + mh / 2 - 1).toFixed(2)}`, stroke: "rgba(6,7,8,0.65)", sw: 1.2, xf: ground });
  marks.push(rect(mx - mw / 2 + 1, my - mh / 2 + 10, mw - 2, 1.6, 0.5, "rgba(8,9,10,0.45)", ground));
  marks.push(rect(mx - mw / 2 + 1, my + mh / 2 - 3, mw - 2, 2, 0.6, "rgba(6,7,8,0.55)", ground));
  marks.push(rect(mx - 8, my - mh / 2 - 5, 16, 7, 1.5, section(mx - 8, my - mh / 2 - 5, mx - 8, my - mh / 2 + 2), ground));
  bolt(marks, mx, my - mh / 2 - 1.5, 1.8, ground);

  const helixTop = SS_SPRING_TOP + 2;
  const helixBottom = my - mh / 2 - 6;
  const coil = helix(SS_MASS.x, helixTop, mx, helixBottom, 11, 9);
  if (coil.back.length >= 4) marks.push(poly(coil.back, "#2b2e31", 1.7, ground));
  if (coil.front.length >= 4) marks.push(poly(coil.front, "#8b9198", 1.7, ground));
  marks.push(rect(mx - 7, helixBottom - 1, 14, 4, 1, "#43474c", ground));

  marks.push(rect(left - 2, d.top + d.h - 2, d.r * 2 + 4, 8, 2, "rgba(40,34,22,0.22)", ground));
  marks.push(rect(left, d.top, d.r * 2, d.h, 2, lin(left, d.top, right, d.top, [[0, "#0a0b0d"], [0.16, "#2a2d32"], [0.42, "#191b1f"], [0.72, "#101216"], [1, "#07080a"]]), ground));
  marks.push(rect(left + 2, SS_PAPER_TOP, d.r * 2 - 4, SS_PAPER_BOTTOM - SS_PAPER_TOP, 0, smoked(left, SS_PAPER_TOP, right, SS_PAPER_BOTTOM), ground));
  marks.push(rect(left + 2, SS_PAPER_TOP, d.r * 2 - 4, SS_PAPER_BOTTOM - SS_PAPER_TOP, 0, lin(left, 0, right, 0, [[0, "rgba(0,0,0,0.55)"], [0.14, "rgba(255,255,255,0.05)"], [0.34, "rgba(255,255,255,0.13)"], [0.6, "rgba(0,0,0,0.05)"], [0.88, "rgba(0,0,0,0.30)"], [1, "rgba(0,0,0,0.60)"]]), ground));

  for (const rimY of [d.top + 1, d.top + d.h - 1]) {
    const isTop = rimY === d.top + 1;
    marks.push({ k: "path", d: `M${left - 1},${rimY} A${d.r + 1},${7} 0 0 1 ${right + 1},${rimY}`, stroke: "#1b1d20", sw: 5, xf: ground });
    marks.push({ k: "path", d: `M${left + 2},${rimY - 1} A${d.r - 2},${6} 0 0 1 ${right - 2},${rimY - 1}`, stroke: isTop ? "rgba(196,203,210,0.45)" : "rgba(120,126,132,0.22)", sw: 1.2, xf: ground });
  }

  const speed = ssPaperSpeed(s);
  const spacing = SS_TIME_MARK * speed;
  const window = Math.PI * d.r;
  const marksInView = Math.ceil(window / spacing) + 1;
  const base = Math.floor(s.paperDist / spacing) * spacing;
  for (let k = 0; k <= marksInView; k++) {
    const sMark = base - k * spacing;
    const age = s.paperDist - sMark;
    if (age < 0 || age > window) continue;
    const th = age / d.r;
    const x = d.x + d.r * Math.sin(th);
    const alpha = 0.30 * Math.max(0, Math.cos(th));
    const major = Math.round(sMark / spacing) % 6 === 0;
    marks.push({ k: "path", d: `M${x.toFixed(2)},${SS_PAPER_TOP + 2} L${x.toFixed(2)},${SS_PAPER_BOTTOM - 2}`, stroke: "rgba(226,220,200,0.9)", sw: major ? 0.9 : 0.6, alpha, xf: ground });
  }
  marks.push({ k: "path", d: `M${left + 2},${SS_PEN_Y} L${right - 2},${SS_PEN_Y}`, stroke: "rgba(226,220,200,0.7)", sw: 0.6, alpha: 0.3, xf: ground });

  const pts = tracePoints(s);
  if (pts.length >= 4) {
    marks.push(poly(pts, "rgba(12,12,14,0.55)", 2.6, ground, 0.5));
    marks.push(poly(pts, INK_LIGHT, 0.9, ground, 0.95));
  }

  marks.push(rect(d.x - 4.5, d.top + d.h - 3, 9, baseTop - (d.top + d.h) + 3, 1, section(d.x - 4.5, 0, d.x + 4.5, 0), ground));
  marks.push(rect(d.x - 4.5, d.top + d.h - 3, 1.4, baseTop - (d.top + d.h) + 3, 0.4, "rgba(200,207,214,0.26)", ground));
  marks.push(rect(d.x - 11, d.top + d.h - 4, 22, 8, 1.5, iron(d.x - 11, d.top + d.h - 4, d.x - 11, d.top + d.h + 4), ground));
  marks.push(rect(d.x - 11, baseTop - 9, 22, 9, 1.5, iron(d.x - 11, baseTop - 9, d.x - 11, baseTop), ground));
  bolt(marks, d.x, baseTop - 4.5, 2, ground);

  const tipX = d.x;
  const tipY = SS_PEN_Y + travel;
  const armFromX = mx + mw / 2 - 2;
  const armFromY = my;
  const midX = (armFromX + tipX) / 2;
  const midY = (armFromY + tipY) / 2 + 2;
  marks.push(line(`M${armFromX.toFixed(2)},${armFromY.toFixed(2)} L${midX.toFixed(2)},${midY.toFixed(2)}`, "#4a4e53", 1.8, ground));
  marks.push(line(`M${midX.toFixed(2)},${midY.toFixed(2)} L${tipX.toFixed(2)},${tipY.toFixed(2)}`, "#5c6167", 1.1, ground));
  marks.push(line(`M${armFromX.toFixed(2)},${(armFromY - 0.8).toFixed(2)} L${tipX.toFixed(2)},${(tipY - 0.7).toFixed(2)}`, "rgba(206,213,220,0.55)", 0.5, ground));
  marks.push(circ(armFromX, armFromY, 2.6, "#3a3d41", ground));
  marks.push(circ(tipX, tipY, 0.9, "rgba(236,226,200,0.95)", ground));

  const knobX = 274;
  const knobY = 338;
  const kn = s.paperIdx;
  marks.push(circ(knobX + 1.5, knobY + 2, 11, "rgba(40,34,22,0.22)", ground));
  marks.push(circ(knobX, knobY, 10, iron(knobX - 10, knobY - 10, knobX + 10, knobY + 10), ground));
  marks.push(circ(knobX, knobY, 7, lin(knobX - 7, knobY - 7, knobX + 7, knobY + 7, [[0, "#8b9299"], [0.45, "#616870"], [1, "#34383d"]]), ground));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    marks.push(line(`M${(knobX + Math.cos(a) * 8.4).toFixed(2)},${(knobY + Math.sin(a) * 8.4).toFixed(2)} L${(knobX + Math.cos(a) * 9.6).toFixed(2)},${(knobY + Math.sin(a) * 9.6).toFixed(2)}`, "rgba(10,11,12,0.6)", 0.7, ground));
  }
  const ka = -Math.PI / 2 + (kn - 1) * (Math.PI / 3);
  marks.push(line(`M${knobX.toFixed(2)},${knobY.toFixed(2)} L${(knobX + Math.cos(ka) * 6).toFixed(2)},${(knobY + Math.sin(ka) * 6).toFixed(2)}`, "rgba(226,220,200,0.85)", 1.2, ground));
  const levX = 44;
  marks.push(rect(levX - 9, knobY - 3, 18, 6, 1, lin(levX - 9, knobY - 3, levX - 9, knobY + 3, [[0, "#8b9299"], [0.5, "#5d646b"], [1, "#31353a"]]), ground));
  marks.push(rect(levX - 8, knobY - 3, 16, 1.2, 0.6, "rgba(206,213,220,0.30)", ground));
  marks.push(circ(levX, knobY, 4.4, iron(levX - 4.4, knobY - 4.4, levX + 4.4, knobY + 4.4), ground));
  marks.push(rect(levX - 6, knobY - 8, 12, 4, 1, "#3d4145", ground));

  return { marks, penY: tipY, traceLength: pts.length / 2 };
}
