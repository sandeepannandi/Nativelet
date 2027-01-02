/* Camera Aperture: nine iris blades, a click ring and the light through the hole.
 *
 * A lens barrel seen head on. Nine blades lie over each other in a pinwheel;
 * each one is a plate whose straight leading edge is one side of the hole, and
 * the hole is the polygon where all nine of those edges meet. Turning the ring
 * rotates every blade about its own pivot, so the polygon shrinks towards its
 * centre exactly the way a real iris does, and the straight edges of the plates
 * stay straight the whole way in.
 *
 * Nothing here is a picture of an iris: the hole is the intersection of nine
 * half planes solved every frame from the ring angle, the plates are built from
 * that same solve, and the light is the area that is left. No Skia and no React
 * live in this file, so the phone and the web preview draw the same marks.
 */

export const AP_W = 420;
export const AP_H = 420;

export const AP_CX = AP_W / 2;
export const AP_CY = AP_H / 2;

/** The blades. Nine is what most still lenses use and what he asked for. */
export const AP_BLADES = 9;

/** Where the plates end and the barrel's inner wall begins. */
export const AP_BLADE_R = 132;
/** The machined ring around them. */
export const AP_RING_R = 152;
export const AP_RING_W = 22;
/** The widest the hole ever gets, at f/1.4. */
export const AP_OPEN_R = 86;
/** How far past its own sector each plate reaches, so neighbours overlap. */
const AP_OVERLAP = 0.85;

/** The full stops, f/1.4 to f/22. */
export const AP_STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22] as const;
export const AP_STOP_COUNT = AP_STOPS.length;
/** One detent per stop, spread round the ring. */
export const AP_DETENT = (Math.PI * 2) / AP_STOP_COUNT;

/* The spring the ring runs on: stiff enough to feel like a detent, soft enough
 * to show a little overshoot when a drag lets go. */
const AP_K = 240;
const AP_C = 23;

export type ApSim = {
  /** Where the ring is, in stops. 0 is f/1.4, 8 is f/22. */
  pos: number;
  vel: number;
  /** Where the detent is pulling it. */
  target: number;
  dragging: boolean;
  /** Ring angle when the drag started, and how far it has turned since. */
  grabAngle: number;
  turned: number;
  /** The stop the ring was on when the finger went down. */
  base: number;
  /** The last whole stop it passed, so a click fires once per detent. */
  lastStop: number;
  /** Counts up on every detent crossed: the renderer plays a click on a change. */
  clicks: number;
  /** How fast the blades are moving, in stops per second, smoothed. */
  speed: number;
  t: number;
  reduce: boolean;
  /** Fades the drag hint once the ring has been touched. */
  hint: number;
  /** Bumped whenever the ring is set from outside, for the readout. */
  settled: boolean;
};

export function apCreate(reduce = false): ApSim {
  return {
    pos: 4,
    vel: 0,
    target: 4,
    dragging: false,
    grabAngle: 0,
    turned: 0,
    base: 4,
    lastStop: 4,
    clicks: 0,
    speed: 0,
    t: 0,
    reduce,
    hint: 1,
    settled: true,
  };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The f-number the ring is at. It walks the engraved stops exactly, and in
 *  between it moves the way a real ring does, geometrically. */
export function apF(s: ApSim): number {
  const p = clamp(s.pos, 0, AP_STOP_COUNT - 1);
  const i = Math.min(AP_STOP_COUNT - 2, Math.floor(p));
  const t = p - i;
  return AP_STOPS[i] * Math.pow(AP_STOPS[i + 1] / AP_STOPS[i], t);
}

/** The label for it, snapped to the stop it is nearest. */
export function apLabel(s: ApSim): string {
  const i = clamp(Math.round(s.pos), 0, AP_STOP_COUNT - 1);
  const f = AP_STOPS[i];
  return Number.isInteger(f) ? `f/${f}` : `f/${f.toFixed(1)}`;
}

/** The inradius of the hole, in points. The area of the hole falls with the
 *  square of the f-number, so the radius falls with the f-number itself. */
export function apHoleRadius(s: ApSim): number {
  return AP_OPEN_R * (AP_STOPS[0] / apF(s));
}

/** How much light is coming through, 0 to 1, by area. */
export function apLight(s: ApSim): number {
  const k = apHoleRadius(s) / AP_OPEN_R;
  return k * k;
}

/** The ring's own rotation, which is what the eye reads as the blades turning. */
export function apRingAngle(s: ApSim): number {
  return s.pos * AP_DETENT;
}

/* ---------------------------------------------------------------- geometry */

type Pt = { x: number; y: number };

const polar = (r: number, a: number): Pt => ({ x: AP_CX + r * Math.cos(a), y: AP_CY + r * Math.sin(a) });

/** The hole: a regular polygon whose sides are the blades' leading edges. The
 *  inradius is the hole radius, so every side sits at exactly that distance. */
export function apHolePolygon(s: ApSim): Pt[] {
  const d = apHoleRadius(s);
  const rot = apRingAngle(s) * 0.5;
  const Rv = d / Math.cos(Math.PI / AP_BLADES);
  const out: Pt[] = [];
  for (let k = 0; k < AP_BLADES; k++) out.push(polar(Rv, rot + (k * Math.PI * 2) / AP_BLADES));
  return out;
}

const f = (n: number) => Math.round(n * 100) / 100;

/** One blade: the hole's side as its leading edge, that edge carried straight
 *  out to the plate rim, an arc round the rim, and a trailing edge that runs
 *  back under the next blade. */
export function apBladePath(k: number, s: ApSim): string {
  const sector = (Math.PI * 2) / AP_BLADES;
  const d = apHoleRadius(s);
  const rot = apRingAngle(s) * 0.5;
  const nk = rot + k * sector;
  const Rv = d / Math.cos(Math.PI / AP_BLADES);
  const Vk = polar(Rv, nk - sector / 2);
  const Vk1 = polar(Rv, nk + sector / 2);
  // the leading edge runs on past the hole's corner, along the same line
  const dx = -Math.sin(nk);
  const dy = Math.cos(nk);
  const b = Vk1.x * dx + Vk1.y * dy - (AP_CX * dx + AP_CY * dy);
  const c = (Vk1.x - AP_CX) ** 2 + (Vk1.y - AP_CY) ** 2 - AP_BLADE_R ** 2;
  const t = -b + Math.sqrt(Math.max(0, b * b - c));
  const P = { x: Vk1.x + dx * t, y: Vk1.y + dy * t };
  const aLead = Math.atan2(P.y - AP_CY, P.x - AP_CX);
  const aTrail = aLead + sector * (1 + AP_OVERLAP);
  const T = polar(AP_BLADE_R, aTrail);
  const aB = nk + sector / 2;
  const In = polar(Rv, aTrail);
  // Round the rim past its own sector, then back along the circle the hole's
  // corners sit on, so a plate can never reach inside the hole: the hole is
  // exactly the region all nine chords leave uncovered.
  return [
    `M ${f(Vk.x)} ${f(Vk.y)}`,
    `L ${f(Vk1.x)} ${f(Vk1.y)}`,
    `L ${f(P.x)} ${f(P.y)}`,
    `A ${AP_BLADE_R} ${AP_BLADE_R} 0 0 1 ${f(T.x)} ${f(T.y)}`,
    `L ${f(In.x)} ${f(In.y)}`,
    `A ${f(Rv)} ${f(Rv)} 0 0 0 ${f(Vk1.x)} ${f(Vk1.y)}`,
    "Z",
  ].join(" ");
}

/** The knurled band: short radial cuts round the ring, so it reads as something
 *  a thumb would grip. */
export function apKnurl(): { x1: number; y1: number; x2: number; y2: number }[] {
  const out = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r0 = AP_RING_R - AP_RING_W / 2 + 3;
    const r1 = AP_RING_R + AP_RING_W / 2 - 3;
    const p0 = polar(r0, a);
    const p1 = polar(r1, a);
    out.push({ x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y });
  }
  return out;
}

const KNURL = apKnurl();

/** A ring as one path: the outer circle one way and the inner circle the other,
 *  so a fill leaves the middle empty. */
function annulus(outer: number, inner: number): string {
  const c = (r: number, sweep: 1 | 0) =>
    `M ${f(AP_CX + r)} ${f(AP_CY)} A ${f(r)} ${f(r)} 0 1 ${sweep} ${f(AP_CX - r)} ${f(AP_CY)} A ${f(r)} ${f(r)} 0 1 ${sweep} ${f(AP_CX + r)} ${f(AP_CY)} Z`;
  return `${c(outer, 1)} ${c(inner, 0)}`;
}

const RING_D = annulus(AP_RING_R, AP_RING_R - AP_RING_W);

/* ------------------------------------------------------------------ input */

export function apSetStop(s: ApSim, i: number) {
  s.target = clamp(i, 0, AP_STOP_COUNT - 1);
  s.hint = 0;
  s.settled = false;
}

export function apNudge(s: ApSim, dir: number) {
  apSetStop(s, Math.round(s.target) + dir);
}

export function apDragStart(s: ApSim, angle: number) {
  s.dragging = true;
  s.grabAngle = angle;
  s.turned = 0;
  s.base = Math.round(s.pos);
  s.hint = 0;
}

/** Drag round the ring: the ring turns with the finger, and the detent nearest
 *  the finger is where it wants to be. Turning it a full turn walks the whole
 *  range, which is how a real ring works. */
export function apDragMove(s: ApSim, angle: number) {
  if (!s.dragging) return;
  // a pointer never jumps more than half a turn in one move; a jump across the
  // seam at +-pi is the only thing that needs unwrapping
  let delta = angle - s.grabAngle;
  if (delta > Math.PI) delta -= Math.PI * 2;
  else if (delta < -Math.PI) delta += Math.PI * 2;
  s.grabAngle = angle;
  s.turned += delta;
  s.target = clamp(Math.round(s.turned / AP_DETENT) + s.base, 0, AP_STOP_COUNT - 1);
  s.settled = false;
}

export function apDragEnd(s: ApSim) {
  s.dragging = false;
  s.target = clamp(Math.round(s.target), 0, AP_STOP_COUNT - 1);
}

export function apReset(s: ApSim) {
  s.pos = 4;
  s.target = 4;
  s.vel = 0;
  s.lastStop = 4;
  s.base = 4;
  s.turned = 0;
  s.speed = 0;
  s.hint = 1;
  s.clicks = 0;
  s.settled = true;
}

/* ------------------------------------------------------------------- step */

export function apStep(s: ApSim, dt: number) {
  s.t += dt;
  if (s.hint > 0 && s.pos !== 4) s.hint = Math.max(0, s.hint - dt * 1.5);
  if (s.reduce) {
    s.pos = s.target;
    s.vel = 0;
  } else {
    const a = AP_K * (s.target - s.pos) - AP_C * s.vel;
    s.vel += a * dt;
    s.pos += s.vel * dt;
    if (s.pos < -0.08) {
      s.pos = -0.08;
      s.vel = Math.abs(s.vel) * 0.2;
    }
    if (s.pos > AP_STOP_COUNT - 1 + 0.08) {
      s.pos = AP_STOP_COUNT - 1 + 0.08;
      s.vel = -Math.abs(s.vel) * 0.2;
    }
  }
  const speed = Math.abs(s.vel);
  s.speed += (speed - s.speed) * Math.min(1, dt * 12);
  if (s.speed < 0.02) s.speed = 0;
  const near = clamp(Math.round(s.pos), 0, AP_STOP_COUNT - 1);
  if (near !== s.lastStop) {
    s.lastStop = near;
    s.clicks += 1;
  }
  if (Math.abs(s.pos - s.target) < 0.004 && Math.abs(s.vel) < 0.02 && s.target === Math.round(s.target)) {
    s.pos = s.target;
    s.vel = 0;
    s.settled = true;
  }
}

/** What a screen reader says. */
export function apDescribe(s: ApSim): string {
  const i = clamp(Math.round(s.pos), 0, AP_STOP_COUNT - 1);
  const light = Math.round(apLight(s) * 100);
  return `Aperture ${apLabel(s)}, ${i === 0 ? "wide open" : i === AP_STOP_COUNT - 1 ? "fully closed" : `${i} stops in`}, ${light}% of the light through.`;
}

/* ------------------------------------------------------------------ scene */

export type ApStop = [number, string];

export type ApFill =
  | string
  | { stops: ApStop[]; x0: number; y0: number; x1: number; y1: number };

export type ApMark =
  | { k: "glow"; x: number; y: number; r: number; color: string; a: number }
  | { k: "circle"; x: number; y: number; r: number; fill?: ApFill; stroke?: string; sw?: number; a?: number }
  | { k: "path"; d: string; fill?: ApFill; stroke?: string; sw?: number; a?: number }
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; stroke: string; sw: number; a?: number }
  | {
      k: "text";
      x: number;
      y: number;
      s: string;
      size: number;
      color: string;
      weight?: "normal" | "medium" | "semibold" | "bold";
      align?: "left" | "center" | "right";
      rot?: number;
      a?: number;
      mono?: boolean;
    };

const STAGE_A = "#141518";
const STAGE_B = "#0b0c0e";
const BLADE_A = "#3c414a";
const BLADE_B = "#0d0f13";
const EDGE = "rgba(255,255,255,0.20)";
const METAL_A = "#3a3d43";
const METAL_B = "#1b1d21";
const DIM = "#6d737c";
const LIT = "#eef1f5";

export function apScene(s: ApSim): ApMark[] {
  const m: ApMark[] = [];
  const hole = apHoleRadius(s);
  const light = apLight(s);
  const rot = apRingAngle(s);
  const poly = apHolePolygon(s);
  const polyD = poly.map((p, i) => `${i === 0 ? "M" : "L"} ${f(p.x)} ${f(p.y)}`).join(" ") + " Z";

  /* the studio, then the dark tube the blades sit in */
  m.push({
    k: "circle",
    x: AP_CX,
    y: AP_CY,
    r: AP_W * 0.72,
    fill: { stops: [[0, STAGE_A], [1, STAGE_B]], x0: AP_CX, y0: 0, x1: AP_CX, y1: AP_H },
  });
  m.push({ k: "circle", x: AP_CX, y: AP_CY, r: AP_BLADE_R + 3, fill: "#0c0d10" });

  /* the light behind the blades, and what gets through the hole */
  m.push({ k: "glow", x: AP_CX, y: AP_CY, r: 120 + hole * 1.4, color: "255,244,214", a: 0.05 + 0.18 * light });
  m.push({ k: "glow", x: AP_CX, y: AP_CY, r: hole * 3.4 + 26, color: "255,250,236", a: 0.22 + 0.55 * light });
  m.push({ k: "path", d: polyD, fill: "#fff8e6", a: 0.75 + 0.25 * light });

  /* the blades, each over the one before it */
  for (let k = 0; k < AP_BLADES; k++) {
    const d = apBladePath(k, s);
    const sector = (Math.PI * 2) / AP_BLADES;
    const nk = rot + k * sector;
    const gx0 = AP_CX + Math.cos(nk) * 24;
    const gy0 = AP_CY + Math.sin(nk) * 24;
    const gx1 = AP_CX + Math.cos(nk) * AP_BLADE_R;
    const gy1 = AP_CY + Math.sin(nk) * AP_BLADE_R;
    m.push({
      k: "path",
      d,
      fill: { stops: [[0, BLADE_A], [0.5, "#282c32"], [1, BLADE_B]], x0: gx0, y0: gy0, x1: gx1, y1: gy1 },
    });
    // the light from the hole falling on the plate beside it
    m.push({ k: "path", d, fill: { stops: [[0, "rgba(255,244,214,0.30)"], [0.35, "rgba(255,244,214,0.06)"], [1, "rgba(255,244,214,0)"]], x0: AP_CX, y0: AP_CY, x1: gx1, y1: gy1 }, a: 0.15 + 0.5 * light });
    // the bevel along its edges, and the shadow it throws on the plate below
    m.push({ k: "path", d, stroke: "rgba(0,0,0,0.55)", sw: 1.4 });
    m.push({ k: "path", d, stroke: EDGE, sw: 0.8 });
    // the sheen along the plate, where the ring light runs down it
    m.push({
      k: "path",
      d,
      fill: { stops: [[0, "rgba(255,255,255,0.10)"], [0.5, "rgba(255,255,255,0.02)"], [1, "rgba(255,255,255,0)"]], x0: gx0, y0: gy0, x1: gx0 + Math.cos(nk + Math.PI / 2) * 90, y1: gy0 + Math.sin(nk + Math.PI / 2) * 90 },
    });
  }
  /* the first plate again on top: the pinwheel closes, and its trailing edge is
     covered by the plate it started from, the way the last plate is */
  {
    const d0 = apBladePath(0, s);
    m.push({ k: "path", d: d0, fill: { stops: [[0, BLADE_A], [0.5, "#282c32"], [1, BLADE_B]], x0: AP_CX + 24, y0: AP_CY, x1: AP_CX + AP_BLADE_R, y1: AP_CY } });
    m.push({ k: "path", d: d0, stroke: "rgba(0,0,0,0.55)", sw: 1.4 });
    m.push({ k: "path", d: d0, stroke: EDGE, sw: 0.8 });
  }
  /* the edge of the hole, where the light wraps round the plates */
  m.push({ k: "path", d: polyD, stroke: "rgba(255,250,235,0.75)", sw: 1 });

  /* the machined ring: a lit chamfer, the body, the knurl, and the numbers */
  m.push({
    k: "path",
    d: RING_D,
    fill: { stops: [[0, METAL_A], [0.45, "#2b2e33"], [1, METAL_B]], x0: AP_CX - AP_RING_R, y0: AP_CY - AP_RING_R, x1: AP_CX + AP_RING_R, y1: AP_CY + AP_RING_R },
  });
  m.push({ k: "circle", x: AP_CX, y: AP_CY, r: AP_RING_R, stroke: "rgba(255,255,255,0.10)", sw: 1 });
  m.push({ k: "circle", x: AP_CX, y: AP_CY, r: AP_RING_R - AP_RING_W / 2, stroke: "rgba(0,0,0,0.55)", sw: 2 });
  m.push({ k: "circle", x: AP_CX, y: AP_CY, r: AP_RING_R + 1, stroke: "rgba(255,255,255,0.14)", sw: 1 });
  for (const l of KNURL) m.push({ k: "line", ...l, stroke: "rgba(0,0,0,0.35)", sw: 1 });
  for (let i = 0; i < AP_STOP_COUNT; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / AP_STOP_COUNT;
    const p = polar(AP_RING_R + AP_RING_W / 2 + 14, a);
    const on = i === clamp(Math.round(s.pos), 0, AP_STOP_COUNT - 1);
    const label = Number.isInteger(AP_STOPS[i]) ? `${AP_STOPS[i]}` : AP_STOPS[i].toFixed(1);
    m.push({
      k: "text",
      x: p.x,
      y: p.y + 4,
      s: label,
      size: on ? 12 : 10,
      color: on ? LIT : DIM,
      weight: on ? "semibold" : "medium",
      align: "center",
    });
  }
  /* the index mark on the ring, which turns with it */
  const idx = polar(AP_RING_R, -Math.PI / 2 + rot);
  m.push({ k: "circle", x: idx.x, y: idx.y, r: 3.2, fill: "#f4f1e8" });

  /* the readout */
  m.push({ k: "text", x: AP_CX, y: AP_H - 12, s: apLabel(s), size: 15, color: LIT, weight: "semibold", align: "center", mono: true });

  return m;
}
