import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OR_EPOCH,
  OR_MAX_RATE,
  OR_MOON_PERIOD,
  OR_ORDER,
  OR_PERIODS,
  OR_YEAR_SECONDS,
  TAU,
  orAngle,
  orCalendar,
  orCreate,
  orDays,
  orDescribe,
  orDrag,
  orGrab,
  orMoonAngle,
  orMoonRatio,
  orPositions,
  orRatio,
  orRelease,
  orStep,
  orTurns,
} from './orreryMath.ts';

const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('every wheel turns at one over its orbital period', () => {
  for (const p of OR_ORDER) {
    assert.ok(near(orRatio(p) * OR_PERIODS[p], 1, 1e-12), p);
  }
  assert.equal(orRatio('earth'), 1);
});

test('Mercury goes round 4.15 times for one Earth year', () => {
  assert.ok(near(orRatio('mercury'), 1 / 0.2408467, 1e-12));
  assert.ok(near(orRatio('mercury'), 4.152, 0.001));
});

test('Saturn barely moves while Mercury laps', () => {
  assert.ok(orRatio('saturn') < 0.035);
  assert.ok(orRatio('saturn') > 0.033);
  assert.ok(orRatio('mercury') / orRatio('saturn') > 120);
});

test('one crank turn is one Earth year', () => {
  const s = orCreate();
  orDrag(s, TAU, 1);
  assert.ok(near(s.years, 1));
  assert.ok(near(s.crank, TAU));
});

test('the crank angle and the years cannot drift apart', () => {
  const s = orCreate();
  orDrag(s, 1.234, 0.2);
  assert.ok(near(s.crank, s.years * TAU));
  for (let i = 0; i < 50; i++) orStep(s, 0.03);
  assert.ok(near(s.crank, s.years * TAU));
});

test('a year of clock time puts the Earth back where it started', () => {
  const s = orCreate();
  for (let i = 0; i < 240; i++) orStep(s, OR_YEAR_SECONDS / 240);
  assert.ok(near(s.years, 1, 1e-9));
  const e = orAngle(s, 'earth');
  assert.ok(near(e, OR_EPOCH.earth, 1e-6), `earth at ${e}`);
  const m = orAngle(s, 'mercury');
  assert.ok(near(m, (OR_EPOCH.mercury + orRatio('mercury') * TAU) % TAU, 1e-6));
});

test('every angle stays inside one turn', () => {
  const s = orCreate();
  orDrag(s, 7 * TAU, 1);
  for (const p of OR_ORDER) {
    const a = orAngle(s, p);
    assert.ok(a >= 0 && a < TAU, `${p} at ${a}`);
  }
});

test('the wheels carry their own tooth count round with them', () => {
  const s = orCreate();
  orDrag(s, TAU * 3, 1);
  assert.ok(near(orTurns(s, 'earth'), 3));
  assert.ok(near(orTurns(s, 'mercury'), 3 / 0.2408467));
});

test('a fast spin is capped, a slow one is not', () => {
  const s = orCreate();
  orGrab(s);
  orDrag(s, TAU * 100, 0.1);
  orStep(s, 0.016);
  assert.ok(s.rate <= OR_MAX_RATE);
  assert.ok(near(s.rate, OR_MAX_RATE));
  orRelease(s);
});

test('the Moon keeps its own ratio to the Earth', () => {
  assert.ok(near(orMoonRatio(), 1 / OR_MOON_PERIOD));
  assert.ok(near(orMoonRatio(), 13.369, 0.001));
  const s = orCreate();
  orDrag(s, TAU, 1);
  assert.ok(near(orMoonAngle(s), (orMoonRatio() * TAU) % TAU, 1e-6));
});

test('the calendar counts years and months from the start', () => {
  const s = orCreate();
  assert.deepEqual(orCalendar(s), { year: 0, day: 0, month: 0 });
  orDrag(s, TAU * 1, 1);
  const c = orCalendar(s);
  assert.equal(c.year, 1);
  assert.ok(c.day < 1e-6);
  assert.ok(near(orDays(s), 365.2422, 1e-6));
});

test('the arms start spread the way the sky is spread', () => {
  const s = orCreate();
  const angles = OR_ORDER.map((p) => orAngle(s, p));
  assert.equal(new Set(angles.map((a) => a.toFixed(4))).size, 6);
  assert.ok(near(orAngle(s, 'earth'), OR_EPOCH.earth, 1e-12));
});

test('the readout names the planets and the ratio', () => {
  const s = orCreate();
  orDrag(s, TAU * 2, 1);
  const said = orDescribe(s);
  assert.match(said, /2 years/);
  assert.match(said, /Mercury/);
  assert.match(said, /Saturn/);
  assert.match(said, /one Earth year/);
  assert.equal(orPositions(s).length, 6);
});
