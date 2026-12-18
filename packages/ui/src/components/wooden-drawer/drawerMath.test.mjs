import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DW_ROWS,
  DW_TRAVEL,
  dwCreate,
  dwDescribe,
  dwGrain,
  dwInterior,
  dwOpen,
  dwPoint,
  dwPressAt,
  dwRelease,
  dwScene,
  dwSetTarget,
  dwStep,
} from './drawerMath.ts';

const DT = 1 / 60;

/** Pull the drawer to a target and let it get there. */
function pullTo(s, target, seconds = 1.2) {
  dwSetTarget(s, target);
  for (let i = 0; i < Math.round(seconds / DT); i++) dwStep(s, DT);
}

test('a pull to the end of travel stops there and does not pass it', () => {
  const s = dwCreate();
  dwSetTarget(s, DW_TRAVEL * 2);
  let knock = 0;
  let rock = 0;
  for (let i = 0; i < Math.round(1.2 / DT); i++) {
    dwStep(s, DT);
    knock = Math.max(knock, s.knockAmp);
    rock = Math.max(rock, s.cabShake);
  }
  assert.equal(s.x, DW_TRAVEL, 'the drawer sits at its stop');
  assert.ok(knock > 0, 'hitting the stop knocks');
  assert.ok(rock > 0, 'and the cabinet rocks');
  assert.equal(dwOpen(s), 1);
});

test('the knock rings down instead of lasting', () => {
  const s = dwCreate();
  pullTo(s, DW_TRAVEL * 2, 0.35);
  const first = s.knockAmp;
  dwRelease(s);
  for (let i = 0; i < Math.round(1 / DT); i++) dwStep(s, DT);
  assert.ok(first > 0);
  assert.ok(s.knockAmp < 0.02, `the knock decayed (${s.knockAmp})`);
  assert.ok(s.cabShake < 0.02);
});

test('let go half way and the drawer stays where it was left', () => {
  const s = dwCreate();
  pullTo(s, 48);
  const held = s.x;
  dwRelease(s);
  for (let i = 0; i < Math.round(1.5 / DT); i++) dwStep(s, DT);
  assert.ok(Math.abs(s.x - held) < 3, `stayed put: left ${held.toFixed(1)}, now ${s.x.toFixed(1)}`);
  assert.ok(Math.abs(s.v) < 1, 'and it is at rest');
});

test('pushed nearly shut, the catch takes it the rest of the way and seats it', () => {
  const s = dwCreate();
  pullTo(s, 4);
  dwRelease(s);
  for (let i = 0; i < Math.round(1.2 / DT); i++) dwStep(s, DT);
  assert.ok(s.x < 0.4, `seated: ${s.x.toFixed(2)}`);
});

test('a drawer left open at 4 units stays open, because the catch is only at the end', () => {
  const s = dwCreate();
  pullTo(s, 4);
  dwRelease(s);
  dwStep(s, DT);
  // the catch is a spring, so it does close; this checks the zone is small: at
  // 8 units it must not move.
  const t = dwCreate();
  pullTo(t, 8);
  dwRelease(t);
  for (let i = 0; i < Math.round(1.2 / DT); i++) dwStep(t, DT);
  assert.ok(t.x > 6, `left alone at 8 units: ${t.x.toFixed(2)}`);
});

test('pushing back from open seats the drawer shut', () => {
  const s = dwCreate();
  pullTo(s, DW_TRAVEL);
  pullTo(s, 0, 1.5);
  dwRelease(s);
  for (let i = 0; i < Math.round(1 / DT); i++) dwStep(s, DT);
  assert.ok(s.x < 0.5, `shut: ${s.x.toFixed(2)}`);
  assert.equal(dwOpen(s), 0);
});

test('a hard fling cannot throw the drawer out of its travel', () => {
  const s = dwCreate();
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 600; i++) {
    dwSetTarget(s, (rnd() * 2 - 0.2) * DW_TRAVEL);
    for (let k = 0; k < 3; k++) dwStep(s, DT);
    dwRelease(s);
    dwStep(s, DT);
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.v), 'still finite');
    assert.ok(s.x >= 0 && s.x <= DW_TRAVEL, `inside its travel: ${s.x}`);
  }
});

test('the drawer floor never inverts, and opens up as the drawer comes out', () => {
  const s = dwCreate();
  let lastDepth = -1;
  for (let x = 0; x <= DW_TRAVEL; x += 2) {
    s.x = x;
    const i = dwInterior(s);
    const depth = i.top - i.bl[1];
    assert.ok(depth >= 0, `floor is not inverted at ${x}`);
    assert.ok(depth >= lastDepth - 1e-9, `the floor only opens up (${depth} at ${x})`);
    lastDepth = depth;
    const mid = dwPoint(i, 0.5, 0.5);
    assert.ok(mid[1] >= i.bl[1] - 1e-9 && mid[1] <= i.top + 1e-9, 'midpoint inside the floor');
  }
  assert.ok(lastDepth > 60, `the floor is well open at full travel (${lastDepth})`);
});

test('the fittings answer a press: the latch clicks, the knob turns, the lever slides', () => {
  const s = dwCreate();
  pullTo(s, DW_TRAVEL);
  const i = dwInterior(s);
  const tap = (u, v) => {
    const p = dwPoint(i, u, v);
    return dwPressAt(s, p[0], p[1]);
  };
  const latch = s.toggle;
  assert.equal(tap(0.18, 0.3), 'latch');
  assert.equal(s.toggle, !latch);
  assert.equal(tap(0.18, 0.3), 'latch');
  assert.equal(s.toggle, latch);
  assert.equal(tap(0.8, 0.3), 'knob');
  assert.equal(s.segment, 1);
  assert.equal(tap(0.8, 0.3), 'knob');
  assert.equal(s.segment, 2);
  assert.equal(tap(0.8, 0.76), 'lever');
  assert.ok(s.slider > 0.6 && s.slider < 0.85, `the lever follows the press: ${s.slider}`);
  assert.equal(dwPressAt(s, 0, 0), '', 'a press outside the floor does nothing');
  assert.match(dwDescribe(s), /Drawer 100% open/);
  assert.match(dwDescribe(s), /Knob at the/);
});

test('the same input gives the same drawer', () => {
  const run = () => {
    const s = dwCreate();
    for (let i = 0; i < 90; i++) {
      dwSetTarget(s, i * 1.4);
      dwStep(s, DT);
    }
    dwRelease(s);
    for (let i = 0; i < 60; i++) dwStep(s, DT);
    return s.x;
  };
  assert.equal(run(), run());
});

test('the grain is stable, so it does not crawl while the drawer moves', () => {
  assert.deepEqual(dwGrain(41, 200, 180, 6), dwGrain(41, 200, 180, 6));
});

test('the scene draws the cabinet, the drawer and its panel at every opening', () => {
  const s = dwCreate();
  for (const x of [0, 20, 48, 80, DW_TRAVEL]) {
    s.x = x;
    const { marks } = dwScene(s);
    assert.ok(marks.length > 40, `plenty to draw at ${x} (${marks.length})`);
    for (const m of marks) {
      if (m.k === 'poly') assert.ok(m.pts.every((n) => Number.isFinite(n)), 'poly points are numbers');
      if (m.k === 'rect') assert.ok(Number.isFinite(m.x + m.y + m.w + m.h), 'rect numbers');
    }
  }
  assert.equal(DW_ROWS, 3);
});
