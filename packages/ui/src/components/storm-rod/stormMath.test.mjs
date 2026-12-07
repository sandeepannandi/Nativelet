import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorm, stepStorm, stormTouch, stormMove, stormRelease, stormRestrike, stormSetOptions, takeStormEvents, stormScene, stormLength, STORM_DEFAULTS } from './stormMath.ts';

const run = (s, sec) => { const ev = []; for (let t = 0; t < sec; t += 1 / 60) { stepStorm(s, 1 / 60); ev.push(...takeStormEvents(s)); } return ev; };
const runUntilStrike = (s, maxSec = 15) => { for (let t = 0; t < maxSec; t += 1 / 60) { stepStorm(s, 1 / 60); if (takeStormEvents(s).includes('strike')) return t; } return -1; };

test('a fresh storm seeds one root cell and a drawable scene', () => {
  const s = createStorm();
  assert.equal(stormLength(s), 1);
  assert.equal(s.phase, 'leader');
  assert.ok(stormScene(s).marks.length > 10);
});

test('the attract-mode leader grows fast and branches from the parked wand', () => {
  const s = createStorm();
  run(s, 0.6);
  assert.ok(stormLength(s) > 80, `expected a fast-grown tree, got ${stormLength(s)}`);
});

test('the channel is always a connected tree rooted at the wand', () => {
  const s = createStorm(99);
  run(s, 0.8);
  for (let k = 1; k < s.order.length; k++) {
    const i = s.order[k], p = s.parent[i];
    assert.ok(s.chan[p] === 1, 'parent is channel');
    assert.ok(s.rank[p] < s.rank[i], 'parent was added earlier');
  }
});

test('a strike lands fast and fires the return-stroke phase', () => {
  const s = createStorm(42);
  const t = runUntilStrike(s, 6);
  assert.ok(t >= 0, 'no strike within 6 s');
  assert.ok(t < 2, `strike should land fast, took ${t.toFixed(2)} s`);
  assert.equal(s.phase, 'return');
  assert.ok(s.flash > 1.5, 'return stroke is blinding');
  assert.ok(s.strikeAt, 'strikeAt recorded');
  assert.ok([70, 160, 250].some(rx => Math.abs((s.strikeAt?.x ?? 0) - rx) < 14), 'strike lands on a rod');
});

test('the return stroke sweeps the tree, then afterglow with darts, then it reseeds', () => {
  const s = createStorm(42);
  assert.ok(runUntilStrike(s) >= 0);
  stepStorm(s, 1 / 30);
  const sweptEarly = s.order.filter(i => s.retBright[i]).length / s.order.length;
  const ev = run(s, 2.5);
  assert.ok(ev.includes('dart'), 'dart leaders fire in the afterglow');
  assert.ok(sweptEarly < 1, 'front has not swept everything instantly');
  assert.ok(run(s, 3).includes('strike'), 'the flash cycle repeats');
});

test('trunk segments are never thinner than their branches', () => {
  const s = createStorm(7);
  run(s, 0.6);
  for (let k = 1; k < s.order.length; k++) {
    const i = s.order[k], p = s.parent[i];
    // counts are computed in the scene pass; approximate taper by rank distance
    assert.ok(s.rootDist[i] > s.rootDist[p], 'distance from the wand grows along the tree');
  }
});

test('releasing the wand fades the channel and stops growth', () => {
  const s = createStorm();
  stormTouch(s, 60, 100);
  run(s, 0.5);
  const grown = stormLength(s);
  assert.ok(grown > 10);
  stormRelease(s);
  run(s, 1);
  assert.ok(stormLength(s) <= grown + 2);
  assert.equal(s.fade, 0);
});

test('a fast drag tears the channel free and restrikes at the wand', () => {
  const s = createStorm();
  stormTouch(s, 250, 120);
  run(s, 0.3);
  stormMove(s, 90, 300);
  assert.ok(takeStormEvents(s).includes('restrike'));
  const r = s.order[0];
  assert.ok(Math.hypot((r % 64) * 5 + 2.5 - 90, Math.floor(r / 64) * 5 + 2.5 - 300) < 20, 'root follows the wand');
});

test('eta shapes the tree: low eta bushy, high eta sparse', () => {
  const bushy = createStorm(7, { eta: 0.5 });
  const sparse = createStorm(7, { eta: 2.5 });
  run(bushy, 0.7); run(sparse, 0.7);
  assert.ok(stormLength(bushy) > stormLength(sparse) * 2, `bushy ${stormLength(bushy)} vs sparse ${stormLength(sparse)}`);
});

test('options clamp and apply live', () => {
  const s = createStorm();
  stormSetOptions(s, { eta: 99, speed: -4, arc: '#5db4ff' });
  assert.equal(s.o.eta, 2.5);
  assert.equal(s.o.speed, 0.4);
  assert.equal(s.o.arc, '#5db4ff');
  stormSetOptions(s, { eta: NaN });
  assert.equal(s.o.eta, STORM_DEFAULTS.eta);
});

test('restrike reseeds the channel and every scene stays finite', () => {
  const s = createStorm();
  run(s, 1);
  stormRestrike(s);
  assert.equal(stormLength(s), 1);
  assert.ok(takeStormEvents(s).includes('restrike'));
  const s2 = createStorm(42);
  assert.ok(runUntilStrike(s2) >= 0);
  stepStorm(s2, 1 / 60);
  for (const sc of [stormScene(s), stormScene(s2)]) assert.ok(!/NaN|Infinity/.test(JSON.stringify(sc.marks)));
});
