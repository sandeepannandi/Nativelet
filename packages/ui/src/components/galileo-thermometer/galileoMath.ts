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
export const GT_R_DRAW = 12.5; // drawn glass radius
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

export type GtMark =
  | { k: 'group'; m: [number, number, number, number, number, number]; marks: GtMark[] }
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: string | GtGrad; stroke?: string; sw?: number; alpha?: number }
  | { k: 'circ'; x: number; y: number; r: number; fill?: string | GtGrad; stroke?: string; sw?: number; alpha?: number }
  | { k: 'poly'; pts: number[]; fill?: string | GtGrad; stroke?: string; sw?: number; alpha?: number; cap?: 'round' | 'butt' };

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
const BRASS_DARK = '#8a6b3f';
const BRASS_LIGHT = '#d8bd8a';
const INK = '#2f2415';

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

/** A stamped number, drawn as segments, centred on x. */
function stamped(text: string, cx: number, top: number, h: number, color = INK, sw = 1.5): GtMark[] {
  const w = h * 0.52;
  const gap = h * 0.34;
  const total = text.length * w + (text.length - 1) * gap;
  const out: GtMark[] = [];
  let x = cx - total / 2;
  for (const ch of text) {
    for (const seg of SEGS[ch] ?? '') {
      out.push({ k: 'poly', pts: segLine(seg, x, top, w, h), stroke: color, sw, cap: 'round' });
    }
    x += w + gap;
  }
  return out;
}

function ticks(): GtMark[] {
  const out: GtMark[] = [];
  for (let t = GT_TEMP_MIN; t <= GT_TEMP_MAX + 1e-9; t += 0.5) {
    const y = gtTempToY(t);
    const major = Math.abs(t - Math.round(t)) < 1e-9;
    const len = major ? 9 : 5;
    out.push({ k: 'poly', pts: [GT_SCALE_X - len, y, GT_SCALE_X, y], stroke: BRASS_DARK, sw: major ? 1.6 : 1, cap: 'round', alpha: major ? 0.95 : 0.6 });
    if (major && Math.round(t) % 2 === 0) {
      for (const m of stamped(String(Math.round(t)), GT_SCALE_X + 16, y - 3.4, 6.4, '#6b563a', 1.2)) out.push(m);
    }
  }
  return out;
}

export function gtScene(s: GtSim): { marks: GtMark[]; reading: number | null; afloat: number } {
  const marks: GtMark[] = [];
  const tubeL = GT_TUBE_X;
  const tubeR = GT_TUBE_X + GT_TUBE_W;
  const innerL = tubeL + GT_INNER;
  const innerR = tubeR - GT_INNER;

  // The bench the instrument stands on.
  marks.push({ k: 'circ', x: 160, y: 380, r: 62, fill: { radial: true, x0: 160, y0: 380, radius: 62, stops: [[0, 'rgba(96,84,60,0.20)'], [1, 'rgba(96,84,60,0)']] } });

  // Plinth.
  marks.push({ k: 'rect', x: 92, y: 354, w: 120, h: 26, r: 8, fill: { x0: 92, y0: 354, x1: 92, y1: 380, stops: [[0, '#8c6b46'], [0.45, '#6f5335'], [1, '#523c26']] } });
  marks.push({ k: 'rect', x: 100, y: 378, w: 104, h: 8, r: 4, fill: '#4a3622' });
  marks.push({ k: 'rect', x: 98, y: 356, w: 108, h: 3, r: 1.5, fill: 'rgba(255,235,200,0.35)' });

  // Glass tube and the spirit in it.
  marks.push({ k: 'rect', x: tubeL, y: GT_TUBE_TOP, w: GT_TUBE_W, h: GT_TUBE_BOT - GT_TUBE_TOP, r: 30, fill: { x0: tubeL, y0: GT_TUBE_TOP, x1: tubeR, y1: GT_TUBE_TOP, stops: [[0, 'rgba(255,255,255,0.92)'], [0.18, 'rgba(243,247,244,0.55)'], [0.8, 'rgba(228,236,230,0.55)'], [1, 'rgba(255,255,255,0.85)']] } });
  marks.push({ k: 'rect', x: innerL, y: GT_TUBE_TOP + GT_INNER, w: innerR - innerL, h: GT_TUBE_BOT - GT_TUBE_TOP - GT_INNER * 2, r: 26, fill: { x0: innerL, y0: GT_TUBE_TOP, x1: innerL, y1: GT_TUBE_BOT, stops: [[0, 'rgba(233,240,232,0.55)'], [0.5, 'rgba(224,234,226,0.75)'], [1, 'rgba(212,224,214,0.85)']] } });
  // Surface of the spirit and the bright line where it meets the glass.
  marks.push({ k: 'rect', x: innerL, y: GT_TUBE_TOP + GT_INNER, w: innerR - innerL, h: 5, r: 2.5, fill: 'rgba(255,255,255,0.55)' });
  marks.push({ k: 'rect', x: innerL, y: GT_TUBE_TOP + GT_INNER + 5, w: innerR - innerL, h: 1, fill: 'rgba(255,255,255,0.7)' });
  // A window of light down the left of the glass.
  marks.push({ k: 'rect', x: tubeL + 5, y: GT_TUBE_TOP + 16, w: 4, h: GT_TUBE_BOT - GT_TUBE_TOP - 60, r: 2, fill: 'rgba(255,255,255,0.55)' });

  // The bulbs, each with the brass tag that names its temperature.
  for (const b of s.bulbs) {
    const tagY = b.y + GT_R_DRAW + 1;
    marks.push({ k: 'poly', pts: [b.x, b.y + GT_R_DRAW - 1, b.x, tagY], stroke: BRASS_DARK, sw: 1, cap: 'butt' });
    marks.push({ k: 'rect', x: b.x - 9.5, y: tagY, w: 19, h: 8.5, r: 1.6, fill: { x0: b.x - 9.5, y0: tagY, x1: b.x - 9.5, y1: tagY + 8.5, stops: [[0, BRASS_LIGHT], [0.5, BRASS], [1, BRASS_DARK]] }, stroke: BRASS_DARK, sw: 0.7 });
    for (const m of stamped(String(b.tag), b.x, tagY + 2.0, 4.8, INK, 1.05)) marks.push(m);
    marks.push({ k: 'circ', x: b.x, y: b.y, r: GT_R_DRAW, fill: { radial: true, x0: b.x - 4, y0: b.y - 4.5, radius: GT_R_DRAW * 1.5, stops: [[0, gtLighten(b.color, 0.72)], [0.45, b.color], [1, gtDarken(b.color, 0.42)]] } });
    marks.push({ k: 'circ', x: b.x, y: b.y, r: GT_R_DRAW - 0.6, stroke: 'rgba(255,255,255,0.6)', sw: 1 });
    marks.push({ k: 'circ', x: b.x - 4.2, y: b.y - 4.6, r: 2.6, fill: 'rgba(255,255,255,0.72)' });
    marks.push({ k: 'circ', x: b.x + 4.6, y: b.y + 4.4, r: 1.6, fill: 'rgba(255,255,255,0.28)' });
  }

  // Glass rim over the bulbs, then the brass cap.
  marks.push({ k: 'rect', x: tubeL, y: GT_TUBE_TOP, w: GT_TUBE_W, h: GT_TUBE_BOT - GT_TUBE_TOP, r: 30, stroke: 'rgba(120,138,126,0.5)', sw: 1.6 });
  marks.push({ k: 'rect', x: tubeL + 8, y: GT_TUBE_TOP - 6, w: GT_TUBE_W - 16, h: 10, r: 4, fill: { x0: tubeL, y0: GT_TUBE_TOP - 6, x1: tubeL, y1: GT_TUBE_TOP + 4, stops: [[0, BRASS_LIGHT], [0.5, BRASS], [1, BRASS_DARK]] }, stroke: BRASS_DARK, sw: 0.7 });

  // The brass scale and the knob that sets the room.
  marks.push({ k: 'rect', x: GT_SCALE_X - 1, y: GT_SCALE_TOP - 8, w: 2, h: GT_SCALE_BOT - GT_SCALE_TOP + 16, r: 1, fill: 'rgba(176,141,87,0.55)' });
  for (const m of ticks()) marks.push(m);
  const knobY = gtTempToY(s.temp);
  marks.push({ k: 'poly', pts: [GT_SCALE_X + 9, knobY, GT_SCALE_X + 17, knobY - 4, GT_SCALE_X + 17, knobY + 4], fill: BRASS_DARK });
  marks.push({ k: 'circ', x: GT_SCALE_X + 8, y: knobY, r: 9, fill: { radial: true, x0: GT_SCALE_X + 5, y0: knobY - 3, radius: 12, stops: [[0, BRASS_LIGHT], [0.55, BRASS], [1, BRASS_DARK]] }, stroke: BRASS_DARK, sw: 0.8 });
  marks.push({ k: 'circ', x: GT_SCALE_X + 6, y: knobY - 2.4, r: 2.2, fill: 'rgba(255,244,214,0.7)' });

  return { marks, reading: gtReading(s), afloat: gtAfloatCount(s) };
}

export function gtDescribe(s: GtSim) {
  const reading = gtReading(s);
  const afloat = gtAfloatCount(s);
  const r = reading === null ? 'No bulb afloat' : `Reading ${reading} degrees`;
  return `${r}, ${afloat} of ${s.bulbs.length} bulbs afloat, room at ${s.temp.toFixed(1)} degrees.`;
}
