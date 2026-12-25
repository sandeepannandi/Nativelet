import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOTTLES,
  R,
  TREADS,
  WR_H,
  WR_W,
  wrAt,
  wrBox,
  wrDrag,
  wrGrab,
  wrInit,
  wrNeckGap,
  wrNeckHeld,
  wrNeckSeat,
  wrLabelFacing,
  wrPose,
  wrRelease,
  wrReset,
  wrScene,
  wrSettle,
  wrStep,
} from './rackMath.ts';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('three bottles, one in each tread, all inside the card', () => {
  const s = wrInit();
  assert.equal(s.bottles.length, 3);
  assert.equal(s.bottles.length, TREADS.length);
  for (let i = 0; i < 3; i += 1) {
    const box = wrBox(s, i);
    assert.ok(box.x > 0 && box.x + box.w < WR_W, `bottle ${i} inside the card sideways`);
    assert.ok(box.y > 0 && box.y + box.h < WR_H, `bottle ${i} inside the card`);
    near(s.bottles[i].s, 0, 1e-9, 'starts at rest');
  }
  assert.equal(new Set(BOTTLES.map((b) => b.name)).size, 3, 'every bottle is its own wine');
});

test('at rest a bottle sits in the bottom of its scoop', () => {
  const s = wrInit();
  for (let i = 0; i < 3; i += 1) {
    const p = s.profiles[i];
    const at = wrAt(p, 0);
    near(at.z, p.scoop.zc, 0.6, 'rests over the scoop');
    near(at.h, p.scoop.bottom + R, 0.35, 'the body touches the scoop');
  }
});

test('released inside the scoop it rolls back and settles in the notch', () => {
  const s = wrInit();
  s.bottles[0].s = 8;
  let flips = 0;
  let last = 0;
  for (let k = 0; k < 240; k += 1) {
    wrStep(s, 1 / 120);
    const v = s.bottles[0].v;
    if (last !== 0 && Math.sign(v) !== Math.sign(last)) flips += 1;
    last = v;
  }
  near(s.bottles[0].s, 0, 0.5, 'settled in the notch');
  assert.ok(flips <= 2, `settles without hunting (${flips} direction changes)`);
});

test('released past the lip it rolls out and comes to rest on the rail', () => {
  const s = wrInit();
  s.bottles[1].s = 24;
  wrSettle(s, 4);
  near(s.bottles[1].s, s.profiles[1].sMax, 0.4, 'rests against the rail');
  near(s.bottles[1].v, 0, 1e-6, 'at rest');
});

test('rolling is rolling: the turn is the distance over the radius', () => {
  const s = wrInit();
  for (const at of [10, 30, 60]) {
    s.bottles[2].s = at;
    near(wrPose(s, 2).turn, at / R, 1e-9, 'turn matches the roll');
  }
});

test('the label faces the viewer once the bottle is drawn out', () => {
  const s = wrInit();
  assert.ok(wrLabelFacing(s, 0) < -0.5, 'stored away from the front');
  s.bottles[0].s = s.profiles[0].sMax;
  assert.ok(wrLabelFacing(s, 0) > 0.9, 'faces the viewer when out');
});

test('any bottle can be pulled, and only that bottle moves', () => {
  for (let i = 0; i < 3; i += 1) {
    const s = wrInit();
    const box = wrBox(s, i);
    const hit = wrGrab(s, box.x + box.w / 2, box.y + box.h / 2);
    assert.equal(hit, i, `bottle ${i} can be grabbed`);
    for (let f = 0; f < 30; f += 1) wrDrag(s, box.x + box.w / 2, box.y + box.h / 2 + 60, 1 / 60);
    assert.ok(s.bottles[i].s > 20, `bottle ${i} rolled out`);
    for (const j of [0, 1, 2]) if (j !== i) near(s.bottles[j].s, 0, 1e-9, `bottle ${j} did not move`);
    wrRelease(s);
    wrSettle(s, 3);
    assert.ok(s.bottles[i].s > 20, 'stays out once drawn');
  }
});

test('reset puts every bottle back', () => {
  const s = wrInit();
  s.bottles[0].s = s.profiles[0].sMax;
  s.bottles[1].s = 40;
  wrReset(s);
  for (let i = 0; i < 3; i += 1) near(s.bottles[i].s, 0, 1e-9, 'back in the cradle');
});

test('the picture is deterministic and built from the solved geometry', () => {
  const a = wrInit();
  const b = wrInit();
  a.bottles[2].s = 33;
  b.bottles[2].s = 33;
  assert.deepEqual(wrScene(a), wrScene(b));
  const marks = wrScene(a);
  assert.ok(marks.length > 200, 'a full scene of marks');
  for (const m of marks) {
    if (m.k === 'poly') for (const p of m.pts) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), 'no stray geometry');
    if (m.k === 'text') assert.ok(m.size > 2 && m.size < 40, 'type is a sensible size');
  }
});

test('the neck sits in the saddle at rest and clears it on the way out', () => {
  const s = wrInit();
  for (let i = 0; i < 3; i += 1) {
    s.bottles[i].s = 0;
    assert.ok(wrNeckSeat(s, i) > 0.5, `bottle ${i}: the neck sits above the notch floor`);
    assert.ok(wrNeckHeld(s, i), `bottle ${i}: the neck is inside the saddle's notch`);
    let min = Infinity;
    for (let at = 0; at <= s.profiles[i].sMax; at += 1) {
      s.bottles[i].s = at;
      min = Math.min(min, wrNeckGap(s, i, true));
    }
    assert.ok(min > 1, `bottle ${i}: the neck clears the cut-out by ${min.toFixed(2)}`);
    let uncut = Infinity;
    for (let at = 0; at <= s.profiles[i].sMax; at += 1) {
      s.bottles[i].s = at;
      uncut = Math.min(uncut, wrNeckGap(s, i, false));
    }
    // A real Bordeaux neck is a third of the body across, so it clears the
    // shoulder's square corner even uncut; the cut-out is what turns that
    // hairline into a comfortable margin on the way out.
    assert.ok(min > uncut + 0.2, `bottle ${i}: the cut-out adds clearance (cut ${min.toFixed(2)} vs uncut ${uncut.toFixed(2)})`);
    s.bottles[i].s = 0;
  }
});

test('a bottle stays on its own tread through the whole travel', () => {
  const s = wrInit();
  for (let i = 0; i < 3; i += 1) {
    const t = TREADS[i];
    for (let at = s.profiles[i].sMin; at <= s.profiles[i].sMax; at += 1) {
      s.bottles[i].s = at;
      const p = wrPose(s, i);
      assert.ok(p.z > t.z0 - 1, `bottle ${i} stays on its tread`);
      assert.ok(p.z < t.z1 - 4, `bottle ${i} does not roll past the rail`);
    }
    s.bottles[i].s = 0;
  }
});
