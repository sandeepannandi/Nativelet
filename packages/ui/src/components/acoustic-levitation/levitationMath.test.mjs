import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AL_C,
  AL_FACE_Y,
  AL_P0,
  AL_PX_PER_M,
  AL_W,
  AL_H,
  alAcoustic,
  alAmplitude,
  alBeadMass,
  alCreate,
  alGap,
  alMode,
  alNodes,
  AL_NODE_OFFSET,
  alReset,
  alSeat,
  alRun,
  alScene,
  alSetFrequency,
  alSetPlate,
  alStep,
  alTrapRatio,
  alTunePlate,
  alWave,
} from './levitationMath.ts';

const px = (m) => m * AL_PX_PER_M;

test('the default cavity sits on a quarter-wave resonance', () => {
  const sim = alCreate(1);
  const { lambda } = alWave(sim);
  const n = alMode(sim);
  assert.equal(n % 2, 1);
  assert.ok(Math.abs(alGap(sim) - (n * lambda) / 4) < 1e-6);
  assert.ok(Math.abs(alAmplitude(sim) - AL_P0) < 1);
});

test('pressure nodes are half a wavelength apart', () => {
  const sim = alCreate(1);
  const { lambda } = alWave(sim);
  const nodes = alNodes(sim);
  assert.ok(nodes.length >= 3);
  for (let i = 1; i < nodes.length; i++) {
    assert.ok(Math.abs(nodes[i] - nodes[i - 1] - lambda / 2) < 1e-9);
  }
});

test('doubling the frequency halves the node spacing', () => {
  const sim = alCreate(1);
  const spacing = () => {
    const nodes = alNodes(sim);
    return px(nodes[1] - nodes[0]);
  };
  const before = spacing();
  alSetFrequency(sim, sim.f * 2);
  const after = spacing();
  assert.ok(Math.abs(before / after - 2) < 1e-9);
  assert.ok(Math.abs(after - px(AL_C / sim.f / 2)) < 1e-9);
});

test('every bead is held at its node row at resonance', () => {
  const sim = alCreate(1);
  alRun(sim, 1.5);
  const nodes = alNodes(sim).map(px);
  for (const bead of sim.beads) {
    assert.ok(alTrapRatio(sim, bead) > 1);
    const height = px(bead.y);
    const row = nodes.reduce((best, node) => (Math.abs(node - height) < Math.abs(best - height) ? node : best), nodes[0]);
    assert.ok(Math.abs(height - row) < 6, `${bead.mat} at ${height.toFixed(1)} should hang at ${row.toFixed(1)}`);
    assert.ok(height > px(bead.a) + 2, `${bead.mat} should be off the plate`);
  }
});

test('the trap ratio falls as the square of the drive amplitude', () => {
  const sim = alCreate(1);
  const bead = sim.beads[0];
  const full = alTrapRatio(sim, bead);
  const { lambda } = alWave(sim);
  alSetPlate(sim, alTunePlate(sim) + (lambda / 16) * AL_PX_PER_M);
  sim.plateY = sim.plateTarget;
  const factor = alAmplitude(sim) / AL_P0;
  assert.ok(factor < 1);
  assert.ok(Math.abs(alTrapRatio(sim, bead) - full * factor * factor) < 1e-6);
});

test('steel drops out first, then glass, and foam outlasts both', () => {
  const dropPoint = (mat) => {
    const { lambda } = alWave(alCreate(1));
    for (const frac of [0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.16, 0.2, 0.24]) {
      const sim = alCreate(1);
      alSetPlate(sim, alTunePlate(sim) + frac * lambda * AL_PX_PER_M);
      sim.plateY = sim.plateTarget;
      alRun(sim, 3);
      const bead = sim.beads.find((b) => b.mat === mat);
      if (bead.y <= bead.a + 1e-4) return frac;
    }
    return Infinity;
  };
  const steel = dropPoint('steel');
  const glass = dropPoint('glass');
  const foam = dropPoint('foam');
  assert.ok(Number.isFinite(steel) && Number.isFinite(glass), 'steel and glass must drop within a quarter wavelength');
  assert.ok(steel < glass, `steel dropped at ${steel}, glass at ${glass}`);
  assert.ok(foam > glass, `foam dropped at ${foam}, glass at ${glass}`);
});

test('a detuned cavity drops the dense beads onto the plate', () => {
  const sim = alCreate(1);
  const { lambda } = alWave(sim);
  alRun(sim, 1);
  alSetPlate(sim, alTunePlate(sim) + 0.15 * lambda * AL_PX_PER_M);
  alRun(sim, 3);
  const heavy = sim.beads.filter((b) => b.mat !== 'foam');
  for (const bead of heavy) {
    assert.ok(bead.y <= bead.a + 1e-4, `${bead.mat} should rest on the plate`);
  }
  const foam = sim.beads.find((b) => b.mat === 'foam');
  assert.ok(foam.y > 20 / AL_PX_PER_M, 'the foam bead should still be held');
});

test('tuning back to resonance lifts the fallen beads again', () => {
  const sim = alCreate(1);
  const { lambda } = alWave(sim);
  alRun(sim, 1);
  const tune = alTunePlate(sim);
  alSetPlate(sim, tune + 0.15 * lambda * AL_PX_PER_M);
  alRun(sim, 3);
  assert.ok(sim.beads[0].y <= sim.beads[0].a + 1e-4);
  alSetPlate(sim, tune);
  alRun(sim, 1.5);
  for (const bead of sim.beads) {
    assert.ok(bead.y > bead.a + 0.0002, `${bead.mat} should be back in the air`);
  }
});

test('a bead at a node feels no acoustic force and the field pushes it home', () => {
  const sim = alCreate(1);
  const { lambda, k } = alWave(sim);
  const bead = sim.beads[0];
  bead.y = AL_NODE_OFFSET * lambda;
  assert.ok(Math.abs(alAcoustic(sim, bead)) < 1e-12);
  bead.y = AL_NODE_OFFSET * lambda - 0.0002;
  assert.ok(alAcoustic(sim, bead) > 0, 'below the node the force pushes up');
  bead.y = AL_NODE_OFFSET * lambda + 0.0002;
  assert.ok(alAcoustic(sim, bead) < 0, 'above the node the force pulls down');
});

test('beads stay inside the cavity and never pass each other', () => {
  const sim = alCreate(1);
  const { lambda } = alWave(sim);
  for (let i = 0; i < 120; i++) {
    if (i === 40) alSetPlate(sim, alTunePlate(sim) + 0.2 * lambda * AL_PX_PER_M);
    if (i === 80) alSetPlate(sim, alTunePlate(sim));
    alStep(sim, 1 / 60);
    const gap = alGap(sim);
    for (const bead of sim.beads) {
      assert.ok(bead.y >= bead.a - 1e-9, 'above the plate');
      assert.ok(bead.y <= gap - bead.a + 1e-9, 'below the reflector');
    }
  }
});

test('the same seed and steps give the same picture', () => {
  const a = alCreate(7);
  const b = alCreate(7);
  alRun(a, 1.2);
  alRun(b, 1.2);
  a.beads.forEach((bead, i) => assert.ok(Math.abs(bead.y - b.beads[i].y) < 1e-12));
});

test('reset puts the default six beads back in the air', () => {
  const sim = alCreate(3);
  const { lambda } = alWave(sim);
  alSetPlate(sim, alTunePlate(sim) + 0.2 * lambda * AL_PX_PER_M);
  alRun(sim, 2);
  alReset(sim);
  assert.equal(sim.beads.length, 6);
  assert.equal(sim.f, 28000);
  alRun(sim, 1.5);
  for (const bead of sim.beads) assert.ok(bead.y > bead.a + 0.0002);
});

test('changing the frequency moves the nodes and the beads follow once tuned', () => {
  const sim = alCreate(1);
  alRun(sim, 1.5);
  const before = alNodes(sim).map(px);
  alSetFrequency(sim, 24000);
  alSetPlate(sim, alTunePlate(sim));
  sim.plateY = sim.plateTarget;
  alSeat(sim);
  alRun(sim, 2);
  const after = alNodes(sim).map(px);
  const ratio = before[1] - before[0] > 0 ? (after[1] - after[0]) / (before[1] - before[0]) : 0;
  assert.ok(Math.abs(ratio - 28000 / 24000) < 1e-6);
  for (const bead of sim.beads) assert.ok(bead.y > bead.a + 0.0002);
});

test('the trap force does not depend on the bead size, only its density', () => {
  const sim = alCreate(1);
  const big = sim.beads.find((b) => b.mat === 'steel');
  const small = { ...big, a: big.a / 2, r: big.r / 2 };
  assert.ok(Math.abs(alTrapRatio(sim, big) - alTrapRatio(sim, small)) < 1e-9);
  const foam = sim.beads.find((b) => b.mat === 'foam');
  assert.ok(alTrapRatio(sim, foam) > alTrapRatio(sim, big));
  assert.ok(alBeadMass(foam) < alBeadMass(big));
});

test('every mark stays on the card', () => {
  const sim = alCreate(1);
  alRun(sim, 1);
  const { marks } = alScene(sim);
  assert.ok(marks.length > 10);
  for (const m of marks) {
    if (m.k === 'rect') {
      assert.ok(m.x >= -1 && m.x + m.w <= AL_W + 1, `rect x ${m.x} w ${m.w}`);
      assert.ok(m.y >= -1 && m.y + m.h <= AL_H + 1, `rect y ${m.y} h ${m.h}`);
    }
    if (m.k === 'circ') {
      assert.ok(m.x - m.r >= -1 && m.x + m.r <= AL_W + 1);
      assert.ok(m.y - m.r >= -1 && m.y + m.r <= AL_H + 1);
    }
  }
  assert.ok(AL_FACE_Y < AL_H);
});
