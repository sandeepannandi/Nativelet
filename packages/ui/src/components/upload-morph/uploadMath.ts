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
  const bulgeIn = ease(seg(t, MARK.drop, MARK.drop + 0.25)) * (1 - ease(seg(t, MARK.up1, MARK.up1 + 0.2)));
  const bulge = bulgeIn;
  const pillH = lerp(h, h, 1) + bulge * 6 * Math.sin(Math.PI * clamp(upT * 1.0)) + bulge * 2;

  // The file: floats and tilts above the pill, hovers at the corner, drops in, then rides the progress.
  let fileX = 62 + Math.sin(t * 2.2) * 4, fileY = 54 + Math.sin(t * 3.1) * 5, fileRot = -8 + Math.sin(t * 2.7) * 7;
  let fileScale = 1, fileAlpha = 1;
  fileX = lerp(fileX, 66, ease(seg(t, MARK.hover - 0.2, MARK.hover + 0.15)));
  fileY = lerp(fileY, 84, ease(seg(t, MARK.hover - 0.2, MARK.hover + 0.15)));
  const left = cx - upW / 2 + 36, right = cx + upW / 2 - 34;
  if (t >= MARK.drop) {
    const d = out(seg(t, MARK.drop, MARK.drop + 0.35));
    fileX = lerp(66, left, d); fileY = lerp(84, cy, d); fileRot = lerp(fileRot, 0, d); fileScale = lerp(1, 0.78, d);
    fileX = lerp(fileX, right, ease(upT));
  }
  if (t > MARK.up1) fileAlpha = 1 - ease(seg(t, MARK.up1 - 0.05, MARK.up1 + 0.25));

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

  // Bubbles: five small rings that drift up and away from the top right corner of the finished pill.
  const bubbles: UploadFrame['bubbles'] = [];
  const seed = [[0, 0.1, 3], [12, 0.0, 4.5], [-8, 0.22, 2.8], [20, 0.3, 3.4], [4, 0.45, 2.4]];
  for (const [dx, delay, r] of seed) {
    const u = seg(t, MARK.bubbles + delay, MARK.bubbles + delay + 0.9);
    if (u > 0 && u < 1) bubbles.push({ x: cx + doneW / 2 - 10 + dx + Math.sin(u * 6 + dx) * 3, y: cy - h / 2 - 6 - u * 34, r: r * (1 - 0.3 * u), a: 1 - u });
  }

  return {
    pillX: cx, pillY: cy, pillW, pillH, bulge,
    cap: 1 - ease(seg(t, MARK.drop - 0.1, MARK.drop + 0.2)),
    dashed: hov, hover: hov,
    green: stage === 3 ? Math.max(wipeT, t > MARK.wipe + 0.45 ? 1 : 0) : 0,
    fileX, fileY, fileRot, fileScale, fileAlpha,
    label, labelAlpha, pct: Math.round(pct), pctAlpha,
    icon, arrow, iconX, iconScale, iconAlpha, bubbles,
  };
}
