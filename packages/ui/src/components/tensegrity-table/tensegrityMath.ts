/* Tensegrity Table — headless math and scene builder.
 *
 * Six nodes, twelve members: three rigid struts in compression and nine
 * elastic cords in tension, with nothing touching. The top platform floats
 * because the cords are cut short: every one of the nine is already pulling at
 * rest, and that prestress is what holds the assembly stiff. Give the cords
 * their full length instead and the uprights go slack: the table still stands,
 * but nothing is pre-tensioned any more, which is the honest demonstration.
 *
 * The solver is XPBD on the six nodes: struts are two-sided distance
 * constraints, cords are one-sided and slightly compliant, the three base nodes
 * are pinned to the table, and gravity does the rest. Dragging is a critically
 * damped spring on the grabbed node, so it follows the finger without
 * overshoot and settles without a snap.
 */

export const TT_W = 320;
export const TT_H = 440;

export type V3 = { x: number; y: number; z: number };

/** Base and top platform radii, and the height between them, in card points. */
export const TT_RB = 74;
export const TT_RT = 50;
export const TT_HEIGHT = 104;
/** Platform thickness. */
const PLATE = 7;
/** Strut radius, in card points. */
const STRUT_R = 5.4;

const DEG = Math.PI / 180;
const GRAVITY = -760;

export type TtNode = { p: V3; v: V3; fixed: boolean };

export type TtMember = { a: number; b: number; rest: number; kind: 'strut' | 'cord' };

/** Internal geometry knobs, exposed so the test can prove which assembly is stable. */
export type TtGeom = { topPhase: number; strutOffset: number };

export type TtOptions = {
  /** Cord rest length as a fraction of the assembled length. Below 1 the
      assembly is prestressed and stands; at 1 it collapses. */
  prestress: number;
  /** How much the cords stretch under load, as a compliance in 1/(N). */
  compliance: number;
  /** Draw the studio floor and its shadows. */
  showFloor: boolean;
  /** Geometry of the assembly: which way the top triangle is turned and which
      base node each strut reaches. The defaults are the stable prism. */
  geom: TtGeom;
};

export const TT_DEFAULTS: TtOptions = { prestress: 0.96, compliance: 0.00014, showFloor: true, geom: { topPhase: -60, strutOffset: 1 } };

export type TtState = {
  options: TtOptions;
  nodes: TtNode[];
  members: TtMember[];
  /** Which node the finger holds, or -1. */
  held: number;
  /** Where the finger is pulling that node, in world space. */
  holdAt: V3;
  t: number;
  /** Counts frames so the view knows when to redraw. */
  version: number;
  /** Set when the drag started or ended, for the UI to read. */
  touching: boolean;
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

function sub(a: V3, b: V3): V3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function len(a: V3): number {
  return Math.hypot(a.x, a.y, a.z);
}

/** The assembled shape: two triangles, the top one turned sixty degrees. */
function assemble(options: TtOptions): TtState {
  const nodes: TtNode[] = [];
  const ring = (r: number, y: number, phase: number) => {
    for (let i = 0; i < 3; i += 1) {
      const a = (90 + phase + i * 120) * DEG;
      nodes.push({ p: { x: r * Math.cos(a), y, z: r * Math.sin(a) }, v: { x: 0, y: 0, z: 0 }, fixed: false });
    }
  };
  ring(TT_RB, -TT_HEIGHT / 2, 0);
  ring(TT_RT, TT_HEIGHT / 2, options.geom.topPhase);
  for (let i = 0; i < 3; i += 1) nodes[i].fixed = true;

  const members: TtMember[] = [];
  const add = (a: number, b: number, kind: 'strut' | 'cord', rest: number) => {
    members.push({ a, b, kind, rest });
  };
  const dist = (a: number, b: number) => len(sub(nodes[a].p, nodes[b].p));

  // Three struts: the diagonals of the prism's side faces.
  for (let i = 0; i < 3; i += 1) {
    const j = (i + options.geom.strutOffset) % 3;
    add(3 + i, j, 'strut', dist(3 + i, j));
  }
  // Nine cords: three top, three base, three uprights.
  const pre = options.prestress;
  for (let i = 0; i < 3; i += 1) {
    const j = (i + 1) % 3;
    add(3 + i, 3 + j, 'cord', dist(3 + i, 3 + j) * pre);
    add(i, j, 'cord', dist(i, j) * pre);
    add(3 + i, i, 'cord', dist(3 + i, i) * pre);
  }
  return {
    options,
    nodes,
    members,
    held: -1,
    holdAt: { x: 0, y: 0, z: 0 },
    t: 0,
    version: 0,
    touching: false,
  };
}

export function createTensegrity(options?: Partial<TtOptions>): TtState {
  return assemble({ ...TT_DEFAULTS, ...options });
}

export function ttSetOptions(s: TtState, options: Partial<TtOptions>) {
  const next = { ...s.options, ...options };
  // Cord rest lengths depend on the prestress, so rebuild them in place.
  if (options.prestress !== undefined && options.prestress !== s.options.prestress) {
    const fresh = assemble(next);
    for (let i = 0; i < s.members.length; i += 1) {
      if (s.members[i].kind === 'cord') s.members[i].rest = fresh.members[i].rest;
    }
  }
  s.options = next;
  s.version += 1;
}

export function ttReset(s: TtState) {
  const fresh = assemble(s.options);
  s.nodes = fresh.nodes;
  s.members = fresh.members;
  s.held = -1;
  s.touching = false;
  s.t += 1;
  s.version += 1;
}

/** Grab the nearest top node to a world point, for a drag. */
export function ttGrab(s: TtState, at: V3, maxDist = 90): boolean {
  let best = -1;
  let bestD = maxDist;
  for (let i = 3; i < 6; i += 1) {
    const d = len(sub(s.nodes[i].p, at));
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) return false;
  s.held = best;
  s.holdAt = { ...s.nodes[best].p };
  s.touching = true;
  s.version += 1;
  return true;
}

/** Pull the held node to a new world point. Soft-clamped so a hard drag never
    snaps: the reachable box is a smooth ceiling, not a wall. */
export function ttDragTo(s: TtState, at: V3) {
  if (s.held < 0) return;
  const soft = (v: number, lim: number) => lim * Math.tanh(v / lim);
  s.holdAt = { x: soft(at.x, 120), y: soft(at.y + TT_HEIGHT / 2, 96) + 0, z: soft(at.z, 96) };
  s.version += 1;
}

export function ttRelease(s: TtState) {
  s.held = -1;
  s.touching = false;
  s.version += 1;
}

const SUB = 1 / 360;

/** One physics substep: integrate, then project the constraints. */
function substep(s: TtState, dt: number) {
  const { nodes, members, options } = s;
  for (const n of nodes) {
    if (n.fixed) continue;
    n.v.y += GRAVITY * dt;
    const damp = Math.exp(-0.9 * dt);
    n.v.x *= damp;
    n.v.y *= damp;
    n.v.z *= damp;
    n.p.x += n.v.x * dt;
    n.p.y += n.v.y * dt;
    n.p.z += n.v.z * dt;
  }
  if (s.held >= 0) {
    // Critically damped follow, so the platform tracks the finger and never
    // overshoots or buzzes at the end of a fast drag.
    const n = nodes[s.held];
    const kp = 1400;
    const kd = 2 * Math.sqrt(kp);
    n.v.x += (s.holdAt.x - n.p.x) * kp * dt - n.v.x * kd * dt;
    n.v.y += (s.holdAt.y - n.p.y) * kp * dt - n.v.y * kd * dt;
    n.v.z += (s.holdAt.z - n.p.z) * kp * dt - n.v.z * kd * dt;
    n.p.x += n.v.x * dt;
    n.p.y += n.v.y * dt;
    n.p.z += n.v.z * dt;
  }

  const iters = 5;
  for (let it = 0; it < iters; it += 1) {
    for (const m of members) {
      const a = nodes[m.a];
      const b = nodes[m.b];
      const d = sub(b.p, a.p);
      const l = len(d) || 1e-6;
      const wa = a.fixed ? 0 : 1;
      const wb = b.fixed ? 0 : 1;
      const wsum = wa + wb;
      if (wsum === 0) continue;
      if (m.kind === 'strut') {
        const c = l - m.rest;
        const corr = c / wsum;
        const u = { x: d.x / l, y: d.y / l, z: d.z / l };
        if (wa) {
          a.p.x += u.x * corr * wa;
          a.p.y += u.y * corr * wa;
          a.p.z += u.z * corr * wa;
        }
        if (wb) {
          b.p.x -= u.x * corr * wb;
          b.p.y -= u.y * corr * wb;
          b.p.z -= u.z * corr * wb;
        }
      } else if (l > m.rest) {
        // One-sided: a cord pulls, it never pushes.
        const alpha = options.compliance / (dt * dt);
        const c = l - m.rest;
        const corr = c / (wsum + alpha);
        const u = { x: d.x / l, y: d.y / l, z: d.z / l };
        if (wa) {
          a.p.x += u.x * corr * wa;
          a.p.y += u.y * corr * wa;
          a.p.z += u.z * corr * wa;
        }
        if (wb) {
          b.p.x -= u.x * corr * wb;
          b.p.y -= u.y * corr * wb;
          b.p.z -= u.z * corr * wb;
        }
      }
    }
  }
}

/** Advance the table. Fixed substeps so the picture is the same at any frame rate. */
export function stepTensegrity(s: TtState, dt: number) {
  const d = clamp(dt, 0, 0.05);
  if (!(d > 0)) return;
  const steps = Math.max(1, Math.min(18, Math.round(d / SUB)));
  const h = d / steps;
  for (let i = 0; i < steps; i += 1) substep(s, h);
  s.t += d;
  s.version += 1;
}

/** Cord tensions and strut loads, in the solver's own units. Positive cord
    tension means the cord is pulling; positive strut load means compression. */
export function ttLoads(s: TtState) {
  let cordTension = 0;
  let cordMin = Infinity;
  let cordMax = 0;
  let strutLoad = 0;
  for (const m of s.members) {
    const a = s.nodes[m.a].p;
    const b = s.nodes[m.b].p;
    const l = len(sub(b, a));
    if (m.kind === 'cord') {
      const t = Math.max(0, l - m.rest);
      cordTension += t;
      cordMin = Math.min(cordMin, t);
      cordMax = Math.max(cordMax, t);
    } else {
      strutLoad += Math.max(0, m.rest - l);
    }
  }
  return { cordTension, cordMin: cordMin === Infinity ? 0 : cordMin, cordMax, strutLoad };
}

export type TtGrad =
  | { lin: [number, number, number, number]; stops: [number, string][] }
  | { rad: [number, number, number]; stops: [number, string][] };

export type TtMark = {
  d: string;
  fill?: string | TtGrad;
  stroke?: string;
  sw?: number;
  alpha?: number;
  op?: 'source-over' | 'lighter';
  cap?: 'butt' | 'round';
};

/** Project a world point to card coordinates. */
export function ttProject(p: V3): { x: number; y: number; s: number; z: number } {
  return project(p);
}

/** The world point that appears at a card coordinate, at a given depth. */
export function ttUnproject(sx: number, sy: number, depth: number): V3 {
  const k = FOCAL / (CAM_Z - depth);
  const x1 = (sx - TT_W / 2) / k;
  const y1 = -(sy - TT_H * 0.5) / k;
  const cp = Math.cos(PITCH);
  const sp = Math.sin(PITCH);
  const y = y1 * cp + depth * sp;
  const z1 = -y1 * sp + depth * cp;
  const cy = Math.cos(YAW);
  const sy2 = Math.sin(YAW);
  return { x: x1 * cy - z1 * sy2, y, z: x1 * sy2 + z1 * cy };
}

/** Grab the top node nearest a card coordinate. */
export function ttPick(s: TtState, sx: number, sy: number, maxPx = 90): boolean {
  let best = -1;
  let bestD = maxPx;
  for (let i = 3; i < 6; i += 1) {
    const p = project(s.nodes[i].p);
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) return false;
  s.held = best;
  s.holdAt = { ...s.nodes[best].p };
  s.touching = true;
  s.version += 1;
  return true;
}

/** Drag the held node to a card coordinate, keeping its depth. */
export function ttDragScreen(s: TtState, sx: number, sy: number) {
  if (s.held < 0) return;
  const depth = project(s.nodes[s.held].p).z;
  ttDragTo(s, ttUnproject(sx, sy, depth));
}

export type TtScene = { marks: TtMark[]; version: number; held: number };

/* ---------------------------------------------------------------- projection */

const PITCH = 20 * DEG;
const YAW = -22 * DEG;
const CAM_Z = 430;
const FOCAL = 730;

type P2 = { x: number; y: number; s: number; z: number };

function project(p: V3): P2 {
  // Yaw, then pitch, then a perspective divide about the card centre.
  const cy = Math.cos(YAW);
  const sy = Math.sin(YAW);
  const x1 = p.x * cy + p.z * sy;
  const z1 = -p.x * sy + p.z * cy;
  const cp = Math.cos(PITCH);
  const sp = Math.sin(PITCH);
  const y1 = p.y * cp - z1 * sp;
  const z2 = p.y * sp + z1 * cp;
  const k = FOCAL / (CAM_Z - z2);
  return { x: TT_W / 2 + x1 * k, y: TT_H * 0.52 - y1 * k, s: k, z: z2 };
}

const f2 = (n: number) => n.toFixed(2);

function polyPath(pts: [number, number][], r = 6): string {
  const n = pts.length;
  const parts: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const v1 = { x: p1[0] - p0[0], y: p1[1] - p0[1] };
    const v2 = { x: p2[0] - p1[0], y: p2[1] - p1[1] };
    const l1 = Math.hypot(v1.x, v1.y) || 1;
    const l2 = Math.hypot(v2.x, v2.y) || 1;
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const a = { x: p1[0] - (v1.x / l1) * rr, y: p1[1] - (v1.y / l1) * rr };
    const b = { x: p1[0] + (v2.x / l2) * rr, y: p1[1] + (v2.y / l2) * rr };
    parts.push(`${i === 0 ? 'M' : 'L'} ${f2(a.x)} ${f2(a.y)}`);
    parts.push(`Q ${f2(p1[0])} ${f2(p1[1])} ${f2(b.x)} ${f2(b.y)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

/** A rounded quad between two projected points with a given half-width. */
function bandPath(a: P2, b: P2, half: number): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  const p = [
    [a.x + nx * half, a.y + ny * half],
    [b.x + nx * half, b.y + ny * half],
    [b.x - nx * half, b.y - ny * half],
    [a.x - nx * half, a.y - ny * half],
  ] as [number, number][];
  return polyPath(p, Math.min(half, l / 2));
}

/** The studio key light in world space: upper left, slightly toward the camera. */
const LIGHT: V3 = { x: -0.418, y: 0.796, z: 0.438 };

function cross(a: V3, b: V3): V3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function unit(a: V3): V3 {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

/** Cool steel in rgb units, kept a touch blue the way brushed metal reads. */
function steel(v: number): string {
  const r = Math.round(clamp(v * 0.95, 0, 255));
  const g = Math.round(clamp(v * 0.98, 0, 255));
  const b = Math.round(clamp(v * 1.06, 0, 255));
  return `rgb(${r},${g},${b})`;
}

/** Deterministic per-streak jitter, so the brush grain is not a stripe pattern. */
function grain(i: number): number {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** A line through `c` along `u` at an offset along `v`, clipped to a triangle. */
function clipToTri(
  c: { x: number; y: number },
  u: { x: number; y: number },
  v: { x: number; y: number },
  off: number,
  tri: [number, number][],
): [[number, number], [number, number]] | null {
  const px = c.x + v.x * off;
  const py = c.y + v.y * off;
  const gx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
  const gy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
  let lo = -4000;
  let hi = 4000;
  for (let i = 0; i < 3; i += 1) {
    const a = tri[i];
    const b = tri[(i + 1) % 3];
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    if (nx * (gx - a[0]) + ny * (gy - a[1]) < 0) {
      nx = -nx;
      ny = -ny;
    }
    const da = nx * (px - a[0]) + ny * (py - a[1]);
    const du = nx * u.x + ny * u.y;
    if (Math.abs(du) < 1e-6) {
      if (da < 0) return null;
    } else {
      const t = -da / du;
      if (du > 0) lo = Math.max(lo, t);
      else hi = Math.min(hi, t);
      if (lo > hi) return null;
    }
  }
  return [
    [px + u.x * lo, py + u.y * lo],
    [px + u.x * hi, py + u.y * hi],
  ];
}

/** Polished tube: a narrow hot band with a dark body either side of it. */
function strutFill(a: P2, b: P2) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const w = STRUT_R * ((a.s + b.s) / 2) * 2;
  return {
    lin: [mx + nx * w, my + ny * w, mx - nx * w, my - ny * w] as [number, number, number, number],
    stops: [
      [0, '#0a0d13'],
      [0.10, '#2b323d'],
      [0.19, '#c9d5e8'],
      [0.25, '#78849a'],
      [0.36, '#282e37'],
      [0.62, '#191e26'],
      [0.85, '#0a0d12'],
      [1, '#030508'],
    ] as [number, string][],
  };
}

export function ttScene(s: TtState): TtScene {
  const marks: TtMark[] = [];
  const { showFloor } = s.options;
  const P = s.nodes.map((n) => project(n.p));

  // Backdrop: a pale studio, paper wall over a lit floor, so the steel reads against it.
  marks.push({ d: `M 0 0 H ${TT_W} V ${TT_H} H 0 Z`, fill: '#fbf9f3' });
  marks.push({
    d: `M 0 0 H ${TT_W} V ${TT_H} H 0 Z`,
    fill: {
      lin: [0, 0, 0, TT_H],
      stops: [
        [0, '#fdfbf5'],
        [0.45, '#f6f2e8'],
        [1, '#e9e3d5'],
      ],
    },
  });

  const topMid = { x: 0, y: TT_HEIGHT / 2, z: 0 };
  const pTop = project(topMid);
  marks.push({
    d: `M ${f2(pTop.x - 190)} ${f2(pTop.y)} A 190 190 0 1 0 ${f2(pTop.x + 190)} ${f2(pTop.y)} A 190 190 0 1 0 ${f2(pTop.x - 190)} ${f2(pTop.y)} Z`,
    fill: {
      rad: [pTop.x, pTop.y - 30, 200],
      stops: [
        [0, 'rgba(126,158,210,0.16)'],
        [0.55, 'rgba(110,140,190,0.07)'],
        [1, 'rgba(110,140,190,0)'],
      ],
    },
    op: 'lighter',
  });

  if (showFloor) {
    const baseY = project({ x: 0, y: -TT_HEIGHT / 2 - PLATE, z: 0 });
    // Contact shadow under the base, and the top platform's shadow on the floor.
    for (const [rx, ry, a] of [
      [120, 30, 0.22],
      [92, 22, 0.26],
      [64, 15, 0.30],
      [42, 10, 0.34],
    ]) {
      marks.push({
        d: `M ${f2(baseY.x - rx)} ${f2(baseY.y)} A ${rx} ${ry} 0 1 0 ${f2(baseY.x + rx)} ${f2(baseY.y)} A ${rx} ${ry} 0 1 0 ${f2(baseY.x - rx)} ${f2(baseY.y)} Z`,
        fill: '#6b6455',
        alpha: a,
      });
    }
    const topCentre = s.nodes.slice(3).reduce(
      (acc, n) => ({ x: acc.x + n.p.x / 3, y: acc.y + n.p.y / 3, z: acc.z + n.p.z / 3 }),
      { x: 0, y: 0, z: 0 },
    );
    const shadow = project({ x: topCentre.x * 0.9, y: -TT_HEIGHT / 2 - PLATE + 2, z: topCentre.z * 0.9 });
    const lift = clamp((topCentre.y + TT_HEIGHT / 2) / TT_HEIGHT, 0, 1.4);
    for (const [rx, ry, a] of [
      [78, 26, 0.10],
      [56, 19, 0.12],
    ]) {
      marks.push({
        d: `M ${f2(shadow.x - rx)} ${f2(shadow.y)} A ${rx} ${ry} 0 1 0 ${f2(shadow.x + rx)} ${f2(shadow.y)} A ${rx} ${ry} 0 1 0 ${f2(shadow.x - rx)} ${f2(shadow.y)} Z`,
        fill: '#6b6455',
        alpha: a * clamp(1.2 - lift * 0.35, 0.3, 1),
      });
    }
  }

  // Depth-sorted solids: the two plates, three struts, nine cords.
  type Item = { z: number; draw: () => void };
  const items: Item[] = [];

  const plate = (idx: number[], bright: number, thick: number) => {
    const top = idx.map((i) => P[i]);
    const zc = top.reduce((a, p) => a + p.z, 0) / top.length;
    const dy = thick * ((top[0].s + top[1].s + top[2].s) / 3);
    const face = top.map((p) => [p.x, p.y] as [number, number]);
    const side = top.map((p) => [p.x, p.y + dy] as [number, number]);
    const cx = (face[0][0] + face[1][0] + face[2][0]) / 3;
    const cy = (face[0][1] + face[1][1] + face[2][1]) / 3;
    const R = Math.max(...face.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));

    // How hard the key light hits the plate, from its own normal, so the shading
    // follows the plate as it tilts.
    const w0 = s.nodes[idx[0]].p;
    const w1 = s.nodes[idx[1]].p;
    const w2 = s.nodes[idx[2]].p;
    let nrm = unit(cross(sub(w1, w0), sub(w2, w0)));
    if (nrm.y < 0) nrm = { x: -nrm.x, y: -nrm.y, z: -nrm.z };
    const ndl = clamp(nrm.x * LIGHT.x + nrm.y * LIGHT.y + nrm.z * LIGHT.z, 0, 1);
    const grazing = clamp(1 - Math.abs(nrm.z), 0, 1);

    // Screen direction of the light, so the lit side of the plate is the bright one.
    const wc = { x: (w0.x + w1.x + w2.x) / 3, y: (w0.y + w1.y + w2.y) / 3, z: (w0.z + w1.z + w2.z) / 3 };
    const pc = project(wc);
    const pl = project({ x: wc.x + LIGHT.x * 14, y: wc.y + LIGHT.y * 14, z: wc.z + LIGHT.z * 14 });
    const lx0 = pl.x - pc.x;
    const ly0 = pl.y - pc.y;
    const ll = Math.hypot(lx0, ly0) || 1;
    const lx = lx0 / ll;
    const ly = ly0 / ll;

    // The brush runs along one plate edge; the shading ramp runs across it.
    const ex0 = face[1][0] - face[0][0];
    const ey0 = face[1][1] - face[0][1];
    const el0 = Math.hypot(ex0, ey0) || 1;
    const u = { x: ex0 / el0, y: ey0 / el0 };
    let v = { x: -u.y, y: u.x };
    if (v.x * lx + v.y * ly < 0) v = { x: -v.x, y: -v.y };

    // Mid tone of the plate in rgb units: bright metal, darker where the light grazes off.
    const mid = bright * (82 + 74 * ndl);
    const bandI = clamp(mid * 1.35 + 35, 0, 250);
    const tBand = clamp(0.60 + 0.3 * (1 - ndl) - 0.1 * grazing, 0.58, 0.86);

    items.push({
      z: zc,
      draw: () => {
        // Thickness first, each side shaded by which way it turns.
        for (let i = 0; i < 3; i += 1) {
          const a = face[i];
          const b = face[(i + 1) % 3];
          const a2 = side[i];
          const b2 = side[(i + 1) % 3];
          let nx = -(b[1] - a[1]);
          let ny = b[0] - a[0];
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl;
          ny /= nl;
          if (nx * (cx - a[0]) + ny * (cy - a[1]) < 0) {
            nx = -nx;
            ny = -ny;
          }
          const lam = clamp(0.5 + 0.5 * (nx * lx + ny * ly), 0, 1);
          marks.push({
            d: `M ${f2(a[0])} ${f2(a[1])} L ${f2(b[0])} ${f2(b[1])} L ${f2(b2[0])} ${f2(b2[1])} L ${f2(a2[0])} ${f2(a2[1])} Z`,
            fill: {
              lin: [a[0], a[1], a2[0], a2[1]],
              stops: [
                [0, steel(mid * (0.30 + 0.52 * lam))],
                [1, steel(mid * 0.20)],
              ],
            },
          });
        }

        // The brushed top face: dark body, a narrow specular band on the lit side.
        marks.push({
          d: polyPath(face, 9),
          fill: {
            lin: [cx - v.x * R, cy - v.y * R, cx + v.x * R, cy + v.y * R],
            stops: [
              [0, steel(mid * 0.34)],
              [0.20, steel(mid * 0.58)],
              [0.42, steel(mid * 0.84)],
              [tBand - 0.13, steel(mid * 0.97)],
              [tBand - 0.05, steel(mid * 1.04)],
              [tBand, `rgb(${Math.round(bandI)},${Math.round(Math.min(255, bandI + 5))},${Math.round(Math.min(255, bandI + 14))})`],
              [Math.min(0.96, tBand + 0.05), steel(mid * 1.0)],
              [1, steel(mid * 0.60)],
            ],
          },
        });

        // Brush grain: fine streaks along the plate, clipped to the face.
        const streakN = 18;
        for (let k = 0; k < streakN; k += 1) {
          const off = (-0.94 + (1.88 * (k + 0.5)) / streakN) * R;
          const seg = clipToTri({ x: cx, y: cy }, u, v, off, face);
          if (!seg) continue;
          const g = grain(k);
          marks.push({
            d: `M ${f2(seg[0][0])} ${f2(seg[0][1])} L ${f2(seg[1][0])} ${f2(seg[1][1])}`,
            stroke: g > 0.5 ? `rgba(240,247,255,${f2(0.04 + 0.09 * g)})` : `rgba(6,10,16,${f2(0.03 + 0.07 * g)})`,
            sw: 0.6 + 0.5 * g,
            cap: 'butt',
          });
        }

        // Edges: hot where the plate turns into the light, dark away from it.
        for (let i = 0; i < 3; i += 1) {
          const a = face[i];
          const b = face[(i + 1) % 3];
          let nx = -(b[1] - a[1]);
          let ny = b[0] - a[0];
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl;
          ny /= nl;
          if (nx * (cx - a[0]) + ny * (cy - a[1]) < 0) {
            nx = -nx;
            ny = -ny;
          }
          const lam = nx * lx + ny * ly;
          marks.push({
            d: `M ${f2(a[0])} ${f2(a[1])} L ${f2(b[0])} ${f2(b[1])}`,
            stroke: lam > 0.15 ? `rgba(240,247,255,${f2(0.15 + 0.30 * lam)})` : 'rgba(4,7,12,0.45)',
            sw: lam > 0.15 ? 1.0 + 0.4 * lam : 1.0,
            cap: 'butt',
          });
        }
        marks.push({ d: polyPath(side, 9), stroke: 'rgba(128,142,166,0.16)', sw: 0.8 });
      },
    });
  };

  plate([0, 1, 2], 0.82, PLATE);
  plate([3, 4, 5], 1.12, PLATE);

  for (const m of s.members) {
    const a = P[m.a];
    const b = P[m.b];
    const zc = (a.z + b.z) / 2;
    if (m.kind === 'strut') {
      items.push({
        z: zc,
        draw: () => {
          const half = STRUT_R * ((a.s + b.s) / 2);
          marks.push({ d: bandPath(a, b, half), fill: strutFill(a, b) });
          marks.push({ d: bandPath(a, b, half * 0.20), fill: 'rgba(255,255,255,0.34)' });
          marks.push({ d: bandPath(a, b, half), stroke: 'rgba(18,22,30,0.55)', sw: 0.8 });
          for (const p of [a, b]) {
            marks.push({
              d: `M ${f2(p.x - half)} ${f2(p.y)} A ${half} ${half * 0.62} 0 1 0 ${f2(p.x + half)} ${f2(p.y)} A ${half} ${half * 0.62} 0 1 0 ${f2(p.x - half)} ${f2(p.y)} Z`,
              fill: {
                rad: [p.x - half * 0.3, p.y - half * 0.35, half * 1.5],
                stops: [
                  [0, '#cfd9e8'],
                  [0.5, '#8e99ab'],
                  [1, '#2b323c'],
                ],
              },
              alpha: 0.95,
            });
            marks.push({
              d: `M ${f2(p.x - half)} ${f2(p.y)} A ${half} ${half * 0.62} 0 1 0 ${f2(p.x + half)} ${f2(p.y)} A ${half} ${half * 0.62} 0 1 0 ${f2(p.x - half)} ${f2(p.y)} Z`,
              stroke: 'rgba(6,9,14,0.55)',
              sw: 0.8,
            });
          }
        },
      });
    } else {
      items.push({
        z: zc,
        draw: () => {
          const w = 1.9 * ((a.s + b.s) / 2);
          marks.push({ d: `M ${f2(a.x)} ${f2(a.y)} L ${f2(b.x)} ${f2(b.y)}`, stroke: 'rgba(6,9,14,0.95)', sw: w + 1.8, cap: 'round' });
          marks.push({ d: `M ${f2(a.x)} ${f2(a.y)} L ${f2(b.x)} ${f2(b.y)}`, stroke: '#98a6bb', sw: w, cap: 'round' });
          marks.push({ d: `M ${f2(a.x - w * 0.3)} ${f2(a.y - w * 0.3)} L ${f2(b.x - w * 0.3)} ${f2(b.y - w * 0.3)}`, stroke: 'rgba(252,255,255,0.92)', sw: Math.max(0.8, w * 0.46), cap: 'round' });
        },
      });
    }
  }

  items.sort((p, q) => p.z - q.z);
  for (const it of items) it.draw();

  // Held node: a small ring so the grab point reads.
  if (s.held >= 0) {
    const p = P[s.held];
    marks.push({
      d: `M ${f2(p.x - 11)} ${f2(p.y)} A 11 11 0 1 0 ${f2(p.x + 11)} ${f2(p.y)} A 11 11 0 1 0 ${f2(p.x - 11)} ${f2(p.y)} Z`,
      stroke: 'rgba(190,214,255,0.85)',
      sw: 1.4,
    });
  }

  return { marks, version: s.version, held: s.held };
}

export function ttStats(s: TtState) {
  const top = s.nodes.slice(3).reduce(
    (acc, n) => ({ x: acc.x + n.p.x / 3, y: acc.y + n.p.y / 3, z: acc.z + n.p.z / 3 }),
    { x: 0, y: 0, z: 0 },
  );
  const loads = ttLoads(s);
  return {
    /** How far the floating platform sits above its assembled height, in points. */
    lift: top.y + TT_HEIGHT / 2,
    sway: Math.hypot(top.x, top.z),
    tension: loads.cordTension,
    strut: loads.strutLoad,
    slack: loads.cordMin,
    held: s.held >= 0,
    touching: s.touching,
    still: smooth(1 - Math.min(1, s.t)),
  };
}
