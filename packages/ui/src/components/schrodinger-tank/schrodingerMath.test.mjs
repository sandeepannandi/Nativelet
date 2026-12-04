import test from 'node:test';
import assert from 'node:assert/strict';
import { createTank, stepOnce, stepTank, launch, setLayout, norm, transmitted, moments, tankPixels, aimStart, aimMove, aimEnd, SQ_N } from './schrodingerMath.ts';

const free = () => createTank('free', false);

test('the split-operator step is unitary: the norm stays 1 over 400 steps, even with a barrier', () => {
  for (const layout of ['free', 'double', 'tunnel']) {
    const t = createTank(layout, false);
    assert.ok(Math.abs(norm(t) - 1) < 1e-12);
    for (let i = 0; i < 400; i++) stepOnce(t);
    assert.ok(Math.abs(norm(t) - 1) < 1e-9, layout + ' norm ' + norm(t));
  }
});

test('a free packet moves at p/m and spreads as sigma(t) = sigma0 sqrt(1 + (t / 2 sigma0^2)^2)', () => {
  const t = free();
  launch(t, 40, 64, 0.5, 0);
  const m0 = moments(t);
  for (let i = 0; i < 200; i++) stepOnce(t);
  const m1 = moments(t);
  assert.ok(Math.abs((m1.mx - m0.mx) - 0.5 * t.t) < 0.05, 'centre follows x = x0 + p t');
  const expect = 6 * Math.sqrt(1 + (t.t / (2 * 36)) ** 2);
  assert.ok(Math.abs(m1.sx - expect) / expect < 0.01, 'width ' + m1.sx + ' vs ' + expect);
  assert.ok(Math.abs(m1.my - 64) < 1e-3, 'no drift in y');
});

test('a high wall reflects almost everything, a thin wall above the packet energy lets some tunnel', () => {
  const run = layout => { const t = createTank(layout, false); for (let i = 0; i < 500; i++) stepOnce(t); return transmitted(t); };
  const tunnel = run('tunnel'), single = run('single'), double = run('double');
  assert.ok(tunnel > 0.03 && tunnel < 0.6, 'tunnelling ' + tunnel);
  assert.ok(single > 0.05 && single < 0.6, 'single slit ' + single);
  assert.ok(double > 0.03 && double < single, 'double passes less than single ' + double);
});

test('the absorbing edge removes probability once the packet reaches it', () => {
  const t = createTank('free', true);
  for (let i = 0; i < 700; i++) stepOnce(t);
  assert.ok(norm(t) < 0.5, 'norm after exit ' + norm(t));
  assert.ok(Number.isFinite(norm(t)));
});

test('double slit shows interference: the far field has several separated maxima', () => {
  const t = createTank('double', false);
  for (let i = 0; i < 420; i++) stepOnce(t);
  const prof = new Array(SQ_N).fill(0);
  for (let y = 0; y < SQ_N; y++) for (let x = 100; x < 112; x++) { const k = y * SQ_N + x; prof[y] += t.re[k] ** 2 + t.im[k] ** 2; }
  let peaks = 0; const top = Math.max(...prof);
  for (let y = 2; y < SQ_N - 2; y++) if (prof[y] > prof[y - 1] && prof[y] > prof[y + 1] && prof[y] > 0.15 * top) peaks++;
  assert.ok(peaks >= 2, 'peaks ' + peaks);
});

test('aiming launches a packet with the dragged momentum, stepTank is bounded, pixels are finite', () => {
  const t = createTank('free', false);
  aimStart(t, 80, 160); aimMove(t, 160, 160); aimEnd(t);
  const m0 = moments(t);
  stepTank(t, 1 / 60); stepTank(t, 10);
  assert.ok(moments(t).mx > m0.mx, 'moves right');
  const px = new Uint8ClampedArray(SQ_N * SQ_N * 4); tankPixels(t, px);
  assert.ok(px.every(v => Number.isFinite(v)) && px[3] === 255);
  setLayout(t, 'double');
  assert.ok(Math.abs(norm(t) - 1) < 1e-12);
});
