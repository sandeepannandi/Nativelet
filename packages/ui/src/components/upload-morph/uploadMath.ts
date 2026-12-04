// Upload Morph timeline. Pure functions: time in seconds in, a drawing description out.
// The web preview and the native Skia component both draw this description.
// Every key time below was measured from the reference reel, frame by frame at 30 fps.
export const UP_W = 320;
export const UP_H = 200;
export const UP_DURATION = 6.57;
export const CLOUD = 'M6.5 18a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 17.6 8.4 4.8 4.8 0 0 1 17.5 18Z';
export const ARROW = 'M12 16V10M9.4 12.4 12 9.8l2.6 2.6';
export const CHECK = 'M6.5 12.8l3.7 3.7 7.3-8.2';
export const FILE_SCALE = 1.6;
export const PILL_Y = 118;
export const PILL_W = 211;
export const PILL_H = 50;
export const END_W = 106;
export const GREEN = '#128143';
export const BODY = '#e7e5e1';
export const MINT = '#deebe0';

export type Label = { text: string; x: number; alpha: number; clip: number };
export type UploadFrame = {
  pillX: number; pillY: number; pillW: number; pillH: number;
  lumpX: number; lumpY: number; lumpW: number; lumpH: number; // goo lump that merges into the pill (centre + size)
  hover: number;          // 0..1 pale green drop tint and dashed outline
  cap: number;            // 0..1 white divider after the left icon of the idle pill
  green: number;          // 0..1 solid green coverage, wiping in from the right
  fileX: number; fileY: number; fileRot: number; fileAlpha: number; ring: number;
  labels: Label[];        // clip: 1 means fully shown; below 1 the text is revealed left to right
  pct: number; pctX: number; pctY: number; pctAlpha: number; pctTone: 'gray' | 'amber' | 'green';
  icon: 'none' | 'cloud' | 'check';
  arrow: number;          // 0..1 upload arrow inside the cloud
  iconX: number; iconScale: number; iconSx: number; iconSy: number; iconAlpha: number; iconWhite: boolean;
  cursor: { x: number; y: number; a: number };
  bubbles: { x: number; y: number; r: number; a: number }[];
};

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const ease = (x: number) => x * x * (3 - 2 * x);
const out = (x: number) => 1 - (1 - x) * (1 - x) * (1 - x);
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
const box = (t: number, a: number, b: number, r = 0.12) => ease(seg(t, a, a + r)) * (1 - ease(seg(t, b - r, b)));

// Key times in seconds, measured from the reel.
export const MARK = {
  hover1: [0.5, 1.08], hover2: [1.43, 1.88],
  drop: 1.85, name: 2.35, up0: 2.5, up1: 3.65,
  wipe0: 3.65, wipe1: 4.1, pctOut: 4.15, iconMove: 4.25, arrowOut: 4.45, chev: 4.75, check: 4.85,
  shrink0: 5.2, shrink1: 5.45, bubbles: 5.9,
} as const;

// Percentages read off the reel, time to percent. Uneven on purpose: a slow start, a stall, a burst, a fast finish.
const PCT_KEYS: [number, number][] = [[2.5, 0], [2.6, 1], [2.7, 7], [2.8, 11], [2.9, 13], [3.0, 15], [3.1, 27], [3.2, 41], [3.3, 54], [3.4, 65], [3.5, 76], [3.6, 98], [3.7, 100]];
export function uploadProgress(t: number): number {
  if (t <= PCT_KEYS[0][0]) return 0;
  for (let i = 1; i < PCT_KEYS.length; i++) {
    const [t1, p1] = PCT_KEYS[i], [t0, p0] = PCT_KEYS[i - 1];
    if (t <= t1) return lerp(p0, p1, (t - t0) / (t1 - t0));
  }
  return 100;
}

export function uploadFrame(time: number): UploadFrame {
  const t = ((time % UP_DURATION) + UP_DURATION) % UP_DURATION;
  const M = MARK;
  const cx = UP_W / 2, cy = PILL_Y;
  const shrink = ease(seg(t, M.shrink0, M.shrink1));
  const pillW = lerp(PILL_W, END_W, shrink), pillH = PILL_H;
  const left = cx - pillW / 2, right = cx + pillW / 2;
  const L0 = cx - PILL_W / 2; // left edge of the full-size pill

  // Hover: the pill turns pale green with a dashed outline twice, then the file is dropped.
  const hover = Math.max(box(t, M.hover1[0], M.hover1[1]), box(t, M.hover2[0], M.hover2[1], 0.1));
  const dropT = seg(t, M.drop, M.drop + 0.25);
  const hoverShown = hover * (1 - ease(seg(t, M.drop, M.drop + 0.2)));

  // Progress and the file riding with it.
  const pct = uploadProgress(t);
  const fLeft = L0 + 29, fRight = L0 + PILL_W - 30;
  // The file: bobs above the pill, settles on its corner while hovering, drops in, then rides the progress.
  let fileX = 84 + 6 * Math.sin(t * 5.4), fileY = 30 + 13 * Math.sin(t * 6.1 + 0.6), fileRot = -6 + 7 * Math.sin(t * 5.9);
  fileX = lerp(fileX, L0 + 6, hover); fileY = lerp(fileY, 53, hover); fileRot = lerp(fileRot, 0, hover);
  let fileAlpha = 1;
  if (t >= M.drop) {
    const d = out(dropT);
    fileX = lerp(L0 + 6, fLeft, d); fileY = lerp(53, cy, d); fileRot = 0;
    fileAlpha = lerp(1, 0.55, ease(seg(t, M.drop, M.drop + 0.2)));
    if (t >= M.up0) fileX = lerp(fLeft, fRight, pct / 100);
    if (t >= M.up1) fileAlpha = 0.55 * (1 - ease(seg(t, M.up1, M.up1 + 0.2)));
  }
  const ring = (1 - ease(seg(t, M.drop, M.drop + 0.12))) ;

  // Goo lump: a tab that rises toward the file while hovering, then a bulge that wraps the file and rides with it.
  const wrapIn = ease(seg(t, M.drop, M.drop + 0.25)) * (1 - ease(seg(t, M.up1 + 0.05, M.up1 + 0.3)));
  const hoverLump = hover * (1 - ease(seg(t, M.drop, M.drop + 0.2)));
  const lumpOn = Math.max(hoverLump, wrapIn);
  const lumpW = lerp(30, 72, wrapIn) * lumpOn;
  const wrapH = lerp(86, 68, ease(seg(t, M.drop + 0.35, M.drop + 1.0)));
  const lumpH = lumpOn < 0.01 ? 0 : lerp(PILL_H + 16 * hoverLump, wrapH, wrapIn);
  const lumpX = lerp(L0 + 24, fileX, ease(seg(t, M.drop - 0.05, M.drop + 0.25)));
  const lumpY = cy - 8 * hoverLump * (1 - wrapIn);

  // Labels.
  const labels: Label[] = [];
  const gone = 1 - ease(seg(t, M.drop, M.drop + 0.15));
  labels.push({ text: 'Drop file to upload', x: L0 + 122, alpha: (1 - hover) * gone, clip: 1 });
  labels.push({ text: 'Release to upload', x: L0 + 122, alpha: hover * gone, clip: 1 });
  const nameA = ease(seg(t, M.name, M.name + 0.12)) * (1 - ease(seg(t, M.up1 - 0.05, M.up1 + 0.1)));
  labels.push({ text: 'Q3-report.pdf', x: 172, alpha: nameA, clip: 1 });
  labels.push({ text: 'Uploaded', x: cx + 12, alpha: seg(t, M.shrink0 + 0.1, M.shrink0 + 0.14), clip: seg(t, M.shrink0 + 0.1, M.shrink1 + 0.1) });

  // Percentage above the file.
  const pctAlpha = ease(seg(t, M.up0 - 0.05, M.up0 + 0.1)) * (1 - ease(seg(t, M.pctOut, M.pctOut + 0.15)));
  const pctTone: UploadFrame['pctTone'] = pct >= 99.5 ? 'green' : pct >= 60 ? 'amber' : 'gray';

  // Green wipe from the right with a soft edge.
  const green = ease(seg(t, M.wipe0 + 0.05, M.wipe1));
  const edge = (L0 + PILL_W + 10) - (PILL_W + 20) * green;

  // Icon: a small cloud at the left, travels to the middle and grows, loses its arrow, then a check, then a small check beside "Uploaded".
  let icon: UploadFrame['icon'] = 'cloud', arrow = 1;
  let iconX = L0 + 26, iconScale = 0.6, iconSx = 1, iconSy = 1, iconAlpha = 1;
  const mv = ease(seg(t, M.iconMove, M.iconMove + 0.18));
  iconX = lerp(L0 + 26, cx, mv); iconScale = lerp(0.6, 1.05, mv);
  if (t >= M.arrowOut) { arrow = 1 - ease(seg(t, M.arrowOut, M.arrowOut + 0.25)); iconScale = lerp(1.05, 1.15, ease(seg(t, M.arrowOut, M.arrowOut + 0.25))); }
  if (t >= M.chev) {
    icon = 'check';
    const g = out(seg(t, M.chev, M.check + 0.15));
    iconSx = lerp(0.55, 1, g); iconSy = lerp(0.3, 1, g); iconScale = 2.6;
    iconX = cx;
    const s = ease(seg(t, M.shrink0, M.shrink1));
    iconScale = lerp(2.6, 1.3, s); iconX = lerp(cx, cx - 33, s);
  }
  const iconWhite = green > 0 && edge <= iconX + 8;

  // Pointer that carried the file, then drifts off.
  const curA = ease(seg(t, M.drop - 0.02, M.drop + 0.05)) * (1 - ease(seg(t, 2.5, 2.75)));
  const cur = { x: lerp(L0 + 20, L0 + 14, ease(seg(t, 2.3, 2.6))), y: lerp(64, 48, ease(seg(t, 2.3, 2.6))), a: curA };

  // Bubbles: a few small hollow rings that rise from the top right corner of the finished pill.
  const bubbles: UploadFrame['bubbles'] = [];
  const seed: [number, number, number, number][] = [[0, 0, 3.4, 0], [-4, 5, 2, 0.1], [5, 3, 1.7, 0.18]];
  for (const [dx, dy, r, delay] of seed) {
    const u = seg(t, M.bubbles + delay, UP_DURATION);
    if (u > 0) bubbles.push({ x: cx + END_W / 2 - 9 + dx + 5 * u + Math.sin(u * 9 + dx) * 1.5, y: cy - PILL_H / 2 - 2 + dy - 17 * u, r: r * (0.6 + 0.4 * Math.min(1, u * 5)), a: 0.9 });
  }

  return {
    pillX: cx, pillY: cy, pillW, pillH,
    lumpX, lumpY, lumpW, lumpH,
    hover: hoverShown, cap: (1 - ease(seg(t, M.drop, M.drop + 0.2))) * 1,
    green,
    fileX, fileY, fileRot, fileAlpha, ring,
    labels,
    pct: Math.round(pct), pctX: clamp(fileX, L0 + 24, L0 + PILL_W - 20), pctY: cy - 47, pctAlpha, pctTone,
    icon, arrow, iconX, iconScale, iconSx, iconSy, iconAlpha, iconWhite,
    cursor: cur,
    bubbles,
  };
}
