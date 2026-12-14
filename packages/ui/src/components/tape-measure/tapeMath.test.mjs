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
  tapeHitHook,
  tapeHookPose,
  tapeIsOut,
  tapeMm,
  tapeRelease,
  tapeReset,
  tapeRun,
  tapeScene,
  tapeStep,
  tapeToggleLock,
  twBladePoint,
  twLean,
} from './tapeMath.ts';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('a fresh tape is closed and reads zero', () => {
  const sim = tapeCreate();
  assert.equal(sim.len, 0);
  assert.equal(tapeMm(sim), 0);
  assert.equal(tapeIsOut(sim), false);
  assert.equal(tapeBladePath(sim.len), '');
});

test('the blade leaves the mouth straight up and stiff', () => {
  const sim = tapeCreate();
  sim.len = TW_MAX * 0.2;
  assert.equal(twLean(sim.len), 0, 'a short blade does not lean at all');
  const base = twBladePoint(sim.len, 0);
  const tip = twBladePoint(sim.len, sim.len);
  assert.ok(near(base.x, TW_MOUTH.x, 1e-6), 'the blade starts at the mouth');
  assert.ok(near(tip.x, TW_MOUTH.x, 1e-6), 'and stands straight up');
  assert.ok(near(TW_MOUTH.y - tip.y, sim.len, 0.5), 'reaching its full length upward');
});

test('a long blade leans over and droops', () => {
  const sim = tapeCreate();
  sim.len = TW_MAX;
  const lean = twLean(TW_MAX);
  assert.ok(lean > 1.0 && lean < 1.3, `full lean is about 68 degrees, got ${lean}`);
  const tip = twBladePoint(sim.len, sim.len);
  assert.ok(tip.x > TW_MOUTH.x + 60, 'the tip has swung out to the right');
  assert.ok(TW_MOUTH.y - tip.y < sim.len * 0.85, 'and it no longer reaches straight up');
  const mid = twBladePoint(sim.len, sim.len / 2);
  assert.ok(mid.x > TW_MOUTH.x, 'the blade bends rather than kinking at the tip');
  assert.ok(mid.x < tip.x, 'the lean grows toward the tip');
});

test('the blade never doubles back on itself', () => {
  for (const len of [20, 80, 150, 240, TW_MAX]) {
    let lastX = -Infinity;
    for (let s = 0; s <= len; s += len / 24) {
      const p = twBladePoint(len, s);
      assert.ok(p.x >= lastX - 1e-9, 'x is monotone along the blade');
      lastX = p.x;
    }
  }
});

test('dragging the hook pays out the blade and letting go springs it home', () => {
  const sim = tapeCreate();
  sim.len = 30;
  const hook = tapeHookPose(sim);
  assert.ok(tapeHitHook(sim, hook.x, hook.y));
  assert.ok(tapeGrab(sim, hook.x, hook.y), 'the hook can be grabbed');
  tapeDrag(sim, TW_MOUTH.x + 10, TW_MOUTH.y - 180);
  assert.ok(near(sim.len, 174, 1), 'the blade follows the finger');
  tapeRelease(sim);
  assert.equal(sim.held, false);
  tapeRun(sim, 0.06);
  assert.ok(sim.len < 174, 'the spring starts pulling it back');
  tapeRun(sim, 1.4);
  assert.equal(sim.len, 0, 'and it comes all the way in');
});

test('the blade hits a hard stop and rattles instead of easing in', () => {
  const sim = tapeCreate();
  sim.len = 150;
  tapeRun(sim, 1.2);
  assert.equal(sim.len, 0);
  assert.ok(Math.abs(sim.shake) > 0 || Math.abs(sim.ring) > 0, 'the case kicks or the blade rings');
  // The blade bounces off the stop rather than stopping dead at it.
  const bounced = tapeCreate();
  bounced.len = 150;
  let sawBounce = false;
  for (let i = 0; i < 400; i++) {
    tapeStep(bounced, 1 / 240);
    if (bounced.len > 0.5 && bounced.vel > 0) sawBounce = true;
  }
  assert.ok(sawBounce, 'it rebounds off the stop');
});

test('the thumb lock holds the blade where it is', () => {
  const sim = tapeCreate();
  sim.len = 120;
  tapeToggleLock(sim);
  assert.equal(sim.locked, true);
  tapeRun(sim, 1.5);
  assert.ok(near(sim.len, 120, 0.5), 'a locked blade stays out');
  tapeToggleLock(sim);
  tapeRun(sim, 1.5);
  assert.ok(near(sim.len, 0, 0.5), 'unlocking lets it run home');
});

test('the tape reads millimetres off the blade', () => {
  const sim = tapeCreate();
  sim.len = TW_MAX;
  assert.equal(tapeMm(sim), TW_MM_MAX);
  sim.len = TW_MAX / 2;
  assert.equal(tapeMm(sim), Math.round(TW_MM_MAX / 2));
});

test('the blade is drawn over the case mouth, under nothing it should cover', () => {
  const sim = tapeCreate();
  sim.len = 200;
  const scene = tapeScene(sim);
  const blade = scene.marks.findIndex((m) => m.k === 'path' && m.fill === '#c3ccd3');
  const caseBody = scene.marks.findIndex((m) => m.k === 'rect' && m.x === TW_CASE.x && m.y === TW_CASE.y);
  assert.ok(blade > 0, 'the steel is in the scene');
  assert.ok(caseBody > blade, 'the case is drawn after the blade, so the blade runs into the mouth');
});

test('the blade is wide enough to read and sits inside the scene when it is out', () => {
  assert.ok(TW_BLADE_T >= 10);
  const sim = tapeCreate();
  sim.len = TW_MAX;
  for (let s = 0; s <= sim.len; s += 4) {
    const p = twBladePoint(sim.len, s);
    assert.ok(p.x > 0 && p.x < TW_W, 'x stays in frame');
    assert.ok(p.y > 0 && p.y < TW_H, 'y stays in frame');
  }
});

test('the same input gives the same scene', () => {
  const a = tapeCreate();
  const b = tapeCreate();
  a.len = 137.5;
  b.len = 137.5;
  assert.equal(JSON.stringify(tapeScene(a).marks), JSON.stringify(tapeScene(b).marks));
});

test('reset closes the tape and clears the rattle', () => {
  const sim = tapeCreate();
  sim.len = 200;
  tapeRun(sim, 1);
  tapeToggleLock(sim);
  tapeReset(sim);
  assert.equal(sim.len, 0);
  assert.equal(sim.locked, false);
  assert.equal(sim.shake, 0);
  assert.equal(sim.ring, 0);
});
