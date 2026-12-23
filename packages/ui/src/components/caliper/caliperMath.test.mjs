import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CP_PITCH,
  CP_RANGE,
  CP_RES,
  CP_SCALE,
  CP_H,
  CP_W,
  cpCoincide,
  cpHotspots,
  cpCreate,
  cpDescribe,
  cpDragSlider,
  cpDragWheel,
  cpGrabSlider,
  cpQuantise,
  cpReading,
  cpRelease,
  cpScene,
  cpStep,
  cpToggleLock,
  cpZero,
} from './caliperMath.ts';

const run = (s, seconds, dt = 1 / 60) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) cpStep(s, dt);
};

test('a new caliper reads its zero error with the jaws shut', () => {
  const s = cpCreate(0.04);
  assert.equal(s.open, 0);
  assert.ok(Math.abs(cpReading(s) - 0.04) < 1e-9);
  const clean = cpCreate(0);
  assert.equal(cpReading(clean), 0);
});

test('the vernier resolves two hundredths of a millimetre', () => {
  assert.equal(CP_RES, 0.02);
  for (let k = 0; k < 50; k++) {
    const reading = 12 + k * 0.02;
    const { index, residual } = cpCoincide(reading);
    assert.ok(residual < 1e-9, `reading ${reading.toFixed(2)} leaves residual ${residual}`);
    assert.equal(index, k % 50, `reading ${reading.toFixed(2)} should line up on division ${k % 50}`);
  }
});

test('a reading between divisions leaves the nearest one slightly off', () => {
  const { residual } = cpCoincide(12.31);
  assert.ok(residual > 1e-4 && residual < 0.02, `residual ${residual}`);
  assert.equal(cpQuantise(12.304), 12.3);
  assert.equal(cpQuantise(12.316), 12.32);
});

test('the thumb roller is a screw: one turn moves the slide the pitch', () => {
  const s = cpCreate(0);
  cpGrabSlider(s);
  const before = s.open;
  cpDragWheel(s, Math.PI * 2);
  assert.ok(Math.abs(s.open - before - CP_PITCH) < 1e-9, `moved ${s.open - before}`);
  cpDragWheel(s, Math.PI);
  assert.ok(Math.abs(s.open - before - CP_PITCH * 1.5) < 1e-9);
});

test('dragging the roller moves the slide a fraction of the finger', () => {
  const s = cpCreate(0);
  cpGrabSlider(s);
  const turn = 100 / 12;
  cpDragWheel(s, turn);
  const slidePx = s.open * CP_SCALE;
  assert.ok(slidePx > 15 && slidePx < 45, `slide moved ${slidePx.toFixed(1)} px for 100 px of finger`);
});

test('the slider follows the hand one to one and stops at the ends', () => {
  const s = cpCreate(0);
  cpGrabSlider(s);
  cpDragSlider(s, 20);
  assert.equal(s.open, 20);
  cpDragSlider(s, -5);
  assert.equal(s.open, 0);
  cpDragSlider(s, 500);
  assert.equal(s.open, CP_RANGE);
});

test('let go and friction stops the slide dead instead of gliding', () => {
  const s = cpCreate(0);
  cpGrabSlider(s);
  cpDragSlider(s, 10);
  cpRelease(s, 260);
  run(s, 3);
  assert.equal(s.vel, 0);
  assert.ok(s.open > 10 && s.open < 40, `coasted to ${s.open}`);
  assert.ok(s.open - 10 < 45, 'it does not run away down the beam');
});

test('the jaws close on a hard stop, not a soft clamp', () => {
  const s = cpCreate(0);
  cpGrabSlider(s);
  cpDragSlider(s, 4);
  cpRelease(s, -400);
  let jolted = 0;
  for (let i = 0; i < 120; i++) {
    cpStep(s, 1 / 60);
    jolted = Math.max(jolted, s.contact);
    assert.ok(s.open >= 0, 'the jaws never pass through each other');
  }
  assert.ok(jolted > 0.3, 'the stop is felt through the instrument');
  assert.ok(Math.abs(s.open) < 0.05, `it settles shut, at ${s.open}`);
});

test('the lock screw holds the slide wherever it is', () => {
  const s = cpCreate(0);
  cpGrabSlider(s);
  cpDragSlider(s, 23.5);
  cpRelease(s, 0);
  cpToggleLock(s);
  assert.equal(s.locked, true);
  cpDragSlider(s, 60);
  cpDragWheel(s, 3);
  run(s, 2);
  assert.equal(s.open, 23.5);
  cpToggleLock(s);
  cpDragSlider(s, 60);
  assert.equal(s.open, 60);
});

test('the clamp closes over a fraction of a second rather than snapping', () => {
  const s = cpCreate(0);
  cpToggleLock(s);
  cpStep(s, 1 / 60);
  assert.ok(s.lock > 0 && s.lock < 0.9, `clamp at ${s.lock}`);
  run(s, 1);
  assert.ok(s.lock > 0.98);
});

test('the zero screw takes out the zero error at any opening', () => {
  const s = cpCreate(0.04);
  cpGrabSlider(s);
  cpDragSlider(s, 5);
  assert.ok(Math.abs(cpReading(s) - 5.04) < 1e-9);
  cpZero(s);
  assert.ok(Math.abs(cpReading(s)) < 1e-9, `reads ${cpReading(s)}`);
  cpDragSlider(s, 12);
  assert.ok(Math.abs(cpReading(s) - 7) < 1e-9, 'and the correction holds for later readings');
});

test('the reading is clamped to the instrument, never negative', () => {
  const s = cpCreate(-0.5);
  assert.equal(cpReading(s), 0);
  s.open = CP_RANGE;
  assert.equal(cpReading(s), CP_RANGE - 0.5);
  const high = cpCreate(0.5);
  high.open = CP_RANGE;
  assert.equal(cpReading(high), CP_RANGE);
});

test('the vernier zero sits at the reading and the jaw face at the opening', () => {
  const s = cpCreate(0.04);
  cpGrabSlider(s);
  cpDragSlider(s, 30);
  const scene = cpScene(s);
  assert.ok(scene.marks.length > 300, 'the scene draws the instrument');
  const clean = cpCreate(0);
  clean.open = s.open;
  const drift = cpHotspots(s).vernierZero.x - cpHotspots(clean).vernierZero.x;
  assert.ok(drift > 0, 'a zero error puts the vernier zero to the right of the jaw face');
  assert.ok(drift < 4, 'by no more than a few pixels, which is what 0.04 mm is');
});

test('the instrument is projected inside its frame, at every opening', () => {
  for (const open of [0, 12.34, CP_RANGE]) {
    const s = cpCreate(0.04);
    s.open = open;
    const h = cpHotspots(s);
    for (const [name, p] of Object.entries(h)) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${name} projects to a number`);
      assert.ok(p.x > -20 && p.x < CP_W + 20, `${name} stays in the frame across`);
      assert.ok(p.y > -20 && p.y < CP_H + 20, `${name} stays in the frame down`);
    }
  }
});

test('the slide moves left to right on screen as it opens', () => {
  const a = cpCreate(0.04);
  const b = cpCreate(0.04);
  b.open = 40;
  assert.ok(cpHotspots(b).jaw.x > cpHotspots(a).jaw.x + 40 * CP_SCALE * 0.8);
});

test('a violent shake leaves the mechanism finite', () => {
  const s = cpCreate(0.04);
  for (let i = 0; i < 400; i++) {
    cpGrabSlider(s);
    cpDragSlider(s, i % 2 ? -50 : 120);
    cpRelease(s, i % 2 ? -900 : 900);
    cpStep(s, 1 / 30);
    assert.ok(Number.isFinite(s.open) && Number.isFinite(s.vel));
    assert.ok(s.open >= 0 && s.open <= CP_RANGE);
  }
});

test('the scene is deterministic: the same state draws the same marks', () => {
  const a = cpCreate(0.04);
  const b = cpCreate(0.04);
  a.open = b.open = 17.32;
  cpStep(a, 0.5);
  cpStep(b, 0.5);
  assert.equal(JSON.stringify(cpScene(a).marks), JSON.stringify(cpScene(b).marks));
});

test('the description says what the instrument reads', () => {
  const s = cpCreate(0);
  cpGrabSlider(s);
  cpDragSlider(s, 12.34);
  assert.match(cpDescribe(s), /Reading 12\.34 millimetres/);
  cpToggleLock(s);
  assert.match(cpDescribe(s), /locked/);
  const e = cpCreate(0.04);
  assert.match(cpDescribe(e), /Zero error plus 0\.04 millimetres/);
});
