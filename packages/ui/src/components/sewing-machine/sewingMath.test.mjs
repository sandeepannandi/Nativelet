import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SM_CATCH,
  SM_FEED_FROM,
  SM_FEED_TO,
  SM_NEEDLE_BOT,
  SM_NEEDLE_TOP,
  SM_PITCH,
  SM_TAKEUP_AT,
  smClothTravel,
  smCreate,
  smDescribe,
  smDrag,
  smFeedCarry,
  smFeedHeight,
  smGrab,
  smHookAngle,
  smLoop,
  smNeedleDepth,
  smNeedleTip,
  smPhase,
  smRelease,
  smStep,
  smTakeUp,
} from './sewingMath.ts';

const TAU = Math.PI * 2;
const run = (s, seconds, dt = 1 / 60) => { for (let i = 0; i < Math.round(seconds / dt); i++) smStep(s, dt); };
/** Turn the shaft to a chosen phase by dragging, without letting it coast. */
const at = (phaseTurns) => {
  const s = smCreate();
  s.theta = phaseTurns * TAU;
  return s;
};

test('one revolution of the shaft is one stitch, and one stitch length of cloth', () => {
  const s = smCreate();
  smGrab(s);
  for (let i = 0; i < 120; i++) smDrag(s, TAU / 120);
  assert.equal(s.stitches, 1);
  assert.ok(Math.abs(smClothTravel(s) - SM_PITCH) < 1e-6, `cloth ${smClothTravel(s)}`);
  for (let i = 0; i < 120; i++) smDrag(s, TAU / 120);
  assert.equal(s.stitches, 2);
  assert.ok(Math.abs(smClothTravel(s) - 2 * SM_PITCH) < 1e-6);
});

test('the needle is at the bottom of its stroke at phase zero and at the top at half a turn', () => {
  const down = at(0);
  const up = at(0.5);
  assert.ok(Math.abs(smNeedleDepth(down) - 1) < 1e-9);
  assert.ok(Math.abs(smNeedleDepth(up)) < 1e-9);
  assert.ok(Math.abs(smNeedleTip(down) - SM_NEEDLE_BOT) < 1e-6);
  assert.ok(Math.abs(smNeedleTip(up) - SM_NEEDLE_TOP) < 1e-6);
});

test('the cloth does not move while the needle is through it', () => {
  // The needle is through the cloth from the bottom of its stroke until it is
  // clear again, the first quarter of the turn: the cloth has to be still there.
  for (let i = 0; i <= 60; i++) {
    const s = at(i / 240);
    if (smNeedleDepth(s) < 0.55) continue;
    assert.equal(smFeedCarry(s), 0, `cloth moved at ${(i / 240).toFixed(3)} of the turn`);
  }
  assert.equal(smFeedCarry(at(0)), 0, 'and the step starts only once the needle is clear');
  assert.ok(smFeedCarry(at(0.99)) === 1, 'the step is finished before the next stitch starts');
});

test('the feed dogs only lift inside their window, and they carry the whole step', () => {
  assert.equal(smFeedHeight(at(SM_FEED_FROM * 0.5)), 0);
  assert.ok(smFeedHeight(at((SM_FEED_FROM + SM_FEED_TO) / 2)) > 0.9);
  assert.equal(smFeedHeight(at(1)), 0);
  assert.ok(Math.abs(smFeedCarry(at(SM_FEED_TO + 0.01)) - 1) < 1e-9);
  assert.ok(Math.abs(smFeedCarry(at(0.999)) - 1) < 1e-9);
});

test('the hook tip arrives at the needle exactly when it takes the loop', () => {
  const s = at(SM_CATCH / TAU);
  // The tip points straight up at the catch, which is where the needle is.
  const tip = smHookAngle(s);
  const err = Math.abs(Math.atan2(Math.sin(tip + Math.PI / 2), Math.cos(tip + Math.PI / 2)));
  assert.ok(err < 1e-9, `hook tip off the needle by ${err.toFixed(3)} rad`);
  // And it is somewhere else half a stitch later: it is a rotating hook, not a decoration.
  const later = at((SM_CATCH + TAU / 2) / TAU);
  assert.ok(Math.abs(Math.atan2(Math.sin(smHookAngle(later) + Math.PI / 2), Math.cos(smHookAngle(later) + Math.PI / 2))) > 1.5);
});

test('the take-up lever is up when the stitch is drawn tight and down with the needle', () => {
  assert.ok(Math.abs(smTakeUp(at(SM_TAKEUP_AT / TAU)) - 1) < 1e-9);
  const downAt = SM_TAKEUP_AT - Math.PI;
  assert.ok(smTakeUp(at(downAt / TAU)) < 1e-9);
});

test('the loop goes none, forming, carried, drawing, and then the stitch is done', () => {
  const seen = [];
  for (let i = 0; i < 100; i++) {
    const s = at(i / 100);
    const st = smLoop(s).stage;
    if (seen[seen.length - 1] !== st) seen.push(st);
  }
  assert.deepEqual(seen, ['none', 'forming', 'carried', 'drawing']);
  // Carried means it goes all the way round the bobbin.
  const mid = at((SM_CATCH / (Math.PI * 2) + SM_FEED_TO) / 2);
  const loop = smLoop(mid);
  assert.ok(loop.angle > 1 && loop.angle < TAU, `loop at ${loop.angle.toFixed(2)} rad round the hook`);
});

test('a flick of the wheel sews on and coasts to a stop', () => {
  const s = smCreate();
  smGrab(s);
  smDrag(s, 0.5);
  smRelease(s);
  run(s, 8);
  assert.equal(s.omega, 0, 'it stops');
  assert.ok(s.stitches >= 1, `it sewed on: ${s.stitches} stitches`);
  assert.ok(s.stitches < 12, `and it does not run away: ${s.stitches}`);
});

test('the machine only sews forward: dragging the wheel back does nothing', () => {
  const s = smCreate();
  smGrab(s);
  smDrag(s, 1);
  const theta = s.theta;
  smDrag(s, -1);
  assert.equal(s.theta, theta);
});

test('the speed is capped, so a violent drag cannot blur the stitch', () => {
  const s = smCreate();
  smGrab(s);
  for (let i = 0; i < 50; i++) smDrag(s, 1.2);
  assert.ok(s.omega <= 13, `omega ${s.omega}`);
  assert.ok(Number.isFinite(s.theta));
});

test('the same input gives the same machine', () => {
  const a = smCreate();
  const b = smCreate();
  for (const s of [a, b]) {
    smGrab(s);
    smDrag(s, 0.8);
    smRelease(s);
    run(s, 3);
  }
  assert.equal(a.theta, b.theta);
  assert.equal(a.stitches, b.stitches);
});

test('the description follows the stitch cycle', () => {
  const s = at(0.02);
  assert.match(smDescribe(s), /Needle down/);
  const catching = at(SM_CATCH / TAU);
  assert.match(smDescribe(catching), /loop is standing off the eye|carrying it round the bobbin/);
  const done = at(0.98);
  assert.match(smDescribe(done), /0 stitches sewn|1 stitch sewn/);
});
