import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GT_TAGS, GT_R, GT_TEMP_MIN, GT_TEMP_MAX, GT_TUBE_TOP, GT_TUBE_BOT,
  gtCreate, gtStep, gtSetTemp, gtReading, gtReadingAt, gtFloatCount, gtAfloatCount,
  gtLiquidDensity, gtTempToY, gtYToTemp, gtScene, gtDescribe,
} from './galileoMath.ts';

const run = (s, seconds) => {
  const frames = Math.round(seconds * 60);
  for (let f = 0; f < frames; f++) gtStep(s, 1 / 60);
};

const settleAt = (temp) => {
  const s = gtCreate(temp);
  run(s, 8);
  return s;
};

test('the spirit gets lighter as it warms, and the tags are spaced 2 degrees apart', () => {
  assert.ok(gtLiquidDensity(25) < gtLiquidDensity(15));
  assert.deepEqual(GT_TAGS, [16, 18, 20, 22, 24, 26]);
  for (let i = 1; i < GT_TAGS.length; i++) assert.equal(GT_TAGS[i] - GT_TAGS[i - 1], 2);
});

test('the analytic reading is the coldest bulb still afloat', () => {
  assert.equal(gtReadingAt(15), 16);
  assert.equal(gtReadingAt(19), 20);
  assert.equal(gtReadingAt(21), 22);
  assert.equal(gtReadingAt(25), 26);
  assert.equal(gtFloatCount(15), 6);
  assert.equal(gtFloatCount(21), 3);
  assert.equal(gtFloatCount(25), 1);
});

test('bulbs settle where the density says they should, and the instrument reads it', () => {
  for (const temp of [15.5, 17, 19, 21.5, 23, 25]) {
    const s = settleAt(temp);
    assert.equal(gtReading(s), gtReadingAt(temp), `reading at ${temp}`);
    const rho = gtLiquidDensity(temp);
    const floaters = s.bulbs.filter((b) => b.rho < rho);
    const sinkers = s.bulbs.filter((b) => b.rho >= rho);
    for (const f of floaters) {
      for (const d of sinkers) {
        assert.ok(f.y < d.y - GT_R, `at ${temp}, afloat ${f.tag} sat below sunk ${d.tag}`);
      }
    }
  }
});

test('as the room warms, one bulb is in motion at a time, coldest tag first', () => {
  const s = gtCreate(GT_TEMP_MIN);
  run(s, 6);
  const started = [];
  const history = new Map(s.bulbs.map((b) => [b.tag, [b.y]]));
  let mostMoving = 0;
  let t = GT_TEMP_MIN;
  for (let f = 0; f < 60 * 45; f++) {
    if (t < GT_TEMP_MAX) {
      t = Math.min(GT_TEMP_MAX, t + 0.25 / 60);
      gtSetTemp(s, t);
    }
    gtStep(s, 1 / 60);
    let moving = 0;
    // Let the wake-up jolt of the first two seconds pass before counting.
    if (f < 120) continue;
    for (const b of s.bulbs) {
      const h = history.get(b.tag);
      h.push(b.y);
      if (h.length > 15) h.shift();
      // A bulb on its way somewhere runs at 50 mm/s and up; the jostle of the
      // bulbs it passes is far slower than that.
      if (Math.abs(b.vy) > 45) {
        moving += 1;
        if (!started.includes(b.tag)) started.push(b.tag);
      }
    }
    mostMoving = Math.max(mostMoving, moving);
  }
  assert.deepEqual(started.slice(0, 5), [16, 18, 20, 22, 24]);
  assert.ok(mostMoving <= 1, `${mostMoving} bulbs moved at once`);
  assert.equal(gtReading(s), 26);
});

test('at rest nothing twitches', () => {
  const s = settleAt(20.5);
  const before = s.bulbs.map((b) => [b.x, b.y]);
  run(s, 1);
  const after = s.bulbs.map((b) => [b.x, b.y]);
  for (let i = 0; i < before.length; i++) {
    const d = Math.hypot(after[i][0] - before[i][0], after[i][1] - before[i][1]);
    assert.ok(d < 0.05, `bulb ${s.bulbs[i].tag} drifted ${d.toFixed(3)} mm at rest`);
  }
  assert.ok(s.peak < 1.4, `peak speed at rest ${s.peak.toFixed(2)}`);
});

test('bulbs never pass through each other', () => {
  const s = gtCreate(15);
  run(s, 2);
  gtSetTemp(s, 25);
  for (let f = 0; f < 60 * 8; f++) {
    gtStep(s, 1 / 60);
    for (let i = 0; i < s.bulbs.length; i++) {
      for (let j = i + 1; j < s.bulbs.length; j++) {
        const a = s.bulbs[i];
        const b = s.bulbs[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        assert.ok(d > GT_R * 2 - 0.8, `bulbs ${a.tag} and ${b.tag} overlapped: ${d.toFixed(2)}`);
      }
    }
  }
});

test('floating bulbs sit above sunk ones, and the denser of them sits lower', () => {
  const s = settleAt(21);
  const mid = (52 + 348) / 2;
  const up = s.bulbs.filter((b) => b.y < mid).sort((a, b) => a.y - b.y);
  const down = s.bulbs.filter((b) => b.y >= mid);
  assert.equal(up.length, 3);
  assert.equal(down.length, 3);
  for (const b of up) assert.ok(b.tag > 21, `bulb ${b.tag} should have sunk`);
  for (const b of down) assert.ok(b.tag < 21, `bulb ${b.tag} should be afloat`);
  for (let i = 1; i < up.length; i++) assert.ok(up[i].tag < up[i - 1].tag);
  for (const b of s.bulbs) assert.ok(Math.abs(b.x - b.homeX) < 4.5);
});

test('the same temperature always gives the same instrument', () => {
  const a = settleAt(22.5);
  const b = settleAt(22.5);
  for (let i = 0; i < a.bulbs.length; i++) {
    assert.ok(Math.abs(a.bulbs[i].x - b.bulbs[i].x) < 1e-9);
    assert.ok(Math.abs(a.bulbs[i].y - b.bulbs[i].y) < 1e-9);
  }
});

test('the control is clamped to its scale, and the scale maps back to degrees', () => {
  const s = gtCreate(20);
  gtSetTemp(s, 99);
  assert.equal(s.temp, GT_TEMP_MAX);
  gtSetTemp(s, -99);
  assert.equal(s.temp, GT_TEMP_MIN);
  for (const t of [15, 17.5, 20, 23.25, 25]) {
    assert.ok(Math.abs(gtYToTemp(gtTempToY(t)) - t) < 1e-9);
  }
});

test('the scene draws the instrument and says what it reads', () => {
  const s = settleAt(19);
  const scene = gtScene(s);
  assert.ok(scene.marks.length > 60);
  assert.equal(scene.reading, 20);
  assert.equal(scene.afloat, 4);
  assert.ok(gtDescribe(s).includes('Reading 20 degrees'));
});
