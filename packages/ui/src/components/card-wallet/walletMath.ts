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
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string | CwGrad; stroke?: string; sw?: number; alpha?: number; blur?: number; xf?: CwXform }
  | { k: "circ"; x: number; y: number; r: number; fill?: string | CwGrad; stroke?: string; sw?: number; alpha?: number; blur?: number; xf?: CwXform }
  | { k: "path"; d: string; fill?: string | CwGrad; stroke?: string; sw?: number; alpha?: number; blur?: number; xf?: CwXform };

export const CW_FACES: CwFace[] = [
  { top: "#3b4756", bottom: "#1d242e", ink: "#e8edf3", chip: "#d8b876", mark: "#e8edf3", name: "#b9c4d2" },
  { top: "#b8805a", bottom: "#8a5a3a", ink: "#fdf3e7", chip: "#efd8a8", mark: "#fdf3e7", name: "#f0dcc6" },
  { top: "#5f6f5a", bottom: "#3b4638", ink: "#eef2e6", chip: "#dcc78c", mark: "#eef2e6", name: "#c8d3bd" },
  { top: "#8c5f68", bottom: "#5d3b44", ink: "#fbebef", chip: "#e6cf9d", mark: "#fbebef", name: "#e8ccd4" },
  { top: "#4a5568", bottom: "#2b3340", ink: "#eaeef4", chip: "#d3bd88", mark: "#eaeef4", name: "#bcc6d4" },
];

export const CW_LABELS = ["slate", "sand", "moss", "plum", "ink"];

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

/** Card under the point. The scene draws cards back to front, so card 0 is on
 *  top of the fan and of the closed stack; the topmost card you can see wins. */
export function cwPick(sim: CwSim, x: number, y: number) {
  for (let i = 0; i < sim.cards.length; i++) {
    if (cwHitCard(sim.cards[i], x, y)) return i;
  }
  return -1;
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

// Drawing dimensions only. Leave the original card hit box and poses unchanged.
const ART_W = CW_CARD_W;
const ART_H = ART_W * 53.98 / 85.60; // ISO ID-1
const HW = ART_W / 2;
const HH = ART_H / 2;
const R = 6;

function linear(x0: number, y0: number, x1: number, y1: number, stops: CwGrad['stops']): CwGrad {
  return { x0, y0, x1, y1, stops };
}

function radial(x0: number, y0: number, radius: number, stops: CwGrad['stops']): CwGrad {
  return { radial: true, x0, y0, radius, stops };
}

function rect(x: number, y: number, w: number, h: number, r: number, fill: string | CwGrad, alpha = 1): CwMark {
  return { k: 'rect', x, y, w, h, r, fill, alpha };
}

function solid(d: string, fill: string | CwGrad, alpha = 1): CwMark {
  return { k: 'path', d, fill, alpha };
}

function line(d: string, stroke: string | CwGrad, sw: number, alpha = 1): CwMark {
  // Both renderers use the fill shader as the ink when a stroke is present.
  return typeof stroke === 'string' ? { k: 'path', d, stroke, sw, alpha }
    : { k: 'path', d, fill: stroke, stroke: '#000', sw, alpha };
}

const q = (n: number) => Math.round(n * 100) / 100;
const CLEAR = 'rgba(255,255,255,0)';

// Original single-stroke vector lettering, so both renderers use the same art
// without a platform font, image or network request. Coordinates are in a 4×6 box.
const GLYPHS: Record<string, number[][]> = {
  '0': [[1,0,3,0,4,1,4,5,3,6,1,6,0,5,0,1,1,0]], '1': [[1,1,2,0,2,6],[0,6,4,6]],
  '2': [[0,1,1,0,3,0,4,1,4,2,0,6,4,6]], '3': [[0,0,4,0,3,2.7,4,3.6,4,5,3,6,0,6]],
  '4': [[3,0,0,4,4,4],[3.5,0,3.5,6]], '5': [[4,0,0,0,0,2.8,3,2.8,4,3.8,4,5,3,6,0,6]],
  '6': [[3.8,0,1.4,.4,0,2.8,0,5,1,6,3,6,4,5,4,3.8,3,2.8,0,2.8]],
  '7': [[0,0,4,0,4,1,1,6]], '8': [[1,0,3,0,4,1,4,2,3,3,1,3,0,2,0,1,1,0],[1,3,0,4,0,5,1,6,3,6,4,5,4,4,3,3]],
  '9': [[4,3.2,1,3.2,0,2.2,0,1,1,0,3,0,4,1,4,3.4,2.6,5.6,.2,6]],
  A: [[0,6,2,0,4,6],[.7,4,3.3,4]], C: [[4,.6,3,0,1,0,0,1,0,5,1,6,3,6,4,5.4]],
  D: [[0,0,2.7,0,4,1.4,4,4.6,2.7,6,0,6,0,0]], E: [[4,0,0,0,0,6,4,6],[0,3,3,3]],
  F: [[4,0,0,0,0,6],[0,3,3,3]], G: [[4,1,3,0,1,0,0,1,0,5,1,6,4,6,4,3.4,2.4,3.4]],
  H: [[0,0,0,6],[4,0,4,6],[0,3,4,3]], I: [[0,0,4,0],[2,0,2,6],[0,6,4,6]],
  L: [[0,0,0,6,4,6]], M: [[0,6,0,0,2,3.4,4,0,4,6]], N: [[0,6,0,0,4,6,4,0]],
  O: [[1,0,3,0,4,1,4,5,3,6,1,6,0,5,0,1,1,0]], P: [[0,6,0,0,3,0,4,1,4,2,3,3,0,3]],
  R: [[0,6,0,0,3,0,4,1,4,2,3,3,0,3],[2,3,4,6]], S: [[4,.6,3,0,1,0,0,1,0,2,1,3,3,3,4,4,4,5,3,6,1,6,0,5.4]],
  T: [[0,0,4,0],[2,0,2,6]], U: [[0,0,0,5,1,6,3,6,4,5,4,0]], V: [[0,0,2,6,4,0]],
  W: [[0,0,.6,6,2,3,3.4,6,4,0]], Y: [[0,0,2,3,4,0],[2,3,2,6]], '/': [[0,6,4,0]],
};

function lettering(text: string, x: number, y: number, scale: number, tracking = 1.9) {
  let d = '';
  for (const char of text) {
    for (const points of GLYPHS[char] ?? []) {
      for (let j = 0; j < points.length; j += 2) {
        d += `${j ? 'L' : 'M'}${q(x + points[j] * scale)},${q(y + points[j + 1] * scale)}`;
      }
    }
    x += (4 + tracking) * scale;
  }
  return d;
}

function embossed(text: string, x: number, y: number, scale: number, ink: string, weight: number): CwMark[] {
  return [
    line(lettering(text, x, y + .74, scale), '#17140f', weight + .36, .66),
    line(lettering(text, x, y - .21, scale), '#fff5e6', weight + .05, .52),
    line(lettering(text, x, y, scale), ink, weight),
  ];
}

// Edge stock, rolled laminate and two broad reflections. Card artwork is built
// once per palette; only pose, lift shadow and reflection gain change per frame.
function plastic(top: string, bottom: string): CwMark[] {
  return [
    rect(-HW, -HH + 1.15, ART_W, ART_H, R, '#292628'),
    rect(-HW + .55, -HH + .9, ART_W - 1.1, ART_H, R, '#9d9588', .66),
    rect(-HW, -HH, ART_W, ART_H, R, linear(-32, -HH, 34, HH, [[0, top], [.53, top], [1, bottom]])),
    rect(-HW, -HH, ART_W, ART_H, R, radial(39, -44, 115, [[0, 'rgba(255,249,237,.16)'], [.65, 'rgba(255,249,237,.035)'], [1, CLEAR]])),
  ];
}

const cardEdge = line(roundRectPath(-HW + .48, -HH + .48, ART_W - .96, ART_H - .96, R - .48),
  linear(-37, -HH, 22, HH, [[0, 'rgba(255,252,242,.76)'], [.30, 'rgba(255,248,225,.20)'], [.73, 'rgba(18,16,18,.33)'], [1, 'rgba(255,243,225,.25)']]), .79);
const cardGloss = rect(-HW + 1, -HH + 1, ART_W - 2, ART_H - 2, R - 1,
  linear(-36, -HH, 51, 39, [[0, CLEAR], [.27, CLEAR], [.46, 'rgba(255,250,239,.104)'], [.55, 'rgba(255,250,239,.042)'], [.75, CLEAR], [1, CLEAR]]));

function chip(f: CwFace): CwMark[] {
  const metal = linear(-69,-33,-44,-10, [[0,'#715c36'],[.11,'#e8cf94'],[.23,'#9c7742'],[.43,f.chip],[.55,'#f9e8bb'],[.64,'#a9874d'],[.87,'#d8bd83'],[1,'#816336']]);
  const etch = 'M-68,-27H-62L-59,-24H-53L-50,-27H-44 M-68,-22H-59 M-53,-22H-44 M-68,-17H-62L-59,-20 M-53,-20L-50,-17H-44 M-59,-33V-12 M-53,-33V-12 M-59,-20H-53';
  let brushed = '';
  for (let i = 0; i < 23; i++) brushed += `M-67,${q(-32 + i * .84)}h22`;
  return [rect(-69.5,-34.4,26,23.2,4,'#1e1813',.78),rect(-69,-34,25,21.8,3.5,metal),
    line(brushed,'#fff2c8',.17,.27),line(etch,'#59472d',.66,.93),
    line('M-67,-32.5H-46 M-68,-31.6V-28','#fff5d0',.49,.85),
    line('M-65,-12.9H-47','#634b27',.5,.82)];
}

function foil(cardTurn: number): CwMark[] {
  const angle = Math.PI * cardTurn;
  const hue = Math.round(186 + 130 * Math.sin(angle));
  const base = linear(45, 14, 70, 36, [[0,'#bbb9b2'],[.19,`hsl(${hue}, 34%, 72%)`],[.39,'#dedbbd'],[.50,'#f5e2d6'],[.63,'#8d9f9c'],[.82,`hsl(${hue - 35}, 27%, 69%)`],[1,'#e6e2cb']]);
  let ribs = '';
  for (let i = 0; i < 13; i++) ribs += `M${q(47 + 1.45 * i)},34l4,-12`;
  return [rect(44.5,20.6,24,15.8,2,'#252321',.65),rect(45,20.5,23,15,1.65,base),
    line(ribs,'#f4f2df',.31,.55),
    line('M50,28l6,-5 7,5 -7,5Z M53,28l3,-2.5 3.5,2.5 -3.5,2.5Z','#565d63',.55,.66),
    line('M47,21h19','#fff7ea',.42,.78)];
}

const CARD_BRANDS = ['SLATE', 'SAND', 'MOSS', 'PLUM', 'INK'];
const CARD_SUFFIXES = ['4826','2418','7180','6209','1985'];
const faceArt = CW_FACES.map((f, i) => {
  const contactless = [2.3,4.3,6.3].map(r => `M-35,${q(-23-r)}Q${q(-35+r*1.35)},-23 -35,${q(-23+r)}`).join('');
  return [
    ...plastic(f.top, f.bottom),
    line('M15,-36l4,-5 5,5 -5,5Z M18,-36l1,-1.4 2,1.4 -2,1.5Z', f.ink, .61, .8),
    line(lettering(CARD_BRANDS[i], 28, -39, .85), f.ink, .67, .92),
    line(lettering('NATIVELET', 28, -28.5, .44), f.ink, .43, .65),
    ...chip(f), line(contactless, f.ink, .81, .77),
    ...embossed(`0000 0000 0000 ${CARD_SUFFIXES[i]}`, -65, 1, 1.11, f.name, .89),
    line(lettering('VALID THRU', -66, 16.4, .44), f.ink, .42, .65),
    ...embossed('05/31', -66, 22.8, .73, f.name, .64),
    ...embossed('DEMO CARD', -66, 35.7, .74, f.name, .66),
  ] satisfies CwMark[];
});

const backArt = CW_FACES.map(f => {
  let stripe = '', guilloche = '', micro = '';
  for (let i = 0; i < 19; i++) stripe += `M${-HW + 1},${q(-32.4 + i * 1.21)}h${ART_W - 2}`;
  for (let i = 0; i < 18; i++) guilloche += `M${-65 + 5 * i},15l11,-13`;
  for (let i = 0; i < 3; i++) micro += lettering('NATIVELET NATIVELET NATIVELET NATIVELET', -66, 33 + 3.5 * i, .29);
  return [
    ...plastic(f.bottom, f.top),
    line(lettering('NATIVELET', -67, -43.3, .49), f.ink, .44, .83),
    rect(-HW, -34.5, ART_W, 25.5, 0, linear(0,-34.5,0,-9, [[0,'#141316'],[.16,'#343037'],[.43,'#232025'],[.65,'#19171b'],[1,'#2e292d']])),
    line(stripe, '#c4ac9c', .22, .17),
    line('M-79,-34.1H79', '#0c0b0f', .52, .85),
    line('M-79,-9.5H79', '#eee1d2', .43, .34),
    line(lettering('SIGNATURE', -66, -4, .52), f.ink, .43, .74),
    rect(-67, 1, 103, 15.5, 1.3, linear(0,1,0,16.5, [[0,'#d5cfc1'],[.26,'#f1ebdf'],[1,'#c7c0b3']])),
    line(guilloche, '#92787b', .35, .28),
    line('M-60,11q5,-5 11,-6t0,3q-6,5 -9,5t-1,-2q3,-3 8,-1t9,-2l-2,3q6,-3 11,-2t8,-1l-3,3q5,-1 11,-2M-56,13q10,0 34,-1', '#444051', .69, .82),
    rect(40, 1, 26, 15.5, 1.3, '#e6ded0'),
    line(lettering('000', 45, 5.6, .86), '#363035', .76, .9),
    line(lettering('DEMO CARD', -66, 23.5, .60), f.ink, .53, .86),
    line(micro, f.ink, .28, .36),
  ] satisfies CwMark[];
});

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// A shallow dip at the pocket mouth and a fuller bottom make this read as a
// folded panel, not a flat rectangle bounded by a uniform outline.
const PANEL = 'M73,285C101,281 132,284 151,287Q160,289 169,287C194,283 225,282 247,286C261,288 267,295 268,309L268,366C268,382 260,393 245,393H75C60,393 52,382 52,366V307C52,295 60,287 73,285Z';
const RIM = 'M63,300Q72,290 92,291C114,290 140,293 153,296Q160,297 167,296C188,292 212,290 234,292Q255,292 261,305';
const SEAM = 'M65,308Q65,296 79,297C103,296 128,298 150,301Q160,303 170,301C193,298 217,297 241,298Q255,299 256,309V363Q256,380 242,381H78Q64,380 64,365Z';

function leatherGrain(): CwMark[] {
  // Repeatable relief in three scales: faint mottling, irregular lobes with
  // a light-facing lip, and tiny pores. Group them into paths once up front.
  const rng = seeded(0x4c544852);
  const inside = (x: number, y: number, pad: number) => {
    if (x < 55 + pad || x > 265 - pad || y < 289 + pad || y > 391 - pad) return false;
    if (y < 291 + pad && x > 115 && x < 200) return false;
    if (x < 72 || x > 248) return y > 301 + pad && y < 376 - pad;
    return y < 387 - pad;
  };
  const haze: CwMark[] = [];
  for (let i = 0; i < 86; i++) {
    const x = 51 + rng()*220, y = 281 + rng()*111, r = 3.6 + rng()*8.5;
    if (!inside(x,y,r)) continue;
    haze.push({ k:'circ', x, y, r, fill: radial(x,y,r,[[0, i % 2 ? '#f4bd88' : '#54291a'],[1, i % 2 ? 'rgba(244,189,136,0)' : 'rgba(84,41,26,0)']]), alpha: .10 });
  }
  let dips = '', ridges = '', pores = '';
  for (let y = 289; y < 391; y += 3.05) for (let x = 53; x < 268; x += 3.45) {
    const ax = x + rng()*4.6, ay = y + rng()*4.2, length = .55 + rng()*2.6;
    const angle = (rng() - .5)*3.6, dx = Math.cos(angle)*length, dy = Math.sin(angle)*length;
    if (!inside(ax,ay,3) || !inside(ax+dx,ay+dy,2)) continue;
    const bulge = (rng() - .45)*1.6;
    dips += `M${q(ax)},${q(ay)}q${q(dx*.34)},${q(-bulge)} ${q(dx)},${q(dy)}`;
    if (rng() > .20) ridges += `M${q(ax+.10)},${q(ay+.61)}q${q(dx*.34)},${q(-bulge*.8)} ${q(dx*.84)},${q(dy)}`;
    if (rng() > .61) pores += `M${q(ax + dx*.55)},${q(ay+.98)}h${q(.18 + rng()*.70)}`;
  }
  return [...haze,line(dips,'#4b2718',.42,.31),line(ridges,'#ffe0ac',.32,.31),line(pores,'#3b2013',.41,.32)];
}

function stitchwork(): CwMark[] {
  const samples: [number,number][] = [];
  const straight = (x: number, y: number, a: number, b: number) => {
    const n = Math.ceil(Math.hypot(a-x,b-y)*2);
    for (let i=1; i<=n; i++) samples.push([x+(a-x)*i/n,y+(b-y)*i/n]);
  };
  const curve = (x: number,y: number,b: number,c: number,d: number,e: number) => {
    for (let j=1; j<=32; j++) {
      const t=j/32, u=1-t;
      samples.push([u*u*x+2*u*t*b+t*t*d,u*u*y+2*u*t*c+t*t*e]);
    }
  };
  // Running stitches on a single rounded seam, spaced by distance even at corners.
  samples.push([71,305]);
  curve(71,305,73,301,82,302); curve(82,302,117,300,151,306);
  curve(151,306,160,308,169,306); curve(169,306,211,299,240,303);
  curve(240,303,251,303,251,313); straight(251,313,251,362);
  curve(251,362,251,376,239,376); straight(239,376,81,376);
  curve(81,376,69,376,69,364); straight(69,364,69,314); curve(69,314,69,309,71,305);
  const rng = seeded(92476);
  let holes='', thread='', shadow='', light='', travel=0, next=2.2;
  for (let i=1; i<samples.length; i++) {
    const [x,y]=samples[i-1], [a,b]=samples[i];
    const seg=Math.hypot(a-x,b-y);
    if (travel+seg>=next && seg>0) {
      const t=(next-travel)/seg, dx=(a-x)/seg, dy=(b-y)/seg;
      const sx=x+t*(a-x), sy=y+t*(b-y), len=2.5+rng()*.66;
      const ex=sx+dx*len-dy*.62, ey=sy+dy*len+dx*.62;
      const str=(off:number) => `M${q(sx)},${q(sy+off)}Q${q((sx+ex)/2+.11)},${q((sy+ey)/2+off-.18)} ${q(ex)},${q(ey+off)}`;
      holes+=`M${q(sx-.17)},${q(sy+.24)}h.34M${q(ex-.17)},${q(ey+.24)}h.34`;
      shadow+=str(.55); thread+=str(0); light+=str(-.22);
      next+=4.45+rng()*.58;
    }
    travel+=seg;
  }
  return [line(holes,'#432416',1.59,.75),line(shadow,'#4d2e1c',1.32,.68),line(thread,'#d7aa75',1.05,.96),line(light,'#ffe1ac',.42,.83)];
}

const walletCast: CwMark[] = [
  { k:'circ', x:0, y:0, r:27, xf:{ox:166,oy:387,sx:4.48}, fill:radial(0,0,27,[[0,'rgba(62,38,21,.32)'],[.52,'rgba(62,38,21,.20)'],[.79,'rgba(62,38,21,.07)'],[1,'rgba(62,38,21,0)']]) },
  { k:'circ', x:0, y:0, r:12, xf:{ox:160,oy:393,sx:9.38}, fill:radial(0,0,12,[[0,'rgba(44,24,13,.44)'],[.62,'rgba(44,24,13,.15)'],[1,'rgba(44,24,13,0)']]) },
];

const walletLining: CwMark[] = [
  solid('M57,301Q55,288 64,282Q76,274 98,275L223,274Q250,274 260,283Q266,292 263,306Z',
    linear(74,274,88,306,[[0,'#805331'],[.42,'#492c1d'],[1,'#321e14']])),
  line('M58,298Q58,284 75,279Q86,276 101,277L225,276Q252,276 261,290','#dab07d',.92,.58),
];

const walletArt: CwMark[] = [
  rect(52.7,287.7,215.2,106.8,26,linear(72,296,128,395,[[0,'#613820'],[.52,'#704321'],[.95,'#4c2c19'],[1,'#2f1c12']])),
  solid(PANEL,linear(122,283,174,396,[[0,'#b6824e'],[.073,'#d6a26c'],[.21,'#bd8754'],[.56,'#ad7646'],[.80,'#966039'],[.94,'#955e39'],[1,'#6c4027']])),
  solid(PANEL, radial(106, 303, 134, [[0,'rgba(255,213,156,.39)'],[.43,'rgba(255,205,147,.12)'],[1,'rgba(255,205,147,0)']])),
  solid(PANEL, linear(53,310,268,335,[[0,'rgba(82,42,23,.43)'],[.10,'rgba(82,42,23,.07)'],[.65,'rgba(82,42,23,0)'],[.92,'rgba(62,30,17,.21)'],[1,'rgba(62,30,17,.52)']])),
  ...leatherGrain(),
  line(PANEL,linear(88,282,223,396,[[0,'#efc28a'],[.27,'#99643f'],[.68,'#62391f'],[1,'#d0915c']]),1.05,.77),
  line(RIM,'#58351e',2.9,.37),
  line('M65,293Q77,286 94,287C116,286 138,290 152,291Q160,293 168,291C189,287 219,285 239,287Q256,287 263,299', '#faD4a2',1.04,.61),
  line('M53,358Q52,387 74,391H245Q266,388 268,366','#3b2416',1.22,.84),
  line('M58,372Q62,388 78,389H244Q256,388 261,378','#e0a06d',.81,.61),
  line(SEAM,'#5e351f',.88,.50),
  ...stitchwork(),
  // A small, blind-debossed maker's mark, rather than a printed logo.
  line('M156,343l4,-5 4,5 -4,5Z M158.6,343l1.4,-1.8 1.4,1.8 -1.4,1.8Z', '#e0ac74', .83, .55),
  line('M156,342.4l4,-5 4,5 -4,5Z M158.6,342.4l1.4,-1.8 1.4,1.8 -1.4,1.8Z', '#5c3521', .78, .57),
  line(lettering('NATIVELET', 147.9,351.5,.48),'#e2ab76',.60,.51),
  line(lettering('NATIVELET', 147.9,351,.48),'#5d3420',.55,.59),
];

export type CwScene = { marks: CwMark[]; artFrom: number; open: number; order: number[] };

function cardMarks(card: CwCard): CwMark[] {
  const scale = 1 + .1 * card.lift;
  const sx = Math.max(.03, Math.abs(Math.cos(Math.PI * card.turn))) * scale;
  const xf: CwXform = { rot: card.rot, sx, ox: card.x, oy: card.y };
  const i = Math.max(0, CW_LABELS.indexOf(card.id));
  const back = card.turn > .5;
  const shadow = rect(-HW + .8 + card.lift*3, -HH + 1.5 + card.lift*5, ART_W, ART_H, R, '#2a1c16', .15 + card.lift*.07);
  const body = [
    card.lift > .08 ? { ...shadow, blur: .78 + card.lift*3.1 } : shadow,
    ...(back ? backArt[i] : faceArt[i]),
    ...(back ? [] : foil(card.turn)),
    { ...cardGloss, alpha: .64 + .36*Math.sin(Math.PI*card.turn) },
    cardEdge,
  ];
  const out: CwMark[] = body.map(m => ({ ...m, xf }));
  // A highlight on the exposed laminate edge, without changing the turn pose.
  if (card.turn > .06 && card.turn < .94 && sx < .34) {
    out.push({ ...line(`M-1,${q(-HH+R)}V${q(HH-R)}`, '#bfb6a4', 2.3, .54), xf });
  }
  return out;
}

export function cwScene(sim: CwSim): CwScene {
  const marks: CwMark[] = [
    rect(0,0,CW_W,CW_H,0,linear(54,5,240,CW_H,[[0,'#f9f6ef'],[.62,'#f2ede0'],[1,'#e9e2d1']])),
    ...walletCast, ...walletLining,
  ];
  const order: number[] = [];
  for (let i = sim.cards.length - 1; i >= 0; i--) if (i !== sim.grabbed) order.push(i);
  if (sim.grabbed >= 0) order.push(sim.grabbed);
  for (const i of order) marks.push(...cardMarks(sim.cards[i]));
  const artFrom = marks.length;
  marks.push(...walletArt);
  return { marks, artFrom, open: sim.open, order };
}
