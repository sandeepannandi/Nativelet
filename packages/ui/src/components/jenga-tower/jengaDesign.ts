/*
  Jenga tower drawing. Turns the physics world into a flat draw list that the Skia component and the Canvas2D web
  preview both paint, so the two always show the same picture.

  Blocks are sorted far to near by pairwise separating planes (not by distance, which fails for long blocks that
  touch). Every block draws only its camera-facing faces, each lit by a key light, a fill light and a sky term,
  with wood grain, a darker end grain, a soft edge line and a highlight on top edges. Shadows are the block's
  silhouette projected along the key light onto the felt.
*/
import { CH, CW, CX, CY, BLOCK, FOCAL, camBasis, projectB, type Basis, type Body, type JengaWorld, type V3 } from "./jengaMath";

export type Item = {
  pts: number[];
  color: string;
  alpha?: number;
  grad?: { x0: number; y0: number; x1: number; y1: number; c0: string; c1: string };
  rgrad?: { cx: number; cy: number; r: number; c0: string; c1: string };
  blur?: number;
  stroke?: number;
};

const LIGHT: V3 = (() => {
  const v: V3 = [-0.42, 0.82, -0.38];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();
const WOOD: V3 = [226, 176, 112];

const hex = (r: number, g: number, b: number) => {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
};
function rand(seed: number) {
  let s = (Math.floor(seed) * 2654435761) >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const CORNER_UV: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

export function staticScene(): Item[] {
  return [{ pts: [0, 0, CW, 0, CW, CH, 0, CH], color: "#14161b", rgrad: { cx: CW / 2, cy: CH * 0.4, r: CH * 0.8, c0: "#2a2e37", c1: "#0c0d10" } }];
}

function proj(B: Basis, p: V3): [number, number] {
  const q = projectB(B, p);
  return [q[0], q[1]];
}

function hull(pts: [number, number][]): [number, number][] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: [number, number][] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}

function proj1(b: Body, ux: number, uy: number, uz: number) {
  const R = b.R, h = b.half;
  return h[0] * Math.abs(R[0] * ux + R[3] * uy + R[6] * uz) + h[1] * Math.abs(R[1] * ux + R[4] * uy + R[7] * uz) + h[2] * Math.abs(R[2] * ux + R[5] * uy + R[8] * uz);
}

/** Order blocks far to near. Edge a -> b means a must be drawn before b. */
export function drawOrder(bodies: Body[], eye: V3): number[] {
  const n = bodies.length;
  const out: number[][] = Array.from({ length: n }, () => []);
  const indeg = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const A = bodies[i];
    for (let j = i + 1; j < n; j++) {
      const Bj = bodies[j];
      const dx = Bj.pos[0] - A.pos[0], dy = Bj.pos[1] - A.pos[1], dz = Bj.pos[2] - A.pos[2];
      if (dx * dx + dy * dy + dz * dz > 14) continue;
      // Take the first axis that truly separates the boxes. If none does (resting or sliding blocks overlap a hair),
      // use the axis with the least overlap, so the pair still gets an order instead of falling back to distance.
      let bestSep = -Infinity, bestA = -1, bestK = -1;
      for (let o = 0; o < 2; o++) {
        const U = o ? Bj : A;
        for (let k = 0; k < 3; k++) {
          const ux = U.R[k], uy = U.R[3 + k], uz = U.R[6 + k];
          const sep = Math.abs(dx * ux + dy * uy + dz * uz) - proj1(A, ux, uy, uz) - proj1(Bj, ux, uy, uz);
          if (bestSep < -0.002 ? sep > bestSep : false) { bestSep = sep; bestA = o; bestK = k; }
          else if (bestA < 0) { bestSep = sep; bestA = o; bestK = k; }
        }
      }
      if (bestSep >= -0.5) {
        const U = bestA ? Bj : A;
        const ux = U.R[bestK], uy = U.R[3 + bestK], uz = U.R[6 + bestK];
        const ra = proj1(A, ux, uy, uz), rb = proj1(Bj, ux, uy, uz);
        const dd = dx * ux + dy * uy + dz * uz;
        const cam = (eye[0] - A.pos[0]) * ux + (eye[1] - A.pos[1]) * uy + (eye[2] - A.pos[2]) * uz;
        const mid = dd > 0 ? (ra + dd - rb) / 2 : (-ra + dd + rb) / 2;
        const cameraOnB = dd > 0 ? cam > mid : cam < mid;
        if (cameraOnB) { out[i].push(j); indeg[j]++; } else { out[j].push(i); indeg[i]++; }
      }
    }
  }
  const depth = bodies.map((b) => Math.hypot(b.pos[0] - eye[0], b.pos[1] - eye[1], b.pos[2] - eye[2]));
  const done = new Array(n).fill(false);
  const order: number[] = [];
  for (let step = 0; step < n; step++) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (pick < 0 || depth[i] > depth[pick])) pick = i;
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || depth[i] > depth[pick])) pick = i; // cycle: fall back to distance
    done[pick] = true;
    order.push(pick);
    for (const j of out[pick]) indeg[j]--;
  }
  return order;
}

export function buildFrame(w: JengaWorld): Item[] {
  const B = camBasis(w.cam);
  const items: Item[] = [];
  /* felt table */
  const ring = (r: number, y: number, k = 72) => {
    const o: number[] = [];
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2;
      const p = proj(B, [Math.cos(a) * r, y, Math.sin(a) * r]);
      o.push(p[0], p[1]);
    }
    return o;
  };
  const c0 = proj(B, [0, 0, 0]);
  const scale = FOCAL / Math.max(1, Math.hypot(B.eye[0], B.eye[1], B.eye[2]));
  items.push({ pts: ring(8.2, -0.6), color: "#0c0e11" });
  items.push({ pts: ring(8.2, -0.3), color: "#1b1410" });
  items.push({ pts: ring(8.0, 0), color: "#1e4a3a", rgrad: { cx: c0[0], cy: c0[1], r: 8.0 * scale * 1.05, c0: "#2f6b53", c1: "#143528" } });
  items.push({ pts: ring(8.0, 0), color: "#e8d7b0", stroke: 1.2, alpha: 0.35 });

  /* shadows */
  for (const b of w.bodies) {
    const pts: [number, number][] = [];
    for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) for (let sz = -1; sz <= 1; sz += 2) {
      const lx = sx * b.half[0], ly = sy * b.half[1], lz = sz * b.half[2];
      const R = b.R;
      const p: V3 = [b.pos[0] + R[0] * lx + R[1] * ly + R[2] * lz, b.pos[1] + R[3] * lx + R[4] * ly + R[5] * lz, b.pos[2] + R[6] * lx + R[7] * ly + R[8] * lz];
      const t = Math.max(0, p[1]);
      pts.push(proj(B, [p[0] + (0.42 / 0.82) * t, 0.01, p[2] + (0.38 / 0.82) * t]));
    }
    const h = hull(pts);
    const flat: number[] = [];
    for (const q of h) flat.push(q[0], q[1]);
    const lift = Math.max(0, b.pos[1] - 0.3);
    const free = Math.abs(b.pos[0]) > 1.9 || Math.abs(b.pos[2]) > 1.9;
    const onTable = lift < 0.5 || free;
    items.push({ pts: flat, color: "#000000", alpha: onTable ? Math.max(0.08, 0.3 - lift * 0.03) : 0.03, blur: onTable ? 3 + lift * 0.6 : 2 });
  }

  /* blocks */
  const order = drawOrder(w.bodies, B.eye);
  for (const bi of order) {
    const b = w.bodies[bi];
    const R = b.R, h: V3 = [b.half[0] * 1.012, b.half[1] * 1.012, b.half[2] * 1.012]; // drawn a hair larger so neighbours overlap and no seam shows
    const rnd = rand(b.grain);
    const k = 0.9 + 0.2 * b.tint;
    for (let ax = 0; ax < 3; ax++) {
      for (const sg of [1, -1]) {
        const n: V3 = [R[ax] * sg, R[3 + ax] * sg, R[6 + ax] * sg];
        const c: V3 = [b.pos[0] + n[0] * h[ax], b.pos[1] + n[1] * h[ax], b.pos[2] + n[2] * h[ax]];
        if (n[0] * (B.eye[0] - c[0]) + n[1] * (B.eye[1] - c[1]) + n[2] * (B.eye[2] - c[2]) <= 0) continue;
        const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3;
        const e1: V3 = [R[a1], R[3 + a1], R[6 + a1]], e2: V3 = [R[a2], R[3 + a2], R[6 + a2]];
        const corners: V3[] = CORNER_UV.map(([u, v]) => [
          c[0] + e1[0] * u * h[a1] + e2[0] * v * h[a2],
          c[1] + e1[1] * u * h[a1] + e2[1] * v * h[a2],
          c[2] + e1[2] * u * h[a1] + e2[2] * v * h[a2],
        ]);
        const flat: number[] = [];
        for (const q of corners) {
          const s = proj(B, q);
          flat.push(s[0], s[1]);
        }
        const diff = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
        const sky = 0.5 + 0.5 * n[1];
        const endGrain = ax === 0;
        let lit = 0.4 + 0.78 * diff + 0.18 * sky;
        if (endGrain) lit *= 0.84;
        const col = (m: number) => hex(WOOD[0] * k * m * lit, WOOD[1] * k * m * lit * (endGrain ? 0.95 : 1), WOOD[2] * k * m * lit * (endGrain ? 0.9 : 1));
        // gradient along the long axis gives each face a soft sheen
        const ls = proj(B, [c[0] - R[0] * h[0] * (endGrain ? 0 : 0.9), c[1] - R[3] * h[0] * (endGrain ? 0 : 0.9), c[2] - R[6] * h[0] * (endGrain ? 0 : 0.9)]);
        const le = proj(B, [c[0] + R[0] * h[0] * (endGrain ? 0 : 0.9), c[1] + R[3] * h[0] * (endGrain ? 0 : 0.9), c[2] + R[6] * h[0] * (endGrain ? 0 : 0.9)]);
        items.push({ pts: flat, color: col(1), grad: endGrain ? undefined : { x0: ls[0], y0: ls[1], x1: le[0], y1: le[1], c0: col(1.05), c1: col(0.94) } });
        if (endGrain) {
          // growth rings on the cut end
          for (const f of [0.78, 0.52, 0.28]) {
            const ring: number[] = [];
            for (const [u, v] of CORNER_UV) {
              const q = proj(B, [
                c[0] + e1[0] * u * h[a1] * f + e2[0] * v * h[a2] * f,
                c[1] + e1[1] * u * h[a1] * f + e2[1] * v * h[a2] * f,
                c[2] + e1[2] * u * h[a1] * f + e2[2] * v * h[a2] * f,
              ]);
              ring.push(q[0], q[1]);
            }
            items.push({ pts: ring, color: "#6b4220", stroke: 0.8, alpha: 0.14 });
          }
        } else {
          // long grain lines
          const longIdx = a1 === 0 ? 1 : 2; // which of e1,e2 runs along the block's long axis
          const lng = longIdx === 1 ? e1 : e2, nar = longIdx === 1 ? e2 : e1;
          const hl = h[0], hn = longIdx === 1 ? h[a2] : h[a1];
          for (let g = 0; g < 5; g++) {
            const off = (rnd() * 2 - 1) * 0.86 * hn;
            const t0 = (0.55 + rnd() * 0.4) * hl, t1 = (0.55 + rnd() * 0.4) * hl;
            const p0 = proj(B, [c[0] - lng[0] * t0 + nar[0] * off, c[1] - lng[1] * t0 + nar[1] * off, c[2] - lng[2] * t0 + nar[2] * off]);
            const p1 = proj(B, [c[0] + lng[0] * t1 + nar[0] * off, c[1] + lng[1] * t1 + nar[1] * off, c[2] + lng[2] * t1 + nar[2] * off]);
            items.push({ pts: [p0[0], p0[1], p1[0], p1[1]], color: "#6b4220", stroke: 0.6 + rnd() * 0.5, alpha: 0.08 + rnd() * 0.1 });
          }
        }
        // soft rounded edge: dark line, and a bright line on faces that look up
        items.push({ pts: flat, color: "#3a2410", stroke: 0.9, alpha: 0.4 });
        if (n[1] > 0.6) {
          const inset: number[] = [];
          for (const [u, v] of CORNER_UV) {
            const q = proj(B, [
              c[0] + e1[0] * u * (h[a1] - 0.05) + e2[0] * v * (h[a2] - 0.05),
              c[1] + e1[1] * u * (h[a1] - 0.05) + e2[1] * v * (h[a2] - 0.05),
              c[2] + e1[2] * u * (h[a1] - 0.05) + e2[2] * v * (h[a2] - 0.05),
            ]);
            inset.push(q[0], q[1]);
          }
          items.push({ pts: inset, color: "#fff2d6", stroke: 0.8, alpha: 0.2 });
        }
      }
    }
  }
  return items;
}

export { CW, CH, BLOCK };
