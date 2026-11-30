import test from 'node:test';
import assert from 'node:assert/strict';
import { createLq, lqTouch, lqDrag, lqRelease, lqBegin, lqFinish, stepLq, takeEvents, lqScene, rubber, TRIGGER, MAX_REACH } from './refreshMath.ts';

const run = (s, sec, dt = 1 / 60) => { const ev = []; for (let t = 0; t < sec; t += dt) { stepLq(s, dt); ev.push(...takeEvents(s)); } return ev; };

test('rubber band is monotonic and bounded', () => {
  let prev = 0;
  for (let f = 0; f < 2000; f += 25) { const r = rubber(f); assert.ok(r >= prev && r < MAX_REACH); prev = r; }
  assert.equal(rubber(-5), 0);
});

test('short pull springs back without refreshing', () => {
  const s = createLq(); lqTouch(s, 180); lqDrag(s, 0, TRIGGER * 0.4); run(s, 0.3); lqRelease(s);
  const ev = run(s, 3); assert.ok(!ev.includes('refresh')); assert.equal(s.phase, 'idle');
});

test('long pull arms, refreshes on release, then finishes to idle', () => {
  const s = createLq(); lqTouch(s, 180); lqDrag(s, 0, TRIGGER + 60);
  let ev = run(s, 0.5); assert.ok(ev.includes('armed'));
  lqRelease(s); ev = run(s, 1.5); assert.ok(ev.includes('refresh'));
  lqFinish(s); run(s, 4); assert.equal(s.phase, 'idle');
});

test('scene is finite and stays idle-quiet', () => {
  const s = createLq(); lqTouch(s, 180); lqDrag(s, 30, TRIGGER + 40); run(s, 0.4);
  const sc = lqScene(s); assert.ok(sc.marks.length > 10);
  assert.ok(!JSON.stringify(sc).includes('NaN'));
  lqBegin(s); run(s, 6); lqFinish(s); run(s, 6);
  assert.equal(s.phase, 'idle'); assert.ok(!JSON.stringify(lqScene(s)).includes('NaN'));
});
