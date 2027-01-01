import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BODY_TOP,
  placeCloth,
  railSlot,
  FORM_TARGET,
  GARMENTS,
  NV,
  NU,
  bodyRadiusAt,
  cameraPosition,
  clearGrab,
  clothCentroid,
  clothMotion,
  coastCamera,
  collideSelf,
  createCamera,
  createCloth,
  fitRelease,
  orbitCamera,
  setGrab,
  setWorn,
  stepCloth,
  topEdgeY,
  translateCloth,
} from './fittingMath.ts';

const spec = GARMENTS[0];

function settle(cloth, steps, opts) {
  for (let i = 0; i < steps; i++) stepCloth(cloth, 1 / 60, opts);
}

test('the grid is a closed tube of the size it claims', () => {
  const cloth = createCloth(spec);
  assert.equal(cloth.count, NU * NV);
  assert.equal(cloth.indices.length, NU * (NV - 1) * 6);
  assert.ok(cloth.stiff.length > cloth.count * 3, 'structural, shear and bend constraints');
});

test('the rest shape sits outside the body it was cut for', () => {
  const cloth = createCloth(spec);
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    const body = bodyRadiusAt(cloth.rest[k + 1]);
    const nx = cloth.rest[k] / body.rx;
    const nz = cloth.rest[k + 2] / body.rz;
    assert.ok(nx * nx + nz * nz > 1, `particle ${i} starts inside the form`);
  }
});

test('the neckline is lower at the front than at the shoulder', () => {
  const front = topEdgeY(spec, 0);
  const shoulder = topEdgeY(spec, Math.PI / 2);
  const back = topEdgeY(spec, Math.PI);
  assert.ok(front < shoulder - 0.1, 'a scooped front');
  assert.ok(back < shoulder, 'a lower back too');
  assert.ok(front < back, 'the front scoops deeper than the back');
});

test('fabric falls when nothing holds it', () => {
  const cloth = createCloth(spec);
  const before = clothCentroid(cloth)[1];
  settle(cloth, 60);
  const after = clothCentroid(cloth)[1];
  assert.ok(after < before - 0.01, 'gravity pulls the garment down');
  assert.ok(Number.isFinite(after));
});

test('shoulder pins hold the garment where it was pinned', () => {
  const cloth = createCloth(spec);
  setWorn(cloth, true);
  assert.ok(cloth.pinCount >= 6, 'the shoulder line is pinned at both sides');
  settle(cloth, 240, { selfCollide: true });
  for (let p = 0; p < cloth.pinCount; p++) {
    const i = cloth.pinIndex[p] * 3;
    assert.ok(Math.abs(cloth.pos[i] - cloth.pinTarget[p * 3]) < 1e-4);
    assert.ok(Math.abs(cloth.pos[i + 1] - cloth.pinTarget[p * 3 + 1]) < 1e-4);
  }
});

test('the body pushes the fabric out, it never passes through', () => {
  const cloth = createCloth(spec);
  setWorn(cloth, true);
  const hem = (NV - 1) * NU + 2;
  setGrab(cloth, hem, 0.02, 1.0, 0.0);
  settle(cloth, 120);
  const k = hem * 3;
  const body = bodyRadiusAt(cloth.pos[k + 1]);
  const nx = cloth.pos[k] / body.rx;
  const nz = cloth.pos[k + 2] / body.rz;
  assert.ok(nx * nx + nz * nz >= 1, 'the pulled hem is outside the form');
  clearGrab(cloth);
});

test('carrying a garment moves all of it and leaves no velocity', () => {
  const cloth = createCloth(spec);
  const before = Float32Array.from(cloth.pos);
  translateCloth(cloth, 0.4, 0.2, -0.1);
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    assert.ok(Math.abs(cloth.pos[k] - (before[k] + 0.4)) < 1e-5);
    assert.ok(Math.abs(cloth.pos[k + 1] - (before[k + 1] + 0.2)) < 1e-5);
    assert.ok(Math.abs(cloth.pos[k + 2] - (before[k + 2] - 0.1)) < 1e-5);
  }
  assert.ok(clothMotion(cloth) < 1e-6, 'no leftover velocity');
});

test('a grabbed point follows the finger', () => {
  const cloth = createCloth(spec);
  setWorn(cloth, true);
  const hem = (NV - 1) * NU + 5;
  setGrab(cloth, hem, 0.36, 0.66, 0.1);
  settle(cloth, 90);
  const k = hem * 3;
  assert.ok(Math.hypot(cloth.pos[k] - 0.36, cloth.pos[k + 1] - 0.66) < 0.06);
});

test('the fabric calms down instead of ringing forever', () => {
  const cloth = createCloth(spec);
  setWorn(cloth, true);
  settle(cloth, 90);
  const early = clothMotion(cloth);
  settle(cloth, 240, { selfCollide: true });
  const late = clothMotion(cloth);
  assert.ok(late < early, `motion falls: ${early} then ${late}`);
  assert.ok(late < 0.004, 'and it comes to rest');
});

test('a violent pull stays finite and stays in the room', () => {
  const cloth = createCloth(spec);
  setWorn(cloth, true);
  const hem = (NV - 1) * NU + 9;
  for (let i = 0; i < 30; i++) {
    setGrab(cloth, hem, Math.sin(i) * 1.6, 0.3 + (i % 5) * 0.3, Math.cos(i) * 1.6);
    stepCloth(cloth, 1 / 60, { selfCollide: true });
  }
  clearGrab(cloth);
  settle(cloth, 120, { selfCollide: true });
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    assert.ok(Number.isFinite(cloth.pos[k]));
    assert.ok(Math.abs(cloth.pos[k]) < 6 && Math.abs(cloth.pos[k + 2]) < 6);
    assert.ok(cloth.pos[k + 1] > -1 && cloth.pos[k + 1] < BODY_TOP + 1);
  }
});

test('particles that land on each other are pushed apart', () => {
  const cloth = createCloth(spec);
  const a = 0;
  const b = NU * 4 + 3;
  cloth.pos[b * 3] = cloth.pos[a * 3];
  cloth.pos[b * 3 + 1] = cloth.pos[a * 3 + 1];
  cloth.pos[b * 3 + 2] = cloth.pos[a * 3 + 2];
  collideSelf(cloth);
  const dx = cloth.pos[b * 3] - cloth.pos[a * 3];
  const dy = cloth.pos[b * 3 + 1] - cloth.pos[a * 3 + 1];
  const dz = cloth.pos[b * 3 + 2] - cloth.pos[a * 3 + 2];
  assert.ok(Math.sqrt(dx * dx + dy * dy + dz * dz) > 0.01);
});

test('a garment dropped on the form is worn, one dropped away goes back', () => {
  assert.equal(fitRelease([0.1, 1.05, 0.05]), 'worn');
  assert.equal(fitRelease([-0.95, 1.2, 0.1]), 'return');
  assert.equal(fitRelease([0.0, 0.2, 0.0]), 'return');
});

test('the orbit keeps the camera outside the form and settles', () => {
  const cam = createCamera();
  orbitCamera(cam, 40, 300);
  assert.ok(cam.polar <= 1.42 && cam.polar >= 0.62, 'polar stays clamped');
  const pos = cameraPosition(cam);
  const r = Math.hypot(pos[0] - FORM_TARGET[0], pos[1] - FORM_TARGET[1], pos[2] - FORM_TARGET[2]);
  assert.ok(Math.abs(r - cam.radius) < 1e-3);
  const spin = cam.vAzimuth;
  coastCamera(cam, 1 / 60);
  assert.ok(Math.abs(cam.vAzimuth) < Math.abs(spin), 'the spin decays');
});

test('a garment set on a rail hook hangs from the bar, rotated', () => {
  const cloth = createCloth(spec);
  const slot = railSlot(1);
  placeCloth(cloth, slot.x, slot.y, slot.z, slot.rotY);
  let top = -Infinity;
  for (let i = 0; i < cloth.count; i++) top = Math.max(top, cloth.rest[i * 3 + 1]);
  for (let i = 0; i < cloth.count; i++) {
    const k = i * 3;
    assert.ok(Math.abs(cloth.pos[k + 1] - (cloth.rest[k + 1] - top + slot.y)) < 1e-5);
  }
  const c = clothCentroid(cloth);
  assert.ok(Math.abs(c[2] - slot.z) < 0.02, 'centred on the hook in z');
  assert.ok(clothMotion(cloth) < 1e-6);
});
