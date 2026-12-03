// Detent Bottom Sheet: a sheet that snaps between collapsed, half and full.
// Drag it and it follows your finger one to one; let go gently and it settles
// into the nearest stop; fling it hard and it sails past the stops in between.
// The solver is plain TypeScript. It feeds the native Skia renderer and the web
// preview the same drawing list, so both look the same.
export const DS_W = 320;
export const DS_H = 440;
export const FULL_Y = 36;
export const HALF_Y = 232;
export const COLLAPSED_Y = 372;
export const DETENTS = [
  { name: 'full', y: FULL_Y },
  { name: 'half', y: HALF_Y },
  { name: 'collapsed', y: COLLAPSED_Y },
] as const;
export type DetentName = (typeof DETENTS)[number]['name'];
const STEP = 1 / 120;
const FLING = 520; // px/s: faster than this, a release is a fling and skips stops
const LOOKAHEAD = 0.22; // s of travel to project when picking the nearest stop

/** Everything the sheet lets you tune. All fields are optional and can change while it runs. */
export type SheetOptions = {
  /** Sheet surface colour, as hex. */
  sheet: string;
  /** Line and text colour on the sheet, as hex. */
  ink: string;
  /** Accent colour for the active stop dot and the title, as hex. */
  accent: string;
  /** Dim colour over the content behind the sheet, as hex. */
  backdrop: string;
  /** Spring stiffness, 0.6 to 1.8. High springiness snaps sooner and harder. */
  springiness: number;
  /** Dim the content behind the sheet as it rises. */
  dim: boolean;
  /** Draw the sample list inside the sheet. */
  rows: boolean;
};
export const SHEET_DEFAULTS: SheetOptions = {
  sheet: '#ffffff', ink: '#24313d', accent: '#2f7d5c', backdrop: '#10181f', springiness: 1, dim: true, rows: true,
};
export const SHEET_PRESETS: Record<string, Partial<SheetOptions>> = {
  light: {},
  dark: { sheet: '#1d2733', ink: '#e8eef4', accent: '#7fd0a8', backdrop: '#000000' },
  mint: { sheet: '#eefaf3', accent: '#1f7a4d' },
  rose: { sheet: '#fff1f2', accent: '#c2435a' },
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();
const clampOpt = (o: Partial<SheetOptions>): Partial<SheetOptions> => {
  const r: Partial<SheetOptions> = { ...o };
  const v = r.springiness;
  if (v !== undefined) r.springiness = typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0.6, 1.8) : SHEET_DEFAULTS.springiness;
  return r;
};

export type Sheet = {
  t: number; acc: number; o: SheetOptions;
  y: number; v: number; // top edge of the sheet and its velocity, px and px/s
  dragging: boolean; grabOffset: number;
  fingerY: number; fingerV: number;
  target: number; // index into DETENTS
  settled: boolean; snapped: boolean; // snapped: the settle event for this rest was sent
  events: string[];
};
export type DsGrad = { radial?: boolean; radius?: number; x0: number; y0: number; x1: number; y1: number; stops: [number, string][] };
export type DsMark = { path?: string; rect?: [number, number, number, number, number]; circ?: [number, number, number]; color?: string; grad?: DsGrad; alpha?: number; stroke?: number; cap?: 'round' | 'butt'; clip?: number[]; evenodd?: boolean };
export type DsScene = { marks: DsMark[]; clips: string[] };

export function createDs(seed = 0, options: Partial<SheetOptions> = {}): Sheet {
  void seed; // the sheet is deterministic; the seed keeps the factory shape shared with other components
  return {
    t: 0, acc: 0, o: { ...SHEET_DEFAULTS, ...clampOpt(options) },
    y: COLLAPSED_Y, v: 0,
    dragging: false, grabOffset: 0, fingerY: 0, fingerV: 0,
    target: 2, settled: true, snapped: true, events: [],
  };
}

/** Change any option while the sheet runs. Out-of-range values are clamped. */
export function dsSetOptions(s: Sheet, patch: Partial<SheetOptions>) {
  s.o = { ...s.o, ...clampOpt(patch) } as SheetOptions;
}

export function takeEvents(s: Sheet) { const e = s.events; s.events = []; return e; }

/** Current position, velocity, target and rest state of the sheet. */
export function dsState(s: Sheet) {
  const detent = DETENTS[s.target].name as DetentName;
  const progress = clamp((COLLAPSED_Y - s.y) / (COLLAPSED_Y - FULL_Y), 0, 1);
  return { y: s.y, v: s.v, detent, target: detent, dragging: s.dragging, progress, settled: s.settled };
}

const nearestDetent = (y: number) => {
  let best = 0, bd = Infinity;
  for (let i = 0; i < DETENTS.length; i++) {
    const d = Math.abs(DETENTS[i].y - y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
};

/** Press on the visible sheet to grab it. Returns what the press did. */
export function dsTouch(s: Sheet, x: number, y: number): 'grab' | 'miss' {
  if (x < 0 || x > DS_W || y < s.y - 6 || y > DS_H) { s.dragging = false; return 'miss'; }
  s.dragging = true;
  s.grabOffset = y - s.y;
  s.fingerY = y; s.fingerV = 0;
  s.v = 0; s.settled = false; s.snapped = false;
  return 'grab';
}

/** Drag the finger; the sheet follows one to one, with rubber banding past the ends. */
export function dsMove(s: Sheet, y: number) {
  if (!s.dragging) return;
  s.fingerV = 0.7 * s.fingerV + 0.3 * (y - s.fingerY) * 60;
  s.fingerY = y;
  const raw = y - s.grabOffset;
  if (raw < FULL_Y) s.y = FULL_Y + Math.max((raw - FULL_Y) * 0.28, -28);
  else if (raw > COLLAPSED_Y) s.y = COLLAPSED_Y + Math.min((raw - COLLAPSED_Y) * 0.28, 28);
  else s.y = raw;
  s.v = s.fingerV;
}

/** Let go. A gentle release settles at the nearest stop; a hard fling sails to the far stop. */
export function dsRelease(s: Sheet) {
  if (!s.dragging) return;
  s.dragging = false;
  const v = clamp(s.fingerV, -2600, 2600);
  s.v = v;
  if (v < -FLING) s.target = 0; // fling up: straight to full, past half
  else if (v > FLING) s.target = DETENTS.length - 1; // fling down: straight to collapsed
  else s.target = nearestDetent(s.y + v * LOOKAHEAD);
}

/** Snap to a stop by name, from a button or an accessibility action. */
export function dsSnapTo(s: Sheet, name: DetentName) {
  const i = DETENTS.findIndex(d => d.name === name);
  if (i < 0) return;
  s.dragging = false;
  s.target = i;
  s.settled = false; s.snapped = false;
}

/** Advance through the stops: collapsed to half to full and back down. */
export function dsCycle(s: Sheet) {
  dsSnapTo(s, DETENTS[(s.target + 1) % DETENTS.length].name);
}

function substep(s: Sheet, dt: number) {
  if (s.dragging) return;
  const ty = DETENTS[s.target].y;
  const k = 180 * s.o.springiness, c = 25 * Math.sqrt(s.o.springiness);
  s.v += (-k * (s.y - ty) - c * s.v) * dt;
  s.y += s.v * dt;
  if (Math.abs(s.y - ty) < 0.4 && Math.abs(s.v) < 6) {
    s.y = ty; s.v = 0; s.settled = true;
    if (!s.snapped) { s.snapped = true; s.events.push('snap', `snap:${DETENTS[s.target].name}`); }
  }
}

export function stepDs(s: Sheet, dt: number, reduced = false) {
  s.acc += Math.min(0.05, dt) * (reduced ? 0.55 : 1);
  while (s.acc >= STEP) { s.acc -= STEP; substep(s, STEP); s.t += STEP; }
}

/** Mix two #rrggbb colours; falls back to the first if either is not 6-digit hex. */
const mix = (a: string, b: string, t: number) => {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const na = parseInt(pa[1], 16), nb = parseInt(pb[1], 16);
  const ch = (sh: number) => Math.round(((na >> sh & 255) * (1 - t) + (nb >> sh & 255) * t));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

/** Rounded-top rectangle from the sheet's top edge to the bottom of the frame. */
export function sheetPath(y: number, radius = 18): string {
  const r = Math.min(radius, Math.max(0, DS_H - y) / 2);
  return `M0 ${f2(DS_H)}L0 ${f2(y + r)}Q0 ${f2(y)} ${f2(r)} ${f2(y)}L${f2(DS_W - r)} ${f2(y)}Q${f2(DS_W)} ${f2(y)} ${f2(DS_W)} ${f2(y + r)}L${f2(DS_W)} ${f2(DS_H)}Z`;
}

export function dsScene(s: Sheet): DsScene {
  const marks: DsMark[] = [];
  const o = s.o;
  const y = s.y;
  const progress = clamp((COLLAPSED_Y - y) / (COLLAPSED_Y - FULL_Y), 0, 1);
  // The app behind the sheet: a header and two cards on a quiet background.
  marks.push({ rect: [0, 0, DS_W, DS_H, 0], grad: { x0: 0, y0: 0, x1: 0, y1: DS_H, stops: [[0, '#e8eef4'], [1, '#d7e0e9']] } });
  marks.push({ rect: [20, 22, 88, 13, 6.5], color: '#9fb0bf' });
  marks.push({ rect: [20, 52, 150, 18, 7], color: '#7d90a2' });
  marks.push({ rect: [20, 88, DS_W - 40, 96, 16], color: '#f5f8fb' });
  marks.push({ rect: [36, 106, 110, 12, 6], color: '#b9c6d2' });
  marks.push({ rect: [36, 128, 168, 9, 4.5], color: '#ccd6df' });
  marks.push({ rect: [36, 146, 132, 9, 4.5], color: '#ccd6df' });
  marks.push({ rect: [20, 200, DS_W - 40, 96, 16], color: '#f5f8fb' });
  marks.push({ rect: [36, 218, 96, 12, 6], color: '#b9c6d2' });
  marks.push({ rect: [36, 240, 152, 9, 4.5], color: '#ccd6df' });
  // Dim over the app, deepening as the sheet rises.
  if (o.dim) marks.push({ rect: [0, 0, DS_W, DS_H, 0], color: o.backdrop, alpha: 0.34 * progress });
  // Soft shadow cast above the sheet.
  marks.push({ rect: [0, y - 16, DS_W, 16, 0], grad: { x0: 0, y0: y - 16, x1: 0, y1: y, stops: [[0, '#00000000'], [1, '#0000002e']] } });
  // The sheet itself.
  const sheet = sheetPath(y);
  marks.push({ path: sheet, color: o.sheet });
  marks.push({ path: sheet, stroke: 1, color: mix(o.ink, o.sheet, 0.82), alpha: 0.7 });
  // Grabber handle.
  marks.push({ rect: [DS_W / 2 - 18, y + 8, 36, 5, 2.5], color: o.ink, alpha: 0.22 });
  // Sheet content, fading in as the sheet rises, clipped to the sheet.
  const contentAlpha = clamp((progress - 0.12) * 1.6, 0, 1);
  if (contentAlpha > 0.01) {
    marks.push({ rect: [24, y + 30, 128, 15, 7.5], color: o.accent, alpha: contentAlpha * 0.9, clip: [0] });
    marks.push({ rect: [24, y + 53, 178, 9, 4.5], color: mix(o.ink, o.sheet, 0.55), alpha: contentAlpha * 0.8, clip: [0] });
    if (o.rows) for (let i = 0; i < 4; i++) {
      const ry = y + 82 + i * 60;
      marks.push({ rect: [20, ry, DS_W - 40, 48, 13], color: mix(o.ink, o.sheet, 0.94), alpha: contentAlpha, clip: [0] });
      marks.push({ circ: [44, ry + 24, 13], color: mix(o.accent, o.sheet, 0.35), alpha: contentAlpha * 0.85, clip: [0] });
      marks.push({ rect: [68, ry + 13, 120 - i * 14, 9, 4.5], color: mix(o.ink, o.sheet, 0.45), alpha: contentAlpha * 0.85, clip: [0] });
      marks.push({ rect: [68, ry + 29, 88 - i * 10, 7, 3.5], color: mix(o.ink, o.sheet, 0.72), alpha: contentAlpha * 0.8, clip: [0] });
    }
  }
  // Stop dots down the right edge: one per detent, the live one lit.
  const active = s.dragging ? nearestDetent(y) : s.target;
  for (let i = 0; i < DETENTS.length; i++) {
    const on = i === active;
    marks.push({ circ: [DS_W - 13, DETENTS[i].y + 16, on ? 4.2 : 3], color: on ? o.accent : o.ink, alpha: on ? 0.95 : 0.2 });
  }
  return { marks, clips: [sheet] };
}
