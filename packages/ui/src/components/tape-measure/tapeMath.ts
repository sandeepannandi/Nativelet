/* Tape measure geometry, springs and draw marks. No React, no Skia. */

export const TW_W = 320;
export const TW_H = 440;

/** Case body in scene units. */
export const TW_CASE = { x: 92, y: 312, w: 128, h: 108, r: 25 };
/** Where the blade leaves the case: a slot in the top wall. */
export const TW_MOUTH = { x: TW_CASE.x + 48, y: TW_CASE.y - 2 };
/** Longest the blade can be pulled, in scene units. */
export const TW_MAX = 272;
/** Blade width in scene units. */
export const TW_BLADE_T = 13;
/** What the tape reads when fully out, in millimetres. */
export const TW_MM_MAX = 2000;
/** The blade stands straight until it is this far out, then starts to lean. */
export const TW_STIFF_AT = 0.3;
/** How far the tip leans over when the blade is fully out, in radians. */
export const TW_LEAN_MAX = (68 * Math.PI) / 180;
/** Pull past this and the blade reads as fully out. */
export const TW_LOCK_STEP = 2;

export type TwGrad = { x0: number; y0: number; x1?: number; y1?: number; radial?: boolean; radius?: number; stops: [number, string][] };
export type TwXform = { rot?: number; sx?: number; ox: number; oy: number };

export type TwMark =
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string | TwGrad; stroke?: string; sw?: number; alpha?: number; xf?: TwXform }
  | { k: "circ"; x: number; y: number; r: number; fill?: string | TwGrad; stroke?: string; sw?: number; alpha?: number; xf?: TwXform }
  | { k: "path"; d: string; fill?: string | TwGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: TwXform };

export type TwSim = {
  /** Blade out of the case, scene units. */
  len: number;
  vel: number;
  /** Held by the thumb lock. */
  locked: boolean;
  /** The finger is on the hook. */
  held: boolean;
  /** Where the finger grabbed, in blade length terms. */
  grabLen: number;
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
  return { len: 0, vel: 0, locked: false, held: false, grabLen: 0, shake: 0, shakeV: 0, ring: 0, ringV: 0, t: 0 };
}

export function tapeReset(sim: TwSim) {
  sim.len = 0;
  sim.vel = 0;
  sim.locked = false;
  sim.held = false;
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

export function tapeToggleLock(sim: TwSim) {
  sim.locked = !sim.locked;
  if (!sim.locked && !sim.held) sim.vel = -12;
}

/**
 * Blade shape. The blade is a cantilever: it leaves the mouth dead straight up
 * and stays stiff, then as it gets long the tip leans further and further over.
 * The centre line is integrated from the local tangent angle so the ticks and
 * the hook can ride the curve.
 */
const CURVE_N = 48;
type TwCurve = { len: number; pts: { x: number; y: number }[] };
let curveCache: TwCurve | null = null;

/** How far the blade has leaned over at its tip, for a given length. */
export function twLean(len: number) {
  const k = Math.max(0, (len / TW_MAX - TW_STIFF_AT) / (1 - TW_STIFF_AT));
  return TW_LEAN_MAX * Math.pow(Math.min(1, k), 1.35);
}

function curveFor(len: number): TwCurve {
  if (curveCache && Math.abs(curveCache.len - len) < 1e-4) return curveCache;
  const L = Math.max(0.0001, len);
  const lean = twLean(len);
  const pts = [{ x: TW_MOUTH.x, y: TW_MOUTH.y }];
  const ds = L / CURVE_N;
  let x = TW_MOUTH.x;
  let y = TW_MOUTH.y;
  for (let i = 1; i <= CURVE_N; i++) {
    const s = (i - 0.5) * ds;
    const phi = lean * Math.pow(s / L, 1.5);
    x += Math.sin(phi) * ds;
    y -= Math.cos(phi) * ds;
    pts.push({ x, y });
  }
  curveCache = { len, pts };
  return curveCache;
}

/** Centre line of the blade at distance s from the mouth. */
export function twBladePoint(len: number, s: number) {
  const c = curveFor(len);
  const t = Math.max(0, Math.min(1, s / Math.max(0.0001, len))) * CURVE_N;
  const i = Math.min(CURVE_N - 1, Math.floor(t));
  const f = t - i;
  const a = c.pts[i];
  const b = c.pts[i + 1];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

function bladeTangent(len: number, s: number) {
  const a = twBladePoint(len, Math.max(0, s - 0.6));
  const b = twBladePoint(len, Math.min(len, s + 0.6));
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const m = Math.hypot(dx, dy) || 1;
  return { dx: dx / m, dy: dy / m };
}

/** Point on the blade edge, offset from the centre line to one side. */
function edgePoint(len: number, s: number, side: number, half = TW_BLADE_T / 2) {
  const p = twBladePoint(len, s);
  const t = bladeTangent(len, s);
  return { x: p.x - t.dy * half * side, y: p.y + t.dx * half * side };
}

/** Polyline along one edge of the blade, used for the steel highlights. */
function edgeLine(len: number, side: number, inset: number) {
  const n = Math.max(6, Math.min(40, Math.round(len / 6)));
  const half = TW_BLADE_T / 2 - inset;
  let d = "";
  for (let i = 0; i <= n; i++) {
    const p = edgePoint(len, (len * i) / n, side, half);
    d += `${i === 0 ? "M" : " L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  }
  return d;
}

export function tapeBladePath(len: number) {
  if (len <= 0.4) return "";
  const steps = Math.max(8, Math.min(40, Math.round(len / 6)));
  const top: string[] = [];
  const bot: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = (len * i) / steps;
    const a = edgePoint(len, s, 1);
    const b = edgePoint(len, s, -1);
    top.push(`${i === 0 ? "M" : "L"}${a.x.toFixed(2)},${a.y.toFixed(2)}`);
    bot.push(`L${b.x.toFixed(2)},${b.y.toFixed(2)}`);
  }
  return top.join(" ") + " " + bot.reverse().join(" ") + " Z";
}

/** Hook tab at the end of the blade. */
export function tapeHookPose(sim: TwSim) {
  const p = twBladePoint(sim.len, sim.len);
  const t = bladeTangent(sim.len, sim.len);
  return { x: p.x, y: p.y, rot: Math.atan2(t.dy, t.dx) };
}

/** Distance along the blade under a point, for dragging. */
export function tapeHitHook(sim: TwSim, x: number, y: number) {
  const h = tapeHookPose(sim);
  return Math.hypot(x - h.x, y - h.y) <= 18;
}

export function tapeGrab(sim: TwSim, x: number, y: number) {
  if (!tapeHitHook(sim, x, y)) return false;
  sim.held = true;
  sim.grabLen = sim.len;
  sim.vel = 0;
  return true;
}

/** Drag the hook: the blade follows the finger, never past the stop. */
export function tapeDrag(sim: TwSim, x: number, y: number) {
  if (!sim.held) return;
  const dx = x - TW_MOUTH.x;
  const dy = y - TW_MOUTH.y;
  const reach = Math.hypot(dx, dy);
  sim.len = Math.max(0, Math.min(TW_MAX, reach - 6));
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
function bladeMarks(sim: TwSim): TwMark[] {
  const marks: TwMark[] = [];
  if (sim.len <= 0.6) return marks;
  const mmPerUnit = TW_MM_MAX / TW_MAX;
  const half = TW_BLADE_T / 2;
  const stepMm = 20;
  for (let mm = 0; mm <= TW_MM_MAX; mm += stepMm) {
    const s = mm / mmPerUnit;
    if (s > sim.len - 1.2) break;
    const major = mm % 100 === 0;
    const mid = mm % 50 === 0;
    const inner = half - (major ? 0.6 : mid ? 1.9 : 3.1);
    const a = edgePoint(sim.len, s, 1, half - 0.7);
    const b = edgePoint(sim.len, s, 1, inner);
    marks.push({ k: "path", d: `M${a.x.toFixed(2)},${a.y.toFixed(2)} L${b.x.toFixed(2)},${b.y.toFixed(2)}`, stroke: "#262b30", sw: major ? 1 : 0.65, alpha: major ? 0.9 : 0.62 });
    if (mm > 0 && mm % 200 === 0) {
      const t = bladeTangent(sim.len, s);
      const p = edgePoint(sim.len, s + 1.7, 1, half - 1.1);
      const xf: TwXform = { rot: Math.atan2(t.dy, t.dx), ox: p.x, oy: p.y };
      for (const g of glyphMarks(String(mm / 10), 5.8, "#1c2126", 0.9, xf)) marks.push(g);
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
  const push = (m: TwMark) => {
    marks.push({ ...m, xf: { ox: dx, oy: 0 } } as TwMark);
  };
  // chrome belt clip, behind the case on the left
  push({ k: "rect", x: c.x - 15, y: c.y + 16, w: 22, h: 60, r: 9, fill: { x0: c.x - 15, y0: c.y + 16, x1: c.x + 7, y1: c.y + 76, stops: [[0, "#f2f6f9"], [0.45, "#c3ccd3"], [1, "#828c94"]] } });
  push({ k: "rect", x: c.x - 11, y: c.y + 34, w: 13, h: 9, r: 4.5, fill: "#5f686f", alpha: 0.45 });
  // shadow, rubber bumper, moulded yellow body
  push({ k: "rect", x: c.x, y: c.y + 6, w: c.w, h: c.h, r: c.r, fill: "rgba(74,52,14,0.22)" });
  push({ k: "rect", x: c.x, y: c.y, w: c.w, h: c.h, r: c.r, fill: { x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h, stops: [[0, "#5d6367"], [0.5, "#3c4145"], [1, "#22262a"]] } });
  push({ k: "rect", x: c.x + 7, y: c.y + 7, w: c.w - 14, h: c.h - 14, r: c.r - 6, fill: { x0: c.x + 7, y0: c.y + 7, x1: c.x + c.w * 0.6, y1: c.y + c.h, stops: [[0, "#f9d356"], [0.4, "#e8ad26"], [1, "#ab771c"]] } });
  push({ k: "path", d: roundRectPath(c.x + 10, c.y + 10, c.w - 20, c.h - 20, c.r - 9), stroke: "#ffe89c", sw: 1.3, alpha: 0.45 });
  push({ k: "path", d: roundRectPath(c.x + 16, c.y + 16, c.w - 32, c.h - 32, c.r - 13), stroke: "#8a5f12", sw: 1, alpha: 0.3 });
  // label plate
  push({ k: "rect", x: c.x + 15, y: c.y + 22, w: 50, h: 15, r: 3, fill: "#f6efdc", alpha: 0.92 });
  push({ k: "path", d: `M${c.x + 20},${c.y + 27.5} L${c.x + 48},${c.y + 27.5}`, stroke: "#3a3325", sw: 1.4, alpha: 0.8 });
  push({ k: "path", d: `M${c.x + 20},${c.y + 32.5} L${c.x + 40},${c.y + 32.5}`, stroke: "#6b6250", sw: 1, alpha: 0.7 });
  // centre screw
  push({ k: "circ", x: c.x + 44, y: c.y + 58, r: 8, fill: { radial: true, x0: c.x + 41.5, y0: c.y + 55, radius: 11, stops: [[0, "#fff3c8"], [0.55, "#e0b043"], [1, "#8b6212"]] } });
  push({ k: "circ", x: c.x + 44, y: c.y + 58, r: 3.2, fill: "#6b4a0d", alpha: 0.6 });
  push({ k: "path", d: `M${c.x + 40},${c.y + 58} L${c.x + 48},${c.y + 58}`, stroke: "#4c3308", sw: 1.1, alpha: 0.5 });
  // thumb lock, sliding down when it bites
  const trackY = c.y + c.h - 42;
  push({ k: "rect", x: c.x + 72, y: trackY, w: 34, h: 28, r: 7, fill: "#7d5510", alpha: 0.3 });
  const lockY = sim.locked ? trackY + 12 : trackY + 2;
  push({ k: "rect", x: c.x + 74, y: lockY, w: 30, h: 15, r: 5, fill: { x0: c.x + 74, y0: lockY, x1: c.x + 104, y1: lockY + 15, stops: [[0, "#6a7176"], [0.45, "#3d4348"], [1, "#1e2226"]] } });
  for (let i = 0; i < 3; i++) push({ k: "path", d: `M${c.x + 80},${lockY + 4 + i * 3.6} L${c.x + 98},${lockY + 4 + i * 3.6}`, stroke: "#aab4bb", sw: 0.9, alpha: 0.5 });
  // mouth: a slot through the top wall, with a steel lip
  const mx = TW_MOUTH.x;
  push({ k: "rect", x: mx - 12, y: c.y - 4, w: 24, h: 16, r: 3.5, fill: { x0: mx - 12, y0: c.y - 4, x1: mx + 12, y1: c.y + 12, stops: [[0, "#9aa4ab"], [0.45, "#616a70"], [1, "#2b3034"]] } });
  push({ k: "rect", x: mx - 6.5, y: c.y - 1, w: 13, h: 7, r: 2, fill: "#0f0e0c", alpha: 0.94 });
  push({ k: "path", d: `M${mx - 12},${c.y + 11.5} L${mx + 12},${c.y + 11.5}`, stroke: "#e8c25a", sw: 1.1, alpha: 0.5 });
  return marks;
}

export type TwScene = { marks: TwMark[]; mm: number; len: number; locked: boolean };

export function tapeScene(sim: TwSim): TwScene {
  const marks: TwMark[] = [];
  marks.push({ k: "rect", x: 0, y: 0, w: TW_W, h: TW_H, r: 0, fill: { x0: 0, y0: 0, x1: 0, y1: TW_H, stops: [[0, "#f9f6ef"], [0.6, "#f2ede0"], [1, "#e9e2d1"]] } });
  // contact shadow under the case
  marks.push({ k: "path", d: roundRectPath(TW_CASE.x + 2, TW_CASE.y + TW_CASE.h - 8, TW_CASE.w - 4, 30, 15), fill: { radial: true, x0: TW_CASE.x + TW_CASE.w / 2, y0: TW_CASE.y + TW_CASE.h + 2, radius: 92, stops: [[0, "rgba(88,68,44,0.28)"], [0.65, "rgba(88,68,44,0.09)"], [1, "rgba(88,68,44,0)"]] } });

  if (sim.len > 0.4) {
    // blade shadow, then the steel with a lit edge and a shaded edge
    const path = tapeBladePath(sim.len);
    marks.push({ k: "path", d: path, fill: "rgba(70,54,32,0.22)", alpha: 0.5, xf: { ox: 3.5, oy: 4 } });
    marks.push({ k: "path", d: path, fill: "#c3ccd3" });
    marks.push({ k: "path", d: edgeLine(sim.len, 1, 2.4), stroke: "#ffffff", sw: 2.4, alpha: 0.7 });
    marks.push({ k: "path", d: edgeLine(sim.len, -1, 2), stroke: "#7d8790", sw: 2, alpha: 0.55 });
    for (const m of bladeMarks(sim)) marks.push(m);
  }
  for (const m of hookMarks(sim)) marks.push(m);
  for (const m of caseMarks(sim)) marks.push(m);
  return { marks, mm: tapeMm(sim), len: sim.len, locked: sim.locked };
}
