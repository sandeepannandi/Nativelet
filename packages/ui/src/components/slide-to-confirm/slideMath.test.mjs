import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SC_CAPTURE,
  SC_H,
  SC_HOLD,
  SC_KNOB_R,
  SC_KNOB_Y,
  SC_LATCH,
  SC_START,
  SC_TRAVEL,
  SC_W,
  scConfirm,
  scCreate,
  scDescribe,
  scDragBegin,
  scDragEnd,
  scDragTo,
  scFieldAt,
  scHolds,
  scKnobRadius,
  scMagnetAt,
  scProgress,
  scScene,
  scStep,
  scTap,
} from './slideMath.ts';

const DT = 1 / 60;

function run(s, seconds, opts) {
  const n = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < n; i++) scStep(s, DT, opts);
}

/** Grab the knob and hold the finger at a stage x for `seconds`. */
function dragTo(s, x, seconds = 0.4, opts) {
  scDragBegin(s, s.x, SC_KNOB_Y);
  scDragTo(s, x);
  run(s, seconds, opts);
}

function texts(s) {
  const out = [];
  const walk = (marks) => {
    for (const m of marks) {
      if (m.k === 'text') out.push(m.text);
      if (m.k === 'group') walk(m.marks);
    }
  };
  walk(scScene(s).marks);
  return out;
}

function circles(marks, out = []) {
  for (const m of marks) {
    if (m.k === 'circ') out.push(m);
    if (m.k === 'group') circles(m.marks, out);
  }
  return out;
}

test('the knob starts in its rest position and the control is idle', () => {
  const s = scCreate();
  assert.equal(s.x, SC_START);
  assert.equal(s.phase, 'idle');
  assert.equal(scProgress(s), 0);
  assert.equal(s.latches, 0);
});

test('a press that misses the knob does nothing', () => {
  const s = scCreate();
  assert.equal(scDragBegin(s, SC_LATCH - 20, SC_KNOB_Y), false);
  assert.equal(s.phase, 'idle');
  scDragTo(s, SC_LATCH);
  assert.equal(s.x, SC_START);
});

test('a press on the knob starts a drag', () => {
  const s = scCreate();
  assert.equal(scDragBegin(s, SC_START + 4, SC_KNOB_Y + 6), true);
  assert.equal(s.phase, 'drag');
  assert.equal(s.dragging, true);
});

test('the knob lags the finger instead of teleporting to it', () => {
  const s = scCreate();
  scDragBegin(s, SC_START, SC_KNOB_Y);
  scDragTo(s, 240);
  run(s, DT);
  assert.ok(s.x > SC_START + 2, 'the knob should have started moving');
  assert.ok(s.x < 240 - 20, 'one frame should not cover the whole distance');
  run(s, 0.35);
  assert.ok(Math.abs(s.x - 240) < 6, 'it settles on the finger');
});

test('the knob never leaves the track, either end', () => {
  const s = scCreate();
  scDragBegin(s, SC_START, SC_KNOB_Y);
  scDragTo(s, 900);
  for (let i = 0; i < 120; i++) {
    scStep(s, DT);
    assert.ok(s.x <= SC_LATCH + 0.001, 'past the socket');
    assert.ok(s.x >= SC_START - 0.001, 'before the start');
  }
  const back = scCreate();
  scDragBegin(back, SC_START, SC_KNOB_Y);
  scDragTo(back, -400);
  run(back, 1);
  assert.ok(Math.abs(back.x - SC_START) < 0.5, `rests at the start, got ${back.x}`);
});

test('the field is zero at the edge, one in the socket and rises inward', () => {
  assert.equal(scFieldAt(SC_LATCH - SC_CAPTURE), 0);
  assert.equal(scFieldAt(SC_LATCH - SC_CAPTURE - 40), 0);
  assert.equal(scFieldAt(SC_LATCH), 1);
  const near = scFieldAt(SC_LATCH - 12);
  const mid = scFieldAt(SC_LATCH - 34);
  const far = scFieldAt(SC_LATCH - 58);
  assert.ok(near > mid && mid > far && far > 0);
});

test('the magnet pulls harder the closer the knob gets, and barely at all at the start', () => {
  assert.ok(scMagnetAt(SC_LATCH - 12) > scMagnetAt(SC_LATCH - 40));
  assert.ok(scMagnetAt(SC_LATCH - 40) > scMagnetAt(SC_LATCH - 64));
  assert.ok(scMagnetAt(SC_START) < 120);
});

test('inside the field the knob runs ahead of the finger', () => {
  const s = scCreate();
  const finger = SC_LATCH - 55;
  dragTo(s, finger, 1.2);
  assert.ok(s.x > finger + 2, `knob ${s.x.toFixed(1)} should be ahead of the finger ${finger}`);
  assert.equal(s.phase, 'drag');
});

test('a held finger inside the field is carried into the socket by the magnet', () => {
  const s = scCreate();
  dragTo(s, SC_LATCH - 30, 3);
  assert.equal(s.x, SC_LATCH, 'the magnet should have taken it in');
  assert.ok(s.phase === 'latch' || s.phase === 'confirmed');
});

test('releasing inside the hold latches and confirms, once', () => {
  const s = scCreate();
  dragTo(s, SC_LATCH - 30, 0.3);
  assert.ok(scHolds(s.x), 'the release point is inside the hold');
  scDragEnd(s, 0);
  assert.equal(s.phase, 'latch');
  run(s, 0.6);
  assert.equal(s.phase, 'confirmed');
  assert.equal(s.latches, 1);
  assert.equal(s.x, SC_LATCH);
  run(s, 3);
  assert.equal(s.latches, 1, 'holding the confirmed state must not count twice');
});

test('releasing outside the hold springs back to the start', () => {
  const s = scCreate();
  dragTo(s, SC_LATCH - 120, 0.5);
  assert.equal(scHolds(s.x), false);
  scDragEnd(s, 0);
  assert.equal(s.phase, 'return');
  run(s, 2);
  assert.equal(s.phase, 'idle');
  assert.equal(s.x, SC_START);
  assert.equal(s.latches, 0);
});

test('the track takes the hit when the knob comes back: it rings, then settles', () => {
  const s = scCreate();
  dragTo(s, SC_LATCH - 140, 0.6);
  scDragEnd(s, 0);
  let peak = 0;
  for (let i = 0; i < 180; i++) {
    scStep(s, DT);
    peak = Math.max(peak, Math.abs(s.wobble));
  }
  assert.ok(peak > 0.6, `the track should give, peak ${peak.toFixed(2)}`);
  assert.ok(Math.abs(s.wobble) < 0.2, 'and settle back');
});

test('the fill sweeps across the track after the confirm and drains on reset', () => {
  const s = scCreate();
  dragTo(s, SC_LATCH - 20, 0.2);
  scDragEnd(s, 0);
  run(s, 1.2);
  assert.equal(s.fill, 1);
  assert.ok(scTap(s, SC_W / 2, SC_H / 2) === 'reset');
  run(s, 1.6);
  assert.equal(s.fill, 0);
  assert.equal(s.phase, 'idle');
  assert.equal(s.resets, 1);
});

test('a tap before the control has confirmed does nothing', () => {
  const s = scCreate();
  assert.equal(scTap(s, SC_W / 2, SC_H / 2), 'none');
  assert.equal(s.phase, 'idle');
  const t = scCreate();
  dragTo(t, 200, 0.3);
  scDragEnd(t, 0);
  assert.equal(scTap(t, 100, 100), 'none', 'a tap mid-return must not reset');
  assert.equal(t.phase, 'return');
});

test('the knob shrinks as it seats into the socket', () => {
  const s = scCreate();
  const loose = scKnobRadius(s);
  dragTo(s, SC_LATCH - 20, 0.2);
  scDragEnd(s, 0);
  run(s, 1);
  assert.ok(scKnobRadius(s) < loose - 0.5);
  assert.ok(scKnobRadius(s) > SC_KNOB_R * 0.9);
});

test('Reduce Motion confirms and returns without any bounce', () => {
  const s = scCreate();
  dragTo(s, SC_LATCH - 20, 0.2, { reduced: true });
  scDragEnd(s, 0);
  run(s, 0.6, { reduced: true });
  assert.equal(s.phase, 'confirmed');
  assert.equal(s.fill, 1);
  const back = scCreate();
  dragTo(back, SC_LATCH - 150, 0.5, { reduced: true });
  scDragEnd(back, 0);
  let low = SC_START;
  for (let i = 0; i < 200; i++) {
    scStep(back, DT, { reduced: true });
    low = Math.min(low, back.x);
  }
  assert.equal(low, SC_START, 'no overshoot past the start');
  assert.equal(back.phase, 'idle');
});

test('an accessibility activation confirms without a gesture', () => {
  const s = scCreate();
  scConfirm(s);
  run(s, 0.6);
  assert.equal(s.phase, 'confirmed');
  assert.equal(s.latches, 1);
});

test('dragging back out of the field leaves the knob with the finger and drops the field', () => {
  const s = scCreate();
  dragTo(s, SC_LATCH - 55, 1.2);
  assert.ok(s.field > 0.02, `field ${s.field.toFixed(3)}`);
  assert.equal(s.phase, 'drag');
  scDragTo(s, SC_LATCH - 150);
  run(s, 0.6);
  assert.ok(s.x < SC_LATCH - 100, 'the knob should have come back');
  assert.ok(s.field < 0.05, `field ${s.field.toFixed(3)}`);
  assert.equal(s.phase, 'drag');
});

test('the scene draws the knob where the model says and changes its label with the state', () => {
  const s = scCreate();
  const scene = scScene(s);
  const count = (marks) => marks.reduce((n, m) => n + 1 + (m.k === 'group' ? count(m.marks) : 0), 0);
  assert.ok(count(scene.marks) > 10, `the scene should be drawn, got ${count(scene.marks)} marks`);
  const idle = texts(s);
  assert.ok(idle.includes('Slide to confirm'));
  assert.ok(!idle.includes('Confirmed'));
  dragTo(s, SC_LATCH - 20, 0.2);
  scDragEnd(s, 0);
  run(s, 1.2);
  assert.ok(texts(s).includes('Confirmed'));
  const knobs = circles(scScene(s).marks).filter((c) => Math.abs(c.y - SC_KNOB_Y) < 1 && Math.abs(c.x - SC_LATCH) < 1);
  assert.ok(knobs.length > 0, 'a knob body is drawn in the socket');
});

test('the whole thing is deterministic', () => {
  const script = (s) => {
    dragTo(s, 210, 0.3);
    scDragTo(s, 280);
    run(s, 0.4);
    scDragEnd(s, 240);
    run(s, 1.5);
    scTap(s, 180, 110);
    run(s, 1.5);
  };
  const a = scCreate();
  const b = scCreate();
  script(a);
  script(b);
  assert.equal(JSON.stringify(scScene(a)), JSON.stringify(scScene(b)));
  assert.equal(scDescribe(a), scDescribe(b));
});

test('the description follows the state', () => {
  const s = scCreate();
  assert.match(scDescribe(s), /Ready/);
  dragTo(s, 200, 0.4);
  assert.match(scDescribe(s), /Sliding/);
  dragTo(s, SC_LATCH - 20, 0.4);
  assert.match(scDescribe(s), /magnet/i);
  scDragEnd(s, 0);
  run(s, 0.5);
  assert.match(scDescribe(s), /Confirmed/);
});

test('the progress reads 0 at the start and 1 in the socket', () => {
  const s = scCreate();
  assert.equal(scProgress(s), 0);
  s.x = SC_START + SC_TRAVEL / 2;
  assert.ok(Math.abs(scProgress(s) - 0.5) < 1e-9);
  s.x = SC_LATCH;
  assert.equal(scProgress(s), 1);
});
