/* Stirling engine geometry, gas dynamics and draw marks. No React, no Skia. */

export const ST_W = 320;
export const ST_H = 500;

/** The mug the engine stands on. */
export const ST_MUG = { x: 26, y: 332, w: 232, h: 112, r: 20 };
/** Water level, measured down from the mug's rim. */
export const ST_WATER = 16;
/** The glass displacer cylinder. */
export const ST_GLASS = { x: 172, y: 146, w: 82, h: 184, wall: 5 };
/** The power cylinder. */
export const ST_POWER = { x: 112, y: 244, w: 48, h: 86 };
/** Flywheel centre and radius. */
export const ST_WHEEL = { x: 56, y: 200, r: 44 };
/** Crank pin radius. */
export const ST_CRANK = 18;
/** Displacer travel, in scene units. */
export const ST_DISP = 76;
/** The displacer leads the power piston by a quarter turn. That is the engine. */
export const ST_LEAD = Math.PI / 2;
/** Crank speed below which the engine has stopped, for the caller to read. */
export const ST_STOP = 0.6;
/** The brass tray the engine and its instruments stand on. */
export const ST_CONSOLE = { x: 10, y: 448, w: 300, h: 44, r: 10 };
/** The burner knob, left of the tray. */
export const ST_KNOB = { x: 160, y: 470, r: 15 };
/** The tachometer dial, right of the tray. */
export const ST_DIAL = { x: 62, y: 470, r: 17 };
/** The temperature of the room, in the model's own units. */
export const ST_AMBIENT = 0.3;

export type StGrad = { x0: number; y0: number; x1?: number; y1?: number; radial?: boolean; radius?: number; stops: [number, string][] };
export type StXform = { rot?: number; sx?: number; sy?: number; px?: number; py?: number; ox: number; oy: number };

export type StMark =
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string | StGrad; stroke?: string; sw?: number; alpha?: number; xf?: StXform }
  | { k: "circ"; x: number; y: number; r: number; fill?: string | StGrad; stroke?: string; sw?: number; alpha?: number; xf?: StXform }
  | { k: "path"; d: string; fill?: string | StGrad; stroke?: string; sw?: number; alpha?: number; cap?: string; xf?: StXform };

export type StSim = {
  /** Crank angle, radians. */
  th: number;
  /** Crank speed, radians per second. */
  om: number;
  /** Gas temperature in the hot and cold spaces. */
  thHot: number;
  thCold: number;
  /** Heat left in the mug, 1 fresh and 0 cold. */
  water: number;
  /** Finger on the flywheel. */
  held: boolean;
  /** Finger angle minus crank angle at the grab, so the wheel does not jump. */
  grabA: number;
  /** Last finger angle, to measure how fast the finger is moving. */
  lastA: number;
  /** Revolutions since the start. */
  revs: number;
  /** What the finger is doing, for the hint: 0 free, 1 held. */
  t: number;
  /** Burner setting under the plate, 0 cold and 1 full heat. */
  temp: number;
  /** Whether the mug is sitting on the plate. */
  mugOn: boolean;
  /** How far the mug has been dragged off the plate, 0 on and 1 clear. */
  mugSlide: number;
  /** Brake load on the flywheel, 0 free and 1 hard on. */
  load: number;
  /** Which control the finger has hold of: knob, brake, mug, or none. */
  ctl: string;
  /** Where the finger took hold, and what the controls read at that moment. */
  ctlX: number;
  ctlY: number;
  ctlTemp: number;
  ctlLoad: number;
  ctlSlide: number;
};

/* ---- gas model ---------------------------------------------------------
 * Two spaces share a fixed amount of gas. The displacer shuttles it between
 * the hot end, which sits in the mug, and the cold end under the glass cap.
 * Each space's gas relaxes towards its wall with a first-order lag, and how
 * much of the temperature difference survives depends on how fast the engine
 * turns: too slow and the gas is at wall temperature the whole cycle, so the
 * work out of the expansion is handed back on compression; too fast and the
 * gas never picks up the heat. That is why it only runs in a band, and why it
 * cannot start from rest.
 */
const V_HOT0 = 0.3;
const V_COLD0 = 0.18;
const A_DISP = 0.58;
const A_PIST = 0.34;
const TAU_HOT = 0.05;
const TAU_COLD = 0.05;
/** Speed where the gas starts to keep its temperature difference. */
const LEAK = 5;
/** Speed where it stops having time to take heat in. */
const FAST = 10;
const TORQUE_K = 3;
const INERTIA = 0.018;
const DRAG_VISC = 3e-4;
const DRAG_COUL = 4e-3;
const DRAG_WIND = 6e-5;
/** How much a hard-on brake adds, as a Coulomb term like the bearings. */
const LOAD_K = 8e-3;

/** Displacer position: 0 with the gas at the hot end, 1 with it at the cold end. */
export function stDisplacer(th: number): number {
  return 0.5 * (1 - Math.sin(th));
}

/** Power piston position: 0 down, 1 up. */
export function stPiston(th: number): number {
  return 0.5 * (1 - Math.cos(th));
}

/** Gas pressure, from the two volumes and their temperatures. */
export function stPressure(s: StSim): number {
  const u = stDisplacer(s.th);
  const v = stPiston(s.th);
  // The two volumes have to add up to the same total at every crank angle. If
  // they do not, a uniform temperature still produces a pressure swing and the
  // engine starts itself from cold, which no Stirling engine does.
  const vh = V_HOT0 + A_DISP * (1 - u);
  const vc = V_COLD0 + A_DISP * u + A_PIST * (1 - v);
  return 1 / (vh / Math.max(0.05, s.thHot) + vc / Math.max(0.05, s.thCold));
}

/** Instantaneous torque on the crank from the gas.
 *
 * The crank feels the pressure difference across the piston, not the absolute
 * pressure: the same gas pushes back on the other side of it through the
 * crankcase. Taking the reference as the pressure the gas would have at the
 * mean temperature of the whole machine is what makes an engine with no
 * temperature difference sit still instead of rocking on the spot.
 */
export function stTorque(s: StSim): number {
  const p = stPressure(s);
  const pRef = 0.5 * (s.thHot + s.thCold) / (V_HOT0 + V_COLD0 + A_DISP + A_PIST);
  const dv = 0.5 * Math.sin(s.th) * A_PIST;
  const du = -0.5 * Math.cos(s.th) * A_DISP;
  return TORQUE_K * (p - pRef) * (dv + du * 0.18);
}

/** Wall temperature the hot space is trying to reach: the plate, and the plate
 * is only as hot as the mug standing on it. Slide the mug away and the hot end
 * sees the room. */
export function stPlateHot(s: StSim): number {
  if (!s.mugOn) return ST_AMBIENT;
  return ST_AMBIENT + (1 - ST_AMBIENT) * Math.max(0, Math.min(1, s.water));
}

export function stCreate(): StSim {
  return {
    th: 0,
    om: 0,
    thHot: ST_AMBIENT,
    thCold: ST_AMBIENT,
    water: 1,
    held: false,
    grabA: 0,
    lastA: 0,
    revs: 0,
    t: 0,
    temp: 0,
    mugOn: true,
    mugSlide: 0,
    load: 0,
    ctl: "",
    ctlX: 0,
    ctlY: 0,
    ctlTemp: 0,
    ctlLoad: 0,
    ctlSlide: 0,
  };
}

function angleAt(x: number, y: number): number {
  return Math.atan2(y - ST_WHEEL.y, x - ST_WHEEL.x);
}

/** The flywheel is grabbable on its rim or its spokes. */
export function stHit(x: number, y: number): boolean {
  const dx = x - ST_WHEEL.x;
  const dy = y - ST_WHEEL.y;
  return dx * dx + dy * dy < (ST_WHEEL.r + 14) * (ST_WHEEL.r + 14);
}

export function stGrab(s: StSim, x: number, y: number): boolean {
  if (!stHit(x, y)) return false;
  s.held = true;
  s.grabA = angleAt(x, y) - s.th;
  s.lastA = angleAt(x, y);
  return true;
}

/** Turn the wheel with the finger: the speed comes from the hand, not a timer. */
export function stDrag(s: StSim, x: number, y: number, dt: number): void {
  if (!s.held) return;
  const a = angleAt(x, y);
  let d = a - s.lastA;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  s.lastA = a;
  let err = a - (s.grabA + s.th);
  while (err > Math.PI) err -= Math.PI * 2;
  while (err < -Math.PI) err += Math.PI * 2;
  const before = s.th;
  s.th += err;
  s.revs += (s.th - before) / (Math.PI * 2);
  if (dt > 0) s.om = s.om * 0.45 + (d / dt) * 0.55;
}

export function stRelease(s: StSim): void {
  s.held = false;
}

/** A flick, as a finger leaves the rim. */
export function stFlick(s: StSim, om: number): void {
  s.om = om;
}

/** Put a fresh mug under the engine, or take it off. */
export function stSetMug(s: StSim, on: boolean): void {
  s.mugOn = on;
  if (on) s.water = 1;
}

/** How hot the burner under the plate is, 0 to 1. */
export function stSetTemp(s: StSim, t: number): void {
  s.temp = Math.max(0, Math.min(1, t));
}

/** How hard the brake is holding the flywheel, 0 to 1. */
export function stSetLoad(s: StSim, l: number): void {
  s.load = Math.max(0, Math.min(1, l));
}

/** Slide the mug on and off the plate, 0 to 1. */
export function stSetMugSlide(s: StSim, v: number): void {
  const was = s.mugOn;
  s.mugSlide = Math.max(0, Math.min(1, v));
  s.mugOn = s.mugSlide < 0.5;
  if (was !== s.mugOn && s.mugOn && s.water < 0.05) s.water = 1;
}

const SUB = 1 / 480;

export function stStep(s: StSim, dt: number): void {
  if (!(dt > 0)) return;
  const n = Math.min(64, Math.max(1, Math.round(dt / SUB)));
  const h = dt / n;
  for (let i = 0; i < n; i++) substep(s, h);
}

function substep(s: StSim, h: number): void {
  // The plate either feeds the mug or the mug loses its heat to the room. A
  // burner holds the mug at its setting; with the burner off, or the mug off
  // the plate, the mug only ever cools.
  if (s.mugOn) s.water += ((s.temp - s.water) / 150) * h;
  else if (s.water > 0) s.water += ((0 - s.water) / 600) * h;
  const hot = stPlateHot(s);
  const cold = ST_AMBIENT;
  const mean = (hot + cold) / 2;
  const om = Math.abs(s.om);
  // how much of the temperature difference the gas keeps at this speed
  const a = (om * om / (om * om + LEAK * LEAK)) / (1 + (om / FAST) * (om / FAST));
  const u = stDisplacer(s.th);
  const wantHot = mean + (hot - (hot - cold) * 0.45 * u - mean) * a;
  const wantCold = mean + (cold + (hot - cold) * 0.18 * u - mean) * a;
  s.thHot += ((wantHot - s.thHot) / TAU_HOT) * h;
  s.thCold += ((wantCold - s.thCold) / TAU_COLD) * h;

  if (!s.held) {
    const tq = stTorque(s);
    const brake = LOAD_K * s.load * Math.tanh(s.om * 6);
    const drag = DRAG_VISC * s.om + DRAG_COUL * Math.tanh(s.om * 6) + DRAG_WIND * s.om * Math.abs(s.om) + brake;
    s.om += ((tq - drag) / INERTIA) * h;
    // stiction: below a crawl the bearings hold it
    if (Math.abs(s.om) < 0.9 && Math.abs(tq) < DRAG_COUL * 2) s.om = 0;
    const before = s.th;
    s.th += s.om * h;
    s.revs += (s.th - before) / (Math.PI * 2);
  }
  s.t += h;
}

/** Run for a while without rendering: tests, and the opening pose. */
export function stRun(s: StSim, seconds: number): void {
  const steps = Math.round(seconds / SUB);
  for (let i = 0; i < steps; i++) substep(s, SUB);
}

/* ---- controls ---------------------------------------------------------
 * Three things the hand can do that change the simulation rather than the
 * picture: set the burner, put the brake on the flywheel, and slide the mug
 * on and off the plate.
 */

/** Which control is under this point: "knob", "brake", "mug", or "". */
export function stHitControl(s: StSim, x: number, y: number): string {
  if (Math.hypot(x - ST_KNOB.x, y - ST_KNOB.y) < ST_KNOB.r + 9) return "knob";
  const dx = x - ST_WHEEL.x;
  const dy = y - ST_WHEEL.y;
  const d = Math.hypot(dx, dy);
  if (d > ST_WHEEL.r - 4 && d < ST_WHEEL.r + 18 && dy < 0) return "brake";
  const mx = ST_MUG.x - s.mugSlide * 62;
  if (x > mx - 6 && x < mx + ST_MUG.w + 6 && y > ST_MUG.y + 8 && y < ST_MUG.y + ST_MUG.h) return "mug";
  return "";
}

/** Take hold of a control. Returns which one, or "" if there was none. */
export function stGrabControl(s: StSim, x: number, y: number): string {
  const which = stHitControl(s, x, y);
  s.ctl = which;
  s.ctlX = x;
  s.ctlY = y;
  s.ctlTemp = s.temp;
  s.ctlLoad = s.load;
  s.ctlSlide = s.mugSlide;
  return which;
}

/** Move the control the finger is holding. */
export function stDragControl(s: StSim, x: number, y: number): void {
  if (s.ctl === "knob") stSetTemp(s, s.ctlTemp + (s.ctlY - y) / 46);
  else if (s.ctl === "brake") stSetLoad(s, s.ctlLoad + (y - s.ctlY) / 44);
  else if (s.ctl === "mug") stSetMugSlide(s, s.ctlSlide + (s.ctlX - x) / 62);
}

export function stReleaseControl(s: StSim): void {
  s.ctl = "";
}

/* ---- drawing ---------------------------------------------------------- */

function rnd(seed: number, i: number) {
  const v = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function lin(x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): StGrad {
  return { x0, y0, x1, y1, stops };
}

function rad(cx: number, cy: number, radius: number, stops: [number, string][]): StGrad {
  return { x0: cx, y0: cy, radial: true, radius, stops };
}

/** A soft shadow blob. */
function shade(cx: number, cy: number, rx: number, ry: number, alpha: number, colour = "40,26,12"): StMark {
  return {
    k: "rect",
    x: cx - rx,
    y: cy - ry,
    w: rx * 2,
    h: ry * 2,
    r: ry,
    fill: rad(cx, cy, Math.max(rx, ry), [[0, `rgba(${colour},${alpha})`], [0.55, `rgba(${colour},${alpha * 0.4})`], [1, `rgba(${colour},0)`]]),
  };
}

/** A soft highlight, for a glaze or a polished face. */
function gleam(cx: number, cy: number, rx: number, ry: number, alpha: number, colour = "255,252,242"): StMark {
  return {
    k: "rect",
    x: cx - rx,
    y: cy - ry,
    w: rx * 2,
    h: ry * 2,
    r: ry,
    fill: rad(cx, cy, Math.max(rx, ry), [[0, `rgba(${colour},${alpha})`], [1, `rgba(${colour},0)`]]),
  };
}

/** A circle path, so rings can be drawn with a hole. */
function ringPath(cx: number, cy: number, rOuter: number, rInner: number): string {
  const o = `M${cx - rOuter},${cy} A${rOuter},${rOuter} 0 1 0 ${cx + rOuter},${cy} A${rOuter},${rOuter} 0 1 0 ${cx - rOuter},${cy} Z`;
  const i = `M${cx - rInner},${cy} A${rInner},${rInner} 0 1 1 ${cx + rInner},${cy} A${rInner},${rInner} 0 1 1 ${cx - rInner},${cy} Z`;
  return o + " " + i;
}

/** The crank pin that drives the power piston. */
export function stPin(th: number): { x: number; y: number } {
  return { x: ST_WHEEL.x + Math.cos(th) * ST_CRANK, y: ST_WHEEL.y + Math.sin(th) * ST_CRANK };
}

/** The second throw, a quarter turn ahead, that drives the displacer. */
export function stPin2(th: number): { x: number; y: number } {
  return { x: ST_WHEEL.x + Math.cos(th + ST_LEAD) * 30, y: ST_WHEEL.y + Math.sin(th + ST_LEAD) * 30 };
}

/** Top of the piston rod, above the power cylinder. */
function stCrosshead(): { x: number; y: number } {
  return { x: ST_POWER.x + ST_POWER.w / 2, y: ST_POWER.y - 16 };
}

/** The piston crown's top edge. */
export function stCrownY(s: StSim): number {
  return ST_POWER.y + ST_POWER.h - 14 - stPiston(s.th) * 34;
}

/** The displacer disc's top edge. */
export function stDiscY(s: StSim): number {
  const u = stDisplacer(s.th);
  return ST_GLASS.y + ST_GLASS.h - 78 - u * ST_DISP;
}

/** Pivot of the lever that carries the displacer rod. */
const LEVER = { x: 213, y: 96, arm: 30 };

/** The stage: paper, light, and the shadow the mug throws. */
function stStage(): StMark[] {
  const m: StMark[] = [];
  m.push({ k: "rect", x: 0, y: 0, w: ST_W, h: ST_H, r: 0, fill: lin(0, 0, ST_W * 0.4, ST_H, [[0, "#f7f3e9"], [0.45, "#f0e9d9"], [1, "#dccfb4"]]) });
  m.push({ k: "rect", x: 0, y: 0, w: ST_W, h: ST_H, r: 0, fill: rad(ST_W * 0.32, ST_H * 0.22, ST_W * 1.1, [[0, "rgba(255,253,246,0.6)"], [0.5, "rgba(255,253,246,0.06)"], [1, "rgba(84,62,30,0.2)"]]) });
  for (let i = 6; i >= 1; i--) {
    m.push({ k: "rect", x: ST_MUG.x + 16 + i * 2.4, y: ST_MUG.y + 18 + i * 2.4, w: ST_MUG.w - 16, h: ST_MUG.h - 10, r: ST_MUG.r, fill: "rgba(58,40,18,0.045)" });
  }
  m.push({ k: "rect", x: ST_MUG.x + 18, y: ST_MUG.y + 20, w: ST_MUG.w - 20, h: ST_MUG.h - 8, r: ST_MUG.r, fill: "rgba(52,34,14,0.15)" });
  return m;
}

/** The mug: ceramic, glaze, water, and a thread of steam while it is hot. */
function stMug(s: StSim): StMark[] {
  const m: StMark[] = [];
  const { x, y, w, h } = ST_MUG;
  const cx = x + w / 2;
  const rx = w / 2;
  const rimY = y + 10;
  const heat = Math.max(0, Math.min(1, s.water));

  // handle: a loop that stands clear of the body, so the mug reads as a mug
  const hx = x + w - 4;
  const hy = rimY + 22;
  const hOut = `M${hx},${hy} C${hx + 44},${hy - 4} ${hx + 52},${hy + 56} ${hx - 2},${hy + 62}`;
  const hIn = `M${hx - 2},${hy + 18} C${hx + 32},${hy + 14} ${hx + 36},${hy + 46} ${hx - 2},${hy + 44}`;
  m.push({ k: "path", d: hOut, stroke: "#b9ab8e", sw: 17, cap: "round" });
  m.push({ k: "path", d: hOut, stroke: "#f6f0e0", sw: 13, cap: "round" });
  m.push({ k: "path", d: hIn, stroke: "rgba(70,54,28,0.30)", sw: 5, cap: "round" });
  m.push({ k: "path", d: hOut, stroke: "rgba(255,255,255,0.75)", sw: 2.4, cap: "round", alpha: 0.9 });
  m.push({ k: "path", d: `M${hx + 6},${hy + 8} C${hx + 30},${hy + 8} ${hx + 34},${hy + 34} ${hx + 6},${hy + 38}`, stroke: "rgba(255,255,255,0.6)", sw: 2, cap: "round" });
  // the body darkens the inside of the loop: a shadow that follows the bore of
  // the handle, strongest where it leaves the wall
  m.push({ k: "path", d: hIn, stroke: "rgba(48,34,14,0.34)", sw: 9, cap: "round" });
  m.push({ k: "path", d: hIn, stroke: "rgba(52,36,14,0.18)", sw: 7, cap: "round" });
  // and the joint where it grows out of the body, so it is ceramic all the way
  // through rather than a wire stuck on
  m.push({ k: "rect", x: hx - 12, y: hy - 6, w: 20, h: 15, r: 7, fill: lin(hx - 12, hy - 6, hx + 8, hy + 9, [[0, "#fffdf6"], [0.5, "#f0e8d6"], [1, "#cfc2a4"]]) });
  m.push({ k: "rect", x: hx - 12, y: hy - 6, w: 20, h: 3, r: 1.5, fill: "rgba(255,255,255,0.85)" });
  m.push({ k: "rect", x: hx - 12, y: hy + 20, w: 20, h: 15, r: 7, fill: lin(hx - 12, hy + 20, hx + 8, hy + 35, [[0, "#f7f0e0"], [0.5, "#e2d8c2"], [1, "#bfb193"]]) });
  m.push({ k: "rect", x: hx - 12, y: hy + 20, w: 20, h: 3, r: 1.5, fill: "rgba(255,255,255,0.7)" });

  // body: a cylinder with a slight taper, lit from the upper left
  m.push({
    k: "path",
    d: `M${x},${rimY} L${x + 4},${y + h - 12} Q${cx},${y + h + 2} ${x + w - 4},${y + h - 12} L${x + w},${rimY} Z`,
    fill: lin(x, rimY, x + w, y + h, [[0, "#fffdf7"], [0.22, "#f7f1e3"], [0.55, "#e9e0cc"], [0.82, "#d5c8ac"], [1, "#bcae90"]]),
  });
  m.push({ k: "path", d: `M${x + w * 0.62},${rimY} L${x + w * 0.64},${y + h - 8} L${x + w - 4},${y + h - 12} L${x + w},${rimY} Z`, fill: lin(x + w * 0.62, 0, x + w, 0, [[0, "rgba(96,78,48,0)"], [1, "rgba(80,62,34,0.34)"]]) });
  m.push(gleam(x + 42, rimY + 46, 16, 52, 0.75));
  m.push(gleam(x + 62, rimY + 30, 5, 30, 0.5));

  // the lip, seen as a wall: the front of the rim drops a few points below the
  // ellipse, which is what gives a vessel a thickness instead of a knife edge
  m.push({ k: "path", d: `M${x},${rimY} A${rx},${13} 0 0 0 ${x + w},${rimY} L${x + w},${rimY + 7} A${rx},${13} 0 0 1 ${x},${rimY + 7} Z`, fill: lin(x, rimY, x + w, rimY + 20, [[0, "#fffdf6"], [0.45, "#efe6d2"], [1, "#cbbd9e"]]) });
  m.push({ k: "path", d: `M${x + 2},${rimY + 5.6} A${rx - 2},${12} 0 0 0 ${x + w - 2},${rimY + 5.6}`, stroke: "rgba(255,255,255,0.75)", sw: 1.6 });
  // the rim, an ellipse in perspective, and the water inside it
  m.push({ k: "path", d: `M${x},${rimY} A${rx},${13} 0 1 1 ${x + w},${rimY} A${rx},${13} 0 1 1 ${x},${rimY} Z`, fill: lin(x, rimY - 13, x + w, rimY + 13, [[0, "#fffef9"], [0.45, "#f6efe0"], [1, "#d9ccb2"]]) });
  m.push({ k: "path", d: `M${x + 7},${rimY} A${rx - 7},${10} 0 1 1 ${x + w - 7},${rimY} A${rx - 7},${10} 0 1 1 ${x + 7},${rimY} Z`, fill: lin(x + 7, rimY - 10, x + w - 7, rimY + 10, [[0, "#fffdf7"], [0.4, "#f4ecdb"], [1, "#ddd0b4"]]) });
  // the plate rests on the rim, so the mouth under it is only a soft shadow
  m.push({ k: "path", d: `M${x + 7},${rimY} A${rx - 7},${10} 0 1 1 ${x + w - 7},${rimY} A${rx - 7},${10} 0 1 1 ${x + 7},${rimY} Z`, fill: rad(cx, rimY, rx, [[0, "rgba(52,36,14,0.34)"], [0.7, "rgba(52,36,14,0.2)"], [1, "rgba(52,36,14,0.02)"]]) });
  m.push({ k: "path", d: `M${x + 26},${rimY - 2} A${rx - 30},${5} 0 0 1 ${x + w * 0.62},${rimY - 6}`, stroke: "rgba(255,246,222,0.5)", sw: 1.6, cap: "round" });
  if (heat > 0.02) {
    m.push({ k: "path", d: `M${x + 14},${rimY - 2} A${rx - 14},${7} 0 0 1 ${x + w * 0.5},${rimY - 8}`, stroke: `rgba(255,248,226,${0.6 * heat})`, sw: 2, cap: "round" });
    for (let i = 0; i < 3; i++) {
      const sway = Math.sin(s.t * 0.8 + i * 2.4) * 7;
      const bx = cx - 46 + i * 46;
      m.push({
        k: "path",
        d: `M${bx},${rimY - 6} C${bx + sway},${rimY - 30} ${bx - sway},${rimY - 52} ${bx + sway * 0.5},${rimY - 74}`,
        stroke: "#fffdf4",
        sw: 8 - i * 1.6,
        cap: "round",
        alpha: 0.09 * heat,
      });
    }
  }
  return m;
}


/** The instrument console under the engine: a tachometer, the burner knob and
 * a thermometer, in their own brass case so the mug stays a mug. */
function stConsole(s: StSim): StMark[] {
  const m: StMark[] = [];
  const { x: cx0, y: cy0, w: cw, h: ch } = ST_CONSOLE;
  m.push(shade(cx0 + cw / 2 + 4, cy0 + ch + 3, cw / 2 + 6, 8, 0.2));
  m.push({ k: "rect", x: cx0, y: cy0, w: cw, h: ch, r: 10, fill: lin(cx0, cy0, cx0, cy0 + ch, [[0, "#fdf3d8"], [0.3, "#d8b364"], [0.72, "#9e7a35"], [1, "#634715"]]) });
  m.push({ k: "rect", x: cx0 + 3, y: cy0 + 2, w: cw - 6, h: ch - 4, r: 8, fill: lin(cx0, cy0, cx0, cy0 + ch, [[0, "#fbf7ec"], [0.5, "#efe7d4"], [1, "#dbcfb4"]]) });
  m.push({ k: "rect", x: cx0 + 3, y: cy0 + 2, w: cw - 6, h: 2, r: 1, fill: "rgba(255,255,255,0.9)" });

  const dx = ST_DIAL.x, dy = ST_DIAL.y, dr = ST_DIAL.r - 2;
  m.push({ k: "circ", x: dx, y: dy, r: dr + 2.8, fill: lin(dx - 20, dy - 20, dx + 20, dy + 20, [[0, "#fff8e4"], [0.45, "#d8b364"], [1, "#75561d"]]) });
  m.push({ k: "circ", x: dx, y: dy, r: dr, fill: rad(dx - 5, dy - 6, dr * 1.5, [[0, "#fffdf6"], [0.7, "#f4eddd"], [1, "#ded3bb"]]) });
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  const speed = Math.min(1, Math.abs(s.om) / (Math.PI * 2 * 2.2));
  for (let i = 0; i <= 10; i++) {
    const a = a0 + ((a1 - a0) * i) / 10;
    const r0 = i % 5 === 0 ? dr - 6.5 : dr - 3.6;
    m.push({ k: "path", d: `M${dx + Math.cos(a) * r0},${dy + Math.sin(a) * r0} L${dx + Math.cos(a) * (dr - 1.6)},${dy + Math.sin(a) * (dr - 1.6)}`, stroke: i > 8 ? "#a83b2a" : "#5c5344", sw: i % 5 === 0 ? 1.7 : 1 });
  }
  const aT = a0 + (a1 - a0) * Math.max(0, Math.min(1, s.water));
  m.push({ k: "path", d: `M${dx + Math.cos(a0) * (dr + 1.3)},${dy + Math.sin(a0) * (dr + 1.3)} A${dr + 1.3},${dr + 1.3} 0 1 1 ${dx + Math.cos(aT) * (dr + 1.3)},${dy + Math.sin(aT) * (dr + 1.3)}`, stroke: `rgba(196,66,40,${0.35 + 0.5 * Math.max(0, Math.min(1, s.water))})`, sw: 2.6, cap: "round" });
  const aN = a0 + (a1 - a0) * speed;
  m.push({ k: "path", d: `M${dx},${dy} L${dx + Math.cos(aN) * (dr - 3.4)},${dy + Math.sin(aN) * (dr - 3.4)}`, stroke: "#2b2620", sw: 1.9, cap: "round" });
  m.push({ k: "circ", x: dx, y: dy, r: 2.8, fill: "#3a342c" });

  const kx = ST_KNOB.x, ky = ST_KNOB.y, kr = ST_KNOB.r;
  if (s.temp > 0.01) m.push({ k: "circ", x: kx, y: ky, r: kr + 6, fill: rad(kx, ky, kr + 7, [[0, `rgba(255,150,60,${0.34 * s.temp})`], [1, "rgba(255,150,60,0)"]]) });
  m.push({ k: "circ", x: kx, y: ky, r: kr + 1.8, fill: "rgba(48,32,10,0.45)" });
  m.push({ k: "circ", x: kx, y: ky, r: kr, fill: rad(kx - 5, ky - 6, kr * 1.7, [[0, "#fff8e2"], [0.55, "#d9b365"], [1, "#6f5220"]]) });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    m.push({ k: "path", d: `M${kx + Math.cos(a) * (kr - 2.8)},${ky + Math.sin(a) * (kr - 2.8)} L${kx + Math.cos(a) * kr},${ky + Math.sin(a) * kr}`, stroke: "rgba(60,42,12,0.45)", sw: 1 });
  }
  m.push({ k: "circ", x: kx, y: ky, r: kr * 0.6, fill: rad(kx - 3, ky - 4, kr, [[0, "#fffdf2"], [1, "#c39c4e"]]) });
  const aK = -Math.PI * 0.75 + Math.PI * 1.5 * Math.max(0, Math.min(1, s.temp));
  m.push({ k: "path", d: `M${kx},${ky} L${kx + Math.cos(aK) * (kr - 1.2)},${ky + Math.sin(aK) * (kr - 1.2)}`, stroke: "#3b2f18", sw: 2.6, cap: "round" });

  const tx = cx0 + cw - 44, ty = cy0 + 8, th = ch - 18;
  m.push({ k: "rect", x: tx - 5, y: ty - 3, w: 10, h: th + 6, r: 5, fill: lin(tx - 5, 0, tx + 5, 0, [[0, "#fffdf6"], [0.5, "#e8eef0"], [1, "#b9c6cc"]]) });
  m.push({ k: "rect", x: tx - 2.6, y: ty + th * (1 - Math.max(0, Math.min(1, s.water))), w: 5.2, h: th * Math.max(0, Math.min(1, s.water)), r: 2.6, fill: lin(tx - 2.6, 0, tx + 2.6, 0, [[0, "#e8623c"], [1, "#a52c1c"]]) });
  m.push({ k: "circ", x: tx, y: ty + th + 2, r: 5, fill: "#b3382a" });
  for (let i = 0; i < 5; i++) {
    const yy = ty + 2 + (th - 4) * (i / 4);
    m.push({ k: "path", d: `M${tx + 6},${yy} L${tx + 10},${yy}`, stroke: "rgba(60,42,12,0.5)", sw: 1 });
  }
  return m;
}

/** The flywheel: rim, spokes, hub, and the two throws. */
function stWheel(s: StSim): StMark[] {
  const m: StMark[] = [];
  const { x, y, r } = ST_WHEEL;
  const spin = s.th;

  // the standard that carries the bearing: the wheel hangs on the frame, not on air
  m.push({ k: "rect", x: x - 7, y, w: 14, h: ST_MUG.y - y + 8, r: 6, fill: lin(x - 7, 0, x + 7, 0, [[0, "#e9edf1"], [0.45, "#b6bec6"], [1, "#6f7881"]]) });
  m.push({ k: "rect", x: x - 5.4, y: y + 4, w: 2.4, h: ST_MUG.y - y, r: 1.2, fill: "rgba(255,255,255,0.7)" });
  m.push({ k: "rect", x: x - 11, y: y - 3, w: 22, h: 20, r: 8, fill: lin(x - 11, y - 3, x + 11, y + 17, [[0, "#f2f5f8"], [0.5, "#bcc4cc"], [1, "#78818a"]]) });
  m.push({ k: "circ", x, y, r: 9.5, fill: "rgba(58,66,74,0.5)" });
  m.push(shade(x + 11, y + 13, r * 1.04, r * 1.04, 0.15));
  m.push(shade(x + 6, y + 8, r * 0.98, r * 0.98, 0.18));

  // spokes across the open middle
  for (let i = 0; i < 5; i++) {
    const a = spin + (i * Math.PI * 2) / 5;
    const x1 = x + Math.cos(a) * 11;
    const y1 = y + Math.sin(a) * 11;
    const x2 = x + Math.cos(a) * (r - 10);
    const y2 = y + Math.sin(a) * (r - 10);
    m.push({ k: "path", d: `M${x1},${y1} L${x2},${y2}`, stroke: "#6f551f", sw: 8, cap: "round" });
    m.push({ k: "path", d: `M${x1},${y1} L${x2},${y2}`, stroke: "#c69c46", sw: 5.2, cap: "round" });
    m.push({ k: "path", d: `M${x1 - 0.8},${y1} L${x2 - 0.8},${y2}`, stroke: "#ffeec0", sw: 1.4, cap: "round", alpha: 0.55 });
  }

  // the rim, a ring with the stage showing through the spokes
  m.push({ k: "path", d: ringPath(x, y, r, r - 10), fill: lin(x - r, y - r, x + r, y + r, [[0, "#8a6a2c"], [0.22, "#efd18c"], [0.44, "#c9a04a"], [0.7, "#8d6a2a"], [1, "#4a3611"]]) });
  m.push({ k: "path", d: `M${x - r * 0.7},${y - r * 0.68} A${r - 5},${r - 5} 0 0 1 ${x + r * 0.34},${y - r * 0.94}`, stroke: "#fff6d2", sw: 2.8, cap: "round", alpha: 0.8 });
  m.push({ k: "path", d: `M${x - r * 0.92},${y - r * 0.06} A${r - 3},${r - 3} 0 0 1 ${x - r * 0.74},${y - r * 0.6}`, stroke: "#ffeeb8", sw: 3.4, cap: "round", alpha: 0.5 });
  m.push({ k: "path", d: `M${x + r * 0.34},${y + r * 0.9} A${r - 4},${r - 4} 0 0 0 ${x + r * 0.88},${y + r * 0.4}`, stroke: "#2b1d08", sw: 3.6, cap: "round", alpha: 0.45 });
  m.push({ k: "circ", x, y, r: r - 9.4, stroke: "rgba(58,40,12,0.35)", sw: 1 });

  // hub
  m.push({ k: "circ", x, y, r: 11, fill: lin(x - 11, y - 11, x + 11, y + 11, [[0, "#f6d998"], [0.5, "#c39a46"], [1, "#6b4f1c"]]) });
  m.push({ k: "circ", x, y, r: 4.6, fill: lin(x - 5, y - 5, x + 5, y + 5, [[0, "#5a4418"], [1, "#2c200a"]]) });
  m.push({ k: "circ", x: x - 2.2, y: y - 2.2, r: 2, fill: "rgba(255,248,220,0.8)" });

  // the displacer throw, a quarter turn ahead, further out on the wheel
  const p2 = stPin2(spin);
  m.push({ k: "circ", x: p2.x + 1.4, y: p2.y + 1.8, r: 5.4, fill: "rgba(30,20,6,0.32)" });
  m.push({ k: "circ", x: p2.x, y: p2.y, r: 5, fill: lin(p2.x - 5, p2.y - 5, p2.x + 5, p2.y + 5, [[0, "#fbe6a8"], [0.5, "#d2ab5c"], [1, "#7a5c22"]]) });
  m.push({ k: "circ", x: p2.x - 1.4, y: p2.y - 1.6, r: 1.8, fill: "rgba(255,252,232,0.85)" });

  // the power throw
  const pin = stPin(spin);
  m.push({ k: "circ", x: pin.x + 1.6, y: pin.y + 2.2, r: 7.2, fill: "rgba(30,20,6,0.34)" });
  m.push({ k: "circ", x: pin.x, y: pin.y, r: 6.8, fill: lin(pin.x - 7, pin.y - 7, pin.x + 7, pin.y + 7, [[0, "#fbe6a8"], [0.45, "#d2ab5c"], [1, "#7a5c22"]]) });
  m.push({ k: "circ", x: pin.x - 1.8, y: pin.y - 2, r: 2.4, fill: "rgba(255,252,232,0.85)" });
  return m;
}

/** The link from the displacer throw up to the lever. Behind the cylinders. */
function stLink(s: StSim): StMark[] {
  const m: StMark[] = [];
  const p2 = stPin2(s.th);
  const end = { x: LEVER.x - LEVER.arm, y: LEVER.y };
  m.push({ k: "path", d: `M${p2.x},${p2.y} L${end.x},${end.y}`, stroke: "#7c848c", sw: 5.4, cap: "round", alpha: 0.95 });
  m.push({ k: "path", d: `M${p2.x - 1.2},${p2.y} L${end.x - 1.2},${end.y}`, stroke: "#e6ecf2", sw: 1.6, cap: "round", alpha: 0.65 });
  m.push({ k: "circ", x: end.x, y: end.y, r: 4, fill: lin(end.x - 4, end.y - 4, end.x + 4, end.y + 4, [[0, "#eef2f6"], [1, "#767d85"]]) });
  m.push({ k: "circ", x: p2.x, y: p2.y, r: 4.6, fill: "#8b929a" });
  // the bracket the lever pivots on: a post behind the glass, up from the deck
  m.push({ k: "path", d: `M${LEVER.x},${ST_MUG.y + 6} L${LEVER.x},${LEVER.y}`, stroke: "#8d949c", sw: 4.6 });
  m.push({ k: "path", d: `M${LEVER.x - 1.3},${ST_MUG.y + 6} L${LEVER.x - 1.3},${LEVER.y}`, stroke: "#e8eef4", sw: 1.3, alpha: 0.55 });
  return m;
}

/** The lever, the rod, and the gland in the cap. */
function stLever(s: StSim): StMark[] {
  const m: StMark[] = [];
  const pivot = { x: LEVER.x, y: LEVER.y };
  const left = { x: LEVER.x - LEVER.arm, y: LEVER.y };
  const right = { x: LEVER.x + LEVER.arm, y: LEVER.y };
  const rodX = ST_GLASS.x + ST_GLASS.w - 11;
  const discY = stDiscY(s);

  // the rod, from the disc up to the lever
  m.push({ k: "path", d: `M${rodX},${discY + 5} L${rodX},${right.y}`, stroke: "#aeb6be", sw: 3.4, cap: "round" });
  m.push({ k: "path", d: `M${rodX - 1},${discY + 5} L${rodX - 1},${right.y}`, stroke: "#ffffff", sw: 1.1, cap: "round", alpha: 0.6 });

  // the lever itself, rocking about its pivot
  const tilt = (stDisplacer(s.th) - 0.5) * 0.1;
  const yl = left.y - tilt * LEVER.arm;
  const yr = right.y + tilt * LEVER.arm;
  m.push({ k: "path", d: `M${left.x},${yl} L${right.x},${yr}`, stroke: "#767d85", sw: 6.5, cap: "round" });
  m.push({ k: "path", d: `M${left.x},${yl - 1.8} L${right.x},${yr - 1.8}`, stroke: "#eef2f6", sw: 2, cap: "round", alpha: 0.8 });
  m.push({ k: "circ", x: pivot.x, y: pivot.y, r: 4.2, fill: lin(pivot.x - 4, pivot.y - 4, pivot.x + 4, pivot.y + 4, [[0, "#f2f6fa"], [1, "#767d85"]]) });
  m.push({ k: "circ", x: pivot.x - 1.2, y: pivot.y - 1.2, r: 1.4, fill: "rgba(255,255,255,0.9)" });
  m.push({ k: "circ", x: right.x, y: yr, r: 3.6, fill: lin(right.x - 4, yr - 4, right.x + 4, yr + 4, [[0, "#eef2f6"], [1, "#767d85"]]) });
  return m;
}

/** The glass displacer cylinder: bore, displacer, walls, cap. */
function stGlass(s: StSim): StMark[] {
  const m: StMark[] = [];
  const { x, y, w, h, wall } = ST_GLASS;
  const cx = x + w / 2;
  const discY = stDiscY(s);
  const hot = Math.max(0, Math.min(1, s.water));

  // the bore: a breath of gas, warm at the bottom
  m.push({ k: "rect", x: x + wall, y: y + 6, w: w - wall * 2, h: h - 12, r: 4, fill: lin(x, y, x + w, y + h, [[0, "rgba(248,252,252,0.55)"], [0.5, "rgba(214,228,232,0.4)"], [1, "rgba(186,204,210,0.42)"]]) });
  if (hot > 0.02) {
    m.push({ k: "rect", x: x + wall, y: y + h - 66, w: w - wall * 2, h: 60, r: 6, fill: rad(cx, y + h - 10, 66, [[0, `rgba(255,164,80,${0.26 * hot})`], [1, "rgba(255,164,80,0)"]]) });
  }

  // the displacer: a light disc on the rod, with its shadow on the bore
  m.push(shade(cx + 4, discY + 18, 30, 5, 0.2));
  m.push({ k: "rect", x: x + wall + 3, y: discY, w: w - wall * 2 - 6, h: 13, r: 5, fill: lin(x + wall, discY, x + w - wall, discY + 13, [[0, "#fdfbf5"], [0.3, "#e6e2d6"], [0.72, "#bdb9ac"], [1, "#8e8b80"]]) });
  m.push({ k: "rect", x: x + wall + 3, y: discY, w: w - wall * 2 - 6, h: 4.2, r: 2.1, fill: "rgba(255,255,253,0.95)" });
  m.push({ k: "rect", x: x + wall + 5, y: discY + 11.6, w: w - wall * 2 - 10, h: 2.4, r: 1.2, fill: "rgba(52,50,44,0.5)" });
  m.push({ k: "rect", x: x + wall + 3, y: discY + 13.2, w: w - wall * 2 - 6, h: 1.6, r: 0.8, fill: "rgba(255,255,255,0.5)" });

  // walls: thick, with a dark edge so the glass has a silhouette
  m.push({ k: "rect", x, y: y + 4, w: wall, h: h - 8, r: wall / 2, fill: lin(x, 0, x + wall, 0, [[0, "rgba(255,255,255,0.98)"], [0.5, "rgba(224,238,240,0.9)"], [1, "rgba(150,172,180,0.95)"]]) });
  m.push({ k: "rect", x: x + w - wall, y: y + 4, w: wall, h: h - 8, r: wall / 2, fill: lin(x + w - wall, 0, x + w, 0, [[0, "rgba(176,196,204,0.95)"], [0.55, "rgba(132,154,164,0.95)"], [1, "rgba(96,118,128,0.95)"]]) });
  m.push({ k: "path", d: `M${x + 0.6},${y + 8} L${x + 0.6},${y + h - 8}`, stroke: "rgba(86,106,116,0.55)", sw: 1.4 });
  m.push({ k: "path", d: `M${x + w - 0.6},${y + 8} L${x + w - 0.6},${y + h - 8}`, stroke: "rgba(64,84,94,0.6)", sw: 1.6 });
  // the front sheet of glass, faint but present
  m.push({ k: "rect", x: x + wall, y: y + 4, w: w - wall * 2, h: h - 8, r: 3, fill: lin(x + wall, y, x + w - wall, y + h, [[0, "rgba(255,255,255,0.42)"], [0.38, "rgba(240,248,248,0.14)"], [1, "rgba(172,194,202,0.24)"]]) });
  // the glass has thickness at its base: the wall seen end-on as a band, and
  // the floor of the cylinder as an ellipse just above the plate
  m.push({ k: "rect", x, y: y + h - 16, w: w, h: 16, r: 4, fill: lin(x, 0, x + w, 0, [[0, "rgba(226,240,244,0.85)"], [0.5, "rgba(188,206,214,0.7)"], [1, "rgba(150,172,182,0.8)"]]) });
  m.push({ k: "path", d: `M${x + wall},${y + h - 16} A${(w - wall * 2) / 2},6 0 1 1 ${x + w - wall},${y + h - 16} A${(w - wall * 2) / 2},6 0 1 1 ${x + wall},${y + h - 16} Z`, fill: lin(x, y + h - 22, x + w, y + h - 10, [[0, "rgba(255,255,255,0.6)"], [0.5, "rgba(196,214,222,0.55)"], [1, "rgba(140,164,174,0.6)"]]) });
  m.push({ k: "path", d: `M${x + wall},${y + h - 16} A${(w - wall * 2) / 2},6 0 0 1 ${x + w - wall},${y + h - 16}`, stroke: "rgba(255,255,255,0.85)", sw: 1.2 });
  // what the glass does to what is behind it: a band that is brighter at one
  // edge and darker at the other, the way a rod reads through a cylinder
  m.push({ k: "rect", x: x + wall + 4, y: y + 8, w: w - wall * 2 - 8, h: h - 26, r: 6, fill: lin(x, 0, x + w, 0, [[0, "rgba(255,255,255,0.30)"], [0.42, "rgba(214,232,238,0.14)"], [0.72, "rgba(122,148,158,0.20)"], [1, "rgba(255,255,255,0.34)"]]) });
  // a meniscus of light where the glass meets its base, and a dark line under
  // it: the two cues that say glass rather than a painted box
  m.push({ k: "rect", x: x + wall, y: y + h - 12, w: w - wall * 2, h: 6, r: 3, fill: "rgba(46,64,72,0.42)" });
  m.push({ k: "rect", x: x + wall, y: y + h - 13.6, w: w - wall * 2, h: 2.2, r: 1.1, fill: "rgba(255,255,255,0.8)" });
  // the far wall, seen through the bore: a faint reflection down the inside
  m.push({ k: "path", d: `M${x + wall + 6},${y + 12} L${x + wall + 22},${y + 12} L${x + wall + 10},${y + h - 16} L${x + wall + 2},${y + h - 16} Z`, fill: lin(x, y, x + w, y + h, [[0, "rgba(255,255,255,0.55)"], [1, "rgba(255,255,255,0)"]]) });
  // speculars down the glass: a hard one on the lit vertical, a soft one inside
  m.push({ k: "rect", x: x + 0.8, y: y + 10, w: 3.4, h: h - 26, r: 1.7, fill: "rgba(255,255,255,1)" });
  m.push({ k: "rect", x: x + 1.4, y: y + 14, w: 1.2, h: h - 40, r: 0.6, fill: "rgba(255,255,255,0.9)" });
  m.push({ k: "rect", x: x + 5.6, y: y + 30, w: 1.4, h: h - 90, r: 0.7, fill: "rgba(255,255,255,0.7)" });
  m.push({ k: "rect", x: x + w - 4.6, y: y + 12, w: 2.6, h: h - 34, r: 1.3, fill: "rgba(255,255,255,0.85)" });
  m.push({ k: "rect", x: x + w - 9, y: y + 24, w: 1.2, h: h - 70, r: 0.6, fill: "rgba(255,255,255,0.35)" });
  m.push({ k: "rect", x: x + wall + 2, y: y + 10, w: 3, h: h - 26, r: 1.5, fill: "rgba(226,240,244,0.5)" });

  // the collar it stands in
  m.push({ k: "rect", x: x - 7, y: y + h - 10, w: w + 14, h: 13, r: 5, fill: lin(x - 7, y + h - 10, x + w + 7, y + h + 3, [[0, "#f4d79a"], [0.45, "#c9a04a"], [1, "#7a5a1e"]]) });
  m.push({ k: "rect", x: x - 7, y: y + h - 10, w: w + 14, h: 2.6, r: 1.3, fill: "rgba(255,250,226,0.9)" });

  // the cap, and the gland the rod passes through
  m.push({ k: "rect", x: x - 4, y: y - 8, w: w + 8, h: 12, r: 5, fill: lin(x - 4, y - 8, x + w + 4, y + 4, [[0, "#fffdf6"], [0.45, "#efe7d6"], [1, "#c9bda2"]]) });
  m.push({ k: "rect", x: x - 4, y: y - 8, w: w + 8, h: 3.4, r: 1.7, fill: "rgba(255,255,255,0.92)" });
  const gx = x + w - 11;
  m.push({ k: "circ", x: gx, y: y - 2, r: 6, fill: lin(gx - 6, y - 8, gx + 6, y + 4, [[0, "#efe7d6"], [1, "#a89c86"]]) });
  m.push({ k: "circ", x: gx, y: y - 2, r: 2.6, fill: "#6f6660" });
  return m;
}

/** The brake: a leather strap over the top of the flywheel rim, with a buckle
 * and a lever. Its thickness is the load, so a hard brake is visible. */
function stBrake(s: StSim): StMark[] {
  const m: StMark[] = [];
  const { x, y, r } = ST_WHEEL;
  const load = Math.max(0, Math.min(1, s.load));
  const rr = r + 3.2;
  const a0 = Math.PI * 1.06, a1 = Math.PI * 1.94;
  const band = (rad: number, w: number, colour: string) => {
    const p0 = { x: x + Math.cos(a0) * rad, y: y + Math.sin(a0) * rad };
    const p1 = { x: x + Math.cos(a1) * rad, y: y + Math.sin(a1) * rad };
    m.push({ k: "path", d: `M${p0.x},${p0.y} A${rad},${rad} 0 0 1 ${p1.x},${p1.y}`, stroke: colour, sw: w, cap: "round" });
  };
  const thick = 3.2 + 5.4 * load;
  band(rr, thick + 1.6, "rgba(48,32,14,0.35)");
  band(rr, thick, "#7d5734");
  band(rr - thick * 0.22, 1.1, "rgba(214,176,128,0.5)");
  const bx = x + Math.cos(a0) * rr - 3;
  const by = y + Math.sin(a0) * rr + 2;
  m.push({ k: "rect", x: bx - 5, y: by - 4, w: 10, h: 9, r: 2.4, fill: lin(bx - 5, by - 4, bx + 5, by + 5, [[0, "#f3e3b8"], [0.5, "#c9a04a"], [1, "#6f5220"]]) });
  m.push({ k: "path", d: `M${bx - 6},${by + 6} L${bx - 16},${by + 20}`, stroke: "#8b949c", sw: 4, cap: "round" });
  m.push({ k: "path", d: `M${bx - 6.8},${by + 6} L${bx - 16.8},${by + 20}`, stroke: "rgba(255,255,255,0.6)", sw: 1.2, cap: "round" });
  m.push({ k: "circ", x: bx - 17, y: by + 22, r: 4.4, fill: lin(bx - 21, by + 18, bx - 13, by + 26, [[0, "#eef2f6"], [1, "#6f7780"]]) });
  return m;
}

/** The power cylinder: fins, bore, crown, and the rod through the top. */
function stPower(s: StSim): StMark[] {
  const m: StMark[] = [];
  const { x, y, w, h } = ST_POWER;
  const crownY = stCrownY(s);
  const cx = x + w / 2;

  m.push(shade(cx + 12, ST_MUG.y + 4, w * 0.7, 8, 0.18));
  // barrel
  m.push({ k: "rect", x, y, w, h, r: 8, fill: lin(x, 0, x + w, 0, [[0, "#f6f8fa"], [0.18, "#dfe4e9"], [0.62, "#b3bcc4"], [1, "#828c95"]]) });
  m.push({ k: "rect", x: x + 3.5, y: y + 4, w: 8, h: h - 10, r: 4, fill: "rgba(255,255,255,0.62)" });
  m.push({ k: "rect", x: x + w - 9, y: y + 4, w: 6, h: h - 10, r: 3, fill: "rgba(66,56,38,0.3)" });
  for (let i = 0; i < 3; i++) {
    const fy = y + 18 + i * 17;
    m.push({ k: "rect", x: x - 4, y: fy, w: w + 8, h: 4, r: 2, fill: lin(x - 4, fy, x + w + 4, fy + 4, [[0, "#fbfdfe"], [0.55, "#cdd5dc"], [1, "#98a2ab"]]) });
    m.push({ k: "rect", x: x - 4, y: fy + 3, w: w + 8, h: 1.4, r: 0.7, fill: "rgba(58,48,32,0.34)" });
  }
  // the bore and the crown
  m.push({ k: "rect", x: x + 6, y: y + 5, w: w - 12, h: h - 12, r: 5, fill: lin(x + 6, 0, x + w - 6, 0, [[0, "#6d757d"], [0.45, "#9aa3ab"], [1, "#585f66"]]) });
  m.push({ k: "rect", x: x + 6, y: crownY, w: w - 12, h: 13, r: 3, fill: lin(x + 6, crownY, x + w - 6, crownY + 13, [[0, "#f6f8fa"], [0.4, "#c6ced6"], [1, "#7b838c"]]) });
  m.push({ k: "rect", x: x + 7, y: crownY + 1.2, w: w - 14, h: 2, r: 1, fill: "rgba(255,255,255,0.92)" });
  m.push({ k: "rect", x: x + 8, y: crownY + 12, w: w - 16, h: 2, r: 1, fill: "rgba(40,40,44,0.45)" });
  // the top cap the rod passes through
  m.push({ k: "rect", x: x - 3, y: y - 9, w: w + 6, h: 11, r: 5, fill: lin(x - 3, y - 9, x + w + 3, y + 2, [[0, "#f7dda2"], [0.45, "#cba24c"], [1, "#7b5a1f"]]) });
  m.push({ k: "rect", x: x - 3, y: y - 9, w: w + 6, h: 2.6, r: 1.3, fill: "rgba(255,250,228,0.9)" });
  m.push({ k: "circ", x: x + 2, y: y - 4, r: 1.8, fill: "#8d6c2c" });
  m.push({ k: "circ", x: x + w - 2, y: y - 4, r: 1.8, fill: "#8d6c2c" });
  m.push({ k: "circ", x: cx, y: y - 4, r: 5, fill: lin(cx - 5, y - 9, cx + 5, y + 1, [[0, "#efe7d6"], [1, "#a89c86"]]) });
  return m;
}

/** The con-rod from the power throw to the crosshead. */
function stRod(s: StSim): StMark[] {
  const m: StMark[] = [];
  const pin = stPin(s.th);
  const top = stCrosshead();
  const crownY = stCrownY(s);
  const cx = ST_POWER.x + ST_POWER.w / 2;

  // the piston rod, from the crosshead down to the crown
  m.push({ k: "path", d: `M${cx},${top.y} L${cx},${crownY + 2}`, stroke: "#98a1ab", sw: 5, cap: "round" });
  m.push({ k: "path", d: `M${cx - 1.2},${top.y} L${cx - 1.2},${crownY + 4}`, stroke: "#ffffff", sw: 1.5, cap: "round", alpha: 0.7 });

  // the rod itself
  const dx = top.x - pin.x;
  const dy = top.y - pin.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const w1 = 5;
  m.push({
    k: "path",
    d: `M${pin.x + nx * w1},${pin.y + ny * w1} L${top.x + nx * w1 * 0.8},${top.y + ny * w1 * 0.8} L${top.x - nx * w1 * 0.8},${top.y - ny * w1 * 0.8} L${pin.x - nx * w1},${pin.y - ny * w1} Z`,
    fill: lin(pin.x + nx * w1, pin.y + ny * w1, pin.x - nx * w1, pin.y - ny * w1, [[0, "#f4f7f9"], [0.45, "#bcc4cb"], [1, "#6d7681"]]),
  });
  m.push({ k: "path", d: `M${pin.x + nx * w1 * 0.55},${pin.y + ny * w1 * 0.55} L${top.x + nx * w1 * 0.45},${top.y + ny * w1 * 0.45}`, stroke: "#ffffff", sw: 1.5, alpha: 0.7 });
  m.push({ k: "circ", x: top.x, y: top.y, r: 5.6, fill: lin(top.x - 6, top.y - 6, top.x + 6, top.y + 6, [[0, "#f0f3f6"], [1, "#767f89"]]) });
  m.push({ k: "circ", x: top.x - 1.4, y: top.y - 1.6, r: 1.8, fill: "rgba(255,255,255,0.85)" });
  // the shaded side of both rods, so they read as round bar rather than a line
  m.push({ k: "path", d: `M${pin.x - nx * w1 * 0.92},${pin.y - ny * w1 * 0.92} L${top.x - nx * w1 * 0.74},${top.y - ny * w1 * 0.74}`, stroke: "rgba(52,60,68,0.35)", sw: 1.6, cap: "round" });
  m.push({ k: "path", d: `M${cx + 1.4},${top.y} L${cx + 1.4},${crownY + 4}`, stroke: "rgba(52,60,68,0.3)", sw: 1.4, cap: "round" });
  return m;
}

export type StScene = { marks: StMark[]; running: boolean; speed: number; hot: number };

export function stScene(s: StSim): StScene {
  const marks: StMark[] = [];
  for (const m of stStage()) marks.push(m);
  const slide = s.mugSlide * 62;
  for (const m of stMug(s)) {
    marks.push(slide ? { ...m, xf: { ox: -slide, oy: 0, ...(m.xf ?? {}) } } : m);
  }
  // the engine stands on the mug's rim: a brass deck
  const px0 = ST_MUG.x + 6;
  const px1 = ST_MUG.x + ST_MUG.w - 6;
  const py = ST_MUG.y + 4;
  // the plate stands a little proud of the rim, with a lip that catches light
  // the plate is the engine's own base: two brass legs carry it to the table,
  // so the mug can be slid out from under it without the engine falling over
  for (const lx of [px0 + 6, px1 - 6]) {
    marks.push({ k: "rect", x: lx - 3.4, y: py + 8, w: 6.8, h: ST_CONSOLE.y - py - 4, r: 3, fill: lin(lx - 3.4, 0, lx + 3.4, 0, [[0, "#f3dcaa"], [0.42, "#c19a48"], [1, "#6b4d19"]]) });
    marks.push({ k: "rect", x: lx - 3.4, y: py + 8, w: 1.8, h: ST_CONSOLE.y - py - 4, r: 0.9, fill: "rgba(255,250,226,0.7)" });
  }
  // the burner under the plate, lit or not
  if (s.temp > 0.02) {
    const gx = (px0 + px1) / 2;
    marks.push({ k: "circ", x: gx, y: py + 6, r: 74, fill: rad(gx, py + 6, 74, [[0, `rgba(255,138,48,${0.30 * s.temp})`], [0.6, `rgba(255,120,40,${0.10 * s.temp})`], [1, "rgba(255,120,40,0)"]]) });
    marks.push({ k: "rect", x: px0 + 8, y: py + 2.2, w: px1 - px0 - 16, h: 2.6, r: 1.3, fill: `rgba(255,170,90,${0.25 + 0.45 * s.temp})` });
  }
  marks.push(shade(150, py + 16, 92, 7, 0.2));
  marks.push(shade((px0 + px1) / 2 + 4, py + 12, (px1 - px0) / 2 - 6, 9, 0.22));
  marks.push({ k: "rect", x: px0, y: py, w: px1 - px0, h: 12, r: 6, fill: lin(px0, py, px1, py + 12, [[0, "#fbe8b8"], [0.35, "#d8b160"], [0.7, "#a5813a"], [1, "#6d4f1a"]]) });
  marks.push({ k: "rect", x: px0 + 2, y: py + 0.8, w: px1 - px0 - 4, h: 2.6, r: 1.3, fill: "rgba(255,252,232,0.95)" });
  marks.push({ k: "rect", x: px0 + 2, y: py + 9, w: px1 - px0 - 4, h: 2.2, r: 1.1, fill: "rgba(64,44,12,0.35)" });
  // what the cylinders weigh on the plate: a shadow each, tight and dark
  marks.push(shade(ST_POWER.x + ST_POWER.w / 2 + 3, py + 2, ST_POWER.w / 2 + 6, 6, 0.4));
  marks.push(shade(ST_GLASS.x + ST_GLASS.w / 2 + 3, py + 2, ST_GLASS.w / 2 + 10, 6.5, 0.4));
  // the glass throws a caustic onto the plate: a bright band at its foot
  marks.push({ k: "rect", x: ST_GLASS.x + 4, y: py + 1, w: ST_GLASS.w - 8, h: 3, r: 1.5, fill: `rgba(255,252,236,${0.35 + 0.4 * Math.max(0, Math.min(1, s.water))})` });
  marks.push({ k: "path", d: `M${px0 + 10},${py + 6.5} L${px1 - 10},${py + 6.5}`, stroke: "rgba(255,246,214,0.35)", sw: 0.8 });
  for (const m of stLink(s)) marks.push(m);
  for (const m of stWheel(s)) marks.push(m);
  for (const m of stGlass(s)) marks.push(m);
  for (const m of stPower(s)) marks.push(m);
  for (const m of stRod(s)) marks.push(m);
  for (const m of stLever(s)) marks.push(m);
  for (const m of stConsole(s)) marks.push(m);
  for (const m of stBrake(s)) marks.push(m);
  // the cylinders throw a shadow across the deck
  marks.push(shade(150, ST_MUG.y + 15, 62, 8, 0.2));
  marks.push(shade(214, ST_MUG.y + 15, 56, 7, 0.14));
  return { marks, running: Math.abs(s.om) > ST_STOP, speed: Math.abs(s.om), hot: stPlateHot(s) };
}
