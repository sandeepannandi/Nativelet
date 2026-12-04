// Upload Morph timeline. Pure functions: time in seconds in, a drawing description out.
// The web preview and the native Skia component both draw this description.
export const UP_W = 320;
export const UP_H = 200;
export const UP_DURATION = 6.8;
export const CLOUD = 'M6.5 18a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 17.6 8.4 4.8 4.8 0 0 1 17.5 18Z';
export const ARROW = 'M12 16V10M9.4 12.4 12 9.8l2.6 2.6';
export const CHECK = 'M6.5 12.8l3.7 3.7 7.3-8.2';

export type UploadFrame = {
  pillX: number; pillY: number; pillW: number; pillH: number; // pill rectangle (centre-anchored)
  bulge: number;          // 0..1 blob stretch while a file travels inside
  lumpX: number; lumpY: number; lumpW: number; lumpH: number; // goo lump that merges into the pill (centre + size)
  done: boolean;          // pill is finished: drawn solid green with droplets
  cap: number;            // 0..1 darker icon segment at the left end of the idle pill
  dashed: number;         // 0..1 dashed drop outline
  hover: number;          // 0..1 pale green drop tint
  green: number;          // 0..1 solid green coverage, wiping in from the right
  fileX: number; fileY: number; fileRot: number; fileScale: number; fileAlpha: number;
  label: string; labelAlpha: number;
  pct: number; pctAlpha: number; // whole percent, shown above the pill
  icon: 'none' | 'cloud' | 'check' | 'tick-text';
  arrow: number;          // 0..1 upload arrow inside the cloud
  iconX: number; iconScale: number; iconAlpha: number;
  bubbles: { x: number; y: number; r: number; a: number }[];
};

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const ease = (x: number) => x * x * (3 - 2 * x);
const out = (x: number) => 1 - (1 - x) * (1 - x) * (1 - x);
const spring = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(10 * x));
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;

// Timeline marks, seconds.
export const MARK = { hover: 0.9, drop: 1.9, name: 2.25, up0: 2.35, up1: 4.0, wipe: 4.0, cloud: 4.55, check: 5.0, shrink: 5.35, bubbles: 5.7 };

// Progress is deliberately uneven, like a real upload: slow start, bursts, a stall, a fast finish.
const PCT: [number, number][] = [[0, 0], [0.12, 4], [0.3, 13], [0.45, 25], [0.6, 48], [0.72, 59], [0.82, 62], [0.92, 87], [1, 100]];
export function uploadProgress(x: number): number {
  const u = clamp(x);
  for (let i = 1; i < PCT.length; i++) {
    if (u <= PCT[i][0]) return lerp(PCT[i - 1][1], PCT[i][1], (u - PCT[i - 1][0]) / (PCT[i][0] - PCT[i - 1][0]));
  }
  return 100;
}

export function uploadFrame(time: number): UploadFrame {
  const t = ((time % UP_DURATION) + UP_DURATION) % UP_DURATION;
  const cx = UP_W / 2, cy = 118;
  const idleW = 210, upW = 226, doneW = 112, h = 50;

  const hov = ease(seg(t, MARK.hover, MARK.hover + 0.2)) * (1 - ease(seg(t, MARK.drop, MARK.drop + 0.2)));
  const dropT = seg(t, MARK.drop, MARK.name + 0.15);
  const upT = seg(t, MARK.up0, MARK.up1);
  const wipeT = ease(seg(t, MARK.wipe, MARK.wipe + 0.45));
  const cloudT = seg(t, MARK.cloud, MARK.cloud + 0.4);
  const checkT = seg(t, MARK.check, MARK.check + 0.3);
  const shrinkT = spring(seg(t, MARK.shrink, MARK.shrink + 0.55));
  const stage = t < MARK.drop ? 0 : t < MARK.up0 ? 1 : t < MARK.wipe ? 2 : 3;

  // The pill: a calm capsule, a stretched blob while a file is inside, a small capsule at the end.
  let pillW = lerp(idleW, upW, ease(dropT));
  pillW = lerp(pillW, doneW, shrinkT);
  const bulgeIn = ease(seg(t, MARK.drop - 0.05, MARK.drop + 0.3)) * (1 - ease(seg(t, MARK.wipe + 0.05, MARK.wipe + 0.5)));
  const bulge = bulgeIn;
  const shrinkLin = seg(t, MARK.shrink, MARK.shrink + 0.6);
  const pillH = h * (1 + 0.16 * Math.sin(Math.PI * shrinkLin) * (1 - shrinkLin) * 2.2);

  // The file: floats and tilts above the pill, hovers at the corner, drops in, then rides the progress.
  let fileX = 62 + Math.sin(t * 2.2) * 4, fileY = 54 + Math.sin(t * 3.1) * 5, fileRot = -8 + Math.sin(t * 2.7) * 7;
  let fileScale = 1, fileAlpha = 1;
  fileX = lerp(fileX, 66, ease(seg(t, MARK.hover - 0.2, MARK.hover + 0.15)));
  fileY = lerp(fileY, 84, ease(seg(t, MARK.hover - 0.2, MARK.hover + 0.15)));
  const left = cx - upW / 2 + 36, right = cx + upW / 2 - 34;
  if (t >= MARK.drop) {
    const d = out(seg(t, MARK.drop, MARK.drop + 0.35));
    fileX = lerp(66, left, d); fileY = lerp(84, cy, d); fileRot = lerp(fileRot, 0, d); fileScale = lerp(1, 0.95, d);
    fileX = lerp(fileX, right, ease(upT));
  }
  if (t >= MARK.drop + 0.2) fileAlpha = 0.62;
  if (t > MARK.up1) fileAlpha = 0.62 * (1 - ease(seg(t, MARK.up1 - 0.05, MARK.up1 + 0.3)));

  const showName = t >= MARK.name && t < MARK.wipe + 0.2;
  let label = 'Drop file to upload', labelAlpha = 1;
  if (t >= MARK.hover) label = 'Release to upload';
  if (t >= MARK.drop - 0.12) labelAlpha = 1 - seg(t, MARK.drop - 0.12, MARK.drop + 0.12);
  if (showName) {
    label = 'Q3-report.pdf';
    labelAlpha = ease(seg(t, MARK.name, MARK.name + 0.15)) * (1 - ease(seg(t, MARK.wipe - 0.1, MARK.wipe + 0.2)));
    // The label dims once the file passes over it, like the file is sliding under it.
  }
  if (t >= MARK.shrink - 0.05) { label = 'Uploaded'; labelAlpha = ease(seg(t, MARK.shrink + 0.15, MARK.shrink + 0.4)); }

  const pct = stage >= 2 || t >= MARK.up0 ? uploadProgress(upT) : 0;
  const pctAlpha = ease(seg(t, MARK.up0 - 0.1, MARK.up0 + 0.1)) * (1 - ease(seg(t, MARK.wipe + 0.2, MARK.wipe + 0.5)));

  let icon: UploadFrame['icon'] = 'none', arrow = 0, iconAlpha = 0, iconScale = 1, iconX = cx;
  const leftIconX = cx - upW / 2 + 28;
  const leftX0 = cx - idleW / 2 + 26;
  if (t < MARK.drop + 0.1) { icon = 'cloud'; arrow = 1; iconAlpha = 1 - ease(seg(t, MARK.drop - 0.1, MARK.drop + 0.1)); iconX = leftX0; }
  if (t >= MARK.up0 - 0.1 && t < MARK.cloud) { icon = 'cloud'; arrow = 1; iconAlpha = ease(seg(t, MARK.up0 - 0.1, MARK.up0 + 0.1)); iconX = leftIconX; }
  if (t >= MARK.wipe) { icon = 'cloud'; arrow = 1; iconAlpha = 1; iconX = lerp(leftIconX, cx, ease(seg(t, MARK.wipe + 0.1, MARK.wipe + 0.45))); iconScale = 1 + 0.3 * ease(seg(t, MARK.wipe + 0.1, MARK.wipe + 0.45)); }
  if (t >= MARK.cloud) { arrow = 1 - ease(cloudT); iconScale = lerp(1.3, 1.15, ease(cloudT)); }
  if (t >= MARK.cloud + 0.3) { icon = 'check'; iconScale = lerp(1.1, 1.3, out(checkT)); iconAlpha = 1; }
  if (t >= MARK.shrink) { icon = 'tick-text'; iconX = cx - 30; iconScale = lerp(1.3, 0.7, ease(seg(t, MARK.shrink, MARK.shrink + 0.3))); }

  // Droplets: filled green drops that bud out of the finished pill's top right edge, drift up and shrink away.
  const bubbles: UploadFrame['bubbles'] = [];
  const seed = [[0, 0.0, 12], [22, 0.14, 10], [-18, 0.28, 9.5], [38, 0.4, 9]];
  for (const [dx, delay, r] of seed) {
    const u = seg(t, MARK.bubbles + delay, MARK.bubbles + delay + 1.1);
    if (u > 0 && u < 1) bubbles.push({ x: cx + doneW / 2 - 18 + dx + Math.sin(u * 5 + dx) * 2.5, y: cy - h / 2 + 8 - ease(u) * 54, r: r * (0.5 + 0.5 * Math.min(1, u * 3)) * (1 - u * u * 0.85), a: 1 });
  }

  // Goo lump. While hovering it is a tab that rises from the pill's top left toward the file.
  // After the drop it wraps the file and rides with it, then retracts as the green wipe takes over.
  const pillLeft = cx - pillW / 2;
  const hoverLump = ease(seg(t, MARK.hover - 0.1, MARK.hover + 0.25)) * (1 - ease(seg(t, MARK.drop - 0.05, MARK.drop + 0.2)));
  const wrap = bulgeIn;
  const lumpOn = Math.max(hoverLump, wrap);
  const lumpCx = lerp(pillLeft + 26, fileX, ease(seg(t, MARK.drop - 0.05, MARK.drop + 0.3)));
  const lumpW = lerp(34, 66, wrap);
  const lumpH = pillH + 26 * hoverLump * (1 - wrap) + 30 * wrap;
  const lumpCy = cy - 13 * hoverLump * (1 - wrap);
  const done = t >= MARK.shrink;

  return {
    pillX: cx, pillY: cy, pillW, pillH, bulge,
    lumpX: lumpCx, lumpY: lumpCy, lumpW: lumpW * lumpOn, lumpH: lumpOn > 0.01 ? lumpH : 0, done,
    cap: 1 - ease(seg(t, MARK.drop - 0.1, MARK.drop + 0.2)),
    dashed: hov, hover: hov,
    green: stage === 3 ? Math.max(wipeT, t > MARK.wipe + 0.45 ? 1 : 0) : 0,
    fileX, fileY, fileRot, fileScale, fileAlpha,
    label, labelAlpha, pct: Math.round(pct), pctAlpha,
    icon, arrow, iconX, iconScale, iconAlpha, bubbles,
  };
}
