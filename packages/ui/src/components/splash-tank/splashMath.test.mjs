import test from 'node:test';
import assert from 'node:assert/strict';
import { createSplash, stepSplash, splashTouch, splashMove, splashRelease, splashPour, splashSetOptions, takeSplashEvents, splashScene, splashCount, SPLASH_DEFAULTS, SP_W, SP_H } from './splashMath.ts';

const run = (s, sec) => { const ev = []; for (let t = 0; t < sec; t += 1 / 60) { stepSplash(s, 1 / 60); ev.push(...takeSplashEvents(s)); } return ev; };
const meanSpeed = s => { let e = 0; for (let i = 0; i < s.n; i++) e += Math.hypot(s.vx[i], s.vy[i]); return e / s.n; };
const inTank = s => { for (let i = 0; i < s.n; i++) { if (s.x[i] < 28 || s.x[i] > 292 || s.y[i] < 6 || s.y[i] > 388) return false; } return true; };

test('a fresh tank is full of still water with a drawable scene', () => {
  const s = createSplash();
  assert.ok(splashCount(s) >= 700);
  assert.ok(splashScene(s).marks.length > 8);
  assert.ok(!/NaN|Infinity/.test(JSON.stringify(splashScene(s).marks)));
});

test('the water settles calm and stays in the tank', () => {
  const s = createSplash();
  run(s, 4);
  assert.ok(meanSpeed(s) < 8, `expected calm water, mean speed ${meanSpeed(s).toFixed(1)}`);
  assert.ok(inTank(s), 'every particle inside the glass');
  assert.ok(s.bulkTop > 240 && s.bulkTop < 310, `surface near the rest level, got ${s.bulkTop.toFixed(0)}`);
});

test('stirring injects energy and a hard flick throws spray', () => {
  const s = createSplash();
  run(s, 3);
  const calm = meanSpeed(s);
  splashTouch(s, 160, 320);
  let minY = 1e9;
  for (let t = 0; t < 1.5; t += 1 / 60) {
    stepSplash(s, 1 / 60);
    splashMove(s, 160 + Math.sin(t * 14) * 80, 320);
    for (let i = 0; i < s.n; i++) minY = Math.min(minY, s.y[i]);
  }
  assert.ok(meanSpeed(s) > calm * 10, 'stirred water moves fast');
  assert.ok(minY < s.bulkTop - 60, `spray rises well above the surface, minY ${minY.toFixed(0)}`);
  splashRelease(s);
  assert.ok(inTank(s), 'spray stays inside the glass');
});

test('water resettles after the finger lifts', () => {
  const s = createSplash();
  run(s, 2);
  splashTouch(s, 160, 320);
  for (let t = 0; t < 1; t += 1 / 60) { stepSplash(s, 1 / 60); splashMove(s, 160 + Math.sin(t * 12) * 70, 320); }
  splashRelease(s);
  run(s, 4);
  assert.ok(meanSpeed(s) < 8, `resettled, mean speed ${meanSpeed(s).toFixed(1)}`);
});

test('the ambient drip fires drop events until the first touch', () => {
  const s = createSplash(5);
  const n0 = splashCount(s);
  const ev = run(s, 6);
  assert.ok(ev.filter(e => e === 'drop').length >= 2, 'droplets land and ripple');
  assert.ok(splashCount(s) > n0, 'drip adds water');
  const s2 = createSplash(5);
  splashTouch(s2, 160, 320);
  const ev2 = run(s2, 6);
  splashRelease(s2);
  assert.ok(!ev2.includes('drop'), 'no drip after the first touch');
});

test('pour drops a jug that splashes', () => {
  const s = createSplash(11, { drip: false });
  run(s, 2);
  const n0 = splashCount(s);
  splashPour(s);
  assert.ok(takeSplashEvents(s).includes('pour'));
  const ev = run(s, 2.5);
  assert.ok(splashCount(s) === n0 + 56, 'pour adds a jug of water');
  assert.ok(ev.includes('splash'), 'the pour lands with a splash');
  assert.ok(inTank(s));
});

test('the same seed runs deterministically', () => {
  const a = createSplash(99), b = createSplash(99);
  run(a, 2); run(b, 2);
  let drift = 0;
  for (let i = 0; i < a.n; i++) drift = Math.max(drift, Math.abs(a.x[i] - b.x[i]) + Math.abs(a.y[i] - b.y[i]));
  assert.equal(drift, 0, 'identical runs stay identical');
});

test('options clamp and apply live', () => {
  const s = createSplash();
  splashSetOptions(s, { speed: 99, tint: '#2fd4c4' });
  assert.equal(s.o.speed, 2);
  assert.equal(s.o.tint, '#2fd4c4');
  splashSetOptions(s, { speed: -4 });
  assert.equal(s.o.speed, 0.4);
  splashSetOptions(s, { speed: NaN });
  assert.equal(s.o.speed, SPLASH_DEFAULTS.speed);
});

test('speed scales the motion', () => {
  const framesToSplash = speed => {
    const s = createSplash(7, { speed, drip: false });
    run(s, 1.5);
    splashPour(s);
    takeSplashEvents(s);
    for (let f = 0; f < 600; f++) { stepSplash(s, 1 / 60); if (takeSplashEvents(s).includes('splash')) return f; }
    return 600;
  };
  const slow = framesToSplash(0.4), fast = framesToSplash(2);
  assert.ok(fast < slow, `fast lands in ${fast} frames, slow in ${slow}`);
  assert.ok(fast < 90, `fast pour lands quickly, ${fast} frames`);
});

test('the scene stays finite through a pour and a violent stir', () => {
  const s = createSplash(3);
  splashPour(s);
  splashTouch(s, 100, 300);
  for (let t = 0; t < 2; t += 1 / 60) { stepSplash(s, 1 / 60); splashMove(s, 100 + (t * 400 % 160), 300 - (t * 300 % 80)); }
  splashRelease(s);
  run(s, 1);
  assert.ok(!/NaN|Infinity/.test(JSON.stringify(splashScene(s))), 'no NaN or Infinity in any mark');
  assert.ok(inTank(s), 'nothing escaped the glass');
});
