import test from 'node:test';
import assert from 'node:assert/strict';
import { createLl, stepLl, takeEvents, llScene, llTouch, llMove, llRelease, llStir, llSetHeat, contourPath, buildField, fieldBlobs, LL_W, LL_H, FLOOR } from './lavaMath.ts';

const run = (s, sec, dt = 1 / 60) => { const ev = []; for (let t = 0; t < sec; t += dt) { stepLl(s, dt); ev.push(...takeEvents(s)); } return ev; };
const wax = s => s.pool + s.blobs.reduce((a, b) => a + Math.PI * b.r * b.r, 0);

test('wax volume is conserved while blobs rise, merge, split and settle', () => {
  const s = createLl(); const v0 = wax(s);
  run(s, 240);
  assert.ok(Math.abs(wax(s) - v0) / v0 < 0.02, `${wax(s)} vs ${v0}`);
});

test('the lamp keeps cycling: blobs rise, merge and split, state stays finite and inside the glass', () => {
  const s = createLl(); const ev = run(s, 180);
  assert.ok(ev.includes('merge') && ev.includes('split') && ev.includes('settle'));
  for (const b of s.blobs) { assert.ok(Number.isFinite(b.x + b.y + b.r + b.T)); assert.ok(b.x > 0 && b.x < LL_W && b.y > 60 && b.y < FLOOR); }
  assert.ok(s.blobs.length >= 1);
});

test('hot wax rises and cold wax sinks', () => {
  const s = createLl(); s.blobs.length = 0; llStir(s);
  const a = { id: 90, x: 160, y: 400, vx: 0, vy: 0, r: 22, T: 1, st: 0, vst: 0, ph: 0, grp: 0, lock: 0, kick: 0 };
  const b = { ...a, id: 91, x: 160, y: 150, T: 0.05 };
  s.blobs.push(a, b); s.poolT = 0; run(s, 3);
  assert.ok(a.vy < -5, 'hot blob rises'); assert.ok(b.vy > 3, 'cold blob sinks');
});

test('touching wax warms it and pulls it toward the finger', () => {
  const s = createLl(); const b = s.blobs[0]; const T0 = b.T = 0.2;
  assert.equal(llTouch(s, b.x, b.y), 'warm');
  llMove(s, b.x + 50, b.y); run(s, 0.5); llRelease(s);
  assert.ok(b.T > T0 + 0.2); assert.ok(b.vx > 2 || b.x > 160 - 50);
});

test('the contour closes into smooth loops and the scene is finite', () => {
  const s = createLl(); run(s, 5);
  const field = buildField(fieldBlobs(s)); const d = contourPath(field, 0.42);
  assert.ok(d.startsWith('M') && d.endsWith('Z'));
  const sc = llScene(s);
  assert.ok(sc.marks.length > 20 && sc.clips.length >= 2);
  assert.ok(!JSON.stringify(sc).includes('NaN'));
});

test('heat setting speeds up the pool', () => {
  const a = createLl(3), b = createLl(3); llSetHeat(a, 0); llSetHeat(b, 1);
  a.poolT = b.poolT = 0; run(a, 8); run(b, 8);
  assert.ok(b.poolT > a.poolT);
});
