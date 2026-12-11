/* Anamorphic Mirror — headless geometry, ray tracing and shading.
 *
 * A printed sheet lies flat on the table and a mirrored cylinder stands on it.
 * The print is the preimage of a picture under the cylinder's reflection: every
 * point of the picture is carried by a real ray from the viewer's eye, off the
 * cylinder's surface, onto the paper. Viewed flat the print is an unreadable
 * smear; in the cylinder it resolves into the picture, because that is the only
 * place the geometry puts it back together.
 *
 * Nothing here is painted: the smear on the paper, the picture in the mirror and
 * the way it falls apart when the cylinder is moved all come out of the same
 * reflection map, solved against the cylinder's surface.
 */

const DEG = Math.PI / 180;

export const MM_W = 320;
export const MM_H = 440;

/** Pinhole camera: the eye sits on the +z axis, tilted down by PITCH. */
const FOCAL = 620;
const CAM_Z = 446;
const PITCH = 40 * DEG;

/** The mirrored cylinder. */
export const CYL_R = 34;
export const CYL_H = 130;
/** Radius of the printed sheet lying on the table. */
export const PRINT_R = 126;

/** The band of the cylinder that carries the print's reflection, in points. */
export const BAND_Y0 = 4;
export const BAND_Y1 = 62;
/** Half the angular width of the reflected picture on the cylinder. */
const TH_MAX = 52 * DEG;
const SIN_TH = Math.sin(TH_MAX);

export type V3 = { x: number; y: number; z: number };
export type P2 = { x: number; y: number; s: number; z: number };

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The viewer's eye in world space. */
export const EYE: V3 = { x: 0, y: CAM_Z * Math.sin(PITCH), z: CAM_Z * Math.cos(PITCH) };

const SP = Math.sin(PITCH);
const CP = Math.cos(PITCH);

export function mmProject(p: V3): P2 {
  const y1 = p.y * CP - p.z * SP;
  const z2 = p.y * SP + p.z * CP;
  const k = FOCAL / (CAM_Z - z2);
  return { x: MM_W / 2 + p.x * k, y: MM_H * 0.56 - y1 * k, s: k, z: z2 };
}

/** Unit world-space direction of the ray through a screen point. */
export function mmRay(sx: number, sy: number): V3 {
  const x1 = (sx - MM_W / 2) / FOCAL;
  const y1 = -(sy - MM_H * 0.56) / FOCAL;
  const z2 = -1;
  const d = { x: x1, y: y1 * CP + z2 * SP, z: -y1 * SP + z2 * CP };
  const l = Math.hypot(d.x, d.y, d.z) || 1;
  return { x: d.x / l, y: d.y / l, z: d.z / l };
}

export type Cyl = { x: number; z: number };

/** Front surface of the cylinder hit by the ray through a screen point. */
export function mmHitCylinder(sx: number, sy: number, cyl: Cyl): { Q: V3; N: V3; d: V3 } | null {
  const d = mmRay(sx, sy);
  const ox = EYE.x - cyl.x;
  const oz = EYE.z - cyl.z;
  const a = d.x * d.x + d.z * d.z;
  const b = 2 * (ox * d.x + oz * d.z);
  const c = ox * ox + oz * oz - CYL_R * CYL_R;
  const disc = b * b - 4 * a * c;
  if (a < 1e-12 || disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t0 = (-b - sq) / (2 * a);
  const t1 = (-b + sq) / (2 * a);
  for (const t of [t0, t1]) {
    if (t <= 0) continue;
    const Q = { x: EYE.x + d.x * t, y: EYE.y + d.y * t, z: EYE.z + d.z * t };
    if (Q.y < 0 || Q.y > CYL_H) continue;
    const N = { x: (Q.x - cyl.x) / CYL_R, y: 0, z: (Q.z - cyl.z) / CYL_R };
    if (N.x * d.x + N.z * d.z >= 0) continue; // back face
    return { Q, N, d };
  }
  return null;
}

/** Mirror the incident direction about the surface normal. */
export function mmReflect(d: V3, N: V3): V3 {
  const dn = d.x * N.x + d.y * N.y + d.z * N.z;
  return { x: d.x - 2 * dn * N.x, y: d.y - 2 * dn * N.y, z: d.z - 2 * dn * N.z };
}

/** Where a reflected ray from Q meets the table (y = 0). */
export function mmHitTable(Q: V3, r: V3): V3 | null {
  if (r.y >= -1e-6) return null;
  const t = -Q.y / r.y;
  return { x: Q.x + r.x * t, y: 0, z: Q.z + r.z * t };
}

/** The cylinder surface point that carries picture coordinate (u, v). */
export function mmSurfacePoint(u: number, v: number, cyl: Cyl): { Q: V3; N: V3 } {
  const th = Math.asin(clamp(u * SIN_TH, -0.999, 0.999));
  const y = BAND_Y0 + clamp(v, 0, 1) * (BAND_Y1 - BAND_Y0);
  return {
    Q: { x: cyl.x + CYL_R * Math.sin(th), y, z: cyl.z + CYL_R * Math.cos(th) },
    N: { x: Math.sin(th), y: 0, z: Math.cos(th) },
  };
}

/**
 * The point on the paper that a real ray carries picture coordinate (u, v) to:
 * eye -> cylinder surface -> reflection -> table. This is the preimage, and it
 * is the whole trick: the print is this map applied to the picture.
 */
export function mmCardFromArt(u: number, v: number, cyl: Cyl): V3 | null {
  const { Q, N } = mmSurfacePoint(u, v, cyl);
  const d = { x: Q.x - EYE.x, y: Q.y - EYE.y, z: Q.z - EYE.z };
  const l = Math.hypot(d.x, d.y, d.z) || 1;
  const dir = { x: d.x / l, y: d.y / l, z: d.z / l };
  const r = mmReflect(dir, N);
  return mmHitTable(Q, r);
}

/** Which picture coordinate a point on the paper belongs to, for the marked spot. */
export function mmArtFromCard(P: V3, cyl: Cyl, seedU = 0, seedV = 0.5): { u: number; v: number } | null {
  // Newton on the two unknowns, with a numerical Jacobian.
  let u = seedU;
  let v = seedV;
  const f = (uu: number, vv: number) => {
    const c = mmCardFromArt(uu, vv, cyl);
    return c ? [c.x - P.x, c.z - P.z] : null;
  };
  for (let it = 0; it < 40; it += 1) {
    const f0 = f(u, v);
    if (!f0) return null;
    if (Math.hypot(f0[0], f0[1]) < 1e-7) return { u, v };
    const e = 1e-4;
    const fu = f(u + e, v);
    const fv = f(u, v + e);
    if (!fu || !fv) return null;
    const a = (fu[0] - f0[0]) / e;
    const b = (fv[0] - f0[0]) / e;
    const c = (fu[1] - f0[1]) / e;
    const d = (fv[1] - f0[1]) / e;
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-14) return null;
    const du = (d * f0[0] - b * f0[1]) / det;
    const dv = (-c * f0[0] + a * f0[1]) / det;
    u -= du;
    v -= dv;
    if (u < -1.4 || u > 1.4 || v < -0.4 || v > 1.4) return null;
  }
  return null;
}

/** The picture itself, in picture coordinates (u, v) on [-1,1] x [0,1]. */
export type Rgb = [number, number, number];

const GOLD: Rgb = [214, 173, 111];
const CREAM: Rgb = [244, 238, 224];
const DEEP: Rgb = [44, 58, 86];

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const l2 = vx * vx + vy * vy || 1;
  const t = clamp((wx * vx + wy * vy) / l2, 0, 1);
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/** The printed picture: a monogram in a ring, on a deep disc. Null outside it. */
export function mmArtAt(u: number, v: number): Rgb | null {
  const a = u;
  const b = (v - 0.5) * 2;
  const r = Math.hypot(a, b);
  if (r > 1) return null;
  if (r > 0.8 && r <= 0.9) return GOLD;
  if (r > 0.9) return DEEP;
  // Monogram: two uprights and a diagonal, cream on the deep disc.
  if (Math.abs(a + 0.34) < 0.085 && Math.abs(b) < 0.42) return CREAM;
  if (Math.abs(a - 0.34) < 0.085 && Math.abs(b) < 0.42) return CREAM;
  if (distToSeg(a, b, -0.34, 0.42, 0.34, -0.42) < 0.085) return CREAM;
  if (r <= 0.07) return GOLD;
  return DEEP;
}

/** Outline of the picture as polygons, in picture coordinates, for drawing it. */
export function mmArtShapes(): { pts: [number, number][]; color: Rgb; hole?: [number, number][] }[] {
  const circle = (cx: number, cy: number, rr: number, n = 96) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i += 1) {
      const t = (i / n) * Math.PI * 2;
      pts.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]);
    }
    return pts;
  };
  const toUv = (a: number, b: number): [number, number] => [a, (b / 2) + 0.5];
  const disc = circle(0, 0, 1).map(([a, b]) => toUv(a, b));
  const ringOut = circle(0, 0, 0.9).map(([a, b]) => toUv(a, b));
  const ringIn = circle(0, 0, 0.8).map(([a, b]) => toUv(a, b));
  const bar = (x0: number, x1: number): [number, number][] =>
    [
      [x0, -0.42],
      [x1, -0.42],
      [x1, 0.42],
      [x0, 0.42],
    ].map(([a, b]) => toUv(a, b));
  const th = 0.085;
  const ax = -0.34;
  const bx = 0.34;
  const dx = (bx - ax);
  const dy = (-0.42 - 0.42);
  const len = Math.hypot(dx, dy);
  const nx = (-dy / len) * th;
  const ny = (dx / len) * th;
  const diag: [number, number][] = [
    [ax - nx, 0.42 - ny],
    [bx - nx, -0.42 - ny],
    [bx + nx, -0.42 + ny],
    [ax + nx, 0.42 + ny],
  ].map(([a, b]) => toUv(a, b));
  return [
    { pts: disc, color: DEEP },
    { pts: ringOut, color: GOLD, hole: ringIn },
    { pts: bar(-0.425, -0.255), color: CREAM },
    { pts: bar(0.255, 0.425), color: CREAM },
    { pts: diag, color: CREAM },
    { pts: circle(0, 0, 0.07).map(([a, b]) => toUv(a, b)), color: GOLD },
  ];
}

/**
 * Bake the printed sheet into a colour table over the paper, by splatting the
 * picture through the reflection map for the marked spot. The mirror reads this
 * table, which is why moving the cylinder scrambles the picture: the paper does
 * not change, the reflection does.
 */
export type PrintTable = {
  /** Texels across the table, covering [-PRINT_R, PRINT_R] on both axes. */
  n: number;
  /** RGBA, row-major, row 0 is z = -PRINT_R. */
  data: Uint8ClampedArray;
};

export function mmBakePrint(cyl: Cyl = { x: 0, z: 0 }, n = 192): PrintTable {
  const data = new Uint8ClampedArray(n * n * 4);
  const acc = new Float32Array(n * n * 3);
  const wsum = new Float32Array(n * n);
  const S = 520;
  for (let iv = 0; iv <= S; iv += 1) {
    const v = iv / S;
    for (let iu = 0; iu <= S; iu += 1) {
      const u = (iu / S) * 2 - 1;
      const col = mmArtAt(u, v);
      if (!col) continue;
      const P = mmCardFromArt(u, v, cyl);
      if (!P) continue;
      const fx = ((P.x + PRINT_R) / (2 * PRINT_R)) * (n - 1);
      const fz = ((P.z + PRINT_R) / (2 * PRINT_R)) * (n - 1);
      const x0 = Math.floor(fx);
      const z0 = Math.floor(fz);
      const tx = fx - x0;
      const tz = fz - z0;
      for (let dz = 0; dz <= 1; dz += 1) {
        for (let dx = 0; dx <= 1; dx += 1) {
          const xi = x0 + dx;
          const zi = z0 + dz;
          if (xi < 0 || zi < 0 || xi >= n || zi >= n) continue;
          const w = (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz);
          const idx = zi * n + xi;
          acc[idx * 3] += col[0] * w;
          acc[idx * 3 + 1] += col[1] * w;
          acc[idx * 3 + 2] += col[2] * w;
          wsum[idx] += w;
        }
      }
    }
  }
  for (let i = 0; i < n * n; i += 1) {
    const w = wsum[i];
    if (w <= 0) continue;
    data[i * 4] = acc[i * 3] / w;
    data[i * 4 + 1] = acc[i * 3 + 1] / w;
    data[i * 4 + 2] = acc[i * 3 + 2] / w;
    data[i * 4 + 3] = Math.min(255, w * 255);
  }
  return { n, data };
}

/** The paper's own tone, which the mirror reflects wherever there is no ink. */
export const PAPER_TONE: Rgb = [58, 55, 50];

/** Sample the baked print at a point on the paper. Null off the sheet. */
export function mmSamplePrint(tab: PrintTable, P: V3): Rgb | null {
  const n = tab.n;
  const fx = ((P.x + PRINT_R) / (2 * PRINT_R)) * (n - 1);
  const fz = ((P.z + PRINT_R) / (2 * PRINT_R)) * (n - 1);
  if (fx < 0 || fz < 0 || fx > n - 1.001 || fz > n - 1.001) return null;
  const rho = Math.hypot(P.x, P.z);
  if (rho > PRINT_R) return null;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const tz = fz - z0;
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let dz = 0; dz <= 1; dz += 1) {
    for (let dx = 0; dx <= 1; dx += 1) {
      const i = ((z0 + dz) * n + (x0 + dx)) * 4;
      const w = (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz);
      const al = tab.data[i + 3] / 255;
      r += tab.data[i] * w * al;
      g += tab.data[i + 1] * w * al;
      b += tab.data[i + 2] * w * al;
      a += w * al;
    }
  }
  if (a < 0.35) {
    // Bare paper: the sheet is lit, so it reflects its own tone into the mirror.
    const fall = clamp(1 - (rho / PRINT_R) * 0.55, 0, 1);
    return [PAPER_TONE[0] * fall, PAPER_TONE[1] * fall, PAPER_TONE[2] * fall];
  }
  const k = clamp(a / 0.85, 0, 1);
  const fall = clamp(1 - (rho / PRINT_R) * 0.55, 0, 1);
  return [
    (r / a) * k + PAPER_TONE[0] * fall * (1 - k),
    (g / a) * k + PAPER_TONE[1] * fall * (1 - k),
    (b / a) * k + PAPER_TONE[2] * fall * (1 - k),
  ];
}

/* ---------------------------------------------------------------- shading --
 * The surface is chrome: a ray that reaches the print shows the print, a ray
 * that misses it shows the studio. Fresnel decides how much of either the eye
 * receives, and the studio's softbox is what draws the bright band down the
 * cylinder, the way a real photographed mirror does.
 */

/** Key light direction (world), pointing from the scene toward the light. */
export const MM_LIGHT: V3 = (() => {
  const v = { x: -0.42, y: 0.70, z: 0.58 };
  const l = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
})();

const SOFTBOX = Math.cos(19 * DEG);

/** What the studio looks like in a given reflected direction. */
export function mmStudio(r: V3): Rgb {
  // A reflected ray that leaves the cylinder shallowly travels further across
  // the studio, where the table runs into the lit backdrop; a steep one lands on
  // the dark table close to the sheet. That is what draws the horizon across the
  // middle of the cylinder and the cool light above it.
  const down = clamp(-r.y, 0, 1);
  const far = clamp((0.82 - down) / 0.42, 0, 1);
  const near: Rgb = [186, 182, 172];
  const lit: Rgb = [238, 234, 224];
  let c: Rgb = [
    near[0] + (lit[0] - near[0]) * far,
    near[1] + (lit[1] - near[1]) * far,
    near[2] + (lit[2] - near[2]) * far,
  ];
  const up = clamp(r.y * 3.4, 0, 1);
  if (up > 0) {
    const back: Rgb = [176, 180, 186];
    c = [c[0] + (back[0] - c[0]) * up, c[1] + (back[1] - c[1]) * up, c[2] + (back[2] - c[2]) * up];
  }
  const d = r.x * MM_LIGHT.x + r.y * MM_LIGHT.y + r.z * MM_LIGHT.z;
  if (d > SOFTBOX) {
    const k = Math.pow(clamp((d - SOFTBOX) / (1 - SOFTBOX), 0, 1), 0.55);
    c = [c[0] + 208 * k, c[1] + 214 * k, c[2] + 224 * k];
  }
  const panel = clamp((r.y - 0.55) / 0.45, 0, 1);
  if (panel > 0) {
    const k = Math.pow(panel, 1.6) * 148;
    c = [c[0] + k * 0.94, c[1] + k * 0.97, c[2] + k];
  }
  return c;
}

/** Shade one screen pixel of the mirror. Null when the ray misses the cylinder. */
export function mmShadeMirror(sx: number, sy: number, cyl: Cyl, tab: PrintTable): Rgb | null {
  const hit = mmHitCylinder(sx, sy, cyl);
  if (!hit) return null;
  const { Q, N, d } = hit;
  const r = mmReflect(d, N);
  const P = mmHitTable(Q, r);
  const ndv = clamp(-(N.x * d.x + N.z * d.z), 0, 1);
  const fres = 0.58 + 0.42 * Math.pow(1 - ndv, 4);
  let base: Rgb | null = null;
  if (P) base = mmSamplePrint(tab, P);
  if (!base) base = mmStudio(r);
  const amb = 4 + 5 * Math.pow(1 - Q.y / CYL_H, 2);
  // Where the surface curves away the studio falls off, which is what makes a
  // cylinder read as round rather than as a flat black card.
  const round = 0.42 + 0.58 * Math.pow(ndv, 0.55);
  return [
    base[0] * fres * round * 0.97 + amb * 0.9,
    base[1] * fres * round * 0.99 + amb * 1.0,
    base[2] * fres * round * 1.02 + amb * 1.2,
  ];
}

/* ------------------------------------------------------------------ state --
 * The cylinder slides on the sheet. It follows the finger on a critically
 * damped spring, and near the marked spot a weak pull eases it home, so the
 * picture resolves without anything snapping into place.
 */

export const MARK: Cyl = { x: 0, z: 0 };
/** How far the cylinder may slide from the mark, in points. */
export const MAX_OFF = 58;
/** Radius of the gentle pull toward the mark. */
const MAGNET_R = 30;

export type MirrorState = {
  cyl: Cyl;
  vel: { x: number; z: number };
  target: Cyl;
  held: boolean;
  /** Offset between the finger and the axis when the drag started. */
  grab: { x: number; z: number };
  magnet: boolean;
  t: number;
  version: number;
};

export function createMirror(): MirrorState {
  return {
    cyl: { x: MARK.x, z: MARK.z },
    vel: { x: 0, z: 0 },
    target: { x: MARK.x, z: MARK.z },
    held: false,
    grab: { x: 0, z: 0 },
    magnet: true,
    t: 0,
    version: 0,
  };
}

export function mmReset(s: MirrorState) {
  s.cyl = { x: MARK.x, z: MARK.z };
  s.target = { x: MARK.x, z: MARK.z };
  s.vel = { x: 0, z: 0 };
  s.held = false;
  s.t = 0;
  s.version += 1;
}

const softLimit = (v: number, lim: number) => lim * Math.tanh(v / lim);

/** Where the finger is on the sheet, in table coordinates. */
export function mmTableAt(sx: number, sy: number): V3 | null {
  const d = mmRay(sx, sy);
  if (d.y >= -1e-6) return null;
  const t = -EYE.y / d.y;
  return { x: EYE.x + d.x * t, y: 0, z: EYE.z + d.z * t };
}

/** Grab the cylinder if the ray through the screen point lands on it. */
export function mmPick(s: MirrorState, sx: number, sy: number): boolean {
  const hit = mmHitCylinder(sx, sy, s.cyl);
  if (!hit) return false;
  const P = mmTableAt(sx, sy);
  s.held = true;
  s.grab = P ? { x: P.x - s.cyl.x, z: P.z - s.cyl.z } : { x: 0, z: 0 };
  s.version += 1;
  return true;
}

export function mmDragTo(s: MirrorState, sx: number, sy: number) {
  if (!s.held) return;
  const P = mmTableAt(sx, sy);
  if (!P) return;
  const rx = P.x - s.grab.x;
  const rz = P.z - s.grab.z;
  const r = Math.hypot(rx, rz);
  const rr = softLimit(r, MAX_OFF);
  const k = r > 1e-6 ? rr / r : 1;
  s.target = { x: rx * k, z: rz * k };
}

export function mmRelease(s: MirrorState) {
  s.held = false;
  s.version += 1;
}

/** One step of the slide: a critically damped spring, plus the pull home. */
export function stepMirror(s: MirrorState, dt: number) {
  const h = Math.min(0.033, Math.max(0, dt));
  if (h === 0) return;
  const steps = Math.max(1, Math.ceil(h / (1 / 240)));
  const sub = h / steps;
  const k = 260;
  const c = 2 * Math.sqrt(k);
  for (let i = 0; i < steps; i += 1) {
    // Near the mark the resting place itself eases home, so the picture resolves
    // without the cylinder fighting the spring or clicking into place.
    if (s.magnet && !s.held) {
      const d = Math.hypot(s.cyl.x - MARK.x, s.cyl.z - MARK.z);
      if (d < MAGNET_R) {
        const w = Math.min(1, Math.pow(1 - d / MAGNET_R, 2) * sub * 26);
        s.target.x += (MARK.x - s.target.x) * w;
        s.target.z += (MARK.z - s.target.z) * w;
      }
    }
    const ax = k * (s.target.x - s.cyl.x) - c * s.vel.x;
    const az = k * (s.target.z - s.cyl.z) - c * s.vel.z;
    s.vel.x += ax * sub;
    s.vel.z += az * sub;
    s.cyl.x += s.vel.x * sub;
    s.cyl.z += s.vel.z * sub;
  }
  s.t += h;
  s.version += 1;
}

/** How far the cylinder is from the marked spot, in points. */
export function mmOffset(s: MirrorState) {
  return Math.hypot(s.cyl.x - MARK.x, s.cyl.z - MARK.z);
}

/* ------------------------------------------------------------------ scene --
 * One scene builder for both adapters: the sheet, the printed smear, the
 * mirror's pixels and the cap, all in screen space. The Canvas2D preview and
 * the Skia component draw the same list, so what you see in the browser is what
 * the native component paints.
 */

export type ScreenPoly = { pts: [number, number][]; hole?: [number, number][]; color: Rgb };

export type MirrorScene = {
  sheet: [number, number][];
  print: ScreenPoly[];
  mirror: { x0: number; y0: number; w: number; h: number; data: Uint8ClampedArray };
  cap: { cx: number; cy: number; rx: number; ry: number };
  contact: { x: number; y: number; r: number };
  offset: number;
  held: boolean;
};

/** Screen-space bounding box of the cylinder, generous enough for every pose. */
export function mmMirrorBox(cyl: Cyl) {
  const l = mmProject({ x: cyl.x - CYL_R, y: 0, z: cyl.z });
  const r = mmProject({ x: cyl.x + CYL_R, y: 0, z: cyl.z });
  const top = mmProject({ x: cyl.x, y: CYL_H, z: cyl.z - CYL_R });
  const bot = mmProject({ x: cyl.x, y: 0, z: cyl.z + CYL_R });
  const x0 = Math.max(0, Math.floor(l.x) - 2);
  const x1 = Math.min(MM_W, Math.ceil(r.x) + 2);
  const y0 = Math.max(0, Math.floor(top.y) - 2);
  const y1 = Math.min(MM_H, Math.ceil(bot.y) + 2);
  return { x0, y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/** Ray-traced pixels of the mirror for one cylinder position. */
export function mmRenderMirror(cyl: Cyl, tab: PrintTable, box = mmMirrorBox(cyl)) {
  const data = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y += 1) {
    for (let x = 0; x < box.w; x += 1) {
      const col = mmShadeMirror(box.x0 + x + 0.5, box.y0 + y + 0.5, cyl, tab);
      if (!col) continue;
      const i = (y * box.w + x) * 4;
      data[i] = col[0];
      data[i + 1] = col[1];
      data[i + 2] = col[2];
      data[i + 3] = 255;
    }
  }
  return { ...box, data };
}

const ringPts = (r: number, n = 96): [number, number][] => {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i += 1) {
    const t = (i / n) * Math.PI * 2;
    out.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  return out;
};

/** The printed smear, projected. It is fixed on the paper: always the mark's map. */
export function mmPrintPolys(): ScreenPoly[] {
  const out: ScreenPoly[] = [];
  for (const s of mmArtShapes()) {
    const map = (uv: [number, number]): [number, number] | null => {
      const P = mmCardFromArt(uv[0], uv[1], MARK);
      if (!P) return null;
      const q = mmProject(P);
      return [q.x, q.y];
    };
    const pts = s.pts.map(map);
    if (pts.some((p) => !p)) continue;
    const hole = s.hole ? s.hole.map(map) : undefined;
    if (hole && hole.some((p) => !p)) continue;
    out.push({ pts: pts as [number, number][], hole: hole as [number, number][] | undefined, color: s.color });
  }
  return out;
}

export function mmScene(s: MirrorState, tab: PrintTable): MirrorScene {
  const sheet = ringPts(PRINT_R).map(([x, z]) => {
    const p = mmProject({ x, y: 0, z });
    return [p.x, p.y] as [number, number];
  });
  const capC = mmProject({ x: s.cyl.x, y: CYL_H, z: s.cyl.z });
  const side = mmProject({ x: s.cyl.x + CYL_R, y: CYL_H, z: s.cyl.z });
  const front = mmProject({ x: s.cyl.x, y: CYL_H, z: s.cyl.z + CYL_R });
  const back = mmProject({ x: s.cyl.x, y: CYL_H, z: s.cyl.z - CYL_R });
  const base = mmProject({ x: s.cyl.x, y: 0, z: s.cyl.z });
  const baseR = mmProject({ x: s.cyl.x + CYL_R, y: 0, z: s.cyl.z }).x - base.x;
  return {
    sheet,
    print: mmPrintPolys(),
    mirror: mmRenderMirror(s.cyl, tab),
    cap: { cx: capC.x, cy: (front.y + back.y) / 2, rx: Math.abs(side.x - capC.x), ry: Math.abs((front.y - back.y) / 2) },
    contact: { x: base.x, y: base.y, r: Math.abs(baseR) * 2.1 },
    offset: mmOffset(s),
    held: s.held,
  };
}

/** Picture coordinate carried by a point on the cylinder surface. */
export function mmArtCoordOf(Q: V3, cyl: Cyl): { u: number; v: number } {
  const th = Math.atan2(Q.x - cyl.x, Q.z - cyl.z);
  return { u: Math.sin(th) / SIN_TH, v: (Q.y - BAND_Y0) / (BAND_Y1 - BAND_Y0) };
}
