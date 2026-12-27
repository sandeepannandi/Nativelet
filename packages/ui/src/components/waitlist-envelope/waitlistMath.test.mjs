import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WL_OPENED_AT,
  WL_SLIDE_IN,
  wlBlur,
  wlCreate,
  wlDescribe,
  wlFocus,
  wlName,
  wlReset,
  wlScene,
  wlStep,
  wlSubmit,
  wlType,
  wlValid,
  wlWobble,
} from './waitlistMath.ts';

const run = (s, seconds, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) wlStep(s, dt);
};

test('a real address is accepted', () => {
  for (const v of ['a@b.co', 'first.last@sub.domain.io', 'x+tag@y.dev', 'sandeepan.nandi@kiit.ac.in']) {
    assert.ok(wlValid(v), v);
  }
});

test('a wrong address is refused', () => {
  for (const v of ['', 'nope', 'a@b', 'a@@b.co', 'a b@c.co', 'a.@b.co', 'a@b..co', 'a@b.c', 'a@.co', '@b.co']) {
    assert.equal(wlValid(v), false, v);
  }
  assert.equal(wlValid('a'.repeat(65) + '@b.co'), false);
});

test('the card is addressed from the address', () => {
  assert.equal(wlName('sandeepan.nandi@kiit.ac.in'), 'Sandeepan Nandi');
  assert.equal(wlName('a_b-c@x.com'), 'A B C');
  assert.equal(wlName(''), 'there');
});

test('an empty field does not send, and the envelope shakes', () => {
  const s = wlCreate();
  const sent = wlSubmit(s);
  assert.equal(sent, false);
  assert.equal(s.phase, 'idle');
  assert.equal(s.error, 'empty');
  assert.ok(s.shake > 0);
});

test('a malformed address does not send either', () => {
  const s = wlCreate();
  wlFocus(s);
  wlType(s, 'nope');
  assert.equal(wlSubmit(s), false);
  assert.equal(s.error, 'format');
  assert.equal(s.phase, 'focused');
  assert.ok(wlWobble(s) !== 0 || s.shake > 0);
});

test('a valid address sends, and the phase moves to submitting', () => {
  const s = wlCreate();
  wlFocus(s);
  wlType(s, 'ada@lovelace.dev');
  assert.equal(wlSubmit(s), true);
  assert.equal(s.phase, 'submitting');
  assert.equal(s.sent, 'ada@lovelace.dev');
  assert.equal(s.error, null);
});

test('the submit plays out in order and ends open', () => {
  const s = wlCreate();
  wlFocus(s);
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  run(s, WL_SLIDE_IN * 0.5);
  assert.ok(s.slide > 0 && s.slide < 1, `slide ${s.slide}`);
  run(s, WL_SLIDE_IN);
  assert.ok(s.slide >= 1);
  run(s, WL_OPENED_AT);
  assert.equal(s.phase, 'opened');
  assert.ok(s.card > 0.99, `card ${s.card}`);
  assert.ok(s.flap > 0.99);
});

test('the shake dies away', () => {
  const s = wlCreate();
  wlSubmit(s);
  assert.ok(s.shake > 1);
  run(s, 1.5);
  assert.equal(s.shake, 0);
  assert.equal(wlWobble(s), 0);
});

test('the envelope peeks on focus and ducks back on blur', () => {
  const s = wlCreate();
  assert.ok(s.peek < 0.01);
  wlFocus(s);
  run(s, 0.6);
  assert.ok(s.peek > 0.95, `peek ${s.peek}`);
  wlBlur(s);
  run(s, 0.8);
  assert.ok(s.peek < 0.05, `peek ${s.peek}`);
});

test('the rim only goes green for a real address', () => {
  const s = wlCreate();
  wlFocus(s);
  wlType(s, 'ada@lovelace');
  run(s, 0.6);
  assert.ok(s.rim < 0.05, `rim ${s.rim}`);
  wlType(s, 'ada@lovelace.dev');
  run(s, 0.8);
  assert.ok(s.rim > 0.9, `rim ${s.rim}`);
});

test('the scene draws the envelope in every state and the card only once it is open', () => {
  const idle = wlCreate();
  const idleMarks = wlScene(idle);
  assert.ok(idleMarks.some((m) => m.k === 'text' && m.s.includes('Join the waitlist')));
  assert.ok(idleMarks.some((m) => m.k === 'text' && m.s === 'you@example.com'));

  const s = wlCreate();
  wlFocus(s);
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  const before = wlScene(s).filter((m) => m.k === 'text' && m.s.startsWith('To ')).length;
  assert.equal(before, 0);
  run(s, WL_OPENED_AT + 0.1);
  const after = wlScene(s).filter((m) => m.k === 'text' && m.s.startsWith('To '));
  assert.equal(after.length, 1);
  assert.equal(after[0].s, 'To Ada');
});

test('the readout follows the state', () => {
  const s = wlCreate();
  assert.match(wlDescribe(s), /tucked behind/);
  wlFocus(s);
  wlType(s, 'ada@lovelace.dev');
  assert.match(wlDescribe(s), /green/);
  wlSubmit(s);
  assert.match(wlDescribe(s), /sending/);
  run(s, WL_OPENED_AT + 0.1);
  assert.match(wlDescribe(s), /opened/);
  assert.match(wlDescribe(s), /Ada/);
});

test('reset puts it back to a blank field', () => {
  const s = wlCreate();
  wlFocus(s);
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  run(s, WL_OPENED_AT + 0.1);
  wlReset(s);
  assert.equal(s.phase, 'idle');
  assert.equal(s.text, '');
  assert.equal(s.card, 0);
  assert.equal(s.sent, '');
});
