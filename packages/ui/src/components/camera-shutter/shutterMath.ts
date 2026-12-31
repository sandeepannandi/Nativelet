/**
 * Camera Shutter - the lens, the autofocus and the scene.
 *
 * A viewfinder looking out of a window at dusk: a plant in the near corner, a
 * mug on the sill, the window frame and the lights of the street beyond. Tap
 * anywhere and the lens focuses there: the focus ring hunts past the target,
 * comes back and locks, and every object in the picture goes soft or sharp
 * according to how far it really is from the plane of focus. Press the button
 * and five iris blades sweep in from outside the frame, meet, hold for one
 * frame, and open again; the frame that was up when they met goes into the
 * film strip and the counter ticks.
 *
 * The defocus is the thin-lens one, not a blur that is turned up and down:
 *
 *   blur(z) = k * |1 / focus - 1 / z|
 *
 * so the mug and a leaf the same distance from the plane of focus are equally
 * soft, and racking focus from the mug to the street swings both the plant and
 * the window through sharp and soft on the way. Background highlights take the
 * shape of the iris - a five-sided pentagon whose size grows with the blur -
 * which is why the bokeh is drawn from the same blade count as the shutter.
 *
 * Everything here is a pure function of the state: the two renderers (Skia on
 * a device, Canvas2D on the site) and the unit tests draw the same frame.
 */

/* ------------------------------------------------------------- the frame */

export const SH_W = 360;
export const SH_H = 480;

/** Where the sill meets the window, and the window's own opening. */
export const SH_SILL_Y = 296;
export const SH_MULLION_X = 236;
export const SH_MULLION_W = 11;
export const SH_TRANSOM_Y = 118;
export const SH_TRANSOM_H = 9;

/* --------------------------------------------------------------- the lens */

/** The five iris blades and the disc they sweep across. */
export const SH_BLADES = 5;
/** Radius of the blade disc: larger than the frame's half diagonal, so a closed iris covers the picture. */
export const SH_IRIS_R = 420;
/** How far from the centre a blade's edge sits when the iris is wide open: outside the frame, so nothing is seen. */
export const SH_IRIS_OPEN = 360;
/** How far the blades turn as they close, in radians. */
export const SH_IRIS_SPIN = 0.42;

/** Close, hold and open times in seconds at normal speed. */
export const SH_CLOSE_T = 0.042;
export const SH_HOLD_T = 0.011;
export const SH_OPEN_T = 0.058;
/** Slow motion stretches the whole snap by this factor. */
export const SH_SLOW = 7;

/** Focus range in metres, and the constant that turns a dioptre error into a blur radius. */
export const SH_FOCUS_MIN = 0.55;
export const SH_FOCUS_MAX = 16;
export const SH_BLUR_K = 26;
export const SH_BLUR_MAX = 26;

/** Autofocus: how long the hunt lasts, how fast it rings, and how hard it rings. */
export const SH_AF_LOCK_T = 0.52;
export const SH_AF_OMEGA = 12.5;
export const SH_AF_DECAY = 3.6;

/**
 * The blur a point at `depth` takes when the lens is focused at `focus`.
 * Thin lens: the circle of confusion is proportional to the dioptre error.
 */
export function shBlur(focus: number, depth: number): number {
  const f = shClamp(focus, SH_FOCUS_MIN, SH_FOCUS_MAX);
  const d = shClamp(depth, 0.05, 100);
  return shClamp(SH_BLUR_K * Math.abs(1 / f - 1 / d), 0, SH_BLUR_MAX);
}

export function shClamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function shLerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/* ---------------------------------------------------------- the subjects */

export type ShSubjectId = 'plant' | 'mug' | 'sill' | 'sky';

export type ShSubject = {
  id: ShSubjectId;
  /** Distance from the lens in metres. This is what the autofocus locks onto. */
  depth: number;
  /** The box a tap has to land in to focus on it. */
  x: number;
  y: number;
  w: number;
  h: number;
};

/** Nearest first: a tap that lands in two boxes belongs to the closer thing. */
export const SH_SUBJECTS: ShSubject[] = [
  { id: 'plant', depth: 0.82, x: 0, y: 322, w: 92, h: 158 },
  { id: 'mug', depth: 1.35, x: 84, y: 240, w: 92, h: 96 },
  { id: 'sill', depth: 2.4, x: 0, y: 296, w: SH_W, h: SH_H - 296 },
  { id: 'sky', depth: 12, x: 0, y: 0, w: SH_W, h: 296 },
];

/** The distance under a point, and which subject it belongs to. */
export function shSubjectAt(x: number, y: number): ShSubject {
  for (const s of SH_SUBJECTS) {
    if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return s;
  }
  // Between the boxes (the far corner of the window): the glass is at the
  // window's distance, so focus goes long rather than nowhere.
  return SH_SUBJECTS[3];
}

/* ---------------------------------------------------------- the iris math */

/**
 * The opening of the iris at a given moment, 0 closed to 1 wide open. The
 * curve is the mechanical one: the blades accelerate into the middle and stop
 * hard against each other, then pull away quickly and settle.
 */
export function shApertureOpen(phase: ShPhase, t: number): number {
  if (phase === 'open') return 1;
  if (phase === 'closing') {
    const p = shClamp(t / SH_CLOSE_T, 0, 1);
    // Blades overshoot a hair past closed so the edges overlap and no light leaks.
    return 1 - 1.06 * Math.pow(p, 0.58);
  }
  if (phase === 'closed') return -0.06;
  const p = shClamp(t / SH_OPEN_T, 0, 1);
  return -0.06 + 1.06 * (1 - Math.pow(1 - p, 2.4));
}

/** How far the blades have turned, in radians. They turn only while they travel. */
export function shApertureSpin(open: number): number {
  return SH_IRIS_SPIN * (1 - shClamp(open, 0, 1));
}

/** The distance of a blade's straight edge from the centre, in points. */
export function shBladeEdge(open: number): number {
  return SH_IRIS_OPEN * shClamp(open, 0, 1);
}

/** Clip a flat polygon to the half plane nx*x + ny*y >= offset. */
export function shClipHalf(pts: number[], nx: number, ny: number, offset: number): number[] {
  const out: number[] = [];
  const n = pts.length / 2;
  for (let i = 0; i < n; i += 1) {
    const ax = pts[i * 2];
    const ay = pts[i * 2 + 1];
    const j = (i + 1) % n;
    const bx = pts[j * 2];
    const by = pts[j * 2 + 1];
    const da = nx * ax + ny * ay - offset;
    const db = nx * bx + ny * by - offset;
    if (da >= 0) out.push(ax, ay);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  return out;
}

/** A circle as a flat polygon, for clipping. */
export function shDisc(cx: number, cy: number, r: number, steps = 72): number[] {
  const pts: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i * 2 * Math.PI) / steps;
    pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return pts;
}

/**
 * One blade as a flat polygon: the disc, cut by its own edge and by the edge
 * of the blade before it. Five of them tile the frame outside the aperture,
 * and each leaves one straight edge showing, which is why the closed iris
 * reads as a pinwheel of five sheets rather than one dark disc.
 */
export function shBladePolygon(index: number, open: number, cx = SH_W / 2, cy = SH_H / 2): number[] {
  const d = shBladeEdge(open);
  const spin = shApertureSpin(open);
  const R = SH_IRIS_R;
  if (d >= R) return [];
  const phi = (index * 2 * Math.PI) / SH_BLADES + spin;
  const prev = ((index - 1) * 2 * Math.PI) / SH_BLADES + spin;
  let pts = shDisc(cx, cy, R);
  // The offsets are measured from the disc's own centre, so the blade's edge
  // is `d` away from it whichever way the blade happens to be turned.
  pts = shClipHalf(pts, Math.cos(phi), Math.sin(phi), cx * Math.cos(phi) + cy * Math.sin(phi) + d);
  // The blade before this one runs under it, its edge a hair further out,
  // which is what gives the iris its overlap.
  const pd = d * 0.94;
  pts = shClipHalf(pts, Math.cos(prev), Math.sin(prev), cx * Math.cos(prev) + cy * Math.sin(prev) + pd);
  return pts;
}

/** The straight leading edge of a blade, from one side of the disc to the other. */
export function shBladeEdgeLine(index: number, open: number, cx = SH_W / 2, cy = SH_H / 2): number[] {
  const d = shBladeEdge(open);
  const spin = shApertureSpin(open);
  const phi = (index * 2 * Math.PI) / SH_BLADES + spin;
  const nx = Math.cos(phi);
  const ny = Math.sin(phi);
  const half = Math.sqrt(Math.max(0, SH_IRIS_R * SH_IRIS_R - d * d));
  const mx = cx + nx * d;
  const my = cy + ny * d;
  return [mx - ny * half, my + nx * half, mx + ny * half, my - nx * half];
}

/** The aperture itself: the pentagon the five edges leave open. */
export function shAperturePolygon(open: number, cx = SH_W / 2, cy = SH_H / 2): number[] {
  const d = shBladeEdge(open);
  const spin = shApertureSpin(open);
  const r = d / Math.cos(Math.PI / SH_BLADES);
  const pts: number[] = [];
  for (let i = 0; i < SH_BLADES; i += 1) {
    const phi = (i * 2 * Math.PI) / SH_BLADES + spin + Math.PI / SH_BLADES;
    pts.push(cx + r * Math.cos(phi), cy + r * Math.sin(phi));
  }
  return pts;
}

/** A pentagon of a given inradius, for a background highlight. */
export function shPentagon(x: number, y: number, radius: number, turn = 0): number[] {
  const r = radius / Math.cos(Math.PI / SH_BLADES);
  const pts: number[] = [];
  for (let i = 0; i < SH_BLADES; i += 1) {
    const phi = (i * 2 * Math.PI) / SH_BLADES + turn + Math.PI / SH_BLADES;
    pts.push(x + r * Math.cos(phi), y + r * Math.sin(phi));
  }
  return pts;
}

/** Area of a flat polygon, for the tests and for the closed-iris check. */
export function shPolygonArea(pts: number[]): number {
  let a = 0;
  const n = pts.length / 2;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    a += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1];
  }
  return Math.abs(a) / 2;
}

/* ------------------------------------------------------------- the marks */

export type ShGrad = {
  radial?: boolean;
  x0: number;
  y0: number;
  x1?: number;
  y1?: number;
  radius?: number;
  stops: [number, string][];
};

export type ShShadow = { color: string; blur: number; dx: number; dy: number };

/**
 * The scene is a flat list of primitives. `blur` is the defocus at that
 * object's depth, in points; each renderer turns it into its own blur.
 */
export type ShMark =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: string | ShGrad; stroke?: string; sw?: number; alpha?: number; blur?: number; shadow?: ShShadow }
  | { k: 'circ'; x: number; y: number; rad: number; fill?: string | ShGrad; stroke?: string; sw?: number; alpha?: number; blur?: number; shadow?: ShShadow }
  | { k: 'path'; d: string; fill?: string | ShGrad; stroke?: string; sw?: number; cap?: 'round' | 'butt'; alpha?: number; blur?: number; shadow?: ShShadow }
  | { k: 'poly'; pts: number[]; fill?: string | ShGrad; stroke?: string; sw?: number; alpha?: number; blur?: number }
  | { k: 'text'; text: string; x: number; y: number; size: number; weight?: 400 | 600; fill: string; align?: 'left' | 'center' | 'right'; alpha?: number; blur?: number };

/* ------------------------------------------------------------- the state */

export type ShPhase = 'open' | 'closing' | 'closed' | 'opening';
export type ShAfPhase = 'idle' | 'hunting' | 'locked';

export type ShShot = {
  /** Frame number, so a thumbnail can be keyed and a new one told apart. */
  id: number;
  /** The plane of focus the frame was taken with. */
  focus: number;
  /** The scene clock when the blades met, so a thumbnail keeps its steam where it was. */
  time: number;
};

export type ShState = {
  /** Scene clock in seconds; drives the steam and the highlight drift. */
  time: number;
  /** Plane of focus in metres. */
  focus: number;
  /** Where the lens is heading, in metres. */
  target: number;
  af: {
    phase: ShAfPhase;
    /** Time since the tap. */
    t: number;
    /** Where the box sits, in frame coordinates. */
    x: number;
    y: number;
    /** The plane of focus the lens left from, so the hunt rings about the target. */
    from: number;
    subject: ShSubjectId;
  };
  shutter: { phase: ShPhase; t: number };
  /** Slow motion on: the snap is stretched SH_SLOW times. */
  slow: boolean;
  /** Newest first. */
  shots: ShShot[];
  /** Frames taken since the card appeared. */
  count: number;
  /** Shutter button travel, 0 up and 1 fully pressed, for the button's own spring. */
  press: number;
  /** Rises every time the lens locks, so a screen can answer with a haptic. */
  locks: number;
  /** Rises every time the blades meet. */
  captures: number;
  nextShotId: number;
};

/** How many frames the strip holds. */
export const SH_STRIP = 3;

export function shCreate(): ShState {
  return {
    time: 0,
    focus: SH_SUBJECTS[1].depth,
    target: SH_SUBJECTS[1].depth,
    af: { phase: 'idle', t: 0, x: 128, y: 288, from: SH_SUBJECTS[1].depth, subject: 'mug' },
    shutter: { phase: 'open', t: 0 },
    slow: false,
    shots: [],
    count: 0,
    press: 0,
    locks: 0,
    captures: 0,
    nextShotId: 1,
  };
}

/** The iris opening right now, 0 closed to 1 wide open. */
export function shOpen(s: ShState): number {
  return shApertureOpen(s.shutter.phase, s.shutter.t);
}

/** True while the blades are between wide open and open again. */
export function shSnapping(s: ShState): boolean {
  return s.shutter.phase !== 'open';
}

/**
 * One frame. The autofocus rings about the target and locks; the blades run
 * their three phases and the frame is taken the instant they meet.
 */
export function shStep(s: ShState, dt: number): void {
  const step = shClamp(dt, 0, 0.05);
  s.time += step;

  // Autofocus.
  if (s.af.phase === 'hunting') {
    s.af.t += step;
    const err = s.af.from - s.target;
    const t = s.af.t;
    // Damped ring about the target: it crosses, comes back and settles.
    s.focus = s.target + err * Math.exp(-SH_AF_DECAY * t) * Math.cos(SH_AF_OMEGA * t)
      + err * 0.05 * Math.exp(-9 * t) * Math.sin(31 * t);
    if (t >= SH_AF_LOCK_T) {
      s.af.phase = 'locked';
      s.focus = s.target;
      s.locks += 1;
    }
  } else if (s.af.phase === 'locked') {
    // Keep counting after the lock so the box can settle and fade its flash.
    s.af.t += step;
  }

  // The shutter button springs back.
  s.press = Math.max(0, s.press - step * 5.5);

  // The blades.
  const speed = s.slow ? 1 / SH_SLOW : 1;
  const sh = s.shutter;
  if (sh.phase === 'closing') {
    sh.t += step * speed;
    if (sh.t >= SH_CLOSE_T) {
      sh.t -= SH_CLOSE_T;
      sh.phase = 'closed';
      s.shots.unshift({ id: s.nextShotId, focus: s.focus, time: s.time });
      s.nextShotId += 1;
      if (s.shots.length > SH_STRIP) s.shots.length = SH_STRIP;
      s.count += 1;
      s.captures += 1;
    }
  } else if (sh.phase === 'closed') {
    sh.t += step * speed;
    if (sh.t >= SH_HOLD_T) {
      sh.t -= SH_HOLD_T;
      sh.phase = 'opening';
    }
  } else if (sh.phase === 'opening') {
    sh.t += step * speed;
    if (sh.t >= SH_OPEN_T) {
      sh.t = 0;
      sh.phase = 'open';
    }
  }
}

/** Tap to focus. Returns the subject the lens went for. */
export function shTapFocus(s: ShState, x: number, y: number, instant = false): ShSubject {
  const subject = shSubjectAt(x, y);
  if (instant) {
    s.af = { phase: 'locked', t: SH_AF_LOCK_T, x: shClamp(x, 26, SH_W - 26), y: shClamp(y, 26, SH_H - 26), from: s.focus, subject: subject.id };
    s.target = subject.depth;
    s.focus = subject.depth;
    s.locks += 1;
    return subject;
  }
  s.af = {
    phase: 'hunting',
    t: 0,
    x: shClamp(x, 26, SH_W - 26),
    y: shClamp(y, 26, SH_H - 26),
    from: s.focus,
    subject: subject.id,
  };
  s.target = subject.depth;
  return subject;
}

/** Press the shutter. Ignored while the blades are already moving. */
export function shPress(s: ShState): boolean {
  if (s.shutter.phase !== 'open') return false;
  s.shutter = { phase: 'closing', t: 0 };
  s.press = 1;
  return true;
}

export function shToggleSlow(s: ShState): boolean {
  s.slow = !s.slow;
  return s.slow;
}

/** Where the shutter button sits, so the renderers and the hit test agree. */
export const SH_BUTTON = { x: SH_W / 2, y: SH_H - 44, r: 31 };
/** The slow-motion toggle. */
export const SH_SLOW_BUTTON = { x: SH_W - 34, y: SH_H - 44, r: 16 };

export function shHitButton(x: number, y: number): boolean {
  const dx = x - SH_BUTTON.x;
  const dy = y - SH_BUTTON.y;
  return dx * dx + dy * dy <= (SH_BUTTON.r + 10) * (SH_BUTTON.r + 10);
}

export function shHitSlow(x: number, y: number): boolean {
  const dx = x - SH_SLOW_BUTTON.x;
  const dy = y - SH_SLOW_BUTTON.y;
  return dx * dx + dy * dy <= (SH_SLOW_BUTTON.r + 9) * (SH_SLOW_BUTTON.r + 9);
}

/** What a screen reader says about the card. */
export function shDescribe(s: ShState): string {
  const shot = s.shots[0];
  const focused = s.af.phase === 'locked' ? `focused on the ${s.af.subject}` : s.af.phase === 'hunting' ? 'focusing' : 'ready';
  const strip = s.count === 0 ? 'no frames taken' : s.count === 1 ? '1 frame taken' : `${s.count} frames taken`;
  return `${focused}, ${strip}${shot ? `, last frame at ${shot.focus.toFixed(1)} metres` : ''}${s.slow ? ', slow motion on' : ''}.`;
}

/* ------------------------------------------------------------- the scene */

/** An ellipse as a path, because the rim of a mug seen from above is one. */
export function shEllipse(cx: number, cy: number, rx: number, ry: number): string {
  return `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${rx * 2} 0 a${rx} ${ry} 0 1 0 ${-rx * 2} 0 Z`;
}

/** The warm lights of the street beyond the glass: x, y, radius and their own turn. */
const SH_LIGHTS = [
  { x: 34, y: 182, r: 4.2, turn: 0.2, a: 0.9 },
  { x: 74, y: 214, r: 3.1, turn: 1.1, a: 0.7 },
  { x: 112, y: 162, r: 2.6, turn: 0.6, a: 0.6 },
  { x: 166, y: 198, r: 3.6, turn: 2.0, a: 0.85 },
  { x: 198, y: 148, r: 2.2, turn: 1.6, a: 0.5 },
  { x: 268, y: 176, r: 4.6, turn: 0.9, a: 0.9 },
  { x: 306, y: 220, r: 3.0, turn: 2.4, a: 0.7 },
  { x: 334, y: 158, r: 2.4, turn: 0.4, a: 0.55 },
  { x: 214, y: 242, r: 2.8, turn: 1.9, a: 0.6 },
];

/** The skyline: dark blocks standing on the horizon, each with a window or two lit. */
const SH_BUILDINGS = [
  { x: -8, y: 216, w: 46, h: 92 },
  { x: 34, y: 234, w: 34, h: 74 },
  { x: 66, y: 224, w: 30, h: 84 },
  { x: 150, y: 228, w: 38, h: 80 },
  { x: 186, y: 242, w: 28, h: 66 },
  { x: 252, y: 220, w: 40, h: 88 },
  { x: 290, y: 236, w: 30, h: 72 },
  { x: 316, y: 226, w: 52, h: 82 },
];

function leafPath(cx: number, cy: number, len: number, wid: number, ang: number): string {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const px = -dy;
  const py = dx;
  const tx = cx + dx * len;
  const ty = cy + dy * len;
  const c1x = cx + dx * len * 0.3 + px * wid;
  const c1y = cy + dy * len * 0.3 + py * wid;
  const c3x = cx + dx * len * 0.76 - px * wid * 0.8;
  const c3y = cy + dy * len * 0.76 - py * wid * 0.8;
  const c4x = cx + dx * len * 0.3 - px * wid;
  const c4y = cy + dy * len * 0.3 - py * wid;
  return `M${cx} ${cy} Q${c1x} ${c1y} ${tx} ${ty} Q${c3x} ${c3y} ${cx} ${cy} Q${c4x} ${c4y} ${cx} ${cy} Z`;
}

function leafMidrib(cx: number, cy: number, len: number, ang: number): string {
  const tx = cx + Math.cos(ang) * len * 0.9;
  const ty = cy + Math.sin(ang) * len * 0.9;
  return `M${cx} ${cy} Q${cx + Math.cos(ang) * len * 0.45} ${cy + Math.sin(ang) * len * 0.45} ${tx} ${ty}`;
}

/** The steam: three strands whose shape is a pure function of the scene clock. */
function steamPath(s: ShState, i: number): string {
  const bx = 116 + i * 14;
  const by = 252 - i * 3;
  const pts: string[] = [`M${bx} ${by}`];
  for (let k = 1; k <= 5; k += 1) {
    const t = k / 5;
    const y = by - t * (54 + i * 9);
    const sway = Math.sin(s.time * 1.25 + i * 2.1 + t * 3.2) * (5 + t * 10);
    pts.push(`L${bx + sway * (0.35 + t * 0.85) - t * 5} ${y}`);
  }
  return pts.join(' ');
}

/**
 * The whole frame: the scene, then the blades, then the camera's own chrome.
 * Scene objects are blurred by their own depth; the chrome is sharp, because
 * it is not behind the lens.
 */
export function shScene(s: ShState): ShMark[] {
  const out: ShMark[] = [];
  const skyBlur = shBlur(s.focus, 12);
  const lightBlur = shBlur(s.focus, 9);
  const buildingBlur = shBlur(s.focus, 11);
  const frameBlur = shBlur(s.focus, 7);
  const sillBlur = shBlur(s.focus, 2.4);
  const mugBlur = shBlur(s.focus, 1.35);
  const plantBlur = shBlur(s.focus, 0.82);
  const steamBlur = shBlur(s.focus, 1.35);

  /* The sky beyond the glass: dusk, warm at the horizon. */
  out.push({
    k: 'rect', x: 0, y: 0, w: SH_W, h: SH_SILL_Y + 8, blur: skyBlur,
    fill: { x0: 0, y0: 0, x1: 0, y1: SH_SILL_Y, stops: [[0, '#152037'], [0.34, '#3d4763'], [0.63, '#8a6a70'], [0.85, '#d99a76'], [1, '#f2c79c']] },
  });
  out.push({
    k: 'circ', x: 268, y: 258, rad: 120, blur: skyBlur,
    fill: { radial: true, x0: 268, y0: 258, radius: 120, stops: [[0, 'rgba(255,214,160,0.5)'], [1, 'rgba(255,196,140,0)']] },
  });
  // Two long clouds, catching the last of the light.
  for (const [cx, cy, rx, ry, a] of [[124, 92, 104, 15, 0.16], [258, 62, 84, 11, 0.12], [70, 140, 70, 9, 0.1]] as const) {
    out.push({ k: 'path', d: shEllipse(cx, cy, rx, ry), blur: skyBlur + 3, fill: `rgba(255,205,175,${a})` });
  }

  /* The city: dark blocks on the horizon, each with a window or two lit. */
  for (let i = 0; i < SH_BUILDINGS.length; i += 1) {
    const b = SH_BUILDINGS[i];
    out.push({ k: 'rect', x: b.x, y: b.y, w: b.w, h: b.h, blur: buildingBlur, fill: i % 2 ? '#3a3542' : '#322d3a', alpha: 0.94 });
    out.push({ k: 'rect', x: b.x + b.w * 0.3, y: b.y + b.h * 0.3, w: 4.5, h: 6, blur: buildingBlur, fill: '#ffcf8e', alpha: 0.45 });
    out.push({ k: 'rect', x: b.x + b.w * 0.62, y: b.y + b.h * 0.55, w: 3.5, h: 4.5, blur: buildingBlur, fill: '#ffdca8', alpha: 0.3 });
  }

  /* The street lights as the iris sees them: five-sided, and bigger the further out of focus they are. */
  for (const l of SH_LIGHTS) {
    const size = 1.3 + lightBlur * 1.5;
    out.push({ k: 'poly', pts: shPentagon(l.x, l.y, size, l.turn), blur: Math.max(0.6, lightBlur * 0.3), fill: `rgba(255,203,142,${0.13 * l.a})` });
    out.push({ k: 'poly', pts: shPentagon(l.x, l.y, size * 0.66, l.turn), blur: Math.max(0.4, lightBlur * 0.26), fill: `rgba(255,226,182,${0.5 * l.a})` });
    if (lightBlur < 5) out.push({ k: 'circ', x: l.x, y: l.y, rad: l.r, blur: lightBlur * 0.45, fill: 'rgba(255,246,226,0.92)' });
  }

  /* The window: a painted frame, warm white, with the shadow its own depth makes. */
  out.push({ k: 'rect', x: SH_MULLION_X, y: 0, w: SH_MULLION_W, h: SH_SILL_Y, blur: frameBlur, fill: { x0: SH_MULLION_X, y0: 0, x1: SH_MULLION_X + SH_MULLION_W, y1: 0, stops: [[0, '#241d18'], [0.5, '#3a2f26'], [1, '#1d1713']] } });
  out.push({ k: 'rect', x: SH_MULLION_X + SH_MULLION_W, y: 0, w: 2.5, h: SH_SILL_Y, blur: frameBlur, fill: 'rgba(255,214,170,0.16)' });
  out.push({ k: 'rect', x: 0, y: SH_TRANSOM_Y, w: SH_W, h: SH_TRANSOM_H, blur: frameBlur, fill: { x0: 0, y0: SH_TRANSOM_Y, x1: 0, y1: SH_TRANSOM_Y + SH_TRANSOM_H, stops: [[0, '#3a2f26'], [1, '#1d1713']] } });
  out.push({ k: 'rect', x: 0, y: SH_TRANSOM_Y + SH_TRANSOM_H, w: SH_W, h: 2, blur: frameBlur, fill: 'rgba(255,214,170,0.12)' });

  /* The sill: pale stone, lit from the window, with the mug's shadow on it. */
  out.push({
    k: 'rect', x: 0, y: SH_SILL_Y, w: SH_W, h: SH_H - SH_SILL_Y, blur: sillBlur,
    fill: { x0: 0, y0: SH_SILL_Y, x1: 0, y1: SH_H, stops: [[0, '#f7ead1'], [0.22, '#eddcbf'], [1, '#d2bd9d']] },
  });
  out.push({
    k: 'circ', x: 250, y: 322, rad: 130, blur: 14,
    fill: { radial: true, x0: 250, y0: 322, radius: 130, stops: [[0, 'rgba(255,236,199,0.5)'], [1, 'rgba(255,236,199,0)']] },
  });
  out.push({ k: 'rect', x: 0, y: SH_SILL_Y - 1, w: SH_W, h: 3, blur: sillBlur * 0.5, fill: 'rgba(255,250,238,0.9)' });
  out.push({ k: 'rect', x: 0, y: SH_SILL_Y + 1, w: SH_W, h: 2.5, blur: sillBlur * 0.5, fill: 'rgba(84,64,46,0.22)' });
  for (let i = 0; i < 5; i += 1) {
    const y = SH_SILL_Y + 30 + i * 32;
    out.push({ k: 'path', d: `M0 ${y} Q180 ${y - 8 - i * 2} ${SH_W} ${y + 4}`, stroke: 'rgba(122,96,68,0.16)', sw: 1.2, blur: sillBlur * 0.5 });
  }
  out.push({ k: 'path', d: shEllipse(132, 334, 54, 13), blur: 8, fill: 'rgba(86,62,42,0.30)' });
  out.push({ k: 'path', d: shEllipse(-6, 452, 96, 44), blur: 10, fill: 'rgba(74,62,44,0.16)' });

  /* The mug on the sill: a thrown cylinder with a handle, warm white, coffee in it. */
  out.push({
    k: 'path', blur: mugBlur, fill: { x0: 96, y0: 0, x1: 164, y1: 0, stops: [[0, '#bfb29c'], [0.18, '#efe8d8'], [0.52, '#f8f3e7'], [0.86, '#ded3bd'], [1, '#b9ab94']] },
    d: 'M97 264 L163 264 L159 326 C158.4 332 153 335 147 335 L113 335 C107 335 101.6 332 101 326 Z',
  });
  out.push({ k: 'path', blur: mugBlur, fill: 'none', stroke: '#f2ebdc', sw: 9, cap: 'round', d: 'M162 276 C180 277 184 294 180 303 C176 313 167 316 161 314' });
  out.push({ k: 'path', blur: mugBlur, fill: 'none', stroke: 'rgba(150,136,116,0.45)', sw: 2.4, cap: 'round', d: 'M162 281 C175 282 178 295 175 302 C172 309 166 311 161 310' });
  out.push({ k: 'path', blur: mugBlur, d: shEllipse(130, 264, 34, 11.5), fill: '#fbf6ea' });
  out.push({ k: 'path', blur: mugBlur, d: shEllipse(130, 264, 28, 8.6), fill: '#2f2418' });
  out.push({ k: 'path', blur: mugBlur, d: shEllipse(130, 265, 24.5, 7), fill: { radial: true, x0: 122, y0: 262, radius: 26, stops: [[0, '#8a5c36'], [0.6, '#5c3a22'], [1, '#38220f']] } });
  out.push({ k: 'path', blur: mugBlur, d: shEllipse(122, 262, 7.5, 2.2), fill: 'rgba(255,238,206,0.35)' });
  out.push({ k: 'path', blur: mugBlur, stroke: 'rgba(255,253,246,0.7)', sw: 4.4, cap: 'round', d: 'M106 274 C104 290 106 306 110 320' });
  out.push({ k: 'path', blur: mugBlur, stroke: 'rgba(90,72,52,0.18)', sw: 3, cap: 'round', d: 'M155 272 C158 290 157 308 153 322' });

  /* Steam, drifting off the mug. */
  for (let i = 0; i < 3; i += 1) {
    out.push({ k: 'path', d: steamPath(s, i), stroke: 'rgba(255,252,246,0.3)', sw: 3.8 - i * 0.7, cap: 'round', blur: steamBlur + 2.4 });
  }

  /* The plant in the near corner, soft whenever the lens is on the mug. */
  const leaves: [number, number, number, number, number][] = [
    [-10, 486, 150, 34, -1.30],
    [2, 470, 170, 30, -1.58],
    [18, 492, 160, 38, -1.02],
    [-6, 448, 132, 26, -1.86],
    [34, 478, 124, 28, -0.84],
    [10, 500, 140, 30, -1.42],
  ];
  for (const [cx, cy, len, wid, ang] of leaves) {
    out.push({
      k: 'path', d: leafPath(cx, cy, len, wid, ang), blur: plantBlur,
      fill: { x0: cx, y0: cy, x1: cx + Math.cos(ang) * len, y1: cy + Math.sin(ang) * len, stops: [[0, '#24382c'], [0.45, '#3f5c40'], [0.82, '#74905f'], [1, '#9db47e']] },
    });
    out.push({ k: 'path', d: leafMidrib(cx, cy, len, ang), blur: plantBlur, stroke: 'rgba(214,232,196,0.26)', sw: 1.6 });
  }
  out.push({ k: 'path', d: 'M18 486 C28 452 34 430 40 410', blur: plantBlur, stroke: '#3a5340', sw: 5, cap: 'round' });

  /* The lens: a vignette, so the picture reads as glass rather than a poster. */
  out.push({
    k: 'rect', x: 0, y: 0, w: SH_W, h: SH_H,
    fill: { radial: true, x0: SH_W / 2, y0: SH_H * 0.44, radius: 296, stops: [[0, 'rgba(0,0,0,0)'], [0.58, 'rgba(0,0,0,0)'], [1, 'rgba(18,12,8,0.4)']] },
  });

  const open = shOpen(s);
  if (open < 0.999) out.push(...shBlades(open));
  out.push(...shChrome(s));
  return out;
}

/**
 * The five blades, sweeping in from outside the frame to meet in the middle.
 * Each one is lit across its own chord, so the five read as five separate
 * sheets of anodised steel instead of one dark disc.
 */
export function shBlades(open: number): ShMark[] {
  const out: ShMark[] = [];
  const d = shBladeEdge(open);
  const spin = shApertureSpin(open);
  // The barrel the blades run in, only while they are on their way in.
  out.push({ k: 'rect', x: 0, y: 0, w: SH_W, h: SH_H, fill: 'rgba(10,12,14,0.35)', alpha: shClamp(1 - open, 0, 1) * 0.5 });
  for (let i = 0; i < SH_BLADES; i += 1) {
    const pts = shBladePolygon(i, open);
    if (pts.length < 6) continue;
    const phi = (i * 2 * Math.PI) / SH_BLADES + spin;
    const nx = Math.cos(phi);
    const ny = Math.sin(phi);
    // Light falls from the top left across the whole iris, so each blade's
    // gradient runs along its own edge direction.
    const gx = SH_W / 2 - nx * 180;
    const gy = SH_H / 2 - ny * 180;
    const hi = i % 2 ? '#4e5a62' : '#414c53';
    out.push({
      k: 'poly', pts,
      fill: { x0: gx, y0: gy, x1: SH_W / 2 + nx * 240, y1: SH_H / 2 + ny * 240, stops: [[0, hi], [0.3, '#282f35'], [0.72, '#181c20'], [1, '#0d1012']] },
    });
    // The leading edge: a lit hairline with a shadow behind it. That line is
    // what makes five separate sheets read instead of one dark disc.
    const e = shBladeEdgeLine(i, open);
    out.push({ k: 'poly', pts: e, stroke: 'rgba(214,230,240,0.55)', sw: 2.2 });
    out.push({ k: 'poly', pts: e, stroke: 'rgba(0,0,0,0.35)', sw: 4.5, alpha: 0.45 });
  }
  // The barrel the blades sit in, darkening towards the frame edge.
  out.push({
    k: 'rect', x: 0, y: 0, w: SH_W, h: SH_H,
    fill: { radial: true, x0: SH_W / 2, y0: SH_H / 2, radius: 300, stops: [[0, 'rgba(0,0,0,0)'], [0.62, 'rgba(0,0,0,0.12)'], [1, 'rgba(0,0,0,0.55)']] },
  });
  void d;
  return out;
}

/** The camera's own chrome. Sharp, because it is not behind the lens. */
export function shChrome(s: ShState): ShMark[] {
  const out: ShMark[] = [];

  // Framing brackets.
  const m = 15;
  const len = 24;
  const corners: [number, number, number, number][] = [
    [m, m, 1, 1],
    [SH_W - m, m, -1, 1],
    [m, SH_H - m, 1, -1],
    [SH_W - m, SH_H - m, -1, -1],
  ];
  for (const [x, y, sx, sy] of corners) {
    out.push({ k: 'path', d: `M${x + sx * len} ${y} L${x} ${y} L${x} ${y + sy * len}`, stroke: 'rgba(255,255,255,0.4)', sw: 2, cap: 'round' });
  }

  // The focus box: amber while it hunts, green the moment it locks.
  const af = s.af;
  if (af.phase !== 'idle') {
    const locked = af.phase === 'locked';
    const settle = locked ? Math.min(1, (af.t - SH_AF_LOCK_T) / 0.18) : 0;
    const size = locked ? shLerp(82, 64, settle) : 82 + Math.sin(s.time * 21) * 2.6;
    const half = size / 2;
    const tone = locked ? 'rgba(126,224,140,' : 'rgba(255,206,99,';
    const alpha = locked ? 0.95 : 0.7 + Math.sin(s.time * 21) * 0.2;
    const tick = 13;
    const x0 = af.x - half;
    const y0 = af.y - half;
    const x1 = af.x + half;
    const y1 = af.y + half;
    out.push({ k: 'path', d: `M${x0 + tick} ${y0} L${x0} ${y0} L${x0} ${y0 + tick}`, stroke: `${tone}${alpha})`, sw: 2.2, cap: 'round' });
    out.push({ k: 'path', d: `M${x1 - tick} ${y0} L${x1} ${y0} L${x1} ${y0 + tick}`, stroke: `${tone}${alpha})`, sw: 2.2, cap: 'round' });
    out.push({ k: 'path', d: `M${x0 + tick} ${y1} L${x0} ${y1} L${x0} ${y1 - tick}`, stroke: `${tone}${alpha})`, sw: 2.2, cap: 'round' });
    out.push({ k: 'path', d: `M${x1 - tick} ${y1} L${x1} ${y1} L${x1} ${y1 - tick}`, stroke: `${tone}${alpha})`, sw: 2.2, cap: 'round' });
    if (locked && af.t - SH_AF_LOCK_T < 0.22) {
      const k = (af.t - SH_AF_LOCK_T) / 0.22;
      out.push({ k: 'circ', x: af.x, y: af.y, rad: half + k * 22, stroke: `rgba(126,224,140,${0.5 * (1 - k)})`, sw: 2 });
    }
  }

  // The counter, top right.
  out.push({ k: 'circ', x: SH_W - 46, y: 35, rad: 3.2, fill: 'rgba(255,206,99,0.9)' });
  out.push({ k: 'text', text: `${s.count}`, x: SH_W - 20, y: 40, size: 15, weight: 600, fill: 'rgba(255,255,255,0.94)', align: 'right' });

  // The film strip, newest against the shutter.
  for (let i = 0; i < s.shots.length; i += 1) {
    const shot = s.shots[i];
    const age = s.time - shot.time;
    const enter = i === 0 ? Math.min(1, age / 0.26) : 1;
    const ease = 1 - Math.pow(1 - enter, 3);
    const w = 44;
    const h = 56;
    const x = 16 + i * 50 + (1 - ease) * 26;
    const y = SH_H - 74;
    out.push(...shThumb(shot, x, y, w, h, ease));
  }

  // The shutter button: a ring with a disc that sinks under the press.
  const press = s.press;
  const bx = SH_BUTTON.x;
  const by = SH_BUTTON.y;
  out.push({ k: 'circ', x: bx, y: by, rad: SH_BUTTON.r, fill: 'rgba(16,12,10,0.26)' });
  out.push({ k: 'circ', x: bx, y: by, rad: SH_BUTTON.r, stroke: 'rgba(255,255,255,0.62)', sw: 2.4 });
  const inner = 22.4 - press * 2.2;
  out.push({ k: 'circ', x: bx, y: by, rad: inner, fill: { radial: true, x0: bx - inner * 0.4, y0: by - inner * 0.5, radius: inner * 1.5, stops: [[0, '#fdfaf3'], [1, press > 0.2 ? '#dbd3c3' : '#efe9dc']] } });
  out.push({ k: 'circ', x: bx, y: by, rad: inner - 3.4, stroke: 'rgba(120,110,96,0.22)', sw: 1 });

  // Slow motion: a clock, filled while the snap is stretched.
  const sx = SH_SLOW_BUTTON.x;
  const sy = SH_SLOW_BUTTON.y;
  const on = s.slow;
  out.push({ k: 'circ', x: sx, y: sy, rad: SH_SLOW_BUTTON.r, fill: on ? 'rgba(255,206,99,0.92)' : 'rgba(16,12,10,0.32)' });
  out.push({ k: 'circ', x: sx, y: sy, rad: SH_SLOW_BUTTON.r, stroke: on ? 'rgba(255,240,200,0.9)' : 'rgba(255,255,255,0.34)', sw: 1.6 });
  const hand = on ? 'rgba(56,40,14,0.92)' : 'rgba(255,255,255,0.82)';
  out.push({ k: 'path', d: `M${sx} ${sy - 8} L${sx} ${sy} L${sx + 6} ${sy + 3}`, stroke: hand, sw: 1.8, cap: 'round' });

  return out;
}

/** One frame from the strip, drawn small: the same lens, a fraction of the detail. */
export function shThumb(shot: ShShot, x: number, y: number, w: number, h: number, alpha = 1): ShMark[] {
  const out: ShMark[] = [];
  const k = w / SH_W;
  const sky = shBlur(shot.focus, 12) * k;
  const lights = shBlur(shot.focus, 9) * k;
  const sill = shBlur(shot.focus, 2.4) * k;
  const mug = shBlur(shot.focus, 1.35) * k;
  const plant = shBlur(shot.focus, 0.82) * k;
  const sillY = y + SH_SILL_Y * k;
  out.push({ k: 'rect', x, y, w, h, r: 5, fill: '#241f28', alpha });
  out.push({ k: 'rect', x, y, w, h: sillY - y, blur: sky, alpha, fill: { x0: 0, y0: y, x1: 0, y1: sillY, stops: [[0, '#1d2a44'], [0.6, '#7d6070'], [1, '#efb98c']] } });
  for (const l of SH_LIGHTS.slice(0, 4)) {
    out.push({ k: 'poly', pts: shPentagon(x + l.x * k, y + l.y * k, 1.2 + lights * 1.8, l.turn), blur: Math.max(0.3, lights * 0.4), fill: 'rgba(255,222,172,0.72)', alpha });
  }
  out.push({ k: 'rect', x, y: sillY, w, h: y + h - sillY, fill: '#e3d3b7', blur: sill, alpha });
  out.push({ k: 'path', d: `M${x + 97 * k} ${y + 264 * k} L${x + 163 * k} ${y + 264 * k} L${x + 159 * k} ${y + 335 * k} L${x + 101 * k} ${y + 335 * k} Z`, fill: '#f7f1e3', blur: mug, alpha });
  out.push({ k: 'path', d: shEllipse(x + 130 * k, y + 264 * k, 28 * k, 8.6 * k), fill: '#3a2a1b', blur: mug, alpha });
  out.push({ k: 'path', d: leafPath(x + 6 * k, y + 470 * k, 150 * k, 34 * k, -1.32), fill: '#3f5c40', blur: plant, alpha });
  out.push({ k: 'rect', x, y, w, h, r: 5, stroke: `rgba(255,255,255,${0.55 * alpha})`, sw: 1.2 });
  return out;
}
