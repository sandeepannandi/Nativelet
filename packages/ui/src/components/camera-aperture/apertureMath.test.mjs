import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AP_BLADES,
  AP_CX,
  AP_CY,
  AP_DETENT,
  AP_OPEN_R,
  AP_STOPS,
  AP_STOP_COUNT,
  apBladePath,
  apCreate,
  apDescribe,
  apDragEnd,
  apDragMove,
  apDragStart,
  apF,
  apHolePolygon,
  apHoleRadius,
  apLabel,
  apLight,
  apNudge,
  apReset,
  apScene,
  apSetStop,
  apStep,
} from './apertureMath.ts';

const run = (s, seconds, dt = 1 / 120) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) apStep(s, dt);
};

test('it starts wide open enough to be usable: f/5.6 in the middle of the range', () => {
  const s = apCreate();
  assert.equal(apLabel(s), 'f/5.6');
  assert.equal(s.pos, 4);
  assert.equal(AP_STOPS.length, 9);
  assert.equal(AP_STOP_COUNT, 9);
});

test('the hole follows the f-number, and the light follows the hole', () => {
  const s = apCreate();
  apSetStop(s, 0);
  run(s, 2);
  assert.equal(apLabel(s), 'f/1.4');
  assert.ok(Math.abs(apHoleRadius(s) - AP_OPEN_R) < 0.01);
  assert.ok(Math.abs(apLight(s) - 1) < 0.01);

  apSetStop(s, AP_STOP_COUNT - 1);
  run(s, 2);
  assert.equal(apLabel(s), 'f/22');
  // eight stops down: the radius is a sixteenth, the light a 256th
  assert.ok(Math.abs(apHoleRadius(s) - AP_OPEN_R * (1.4 / 22)) < 0.01);
  assert.ok(apLight(s) < 0.005);
});

test('the hole is a nine-sided polygon whose sides all sit at the hole radius', () => {
  const s = apCreate();
  for (const stop of [0, 4, 8]) {
    apSetStop(s, stop);
    run(s, 2);
    const poly = apHolePolygon(s);
    assert.equal(poly.length, AP_BLADES);
    const r = apHoleRadius(s);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const mx = (a.x + b.x) / 2 - AP_CX;
      const my = (a.y + b.y) / 2 - AP_CY;
      assert.ok(Math.abs(Math.hypot(mx, my) - r) < 0.05, `side ${i} at stop ${stop} sits at the hole radius`);
    }
  }
});

test('nine blades, each a closed plate that reaches the rim', () => {
  const s = apCreate();
  const paths = new Set();
  for (let k = 0; k < AP_BLADES; k++) {
    const d = apBladePath(k, s);
    assert.ok(d.startsWith('M '));
    assert.ok(d.trim().endsWith('Z'));
    assert.ok(d.includes(' A '));
    paths.add(d);
  }
  assert.equal(paths.size, AP_BLADES, 'every blade is its own shape');
});

test('the blades turn as the hole closes: the same blade is drawn differently', () => {
  const s = apCreate();
  const open = apBladePath(0, s);
  apSetStop(s, 8);
  run(s, 2);
  assert.notEqual(apBladePath(0, s), open);
});

test('a drag of one detent is one stop, and it cannot go past the ends', () => {
  const s = apCreate();
  apDragStart(s, 0);
  apDragMove(s, AP_DETENT);
  assert.equal(s.target, 5);
  apDragMove(s, AP_DETENT * 2);
  assert.equal(s.target, 6);
  apDragEnd(s);
  run(s, 2);
  assert.equal(apLabel(s), 'f/11', 'two detents past f/5.6 is f/11');

  apDragStart(s, 0);
  for (let i = 1; i <= 40; i++) apDragMove(s, AP_DETENT * i);
  assert.equal(s.target, AP_STOP_COUNT - 1, 'clamped at f/22');
  for (let i = 39; i >= -40; i--) apDragMove(s, AP_DETENT * i);
  assert.equal(s.target, 0, 'clamped at f/1.4');
});

test('one click per detent, no more', () => {
  const s = apCreate();
  apSetStop(s, 6);
  run(s, 2);
  assert.equal(s.clicks, 2, 'two detents crossed on the way from f/5.6 to f/11');
  const before = s.clicks;
  run(s, 2);
  assert.equal(s.clicks, before, 'sitting still clicks nothing');
});

test('the spring overshoots a little and then settles dead on the detent', () => {
  const s = apCreate();
  apSetStop(s, 0);
  let peak = 0;
  for (let i = 0; i < 240; i++) {
    apStep(s, 1 / 120);
    peak = Math.min(peak, s.pos);
  }
  assert.ok(peak < 0, 'it passes the detent before settling');
  assert.equal(s.pos, 0);
  assert.equal(s.vel, 0);
  assert.equal(s.settled, true);
});

test('reduced motion goes straight there', () => {
  const s = apCreate(true);
  apSetStop(s, 2);
  apStep(s, 1 / 60);
  assert.equal(s.pos, 2);
  assert.equal(s.vel, 0);
});

test('the stops clamp and the keyboard nudge walks them', () => {
  const s = apCreate();
  apSetStop(s, -4);
  assert.equal(s.target, 0);
  apSetStop(s, 99);
  assert.equal(s.target, AP_STOP_COUNT - 1);
  apSetStop(s, 4);
  apNudge(s, 1);
  assert.equal(s.target, 5);
  apNudge(s, -1);
  apNudge(s, -1);
  assert.equal(s.target, 3);
});

test('reset goes back to f/5.6 and forgets the clicks', () => {
  const s = apCreate();
  apSetStop(s, 8);
  run(s, 2);
  apReset(s);
  assert.equal(s.pos, 4);
  assert.equal(s.clicks, 0);
  assert.equal(apLabel(s), 'f/5.6');
});

test('the f-number is a real one all the way through', () => {
  const s = apCreate();
  const seen = [];
  for (let i = 0; i < AP_STOP_COUNT; i++) {
    apSetStop(s, i);
    run(s, 1.5);
    seen.push(Number(apF(s).toFixed(2)));
  }
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] > seen[i - 1], 'f rises as the hole closes');
  assert.ok(Math.abs(seen[0] - 1.4) < 0.01);
  assert.ok(Math.abs(seen[4] - 5.6) < 0.01);
  assert.ok(Math.abs(seen[8] - 22) < 0.01);
});

test('the scene carries the blades, the hole and the readout', () => {
  const s = apCreate();
  const marks = apScene(s);
  const paths = marks.filter((m) => m.k === 'path');
  assert.ok(paths.length >= AP_BLADES, 'a plate for every blade');
  const texts = marks.filter((m) => m.k === 'text').map((m) => m.s);
  assert.ok(texts.includes('f/5.6'), 'the readout says the stop');
  assert.ok(texts.includes('5.6'), 'the ring carries the numbers');
  const glow = marks.filter((m) => m.k === 'glow');
  assert.ok(glow.some((g) => g.a > 0.1), 'there is light behind the blades');
});

test('a long run stays finite and inside the range', () => {
  const s = apCreate();
  apDragStart(s, 0);
  for (let i = 0; i < 4000; i++) {
    apDragMove(s, (i % 60) * 0.3);
    apStep(s, 1 / 60);
  }
  assert.ok(Number.isFinite(s.pos) && Number.isFinite(s.vel));
  assert.ok(s.pos >= -0.09 && s.pos <= AP_STOP_COUNT - 1 + 0.09);
});

test('a screen reader hears the stop and the light', () => {
  const s = apCreate();
  const said = apDescribe(s);
  assert.ok(said.includes('f/5.6'));
  assert.ok(/light/.test(said));
});
