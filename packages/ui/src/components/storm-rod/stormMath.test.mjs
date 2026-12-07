import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorm, stepStorm, stormTouch, stormMove, stormRelease, stormRestrike, stormSetOptions, takeStormEvents, stormScene, stormLength, STORM_DEFAULTS } from './stormMath.ts';

const run = (s, sec) => { const ev = []; for (let t = 0; t < sec; t += 1 / 60) { stepStorm(s, 1 / 60); ev.push(...takeStormEvents(s)); } return ev; };
const runUntilStrike = (s, maxSec = 15) => { for (let t = 0; t < maxSec; t += 1 / 30) { stepStorm(s, 1 / 30); if (takeStormEvents(s).includes('strike')) return true; } return false; };

test('a fresh storm seeds one root cell and a drawable scene', () => {
  const s = createStorm();
  assert.equal(stormLength(s), 1);
  assert.ok(stormScene(s).marks.length > 10);
});

test('the attract-mode channel grows and branches from the parked wand', () => {
  const s = createStorm();
  run(s, 1.5);
  assert.ok(stormLength(s) > 60, `expected a grown tree, got ${stormLength(s)}`);
});

test('the channel is always a connected tree rooted at the wand', () => {
  const s = createStorm(99);
  run(s, 2);
  for (let k = 1; k < s.order.length; k++) {
    const i = s.order[k], p = s.parent[i];
    assert.ok(s.chan[p] === 1, 'parent is channel');
    assert.ok(s.rank[p] < s.rank[i], 'parent was added earlier');
  }
});

test('the arc strikes a ground rod, flashes, then reseeds and regrows', () => {
  const s = createStorm(42);
  assert.ok(runUntilStrike(s), 'no strike within 15 s');
  assert.ok(s.flash > 0);
  assert.ok(s.strikeAt, 'strikeAt recorded');
  assert.ok([70, 160, 250].some(rx => Math.abs((s.strikeAt?.x ?? 0) - rx) < 14), 'strike lands on a rod');
  assert.ok((s.strikeAt?.y ?? 0) >= 360 && (s.strikeAt?.y ?? 0) <= 410, 'strike lands at rod height');
  run(s, 1.2);
  assert.equal(s.flash, 0);
  assert.ok(stormLength(s) > 0, 'channel regrows after the strike');
});

test('releasing the wand fades the channel and stops growth', () => {
  const s = createStorm();
  stormTouch(s, 60, 100);
  run(s, 1);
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
  run(s, 0.5);
  stormMove(s, 90, 300);
  assert.ok(takeStormEvents(s).includes('restrike'));
  const r = s.order[0];
  assert.ok(Math.hypot((r % 64) * 5 + 2.5 - 90, Math.floor(r / 64) * 5 + 2.5 - 300) < 20, 'root follows the wand');
});

test('eta shapes the tree: low eta bushy, high eta sparse', () => {
  const bushy = createStorm(7, { eta: 0.5 });
  const sparse = createStorm(7, { eta: 2.5 });
  assert.ok(runUntilStrike(bushy, 20));
  assert.ok(runUntilStrike(sparse, 20));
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
  run(s, 2);
  stormRestrike(s);
  assert.equal(stormLength(s), 1);
  assert.ok(takeStormEvents(s).includes('restrike'));
  run(s, 3);
  assert.ok(!/NaN|Infinity/.test(JSON.stringify(stormScene(s).marks)));
});
