/* Sewing machine: the shared three.js scene. One model, two renderers.
 *
 * Nothing in here knows about React, the web or React Native. It builds a
 * THREE.Group and updates it from the mechanism in sewingMath.ts, so the web
 * preview and the native scene draw exactly the same machine: the same cast
 * iron body, the same chrome, the same cloth, lit by the same rig.
 *
 * The mechanism is the only source of motion. One shaft angle turns the
 * handwheel, the needle bar, the rotary hook, the take-up lever and the feed,
 * and one turn of the shaft is one stitch.
 */

import * as THREE from 'three';
import {
  SM_CATCH,
  SM_HOOK,
  SM_NEEDLE_BOT,
  SM_NEEDLE_TOP,
  SM_NEEDLE_X,
  SM_PITCH,
  smClothTravel,
  smFeedHeight,
  smHookAngle,
  smLoop,
  smNeedleTip,
  smTakeUp,
  type SmSim,
} from './sewingMath';

/** The machine in world units: about 1.7 wide, 1.1 tall, 0.5 deep. */
export const MACHINE_W = 1.7;
export const MACHINE_H = 1.1;

/** Scene units of the mechanism are pixels; the model is in metres-ish. */
const U = 1 / 190;

const enamel = () =>
  new THREE.MeshPhysicalMaterial({ color: 0x0a0c0e, metalness: 0.08, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.22 });
const castIron = () => new THREE.MeshStandardMaterial({ color: 0x14171a, metalness: 0.25, roughness: 0.6 });
const chrome = () => new THREE.MeshStandardMaterial({ color: 0xd8dee4, metalness: 1, roughness: 0.14 });
const steel = () => new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: 0.95, roughness: 0.28 });
const gold = () => new THREE.MeshStandardMaterial({ color: 0xc9a45c, metalness: 1, roughness: 0.32 });
const linen = () => new THREE.MeshStandardMaterial({ color: 0x6b7d92, metalness: 0, roughness: 0.94 });
const threadMat = () => new THREE.MeshStandardMaterial({ color: 0xf6efdd, metalness: 0, roughness: 0.8 });

export type MachineParts = {
  root: THREE.Group;
  wheel: THREE.Group;
  needleBar: THREE.Group;
  takeUp: THREE.Group;
  hook: THREE.Group;
  cloth: THREE.Mesh;
  feed: THREE.Group;
  thread: THREE.Line;
  threadPts: THREE.Vector3[];
  stitches: THREE.InstancedMesh;
  loopLine: THREE.Line;
  loopPts: THREE.Vector3[];
};

/** A rounded rectangle as a three shape, centred on the origin. */
function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** The cast-iron body: a C seen from the side, extruded with a bevel. */
function bodyShape() {
  const s = new THREE.Shape();
  s.moveTo(-0.78, -0.06);
  s.lineTo(-0.78, 0.34);
  s.quadraticCurveTo(-0.78, 0.5, -0.62, 0.5);
  s.lineTo(0.56, 0.5);
  s.quadraticCurveTo(0.84, 0.5, 0.84, 0.26);
  s.lineTo(0.84, -0.3);
  s.lineTo(0.62, -0.3);
  s.lineTo(0.62, 0.24);
  s.lineTo(-0.24, 0.24);
  s.quadraticCurveTo(-0.3, 0.24, -0.3, 0.18);
  s.lineTo(-0.3, -0.06);
  s.lineTo(-0.78, -0.06);
  return s;
}

export function buildMachine(): MachineParts {
  const root = new THREE.Group();

  // --- the bed, with a hole for the hook so it can be seen working
  const bedShape = roundedRect(1.66, 0.2, 0.03);
  const hookHole = new THREE.Path();
  hookHole.absarc(-0.34, -0.42 + 0.42, 0.11, 0, Math.PI * 2, true);
  bedShape.holes.push(hookHole);
  const bed = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bedShape, { depth: 0.46, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 18 }),
    enamel(),
  );
  bed.position.set(0, -0.44, -0.23);
  root.add(bed);

  // --- the body
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bodyShape(), { depth: 0.36, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 3, curveSegments: 20 }),
    enamel(),
  );
  body.position.set(0, 0.02, -0.18);
  root.add(body);

  // --- the needle plate and the slide plate on the bed
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.012, 0.24), chrome());
  plate.position.set(-0.34, -0.33, 0);
  root.add(plate);
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.01, 0.24), steel());
  slide.position.set(-0.03, -0.335, 0);
  root.add(slide);

  // --- the gold decal: a line of small leaves along the arm
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 10), gold());
    leaf.scale.set(1.5, 0.42, 0.16);
    leaf.position.set(-0.18 + i * 0.09, 0.36 + (i % 2 ? 0.018 : -0.018), 0.198);
    leaf.rotation.z = i % 2 ? 0.5 : -0.5;
    root.add(leaf);
  }
  for (const y of [0.285, 0.44]) {
    const rule = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.008, 0.01), gold());
    rule.position.set(0.19, y, 0.198);
    root.add(rule);
  }

  // --- the handwheel, on the right end of the shaft
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.026, 14, 44), chrome());
  rim.rotation.y = Math.PI / 2;
  wheel.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 20), chrome());
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.4, 0.018), steel());
    spoke.rotation.x = (i / 6) * Math.PI * 2;
    wheel.add(spoke);
  }
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 14), chrome());
  knob.rotation.z = Math.PI / 2;
  knob.position.set(0.03, 0.2, 0);
  wheel.add(knob);
  wheel.position.set(0.95, 0.04, 0);
  root.add(wheel);

  // --- the needle bar, the needle and the presser foot
  const needleBar = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 14), chrome());
  bar.position.y = -0.15;
  needleBar.add(bar);
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.0022, 0.13, 10), chrome());
  needle.position.y = -0.36;
  needleBar.add(needle);
  needleBar.position.set(-0.34, 0.06, 0.02);
  root.add(needleBar);

  const footBar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 10), steel());
  footBar.position.set(-0.4, -0.2, 0.02);
  root.add(footBar);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.014, 0.07), chrome());
  foot.position.set(-0.34, -0.305, 0.02);
  root.add(foot);

  // --- the take-up lever, rocking on the front of the head
  const takeUp = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.008, 10, 18, Math.PI * 0.9), chrome());
  arm.rotation.z = Math.PI * 0.55;
  takeUp.add(arm);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.004, 8, 14), chrome());
  eye.position.set(-0.07, 0.04, 0);
  takeUp.add(eye);
  takeUp.position.set(-0.33, 0.14, 0.205);
  root.add(takeUp);

  // --- the spool of thread on its pin
  const spool = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.1, 22), threadMat());
  spool.add(cone);
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.008, 22), steel());
  flange.position.y = -0.054;
  spool.add(flange);
  spool.position.set(0.3, 0.56, 0.02);
  root.add(spool);
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 8), chrome());
  pin.position.set(0.3, 0.5, 0.02);
  root.add(pin);

  // --- the cloth, on the bed, with the seam behind the needle
  const clothGeo = new THREE.PlaneGeometry(1.5, 0.34, 12, 4);
  const cloth = new THREE.Mesh(clothGeo, linen());
  cloth.rotation.x = -Math.PI / 2;
  cloth.position.set(0.05, -0.318, 0.02);
  root.add(cloth);

  const stitches = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.004, 0.012), threadMat(), 40);
  stitches.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(stitches);

  // --- the feed dogs, under the cloth
  const feed = new THREE.Group();
  const dog = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.05), steel());
  feed.add(dog);
  for (let i = 0; i < 4; i++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.012, 6), chrome());
    tooth.position.set(-0.036 + i * 0.024, 0.01, 0);
    feed.add(tooth);
  }
  feed.position.set(-0.26, -0.33, 0.02);
  root.add(feed);

  // --- the rotary hook, seen through the hole in the bed
  const hook = new THREE.Group();
  const hookBody = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 26), steel());
  hookBody.rotation.x = Math.PI / 2;
  hook.add(hookBody);
  const hookTip = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 8), chrome());
  hookTip.position.set(0, 0.075, 0);
  hook.add(hookTip);
  const bobbin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.036, 22), threadMat());
  bobbin.rotation.x = Math.PI / 2;
  hook.add(bobbin);
  const bobbinCase = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 10, 24), chrome());
  hook.add(bobbinCase);
  hook.position.set(-0.34, -0.4, 0.02);
  root.add(hook);

  // --- the thread: spool, guides, take-up eye, needle eye
  const threadPts: THREE.Vector3[] = [];
  const N = 48;
  for (let i = 0; i < N; i++) threadPts.push(new THREE.Vector3());
  const threadGeo = new THREE.BufferGeometry().setFromPoints(threadPts);
  const thread = new THREE.Line(threadGeo, new THREE.LineBasicMaterial({ color: 0xf6efdd }));
  root.add(thread);

  // --- the loop under the plate, when a stitch is forming
  const loopPts: THREE.Vector3[] = [];
  for (let i = 0; i < 30; i++) loopPts.push(new THREE.Vector3());
  const loopGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
  const loopLine = new THREE.Line(loopGeo, new THREE.LineBasicMaterial({ color: 0xf6efdd }));
  root.add(loopLine);

  return { root, wheel, needleBar, takeUp, hook, cloth, feed, thread, threadPts, stitches, loopLine, loopPts };
}

/** Drive every part from the mechanism. This is the only place motion comes from. */
export function updateMachine(p: MachineParts, s: SmSim) {
  const phase = s.theta;
  p.wheel.rotation.x = phase;
  p.hook.rotation.z = -smHookAngle(s);

  // needle: mechanism units (pixels) to model units
  const tip = smNeedleTip(s);
  const tipY = 0.06 + (SM_NEEDLE_TOP - tip) * U;
  p.needleBar.position.y = tipY - (-0.36) - 0.06 + 0.06;
  p.needleBar.position.y = tipY + 0.36;

  // take-up lever rocks with the shaft
  p.takeUp.rotation.z = -0.5 + smTakeUp(s) * 1.0;

  // feed dogs lift and step
  const feed = smFeedHeight(s);
  p.feed.position.y = -0.33 + feed * 0.012;
  p.feed.position.x = -0.26 - smClothTravel(s) * U * 0.0 + feed * 0.004;

  // cloth travels one stitch length per revolution
  p.cloth.position.x = 0.05 + smClothTravel(s) * U;

  // the seam: stitches behind the needle
  const m = new THREE.Matrix4();
  const travel = smClothTravel(s);
  const pitch = SM_PITCH * U;
  const sewn = Math.floor(travel / SM_PITCH);
  for (let i = 0; i < 40; i++) {
    const x = 0.05 + (travel - (sewn - i) * SM_PITCH) * U;
    const visible = i < sewn + 1;
    const y = visible ? -0.312 : -2;
    m.makeRotationY(i % 2 ? 0.5 : -0.5);
    m.setPosition(x, y, 0.02);
    p.stitches.setMatrixAt(i, m);
  }
  p.stitches.instanceMatrix.needsUpdate = true;

  // the thread: from the spool, over the guides, through the take-up eye, to the needle eye
  const eyeY = tipY + 0.36 - 0.13;
  const pts = p.threadPts;
  const key: [number, number, number][] = [
    [0.3, 0.6, 0.02],
    [0.16, 0.46, 0.06],
    [0.06, 0.36, 0.12],
    [0.02, 0.24, 0.18],
    [-0.18, 0.18 + smTakeUp(s) * 0.05, 0.2],
    [-0.3, 0.06, 0.14],
    [-0.34, -0.06, 0.06],
    [-0.34, eyeY, 0.03],
  ];
  const curve = new THREE.CatmullRomCurve3(key.map((k) => new THREE.Vector3(k[0], k[1], k[2])));
  for (let i = 0; i < pts.length; i++) {
    const t = i / (pts.length - 1);
    pts[i].copy(curve.getPoint(t));
  }
  p.thread.geometry.setFromPoints(pts);
  p.thread.geometry.attributes.position.needsUpdate = true;

  // the loop, when there is one
  const loop = smLoop(s);
  const lp = p.loopPts;
  if (loop.stage === 'none') {
    for (const v of lp) v.set(0, -5, 0);
  } else if (loop.stage === 'forming') {
    const bulge = 0.01 + loop.size * 0.03;
    for (let i = 0; i < lp.length; i++) {
      const t = i / (lp.length - 1);
      lp[i].set(-0.34 + Math.sin(t * Math.PI) * bulge, eyeY - t * 0.06, 0.03);
    }
  } else {
    const r = 0.05 + loop.size * 0.02;
    const a0 = -Math.PI / 2;
    for (let i = 0; i < lp.length; i++) {
      const t = i / (lp.length - 1);
      const a = a0 + loop.angle * t;
      lp[i].set(-0.34 + Math.cos(a) * r, -0.4 + Math.sin(a) * r, 0.03 + Math.sin(a) * 0.01);
    }
  }
  p.loopLine.geometry.setFromPoints(lp);
  p.loopLine.geometry.attributes.position.needsUpdate = true;
}

/** The light rig: one key from the upper left, a fill, a rim, and a soft room. */
export function buildLights(): THREE.Group {
  const g = new THREE.Group();
  const key = new THREE.DirectionalLight(0xfff4e2, 4.4);
  key.position.set(-1.6, 3.2, 2.8);
  g.add(key);
  const fill = new THREE.DirectionalLight(0xdfe9f5, 0.5);
  fill.position.set(2.6, 1.2, 2.2);
  g.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 2.6);
  rim.position.set(0.8, 1.6, -3);
  g.add(rim);
  g.add(new THREE.AmbientLight(0xffffff, 0.18));
  return g;
}

/**
 * A soft studio environment, generated rather than loaded, so metals have
 * something to reflect on both the web and the phone. It is an equirectangular
 * gradient: a bright sky band, a mid grey band and a dark floor.
 */
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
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
        r = 235 - t * 40;
        g = 240 - t * 40;
        b = 248 - t * 38;
      } else if (v < 0.62) {
        const t = (v - 0.45) / 0.17;
        r = 195 - t * 60;
        g = 200 - t * 62;
        b = 210 - t * 64;
      } else {
        const t = (v - 0.62) / 0.38;
        r = 135 - t * 95;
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

/** A camera that frames the machine the way the catalogue does. */
export function frameCamera(camera: THREE.PerspectiveCamera) {
  camera.fov = 28;
  camera.position.set(1.72, 0.66, 4.15);
  camera.lookAt(0.16, -0.02, 0);
  camera.updateProjectionMatrix();
}
