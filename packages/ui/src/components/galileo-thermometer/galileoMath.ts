// Galileo thermometer: a sealed glass cylinder of clear spirit with six tagged
// bulbs of graded density in it. The liquid contracts as it cools, so its
// density rises and bulbs come up one at a time; warm it and they go down one
// at a time. Every bulb is a real body here: buoyancy from the liquid's density
// at the set temperature, viscous drag, circle collisions as bulbs pass each
// other, and walls. Nothing is scripted.
//
// Units are millimetres of the instrument. Densities are kg/m3 for ethanol.
// The density contrast between a bulb and the liquid is under a tenth of a
// percent, which in reality moves a bulb over about ten seconds. GT_GAIN
// scales the net force so the same crossing takes about a second and a half on
// screen. The gain changes the speed, never the order: which bulb floats at
// which temperature is exact.

export const GT_W = 320;
export const GT_H = 404;

// Glass
export const GT_TUBE_X = 108;
export const GT_TUBE_W = 88;
export const GT_TUBE_TOP = 52;
export const GT_TUBE_BOT = 350;
export const GT_INNER = 5; // glass wall thickness

// Scale, to the right of the tube
export const GT_SCALE_X = 240;
export const GT_SCALE_TOP = 66;
export const GT_SCALE_BOT = 338;
export const GT_TEMP_MIN = 15;
export const GT_TEMP_MAX = 25;

// Bulbs
export const GT_TAGS = [16, 18, 20, 22, 24, 26];
export const GT_RHO_20 = 789.3; // ethanol at 20 C
export const GT_BETA = 0.00109; // cubical expansion of ethanol, per K
export const GT_GAIN = 62; // visual gain on the buoyant force
export const GT_G = 9810; // mm/s2

export const GT_R = 19; // collision radius of a bulb, wide enough for the tag to hang clear
export const GT_R_DRAW = 14; // drawn glass radius
export const GT_K_DRAG = 3.4; // 1/s, viscous drag in the spirit
export const GT_K_LANE = 26; // 1/s2, pull back to the bulb's lane
export const GT_K_LANE_DAMP = 5.2;
export const GT_REST = 0.12;
export const GT_SLEEP_V = 1.4; // mm/s
export const GT_SLEEP_FRAMES = 24;

export const GT_COLORS = ["#c8862a", "#b0453a", "#2f6f9e", "#4a7a46", "#6d4a86", "#2f7d78"];

export type GtBulb = {
  tag: number;
  rho: number;
  color: string;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  homeX: number;
  rest: number;
  asleep: boolean;
};

export type GtSim = {
  /** Temperature the room is held at, in C. */
  temp: number;
  /** Temperature the pointer is dragging toward, for smoothing the control. */
  set: number;
  bulbs: GtBulb[];
  time: number;
  dragging: boolean;
  /** Highest speed seen since the last settle, for diagnostics. */
  peak: number;
  crossings: number;
};

export function gtLiquidDensity(temp: number) {
  return GT_RHO_20 * (1 - GT_BETA * (temp - 20));
}

/** Density a bulb needs to cross at its tag: it floats below the tag, sinks above. */
export function gtBulbDensity(tag: number) {
  return gtLiquidDensity(tag);
}

/** Which bulbs are afloat at a temperature, from density alone. */
export function gtFloatCount(temp: number) {
  const rho = gtLiquidDensity(temp);
  let n = 0;
  for (const tag of GT_TAGS) if (gtBulbDensity(tag) < rho) n++;
  return n;
}

/** The tag of the coldest bulb still afloat, which is what the instrument reads. */
export function gtReadingAt(temp: number): number | null {
  const rho = gtLiquidDensity(temp);
  let best: number | null = null;
  for (const tag of GT_TAGS) if (gtBulbDensity(tag) < rho && (best === null || tag < best)) best = tag;
  return best;
}

/** What the instrument reads at the temperature it is held at. The bulbs are
 *  on their way to this; each one crosses when the spirit passes its tag. */
export function gtReading(s: GtSim): number | null {
  return gtReadingAt(s.temp);
}

export function gtAfloatCount(s: GtSim) {
  return gtFloatCount(s.temp);
}

export function gtCreate(temp = 21): GtSim {
  const innerL = GT_TUBE_X + GT_INNER + GT_R;
  const innerR = GT_TUBE_X + GT_TUBE_W - GT_INNER - GT_R;
  const span = innerR - innerL;
  const rho = gtLiquidDensity(temp);
  // Floaters stack at the top, sunk bulbs rest at the bottom, in density order.
  // Afloat bulbs stack under the cap with the warmest tag on top; the cold,
  // dense ones lie at the bottom of that stack. Sunk bulbs pile on the floor
  // with the coldest, densest one underneath.
  const floating = GT_TAGS.filter((t) => gtBulbDensity(t) < rho).sort((a, b) => b - a);
  const sunk = GT_TAGS.filter((t) => gtBulbDensity(t) >= rho).sort((a, b) => a - b);
  const bulbs: GtBulb[] = [];
  const top = GT_TUBE_TOP + GT_INNER + GT_R + 2;
  const bot = GT_TUBE_BOT - GT_INNER - GT_R - 2;
  floating.forEach((tag, i) => {
    bulbs.push(mkBulb(tag, GT_TAGS.indexOf(tag), innerL + (span * (i % 2 ? 0.72 : 0.28)), top + i * GT_R * 2.02));
  });
  sunk.forEach((tag, i) => {
    bulbs.push(mkBulb(tag, GT_TAGS.indexOf(tag), innerL + (span * (i % 2 ? 0.28 : 0.72)), bot - i * GT_R * 2.02));
  });
  bulbs.sort((a, b) => GT_TAGS.indexOf(a.tag) - GT_TAGS.indexOf(b.tag));
  return { temp, set: temp, bulbs, time: 0, dragging: false, peak: 0, crossings: 0 };
}

function mkBulb(tag: number, i: number, x: number, y: number): GtBulb {
  return {
    tag,
    rho: gtBulbDensity(tag),
    color: GT_COLORS[i % GT_COLORS.length],
    r: GT_R,
    x,
    y,
    vx: 0,
    vy: 0,
    homeX: x,
    rest: 0,
    asleep: true,
  };
}

export function gtSetTemp(s: GtSim, temp: number) {
  const t = Math.min(GT_TEMP_MAX, Math.max(GT_TEMP_MIN, temp));
  if (Math.abs(t - s.temp) > 1e-9) {
    s.temp = t;
    s.set = t;
    for (const b of s.bulbs) {
      b.asleep = false;
      b.rest = 0;
    }
  }
}

export function gtNudgeTemp(s: GtSim, d: number) {
  gtSetTemp(s, s.temp + d);
}

/** Where a temperature sits on the brass scale, in scene units. */
export function gtTempToY(temp: number) {
  const f = (temp - GT_TEMP_MIN) / (GT_TEMP_MAX - GT_TEMP_MIN);
  return GT_SCALE_BOT - f * (GT_SCALE_BOT - GT_SCALE_TOP);
}

export function gtYToTemp(y: number) {
  const f = (GT_SCALE_BOT - y) / (GT_SCALE_BOT - GT_SCALE_TOP);
  return GT_TEMP_MIN + Math.min(1, Math.max(0, f)) * (GT_TEMP_MAX - GT_TEMP_MIN);
}

/** True when a pointer at (x, y) is on the scale or its knob, where a drag sets the temperature. */
export function gtOnScale(x: number, y: number) {
  if (x < GT_SCALE_X - 26 || x > GT_SCALE_X + 30) return false;
  return y > GT_SCALE_TOP - 24 && y < GT_SCALE_BOT + 24;
}

export function gtStep(s: GtSim, dt: number) {
  const h = Math.min(0.05, Math.max(0.001, dt));
  const sub = 6;
  const step = h / sub;
  const rho = gtLiquidDensity(s.temp);
  s.time += h;
  for (let k = 0; k < sub; k++) {
    for (const b of s.bulbs) {
      // Buoyancy minus weight, per unit mass. Positive is down.
      if (b.asleep) continue;
      // Vertical: buoyancy minus weight, per unit mass (positive is down), less drag.
      const ay = (GT_G * GT_GAIN * (b.rho - rho)) / b.rho - GT_K_DRAG * b.vy;
      // Lateral: the bulb rides back to its own lane, so bulbs cross side by side.
      const ax = -GT_K_LANE * (b.x - b.homeX) - GT_K_LANE_DAMP * b.vx;
      b.vy += ay * step;
      b.vx += ax * step;
      b.y += b.vy * step;
      b.x += b.vx * step;
    }
    // Resolve contacts and walls together, a few times, so a bulb wedged
    // between two others (or pinned under the floor) still ends up apart.
    for (let pass = 0; pass < 4; pass++) {
      gtCollide(s, step);
      gtWalls(s);
    }
  }
  gtSettle(s);
  let peak = 0;
  for (const b of s.bulbs) peak = Math.max(peak, Math.hypot(b.vx, b.vy));
  s.peak = peak;
}

function gtCollide(s: GtSim, dt: number) {
  const n = s.bulbs.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = s.bulbs[i];
      const b = s.bulbs[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      const min = a.r + b.r;
      if (d >= min || d === 0) continue;
      const nx = dx / d;
      const ny = dy / d;
      const overlap = min - d;
      // Positional correction first so stacked bulbs cannot sink into each other.
      const push = overlap / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        const jimp = (-(1 + GT_REST) * vn) / 2;
        a.vx -= jimp * nx;
        a.vy -= jimp * ny;
        b.vx += jimp * nx;
        b.vy += jimp * ny;
      }
      a.asleep = false;
      b.asleep = false;
      a.rest = 0;
      b.rest = 0;
    }
  }
}

function gtWalls(s: GtSim) {
  const left = GT_TUBE_X + GT_INNER;
  const right = GT_TUBE_X + GT_TUBE_W - GT_INNER;
  const top = GT_TUBE_TOP + GT_INNER;
  const bottom = GT_TUBE_BOT - GT_INNER;
  for (const b of s.bulbs) {
    if (b.x - b.r < left) {
      b.x = left + b.r;
      b.vx = Math.abs(b.vx) * GT_REST;
    } else if (b.x + b.r > right) {
      b.x = right - b.r;
      b.vx = -Math.abs(b.vx) * GT_REST;
    }
    if (b.y - b.r < top) {
      b.y = top + b.r;
      b.vy = Math.abs(b.vy) * GT_REST;
    } else if (b.y + b.r > bottom) {
      b.y = bottom - b.r;
      b.vy = -Math.abs(b.vy) * GT_REST;
    }
  }
}

// Bulbs that are done moving go to sleep, so nothing twitches at rest.
function gtSettle(s: GtSim) {
  const rho = gtLiquidDensity(s.temp);
  for (const b of s.bulbs) {
    const net = (GT_G * GT_GAIN * (b.rho - rho)) / b.rho;
    const v = Math.hypot(b.vx, b.vy);
    if (v < GT_SLEEP_V && Math.abs(net) < 4 && Math.abs(b.x - b.homeX) < 1.5) {
      b.rest++;
      if (b.rest > GT_SLEEP_FRAMES) {
        b.vx = 0;
        b.vy = 0;
        b.asleep = true;
      }
    } else b.rest = 0;
  }
}

// ---------------------------------------------------------------- scene marks

export type GtGrad = { stops: [number, string][]; radial?: boolean; x0: number; y0: number; x1?: number; y1?: number; radius?: number };
export type GtShadow = { blur: number; dx: number; dy: number; color: string };

type Paint = string | GtGrad;

export type GtMark =
  | { k: 'group'; m: [number, number, number, number, number, number]; marks: GtMark[] }
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: Paint; stroke?: string; sw?: number; alpha?: number; shadow?: GtShadow }
  | { k: 'circ'; x: number; y: number; r: number; fill?: Paint; stroke?: string; sw?: number; alpha?: number; shadow?: GtShadow }
  | { k: 'poly'; pts: number[]; fill?: Paint; stroke?: string; sw?: number; alpha?: number; cap?: 'round' | 'butt'; shadow?: GtShadow }
  | { k: 'path'; d: string; fill?: Paint; stroke?: string; sw?: number; alpha?: number; cap?: 'round' | 'butt'; shadow?: GtShadow };

const hex2rgb = (h: string) => {
  const s = h.replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as [number, number, number];
};
const rgb = (r: number, g: number, b: number, a = 1) =>
  `rgba(${Math.round(Math.max(0, Math.min(255, r)))}, ${Math.round(Math.max(0, Math.min(255, g)))}, ${Math.round(Math.max(0, Math.min(255, b)))}, ${a})`;
export const gtLighten = (h: string, f: number) => {
  const [r, g, b] = hex2rgb(h);
  return rgb(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f);
};
export const gtDarken = (h: string, f: number) => {
  const [r, g, b] = hex2rgb(h);
  return rgb(r * (1 - f), g * (1 - f), b * (1 - f));
};

const BRASS = '#b08d57';
const BRASS_DARK = '#7d5f33';
const BRASS_LIGHT = '#e7cda0';
const INK = '#2b2113';
const GLASS_EDGE = 'rgba(126,146,132,0.55)';

const V = (x: number, y0: number, y1: number, stops: [number, string][]): GtGrad => ({ x0: x, y0, x1: x, y1, stops });
const H = (y: number, x0: number, x1: number, stops: [number, string][]): GtGrad => ({ x0, y0: y, x1, y1: y, stops });
const R = (x: number, y: number, radius: number, stops: [number, string][]): GtGrad => ({ x0: x, y0: y, radius, radial: true, stops });

/** A stroked arc as an SVG path, angles in radians, 0 at three o'clock going clockwise. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
  return `M ${p(a0)} A ${r} ${r} 0 ${large} 1 ${p(a1)}`;
}

// Seven-segment strokes, so a stamped tag reads the same on the web and in Skia
// without a font file.
const SEGS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
  '5': 'afgcd', '6': 'afgecd', '7': 'abc', '8': 'abcdefg', '9': 'abfgcd',
};

function segLine(seg: string, x: number, y: number, w: number, h: number): number[] {
  const t = h / 2;
  switch (seg) {
    case 'a': return [x, y, x + w, y];
    case 'b': return [x + w, y, x + w, y + t];
    case 'c': return [x + w, y + t, x + w, y + h];
    case 'd': return [x, y + h, x + w, y + h];
    case 'e': return [x, y + t, x, y + h];
    case 'f': return [x, y, x, y + t];
    default: return [x, y + t, x + w, y + t];
  }
}

/** Stamped or engraved numerals, centred on cx. The light copy sits under the dark one. */
function stamped(text: string, cx: number, top: number, h: number, color = INK, sw = 1.5, engrave = false): GtMark[] {
  const w = h * 0.52;
  const gap = h * 0.34;
  const total = text.length * w + (text.length - 1) * gap;
  const out: GtMark[] = [];
  let x = cx - total / 2;
  for (const ch of text) {
    for (const seg of SEGS[ch] ?? '') {
      const pts = segLine(seg, x, top, w, h);
      if (engrave) out.push({ k: 'poly', pts: [pts[0], pts[1] + 0.55, pts[2], pts[3] + 0.55], stroke: 'rgba(255,244,214,0.28)', sw, cap: 'round' });
      out.push({ k: 'poly', pts, stroke: color, sw, cap: 'round' });
    }
    x += w + gap;
  }
  return out;
}

function scaleMarks(): GtMark[] {
  const out: GtMark[] = [];
  for (let t = GT_TEMP_MIN; t <= GT_TEMP_MAX + 1e-9; t += 0.5) {
    const y = gtTempToY(t);
    const major = Math.abs(t - Math.round(t)) < 1e-9;
    const len = major ? 10 : 5.5;
    out.push({ k: 'poly', pts: [GT_SCALE_X - len, y + 0.9, GT_SCALE_X, y + 0.9], stroke: 'rgba(255,244,214,0.35)', sw: 1, cap: 'round' });
    out.push({ k: 'poly', pts: [GT_SCALE_X - len, y, GT_SCALE_X, y], stroke: '#5d451f', sw: major ? 1.5 : 1, cap: 'round', alpha: major ? 0.9 : 0.6 });
    if (major && Math.round(t) % 2 === 0) {
      for (const m of stamped(String(Math.round(t)), GT_SCALE_X + 18, y - 4, 8, '#5d451f', 1.3, true)) out.push(m);
    }
  }
  return out;
}

/** One bulb: a glass sphere with coloured spirit in it, lit from the upper left. */
function bulbMarks(b: GtBulb, tagY: number): GtMark[] {
  const out: GtMark[] = [];
  const R0 = GT_R_DRAW;
  const c = b.color;

  // Wire hanger: two strands from the glass neck to the tag's corners.
  out.push({ k: 'path', d: `M ${b.x - 4} ${b.y + R0 - 2} L ${b.x - 8} ${tagY} M ${b.x + 4} ${b.y + R0 - 2} L ${b.x + 8} ${tagY}`, stroke: '#6f5630', sw: 0.9 });

  // Shadow the bulb throws down the glass, then the tag it hangs from.
  out.push({ k: 'circ', x: b.x + 2.2, y: b.y + 3.4, r: R0 * 1.02, fill: 'rgba(38,52,42,0.20)', shadow: { blur: 3, dx: 0, dy: 0, color: 'rgba(38,52,42,0.16)' } });

  // The glass sphere: white where the light hits, saturated through the
  // middle, dark at the far rim, which is what makes it read as round.
  out.push({
    k: 'circ', x: b.x, y: b.y, r: R0,
    fill: R(b.x - R0 * 0.4, b.y - R0 * 0.46, R0 * 1.5, [
      [0, '#ffffff'],
      [0.13, gtLighten(c, 0.9)],
      [0.32, gtLighten(c, 0.42)],
      [0.6, c],
      [0.84, gtDarken(c, 0.46)],
      [1, gtDarken(c, 0.72)],
    ]),
  });

  // The spirit inside it: a smaller sphere, denser in colour, with its own
  // surface line, so the bulb reads as filled rather than painted.
  out.push({
    k: 'circ', x: b.x, y: b.y + R0 * 0.08, r: R0 * 0.66,
    fill: R(b.x - R0 * 0.18, b.y - R0 * 0.12, R0 * 1.0, [
      [0, gtLighten(c, 0.3)],
      [0.45, c],
      [0.82, gtDarken(c, 0.3)],
      [1, gtDarken(c, 0.5)],
    ]),
  });
  out.push({ k: 'path', d: `M ${b.x - R0 * 0.52} ${b.y - R0 * 0.02} Q ${b.x} ${b.y - R0 * 0.3} ${b.x + R0 * 0.52} ${b.y - R0 * 0.02}`, stroke: gtLighten(c, 0.55), sw: 1.1 });
  out.push({ k: 'path', d: `M ${b.x - R0 * 0.5} ${b.y + R0 * 0.02} Q ${b.x} ${b.y - R0 * 0.24} ${b.x + R0 * 0.5} ${b.y + R0 * 0.02}`, stroke: gtDarken(c, 0.25), sw: 0.8, alpha: 0.5 });

  // Glass: a bright rim all round, the wall's thickness inside it, a stronger
  // catch on the lower right, and the specular from the light above.
  out.push({ k: 'circ', x: b.x, y: b.y, r: R0 - 1.9, stroke: 'rgba(255,255,255,0.5)', sw: 1.3 });
  out.push({ k: 'circ', x: b.x, y: b.y, r: R0 - 2.4, stroke: 'rgba(255,255,255,0.22)', sw: 1 });
  out.push({ k: 'circ', x: b.x, y: b.y, r: R0 - 0.3, stroke: 'rgba(44,60,50,0.38)', sw: 1 });
  out.push({ k: 'path', d: arc(b.x, b.y, R0 - 1.3, 0.3, 2.0), stroke: 'rgba(255,255,255,0.45)', sw: 1.8 });
  out.push({ k: 'path', d: arc(b.x, b.y, R0 - 1.3, 3.35, 4.15), stroke: 'rgba(255,255,255,0.18)', sw: 1.2 });
  out.push({ k: 'circ', x: b.x - R0 * 0.4, y: b.y - R0 * 0.46, r: R0 * 0.32, fill: R(b.x - R0 * 0.4, b.y - R0 * 0.46, R0 * 0.36, [[0, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]) });
  out.push({ k: 'circ', x: b.x - R0 * 0.42, y: b.y - R0 * 0.48, r: R0 * 0.12, fill: 'rgba(255,255,255,0.95)' });
  // Light focused through the sphere and thrown onto the glass below it.
  out.push({ k: 'circ', x: b.x + 1.5, y: b.y + R0 + 3.5, r: R0 * 0.6, fill: R(b.x + 1.5, b.y + R0 + 3.5, R0 * 0.6, [[0, 'rgba(255,252,226,0.32)'], [1, 'rgba(255,252,226,0)']]) });

  // The tag: a brass plate with a bevel, the temperature stamped into it.
  out.push({ k: 'rect', x: b.x - 12, y: tagY + 1.8, w: 24, h: 12, r: 2, fill: 'rgba(38,52,42,0.22)', shadow: { blur: 2.5, dx: 0, dy: 0, color: 'rgba(38,52,42,0.18)' } });
  out.push({
    k: 'rect', x: b.x - 12, y: tagY, w: 24, h: 12, r: 2,
    fill: V(b.x, tagY, tagY + 12, [[0, '#f2dfb8'], [0.28, BRASS], [0.78, '#8f6f3f'], [1, '#5f4623']]),
  });
  out.push({ k: 'rect', x: b.x - 12, y: tagY, w: 24, h: 1.8, r: 0.9, fill: 'rgba(255,248,226,0.8)' });
  out.push({ k: 'rect', x: b.x - 12, y: tagY, w: 24, h: 12, r: 2, stroke: 'rgba(74,56,26,0.6)', sw: 0.8 });
  for (const m of stamped(String(b.tag), b.x, tagY + 2.9, 6.6, INK, 1.25, false)) out.push(m);
out.push({ k: 'rect', x: b.x - 12, y: tagY + 10.6, w: 24, h: 1.4, r: 0.7, fill: 'rgba(60,44,20,0.35)' });
  return out;
}

export function gtScene(s: GtSim): { marks: GtMark[]; reading: number | null; afloat: number } {
  const marks: GtMark[] = [];
  const tubeL = GT_TUBE_X;
  const tubeR = GT_TUBE_X + GT_TUBE_W;
  const tubeW = GT_TUBE_W;
  const tubeH = GT_TUBE_BOT - GT_TUBE_TOP;
  const innerL = tubeL + GT_INNER;
  const innerR = tubeR - GT_INNER;

  // Bench, and the shadow the instrument casts on it.
  marks.push({ k: 'circ', x: 160, y: 392, r: 112, fill: R(160, 392, 112, [[0, 'rgba(74,62,42,0.22)'], [0.55, 'rgba(74,62,42,0.08)'], [1, 'rgba(74,62,42,0)']]) });

  // Plinth: a dark front face under a lit top, with the glass pressing into it.
  marks.push({ k: 'rect', x: 92, y: 354, w: 120, h: 30, r: 9, fill: V(160, 354, 384, [[0, '#8a6a45'], [0.5, '#6a4e31'], [1, '#4a3421']]) });
  marks.push({ k: 'rect', x: 92, y: 354, w: 120, h: 4, r: 2, fill: 'rgba(255,232,190,0.42)' });
  marks.push({ k: 'rect', x: 100, y: 378, w: 104, h: 8, r: 4, fill: '#3f2d1c' });
  marks.push({ k: 'rect', x: 92, y: 356, w: 120, h: 1.4, r: 0.7, fill: 'rgba(40,28,14,0.35)' });
  marks.push({ k: 'rect', x: 94, y: 374, w: 116, h: 1.2, r: 0.6, fill: 'rgba(255,236,200,0.22)' });
  marks.push({ k: 'circ', x: 160, y: 356, r: 30, fill: R(160, 356, 30, [[0, 'rgba(30,40,32,0.28)'], [1, 'rgba(30,40,32,0)']]) });

  // The spirit. A cylinder of liquid: darker at both walls, lighter through the
  // middle, with the light from the room caught along the left wall.
  marks.push({ k: 'rect', x: innerL, y: GT_TUBE_TOP + GT_INNER, w: innerR - innerL, h: tubeH - GT_INNER * 2, r: 26, fill: V(innerL, GT_TUBE_TOP, innerL, [[0, '#e6efe7'], [0.45, '#dbe7dd'], [1, '#cddcd2']]) });
  marks.push({ k: 'rect', x: innerL, y: GT_TUBE_TOP + GT_INNER, w: innerR - innerL, h: tubeH - GT_INNER * 2, r: 26, fill: H(0, innerL, innerR, [[0, 'rgba(58,82,64,0.14)'], [0.24, 'rgba(58,82,64,0.01)'], [0.55, 'rgba(255,255,255,0.12)'], [0.84, 'rgba(58,82,64,0.04)'], [1, 'rgba(58,82,64,0.15)']]) });

  // The glass itself, drawn over the liquid: a body, the wall thickness at each
  // side, a broad cylindrical highlight and a narrow one, and the meniscus.
  marks.push({ k: 'rect', x: tubeL, y: GT_TUBE_TOP, w: tubeW, h: tubeH, r: 30, fill: H(0, tubeL, tubeR, [[0, 'rgba(255,255,255,0.85)'], [0.12, 'rgba(246,251,247,0.30)'], [0.5, 'rgba(255,255,255,0.10)'], [0.86, 'rgba(233,242,236,0.34)'], [1, 'rgba(255,255,255,0.78)']]) });
  marks.push({ k: 'rect', x: innerL, y: GT_TUBE_TOP + GT_INNER, w: 3.5, h: tubeH - GT_INNER * 2, r: 1.6, fill: 'rgba(255,255,255,0.38)' });
  marks.push({ k: 'rect', x: innerR - 3.5, y: GT_TUBE_TOP + GT_INNER, w: 3.5, h: tubeH - GT_INNER * 2, r: 1.6, fill: 'rgba(255,255,255,0.46)' });
  marks.push({ k: 'rect', x: tubeL + 12, y: GT_TUBE_TOP + 26, w: 11, h: tubeH - 96, r: 5.5, fill: H(0, tubeL + 12, tubeL + 23, [[0, 'rgba(255,255,255,0)'], [0.45, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]) });
  // Surface of the spirit: a shallow meniscus that climbs the wall.
  marks.push({ k: 'path', d: `M ${innerL} ${GT_TUBE_TOP + GT_INNER + 5} Q 152 ${GT_TUBE_TOP + GT_INNER - 1} ${innerR} ${GT_TUBE_TOP + GT_INNER + 5}`, stroke: 'rgba(255,255,255,0.85)', sw: 1.6 });
  marks.push({ k: 'path', d: `M ${innerL} ${GT_TUBE_TOP + GT_INNER + 6} Q 152 ${GT_TUBE_TOP + GT_INNER + 1} ${innerR} ${GT_TUBE_TOP + GT_INNER + 6}`, stroke: 'rgba(120,150,128,0.35)', sw: 1 });

  // Bulbs, sorted so a lower bulb draws in front of the one above it.
  const order = [...s.bulbs].sort((a, b) => a.y - b.y);
  for (const b of order) {
    for (const m of bulbMarks(b, b.y + GT_R_DRAW + 1.2)) marks.push(m);
  }

  // Glass edge and the brass cap over the open end.
  marks.push({ k: 'rect', x: tubeL, y: GT_TUBE_TOP, w: tubeW, h: tubeH, r: 30, stroke: GLASS_EDGE, sw: 1.5 });
  marks.push({ k: 'rect', x: tubeL + 1.5, y: GT_TUBE_TOP + 1.5, w: tubeW - 3, h: tubeH - 3, r: 28, stroke: 'rgba(255,255,255,0.55)', sw: 1 });
  marks.push({ k: 'rect', x: tubeL + 6, y: GT_TUBE_TOP - 7, w: tubeW - 12, h: 11, r: 4.5, fill: V(0, GT_TUBE_TOP - 7, GT_TUBE_TOP + 4, [[0, BRASS_LIGHT], [0.4, BRASS], [1, BRASS_DARK]]), stroke: 'rgba(84,64,32,0.5)', sw: 0.7 });
  marks.push({ k: 'rect', x: tubeL + 6, y: GT_TUBE_TOP - 7, w: tubeW - 12, h: 2.4, r: 1.2, fill: 'rgba(255,246,222,0.7)' });

  // Brass scale: an extruded rail, engraved ticks, and a machined knob.
  marks.push({ k: 'rect', x: GT_SCALE_X - 3.5, y: GT_SCALE_TOP - 10, w: 7, h: GT_SCALE_BOT - GT_SCALE_TOP + 20, r: 3.5, fill: H(0, GT_SCALE_X - 3.5, GT_SCALE_X + 3.5, [[0, BRASS_DARK], [0.35, BRASS_LIGHT], [0.6, BRASS], [1, '#6d5228']]), shadow: { blur: 2, dx: 1.2, dy: 1.2, color: 'rgba(60,50,30,0.25)' } });
  for (const m of scaleMarks()) marks.push(m);

  const ky = gtTempToY(s.temp);
  marks.push({ k: 'circ', x: GT_SCALE_X + 10, y: ky + 2.6, r: 10.5, fill: 'rgba(58,46,26,0.28)', shadow: { blur: 3, dx: 0, dy: 0, color: 'rgba(58,46,26,0.22)' } });
  marks.push({ k: 'circ', x: GT_SCALE_X + 10, y: ky, r: 10.5, fill: R(GT_SCALE_X + 7, ky - 4, 13, [[0, '#fff3d2'], [0.35, BRASS_LIGHT], [0.75, BRASS], [1, '#6d5228']]) });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    marks.push({ k: 'poly', pts: [GT_SCALE_X + 10 + Math.cos(a) * 8.6, ky + Math.sin(a) * 8.6, GT_SCALE_X + 10 + Math.cos(a) * 10.2, ky + Math.sin(a) * 10.2], stroke: 'rgba(84,64,32,0.55)', sw: 0.8 });
  }
  marks.push({ k: 'circ', x: GT_SCALE_X + 10, y: ky, r: 8.4, stroke: 'rgba(255,248,226,0.5)', sw: 0.8 });
  marks.push({ k: 'circ', x: GT_SCALE_X + 10, y: ky, r: 4.6, fill: R(GT_SCALE_X + 8.6, ky - 1.6, 6, [[0, '#fff8e2'], [0.5, '#d9bb84'], [1, '#9a7a45']]) });
  marks.push({ k: 'path', d: arc(GT_SCALE_X + 10, ky, 7.4, Math.PI * 0.95, Math.PI * 1.6), stroke: 'rgba(255,252,238,0.75)', sw: 1.4 });
  marks.push({ k: 'poly', pts: [GT_SCALE_X + 1.5, ky, GT_SCALE_X + 7, ky - 3.4, GT_SCALE_X + 7, ky + 3.4], fill: '#5d451f' });

  return { marks, reading: gtReading(s), afloat: gtAfloatCount(s) };
}

export function gtDescribe(s: GtSim) {
  const reading = gtReading(s);
  const afloat = gtAfloatCount(s);
  const r = reading === null ? 'No bulb afloat' : `Reading ${reading} degrees`;
  return `${r}, ${afloat} of ${s.bulbs.length} bulbs afloat, room at ${s.temp.toFixed(1)} degrees.`;
}
