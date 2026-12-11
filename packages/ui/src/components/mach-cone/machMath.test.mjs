import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MC_H,
  MC_PRESETS,
  MC_W,
  MC_WAVE,
  createMachCone,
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

test('every front is a circle of the wave speed times its age', () => {
  const s = createMachCone({ mach: 2 });
  run(s, 0.7);
  assert.ok(s.fronts.length > 10, `expected fronts, got ${s.fronts.length}`);
  for (const f of s.fronts) {
    const age = s.t - f.t0;
    assert.ok(age >= 0 && age <= s.options.maxAge + 1e-9);
    assert.ok(Math.abs(frontRadius(s, f) - MC_WAVE * age) < 1e-9);
  }
});

test('the source holds the speed it was given', () => {
  for (const mach of [0.6, 1.8, 2.6]) {
    const s = createMachCone({ mach });
    run(s, 0.5);
    const v = sourceSpeed(mach);
    for (let i = 0; i < 30; i += 1) {
      stepMach(s, 1 / 60);
      const got = Math.hypot(s.vel.x, s.vel.y);
      assert.ok(Math.abs(got - v) / v < 0.06, `mach ${mach}: velocity ${got.toFixed(1)} vs ${v.toFixed(1)}`);
    }
    // And over a short run the distance covered matches the speed.
    const a = { ...s.source };
    for (let i = 0; i < 3; i += 1) stepMach(s, 1 / 60);
    const moved = Math.hypot(s.source.x - a.x, s.source.y - a.y);
    const expected = v * (3 / 60);
    assert.ok(Math.abs(moved - expected) / expected < 0.05, `mach ${mach}: moved ${moved.toFixed(2)}, expected ${expected.toFixed(2)}`);
  }
});

test('on a straight run the cone edge is the tangent every front shares, at asin(c/v)', () => {
  // A synthetic straight flight: fronts laid down along a line, source at the
  // end of it. This is the geometry the picture is built from, with no path
  // curvature to blur it.
  const mach = 1.8;
  const v = sourceSpeed(mach);
  const emitEvery = 0.05;
  const s = {
    options: { mach, emitEvery, maxAge: 2.2, showGrid: false },
    t: 0,
    theta: 0,
    source: { x: 0, y: 200 },
    prev: { x: 0, y: 200 },
    vel: { x: v, y: 0 },
    fronts: [],
    emitAcc: 0,
    version: 0,
  };
  for (let i = 30; i >= 1; i -= 1) {
    s.fronts.push({ x: -i * v * emitEvery, y: 200, t0: -i * emitEvery });
  }
  s.t = 0;

  const cone = machConeAngle(s);
  assert.ok(cone.theory !== null);
  assert.ok(Math.abs(cone.theory - Math.asin(1 / mach)) < 1e-12);
  assert.ok(cone.measured !== null);
  assert.ok(Math.abs(cone.measured - cone.theory) < 1e-9, `measured ${cone.measured} vs theory ${cone.theory}`);

  // Every front's tangent lies on the same two lines, which is what makes it a cone.
  const angles = s.fronts.map((f) => angleOf(s.source, machTangent(s, f)));
  const spread = Math.max(...angles) - Math.min(...angles);
  assert.ok(spread < 1e-9, `all edges on one line, spread ${spread}`);

  // And the touch point really sits on its front.
  const old = s.fronts[0];
  const touch = machTangent(s, old);
  const r = frontRadius(s, old);
  assert.ok(Math.abs(Math.hypot(touch.x - old.x, touch.y - old.y) - r) < 1e-9);
});

test('the live picture lands on the same cone angle', () => {
  const s = createMachCone({ mach: 1.8 });
  run(s, 1.2);
  const cone = machConeAngle(s);
  assert.ok(cone.measured !== null && cone.theory !== null);
  assert.ok(Math.abs(cone.measured - cone.theory) / cone.theory < 0.1, `drawn ${cone.measured} vs theory ${cone.theory}`);
});

test('below the wave speed there is no cone: the source sits inside its own fronts', () => {
  const s = createMachCone({ mach: MC_PRESETS.sub.mach });
  run(s, 1.4);
  const cone = machConeAngle(s);
  assert.equal(cone.theory, null, 'no cone below Mach 1');
  assert.equal(cone.measured, null, 'and no tangent from the source to any front');
  for (const f of s.fronts) {
    const d = Math.hypot(f.x - s.source.x, f.y - s.source.y);
    assert.ok(d < frontRadius(s, f) + 1e-9, 'every front has already passed the source');
    assert.equal(machTangent(s, f), null, 'nothing to touch');
  }
});

test('crossing the barrier opens the cone, and it narrows as Mach rises', () => {
  const widths = [1.2, 1.8, 2.7].map((mach) => {
    const s = createMachCone({ mach });
    run(s, 1.4);
    const m = machConeAngle(s).measured;
    assert.ok(m !== null, `a cone exists at mach ${mach}`);
    return m;
  });
  for (let i = 1; i < widths.length; i += 1) {
    assert.ok(widths[i] < widths[i - 1], `cone should narrow as Mach rises: ${widths.map((w) => w.toFixed(3)).join(' > ')}`);
  }
  assert.ok(widths[0] > Math.PI / 5, `just past the barrier the cone is wide, got ${widths[0]}`);
});

test('fronts are emitted at the set rate and culled when they age out', () => {
  const s = createMachCone({ mach: 2, emitEvery: 0.05, maxAge: 1 });
  run(s, 0.5);
  // Steady state is maxAge / emitEvery fronts on screen.
  assert.ok(Math.abs(s.fronts.length - 20) <= 2, `steady state should be about 20 fronts, got ${s.fronts.length}`);
  assert.ok(s.fronts.every((f) => s.t - f.t0 <= 1 + 1e-9), 'old fronts are dropped');

  // A shorter memory drops them sooner.
  const before = s.fronts.length;
  machSetOptions(s, { maxAge: 0.3 });
  stepMach(s, 1 / 60);
  assert.ok(s.fronts.length < before, `shortening the memory culls fronts: ${before} then ${s.fronts.length}`);
  assert.ok(s.fronts.every((f) => s.t - f.t0 <= 0.3 + 1e-9));
});

test('the same inputs always give the same picture', () => {
  const a = createMachCone({ mach: 1.9 });
  const b = createMachCone({ mach: 1.9 });
  run(a, 0.8);
  run(b, 0.8);
  assert.equal(a.fronts.length, b.fronts.length);
  for (let i = 0; i < a.fronts.length; i += 1) {
    assert.ok(Math.abs(a.fronts[i].x - b.fronts[i].x) < 1e-12);
    assert.ok(Math.abs(a.fronts[i].t0 - b.fronts[i].t0) < 1e-12);
  }
  assert.equal(machConeAngle(a).measured, machConeAngle(b).measured);
});

test('the scene draws additive fronts, the emitter, and keeps it all on the card', () => {
  const s = createMachCone({ mach: 2.2 });
  const { marks, fronts, source } = machScene(s);
  const rings = marks.filter((m) => m.circ && m.stroke && m.plus);
  assert.ok(rings.length >= fronts, `one ring per front, got ${rings.length} for ${fronts} fronts`);
  assert.ok(marks.some((m) => m.circ && m.circ[2] === 2.6), 'the emitter itself');
  assert.ok(marks.some((m) => m.grad && m.plus), 'the emitter glow');
  assert.ok(source.x > 8 && source.x < MC_W - 8 && source.y > 8 && source.y < MC_H - 8, `source inside the card: ${source.x},${source.y}`);

  // The path is closed, so a full loop keeps the source inside the card.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < 600; i += 1) {
    stepMach(s, 1 / 60);
    minX = Math.min(minX, s.source.x);
    maxX = Math.max(maxX, s.source.x);
    minY = Math.min(minY, s.source.y);
    maxY = Math.max(maxY, s.source.y);
  }
  assert.ok(minX > 20 && maxX < MC_W - 20 && minY > 20 && maxY < MC_H - 20, `stays in frame: ${minX},${maxX},${minY},${maxY}`);
});

test('the grid can be turned off and the speed can be changed mid-flight', () => {
  const s = createMachCone({ mach: 0.9 });
  const withGrid = machScene(s).marks.filter((m) => m.circ && m.circ[2] === 0.75).length;
  assert.ok(withGrid > 100, `dot grid present, got ${withGrid}`);
  machSetOptions(s, { showGrid: false });
  assert.equal(machScene(s).marks.filter((m) => m.circ && m.circ[2] === 0.75).length, 0);

  machSetOptions(s, { mach: 2.4 });
  run(s, 1.4);
  const stats = machStats(s);
  assert.ok(Math.abs(stats.mach - 2.4) < 1e-12);
  assert.ok(stats.theoryDeg > 20 && stats.theoryDeg < 30, `asin(1/2.4) is about 24.6 degrees, got ${stats.theoryDeg}`);
  assert.ok(Math.abs(stats.coneDeg - stats.theoryDeg) / stats.theoryDeg < 0.05, `drawn ${stats.coneDeg} vs theory ${stats.theoryDeg}`);
});

test('reset empties the field and the machine starts again from rest', () => {
  const s = createMachCone({ mach: 2 });
  run(s, 0.6);
  assert.ok(s.fronts.length > 0);
  machReset(s);
  assert.equal(s.fronts.length, 0);
  assert.equal(s.t, 0);
  run(s, 0.2);
  assert.ok(s.fronts.length > 0, 'it emits again');
});
