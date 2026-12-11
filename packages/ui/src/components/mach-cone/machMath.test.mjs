import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MC_H,
  MC_PRESETS,
  MC_SOURCE,
  MC_W,
  MC_WAVE,
  createMachCone,
  frontCentre,
  frontRadius,
  machConeAngle,
  machReset,
  machScene,
  machSetOptions,
  machStats,
  machTangent,
  sourceSpeed,
  stepMach,
} from './machMath.ts';

const run = (s, sec) => {
  for (let t = 0; t < sec; t += 1 / 60) stepMach(s, 1 / 60);
};

const angleOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

test('each front sits v times its age behind the source and is c times its age wide', () => {
  const s = createMachCone({ mach: 2 });
  run(s, 0.8);
  assert.ok(s.fronts.length > 8, `expected fronts, got ${s.fronts.length}`);
  for (const f of s.fronts) {
    const age = s.t - f.t0;
    assert.ok(age >= 0 && age <= s.options.maxAge + 1e-9);
    const c = frontCentre(s, f);
    assert.ok(Math.abs(frontRadius(s, f) - MC_WAVE * age) < 1e-12, 'radius is the wave speed times age');
    assert.ok(Math.abs(MC_SOURCE.x - c.x - sourceSpeed(2) * age) < 1e-9, 'centre is the source speed times age behind');
    assert.ok(Math.abs(c.y - MC_SOURCE.y) < 1e-12, 'the medium streams straight past');
  }
});

test('the drawn cone angle is asin(c/v) exactly, at every speed', () => {
  for (const mach of [1.05, 1.2, 1.6, 1.8, 2.7, 3.4]) {
    const s = createMachCone({ mach });
    for (let k = 0; k < 12; k += 1) {
      run(s, 0.37);
      const cone = machConeAngle(s);
      assert.ok(cone.theory !== null && cone.measured !== null, `mach ${mach}: a cone exists`);
      assert.ok(Math.abs(cone.theory - Math.asin(1 / mach)) < 1e-12);
      assert.ok(Math.abs(cone.measured - cone.theory) < 1e-9, `mach ${mach}: drawn ${cone.measured} vs theory ${cone.theory}`);
    }
  }
});

test('every front shares the same two edges, which is what makes it a cone', () => {
  const s = createMachCone({ mach: 1.8 });
  run(s, 1.5);
  const grown = s.fronts.filter((f) => s.t - f.t0 > 0.05);
  const angles = grown.map((f) => angleOf(MC_SOURCE, machTangent(s, f))).sort((a, b) => a - b);
  const spread = angles[angles.length - 1] - angles[0];
  assert.ok(spread < 1e-9, `all edges on one line, spread ${spread}`);

  // And each touch point really is on its front.
  for (const f of grown) {
    const t = machTangent(s, f);
    const c = frontCentre(s, f);
    const r = frontRadius(s, f);
    assert.ok(Math.abs(Math.hypot(t.x - c.x, t.y - c.y) - r) < 1e-9);
  }
});

test('below the wave speed there is no cone: the source sits inside its own fronts', () => {
  const s = createMachCone({ mach: MC_PRESETS.sub.mach });
  run(s, 1.4);
  const cone = machConeAngle(s);
  assert.equal(cone.theory, null, 'no cone below Mach 1');
  assert.equal(cone.measured, null, 'and no tangent to measure');
  for (const f of s.fronts) {
    const d = Math.hypot(frontCentre(s, f).x - MC_SOURCE.x, frontCentre(s, f).y - MC_SOURCE.y);
    assert.ok(d < frontRadius(s, f) + 1e-9, 'every front has already passed the source');
    assert.equal(machTangent(s, f), null, 'nothing to touch');
  }
});

test('the cone narrows as Mach rises, and the edge stays exact throughout', () => {
  const widths = [1.2, 1.8, 2.7, 3.4].map((mach) => {
    const s = createMachCone({ mach });
    run(s, 1.4);
    const cone = machConeAngle(s);
    assert.ok(cone.measured !== null);
    assert.ok(Math.abs(cone.measured - cone.theory) < 1e-9, `mach ${mach} stays exact`);
    return cone.measured;
  });
  for (let i = 1; i < widths.length; i += 1) {
    assert.ok(widths[i] < widths[i - 1], `cone should narrow as Mach rises: ${widths.map((w) => w.toFixed(3)).join(' > ')}`);
  }
});

test('fronts are emitted at the set rate and culled when they age out', () => {
  const s = createMachCone({ mach: 2, emitEvery: 0.05, maxAge: 1 });
  run(s, 0.5);
  assert.ok(Math.abs(s.fronts.length - 20) <= 2, `steady state should be about 20 fronts, got ${s.fronts.length}`);
  assert.ok(s.fronts.every((f) => s.t - f.t0 <= 1 + 1e-9), 'old fronts are dropped');

  const before = s.fronts.length;
  machSetOptions(s, { maxAge: 0.3 });
  stepMach(s, 1 / 60);
  assert.ok(s.fronts.length < before, `shortening the memory culls fronts: ${before} then ${s.fronts.length}`);
});

test('the same inputs always give the same picture', () => {
  const a = createMachCone({ mach: 1.9 });
  const b = createMachCone({ mach: 1.9 });
  run(a, 0.8);
  run(b, 0.8);
  assert.equal(a.fronts.length, b.fronts.length);
  for (let i = 0; i < a.fronts.length; i += 1) assert.equal(a.fronts[i].t0, b.fronts[i].t0);
  assert.equal(machConeAngle(a).measured, machConeAngle(b).measured);
});

test('the scene draws additive fronts and the emitter, and nothing runs off the source', () => {
  const s = createMachCone({ mach: 2.2 });
  const { marks, fronts, source } = machScene(s);
  const rings = marks.filter((m) => m.circ && m.stroke && m.plus);
  assert.ok(rings.length >= fronts, `one ring per front, got ${rings.length} for ${fronts} fronts`);
  assert.ok(marks.some((m) => m.circ && m.circ[2] === 2.8), 'the emitter itself');
  assert.ok(marks.some((m) => m.grad && m.plus), 'the emitter glow');
  assert.ok(source.x > 8 && source.x < MC_W - 8 && source.y > 8 && source.y < MC_H - 8, `source inside the card: ${source.x},${source.y}`);

  // Fronts spread away from the source towards the left, never towards the right of it.
  for (const f of s.fronts) {
    const c = frontCentre(s, f);
    assert.ok(c.x <= MC_SOURCE.x + 1e-9, 'the medium only carries fronts away from the source');
  }
});

test('a fresh front fades in and an old one fades out, so the apex does not turn into mush', () => {
  const s = createMachCone({ mach: 2, fadeIn: 0.3 });
  const nearest = (age) =>
    s.fronts.reduce((best, f) => (Math.abs(s.t - f.t0 - age) < Math.abs(s.t - best.t0 - age) ? f : best), s.fronts[0]);
  const alphaOf = (f) => {
    const r = frontRadius(s, f);
    const ring = machScene(s).marks.find((m) => m.circ && Math.abs(m.circ[2] - r) < 1e-6 && m.stroke === 1.35);
    return ring ? ring.alpha : 0;
  };
  const aNew = alphaOf(nearest(0.02));
  const aMid = alphaOf(nearest(0.9));
  const aOld = alphaOf(nearest(2.5));
  assert.ok(aNew < aMid, `the newest front is still fading in: ${aNew} vs ${aMid}`);
  assert.ok(aOld < aMid, `the oldest front is fading out: ${aOld} vs ${aMid}`);
});

test('the grid can be turned off and the speed changed mid-flight', () => {
  const s = createMachCone({ mach: 0.9 });
  const withGrid = machScene(s).marks.filter((m) => m.circ && m.circ[2] === 0.75).length;
  assert.ok(withGrid > 100, `dot grid present, got ${withGrid}`);
  machSetOptions(s, { showGrid: false });
  assert.equal(machScene(s).marks.filter((m) => m.circ && m.circ[2] === 0.75).length, 0);

  machSetOptions(s, { mach: 2.4 });
  run(s, 3.2);
  const stats = machStats(s);
  assert.ok(Math.abs(stats.mach - 2.4) < 0.01, `settles on the new speed, got ${stats.mach}`);
  assert.ok(Math.abs(stats.theoryDeg - (Math.asin(1 / stats.mach) * 180) / Math.PI) < 1e-9);
  assert.ok(Math.abs(stats.coneDeg - stats.theoryDeg) < 1e-9, `drawn ${stats.coneDeg} vs theory ${stats.theoryDeg}`);
});

test('a speed change opens or closes the cone smoothly instead of snapping it', () => {
  const s = createMachCone({ mach: 0.8 });
  run(s, 1.5);
  machSetOptions(s, { mach: 2.4 });
  const first = machStats(s).coneDeg;
  stepMach(s, 1 / 60);
  const afterOneFrame = machStats(s).coneDeg;
  assert.ok(Math.abs(afterOneFrame - first) < 1, `one frame moves the cone less than a degree: ${first.toFixed(2)} then ${afterOneFrame.toFixed(2)}`);
  const steps = [];
  for (let i = 0; i < 180; i += 1) {
    stepMach(s, 1 / 60);
    if (i % 30 === 0) steps.push(machStats(s).coneDeg);
  }
  const real = steps.filter((v) => v > 0);
  for (let i = 1; i < real.length; i += 1) {
    assert.ok(real[i] <= real[i - 1] + 1e-6, `the cone closes monotonically: ${real.map((v) => v.toFixed(1)).join(' > ')}`);
  }
  assert.ok(real[real.length - 1] < 26, `and reaches about asin(1/2.4): ${real[real.length - 1].toFixed(1)}`);
});

test('reset empties the field and the machine starts again', () => {
  const s = createMachCone({ mach: 2 });
  assert.ok(s.fronts.length > 0, 'it starts with a filled frame');
  machReset(s);
  assert.equal(s.fronts.length, 0);
  assert.equal(s.t, 0);
  run(s, 0.3);
  assert.ok(s.fronts.length > 0, 'it emits again');
});
