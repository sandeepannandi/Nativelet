/* Tape measure geometry, springs and draw marks. No React, no Skia. */

export const TW_W = 320;
export const TW_H = 440;

/** Case body in scene units. */
export const TW_CASE = { x: 92, y: 310, w: 130, h: 110, r: 26 };
/** Where the blade leaves the case: a slot in the top wall. */
export const TW_MOUTH = { x: TW_CASE.x + 46, y: TW_CASE.y - 3 };
/** Longest the blade can be pulled, in scene units. */
export const TW_MAX = 300;
/** Blade width in scene units. */
export const TW_BLADE_T = 13;
/** What the tape reads when fully out, in millimetres. */
export const TW_MM_MAX = 2200;
/** How far the blade may be swung from straight up, each way. */
export const TW_SWING = (148 * Math.PI) / 180;
/** Pull past this and the blade reads as fully out. */
export const TW_LOCK_STEP = 2;

export type TwGrad = { x0: number; y0: number; x1?: number; y1?: number; radial?: boolean; radius?: number; stops: [number, string][] };
/** A 2D transform: translate by (ox, oy), rotate and scale about (px, py). */
export type TwXform = { rot?: number; sx?: number; sy?: number; px?: number; py?: number; ox: number; oy: number };

export type TwMark =
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string | TwGrad; stroke?: string; sw?: number; alpha?: number; xf?: TwXform }
  | { k: "circ"; x: number; y: number; r: number; fill?: string | TwGrad; stroke?: string; sw?: number; alpha?: number; xf?: TwXform }
  | { k: "path"; d: string; fill?: string | TwGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: TwXform };

export type TwSim = {
  /** Blade out of the case, measured along the blade. */
  len: number;
  vel: number;
  /** Held by the thumb lock. */
  locked: boolean;
  /** Where the thumb slide sits, 0 released and 1 bitten. */
  lockPos: number;
  lockV: number;
  /** The case leans against the pull, in radians. */
  tilt: number;
  tiltV: number;
  /** The finger is on the blade. */
  held: boolean;
  /** Which way the hook points, radians from straight up, positive to the right. */
  dir: number;
  /** Straight-line distance from the mouth to the hook. Less than len means the blade is bowed. */
  reach: number;
  /** Finger offset to the hook when it was grabbed, so it does not jump. */
  grabDX: number;
  grabDY: number;
  /** Case kick after the blade slams home. */
  shake: number;
  shakeV: number;
  /** Rattle of the blade tip after it lands. */
  ring: number;
  ringV: number;
  t: number;
};

const STIFF = 78;
const DAMP = 4.6;
const STOP = 0.34;

export function tapeCreate(): TwSim {
  return { len: 0, vel: 0, locked: false, lockPos: 0, lockV: 0, tilt: 0, tiltV: 0, held: false, dir: 0, reach: 0, grabDX: 0, grabDY: 0, shake: 0, shakeV: 0, ring: 0, ringV: 0, t: 0 };
}

export function tapeReset(sim: TwSim) {
  sim.len = 0;
  sim.vel = 0;
  sim.locked = false;
  sim.held = false;
  sim.dir = 0;
  sim.reach = 0;
  sim.lockPos = 0;
  sim.lockV = 0;
  sim.tilt = 0;
  sim.tiltV = 0;
  sim.shake = 0;
  sim.shakeV = 0;
  sim.ring = 0;
  sim.ringV = 0;
  sim.t = 0;
}

/** Millimetres on the blade. */
export function tapeMm(sim: TwSim) {
  return Math.round((sim.len / TW_MAX) * TW_MM_MAX);
}

export function tapeIsOut(sim: TwSim) {
  return sim.len > 1.5;
}

/** The thumb slide's track, in scene units. */
export const TW_LOCK = { x: TW_CASE.x + 72, y: TW_CASE.y + TW_CASE.h - 46, w: 36, h: 30 };
/** How far the slide travels inside its track. */
const LOCK_TRAVEL = 13;

export function tapeToggleLock(sim: TwSim) {
  sim.locked = !sim.locked;
  if (!sim.locked && !sim.held) sim.vel = -12;
}

/** A press on the thumb slide rather than on the blade. */
export function tapeHitLock(x: number, y: number) {
  return x >= TW_LOCK.x - 5 && x <= TW_LOCK.x + TW_LOCK.w + 5 && y >= TW_LOCK.y - 6 && y <= TW_LOCK.y + TW_LOCK.h + 6;
}

/** Drag the slide: it follows the finger and bites at the bottom of its travel. */
export function tapeDragLock(sim: TwSim, y: number) {
  const u = (y - (TW_LOCK.y + 3)) / LOCK_TRAVEL;
  sim.lockPos = Math.max(0, Math.min(1, u));
  const was = sim.locked;
  sim.locked = sim.lockPos > 0.5;
  if (was && !sim.locked && !sim.held) sim.vel = -12;
  sim.lockV = 0;
}

export function tapeReleaseLock(sim: TwSim) {
  sim.locked = sim.lockPos > 0.5;
  if (!sim.locked && !sim.held) sim.vel = -12;
}

/**
 * Blade shape. The blade is a strip of spring steel held at the mouth: pull the
 * hook further than the blade is long and it comes out straight along the line
 * to your finger; bring your finger closer than the blade is long and the extra
 * length has to go somewhere, so the blade bows into an arc that still ends at
 * your finger. The arc's chord is the straight-line reach and its length is the
 * blade out, which fixes the total heading change; the centre line is then
 * walked out from the mouth at that curvature. Every graduation, every printed
 * number and the hook ride that walk, so the blade can be pulled in any
 * direction and the print turns with it.
 */
const CURVE_N = 96;

export type TwShape = {
  /** Blade out, along the blade. */
  len: number;
  /** Straight-line distance from the mouth to the hook. */
  reach: number;
  /** Heading of the hook from the mouth, radians from straight up, positive to the right. */
  dir: number;
  /** Half the total heading change along the blade; zero when the blade is taut. */
  curl: number;
  /** Sampled centre line. */
  pts: { x: number; y: number }[];
  /** Unit tangent at each sample. */
  tan: { x: number; y: number }[];
};

let shapeCache: { key: string; shape: TwShape } | null = null;

export function tapeShape(sim: TwSim): TwShape {
  const len = Math.max(0, sim.len);
  const reach = Math.max(0, Math.min(sim.reach, len));
  const key = `${len.toFixed(3)}|${reach.toFixed(3)}|${sim.dir.toFixed(4)}`;
  if (shapeCache && shapeCache.key === key) return shapeCache.shape;

  const L = Math.max(0.0001, len);
  const ratio = Math.max(0.0001, Math.min(1, reach / L));
  // Half the heading change: the chord of an arc is L * sin(curl) / curl.
  let lo = 1e-7;
  let hi = Math.PI * 0.999;
  for (let i = 0; i < 44; i++) {
    const m = (lo + hi) / 2;
    if (Math.sin(m) / m > ratio) lo = m;
    else hi = m;
  }
  const curl = (lo + hi) / 2;

  const ux = Math.sin(sim.dir);
  const uy = -Math.cos(sim.dir);
  const c0 = Math.cos(curl);
  const s0 = Math.sin(curl);
  let hx = ux * c0 + uy * s0;
  let hy = -ux * s0 + uy * c0;
  const pts = [{ x: TW_MOUTH.x, y: TW_MOUTH.y }];
  const tan = [{ x: hx, y: hy }];
  const ds = L / CURVE_N;
  const dTheta = (2 * curl) / CURVE_N;
  const cd = Math.cos(dTheta);
  const sd = Math.sin(dTheta);
  let px = TW_MOUTH.x;
  let py = TW_MOUTH.y;
  for (let i = 1; i <= CURVE_N; i++) {
    px += hx * ds;
    py += hy * ds;
    pts.push({ x: px, y: py });
    tan.push({ x: hx, y: hy });
    const nx = hx * cd - hy * sd;
    const ny = hx * sd + hy * cd;
    hx = nx;
    hy = ny;
  }
  // Stepping the walk leaves a little drift at the tip; spread it out along the
  // blade so the hook lands exactly where the finger is.
  const ex = TW_MOUTH.x + ux * reach - px;
  const ey = TW_MOUTH.y + uy * reach - py;
  if (ex !== 0 || ey !== 0) {
    for (let i = 1; i <= CURVE_N; i++) {
      const f = i / CURVE_N;
      pts[i].x += ex * f;
      pts[i].y += ey * f;
    }
  }
  const shape: TwShape = { len, reach, dir: sim.dir, curl, pts, tan };
  shapeCache = { key, shape };
  return shape;
}

/** Point on the blade centre line, s along it from the mouth. */
export function twBladePoint(shape: TwShape, s: number) {
  const t = Math.max(0, Math.min(1, s / Math.max(0.0001, shape.len))) * CURVE_N;
  const i = Math.min(CURVE_N - 1, Math.floor(t));
  const f = t - i;
  const a = shape.pts[i];
  const b = shape.pts[i + 1];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

/** Unit tangent, s along the blade. */
export function twBladeTangent(shape: TwShape, s: number) {
  const t = Math.max(0, Math.min(1, s / Math.max(0.0001, shape.len))) * CURVE_N;
  const i = Math.min(CURVE_N - 1, Math.floor(t));
  const a = shape.tan[i];
  const b = shape.tan[i + 1];
  const x = a.x + (b.x - a.x) * (t - i);
  const y = a.y + (b.y - a.y) * (t - i);
  const m = Math.hypot(x, y) || 1;
  return { x: x / m, y: y / m };
}

/**
 * The strip rolls about its own length as it curls, the way a real tape does.
 * The roll is zero while the blade is taut and grows with the bend, so the
 * sheen travels along the blade and the ribbon narrows and swings as it turns.
 */
export function bladeRoll(shape: TwShape, s: number) {
  const u = Math.min(1, Math.max(0, s) / Math.max(1, shape.len));
  return shape.curl * 1.5 * u * u;
}

/** Local frame on the blade at s: centre, tangent, normal, half width and roll. */
export function bladeFrame(shape: TwShape, s: number) {
  const p = twBladePoint(shape, s);
  const t = twBladeTangent(shape, s);
  const n = { x: -t.y, y: t.x };
  const roll = bladeRoll(shape, s);
  const half = (TW_BLADE_T / 2) * (0.34 + 0.66 * Math.abs(Math.cos(roll)));
  const off = (TW_BLADE_T / 2) * 0.45 * Math.sin(roll);
  return { p: { x: p.x + n.x * off, y: p.y + n.y * off }, t, n, half, roll };
}

/**
 * Light sits above and a little in front of the paper. The strip's broad face
 * points mostly at the viewer, so the surface normal is the face normal rolled
 * about the blade's length, plus the cup: across the width the normal swings
 * from one side of the face to the other, which is what puts a lit edge and a
 * shaded edge on the metal.
 */
const LIGHT = { x: -0.34, y: -0.46, z: 0.82 };
/** How far the strip's two edges turn away from its face. */
const CUP = 0.6;

function steelTone(n: { x: number; y: number }, roll: number, v: number) {
  const face = Math.cos(roll);
  const side = Math.sin(roll) + v * Math.sin(CUP);
  const d = n.x * side * LIGHT.x + n.y * side * LIGHT.y + face * LIGHT.z;
  const diff = Math.max(0, Math.min(1, d));
  const spec = Math.pow(diff, 14) * 0.7;
  const t = Math.min(1, 0.22 + diff * 0.78);
  const r = Math.round(96 + t * 140 + spec * 110);
  const g = Math.round(106 + t * 142 + spec * 110);
  const b = Math.round(114 + t * 140 + spec * 110);
  return `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})`;
}

/** The steel, drawn as short quads so the shading follows the bend and the roll. */
function bladeSteel(shape: TwShape): TwMark[] {
  const marks: TwMark[] = [];
  if (shape.len <= 0.6) return marks;
  const segs = Math.max(14, Math.min(34, Math.round(shape.len / 7)));
  for (let i = 0; i < segs; i++) {
    const s0 = (shape.len * i) / segs;
    const s1 = (shape.len * (i + 1)) / segs;
    const f0 = bladeFrame(shape, s0);
    const f1 = bladeFrame(shape, s1);
    const a0 = { x: f0.p.x + f0.n.x * f0.half, y: f0.p.y + f0.n.y * f0.half };
    const b0 = { x: f0.p.x - f0.n.x * f0.half, y: f0.p.y - f0.n.y * f0.half };
    const a1 = { x: f1.p.x + f1.n.x * f1.half, y: f1.p.y + f1.n.y * f1.half };
    const b1 = { x: f1.p.x - f1.n.x * f1.half, y: f1.p.y - f1.n.y * f1.half };
    const lit = steelTone(f0.n, f0.roll, 1);
    const mid = steelTone(f0.n, f0.roll, 0);
    const dark = steelTone(f0.n, f0.roll, -1);
    const d = `M${a0.x.toFixed(2)},${a0.y.toFixed(2)} L${b0.x.toFixed(2)},${b0.y.toFixed(2)} L${b1.x.toFixed(2)},${b1.y.toFixed(2)} L${a1.x.toFixed(2)},${a1.y.toFixed(2)} Z`;
    marks.push({
      k: "path",
      d,
      fill: { x0: a0.x, y0: a0.y, x1: b0.x, y1: b0.y, stops: [[0, lit], [0.42, mid], [1, dark]] },
    });
  }
  return marks;
}

/** Point on one edge of the blade: side 1 is the left edge, -1 the right. */

function edgePoint(shape: TwShape, s: number, side: number, inset = 0) {
  const f = bladeFrame(shape, s);
  const half = Math.max(0.5, f.half - inset);
  return { x: f.p.x + f.n.x * half * side, y: f.p.y + f.n.y * half * side };
}

/** Polyline along one edge, used for the steel bands. */
function edgeLine(shape: TwShape, side: number, inset: number) {
  const n = Math.max(8, Math.min(48, Math.round(shape.len / 6)));
  let d = "";
  for (let i = 0; i <= n; i++) {
    const p = edgePoint(shape, (shape.len * i) / n, side, inset);
    d += `${i === 0 ? "M" : " L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  }
  return d;
}

export function tapeBladePath(shape: TwShape) {
  if (shape.len <= 0.4) return "";
  const n = Math.max(10, Math.min(48, Math.round(shape.len / 6)));
  const top: string[] = [];
  const bot: string[] = [];
  for (let i = 0; i <= n; i++) {
    const s = (shape.len * i) / n;
    const a = edgePoint(shape, s, 1);
    const b = edgePoint(shape, s, -1);
    top.push(`${i === 0 ? "M" : "L"}${a.x.toFixed(2)},${a.y.toFixed(2)}`);
    bot.push(`L${b.x.toFixed(2)},${b.y.toFixed(2)}`);
  }
  return top.join(" ") + " " + bot.reverse().join(" ") + " Z";
}

/** Hook tab at the end of the blade. */
export function tapeHookPose(sim: TwSim) {
  const shape = tapeShape(sim);
  const p = twBladePoint(shape, shape.len);
  const t = twBladeTangent(shape, shape.len);
  return { x: p.x, y: p.y, rot: Math.atan2(t.y, t.x) };
}

/** Distance from a point to the blade, for grabbing it anywhere along its length. */
export function tapeHitBlade(sim: TwSim, x: number, y: number) {
  const shape = tapeShape(sim);
  const h = tapeHookPose(sim);
  if (Math.hypot(x - h.x, y - h.y) <= 20) return true;
  if (shape.len < 2) return false;
  for (let i = 0; i < CURVE_N; i++) {
    const a = shape.pts[i];
    const b = shape.pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
    if (Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t)) <= TW_BLADE_T / 2 + 7) return true;
  }
  return false;
}

/** Kept for callers that only care about the hook. */
export function tapeHitHook(sim: TwSim, x: number, y: number) {
  return tapeHitBlade(sim, x, y);
}

export function tapeGrab(sim: TwSim, x: number, y: number) {
  if (!tapeHitBlade(sim, x, y)) return false;
  const h = tapeHookPose(sim);
  sim.held = true;
  sim.grabDX = h.x - x;
  sim.grabDY = h.y - y;
  sim.vel = 0;
  return true;
}

/**
 * Drag the blade: the hook follows the finger in any direction. Pulling further
 * than the blade is long pays out more blade; bringing the finger closer than
 * the blade is long bows it, because the length has to go somewhere.
 */
export function tapeDrag(sim: TwSim, x: number, y: number) {
  if (!sim.held) return;
  // The hook stays on the card: it cannot be pulled past the edge of the scene.
  const hx = Math.max(16, Math.min(TW_W - 16, x + sim.grabDX));
  const hy = Math.max(16, Math.min(TW_CASE.y - 12, y + sim.grabDY));
  const dx = hx - TW_MOUTH.x;
  const dy = hy - TW_MOUTH.y;
  const dist = Math.hypot(dx, dy);
  let ang = Math.atan2(dx, -dy);
  ang = Math.max(-TW_SWING, Math.min(TW_SWING, ang));
  sim.dir = ang;
  const want = Math.min(TW_MAX, Math.max(6, dist));
  if (want > sim.len) sim.len = want;
  sim.reach = Math.max(6, Math.min(sim.len, dist));
  sim.vel = 0;
}

export function tapeRelease(sim: TwSim) {
  sim.held = false;
  if (!sim.locked) sim.vel = -4;
}

export function tapeStep(sim: TwSim, dt: number) {
  const h = Math.min(dt, 1 / 60);
  const steps = Math.max(1, Math.ceil(h / (1 / 240)));
  const sub = h / steps;
  for (let i = 0; i < steps; i++) {
    // The blade can never be straighter than it is long.
    if (sim.reach > sim.len) sim.reach = sim.len;
    if (!sim.held) {
      const target = sim.locked ? sim.len : 0;
      if (!sim.locked) {
        const a = (target - sim.len) * STIFF - sim.vel * DAMP;
        sim.vel += a * sub;
        sim.len += sim.vel * sub;
        if (sim.len <= 0) {
          const hit = Math.abs(sim.vel);
          sim.len = 0;
          if (hit > 6) {
            sim.vel = hit * STOP;
            sim.shakeV -= Math.min(26, hit * 0.5);
            sim.ringV += Math.min(18, hit * 0.3);
          } else {
            sim.vel = 0;
          }
        } else if (sim.len < 0.6 && Math.abs(sim.vel) < 2.5) {
          // The bounce has died away: it sits hard against the stop.
          sim.len = 0;
          sim.vel = 0;
        }
        if (sim.len > TW_MAX) {
          sim.len = TW_MAX;
          sim.vel = Math.min(0, sim.vel) * -0.2;
        }
      } else {
        sim.vel *= 0.5;
      }
    }
    const sa = -sim.shake * 210 - sim.shakeV * 15;
    sim.shakeV += sa * sub;
    sim.shake += sim.shakeV * sub;
    const lockTarget = sim.locked ? 1 : 0;
    const la = (lockTarget - sim.lockPos) * 320 - sim.lockV * 26;
    sim.lockV += la * sub;
    sim.lockPos += sim.lockV * sub;
    sim.lockPos = Math.max(0, Math.min(1, sim.lockPos));
    const pull = sim.held ? Math.min(1, sim.len / TW_MAX) : 0;
    const tiltTarget = sim.held ? -sim.dir * 0.06 * pull : 0;
    const ta = (tiltTarget - sim.tilt) * 90 - sim.tiltV * 11;
    sim.tiltV += ta * sub;
    sim.tilt += sim.tiltV * sub;
    const ra = -sim.ring * 160 - sim.ringV * 9;
    sim.ringV += ra * sub;
    sim.ring += sim.ringV * sub;
    sim.t += sub;
  }
}

export function tapeRun(sim: TwSim, seconds: number) {
  const n = Math.max(1, Math.round(seconds * 240));
  for (let i = 0; i < n; i++) tapeStep(sim, 1 / 240);
}

/* Printed numerals, drawn as strokes in a 0..1 box. */
const GLYPHS: Record<string, string> = {
  "0": "M0.06,0.14 Q0.06,0 0.2,0 L0.35,0 Q0.49,0 0.49,0.14 L0.49,0.86 Q0.49,1 0.35,1 L0.2,1 Q0.06,1 0.06,0.86 Z",
  "1": "M0.14,0.18 L0.3,0 L0.3,1",
  "2": "M0.06,0.16 Q0.06,0 0.2,0 L0.35,0 Q0.49,0 0.49,0.16 L0.49,0.4 Q0.49,0.54 0.35,0.54 L0.06,0.54 L0.06,1 L0.49,1",
  "3": "M0.07,0 L0.47,0 L0.28,0.44 L0.36,0.44 Q0.49,0.44 0.49,0.6 L0.49,0.86 Q0.49,1 0.35,1 L0.2,1 Q0.07,1 0.07,0.88",
  "4": "M0.36,1 L0.36,0 L0.06,0.68 L0.49,0.68",
  "5": "M0.47,0 L0.11,0 L0.09,0.46 L0.36,0.46 Q0.49,0.46 0.49,0.6 L0.49,0.86 Q0.49,1 0.35,1 L0.2,1 Q0.07,1 0.07,0.88",
  "6": "M0.44,0 L0.2,0 Q0.06,0 0.06,0.14 L0.06,0.86 Q0.06,1 0.2,1 L0.35,1 Q0.49,1 0.49,0.86 L0.49,0.62 Q0.49,0.48 0.35,0.48 L0.06,0.48",
  "7": "M0.07,0 L0.49,0 L0.22,1",
  "8": "M0.2,0.48 Q0.06,0.48 0.06,0.34 L0.06,0.14 Q0.06,0 0.2,0 L0.35,0 Q0.49,0 0.49,0.14 L0.49,0.34 Q0.49,0.48 0.35,0.48 Z M0.2,0.48 Q0.06,0.48 0.06,0.62 L0.06,0.86 Q0.06,1 0.2,1 L0.35,1 Q0.49,1 0.49,0.86 L0.49,0.62 Q0.49,0.48 0.35,0.48 Z",
  "9": "M0.49,0.52 L0.2,0.52 Q0.06,0.52 0.06,0.66 L0.06,0.86 Q0.06,1 0.2,1 L0.35,1 Q0.49,1 0.49,0.86 L0.49,0.14 Q0.49,0 0.35,0 L0.11,0",
};

function glyphMarks(text: string, size: number, color: string, alpha: number, xf: TwXform): TwMark[] {
  const marks: TwMark[] = [];
  const w = size * 0.56;
  const gap = size * 0.26;
  let cx = 0;
  for (const ch of text) {
    const d = GLYPHS[ch];
    if (d) {
      const scaled = d.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g, (_m, a, b) => `${(cx + parseFloat(a) * w).toFixed(2)},${(-parseFloat(b) * size).toFixed(2)}`);
      marks.push({ k: "path", d: scaled, stroke: color, sw: Math.max(0.7, size * 0.11), alpha, cap: "round", xf });
    }
    cx += w + gap;
  }
  return marks;
}

function roundRectPath(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, Math.min(w, h) / 2);
  return (
    `M${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} ` +
    `L${x + w},${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} ` +
    `L${x + rr},${y + h} Q${x},${y + h} ${x},${y + h - rr} ` +
    `L${x},${y + rr} Q${x},${y} ${x + rr},${y} Z`
  );
}

/** Blade graduations: ticks and printed centimetres, riding on the blade. */
function bladeMarks(shape: TwShape): TwMark[] {
  const marks: TwMark[] = [];
  if (shape.len <= 0.6) return marks;
  const mmPerUnit = TW_MM_MAX / TW_MAX;
  const stepMm = 20;
  for (let mm = 0; mm <= TW_MM_MAX; mm += stepMm) {
    const s = mm / mmPerUnit;
    if (s > shape.len - 1.2) break;
    const f = bladeFrame(shape, s);
    const major = mm % 100 === 0;
    const mid = mm % 50 === 0;
    const inset = major ? 0.7 : mid ? 2.0 : 3.2;
    const a = { x: f.p.x + f.n.x * (f.half - 0.5), y: f.p.y + f.n.y * (f.half - 0.5) };
    const b = { x: f.p.x + f.n.x * (f.half - inset), y: f.p.y + f.n.y * (f.half - inset) };
    marks.push({ k: "path", d: `M${a.x.toFixed(2)},${a.y.toFixed(2)} L${b.x.toFixed(2)},${b.y.toFixed(2)}`, stroke: "#1f2429", sw: major ? 1 : 0.65, alpha: major ? 0.92 : 0.66 });
    if (mm > 0 && mm % 200 === 0) {
      const p = { x: f.p.x + f.n.x * (f.half - 1.2), y: f.p.y + f.n.y * (f.half - 1.2) };
      const xf: TwXform = { rot: Math.atan2(f.t.y, f.t.x), ox: p.x, oy: p.y };
      for (const g of glyphMarks(String(mm / 10), 5.6, "#1a1f24", 0.92, xf)) marks.push(g);
    }
  }
  return marks;
}

function hookMarks(sim: TwSim): TwMark[] {
  const h = tapeHookPose(sim);
  const marks: TwMark[] = [];
  const xf: TwXform = { rot: h.rot, ox: h.x, oy: h.y };
  marks.push({ k: "rect", x: -1.8, y: -11, w: 5.4, h: 22, r: 1.8, fill: { x0: -1.5, y0: -9, x1: 3.5, y1: 9, stops: [[0, "#d7dde2"], [0.45, "#9aa4ac"], [1, "#6f7a83"]] }, xf });
  marks.push({ k: "rect", x: 2.6, y: -11.6, w: 8.4, h: 23.2, r: 2, fill: { x0: 2.6, y0: -11.6, x1: 11, y1: 11.6, stops: [[0, "#eef2f5"], [0.5, "#b3bcc3"], [1, "#7d868e"]] }, xf });
  marks.push({ k: "circ", x: 6.6, y: -4, r: 1.2, fill: "#5c666e", alpha: 0.9, xf });
  marks.push({ k: "circ", x: 6.6, y: 4, r: 1.2, fill: "#5c666e", alpha: 0.9, xf });
  marks.push({ k: "path", d: "M2.6,-11.6 L11,-11.6", stroke: "#ffffff", sw: 0.9, alpha: 0.55, xf });
  return marks;
}

function caseMarks(sim: TwSim): TwMark[] {
  const c = TW_CASE;
  const dx = sim.shake;
  const marks: TwMark[] = [];
  // The whole case leans about its own centre, so pulling the blade tips it.
  const lean = { rot: sim.tilt, px: c.x + c.w / 2, py: c.y + c.h / 2, ox: dx, oy: 0 };
  const push = (m: TwMark) => {
    marks.push({ ...m, xf: lean } as TwMark);
  };
  // chrome belt clip, behind the case on the left, with its own edge
  push({ k: "rect", x: c.x - 17, y: c.y + 18, w: 24, h: 62, r: 10, fill: { x0: c.x - 17, y0: c.y + 18, x1: c.x + 7, y1: c.y + 80, stops: [[0, "#ffffff"], [0.35, "#dfe6eb"], [0.7, "#aab4bc"], [1, "#78838b"]] } });
  push({ k: "path", d: roundRectPath(c.x - 17, c.y + 18, 24, 62, 10), stroke: "#5e686f", sw: 1, alpha: 0.5 });
  push({ k: "rect", x: c.x - 12, y: c.y + 36, w: 14, h: 9, r: 4.5, fill: "#4d565d", alpha: 0.55 });
  // the case has depth: a dark side wall under a lifted front face
  push({ k: "rect", x: c.x + 1, y: c.y + 9, w: c.w, h: c.h, r: c.r, fill: "#16191b" });
  push({ k: "rect", x: c.x, y: c.y + 5, w: c.w, h: c.h, r: c.r, fill: { x0: c.x, y0: c.y, x1: c.x, y1: c.y + c.h, stops: [[0, "#4a5157"], [0.35, "#33393e"], [1, "#1c2023"]] } });
  // rubber bumper around the face
  push({ k: "rect", x: c.x, y: c.y, w: c.w, h: c.h, r: c.r, fill: { x0: c.x, y0: c.y, x1: c.x + c.w * 0.35, y1: c.y + c.h, stops: [[0, "#767d83"], [0.3, "#4b5258"], [0.7, "#2c3135"], [1, "#1b1f22"]] } });
  push({ k: "path", d: roundRectPath(c.x + 0.8, c.y + 0.8, c.w - 1.6, c.h - 1.6, c.r - 0.8), stroke: "#a7b0b6", sw: 1.1, alpha: 0.35 });
  // moulded yellow face
  push({ k: "rect", x: c.x + 8, y: c.y + 7, w: c.w - 16, h: c.h - 15, r: c.r - 7, fill: { x0: c.x, y0: c.y + 7, x1: c.x + c.w * 0.55, y1: c.y + c.h, stops: [[0, "#ffe27a"], [0.28, "#f6c33c"], [0.62, "#e2a423"], [1, "#a8731a"]] } });
  push({ k: "path", d: roundRectPath(c.x + 9.5, c.y + 8.5, c.w - 19, c.h - 18, c.r - 8), stroke: "#fff3b8", sw: 1.5, alpha: 0.5 });
  push({ k: "path", d: roundRectPath(c.x + 15, c.y + 14, c.w - 30, c.h - 30, c.r - 14), stroke: "#8a5f12", sw: 1, alpha: 0.28 });
  // soft specular sweep across the upper left of the face
  push({ k: "path", d: `M${c.x + 10},${c.y + 34} Q${c.x + 40},${c.y + 8} ${c.x + 96},${c.y + 10} L${c.x + 96},${c.y + 26} Q${c.x + 44},${c.y + 24} ${c.x + 12},${c.y + 52} Z`, fill: "#ffffff", alpha: 0.16 });
  // label plate, sitting on the face
  push({ k: "rect", x: c.x + 15, y: c.y + 25, w: 52, h: 17, r: 3, fill: "#000000", alpha: 0.16 });
  push({ k: "rect", x: c.x + 15, y: c.y + 24, w: 52, h: 16, r: 3, fill: { x0: c.x + 15, y0: c.y + 24, x1: c.x + 15, y1: c.y + 40, stops: [[0, "#fbf6e6"], [1, "#e6dcc0"]] } });
  push({ k: "path", d: `M${c.x + 20},${c.y + 29.5} L${c.x + 50},${c.y + 29.5}`, stroke: "#33302a", sw: 1.5, alpha: 0.85 });
  push({ k: "path", d: `M${c.x + 20},${c.y + 34.5} L${c.x + 42},${c.y + 34.5}`, stroke: "#6b6455", sw: 1, alpha: 0.75 });
  // brass centre screw, seated in a recess
  push({ k: "circ", x: c.x + 46, y: c.y + 62, r: 10, fill: "#8a5f12", alpha: 0.28 });
  push({ k: "circ", x: c.x + 46, y: c.y + 61, r: 8.6, fill: { radial: true, x0: c.x + 43, y0: c.y + 58, radius: 12, stops: [[0, "#fff8d8"], [0.45, "#e8bd55"], [0.8, "#b9882a"], [1, "#7c5a12"]] } });
  push({ k: "circ", x: c.x + 46, y: c.y + 61, r: 3.4, fill: "#5c3f0a", alpha: 0.75 });
  push({ k: "path", d: `M${c.x + 41},${c.y + 61} L${c.x + 51},${c.y + 61}`, stroke: "#402c06", sw: 1.4, alpha: 0.85 });
  push({ k: "circ", x: c.x + 43.6, y: c.y + 57.6, r: 1.7, fill: "#ffffff", alpha: 0.6 });
  // thumb lock: a recessed track and a slider that drops when it bites
  const trackY = c.y + c.h - 46;
  push({ k: "rect", x: c.x + 72, y: trackY, w: 36, h: 30, r: 8, fill: "#7d5510", alpha: 0.34 });
  push({ k: "path", d: roundRectPath(c.x + 72, trackY, 36, 30, 8), stroke: "#8a5f12", sw: 1, alpha: 0.3 });
  const lockY = trackY + 2 + Math.max(0, Math.min(1, sim.lockPos)) * 13;
  push({ k: "rect", x: c.x + 74, y: lockY + 2.5, w: 32, h: 15, r: 5, fill: "#0d0f10", alpha: 0.45 });
  push({ k: "rect", x: c.x + 74, y: lockY, w: 32, h: 15, r: 5, fill: { x0: c.x + 74, y0: lockY, x1: c.x + 74, y1: lockY + 15, stops: [[0, "#9aa4ac"], [0.35, "#6a7278"], [0.75, "#3a4045"], [1, "#22262a"]] } });
  push({ k: "path", d: `M${c.x + 77},${lockY + 2.5} L${c.x + 103},${lockY + 2.5}`, stroke: "#dfe6eb", sw: 1, alpha: 0.55 });
  for (let i = 0; i < 3; i++) push({ k: "path", d: `M${c.x + 80},${lockY + 5.5 + i * 3.4} L${c.x + 100},${lockY + 5.5 + i * 3.4}`, stroke: "#c6ced4", sw: 0.8, alpha: 0.45 });
  // mouth: a slot through the top wall with a steel lip, and the shadow it casts inside
  const mx = TW_MOUTH.x;
  push({ k: "rect", x: mx - 13, y: c.y - 5, w: 26, h: 18, r: 4, fill: { x0: mx - 13, y0: c.y - 5, x1: mx + 13, y1: c.y + 13, stops: [[0, "#b9c2c9"], [0.3, "#7c868d"], [0.75, "#40474c"], [1, "#23282c"]] } });
  push({ k: "path", d: roundRectPath(mx - 13, c.y - 5, 26, 18, 4), stroke: "#e6edf1", sw: 1, alpha: 0.45 });
  push({ k: "rect", x: mx - 7, y: c.y - 2, w: 14, h: 8, r: 2.4, fill: "#0b0b0a", alpha: 0.95 });
  push({ k: "path", d: `M${mx - 13},${c.y + 11.5} L${mx + 13},${c.y + 11.5}`, stroke: "#f2d78a", sw: 1.1, alpha: 0.45 });
  return marks;
}

export type TwScene = { marks: TwMark[]; mm: number; len: number; locked: boolean; dir: number };

export function tapeScene(sim: TwSim): TwScene {
  const shape = tapeShape(sim);
  const marks: TwMark[] = [];
  // paper, with a soft pool of light behind the object
  marks.push({ k: "rect", x: 0, y: 0, w: TW_W, h: TW_H, r: 0, fill: { x0: 0, y0: 0, x1: 0, y1: TW_H, stops: [[0, "#fbf8f1"], [0.55, "#f4efe3"], [1, "#e7dfcd"]] } });
  marks.push({ k: "circ", x: TW_CASE.x + TW_CASE.w / 2, y: TW_CASE.y - 30, r: 190, fill: { radial: true, x0: TW_CASE.x + TW_CASE.w / 2, y0: TW_CASE.y - 30, radius: 190, stops: [[0, "rgba(255,252,240,0.85)"], [0.6, "rgba(255,252,240,0.25)"], [1, "rgba(255,252,240,0)"]] } });
  // contact shadow under the case
  marks.push({ k: "path", d: roundRectPath(TW_CASE.x - 4, TW_CASE.y + TW_CASE.h - 4, TW_CASE.w + 10, 34, 17), fill: { radial: true, x0: TW_CASE.x + TW_CASE.w / 2, y0: TW_CASE.y + TW_CASE.h + 4, radius: 104, stops: [[0, "rgba(74,56,30,0.34)"], [0.6, "rgba(74,56,30,0.12)"], [1, "rgba(74,56,30,0)"]] } });

  if (shape.len > 0.4) {
    const path = tapeBladePath(shape);
    // the blade throws a soft shadow onto the paper
    marks.push({ k: "path", d: path, fill: "rgba(72,56,32,0.07)", xf: { ox: 6, oy: 8 } });
    marks.push({ k: "path", d: path, fill: "rgba(72,56,32,0.08)", xf: { ox: 3.5, oy: 4.5 } });
    marks.push({ k: "path", d: path, fill: "rgba(72,56,32,0.09)", xf: { ox: 1.5, oy: 2 } });
    // steel: shaded quads that follow the bend and the roll of the strip
    for (const m of bladeSteel(shape)) marks.push(m);
    marks.push({ k: "path", d: edgeLine(shape, 1, 0.4), stroke: "#f2f7fa", sw: 1.1, alpha: 0.5 });
    marks.push({ k: "path", d: edgeLine(shape, -1, 0.5), stroke: "#4a5359", sw: 1.1, alpha: 0.5 });
    marks.push({ k: "path", d: path, stroke: "#6f7981", sw: 0.6, alpha: 0.3 });
    for (const m of bladeMarks(shape)) marks.push(m);
  }
  for (const m of hookMarks(sim)) marks.push(m);
  for (const m of caseMarks(sim)) marks.push(m);
  return { marks, mm: tapeMm(sim), len: sim.len, locked: sim.locked, dir: sim.dir };
}
