/* Orrery: the shared three.js scene. One model, two renderers.
 *
 * Nothing in here knows about React, the web or React Native. It builds a
 * THREE.Group and updates it from the mechanism in orreryMath.ts, so the web
 * preview and the native scene draw the same instrument: the same walnut base,
 * the same brass arms, the same gear wheels turning at the same ratios.
 *
 * A tabletop orrery is a geared model of the solar system. The crank turns the
 * sun wheel; each planet rides an arm on its own concentric tube, and the wheel
 * under each arm is geared to the crank so the arm carries the planet round at
 * (Earth year / planet period) turns per crank turn. Every moving part here is
 * driven by the one crank angle, so the picture cannot disagree with the
 * arithmetic in orreryMath.ts.
 */

import * as THREE from 'three';
import {
  OR_ORDER,
  TAU,
  orAngle,
  orMoonAngle,
  orTurns,
  type OrPlanet,
  type OrSim,
} from './orreryMath';

/** The instrument in world units: about 2.4 across, 1.1 tall. */
export const OR_BASE_R = 0.72;

/** How far each arm reaches from the column, in arm order. */
export const OR_ARM_R: Record<OrPlanet, number> = {
  mercury: 0.24,
  venus: 0.36,
  earth: 0.48,
  mars: 0.62,
  jupiter: 0.82,
  saturn: 1.0,
};

/** Real equatorial radii in km, so the balls are sized from the planets
 *  themselves rather than from taste. */
export const OR_RADIUS_KM: Record<OrPlanet, number> = {
  mercury: 2440,
  venus: 6052,
  earth: 6371,
  mars: 3390,
  jupiter: 69911,
  saturn: 58232,
};

/** The painted ball at the end of each arm.
 *
 *  A tabletop orrery cannot use the true ratios: Jupiter is eleven Earths
 *  across, so at this scale its ball would be wider than Mercury's whole
 *  orbit. These are the real radii compressed by a square root, which keeps
 *  the order and most of the difference (Jupiter 3.3 times the Earth, Saturn
 *  3.0, Mercury 0.62) while still fitting on an arm. The README says so. */
const OR_BALL_SCALE = 0.041 / Math.sqrt(6371);
export const OR_BALL_R = Object.fromEntries(
  (Object.keys(OR_RADIUS_KM) as OrPlanet[]).map((p) => [p, Math.sqrt(OR_RADIUS_KM[p]) * OR_BALL_SCALE]),
) as Record<OrPlanet, number>;

/** Each arm rides at its own height, so the arms pass over one another. */
export const OR_ARM_Y: Record<OrPlanet, number> = {
  mercury: 0.44,
  venus: 0.5,
  earth: 0.56,
  mars: 0.63,
  jupiter: 0.72,
  saturn: 0.81,
};


/** A small procedural texture drawn into a DataTexture, so the model needs no image files. */
function paintTexture(w: number, h: number, shade: (u: number, v: number) => [number, number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = shade(x / (w - 1), y / (h - 1));
      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Walnut: straight grain with a slow wave, so the drum reads as turned wood. */
function woodTexture() {
  return paintTexture(256, 256, (u, v) => {
    const wave = Math.sin((v * 9 + Math.sin(u * 5.5) * 0.6) * Math.PI) * 0.5 + 0.5;
    const fine = Math.sin((v * 61 + u * 2) * Math.PI) * 0.5 + 0.5;
    const t = 0.62 * wave + 0.38 * fine;
    return [96 + t * 56, 62 + t * 38, 34 + t * 22];
  });
}

/** The dial face: a graduated ring, month strokes and a fine engraved grid. */
function dialTexture() {
  const W = 512;
  return paintTexture(W, W, (u, v) => {
    const dx = u - 0.5;
    const dy = v - 0.5;
    const r = Math.sqrt(dx * dx + dy * dy) * 2;
    const a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
    let tone = 232;
    if (r > 0.5 && r < 0.78) {
      // the graduated ring
      const tick = Math.abs(((a * 360) % 5) - 0) < 0.6 ? 1 : 0;
      tone = tick ? 150 : 226;
      if (Math.abs(((a * 12) % 1) - 0) < 0.02) tone = 120;
    } else if (r > 0.78 && r < 0.8) {
      tone = 198;
    }
    return [tone, tone - 8, tone - 26];
  });
}


/** Surface maps for the painted balls.
 *
 *  These are drawn here rather than loaded, so the component stays a code-only
 *  package: each one carries that planet's own colour and its broad markings -
 *  Jupiter's belts and its spot, Mars' dark maria, Mercury's crater speckle,
 *  Earth's oceans and ice. They are not photographs, and the README says so. */
function planetTexture(p: OrPlanet) {
  const W = 192;
  const H = 96;
  const noise = (x: number, y: number, seed: number) => {
    const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
    return n - Math.floor(n);
  };
  return paintTexture(W, H, (u, v) => {
    const lat = Math.abs(v - 0.5) * 2;
    const grain = noise(Math.floor(u * 96), Math.floor(v * 48), p.length) * 0.1 - 0.05;
    let c: [number, number, number];
    if (p === 'jupiter' || p === 'saturn') {
      const bands = Math.sin((v * (p === 'jupiter' ? 74 : 52) + Math.sin(u * 5 + v * 3) * 0.9) * Math.PI);
      const t = 0.5 + bands * 0.22;
      const base: [number, number, number] = p === 'jupiter' ? [212, 186, 152] : [220, 208, 176];
      const dark: [number, number, number] = p === 'jupiter' ? [168, 132, 102] : [198, 182, 150];
      c = [
        Math.round(dark[0] + (base[0] - dark[0]) * t),
        Math.round(dark[1] + (base[1] - dark[1]) * t),
        Math.round(dark[2] + (base[2] - dark[2]) * t),
      ];
      if (p === 'jupiter') {
        const dx = (u - 0.62) * 3.1;
        const dy = (v - 0.63) * 6.2;
        const spot = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 2.4);
        if (spot > 0) {
          c = [
            Math.round(c[0] * (1 - spot * 0.45) + 172 * spot * 0.45),
            Math.round(c[1] * (1 - spot * 0.45) + 96 * spot * 0.45),
            Math.round(c[2] * (1 - spot * 0.45) + 74 * spot * 0.45),
          ];
        }
      }
    } else if (p === 'earth') {
      const land = Math.sin(u * 11 + 1.3) * Math.cos(v * 7 + 0.4) + Math.sin(u * 23) * 0.4;
      const ice = lat > 0.86 ? 1 : 0;
      c = land > 0.35 ? [96, 118, 74] : [42, 84, 132];
      if (ice) c = [232, 236, 240];
    } else if (p === 'mars') {
      const maria = Math.sin(u * 9 + 0.7) * Math.cos(v * 6 + 2.1);
      c = maria > 0.3 ? [126, 66, 44] : [176, 96, 62];
    } else if (p === 'mercury') {
      c = [138, 132, 126];
    } else {
      c = [226, 210, 168];
    }
    return [
      Math.max(0, Math.min(255, Math.round(c[0] * (1 + grain)))),
      Math.max(0, Math.min(255, Math.round(c[1] * (1 + grain)))),
      Math.max(0, Math.min(255, Math.round(c[2] * (1 + grain)))),
    ];
  });
}

const brass = () =>
  new THREE.MeshStandardMaterial({ color: 0xc9a45c, metalness: 1, roughness: 0.28 });
const agedBrass = () =>
  new THREE.MeshStandardMaterial({ color: 0x9c7f45, metalness: 1, roughness: 0.42 });
const steel = () => new THREE.MeshStandardMaterial({ color: 0xa8b0b8, metalness: 0.95, roughness: 0.3 });
const walnut = () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture(), metalness: 0.04, roughness: 0.58 });
const ivory = () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: dialTexture(), metalness: 0, roughness: 0.8 });
const enamel = () => new THREE.MeshPhysicalMaterial({ color: 0x101314, metalness: 0.1, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.24 });

/** The painted balls. A real orrery paints them; these are the usual colours. */
const BALL: Record<OrPlanet, number> = {
  mercury: 0x8d8579,
  venus: 0xe8d9b0,
  earth: 0x3f6f9e,
  mars: 0xa4503a,
  jupiter: 0xc9b28a,
  saturn: 0xd8c79a,
};

export type OrreryParts = {
  root: THREE.Group;
  arms: Record<OrPlanet, THREE.Group>;
  wheels: Record<OrPlanet, THREE.Group>;
  marks: Record<OrPlanet, THREE.Mesh>;
  moonArm: THREE.Group;
  crank: THREE.Group;
  yearHand: THREE.Group;
  sun: THREE.Mesh;
};

/** A wheel with cut teeth: a real tooth profile extruded, not boxes on a disc.
 *  Each tooth is a trapezoid with flanks, a tip and a root fillet, and the
 *  gap between teeth is the same shape cut out of the rim. */
function toothedWheel(r: number, teeth: number, thick: number) {
  const shape = new THREE.Shape();
  const pitch = TAU / teeth;
  const tipR = r * 1.1;
  const rootR = r * 0.94;
  const halfTip = pitch * 0.16;
  const halfRoot = pitch * 0.3;
  for (let i = 0; i < teeth; i++) {
    const a = i * pitch;
    const pts: [number, number][] = [
      [a - halfRoot, rootR],
      [a - halfTip, tipR],
      [a + halfTip, tipR],
      [a + halfRoot, rootR],
      [a + pitch - halfRoot, rootR],
    ];
    for (const [ang, rad] of pts) {
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      if (i === 0 && ang === a - halfRoot) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const bore = new THREE.Path();
  bore.absarc(0, 0, r * 0.22, 0, TAU, true);
  shape.holes.push(bore);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.12, bevelThickness: thick * 0.12, bevelSegments: 1, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thick / 2, 0);
  return new THREE.Mesh(geo, brass());
}

export function buildOrrery(): OrreryParts {
  const root = new THREE.Group();

  // --- the base: a walnut drum with a brass rim and a black band
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(OR_BASE_R, OR_BASE_R * 0.97, 0.24, 64), walnut());
  drum.position.y = 0.12;
  root.add(drum);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(OR_BASE_R, 0.018, 12, 72), brass());
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.24;
  root.add(rim);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(OR_BASE_R * 1.004, OR_BASE_R * 1.004, 0.07, 64), enamel());
  band.position.y = 0.09;
  root.add(band);

  // ambient occlusion: a soft dark ring where the drum meets the dial and
  // where the column meets the dial, painted rather than computed
  const aoTexture = paintTexture(256, 256, (u, v) => {
    const dx = u - 0.5;
    const dy = v - 0.5;
    const r = Math.sqrt(dx * dx + dy * dy) * 2;
    const collar = Math.max(0, 1 - r / 0.34);
    const edge = Math.max(0, (r - 0.9) / 0.1);
    const t = Math.min(1, collar * 0.55 + edge * 0.7);
    const c = Math.round(255 * (1 - t * 0.55));
    return [c, c, c];
  });
  const ao = new THREE.Mesh(
    new THREE.CircleGeometry(OR_BASE_R * 0.99, 64),
    new THREE.MeshBasicMaterial({ map: aoTexture, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.2445;
  root.add(ao);

  const dial = new THREE.Mesh(new THREE.CircleGeometry(OR_BASE_R * 0.985, 64), ivory());
  dial.rotation.x = -Math.PI / 2;
  dial.position.y = 0.242;
  root.add(dial);

  // --- the calendar ring engraved in the top of the base, with month ticks
  const calendar = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.7, 64), ivory());
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.243;
  calendar.add(ring);
  for (let m = 0; m < 12; m++) {
    const a = (m / 12) * TAU;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.004, 0.012), agedBrass());
    tick.position.set(Math.cos(a) * 0.63, 0.247, Math.sin(a) * 0.63);
    tick.rotation.y = -a;
    calendar.add(tick);
  }
  root.add(calendar);

  // --- the column and the sun
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.052, 0.66, 28), brass());
  column.position.y = 0.53;
  root.add(column);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.012, 10, 28), agedBrass());
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.23;
  root.add(collar);

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 32, 24),
    new THREE.MeshStandardMaterial({ color: 0xe8b451, metalness: 0.9, roughness: 0.26, emissive: 0x2a1400, emissiveIntensity: 0.5 }),
  );
  sun.position.y = 0.9;
  root.add(sun);

  // --- the gear wheels, stacked around the column above the base
  const wheels = {} as Record<OrPlanet, THREE.Group>;
  const marks = {} as Record<OrPlanet, THREE.Mesh>;
  const wheelY: Record<OrPlanet, number> = { mercury: 0.27, venus: 0.3, earth: 0.33, mars: 0.36, jupiter: 0.39, saturn: 0.42 };
  const wheelR: Record<OrPlanet, number> = { mercury: 0.09, venus: 0.12, earth: 0.15, mars: 0.18, jupiter: 0.215, saturn: 0.25 };
  OR_ORDER.forEach((p, i) => {
    const wheel = new THREE.Group();
    const w = toothedWheel(wheelR[p], 18 + i * 4, 0.022);
    wheel.add(w);
    wheel.position.y = wheelY[p];
    root.add(wheel);
    wheels[p] = wheel;
    // a bright mark on the rim so a slow wheel still shows that it is turning
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.03, 0.018), steel());
    mark.position.set(wheelR[p], 0.014, 0);
    wheel.add(mark);
    marks[p] = mark;
  });

  // --- the arms: a brass tube from the column out to the ball, on its own tube
  const arms = {} as Record<OrPlanet, THREE.Group>;
  OR_ORDER.forEach((p) => {
    const arm = new THREE.Group();
    arm.position.y = OR_ARM_Y[p];
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.028, 20), agedBrass());
    arm.add(hub);
    const reach = OR_ARM_R[p];
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, reach, 14), brass());
    tube.rotation.z = Math.PI / 2;
    tube.position.x = reach / 2;
    arm.add(tube);
    const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.05, 14), agedBrass());
    endCap.position.x = reach;
    arm.add(endCap);
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(OR_BALL_R[p], 40, 28),
      new THREE.MeshStandardMaterial({ map: planetTexture(p), color: 0xffffff, metalness: 0.06, roughness: 0.62 }),
    );
    ball.position.set(reach, 0.03, 0);
    arm.add(ball);

    if (p === 'saturn') {
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xd9c9a3,
        metalness: 0.35,
        roughness: 0.55,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      });
      const inner = new THREE.Mesh(new THREE.RingGeometry(OR_BALL_R.saturn * 1.2, OR_BALL_R.saturn * 1.52, 64), ringMat);
      const outer = new THREE.Mesh(new THREE.RingGeometry(OR_BALL_R.saturn * 1.58, OR_BALL_R.saturn * 1.86, 64), ringMat);
      for (const r of [inner, outer]) {
        r.rotation.x = Math.PI / 2 - 0.42;
        r.position.set(reach, 0.03, 0);
        arm.add(r);
      }
    }
    if (p === 'jupiter') {
      const belt = new THREE.Mesh(
        new THREE.TorusGeometry(OR_BALL_R.jupiter * 0.98, 0.006, 8, 30),
        new THREE.MeshStandardMaterial({ color: 0x9d7b57, metalness: 0.2, roughness: 0.6 }),
      );
      belt.rotation.x = Math.PI / 2;
      belt.position.set(reach, 0.03, 0);
      arm.add(belt);
    }
    root.add(arm);
    arms[p] = arm;
  });

  // --- the Moon on its own short arm above the Earth's ball
  const moonArm = new THREE.Group();
  const moonTube = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 10), steel());
  moonTube.rotation.z = Math.PI / 2;
  moonTube.position.x = 0.035;
  moonArm.add(moonTube);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.014, 18, 12), new THREE.MeshStandardMaterial({ color: 0xcfcabc, metalness: 0.1, roughness: 0.7 }));
  moon.position.x = 0.07;
  moonArm.add(moon);
  moonArm.position.set(OR_ARM_R.earth, 0.03, 0);
  arms.earth.add(moonArm);

  // --- the crank: a brass handle on the side of the base, on the same shaft
  const crank = new THREE.Group();
  crank.position.set(0, 0.11, 0);
  const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.26), brass());
  crankArm.position.z = OR_BASE_R + 0.09;
  crank.add(crankArm);
  const crankKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.07, 16), walnut());
  crankKnob.position.set(0, 0, OR_BASE_R + 0.2);
  crank.add(crankKnob);
  const crankShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, OR_BASE_R * 0.5, 12), steel());
  crankShaft.rotation.x = Math.PI / 2;
  crankShaft.position.z = OR_BASE_R * 0.62;
  crank.add(crankShaft);
  root.add(crank);

  // --- the year hand: a pointer over the calendar ring that follows the crank
  const yearHand = new THREE.Group();
  const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.006, 0.018), agedBrass());
  pointer.position.set(0.6, 0, 0);
  yearHand.add(pointer);
  const pointerTip = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 10), steel());
  pointerTip.rotation.z = -Math.PI / 2;
  pointerTip.position.set(0.67, 0, 0);
  yearHand.add(pointerTip);
  yearHand.position.y = 0.252;
  root.add(yearHand);

  // soft shadows: the arms and planets cast, the dial and the drum receive
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });

  return { root, arms, wheels, marks, moonArm, crank, yearHand, sun };
}

/** Drive every part from the mechanism. This is the only place motion comes from. */
export function updateOrrery(p: OrreryParts, s: OrSim) {
  for (const planet of OR_ORDER) {
    // the arm carries the planet round the column
    p.arms[planet].rotation.y = -orAngle(s, planet);
    // the wheel under it turns at its own geared rate, so the ratio is visible
    p.wheels[planet].rotation.y = -orTurns(s, planet) * TAU;
  }
  p.moonArm.rotation.y = -orMoonAngle(s);
  // the crank and the calendar hand are the shaft itself: one turn, one year
  p.crank.rotation.y = -s.crank;
  p.yearHand.rotation.y = -s.crank;
}

export function buildOrLights(): THREE.Group {
  const g = new THREE.Group();
  const key = new THREE.DirectionalLight(0xfff2dd, 4.2);
  key.position.set(-1.9, 3.6, 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -1.8;
  key.shadow.camera.right = 1.8;
  key.shadow.camera.top = 1.8;
  key.shadow.camera.bottom = -1.8;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 8;
  key.shadow.bias = -0.0008;
  key.shadow.radius = 3;
  g.add(key);
  const fill = new THREE.DirectionalLight(0xdce8f5, 0.55);
  fill.position.set(2.8, 1.4, 2.0);
  g.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 2.4);
  rim.position.set(1.0, 2.2, -3.0);
  g.add(rim);
  g.add(new THREE.AmbientLight(0xffffff, 0.18));
  return g;
}

/** A small generated sky for the brass and the glass to reflect. */
export function buildOrEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  try {
    const w = 64;
    const h = 32;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      let r: number;
      let g: number;
      let b: number;
      if (v < 0.45) {
        const t = v / 0.45;
        r = 238 - t * 44;
        g = 242 - t * 44;
        b = 248 - t * 40;
      } else if (v < 0.62) {
        const t = (v - 0.45) / 0.17;
        r = 194 - t * 58;
        g = 198 - t * 60;
        b = 208 - t * 62;
      } else {
        const t = (v - 0.62) / 0.38;
        r = 136 - t * 96;
        g = 138 - t * 96;
        b = 146 - t * 100;
      }
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose();
    tex.dispose();
    return env;
  } catch {
    return null;
  }
}

/** The camera the instrument was composed for. One place, both renderers. */
export function frameOrCamera(camera: THREE.PerspectiveCamera) {
  camera.fov = 30;
  camera.position.set(1.55, 1.12, 3.9);
  camera.lookAt(0, 0.5, 0);
  camera.updateProjectionMatrix();
}
