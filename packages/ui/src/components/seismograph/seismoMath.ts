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
 * Everything below turns the state into marks. The same marks are painted by
 * Skia on a device and by Canvas2D in the web preview, so both draw the same
 * instrument. Colours are the library's light-paper stage: walnut, brass,
 * steel, glass and cream paper.
 */

const INK = "#2b2118";

const lin = (x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): SsGrad => ({ x0, y0, x1, y1, stops });
const rad = (x0: number, y0: number, radius: number, stops: [number, string][]): SsGrad => ({ x0, y0, radial: true, radius, stops });

const brass = (x0: number, y0: number, x1: number, y1: number): SsGrad =>
  lin(x0, y0, x1, y1, [[0, "#fdf3d8"], [0.28, "#e5c684"], [0.62, "#c39a4b"], [0.85, "#8a6a33"], [1, "#634715"]]);
const steel = (x0: number, y0: number, x1: number, y1: number): SsGrad =>
  lin(x0, y0, x1, y1, [[0, "#f4f6f8"], [0.3, "#cfd5da"], [0.62, "#9aa1a8"], [0.86, "#6f767d"], [1, "#596066"]]);
const walnut = (x0: number, y0: number, x1: number, y1: number): SsGrad =>
  lin(x0, y0, x1, y1, [[0, "#7a5636"], [0.35, "#5d3f26"], [0.75, "#3f2a19"], [1, "#2b1c11"]]);
const paperGrad = (x0: number, y0: number, x1: number, y1: number): SsGrad =>
  lin(x0, y0, x1, y1, [[0, "#fffdf7"], [0.35, "#f7f0e0"], [0.72, "#e9dfc9"], [1, "#d8cbaf"]]);

function rect(x: number, y: number, w: number, h: number, r: number, fill: string | SsGrad, xf?: SsXform, alpha?: number): SsMark {
  return { k: "rect", x, y, w, h, r, fill, xf, alpha };
}
function line(d: string, stroke: string, sw: number, xf?: SsXform, alpha?: number, cap = "round"): SsMark {
  return { k: "path", d, stroke, sw, xf, alpha, cap };
}
function circ(x: number, y: number, r: number, fill: string | SsGrad, xf?: SsXform, alpha?: number): SsMark {
  return { k: "circ", x, y, r, fill, xf, alpha };
}

/** A coil spring between two points, drawn as a zigzag with round turns. */
function springPath(x0: number, y0: number, x1: number, y1: number, turns: number, width: number) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const steps = turns * 2;
  let d = `M${x0.toFixed(2)},${y0.toFixed(2)}`;
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1);
    const side = i % 2 === 0 ? 1 : -1;
    const px = x0 + ux * len * t + nx * width * side;
    const py = y0 + uy * len * t + ny * width * side;
    d += ` L${px.toFixed(2)},${py.toFixed(2)}`;
  }
  d += ` L${x1.toFixed(2)},${y1.toFixed(2)}`;
  return d;
}

/** The inked line on the drum, as points in drum space. */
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

/** The whole instrument as draw marks. */
export function ssScene(s: SsSim): SsScene {
  const marks: SsMark[] = [];
  const ground: SsXform = { ox: s.gx, oy: s.gy };
  const travel = ssPenTravel(s);

  // Studio light behind the instrument, and its shadow on the table.
  marks.push(circ(160, 192, 200, rad(160, 192, 200, [[0, "rgba(255,247,228,0.85)"], [0.55, "rgba(255,247,228,0.35)"], [1, "rgba(255,247,228,0)"]])));
  marks.push({ k: "rect", x: 28 + s.gx * 0.6, y: SS_PLINTH.y + SS_PLINTH.h - 2, w: 264, h: 14, r: 7, fill: "rgba(90,68,38,0.20)" });

  // The plinth: walnut with a brass lip.
  marks.push(rect(SS_PLINTH.x, SS_PLINTH.y, SS_PLINTH.w, SS_PLINTH.h, SS_PLINTH.r, walnut(SS_PLINTH.x, SS_PLINTH.y, SS_PLINTH.x, SS_PLINTH.y + SS_PLINTH.h), ground));
  marks.push(rect(SS_PLINTH.x + 3, SS_PLINTH.y + 2, SS_PLINTH.w - 6, 3, 1.5, "rgba(255,236,196,0.35)", ground));
  marks.push(rect(SS_PLINTH.x, SS_PLINTH.y + SS_PLINTH.h - 6, SS_PLINTH.w, 6, 3, brass(SS_PLINTH.x, SS_PLINTH.y + SS_PLINTH.h - 6, SS_PLINTH.x, SS_PLINTH.y + SS_PLINTH.h), ground));

  // The frame: two uprights and the cross beam.
  for (const post of [SS_LEFT, SS_RIGHT]) {
    marks.push(rect(post.x, post.y, post.w, post.h, 3, steel(post.x, post.y, post.x + post.w, post.y), ground));
    marks.push(rect(post.x + 1, post.y + 1, 2, post.h - 2, 1, "rgba(255,255,255,0.55)", ground));
    marks.push(rect(post.x - 2, post.y + post.h - 14, post.w + 4, 14, 3, brass(post.x - 2, post.y + post.h - 14, post.x - 2, post.y + post.h), ground));
    marks.push(rect(post.x - 2, post.y - 2, post.w + 4, 12, 3, brass(post.x - 2, post.y - 2, post.x - 2, post.y + 10), ground));
  }
  marks.push(rect(SS_BEAM.x, SS_BEAM.y, SS_BEAM.w, SS_BEAM.h, SS_BEAM.r, brass(SS_BEAM.x, SS_BEAM.y, SS_BEAM.x, SS_BEAM.y + SS_BEAM.h), ground));
  marks.push(rect(SS_BEAM.x + 4, SS_BEAM.y + 2, SS_BEAM.w - 8, 2.5, 1.2, "rgba(255,248,224,0.7)", ground));
  for (const bx of [70, 196, 262]) {
    marks.push(circ(bx, SS_BEAM.y + SS_BEAM.h / 2, 3.2, brass(bx - 3, SS_BEAM.y, bx + 3, SS_BEAM.y + SS_BEAM.h), ground));
    marks.push(circ(bx, SS_BEAM.y + SS_BEAM.h / 2, 1.4, "#6b5227", ground));
  }

  // The rail the mass rides on, with its brass mounts.
  marks.push(rect(58, SS_RAIL_Y - 3, 196, 6, 3, steel(58, SS_RAIL_Y - 3, 58, SS_RAIL_Y + 3), ground));
  marks.push(rect(59, SS_RAIL_Y - 2.4, 194, 1.6, 0.8, "rgba(255,255,255,0.6)", ground));
  for (const mx2 of [66, 246]) marks.push(rect(mx2 - 4, SS_RAIL_Y - 6, 8, 12, 2, brass(mx2 - 4, SS_RAIL_Y - 6, mx2 - 4, SS_RAIL_Y + 6), ground));

  // The dashpot: a glass cylinder of oil with the piston rod into it.
  marks.push(rect(SS_POT.x, SS_POT.y, SS_POT.w, SS_POT.h, SS_POT.r, lin(SS_POT.x, SS_POT.y, SS_POT.x, SS_POT.y + SS_POT.h, [[0, "rgba(255,255,255,0.75)"], [0.4, "rgba(232,238,240,0.55)"], [1, "rgba(176,188,192,0.5)"]]), ground));
  marks.push(rect(SS_POT.x + 4, SS_POT.y + 7, SS_POT.w - 8, SS_POT.h - 14, 6, "rgba(197,150,66,0.55)", ground));
  marks.push(rect(SS_POT.x + 4, SS_POT.y + 7, SS_POT.w - 8, 3, 1.5, "rgba(255,236,190,0.6)", ground));
  marks.push(rect(SS_POT.x + 1.5, SS_POT.y + 3, 2.5, SS_POT.h - 6, 1.2, "rgba(255,255,255,0.85)", ground));
  marks.push(rect(SS_POT.x + SS_POT.w - 4, SS_POT.y + 3, 2, SS_POT.h - 6, 1, "rgba(255,255,255,0.45)", ground));

  // The carriage, the piston rod and the link up to the mass.
  const carX = SS_MASS.x + s.x;
  marks.push(rect(carX - 11, SS_RAIL_Y - 9, 22, 18, 3, brass(carX - 11, SS_RAIL_Y - 9, carX - 11, SS_RAIL_Y + 9), ground));
  marks.push(rect(carX - 9, SS_RAIL_Y - 7, 18, 2, 1, "rgba(255,248,226,0.6)", ground));
  marks.push(rect(carX + 6, SS_POT.y + SS_POT.h / 2 - 2.2, SS_POT.x + 30 - (carX + 6), 4.4, 2, steel(0, SS_POT.y, 0, SS_POT.y + SS_POT.h), ground));
  marks.push(rect(SS_POT.x + 28, SS_POT.y + 6, 5, SS_POT.h - 12, 2, "#9aa1a8", ground));
  marks.push(rect(carX - 2, SS_RAIL_Y - 26, 4, 18, 2, steel(carX - 2, SS_RAIL_Y - 26, carX + 2, SS_RAIL_Y - 8), ground));

  // The mass: a heavy steel block with a brass band, on its spring.
  const mx = SS_MASS.x + s.x;
  const my = SS_MASS.y + s.y;
  marks.push(line(springPath(SS_MASS.x, SS_SPRING_TOP, mx, my - SS_MASS.h / 2 - 2, 7, 9), "#8d949b", 2.6, ground));
  marks.push(line(springPath(SS_MASS.x - 1, SS_SPRING_TOP, mx - 1, my - SS_MASS.h / 2 - 2, 7, 9), "rgba(255,255,255,0.7)", 1, ground));
  marks.push(circ(mx, my - SS_MASS.h / 2 - 4, 4, brass(mx - 4, my - SS_MASS.h / 2 - 8, mx + 4, my - SS_MASS.h / 2), ground));
  marks.push(rect(mx - SS_MASS.w / 2 + 3, my + SS_MASS.h / 2 - 1, SS_MASS.w - 6, 8, 4, "rgba(70,54,30,0.22)", ground));
  marks.push(rect(mx - SS_MASS.w / 2, my - SS_MASS.h / 2, SS_MASS.w, SS_MASS.h, SS_MASS.r, lin(mx - SS_MASS.w / 2, my - SS_MASS.h / 2, mx + SS_MASS.w / 2, my + SS_MASS.h / 2, [[0, "#e7eaec"], [0.22, "#aeb5bb"], [0.52, "#7f868d"], [0.78, "#5d646b"], [1, "#474d53"]]), ground));
  marks.push(rect(mx - SS_MASS.w / 2 + 4, my - SS_MASS.h / 2 + 3, SS_MASS.w - 8, 5, 2.5, "rgba(255,255,255,0.55)", ground));
  marks.push(rect(mx - SS_MASS.w / 2 - 2, my - 6, SS_MASS.w + 4, 12, 3, brass(mx - SS_MASS.w / 2, my - 6, mx + SS_MASS.w / 2, my + 6), ground));
  marks.push(rect(mx - SS_MASS.w / 2 + 4, my - SS_MASS.h / 2 + 12, SS_MASS.w - 8, 3, 1.5, "rgba(40,44,48,0.18)", ground));

  // The paper drum, turning about a vertical axis.
  const d = SS_DRUM;
  const left = d.x - d.r;
  const right = d.x + d.r;
  marks.push(rect(left - 3, d.top - 6, d.r * 2 + 6, d.h + 12, 6, brass(left - 3, d.top - 6, left - 3, d.top + d.h + 6), ground));
  marks.push(rect(left, d.top, d.r * 2, d.h, 4, lin(left, d.top, right, d.top, [[0, "#7d6533"], [0.18, "#d9bd82"], [0.5, "#f6ead0"], [0.82, "#d9bd82"], [1, "#7d6533"]]), ground));
  marks.push(rect(left + 2, SS_PAPER_TOP, d.r * 2 - 4, SS_PAPER_BOTTOM - SS_PAPER_TOP, 2, paperGrad(left, SS_PAPER_TOP, right, SS_PAPER_BOTTOM), ground));

  // Time marks printed on the paper every SS_TIME_MARK seconds, turning with it.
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
    const alpha = 0.62 * Math.max(0, Math.cos(th));
    const major = Math.round(sMark / spacing) % 6 === 0;
    marks.push({ k: "path", d: `M${x.toFixed(2)},${SS_PAPER_TOP + 3} L${x.toFixed(2)},${SS_PAPER_BOTTOM - 3}`, stroke: "#9c8557", sw: major ? 1.4 : 0.9, alpha, xf: ground });
  }
  marks.push({ k: "path", d: `M${left + 2},${SS_PEN_Y} L${right - 2},${SS_PEN_Y}`, stroke: "#b09468", sw: 0.8, alpha: 0.6, xf: ground });

  // The trace itself.
  const pts = tracePoints(s);
  if (pts.length >= 4) marks.push({ k: "poly", pts, stroke: INK, sw: 1.5, alpha: 0.92, xf: ground });

  // The drum's edge shading, over the paper and the ink, so the trace sinks
  // into the curve as it goes round.
  marks.push(rect(left + 2, SS_PAPER_TOP, d.r * 2 - 4, SS_PAPER_BOTTOM - SS_PAPER_TOP, 0, lin(left, 0, right, 0, [[0, "rgba(64,50,26,0.60)"], [0.10, "rgba(74,58,30,0.14)"], [0.28, "rgba(255,252,240,0.42)"], [0.44, "rgba(255,255,255,0.06)"], [0.70, "rgba(74,58,30,0.12)"], [0.90, "rgba(64,50,26,0.30)"], [1, "rgba(50,38,20,0.62)"]]), ground));
  marks.push(rect(left + 2, SS_PAPER_TOP, 10, SS_PAPER_BOTTOM - SS_PAPER_TOP, 0, lin(left + 2, 0, left + 12, 0, [[0, "rgba(90,72,40,0.30)"], [1, "rgba(90,72,40,0)"]]), ground));
  marks.push(rect(right - 12, SS_PAPER_TOP, 10, SS_PAPER_BOTTOM - SS_PAPER_TOP, 0, lin(right - 12, 0, right - 2, 0, [[0, "rgba(90,72,40,0)"], [1, "rgba(90,72,40,0.30)"]]), ground));
  marks.push(rect(left + 2, SS_PAPER_TOP, d.r * 2 - 4, 5, 1, "rgba(70,56,32,0.18)", ground));
  marks.push(rect(left + 2, SS_PAPER_BOTTOM - 5, d.r * 2 - 4, 5, 1, "rgba(70,56,32,0.18)", ground));

  // Rims top and bottom: two ellipses each, so the drum reads as a cylinder.
  const rimRy = 7;
  for (const rimY of [d.top + 2, d.top + d.h - 2]) {
    const top = rimY === d.top + 2;
    marks.push({ k: "path", d: `M${left - 1},${rimY} A${d.r + 1},${rimRy} 0 0 1 ${right + 1},${rimY}`, stroke: top ? "#8a6a33" : "#5b4420", sw: 5, xf: ground, alpha: 0.9 });
    marks.push({ k: "path", d: `M${left + 4},${rimY} A${d.r - 3},${rimRy - 2} 0 0 1 ${right - 4},${rimY}`, stroke: top ? "#f6e6bd" : "#d8b364", sw: 2, xf: ground, alpha: 0.8 });
  }

  // The drum's stand and collar.
  marks.push(rect(d.x - 5, d.top + d.h - 2, 10, SS_PLINTH.y - (d.top + d.h) + 2, 3, steel(d.x - 5, 0, d.x + 5, 0), ground));
  marks.push(rect(d.x - 12, d.top + d.h - 2, 24, 9, 3, brass(d.x - 12, d.top + d.h - 2, d.x - 12, d.top + d.h + 7), ground));

  // The stylus, from the mass to the paper.
  const tipX = d.x;
  const tipY = SS_PEN_Y + travel;
  const armFromX = mx + SS_MASS.w / 2 - 2;
  const armFromY = my;
  marks.push(line(`M${armFromX.toFixed(2)},${armFromY.toFixed(2)} L${(tipX - 4).toFixed(2)},${(tipY + 2).toFixed(2)}`, "#8a6a33", 3.4, ground));
  marks.push(line(`M${armFromX.toFixed(2)},${(armFromY - 1.2).toFixed(2)} L${(tipX - 4).toFixed(2)},${(tipY + 0.8).toFixed(2)}`, "rgba(255,242,206,0.8)", 1.2, ground));
  marks.push(circ(armFromX, armFromY, 3.4, brass(armFromX - 3, armFromY - 3, armFromX + 3, armFromY + 3), ground));
  marks.push(line(`M${(tipX - 4).toFixed(2)},${(tipY + 2).toFixed(2)} L${tipX.toFixed(2)},${tipY.toFixed(2)}`, "#4a3a20", 2, ground));
  marks.push(circ(tipX, tipY, 1.4, INK, ground));

  // Controls on the plinth: a paper-speed knob and a fresh-sheet lever.
  const knobX = 274;
  const knobY = 338;
  const kn = s.paperIdx;
  marks.push(circ(knobX, knobY, 11, brass(knobX - 11, knobY - 11, knobX + 11, knobY + 11), ground));
  marks.push(circ(knobX, knobY, 7.5, lin(knobX - 8, knobY - 8, knobX + 8, knobY + 8, [[0, "#fff8e6"], [0.5, "#e2c184"], [1, "#a2813c"]]), ground));
  const ka = -Math.PI / 2 + (kn - 1) * (Math.PI / 3);
  marks.push(line(`M${knobX.toFixed(2)},${knobY.toFixed(2)} L${(knobX + Math.cos(ka) * 6.4).toFixed(2)},${(knobY + Math.sin(ka) * 6.4).toFixed(2)}`, "#3b2d15", 1.6, ground));
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i - 1) * (Math.PI / 3);
    marks.push(circ(knobX + Math.cos(a) * 13.5, knobY + Math.sin(a) * 13.5, 1.1, "#7c6132", ground));
  }
  const levX = 44;
  marks.push(rect(levX - 9, knobY - 8, 18, 16, 3, brass(levX - 9, knobY - 8, levX - 9, knobY + 8), ground));
  marks.push(rect(levX - 6, knobY - 5, 12, 4, 2, "rgba(255,248,226,0.7)", ground));

  return { marks, penY: tipY, traceLength: pts.length / 2 };
}
