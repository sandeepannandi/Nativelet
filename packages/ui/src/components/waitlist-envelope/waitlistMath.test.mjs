import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WL_FLAP_AT,
  WL_LETTER_AT,
  WL_SHAKE_TIME,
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

const run = (s, seconds, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) wlStep(s, dt);
};

test('the address rule accepts what can be delivered to and nothing else', () => {
  for (const good of ['a@b.co', 'ada.lovelace@example.dev', 'x+y@sub.domain.io', "o'brien@mail.co.uk"]) {
    assert.equal(wlValid(good), true, good);
  }
  for (const bad of ['', 'ada', 'ada@', '@lovelace.dev', 'ada@lovelace', 'ada lovelace@x.dev', 'ada@lovelace.d', 'a@b..co', '.a@b.co', 'a.@b.co', 'a@-b.co']) {
    assert.equal(wlValid(bad), false, bad);
  }
});

test('a wrong address is refused and shakes', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace');
  assert.equal(wlSubmit(s), false);
  assert.equal(s.phase, 'error');
  assert.ok(s.shake >= 0);
  run(s, WL_SHAKE_TIME + 0.1);
  assert.equal(s.shake, -1);
});

test('typing clears a refusal, and a right address goes pending', () => {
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
  assert.equal(s.text, 'ada@lovelace.dev');
});

test('a rejected request refuses instead of opening', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlRejected(s);
  assert.equal(s.phase, 'error');
  assert.ok(s.shake >= 0);
  assert.equal(s.t, -1);
});

test('the lift is a spring that follows the state without jumping', () => {
  const s = wlCreate();
  s.focused = true;
  const start = s.lift.x;
  run(s, 0.05);
  const early = s.lift.x;
  run(s, 1.2);
  assert.ok(s.lift.x > start, 'focus lifts the paper');
  assert.ok(early > start && early < s.lift.x, 'and it gets there gradually');
});

test('the flap turns before the letter comes out', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlAccepted(s);
  run(s, WL_FLAP_AT - 0.1);
  assert.ok(s.fold.x < 5, 'still shut');
  run(s, WL_LETTER_AT - WL_FLAP_AT + 0.2);
  assert.ok(s.fold.x > 90, 'turning');
  run(s, 2);
  assert.ok(s.rise.x > 0.9, 'the letter is out');
  assert.equal(s.opened, true);
});

test('the card only appears once the letter is rising', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  const texts = (sim) => wlScene(sim).filter((m) => m.k === 'text').map((m) => m.s);
  assert.ok(!texts(s).includes('You joined the waitlist.'));
  wlSubmit(s);
  wlAccepted(s);
  run(s, 2.6);
  assert.ok(texts(s).includes('You joined the waitlist.'));
  assert.ok(texts(s).includes('ada@lovelace.dev'));
});

test('the field leaves the scene and the rim carries the tone', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  const rim = (sim) => wlScene(sim).find((m) => m.k === 'rect' && m.sweep);
  assert.ok(rim(s).sweep.stops.some(([, c]) => /#3[0-9a-f]c|#34c759/i.test(c) || c !== '#ffffff'));
  run(s, 0.5);
  assert.ok(rim(s), 'the field is still there while typing');
  wlSubmit(s);
  wlAccepted(s);
  run(s, 1.2);
  assert.equal(rim(s), undefined, 'and gone once the address is taken');
});

test('a refusal tints the rim red', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace');
  wlSubmit(s);
  run(s, 0.3);
  const rim = wlScene(s).find((m) => m.k === 'rect' && m.sweep);
  assert.ok(rim.sweep.stops.some(([, c]) => c.toLowerCase().startsWith('#ff')));
});

test('reduced motion still reaches the same states', () => {
  const s = wlCreate(true);
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlAccepted(s);
  run(s, 2);
  assert.equal(s.phase, 'success');
  assert.ok(s.rise.x > 0.9);
});

test('starting again puts everything back', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlAccepted(s);
  run(s, 2.6);
  wlReset(s);
  assert.equal(s.phase, 'idle');
  assert.equal(s.text, '');
  assert.equal(s.opened, false);
  assert.equal(s.sent, '');
});

test('the scene stays finite through a long run', () => {
  const s = wlCreate();
  wlType(s, 'ada@lovelace.dev');
  wlSubmit(s);
  wlAccepted(s);
  run(s, 8);
  for (const m of wlScene(s)) {
    for (const v of Object.values(m)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
  }
});
