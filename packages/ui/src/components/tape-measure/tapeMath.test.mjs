import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TW_BLADE_T,
  TW_CASE,
  TW_H,
  TW_MAX,
  TW_MM_MAX,
  TW_MOUTH,
  TW_W,
  tapeBladePath,
  tapeCreate,
  tapeDrag,
  tapeGrab,
  tapeHitBlade,
  tapeHookPose,
  tapeIsOut,
  tapeMm,
  tapeRelease,
  tapeReset,
  tapeRun,
  tapeScene,
  tapeShape,
  tapeStep,
  tapeToggleLock,
  tapeDragLock,
  tapeHitLock,
  tapeReleaseLock,
  TW_LOCK,
  twBladePoint,
} from './tapeMath.ts';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

function pull(sim, x, y) {
  const h = tapeHookPose(sim);
  assert.ok(tapeGrab(sim, h.x, h.y), 'the blade can be grabbed at its hook');
  tapeDrag(sim, x, y);
}

test('a fresh tape is closed and reads zero', () => {
  const sim = tapeCreate();
  assert.equal(sim.len, 0);
  assert.equal(tapeMm(sim), 0);
  assert.equal(tapeIsOut(sim), false);
  assert.equal(tapeBladePath(tapeShape(sim)), '');
});

test('a taut blade comes out straight along the line to the hook', () => {
  const sim = tapeCreate();
  sim.len = 40;
  const hook = tapeHookPose(sim);
  pull(sim, TW_MOUTH.x, TW_MOUTH.y - 140);
  const shape = tapeShape(sim);
  assert.ok(shape.curl < 1e-5, 'a taut blade has no curl at all');
  assert.ok(near(shape.dir, 0, 1e-6), 'pulled straight up, the blade points straight up');
  const tip = twBladePoint(shape, shape.len);
  assert.ok(near(tip.x, TW_MOUTH.x, 0.001), 'the blade stands on the mouth');
  assert.ok(near(TW_MOUTH.y - tip.y, sim.len, 0.6), 'and reaches its full length upward');
});

test('the blade goes wherever the hook is dragged', () => {
  for (const [dx, dy] of [[100, -40], [-100, -60], [90, -90], [0, -200], [-60, -150]]) {
    const want = Math.atan2(dx, -dy);
    const sim = tapeCreate();
    sim.len = 30;
    const hook = tapeHookPose(sim);
    pull(sim, hook.x, hook.y - 40);
    tapeDrag(sim, TW_MOUTH.x + dx, TW_MOUTH.y + dy);
    const shape = tapeShape(sim);
    assert.ok(Math.abs(shape.dir - want) < 0.02, `dragging to (${dx}, ${dy}) points the blade at ${shape.dir.toFixed(3)}, wanted ${want}`);
    const tip = twBladePoint(shape, shape.len);
    assert.ok(Math.hypot(tip.x - (TW_MOUTH.x + dx), tip.y - (TW_MOUTH.y + dy)) < 0.3, 'the hook ends under the finger');
    assert.ok(shape.len >= Math.hypot(dx, dy) - 1e-6, 'pulling further pays out more blade');
  }
});

test('bringing the finger back bows the blade instead of shortening it', () => {
  const sim = tapeCreate();
  sim.len = 30;
  const hook = tapeHookPose(sim);
  pull(sim, hook.x, hook.y - 200);
  const out = sim.len;
  tapeDrag(sim, TW_MOUTH.x, TW_MOUTH.y - 70);
  const shape = tapeShape(sim);
  assert.ok(near(sim.len, out, 1e-6), 'the blade does not go back in while it is still held');
  assert.ok(shape.curl > 0.5, `the slack bows the blade, curl ${shape.curl.toFixed(2)}`);
  assert.ok(shape.reach < sim.len, 'the hook is closer than the blade is long');
  const tip = twBladePoint(shape, shape.len);
  assert.ok(Math.hypot(tip.x - TW_MOUTH.x, tip.y - (TW_MOUTH.y - 70)) < 0.3, 'and the blade still ends at the finger');
});

test('the bowed blade stays inside the card', () => {
  for (const [dir, reach] of [[0, 40], [1.4, 60], [-1.4, 60], [2.4, 40], [-2.4, 40]]) {
    const sim = tapeCreate();
    sim.len = 260;
    sim.dir = dir;
    sim.reach = reach;
    const shape = tapeShape(sim);
    for (const p of shape.pts) {
      assert.ok(p.x > 0 && p.x < TW_W, `x ${p.x.toFixed(1)} inside the frame`);
      assert.ok(p.y > 0 && p.y < TW_H, `y ${p.y.toFixed(1)} inside the frame`);
    }
  }
});

test('the hook cannot be dragged off the card', () => {
  const sim = tapeCreate();
  sim.len = 30;
  const hook = tapeHookPose(sim);
  pull(sim, hook.x, hook.y - 60);
  tapeDrag(sim, 900, -400);
  const shape = tapeShape(sim);
  const tip = twBladePoint(shape, shape.len);
  assert.ok(tip.x <= TW_W - 15 && tip.y >= 15, 'the blade stops at the edge instead of leaving the frame');
});

test('the blade is drawn with the print on it and no font', () => {
  const sim = tapeCreate();
  sim.len = 200;
  sim.reach = 200;
  const scene = tapeScene(sim);
  const steel = scene.marks.findIndex((m) => m.k === 'path' && m.fill && typeof m.fill === 'object' && !m.fill.radial && String(m.fill.stops[0][1]).startsWith('rgb('));
  const ticks = scene.marks.filter((m) => m.k === 'path' && m.stroke === '#1f2429').length;
  const caseBody = scene.marks.findIndex((m) => m.k === "rect" && m.x === TW_CASE.x && m.y === TW_CASE.y);
  assert.ok(steel > 0, 'the steel is in the scene');
  assert.ok(ticks > 40, `graduations are drawn on the blade, got ${ticks}`);
  assert.ok(caseBody > steel, 'the case is drawn over the blade, so the blade runs into the mouth');
});

test('the blade never doubles back on itself while it is taut', () => {
  const sim = tapeCreate();
  sim.len = 240;
  sim.reach = 240;
  const shape = tapeShape(sim);
  for (let i = 1; i < shape.pts.length; i++) {
    const a = shape.pts[i - 1];
    const b = shape.pts[i];
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) > 0, 'consecutive samples advance');
  }
});

test('letting go springs the blade home and it stops hard', () => {
  const sim = tapeCreate();
  sim.len = 30;
  const hook = tapeHookPose(sim);
  pull(sim, hook.x, hook.y - 190);
  const out = sim.len;
  assert.ok(out > 180);
  tapeRelease(sim);
  assert.equal(sim.held, false);
  tapeRun(sim, 0.06);
  assert.ok(sim.len < out, 'the spring starts pulling it back');
  let sawBounce = false;
  for (let i = 0; i < 700; i++) {
    tapeStep(sim, 1 / 240);
    if (sim.len > 0.5 && sim.vel > 0) sawBounce = true;
  }
  assert.ok(sawBounce, 'it rebounds off the stop');
  assert.equal(sim.len, 0, 'and comes to rest against it');
  assert.ok(Math.abs(sim.shake) > 0 || Math.abs(sim.ring) > 0, 'the case kicks or the blade rings');
});

test('the thumb lock holds the blade where it is, in any direction', () => {
  const sim = tapeCreate();
  sim.len = 160;
  sim.dir = -0.8;
  sim.reach = 160;
  tapeToggleLock(sim);
  assert.equal(sim.locked, true);
  tapeRun(sim, 1.5);
  assert.ok(near(sim.len, 160, 0.5), 'a locked blade stays out');
  assert.ok(near(sim.dir, -0.8, 1e-9), 'and keeps the direction it was left in');
  tapeToggleLock(sim);
  tapeRun(sim, 1.5);
  assert.ok(near(sim.len, 0, 0.5), 'unlocking lets it run home');
});

test('the steel is shaded across its width and rolls as it bends', () => {
  const flat = tapeCreate();
  flat.len = 200;
  flat.reach = 200;
  const bent = tapeCreate();
  bent.len = 220;
  bent.reach = 70;
  const quads = (sim) => tapeScene(sim).marks.filter((m) => m.k === 'path' && m.fill && typeof m.fill === 'object' && String(m.fill.stops[0][1]).startsWith('rgb('));
  const a = quads(flat);
  const b = quads(bent);
  assert.ok(a.length > 10, 'the blade is drawn as many short quads');
  const first = a[0].fill.stops;
  assert.notEqual(first[0][1], first[2][1], 'one edge of the strip is lit and the other is not');
  const widths = (marks) => marks.map((m) => m.d.length);
  assert.notDeepEqual(widths(a), widths(b), 'the bend changes the shading along the blade');
  const narrow = (sim) => {
    const sc = tapeScene(sim).marks.filter((m) => m.k === 'path' && typeof m.fill === 'object' && m.fill.stops);
    return sc.length;
  };
  assert.ok(narrow(bent) > 0, 'the bent blade still draws its steel');
});

test('the thumb slide is a slider: dragging it bites the lock', () => {
  const sim = tapeCreate();
  sim.len = 160;
  sim.reach = 160;
  assert.ok(tapeHitLock(TW_LOCK.x + 10, TW_LOCK.y + 10), 'the slide can be pressed');
  assert.ok(!tapeHitLock(TW_LOCK.x + 10, TW_LOCK.y - 40), 'and not from far above it');
  tapeDragLock(sim, TW_LOCK.y + 2);
  assert.equal(sim.locked, false, 'up is released');
  tapeDragLock(sim, TW_LOCK.y + 26);
  assert.equal(sim.locked, true, 'down is bitten');
  assert.ok(sim.lockPos > 0.9, 'the slide travelled to the bottom');
  tapeReleaseLock(sim);
  tapeRun(sim, 1.2);
  assert.ok(near(sim.len, 160, 0.6), 'a bitten slide holds the blade');
  tapeDragLock(sim, TW_LOCK.y + 2);
  tapeReleaseLock(sim);
  tapeRun(sim, 1.6);
  assert.ok(near(sim.len, 0, 0.6), 'sliding it back lets the blade run home');
});

test('the case leans against the pull and settles back', () => {
  const sim = tapeCreate();
  sim.len = 30;
  const h = tapeHookPose(sim);
  tapeGrab(sim, h.x, h.y);
  tapeDrag(sim, TW_MOUTH.x + 150, TW_MOUTH.y - 120);
  tapeRun(sim, 0.4);
  const lean = sim.tilt;
  assert.ok(lean < 0, `pulling right tips the case left, tilt ${lean.toFixed(4)}`);
  assert.ok(Math.abs(lean) < 0.12, 'and only a little');
  tapeRelease(sim);
  tapeRun(sim, 2);
  assert.ok(Math.abs(sim.tilt) < 0.002, 'it settles back upright');
});

test('the tape reads millimetres off the blade', () => {
  const sim = tapeCreate();
  sim.len = TW_MAX;
  assert.equal(tapeMm(sim), TW_MM_MAX);
  sim.len = TW_MAX / 2;
  assert.equal(tapeMm(sim), Math.round(TW_MM_MAX / 2));
});

test('the blade is wide enough to read and can be grabbed anywhere along it', () => {
  assert.ok(TW_BLADE_T >= 10);
  const sim = tapeCreate();
  sim.len = 200;
  sim.reach = 200;
  const shape = tapeShape(sim);
  for (const s of [10, 90, 190]) {
    const p = twBladePoint(shape, s);
    assert.ok(tapeHitBlade(sim, p.x, p.y), `a press at ${s} along the blade catches it`);
  }
  assert.ok(!tapeHitBlade(sim, TW_MOUTH.x + 120, TW_MOUTH.y), 'empty paper is not the blade');
});

test('the same input gives the same scene', () => {
  const a = tapeCreate();
  const b = tapeCreate();
  a.len = 137.5;
  a.dir = 0.6;
  a.reach = 90;
  b.len = 137.5;
  b.dir = 0.6;
  b.reach = 90;
  assert.equal(JSON.stringify(tapeScene(a).marks), JSON.stringify(tapeScene(b).marks));
});

test('reset closes the tape and clears the shape', () => {
  const sim = tapeCreate();
  sim.len = 200;
  sim.dir = 1.1;
  sim.reach = 80;
  tapeRun(sim, 1);
  tapeToggleLock(sim);
  tapeReset(sim);
  assert.equal(sim.len, 0);
  assert.equal(sim.dir, 0);
  assert.equal(sim.reach, 0);
  assert.equal(sim.locked, false);
  assert.equal(sim.shake, 0);
  assert.equal(sim.ring, 0);
});
