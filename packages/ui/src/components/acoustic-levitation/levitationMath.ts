/* Acoustic Levitation: beads held in an ultrasonic standing wave.
   Pure TypeScript solver and optical model, no rendering dependencies.
   The cavity between a transducer face and a reflector carries a standing
   pressure wave; each bead feels the Gor'kov radiation force from that field,
   its own weight and Stokes drag, and settles at a pressure node. */

export const AL_W = 320;
export const AL_H = 440;

/** Top face of the transducer, scene px. */
export const AL_FACE_Y = 372;
/** Travel of the reflector's lower face, scene px. */
export const AL_PLATE_MIN_Y = 82;
export const AL_PLATE_MAX_Y = 300;

export const AL_PX_PER_M = 12500;
export const AL_C = 343;
export const AL_RHO0 = 1.2;
export const AL_MU = 1.8e-5;
export const AL_G = 9.81;
/** Pressure amplitude at resonance, Pa (about 172 dB SPL). */
export const AL_P0 = 8000;
export const AL_Q = 8;
/** The pressure node sits this fraction of a wavelength below the metal face. */
export const AL_NODE_OFFSET = 0.16;
export const AL_STEP = 1 / 12000;
/** Streaming adds drag on top of Stokes drag. */
export const AL_STREAM = 2.5;

export const AL_FREQS = [24000, 28000, 33500];

export type AlMaterial = "steel" | "glass" | "foam";

export const AL_MATERIALS: Record<AlMaterial, { rho: number; cp: number; a: number; label: string }> = {
  steel: { rho: 7850, cp: 5900, a: 0.00022, label: "steel" },
  glass: { rho: 2500, cp: 5600, a: 0.00036, label: "glass" },
  foam: { rho: 30, cp: 900, a: 0.0005, label: "foam" },
};

export type AlBead = {
  /** Fixed column, scene px. */
  x: number;
  /** Height of the centre above the transducer face, metres. */
  y: number;
  /** Vertical velocity, metres per second, positive up. */
  v: number;
  mat: AlMaterial;
  a: number;
  r: number;
};

export type AlSim = {
  beads: AlBead[];
  /** Reflector lower face, scene px. */
  plateY: number;
  plateTarget: number;
  f: number;
  t: number;
  seed: number;
};

export type AlGrad = {
  radial?: boolean;
  x0: number;
  y0: number;
  radius?: number;
  x1?: number;
  y1?: number;
  stops: [number, string][];
};

export type AlMark =
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string | AlGrad; stroke?: string; sw?: number; alpha?: number }
  | { k: "circ"; x: number; y: number; r: number; fill?: string | AlGrad; stroke?: string; sw?: number; alpha?: number }
  | { k: "path"; d: string; fill?: string | AlGrad; stroke?: string | AlGrad; sw?: number; alpha?: number }
  | { k: "line"; a: { x: number; y: number }; b: { x: number; y: number }; w: number; color: string; alpha?: number };

export type AlScene = { marks: AlMark[]; amp: number; nodes: number[]; traps: number[] };

const TAU = Math.PI * 2;

function mulberry(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function alWave(sim: AlSim) {
  const lambda = AL_C / sim.f;
  const k = TAU / lambda;
  return { lambda, k };
}

export function alGap(sim: AlSim) {
  return (AL_FACE_Y - sim.plateY) / AL_PX_PER_M;
}

/** Odd mode number whose quarter-wave resonance sits closest to the cavity
    and still fits inside the reflector's travel. */
export function alMode(sim: AlSim) {
  const { lambda } = alWave(sim);
  let best = 1;
  let bestGap = Infinity;
  for (let n = 1; n <= 25; n += 2) {
    const plate = AL_FACE_Y - ((n * lambda) / 4) * AL_PX_PER_M;
    if (plate < AL_PLATE_MIN_Y || plate > AL_PLATE_MAX_Y) continue;
    const away = Math.abs(plate - sim.plateY);
    if (away < bestGap) {
      bestGap = away;
      best = n;
    }
  }
  return best;
}

/** Pressure amplitude the cavity sustains at this length, Pa. */
export function alAmplitude(sim: AlSim) {
  const { lambda } = alWave(sim);
  const delta = alGap(sim) - (alMode(sim) * lambda) / 4;
  return AL_P0 / (1 + Math.pow((2 * AL_Q * delta) / lambda, 2));
}

function contrast(mat: AlMaterial) {
  const m = AL_MATERIALS[mat];
  const f1 = 1 - (AL_RHO0 * AL_C * AL_C) / (m.rho * m.cp * m.cp);
  const f2 = (2 * (m.rho - AL_RHO0)) / (2 * m.rho + AL_RHO0);
  return { f1, f2, sum: f1 / 4 + (3 * f2) / 4 };
}

export function alBeadMass(bead: AlBead) {
  return AL_MATERIALS[bead.mat].rho * (4 / 3) * Math.PI * Math.pow(bead.a, 3);
}

/** Peak Gor'kov force on the bead, N. */
export function alPeakForce(sim: AlSim, bead: AlBead) {
  const { k } = alWave(sim);
  const v = (4 / 3) * Math.PI * Math.pow(bead.a, 3);
  const p0 = alAmplitude(sim);
  const kk = (v * p0 * p0) / (AL_RHO0 * AL_C * AL_C);
  return kk * k * contrast(bead.mat).sum;
}

/** Peak acoustic force against the bead's weight. Above 1 the bead can be held. */
export function alTrapRatio(sim: AlSim, bead: AlBead) {
  return alPeakForce(sim, bead) / (alBeadMass(bead) * AL_G);
}

/** Upward force on the bead at its current height, N. */
export function alAcoustic(sim: AlSim, bead: AlBead) {
  const { k, lambda } = alWave(sim);
  const v = (4 / 3) * Math.PI * Math.pow(bead.a, 3);
  const p0 = alAmplitude(sim);
  const kk = (v * p0 * p0) / (AL_RHO0 * AL_C * AL_C);
  return -kk * k * contrast(bead.mat).sum * Math.sin(2 * k * (bead.y - AL_NODE_OFFSET * lambda));
}

/** Pressure node heights above the face, metres. Dense beads sit here. */
export function alNodes(sim: AlSim) {
  const { lambda } = alWave(sim);
  const gap = alGap(sim);
  const out: number[] = [];
  for (let y = AL_NODE_OFFSET * lambda; y < gap; y += lambda / 2) out.push(y);
  return out;
}

/** Heights at which the pressure is largest, metres. */
export function alAntinodes(sim: AlSim) {
  const { lambda } = alWave(sim);
  const gap = alGap(sim);
  const out: number[] = [];
  for (let y = AL_NODE_OFFSET * lambda + lambda / 4; y < gap; y += lambda / 2) out.push(y);
  return out;
}

function makeBead(x: number, mat: AlMaterial, y: number): AlBead {
  const m = AL_MATERIALS[mat];
  return { x, y, v: 0, mat, a: m.a, r: m.a * AL_PX_PER_M };
}

export const AL_LAYOUT: { x: number; mat: AlMaterial; row: number }[] = [
  { x: 136, mat: "steel", row: 0 },
  { x: 184, mat: "steel", row: 0 },
  { x: 136, mat: "glass", row: 1 },
  { x: 184, mat: "glass", row: 1 },
  { x: 136, mat: "foam", row: 2 },
  { x: 184, mat: "foam", row: 2 },
];

export function alCreate(seed = 1): AlSim {
  const sim: AlSim = {
    beads: [],
    plateY: 0,
    plateTarget: 0,
    f: 28000,
    t: 0,
    seed,
  };
  alReset(sim, seed);
  return sim;
}

export function alReset(sim: AlSim, seed = sim.seed) {
  sim.f = 28000;
  sim.t = 0;
  sim.seed = seed;
  sim.plateTarget = AL_FACE_Y - (7 * (AL_C / sim.f)) / 4 * AL_PX_PER_M;
  sim.plateY = sim.plateTarget;
  alSeat(sim, seed);
}

/** Put every bead at the height its row settles to in the current field. */
export function alSeat(sim: AlSim, seed = sim.seed) {
  const rand = mulberry(seed);
  const nodes = alNodes(sim);
  const { k } = alWave(sim);
  sim.beads = AL_LAYOUT.map((slot) => {
    const bead = makeBead(slot.x, slot.mat, 0);
    const node = nodes[Math.min(slot.row, nodes.length - 1)];
    const ratio = alTrapRatio(sim, bead);
    const sag = ratio > 1 ? Math.asin(1 / ratio) / (2 * k) : 0;
    bead.y = Math.max(bead.a, node - sag + (rand() - 0.5) * 0.0002);
    return bead;
  });
}

export function alSetPlate(sim: AlSim, y: number) {
  sim.plateTarget = Math.max(AL_PLATE_MIN_Y, Math.min(AL_PLATE_MAX_Y, y));
}

export function alSetFrequency(sim: AlSim, f: number) {
  sim.f = f;
}

export function alNextFrequency(sim: AlSim) {
  const i = AL_FREQS.indexOf(sim.f);
  return AL_FREQS[(i + 1) % AL_FREQS.length];
}

/** Step to the next frequency and put the cavity back on its nearest resonance. */
export function alCycleFrequency(sim: AlSim) {
  sim.f = alNextFrequency(sim);
  sim.plateTarget = Math.max(AL_PLATE_MIN_Y, Math.min(AL_PLATE_MAX_Y, alTunePlate(sim)));
  sim.plateY = sim.plateTarget;
  alSeat(sim);
}

/** Plate position that puts the cavity back on a quarter-wave resonance. */
export function alTunePlate(sim: AlSim) {
  const { lambda } = alWave(sim);
  const n = alMode(sim);
  return AL_FACE_Y - ((n * lambda) / 4) * AL_PX_PER_M;
}

export function alStep(sim: AlSim, dt: number) {
  const budget = Math.min(dt, 1 / 60);
  const ease = Math.min(1, budget * 22);
  sim.plateY += (sim.plateTarget - sim.plateY) * ease;
  const gap = alGap(sim);
  let left = budget;
  while (left > 1e-9) {
    const h = Math.min(AL_STEP, left);
    left -= h;
    for (const bead of sim.beads) {
      const m = alBeadMass(bead);
      const b = 6 * Math.PI * AL_MU * bead.a * AL_STREAM;
      const lift = alAcoustic(sim, bead);
      const weight = m * AL_G * (1 - AL_RHO0 / AL_MATERIALS[bead.mat].rho);
      bead.v = (bead.v + (h * (lift - weight)) / m) / (1 + (h * b) / m);
      bead.y += h * bead.v;
      if (bead.y < bead.a) {
        bead.y = bead.a;
        if (bead.v < 0) bead.v = -bead.v * 0.25;
      }
      const roof = gap - bead.a;
      if (bead.y > roof) {
        bead.y = roof;
        if (bead.v > 0) bead.v = -bead.v * 0.25;
      }
    }
    sim.t += h;
  }
}

export function alRun(sim: AlSim, seconds: number) {
  const steps = Math.max(1, Math.round(seconds / AL_STEP));
  for (let i = 0; i < steps; i++) alStep(sim, AL_STEP);
}

function plateYOf(sim: AlSim) {
  return sim.plateY;
}

function ellipse(cx: number, cy: number, rx: number, ry: number) {
  return `M${(cx - rx).toFixed(2)},${cy.toFixed(2)} a${rx},${ry} 0 1,0 ${(2 * rx).toFixed(2)},0 a${rx},${ry} 0 1,0 ${(-2 * rx).toFixed(2)},0`;
}

const BEAD_SKIN: Record<AlMaterial, string[]> = {
  steel: ["#9aa3ae", "#525a64", "#2b3138"],
  glass: ["#f2faf7", "#bcd9d0", "#7ba298"],
  foam: ["#ffffff", "#f2efe7", "#d5cfc1"],
};

export function alScene(sim: AlSim): AlScene {
  const { lambda } = alWave(sim);
  const amp = alAmplitude(sim);
  const factor = amp / AL_P0;
  const nodes = alNodes(sim);
  const anti = alAntinodes(sim);
  const marks: AlMark[] = [];
  const toY = (metres: number) => AL_FACE_Y - metres * AL_PX_PER_M;

  marks.push({
    k: "rect",
    x: 0,
    y: 0,
    w: AL_W,
    h: AL_H,
    r: 0,
    fill: { x0: 0, y0: 0, x1: 0, y1: AL_H, stops: [[0, "#f9f6ef"], [0.65, "#f2ede0"], [1, "#e8e1d0"]] },
  });

  marks.push({
    k: "path",
    d: ellipse(160, 400, 74, 13),
    fill: { radial: true, x0: 160, y0: 400, radius: 74, stops: [[0, "rgba(90,76,52,0.22)"], [0.6, "rgba(90,76,52,0.07)"], [1, "rgba(90,76,52,0)"]] },
  });

  const band = 5;
  const top = plateYOf(sim);
  marks.push({
    k: "rect",
    x: 112,
    y: top + 13,
    w: 96,
    h: Math.max(1, AL_FACE_Y - 6 - (top + 13)),
    r: 0,
    alpha: 0.32,
    fill: { x0: 112, y0: 0, x1: 208, y1: 0, stops: [[0, "rgba(126,146,176,0)"], [0.28, "rgba(126,146,176,0.45)"], [0.5, "rgba(126,146,176,1)"], [0.72, "rgba(126,146,176,0.45)"], [1, "rgba(126,146,176,0)"]] },
  });
  for (const y of anti) {
    const py = toY(y);
    const grow = 0.55 + 0.45 * Math.sin((Math.PI * y) / Math.max(1e-6, alGap(sim)));
    marks.push({
      k: "rect",
      x: 160 - 104 * grow,
      y: py - band / 2,
      w: 208 * grow,
      h: band,
      r: band / 2,
      alpha: 0.3 * factor,
      fill: { x0: 160 - 104 * grow, y0: py, x1: 160 + 104 * grow, y1: py, stops: [[0, "rgba(96,116,140,0)"], [0.5, "rgba(96,116,140,1)"], [1, "rgba(96,116,140,0)"]] },
    });
  }

  const plateY = sim.plateY;
  marks.push({ k: "rect", x: 146, y: 22, w: 28, h: 15, r: 4, fill: { x0: 146, y0: 0, x1: 174, y1: 0, stops: [[0, "#dfe5ea"], [0.5, "#c3cbd3"], [1, "#9aa4ae"]] }, stroke: "#8a939d", sw: 1 });
  marks.push({ k: "rect", x: 157, y: 34, w: 6, h: Math.max(1, plateY - 34), r: 2, fill: { x0: 157, y0: 0, x1: 163, y1: 0, stops: [[0, "#e6ebef"], [0.45, "#b6bfc8"], [1, "#8b949e"]] } });
  marks.push({ k: "rect", x: 108, y: plateY, w: 104, h: 13, r: 6, fill: { x0: 108, y0: 0, x1: 212, y1: 0, stops: [[0, "#eef2f6"], [0.35, "#cbd4dc"], [0.72, "#a3adb8"], [1, "#7f8994"]] } });
  marks.push({ k: "rect", x: 110, y: plateY + 1.4, w: 100, h: 2.4, r: 1.2, fill: "#ffffff", alpha: 0.6 });
  marks.push({ k: "rect", x: 108, y: plateY, w: 104, h: 13, r: 6, stroke: "#6f7883", sw: 1, alpha: 0.55 });
  marks.push({ k: "rect", x: 108, y: plateY + 11, w: 104, h: 2, r: 1, fill: "#5c646e", alpha: 0.35 });

  marks.push({ k: "rect", x: 104, y: 366, w: 112, h: 36, r: 8, fill: { x0: 104, y0: 0, x1: 216, y1: 0, stops: [[0, "#8a6c40"], [0.22, "#d3b382"], [0.55, "#b8925c"], [0.82, "#8a6c40"], [1, "#6b5330"]] } });
  marks.push({ k: "path", d: ellipse(160, 366, 56, 11), fill: { radial: true, x0: 152, y0: 360, radius: 74, stops: [[0, "#f0dcb4"], [0.55, "#d2b07a"], [1, "#a3804b"]] } });
  marks.push({ k: "path", d: ellipse(160, 366, 56, 11), stroke: "#6b5330", sw: 1.2, alpha: 0.6 });
  for (const ring of [42, 30, 18]) {
    marks.push({ k: "path", d: ellipse(160, 366, ring, (ring * 11) / 56), stroke: "#5f4a2a", sw: 1, alpha: 0.4 });
  }
  marks.push({ k: "rect", x: 104, y: 396, w: 112, h: 6, r: 3, fill: "#6b5330", alpha: 0.5 });

  for (const bead of sim.beads) {
    const py = toY(bead.y);
    const skin = BEAD_SKIN[bead.mat];
    const r = bead.r;
    marks.push({ k: "circ", x: bead.x, y: py, r: r * 1.02, fill: { radial: true, x0: bead.x - r * 0.38, y0: py - r * 0.42, radius: r * 1.75, stops: [[0, skin[0]], [0.55, skin[1]], [1, skin[2]]] } });
    marks.push({ k: "circ", x: bead.x, y: py, r, stroke: skin[2], sw: 0.8, alpha: 0.5 });
    marks.push({ k: "circ", x: bead.x - r * 0.34, y: py - r * 0.4, r: r * 0.26, fill: "#ffffff", alpha: 0.85 });
  }

  const traps = nodes.map((y) => toY(y));
  return { marks, amp, nodes: traps, traps };
}
