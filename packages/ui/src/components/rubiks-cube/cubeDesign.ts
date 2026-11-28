/*
  Rubik's Cube drawing. Turns the cube model into a flat draw list that the Skia component and the Canvas2D web
  preview both paint, so the two always show the same picture.

  Each cubie is a rounded block: six flat faces, twelve chamfers and eight corner facets, all lit by a key light, a
  fill light and a sky/ground ambient term, with a Blinn-Phong highlight. Stickers sit on the faces as rounded
  tiles with a glossy hot spot. Cubies are sorted far to near and each draws only the facets that face the camera.
*/
import {
  CH, CW, CX, CY, DIST, FOCAL, axisAngleM, mulM, mulV, project, qM,
  type Axis, type Cubie, type CubeWorld, type M3, type V3,
} from "./cubeMath";

export type Item = {
  pts: number[];
  color: string;
  alpha?: number;
  grad?: { x0: number; y0: number; x1: number; y1: number; c0: string; c1: string };
  rgrad?: { cx: number; cy: number; r: number; c0: string; c1: string };
  blur?: number;
  stroke?: number;
};

const HALF = 0.496; // cubie half size (a hair under 0.5 leaves a seam)
const CHAMFER = 0.06;
const BODY: [number, number, number] = [22, 23, 27];

type Facet = { pts: V3[]; n: V3; c: V3; face: boolean; axis: Axis; sign: 1 | -1; dir: V3 };

function buildFacets(): Facet[] {
  const out: Facet[] = [];
  const h = HALF, i = HALF - CHAMFER;
  const norm = (v: V3): V3 => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const centroid = (p: V3[]): V3 => {
    const c: V3 = [0, 0, 0];
    for (const q of p) { c[0] += q[0] / p.length; c[1] += q[1] / p.length; c[2] += q[2] / p.length; }
    return c;
  };
  // faces
  for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis) {
    for (const s of [1, -1] as const) {
      const b = ((a + 1) % 3) as Axis, c = ((a + 2) % 3) as Axis;
      const pts: V3[] = [];
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p: V3 = [0, 0, 0];
        p[a] = s * h; p[b] = u * i; p[c] = v * i;
        pts.push(p);
      }
      const n: V3 = [0, 0, 0]; n[a] = s;
      out.push({ pts, n, c: centroid(pts), face: true, axis: a, sign: s, dir: n });
    }
  }
  // chamfers along each edge
  for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis) {
    const b = ((a + 1) % 3) as Axis, c = ((a + 2) % 3) as Axis;
    for (const sa of [1, -1]) for (const sb of [1, -1]) {
      // edge between face a (sa) and face b (sb), running along c
      const mk = (cs: number): V3[] => {
        const p1: V3 = [0, 0, 0], p2: V3 = [0, 0, 0];
        p1[a] = sa * h; p1[b] = sb * i; p1[c] = cs * i;
        p2[a] = sa * i; p2[b] = sb * h; p2[c] = cs * i;
        return [p1, p2];
      };
      const [p1, p2] = mk(-1), [p3, p4] = mk(1);
      const pts = [p1, p2, p4, p3];
      const d: V3 = [0, 0, 0]; d[a] = sa; d[b] = sb;
      out.push({ pts, n: norm(d), c: centroid(pts), face: false, axis: a, sign: 1, dir: d });
    }
  }
  // corner facets
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
    const pts: V3[] = [[sx * h, sy * i, sz * i], [sx * i, sy * h, sz * i], [sx * i, sy * i, sz * h]];
    const d: V3 = [sx, sy, sz];
    out.push({ pts, n: norm(d), c: centroid(pts), face: false, axis: 0, sign: 1, dir: d });
  }
  return out;
}
const FACETS = buildFacets();

/* ---------------- colour and light ---------------- */
function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const rgb = (c: [number, number, number]) => `rgb(${clamp(c[0])},${clamp(c[1])},${clamp(c[2])})`;
const rgba = (c: [number, number, number], a: number) => `rgba(${clamp(c[0])},${clamp(c[1])},${clamp(c[2])},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
const norm3 = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Lights live in view space: x right, y down, z away from the viewer.
const KEY = norm3([-0.32, -0.6, -0.74]);
const FILL = norm3([0.8, -0.2, -0.6]);
const RIM = norm3([0.2, 0.6, 0.78]);

function diffuse(n: V3): number {
  const up = -n[1]; // y is down, so up-facing has negative y
  const amb = 0.52 + 0.1 * up;
  return amb + 0.6 * Math.max(0, dot(n, KEY)) + 0.3 * Math.max(0, dot(n, FILL)) + 0.08 * Math.max(0, dot(n, RIM));
}
function spec(n: V3, p: V3, shin: number): number {
  const v = norm3([-p[0], -p[1], -DIST - p[2]]);
  const h1 = norm3([KEY[0] + v[0], KEY[1] + v[1], KEY[2] + v[2]]);
  const h2 = norm3([FILL[0] + v[0], FILL[1] + v[1], FILL[2] + v[2]]);
  return Math.pow(Math.max(0, dot(n, h1)), shin) + 0.35 * Math.pow(Math.max(0, dot(n, h2)), shin);
}
function lit(base: [number, number, number], n: V3, p: V3, ks: number, shin: number): [number, number, number] {
  const d = diffuse(n), s = spec(n, p, shin) * ks * 255;
  return [base[0] * d + s, base[1] * d + s, base[2] * d + s];
}

/* Sticker colour: the paint keeps its own colour at every angle. Light only shifts its brightness a little, so colours stay solid and vivid. */
function vivid(base: [number, number, number], n: V3, bias = 0): [number, number, number] {
  const k = 0.84 + 0.2 * Math.min(1, Math.max(0, diffuse(n) - 0.35)) + bias;
  return [base[0] * k, base[1] * k, base[2] * k];
}

/* ---------------- sticker outline ---------------- */
const STICK = 0.388;
const STICK_R = 0.1;
function stickerOutline(): [number, number][] {
  const out: [number, number][] = [];
  const e = STICK - STICK_R;
  const corners: [number, number, number][] = [[e, e, 0], [-e, e, 0.5], [-e, -e, 1], [e, -e, 1.5]];
  for (const [cx, cy, q] of corners) {
    for (let k = 0; k <= 5; k++) {
      const a = (q + k / 10) * Math.PI;
      out.push([cx + STICK_R * Math.cos(a), cy + STICK_R * Math.sin(a)]);
    }
  }
  return out;
}
const OUTLINE = stickerOutline();

/** True when this facet points out of the cube (cube space). The facet's direction is local to the cubie, so it is turned by the cubie's own orientation first. */
export function isExposed(cubie: Cubie, f: { dir: V3 }): boolean {
  const wd = mulV(cubie.m, f.dir);
  for (let a = 0; a < 3; a++) {
    const d = Math.round(wd[a]);
    if (d !== 0 && cubie.pos[a] === d) return true;
  }
  return false;
}
export const FACET_LIST = FACETS;

/* ---------------- frame ---------------- */
type Placed = { cubie: Cubie; M: M3; T: V3; depth: number };

function place(w: CubeWorld): Placed[] {
  const Q = qM(w.q);
  const L = w.layer;
  const RL = L ? axisAngleM(L.axis as Axis, L.angle) : null;
  const QL = RL ? mulM(Q, RL) : Q;
  const out: Placed[] = [];
  for (const c of w.cubies) {
    const turning = L && Math.round(c.pos[L.axis]) === L.level;
    const A = turning ? QL : Q;
    const M = mulM(A, c.m);
    const T = mulV(A, c.pos);
    out.push({ cubie: c, M, T, depth: T[2] });
  }
  out.sort((a, b) => b.depth - a.depth);
  return out;
}

function proj2(p: V3): [number, number] {
  const z = p[2] + DIST;
  return [CX + (FOCAL * p[0]) / z, CY + (FOCAL * p[1]) / z];
}

function addPoly(items: Item[], pts: V3[], color: string, extra?: Partial<Item>) {
  const flat: number[] = [];
  for (const p of pts) {
    const s = proj2(p);
    flat.push(s[0], s[1]);
  }
  items.push({ pts: flat, color, ...extra });
}

export function staticScene(): Item[] {
  const items: Item[] = [];
  items.push({ pts: [0, 0, CW, 0, CW, CH, 0, CH], color: "#101216", rgrad: { cx: CW / 2, cy: CH * 0.42, r: CH * 0.78, c0: "#2b2f38", c1: "#0b0c0f" } });
  return items;
}

export function buildFrame(w: CubeWorld, opts?: { full?: boolean }): Item[] {
  const items: Item[] = [];
  // contact shadow on the floor
  const sh: number[] = [];
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2;
    sh.push(CX + Math.cos(a) * 118, 352 + Math.sin(a) * 17);
  }
  items.push({ pts: sh, color: "#000000", alpha: 0.55, blur: 26 });
  const idle = !w.layer && !w.queue.length && !opts?.full;
  const placed = place(w);
  const bodyBase = BODY;
  for (const pl of placed) {
    const { cubie, M, T } = pl;
    const facets: { f: Facet; wp: V3[]; wn: V3; wc: V3; z: number }[] = [];
    for (const f of FACETS) {
      if (idle && !isExposed(cubie, f)) continue;
      const wn = mulV(M, f.n);
      const wc0 = mulV(M, f.c);
      const wc: V3 = [wc0[0] + T[0], wc0[1] + T[1], wc0[2] + T[2]];
      const vc: V3 = [-wc[0], -wc[1], -DIST - wc[2]];
      if (dot(wn, vc) <= 0) continue;
      const wp = f.pts.map((p) => {
        const r = mulV(M, p);
        return [r[0] + T[0], r[1] + T[1], r[2] + T[2]] as V3;
      });
      facets.push({ f, wp, wn, wc, z: wc[2] });
    }
    facets.sort((a, b) => b.z - a.z);
    for (const { f, wp, wn, wc } of facets) {
      const col = lit(bodyBase, wn, wc, f.face ? 0.34 : 0.62, f.face ? 36 : 26);
      addPoly(items, wp, rgb(col));
      if (!f.face) continue;
      // stickers belong to the cubie's local face (axis, sign)
      const st = cubie.stickers.find((s) => s.axis === f.axis && s.sign === f.sign);
      if (!st) continue;
      const a = f.axis, b = ((a + 1) % 3) as Axis, c = ((a + 2) % 3) as Axis;
      const lift = HALF + 0.004;
      const local = (u: number, v: number): V3 => {
        const p: V3 = [0, 0, 0];
        p[a] = f.sign * lift; p[b] = u; p[c] = v;
        const r = mulV(M, p);
        return [r[0] + T[0], r[1] + T[1], r[2] + T[2]];
      };
      const poly = OUTLINE.map(([u, v]) => local(u, v));
      const base = hex(st.color);
      const col2 = vivid(base, wn);
      // sheen: the sticker reflects the room, brighter toward the light side
      const pa = local(-STICK, -STICK), pb = local(STICK, STICK);
      const sa = proj2(pa), sb = proj2(pb);
      const va = vivid(base, wn, 0.03), vb = vivid(base, wn, -0.03);
      const ka = 1 + 0.12 * (-wn[1]) * 0 + 0.0;
      items.push({
        pts: poly.flatMap((p) => proj2(p)),
        color: rgb(col2),
        grad: { x0: sa[0], y0: sa[1], x1: sb[0], y1: sb[1], c0: rgb([va[0] * ka, va[1] * ka, va[2] * ka]), c1: rgb(vb) },
      });
      // hot spot: find the point of the tile that mirrors the key light toward the eye
      let best = 0, bu = 0, bv = 0;
      for (let iu = -1; iu <= 1; iu++) for (let iv = -1; iv <= 1; iv++) {
        const p = local(iu * STICK * 0.8, iv * STICK * 0.8);
        const s = spec(wn, p, 34);
        if (s > best) { best = s; bu = iu; bv = iv; }
      }
      if (best > 0.03) {
        const hp = local(bu * STICK * 0.8, bv * STICK * 0.8);
        const hs = proj2(hp);
        const r = Math.abs(proj2(local(STICK, 0))[0] - proj2(local(-STICK, 0))[0]) * 0.7 + 5;
        items.push({
          pts: poly.flatMap((p) => proj2(p)),
          color: "#ffffff",
          rgrad: { cx: hs[0], cy: hs[1], r, c0: rgba([255, 255, 255], Math.min(0.5, best * 0.7)), c1: rgba([255, 255, 255], 0) },
        });
      }
      // thin dark rim so the tile reads as a sticker on plastic
      items.push({ pts: poly.flatMap((p) => proj2(p)), color: "rgba(0,0,0,0.38)", stroke: 0.9 });
    }
  }
  return items;
}

export { CW, CH, project };
