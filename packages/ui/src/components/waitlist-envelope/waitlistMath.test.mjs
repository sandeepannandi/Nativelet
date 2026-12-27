import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WL_FLAP_AT,
  WL_FLAP_TIME,
  WL_LETTER_AT,
  WL_SHAKE,
  wlAccepted,
  wlCreate,
  wlRejected,
  wlReset,
  wlScene,
  wlStep,
  wlSubmit,
  wlType,
  wlValid,
} from './waitlistMath.ts';

const run = (s, seconds, dt = 0.02) => {
  for (let t = 0; t < seconds; t += dt) wlStep(s, dt);
};

test('an address is only valid when it could be delivered to', () => {
  for (const good of ['a@b.co', 'ada.lovelace@example.dev', 'x+y@sub.domain.io']) assert.equal(wlValid(good), true, good);
  for (const bad of ['', 'ada', 'ada@', '@lovelace.dev', 'ada@lovelace', 'ada lovelace@x.dev', 'ada@lovelace.d']) {
    assert.equal(wlValid(bad), false, bad);
  }
});

test('a wrong address is refused and shakes the field', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace');
  assert.equal(wlSubmit(s), false);
  assert.equal(s.phase, 'error');
  assert.ok(s.shakeAt >= 0);
  run(s, WL_SHAKE + 0.1);
  assert.equal(s.shakeAt, -1, 'the shake stops');
});

test('a right address goes pending, and typing clears the error', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace');
  wlSubmit(s);
  wlType(s, 'ada@lovelace.dev');
  assert.equal(s.phase, 'idle');
  assert.equal(wlSubmit(s), true);
  assert.equal(s.phase, 'pending');
  assert.equal(s.sent, 'ada@lovelace.dev');
});

test('nothing happens twice', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  assert.equal(wlSubmit(s), false);
  wlAccepted(s);
  assert.equal(wlSubmit(s), false);
  wlType(s, 'someone@else.dev');
  assert.equal(s.text, 'ada@lovelace.dev', 'a joined field cannot be retyped');
});

test('a rejected request turns the field red and shakes it', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlRejected(s);
  assert.equal(s.phase, 'error');
  assert.ok(s.shakeAt >= 0);
  assert.equal(s.t, -1);
});

test('the flap opens before the letter comes out', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlAccepted(s);
  run(s, WL_FLAP_AT - 0.1);
  assert.equal(s.opened, false, 'still shut before the flap starts');
  run(s, WL_FLAP_TIME + 0.1);
  assert.equal(s.opened, true, 'open once the flap has finished');
  assert.ok(WL_LETTER_AT > WL_FLAP_AT);
});

test('the card is only in the scene once the flap is open', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  const before = wlScene(s).filter((m) => m.k === 'text').map((m) => m.s);
  assert.ok(!before.includes('You joined the waitlist.'));
  wlSubmit(s);
  wlAccepted(s);
  run(s, 2.4);
  const after = wlScene(s).filter((m) => m.k === 'text').map((m) => m.s);
  assert.ok(after.includes('You joined the waitlist.'));
  assert.ok(after.includes('ada@lovelace.dev'));
});

test('the field leaves the scene once the address is taken', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  const withField = wlScene(s).filter((m) => m.k === 'rect' && m.sweep);
  assert.equal(withField.length, 1);
  wlSubmit(s);
  wlAccepted(s);
  run(s, 1);
  assert.equal(wlScene(s).filter((m) => m.k === 'rect' && m.sweep).length, 0);
});

test('the rim turns green for a real address and red for a refused one', () => {
  const green = wlCreate();
  wlType(green, 'ada@lovelace.dev');
  const rim = wlScene(green).find((m) => m.k === 'rect' && m.sweep);
  assert.ok(rim.sweep.stops.some(([, c]) => c.toLowerCase() === '#34c759'));
  const red = wlCreate();
  wlType(red, 'ada@lovelace');
  wlSubmit(red);
  const rim2 = wlScene(red).find((m) => m.k === 'rect' && m.sweep);
  assert.ok(rim2.sweep.stops.some(([, c]) => c.toLowerCase() === '#ff3b30'));
});

test('the envelope lifts in steps as the field is used', () => {
  const idle = wlCreate();
  const focused = wlCreate();
  focused.focused = true;
  const valid = wlCreate();
  wlType(valid, 'ada@lovelace.dev');
  const y = (s) => wlScene(s).find((m) => m.k === 'rect' && m.xf && m.lin).xf.dy;
  assert.ok(y(focused) < y(idle), 'focus lifts it');
  assert.ok(y(valid) < y(focused), 'a valid address lifts it further');
});

test('starting again puts everything back', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlAccepted(s);
  run(s, 2.4);
  wlReset(s);
  assert.equal(s.phase, 'idle');
  assert.equal(s.text, '');
  assert.equal(s.opened, false);
  assert.equal(s.sent, '');
});

test('the scene stays finite under a long run', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlAccepted(s);
  run(s, 6);
  for (const m of wlScene(s)) {
    for (const v of Object.values(m)) {
      if (typeof v === 'number') assert.ok(Number.isFinite(v));
    }
  }
});
