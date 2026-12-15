/* Rubber stamp geometry, press physics and draw marks. No React, no Skia. */

export const RS_W = 320;
export const RS_H = 440;

/** The document the stamp lands on. */
export const RS_PAPER = { x: 26, y: 236, w: 268, h: 172, r: 4 };
/** Where the die meets the paper, in scene units. */
export const RS_SURFACE = RS_PAPER.y + 34;
/** Resting height of the die above the paper. */
export const RS_HOVER = 152;
/** The die face, in its own units: the design is authored inside this box. */
export const RS_FACE = { w: 132, h: 48 };
/** The ink pad. */
export const RS_PAD = { x: 16, y: 22, w: 96, h: 56 };

export type RsGrad = { x0: number; y0: number; x1?: number; y1?: number; radial?: boolean; radius?: number; stops: [number, string][] };
export type RsXform = { rot?: number; sx?: number; sy?: number; px?: number; py?: number; ox: number; oy: number };

export type RsMark =
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string | RsGrad; stroke?: string; sw?: number; alpha?: number; xf?: RsXform }
  | { k: "circ"; x: number; y: number; r: number; fill?: string | RsGrad; stroke?: string; sw?: number; alpha?: number; xf?: RsXform }
  | { k: "path"; d: string; fill?: string | RsGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: RsXform };

export type RsImpression = { x: number; y: number; ink: number; seed: number; age: number };

export type RsSim = {
  /** Centre of the die, in scene units. */
  x: number;
  /** Height of the die face above the paper surface; zero means it is down. */
  lift: number;
  liftV: number;
  /** How hard the die is pressed into the paper, 0 to 1. */
  press: number;
  pressV: number;
  /** Held by the finger. */
  held: boolean;
  /** Ink left on the die, 1 fresh from the pad. */
  ink: number;
  /** Impressions already on the paper. */
  marks: RsImpression[];
  /** Set while the die is touching the pad. */
  inching: number;
  t: number;
  seed: number;
};

const HOVER_SPRING = 46;
const HOVER_DAMP = 6.2;

export function rsCreate(): RsSim {
  return {
    x: 188,
    lift: RS_HOVER,
    liftV: 0,
    press: 0,
    pressV: 0,
    held: false,
    ink: 1,
    marks: [],
    inching: 0,
    t: 0,
    seed: 7,
  };
}

export function rsReset(sim: RsSim) {
  const s = rsCreate();
  Object.assign(sim, s);
}

/** The stamp's body, for hit testing: everything above the die. */
export function rsHit(sim: RsSim, x: number, y: number) {
  const dieY = RS_SURFACE - sim.lift;
  return x > sim.x - RS_FACE.w / 2 - 4 && x < sim.x + RS_FACE.w / 2 + 4 && y > dieY - 92 && y < dieY + 6;
}

export function rsGrab(sim: RsSim, x: number, y: number) {
  if (!rsHit(sim, x, y)) return false;
  sim.held = true;
  sim.liftV = 0;
  return true;
}

/** Is the die over the ink pad rather than the document? */
export function rsOverPad(x: number) {
  return x > RS_PAD.x - 10 && x < RS_PAD.x + RS_PAD.w + 10;
}

/**
 * Drag the stamp. It follows the finger horizontally and can be pushed down
 * onto the paper; past the surface the rubber gives, which is the press.
 */
export function rsDrag(sim: RsSim, x: number, y: number) {
  if (!sim.held) return;
  sim.x = Math.max(46, Math.min(RS_W - 46, x));
  const dieY = y;
  const lift = RS_SURFACE - dieY;
  sim.lift = Math.max(-10, Math.min(RS_HOVER + 40, lift));
  if (sim.lift < 0) {
    sim.press = Math.min(1, -sim.lift / 6);
    if (rsOverPad(sim.x)) {
      // Pressed into the pad: the die drinks ink instead of printing.
      sim.inching = 1;
      sim.ink = 1;
    } else if (sim.press > 0.45) {
      rsStamp(sim);
    }
  } else {
    sim.press = Math.max(0, sim.press - 0.2);
  }
}

/** A tap anywhere: the stamp comes down there and prints. */
export function rsTap(sim: RsSim, x: number) {
  sim.x = Math.max(46, Math.min(RS_W - 46, x));
  sim.held = false;
  sim.lift = 0;
  sim.liftV = 0;
  sim.press = 0.85;
  return rsStamp(sim);
}

export function rsRelease(sim: RsSim) {
  sim.held = false;
  sim.inching = 0;
  sim.liftV = 0;
}

/** Lay an impression where the die is, using the ink that is on it. */
export function rsStamp(sim: RsSim) {
  if (sim.ink <= 0.05) return false;
  const last = sim.marks[sim.marks.length - 1];
  if (last && Math.abs(last.x - sim.x) < 6 && Math.abs(last.y - RS_SURFACE) < 6 && last.age < 0.6) return false;
  sim.seed = (sim.seed * 1103515245 + 12345) % 2147483647;
  sim.marks.push({ x: sim.x, y: RS_SURFACE, ink: sim.ink, seed: Math.abs(sim.seed) % 9973, age: 0 });
  if (sim.marks.length > 6) sim.marks.shift();
  sim.ink = Math.max(0, sim.ink - 0.34);
  return true;
}

export function rsStep(sim: RsSim, dt: number) {
  const h = Math.min(dt, 1 / 60);
  const steps = Math.max(1, Math.ceil(h / (1 / 240)));
  const sub = h / steps;
  for (let i = 0; i < steps; i++) {
    if (!sim.held) {
      const a = (RS_HOVER - sim.lift) * HOVER_SPRING - sim.liftV * HOVER_DAMP;
      sim.liftV += a * sub;
      sim.lift += sim.liftV * sub;
      if (sim.lift < 0) {
        sim.lift = 0;
        sim.liftV = Math.abs(sim.liftV) * 0.3;
      }
      sim.press = Math.max(0, sim.press - sub * 3.5);
    }
    if (sim.press < 0) sim.press = 0;
    if (sim.press > 1) sim.press = 1;
    for (const m of sim.marks) m.age += sub;
    sim.t += sub;
  }
}

export function rsRun(sim: RsSim, seconds: number) {
  const n = Math.max(1, Math.round(seconds * 240));
  for (let i = 0; i < n; i++) rsStep(sim, 1 / 240);
}

/* ------------------------------------------------------------------ */
/* The die: one design, drawn mirrored on the rubber and true on paper  */
/* ------------------------------------------------------------------ */

/* Letters as strokes in a 0..1 box, so the design carries no font. */
const LETTERS: Record<string, string> = {
  A: "M0,1 L0.5,0 L1,1 M0.2,0.64 L0.8,0.64",
  P: "M0.1,1 L0.1,0 L0.6,0 Q0.92,0 0.92,0.3 Q0.92,0.6 0.6,0.6 L0.1,0.6",
  R: "M0.1,1 L0.1,0 L0.6,0 Q0.92,0 0.92,0.28 Q0.92,0.56 0.6,0.56 L0.1,0.56 M0.44,0.56 L0.94,1",
  O: "M0.5,0 Q0.08,0 0.08,0.5 Q0.08,1 0.5,1 Q0.92,1 0.92,0.5 Q0.92,0 0.5,0 Z",
  V: "M0,0 L0.5,1 L1,0",
  E: "M0.9,0 L0.1,0 L0.1,1 L0.9,1 M0.1,0.5 L0.7,0.5",
  D: "M0.1,0 L0.1,1 L0.46,1 Q0.9,1 0.9,0.5 Q0.9,0 0.46,0 Z",
};

function word(text: string, size: number, gap: number) {
  let d = "";
  let cx = 0;
  for (const ch of text) {
    const g = LETTERS[ch];
    if (g) {
      const scaled = g.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g, (_m, a, b) => `${(cx + parseFloat(a) * size * 0.72).toFixed(2)},${(parseFloat(b) * size).toFixed(2)}`);
      d += (d ? " " : "") + scaled;
    }
    cx += size * 0.72 + gap;
  }
  return { d, width: cx - gap };
}

/**
 * The die design in its own coordinates: a double rule round the edge, the word
 * across the middle and a rule under it. Mirroring is left to the caller.
 */
export function rsDesign(): RsMark[] {
  const w = RS_FACE.w;
  const h = RS_FACE.h;
  const marks: RsMark[] = [];
  marks.push({ k: "path", d: roundRect(w / 2 - 62, 2, 124, h - 4, 5), stroke: "#000", sw: 3, alpha: 1 });
  marks.push({ k: "path", d: roundRect(w / 2 - 56, 7, 112, h - 14, 3.5), stroke: "#000", sw: 1.2, alpha: 1 });
  const word0 = word("APPROVED", 15, 2.4);
  const x0 = w / 2 - word0.width / 2;
  marks.push({ k: "path", d: shiftPath(word0.d, x0, 15.5), stroke: "#000", sw: 2.2, alpha: 1, cap: "round" });
  marks.push({ k: "path", d: `M${x0 + 6},${h - 11} L${x0 + word0.width - 6},${h - 11}`, stroke: "#000", sw: 1.4, alpha: 1 });
  return marks;
}

function shiftPath(d: string, dx: number, dy: number) {
  return d.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g, (_m, a, b) => `${(parseFloat(a) + dx).toFixed(2)},${(parseFloat(b) + dy).toFixed(2)}`);
}

function roundRect(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, Math.min(w, h) / 2);
  return (
    `M${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} ` +
    `L${x + w},${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} ` +
    `L${x + rr},${y + h} Q${x},${y + h} ${x},${y + h - rr} ` +
    `L${x},${y + rr} Q${x},${y} ${x + rr},${y} Z`
  );
}

/** A repeatable number in 0..1 from a seed, so one press looks like itself. */
function rnd(seed: number, i: number) {
  const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * The impression on the paper: the same design, the right way round, printed in
 * ink that is heavier where the hand pushed and thinner at the far edge, with a
 * little bleed into the paper and a few dry breaks in the fine lines.
 */
export function rsImpression(m: RsImpression): RsMark[] {
  const marks: RsMark[] = [];
  const w = RS_FACE.w;
  const h = RS_FACE.h;
  const xf: RsXform = { rot: -0.045, ox: m.x, oy: m.y, px: 0, py: 0 };
  const strength = 0.34 + m.ink * 0.62;
  // the paper takes the ink more where the press was heaviest: left and centre
  const pressure = (x: number) => {
    const u = (x - w / 2) / (w / 2);
    return Math.max(0.28, Math.min(1, strength * (0.92 - 0.3 * u * u) + 0.06 * Math.sin(m.seed + x * 0.11)));
  };
  let i = 0;
  for (const d of rsDesign()) {
    if (d.k !== "path") continue;
    // no two strokes take quite the same ink: the rubber is not perfectly flat
    const a = pressure(w / 2) * (0.78 + 0.22 * rnd(m.seed, i));
    i++;
    // bleed: a wide soft pass under the ink
    marks.push({ k: "path", d: d.d, stroke: "#5a1d24", sw: (d.sw ?? 2) + 1.8, alpha: 0.16 * a, cap: "round", xf });
    // the ink itself
    marks.push({ k: "path", d: d.d, stroke: "#7c2733", sw: d.sw ?? 2, alpha: a, cap: "round", xf });
  }
  // pooling at the edges of the die, where the rubber pressed hardest
  marks.push({ k: "path", d: roundRect(w / 2 - 62, 2, 124, h - 4, 5), stroke: "#5f1a20", sw: 1, alpha: 0.35 * strength, xf });
  // dry breaks: a few flecks of paper showing through the fine lines
  for (let i = 0; i < 14; i++) {
    const px = rnd(m.seed, i) * w;
    const py = rnd(m.seed, i + 40) * h;
    const r = 0.8 + rnd(m.seed, i + 80) * 1.6;
    marks.push({ k: "circ", x: px, y: py, r, fill: "#f7f2e6", alpha: 0.10 + rnd(m.seed, i + 120) * 0.22, xf });
  }
  return marks;
}

/* ------------------------------------------------------------------ */
/* The object                                                          */
/* ------------------------------------------------------------------ */

/** A lathe profile: pairs of (radius, height from the top), mirrored about cx. */
function turned(cx: number, y0: number, profile: [number, number][]) {
  let d = `M${cx - profile[0][0]},${y0 + profile[0][1]}`;
  for (let i = 1; i < profile.length; i++) {
    const [r0, h0] = profile[i - 1];
    const [r1, h1] = profile[i];
    const my = (h0 + h1) / 2;
    d += ` Q${cx - r0},${y0 + my} ${cx - r1},${y0 + h1}`;
  }
  for (let i = profile.length - 2; i >= 0; i--) {
    const [r0, h0] = profile[i + 1];
    const [r1, h1] = profile[i];
    const my = (h0 + h1) / 2;
    d += ` Q${cx + r0},${y0 + my} ${cx + r1},${y0 + h1}`;
  }
  return d + " Z";
}

/**
 * The stamp, part by part, bottom up: the rubber die with the relief cut into
 * its face and the bond line where it meets the block, the chamfered walnut
 * block with its grain and its top face, the brass ferrule, and the turned
 * handle with its waist, its knob and the light down one side.
 */
export function rsBody(sim: RsSim): RsMark[] {
  const marks: RsMark[] = [];
  const cx = sim.x;
  const squash = 1 - sim.press * 0.15;
  const halfW = RS_FACE.w / 2;
  const dieY = RS_SURFACE - sim.lift;

  // --- rubber die: a slab with a bevelled edge, bonded under the block
  const dieH = 12 * squash;
  const dieTop = dieY - dieH;
  marks.push({ k: "rect", x: cx - halfW + 1, y: dieTop, w: RS_FACE.w - 2, h: dieH, r: 2, fill: { x0: cx - halfW, y0: dieTop, x1: cx + halfW, y1: dieTop, stops: [[0, "#9b4a3c"], [0.25, "#7c332a"], [0.6, "#5d241f"], [1, "#38120f"]] } });
  marks.push({ k: "path", d: `M${cx - halfW + 2},${dieTop + 1.2} L${cx + halfW - 2},${dieTop + 1.2}`, stroke: "#c07a66", sw: 1, alpha: 0.45 });
  // the relief, seen edge-on on the face, mirrored
  const faceXf: RsXform = { ox: cx + RS_FACE.w / 2, oy: dieTop + 1, sx: -1, rot: 0, px: 0, py: 0 };
  for (const m of rsDesign()) {
    if (m.k !== "path") continue;
    marks.push({ k: "path", d: m.d, stroke: "#2b0d0b", sw: (m.sw ?? 2) * 0.5, alpha: 0.65, cap: "round", xf: { ...faceXf, sy: 0.2 } });
  }
  marks.push({ k: "path", d: `M${cx - halfW},${dieY - 0.5} L${cx + halfW},${dieY - 0.5}`, stroke: "#1d0806", sw: 1.2, alpha: 0.6 });

  // --- walnut block: chamfered plinth, a top face and grain down the sides
  const blockH = 30;
  const blockY = dieTop - blockH;
  const bw = RS_FACE.w + 6;
  marks.push({ k: "rect", x: cx - bw / 2, y: blockY, w: bw, h: blockH, r: 3, fill: { x0: cx - bw / 2, y0: blockY, x1: cx + bw / 2, y1: blockY + blockH, stops: [[0, "#8a5730"], [0.32, "#6b4023"], [0.72, "#4d2c17"], [1, "#331a0d"]] } });
  // chamfer along the top edge
  marks.push({ k: "path", d: `M${cx - bw / 2},${blockY + 5} L${cx - bw / 2 + 5},${blockY} L${cx + bw / 2 - 5},${blockY} L${cx + bw / 2},${blockY + 5}`, fill: "#a06a3c", alpha: 0.9 });
  marks.push({ k: "path", d: `M${cx - bw / 2},${blockY + 5} L${cx + bw / 2},${blockY + 5}`, stroke: "#2c160b", sw: 1, alpha: 0.45 });
  // grain
  for (let i = 0; i < 7; i++) {
    const gy = blockY + 9 + i * 3.1;
    const bow = (i % 2 ? 1.3 : -1.1) * (0.6 + (i % 3) * 0.3);
    marks.push({ k: "path", d: `M${cx - bw / 2 + 5},${gy} Q${cx},${gy + bow} ${cx + bw / 2 - 5},${gy + (i % 2 ? 0.4 : -0.3)}`, stroke: "#2a1409", sw: 0.7, alpha: 0.3 });
  }
  marks.push({ k: "path", d: `M${cx - bw / 2 + 1.5},${blockY + 2} L${cx - bw / 2 + 1.5},${blockY + blockH - 2}`, stroke: "#c08a56", sw: 1.2, alpha: 0.4 });
  marks.push({ k: "path", d: `M${cx + bw / 2 - 1.5},${blockY + 2} L${cx + bw / 2 - 1.5},${blockY + blockH - 2}`, stroke: "#1f0f07", sw: 1.4, alpha: 0.5 });
  // bond line where the rubber meets the wood
  marks.push({ k: "path", d: `M${cx - halfW - 2},${dieTop} L${cx + halfW + 2},${dieTop}`, stroke: "#1b0c05", sw: 1.6, alpha: 0.65 });

  // --- brass ferrule between the block and the handle
  const ferY = blockY;
  const ferH = 9;
  marks.push({ k: "rect", x: cx - 13, y: ferY - ferH, w: 26, h: ferH, r: 1.5, fill: { x0: cx - 13, y0: ferY - ferH, x1: cx + 13, y1: ferY - ferH, stops: [[0, "#8a6a2c"], [0.18, "#e8cf8a"], [0.42, "#b8923f"], [0.72, "#7d5f26"], [1, "#4d3a16"]] } });
  marks.push({ k: "path", d: `M${cx - 13},${ferY - ferH + 0.8} L${cx + 13},${ferY - ferH + 0.8}`, stroke: "#f7e7b4", sw: 1, alpha: 0.7 });
  marks.push({ k: "path", d: `M${cx - 13},${ferY - 0.8} L${cx + 13},${ferY - 0.8}`, stroke: "#3d2d10", sw: 1, alpha: 0.6 });

  // --- turned handle: knob, waist, stem, all one profile
  const handleTop = ferY - ferH;
  const profile: [number, number][] = [
    [0.6, 0],
    [7, 2.5],
    [13.5, 8],
    [15, 14],
    [12.5, 20],
    [9, 24],
    [7.5, 30],
    [8.5, 36],
    [11, 40],
    [12, 44],
  ];
  const handleH = 44;
  const grad = { x0: cx - 15, y0: 0, x1: cx + 15, y1: 0, stops: [[0, "#b57e46"], [0.22, "#e0b077"], [0.45, "#c08a4e"], [0.75, "#8a5a2c"], [1, "#5c3a1a"]] as [number, string][] };
  marks.push({ k: "path", d: turned(cx, handleTop - handleH, profile), fill: grad });
  marks.push({ k: "path", d: turned(cx, handleTop - handleH, profile), stroke: "#4a2c13", sw: 0.9, alpha: 0.55 });
  // turned rings catch the light
  marks.push({ k: "path", d: `M${cx - 7.6},${handleTop - handleH + 30} Q${cx},${handleTop - handleH + 31.4} ${cx + 7.6},${handleTop - handleH + 30}`, stroke: "#f2d6a6", sw: 1, alpha: 0.5 });
  marks.push({ k: "path", d: `M${cx - 8.6},${handleTop - handleH + 36} Q${cx},${handleTop - handleH + 37.2} ${cx + 8.6},${handleTop - handleH + 36}`, stroke: "#3f2510", sw: 1, alpha: 0.4 });
  // the light down one side of the knob, and the shadow down the other
  marks.push({ k: "path", d: `M${cx - 9},${handleTop - handleH + 5} Q${cx - 12.5},${handleTop - handleH + 12} ${cx - 10},${handleTop - handleH + 19}`, stroke: "#ffeccd", sw: 2.4, alpha: 0.5 });
  marks.push({ k: "path", d: `M${cx + 10},${handleTop - handleH + 4} Q${cx + 14},${handleTop - handleH + 12} ${cx + 11},${handleTop - handleH + 20}`, stroke: "#2e1a0a", sw: 2.2, alpha: 0.35 });
  // the top of the knob, seen a little from above
  marks.push({ k: "circ", x: cx, y: handleTop - handleH + 1.5, r: 6, fill: { radial: true, x0: cx - 2, y0: handleTop - handleH, radius: 9, stops: [[0, "#f6d7a6"], [0.6, "#c08a4e"], [1, "#8a5a2c"]] } });
  return marks;
}

/** Ink pad: a tin with a soaked felt block. */
export function rsPad(sim: RsSim): RsMark[] {
  const p = RS_PAD;
  const marks: RsMark[] = [];
  marks.push({ k: "rect", x: p.x + 3, y: p.y + 6, w: p.w, h: p.h, r: 8, fill: "rgba(60,45,25,0.18)" });
  marks.push({ k: "rect", x: p.x, y: p.y, w: p.w, h: p.h, r: 8, fill: { x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h, stops: [[0, "#c9d2d8"], [0.4, "#9aa4ac"], [1, "#5f686f"]] } });
  marks.push({ k: "rect", x: p.x + 6, y: p.y + 5, w: p.w - 12, h: p.h - 11, r: 5, fill: { x0: p.x, y0: p.y + 5, x1: p.x + p.w, y1: p.y + p.h - 6, stops: [[0, "#8d3a40"], [0.5, "#6d2530"], [1, "#4a1720"]] } });
  marks.push({ k: "path", d: roundRect(p.x + 6, p.y + 5, p.w - 12, p.h - 11, 5), stroke: "#2c0d12", sw: 1, alpha: 0.5 });
  marks.push({ k: "path", d: `M${p.x + 1},${p.y + 1.5} L${p.x + p.w - 1},${p.y + 1.5}`, stroke: "#eef4f7", sw: 1.4, alpha: 0.6 });
  // the sheen of wet ink, stronger right after a dip
  marks.push({ k: "path", d: roundRect(p.x + 14, p.y + 14, p.w - 40, p.h - 30, 6), fill: "#b4555c", alpha: 0.18 + sim.inching * 0.2 });
  return marks;
}

export type RsScene = { marks: RsMark[]; pressed: boolean; ink: number; marks_count: number };

export function rsScene(sim: RsSim): RsScene {
  const marks: RsMark[] = [];
  // desk
  marks.push({ k: "rect", x: 0, y: 0, w: RS_W, h: RS_H, r: 0, fill: { x0: 0, y0: 0, x1: 0, y1: RS_H, stops: [[0, "#fbf8f1"], [0.6, "#f4efe3"], [1, "#e6ddcb"]] } });
  // the document, a sheet with a printed heading, lying a little askew
  const sheetXf: RsXform = { rot: -0.03, ox: RS_PAPER.x + RS_PAPER.w / 2, oy: RS_PAPER.y + RS_PAPER.h / 2, px: 0, py: 0 };
  marks.push({ k: "rect", x: -RS_PAPER.w / 2 + 4, y: -RS_PAPER.h / 2 + 7, w: RS_PAPER.w, h: RS_PAPER.h, r: 4, fill: "rgba(70,55,30,0.16)", xf: sheetXf });
  marks.push({ k: "rect", x: -RS_PAPER.w / 2, y: -RS_PAPER.h / 2, w: RS_PAPER.w, h: RS_PAPER.h, r: 4, fill: { x0: -RS_PAPER.w / 2, y0: -RS_PAPER.h / 2, x1: RS_PAPER.w / 2, y1: RS_PAPER.h / 2, stops: [[0, "#fffdf7"], [0.6, "#fbf7ec"], [1, "#f3ecdc"]] }, xf: sheetXf });
  marks.push({ k: "path", d: `M${-RS_PAPER.w / 2 + 18},${-RS_PAPER.h / 2 + 22} L${-RS_PAPER.w / 2 + 120},${-RS_PAPER.h / 2 + 22}`, stroke: "#b9b2a0", sw: 2.2, alpha: 0.8, xf: sheetXf });
  for (let i = 0; i < 5; i++) {
    const y = -RS_PAPER.h / 2 + 44 + i * 13;
    const w = i === 4 ? 120 : RS_PAPER.w - 36 - (i % 2) * 30;
    marks.push({ k: "path", d: `M${-RS_PAPER.w / 2 + 18},${y} L${-RS_PAPER.w / 2 + 18 + w},${y}`, stroke: "#c3bba8", sw: 1.2, alpha: 0.65, xf: sheetXf });
  }
  for (const m of rsPad(sim)) marks.push(m);
  // impressions already on the paper
  for (const imp of sim.marks) {
    for (const m of rsImpression(imp)) marks.push(m);
  }
  // the stamp's shadow on the document, soft when it is high and tight when it is low
  const spread = 0.5 + Math.min(1, sim.lift / RS_HOVER) * 1.6;
  const shY = RS_SURFACE + 6 + Math.min(1, sim.lift / RS_HOVER) * 26;
  marks.push({ k: "rect", x: sim.x - 50 * spread, y: shY - 4 * spread, w: 100 * spread, h: 12 * spread, r: 6 * spread, fill: { radial: true, x0: sim.x, y0: shY + 2 * spread, radius: 58 * spread, stops: [[0, "rgba(70,55,30,0.20)"], [0.55, "rgba(70,55,30,0.07)"], [1, "rgba(70,55,30,0)"]] } });
  for (const m of rsBody(sim)) marks.push(m);
  return { marks, pressed: sim.press > 0.4, ink: sim.ink, marks_count: sim.marks.length };
}
