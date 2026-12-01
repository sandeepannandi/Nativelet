import test from 'node:test';
import assert from 'node:assert/strict';
import { createBb, bbTouch, bbMove, bbRelease, bbBlowOne, bbPopAll, stepBb, takeEvents, bbScene, filmRGB, MAX_R, BB_W, BB_H } from './bubbleMath.ts';

const run = (s, sec, dt = 1 / 60) => { const ev = []; for (let t = 0; t < sec; t += dt) { stepBb(s, dt); ev.push(...takeEvents(s)); } return ev; };

test('a held bubble inflates and stays under the size cap', () => {
  const s = createBb();
  assert.equal(bbTouch(s, 180, 300), 'blow');
  for (let i = 0; i < 600; i++) { bbMove(s, 180, 300); stepBb(s, 1 / 60); }
  assert.ok(s.bubbles[0].r > 60 && s.bubbles[0].r <= MAX_R);
});

test('a released bubble drifts, stays on screen and keeps finite state', () => {
  const s = createBb(); bbTouch(s, 180, 300);
  for (let i = 0; i < 120; i++) { bbMove(s, 180 + i, 300); stepBb(s, 1 / 60); }
  bbRelease(s); run(s, 6);
  for (const b of s.bubbles) { assert.ok(Number.isFinite(b.x + b.y + b.r)); assert.ok(b.x >= 0 && b.x <= BB_W && b.y >= 0 && b.y <= BB_H); }
});

test('poking a bubble pops it into droplets', () => {
  const s = createBb(); const b = bbBlowOne(s); run(s, 0.3);
  assert.equal(bbTouch(s, b.x, b.y), 'poke');
  const ev = run(s, 0.3);
  assert.ok(ev.includes('pop')); assert.equal(s.bubbles.length, 0); assert.ok(s.drops.length > 5 || s.rings.length > 0);
});

test('touching bubbles merge and conserve film area', () => {
  const s = createBb(); const a = bbBlowOne(s), b = bbBlowOne(s);
  a.x = 120; a.y = 200; a.vx = a.vy = 0; a.r = 40; b.x = 150; b.y = 200; b.vx = b.vy = 0; b.r = 40;
  const ev = run(s, 0.1);
  assert.ok(ev.includes('merge'));
  assert.equal(s.bubbles.length, 1);
  assert.ok(Math.abs(s.bubbles[0].r - Math.sqrt(3200)) < 4);
});

test('film goes black when thin and the scene is finite', () => {
  assert.ok(filmRGB(5)[3] < 0.12);
  const s = createBb(); bbBlowOne(s); bbBlowOne(s); run(s, 3);
  const sc = bbScene(s);
  assert.ok(sc.marks.length > 20);
  assert.ok(!JSON.stringify(sc).includes('NaN'));
});

test('pop all clears the sky', () => {
  const s = createBb(); bbBlowOne(s); bbBlowOne(s); bbPopAll(s); assert.equal(s.bubbles.length, 0);
});
