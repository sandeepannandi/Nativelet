/* Card Wallet: a leather wallet whose cards fan out.
   Pure TypeScript model and pose solver, no rendering dependencies.
   Every card is a body with a pose and a velocity; the fan, the stack, the
   lift and the turn are all driven by the same drag. */

export const CW_W = 320;
export const CW_H = 440;

export const CW_POCKET = { x: 52, y: 284, w: 216, h: 108 };
export const CW_CARD_W = 160;
export const CW_CARD_H = 100;
export const CW_PIVOT = { x: 160, y: 384 };
export const CW_FAN_RADIUS = 152;
export const CW_FAN_FLAT = 0.9;
export const CW_SPREAD = 0.21;
export const CW_STACK_STEP = 3.2;
export const CW_LIFT_SCALE = 1.1;
export const CW_TURN_START = 34;
export const CW_TURN_END = 118;

const STIFF = 190;
const DAMP = 26;

export type CwFace = {
  top: string;
  bottom: string;
  ink: string;
  chip: string;
  mark: string;
  name: string;
};

export type CwCard = {
  id: string;
  face: CwFace;
  /** Pose, card centre in scene px. */
  x: number;
  y: number;
  rot: number;
  /** 0 to 1, how far the card is out of the fan. */
  lift: number;
  /** 0 to 1, how far through the turn the card is. */
  turn: number;
  vx: number;
  vy: number;
  vrot: number;
  vlift: number;
  vturn: number;
  /** Finger offset from the card centre while grabbed, scene px. */
  grab: { dx: number; dy: number } | null;
};

export type CwSim = {
  cards: CwCard[];
  /** 0 closed stack, 1 fully fanned. */
  open: number;
  openTarget: number;
  openV: number;
  grabbed: number;
  selected: number;
  t: number;
};

export type CwGrad = {
  radial?: boolean;
  x0: number;
  y0: number;
  radius?: number;
  x1?: number;
  y1?: number;
  stops: [number, string][];
};

export type CwXform = { rot?: number; sx?: number; ox: number; oy: number };

export type CwMark =
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string | CwGrad; stroke?: string; sw?: number; alpha?: number; xf?: CwXform }
  | { k: "circ"; x: number; y: number; r: number; fill?: string | CwGrad; stroke?: string; sw?: number; alpha?: number; xf?: CwXform }
  | { k: "path"; d: string; fill?: string | CwGrad; stroke?: string; sw?: number; alpha?: number; xf?: CwXform };

export const CW_FACES: CwFace[] = [
  { top: "#3b4756", bottom: "#1d242e", ink: "#e8edf3", chip: "#d8b876", mark: "#e8edf3", name: "#b9c4d2" },
  { top: "#b8805a", bottom: "#8a5a3a", ink: "#fdf3e7", chip: "#efd8a8", mark: "#fdf3e7", name: "#f0dcc6" },
  { top: "#5f6f5a", bottom: "#3b4638", ink: "#eef2e6", chip: "#dcc78c", mark: "#eef2e6", name: "#c8d3bd" },
  { top: "#8c5f68", bottom: "#5d3b44", ink: "#fbebef", chip: "#e6cf9d", mark: "#fbebef", name: "#e8ccd4" },
  { top: "#4a5568", bottom: "#2b3340", ink: "#eaeef4", chip: "#d3bd88", mark: "#eaeef4", name: "#bcc6d4" },
];

export const CW_LABELS = ["slate", "sand", "moss", "plum", "ink"];

const TAU = Math.PI * 2;

function makeCard(i: number): CwCard {
  return {
    id: CW_LABELS[i],
    face: CW_FACES[i],
    x: CW_PIVOT.x,
    y: CW_POCKET.y - i * CW_STACK_STEP,
    rot: 0,
    lift: 0,
    turn: 0,
    vx: 0,
    vy: 0,
    vrot: 0,
    vlift: 0,
    vturn: 0,
    grab: null,
  };
}

export function cwCreate(count = 5): CwSim {
  const cards: CwCard[] = [];
  for (let i = 0; i < Math.max(2, Math.min(CW_FACES.length, count)); i++) cards.push(makeCard(i));
  return { cards, open: 0, openTarget: 0, openV: 0, grabbed: -1, selected: 0, t: 0 };
}

export function cwReset(sim: CwSim) {
  const fresh = cwCreate(sim.cards.length);
  sim.cards = fresh.cards;
  sim.open = 0;
  sim.openTarget = 0;
  sim.openV = 0;
  sim.grabbed = -1;
  sim.selected = 0;
  sim.t = 0;
}

export function cwToggle(sim: CwSim) {
  sim.openTarget = sim.openTarget > 0.5 ? 0 : 1;
}

export function cwIsOpen(sim: CwSim) {
  return sim.openTarget > 0.5;
}

/** Fan pose of a card at full spread. */
export function cwFanPose(sim: CwSim, i: number) {
  const n = sim.cards.length;
  const angle = (i - (n - 1) / 2) * CW_SPREAD;
  return {
    x: CW_PIVOT.x + Math.sin(angle) * CW_FAN_RADIUS,
    y: CW_PIVOT.y - Math.cos(angle) * CW_FAN_RADIUS * CW_FAN_FLAT,
    rot: angle,
  };
}

/** Pose of a card in the closed stack. */
export function cwStackPose(i: number) {
  return { x: CW_PIVOT.x, y: CW_POCKET.y - i * CW_STACK_STEP, rot: 0 };
}

/** Where a card wants to be right now, before any drag. */
export function cwHomePose(sim: CwSim, i: number) {
  const fan = cwFanPose(sim, i);
  const stack = cwStackPose(i);
  const t = Math.max(0, Math.min(1, sim.open));
  return {
    x: stack.x + (fan.x - stack.x) * t,
    y: stack.y + (fan.y - stack.y) * t,
    rot: stack.rot + (fan.rot - stack.rot) * t,
  };
}

/** Point inside a rotated card? */
export function cwHitCard(card: CwCard, x: number, y: number, pad = 0) {
  const dx = x - card.x;
  const dy = y - card.y;
  const c = Math.cos(-card.rot);
  const s = Math.sin(-card.rot);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  const w = (CW_CARD_W * (1 + 0.1 * card.lift)) / 2 + pad;
  const h = (CW_CARD_H * (1 + 0.1 * card.lift)) / 2 + pad;
  return Math.abs(lx) <= w && Math.abs(ly) <= h;
}

/** Card under the point. Cards in a fan overlap, so the nearest centre wins. */
export function cwPick(sim: CwSim, x: number, y: number) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < sim.cards.length; i++) {
    const card = sim.cards[i];
    if (!cwHitCard(card, x, y, 4)) continue;
    const d = Math.hypot(card.x - x, card.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function cwGrab(sim: CwSim, x: number, y: number) {
  const i = cwPick(sim, x, y);
  if (i < 0) return -1;
  const card = sim.cards[i];
  card.grab = { dx: card.x - x, dy: card.y - y };
  sim.grabbed = i;
  sim.selected = i;
  return i;
}

/** The drag drives the pose, the lift and the turn together. */
export function cwDrag(sim: CwSim, x: number, y: number) {
  const card = sim.cards[sim.grabbed];
  if (!card || !card.grab) return;
  const home = cwHomePose(sim, sim.grabbed);
  const px = x + card.grab.dx;
  const py = y + card.grab.dy;
  card.x = px;
  card.y = py;
  card.vx = 0;
  card.vy = 0;
  const away = Math.hypot(px - home.x, py - home.y);
  card.lift = Math.max(0, Math.min(1, away / 70));
  card.turn = Math.max(0, Math.min(1, (away - CW_TURN_START) / (CW_TURN_END - CW_TURN_START)));
  card.rot = home.rot * (1 - card.lift * 0.6);
}

export function cwRelease(sim: CwSim) {
  const card = sim.cards[sim.grabbed];
  if (card) card.grab = null;
  sim.grabbed = -1;
}

function spring(value: number, vel: number, target: number, dt: number) {
  const a = (target - value) * STIFF - vel * DAMP;
  const v = vel + a * dt;
  return [value + v * dt, v] as const;
}

export function cwStep(sim: CwSim, dt: number) {
  const h = Math.min(dt, 1 / 60);
  const steps = Math.max(1, Math.ceil(h / (1 / 240)));
  const sub = h / steps;
  for (let s = 0; s < steps; s++) {
    const [open, openV] = spring(sim.open, sim.openV, sim.openTarget, sub);
    sim.open = Math.max(0, Math.min(1, open));
    sim.openV = openV;
    for (let i = 0; i < sim.cards.length; i++) {
      const card = sim.cards[i];
      if (i === sim.grabbed && card.grab) {
        card.vlift = 0;
        card.vturn = 0;
        continue;
      }
      const home = cwHomePose(sim, i);
      const [x, vx] = spring(card.x, card.vx, home.x, sub);
      const [y, vy] = spring(card.y, card.vy, home.y, sub);
      const [rot, vrot] = spring(card.rot, card.vrot, home.rot, sub);
      const [lift, vlift] = spring(card.lift, card.vlift, 0, sub);
      const [turn, vturn] = spring(card.turn, card.vturn, 0, sub);
      card.x = x;
      card.y = y;
      card.rot = rot;
      card.vx = vx;
      card.vy = vy;
      card.vrot = vrot;
      card.lift = Math.max(0, Math.min(1, lift));
      card.vlift = vlift;
      card.turn = Math.max(0, Math.min(1, turn));
      card.vturn = vturn;
    }
    sim.t += sub;
  }
}

export function cwRun(sim: CwSim, seconds: number) {
  const steps = Math.max(1, Math.round(seconds / (1 / 240)));
  for (let i = 0; i < steps; i++) cwStep(sim, 1 / 240);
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

function dashLine(x0: number, y0: number, x1: number, y1: number, dash: number, gap: number, w: number, color: string, alpha: number): CwMark[] {
  const marks: CwMark[] = [];
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return marks;
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  for (let d = 0; d + dash <= len; d += dash + gap) {
    const ax = x0 + ux * d;
    const ay = y0 + uy * d;
    const bx = x0 + ux * (d + dash);
    const by = y0 + uy * (d + dash);
    marks.push({ k: "path", d: `M${ax.toFixed(1)},${ay.toFixed(1)} L${bx.toFixed(1)},${by.toFixed(1)}`, stroke: color, sw: w, alpha });
  }
  return marks;
}

function faceMarks(card: CwCard): CwMark[] {
  const f = card.face;
  const hw = CW_CARD_W / 2;
  const hh = CW_CARD_H / 2;
  const m: CwMark[] = [];
  m.push({ k: "rect", x: -hw + 1, y: -hh + 7, w: CW_CARD_W, h: CW_CARD_H, r: 11, fill: "#2b2118", alpha: 0.18 + 0.08 * card.lift });
  m.push({ k: "rect", x: -hw, y: -hh, w: CW_CARD_W, h: CW_CARD_H, r: 11, fill: { x0: 0, y0: -hh, x1: 0, y1: hh, stops: [[0, f.top], [1, f.bottom]] } });
  m.push({ k: "rect", x: -hw + 1.5, y: -hh + 1.5, w: CW_CARD_W - 3, h: CW_CARD_H - 3, r: 10, stroke: f.ink, sw: 1, alpha: 0.15 });
  m.push({ k: "rect", x: -hw + 13, y: -hh + 11, w: 26, h: 19, r: 4, fill: { x0: -hw + 13, y0: -hh + 11, x1: -hw + 39, y1: -hh + 30, stops: [[0, f.chip], [1, "#9a7838"]] } });
  m.push({ k: "path", d: `M${-hw + 13},${-hh + 20} L${-hw + 39},${-hh + 20}`, stroke: "#6f5326", sw: 1, alpha: 0.55 });
  m.push({ k: "path", d: `M${-hw + 26},${-hh + 11} L${-hw + 26},${-hh + 30}`, stroke: "#6f5326", sw: 1, alpha: 0.55 });
  for (const rr of [6, 10, 14]) {
    m.push({ k: "path", d: `M${-hw + 50},${-hh + 20 - rr} Q${-hw + 50 + rr * 0.9},${-hh + 20} ${-hw + 50},${-hh + 20 + rr}`, stroke: f.ink, sw: 1.3, alpha: 0.45 });
  }
  m.push({ k: "circ", x: hw - 36, y: -hh + 21, r: 11, fill: f.mark, alpha: 0.8 });
  m.push({ k: "circ", x: hw - 23, y: -hh + 21, r: 11, fill: f.mark, alpha: 0.4 });
  for (let g = 0; g < 4; g++) {
    for (let d = 0; d < 4; d++) {
      m.push({ k: "rect", x: -hw + 15 + g * 31 + d * 6.5, y: 12, w: 4.6, h: 9, r: 2, fill: f.ink, alpha: g === 3 ? 0.92 : 0.4 });
    }
  }
  m.push({ k: "rect", x: -hw + 15, y: 30, w: 44, h: 5, r: 2.5, fill: f.name, alpha: 0.7 });
  m.push({ k: "rect", x: hw - 58, y: 30, w: 22, h: 5, r: 2.5, fill: f.name, alpha: 0.5 });
  return m;
}

function backMarks(card: CwCard): CwMark[] {
  const f = card.face;
  const hw = CW_CARD_W / 2;
  const hh = CW_CARD_H / 2;
  const m: CwMark[] = [];
  m.push({ k: "rect", x: -hw + 1, y: -hh + 7, w: CW_CARD_W, h: CW_CARD_H, r: 11, fill: "#2b2118", alpha: 0.18 + 0.08 * card.lift });
  m.push({ k: "rect", x: -hw, y: -hh, w: CW_CARD_W, h: CW_CARD_H, r: 11, fill: { x0: 0, y0: -hh, x1: 0, y1: hh, stops: [[0, "#514738"], [1, "#2d2822"]] } });
  m.push({ k: "rect", x: -hw, y: -hh + 11, w: CW_CARD_W, h: 21, r: 0, fill: "#15120e", alpha: 0.94 });
  m.push({ k: "rect", x: -hw + 13, y: 6, w: CW_CARD_W - 26, h: 21, r: 3, fill: "#e9e3d7", alpha: 0.92 });
  m.push({ k: "rect", x: -hw + 19, y: 12, w: 38, h: 9, r: 2, fill: "#3b352d", alpha: 0.45 });
  for (let d = 0; d < 4; d++) m.push({ k: "rect", x: hw - 58 + d * 11, y: 12, w: 7, h: 9, r: 1.5, fill: f.ink, alpha: 0.75 });
  for (let i = 0; i < 3; i++) m.push({ k: "rect", x: -hw + 13, y: 40 + i * 7, w: CW_CARD_W - 26 - i * 42, h: 3, r: 1.5, fill: f.ink, alpha: 0.16 });
  return m;
}

export type CwScene = { marks: CwMark[]; open: number; order: number[] };

function cardMarks(card: CwCard): CwMark[] {
  const scale = 1 + 0.1 * card.lift;
  const sx = Math.max(0.03, Math.abs(Math.cos(Math.PI * card.turn))) * scale;
  const xf: CwXform = { rot: card.rot, sx, ox: card.x, oy: card.y };
  const body = card.turn > 0.5 ? backMarks(card) : faceMarks(card);
  const out: CwMark[] = [];
  for (const m of body) out.push({ ...m, xf });
  if (card.turn > 0.06 && card.turn < 0.94 && sx < 0.34) {
    out.push({ k: "rect", x: -2, y: -CW_CARD_H / 2, w: 4, h: CW_CARD_H, r: 2, fill: "#141210", alpha: 0.5, xf });
  }
  return out;
}

export function cwScene(sim: CwSim): CwScene {
  const marks: CwMark[] = [];
  marks.push({
    k: "rect",
    x: 0,
    y: 0,
    w: CW_W,
    h: CW_H,
    r: 0,
    fill: { x0: 0, y0: 0, x1: 0, y1: CW_H, stops: [[0, "#f9f6ef"], [0.62, "#f2ede0"], [1, "#e9e2d1"]] },
  });
  marks.push({
    k: "path",
    d: roundRectPath(64, CW_POCKET.y + 88, 192, 26, 13),
    fill: { radial: true, x0: 160, y0: CW_POCKET.y + 100, radius: 108, stops: [[0, "rgba(88,68,44,0.30)"], [0.6, "rgba(88,68,44,0.10)"], [1, "rgba(88,68,44,0)"]] },
  });

  const order: number[] = [];
  for (let i = sim.cards.length - 1; i >= 0; i--) if (i !== sim.grabbed) order.push(i);
  if (sim.grabbed >= 0) order.push(sim.grabbed);

  for (const i of order) {
    const card = sim.cards[i];
    for (const m of cardMarks(card)) marks.push(m);
    if (i === sim.grabbed) {
      const scale = 1 + 0.1 * card.lift;
      const sx = Math.max(0.03, Math.abs(Math.cos(Math.PI * card.turn))) * scale;
      marks.push({
        k: "rect",
        x: -CW_CARD_W / 2 - 4,
        y: -CW_CARD_H / 2 - 4,
        w: CW_CARD_W + 8,
        h: CW_CARD_H + 8,
        r: 14,
        stroke: "#7d8f68",
        sw: 1.6,
        alpha: 0.45,
        xf: { rot: card.rot, sx, ox: card.x, oy: card.y },
      });
    }
  }

  const p = CW_POCKET;
  marks.push({
    k: "rect",
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
    r: 26,
    fill: { x0: p.x, y0: p.y, x1: p.x, y1: p.y + p.h, stops: [[0, "#cfa171"], [0.4, "#b4824f"], [1, "#8b6039"]] },
  });
  marks.push({ k: "path", d: `M${p.x + 12},${p.y + 5} L${p.x + p.w - 12},${p.y + 5}`, stroke: "#f4d8b2", sw: 2.2, alpha: 0.5 });
  marks.push({ k: "path", d: roundRectPath(p.x + 6, p.y + 6, p.w - 12, p.h - 12, 21), stroke: "#5c3d21", sw: 1, alpha: 0.3 });
  const stitches = [
    ...dashLine(p.x + 14, p.y + 15, p.x + p.w - 14, p.y + 15, 4, 5, 1.2, "#f7e6cc", 0.55),
    ...dashLine(p.x + 14, p.y + 15, p.x + 14, p.y + p.h - 14, 4, 5, 1.2, "#f7e6cc", 0.55),
    ...dashLine(p.x + p.w - 14, p.y + 15, p.x + p.w - 14, p.y + p.h - 14, 4, 5, 1.2, "#f7e6cc", 0.55),
    ...dashLine(p.x + 14, p.y + p.h - 14, p.x + p.w - 14, p.y + p.h - 14, 4, 5, 1.2, "#f7e6cc", 0.4),
  ];
  for (const m of stitches) marks.push(m);
  marks.push({ k: "path", d: `M${160 - 22},${p.y + 2} Q160,${p.y + 15} ${160 + 22},${p.y + 2}`, stroke: "#7a5330", sw: 2, alpha: 0.3 });

  return { marks, open: sim.open, order };
}
