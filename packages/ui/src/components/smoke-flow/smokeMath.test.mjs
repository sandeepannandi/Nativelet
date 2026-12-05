import test from 'node:test';
import assert from 'node:assert/strict';
import { SF_N, SF_SIZE, createFlow, stepFlow, splat, stirStart, stirMove, stirEnd, clearFlow, divergence, totalDye, enstrophy, flowPixels, hueRgb } from './smokeMath.ts';

const grid = v => (v / SF_SIZE) * (SF_N - 1);
const calm = () => createFlow({ ambient: false, buoyancy: 0 });

test('the velocity field stays divergence-free while the smoke is stirred', () => {
  const s = calm();
  stirStart(s, SF_SIZE * 0.2, SF_SIZE * 0.5);
  stirMove(s, SF_SIZE * 0.8, SF_SIZE * 0.5);
  stirEnd(s);
  for (let i = 0; i < 120; i++) stepFlow(s, 1 / 60);
  const speed = Math.max(...Array.from(s.u, Math.abs), ...Array.from(s.v, Math.abs));
  assert.ok(divergence(s) < speed * 0.02 + 1e-4, `divergence ${divergence(s)} vs speed ${speed}`);
});

test('dye dissipates: with no new smoke the total dye decays exponentially', () => {
  const s = calm();
  splat(s, grid(SF_SIZE / 2), grid(SF_SIZE / 2), 0, 0, 1, 0.3);
  const d0 = totalDye(s);
  for (let i = 0; i < 120; i++) stepFlow(s, 1 / 60);
  const d1 = totalDye(s);
  for (let i = 0; i < 120; i++) stepFlow(s, 1 / 60);
  const d2 = totalDye(s);
  assert.ok(d1 < d0 * 0.75 && d2 < d1, `decay ${d0} -> ${d1} -> ${d2}`);
  assert.ok(d2 > d0 * 0.05, 'smoke lingers for seconds, not frames');
});

test('dye advects with the flow: a stirred blob travels along the stroke', () => {
  const s = calm();
  stirStart(s, SF_SIZE * 0.25, SF_SIZE * 0.5);
  stirMove(s, SF_SIZE * 0.75, SF_SIZE * 0.5);
  stirEnd(s);
  const com = () => {
    let mx = 0, tot = 0;
    for (let y = 0; y < SF_N; y++) for (let x = 0; x < SF_N; x++) {
      const d = s.r[x + y * SF_N] + s.g[x + y * SF_N] + s.b[x + y * SF_N];
      mx += d * x; tot += d;
    }
    return mx / tot;
  };
  const before = com();
  for (let i = 0; i < 30; i++) stepFlow(s, 1 / 60);
  assert.ok(com() > before, `smoke keeps moving right (${before} -> ${com()})`);
});

test('vorticity confinement keeps the swirl: enstrophy decays slower with it on', () => {
  const run = vorticity => {
    const s = createFlow({ ambient: false, buoyancy: 0, vorticity });
    stirStart(s, SF_SIZE * 0.5, SF_SIZE * 0.3);
    stirMove(s, SF_SIZE * 0.5, SF_SIZE * 0.7);
    stirMove(s, SF_SIZE * 0.3, SF_SIZE * 0.7);
    stirEnd(s);
    for (let i = 0; i < 90; i++) stepFlow(s, 1 / 60);
    return enstrophy(s);
  };
  const on = run(2.4), off = run(0);
  assert.ok(on > off * 1.2, `confined ${on} vs free ${off}`);
});

test('the flow stays finite under wild stirring, and clear empties the panel', () => {
  const s = calm();
  let rng = 7;
  const rand = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 30; k++) {
    stirStart(s, rand() * SF_SIZE, rand() * SF_SIZE);
    for (let j = 0; j < 4; j++) stirMove(s, rand() * SF_SIZE, rand() * SF_SIZE);
    stirEnd(s);
    stepFlow(s, 1 / 30);
  }
  for (let i = 0; i < 60; i++) stepFlow(s, 1 / 60);
  for (const f of [s.u, s.v, s.r, s.g, s.b]) assert.ok(f.every(Number.isFinite), 'finite fields');
  clearFlow(s);
  assert.equal(totalDye(s), 0);
});

test('pixels are finite and opaque, hue covers the wheel, the ambient stream feeds itself', () => {
  const s = createFlow(); // ambient on
  for (let i = 0; i < 90; i++) stepFlow(s, 1 / 60);
  assert.ok(totalDye(s) > 0, 'ambient stream emits smoke');
  const px = new Uint8ClampedArray(SF_N * SF_N * 4);
  flowPixels(s, px);
  assert.ok(px.every(v => Number.isFinite(v)) && px[3] === 255);
  for (const h of [0, 0.17, 0.34, 0.5, 0.67, 0.84]) {
    const [r, g, b] = hueRgb(h);
    assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1);
  }
});
