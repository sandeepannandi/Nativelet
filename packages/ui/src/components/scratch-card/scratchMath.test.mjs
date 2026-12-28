import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SC_BRUSH_R,
  SC_CARD,
  SC_COLS,
  SC_COPY,
  SC_FOIL,
  SC_LIFT_AT,
  SC_LIFT_TIME,
  SC_MAX_CRUMBS,
  SC_ROWS,
  SC_CRUMB_STRIDE,
  SC_CELL,
  scBrush,
  scCellAt,
  scCopy,
  scCreate,
  scDescribe,
  scGrain,
  scHash,
  scHitCopy,
  scMakeCode,
  scMaskBytes,
  scProgress,
  scReset,
  scReveal,
  scStamp,
  scStep,
  scStroke,
} from './scratchMath.ts';

function fresh() {
  return scCreate();
}

/** Rub a full horizontal line across the middle of the strip. */
function rubAcross(s, y = SC_FOIL.y + SC_FOIL.h / 2, step = 4) {
  for (let x = SC_FOIL.x - 4; x <= SC_FOIL.x + SC_FOIL.w + 4; x += step) scStroke(s, x, y);
}

/** Clear the strip completely by rubbing many lines. */
function rubAll(s) {
  for (let y = SC_FOIL.y - 6; y <= SC_FOIL.y + SC_FOIL.h + 6; y += 5) rubAcross(s, y);
}

test('a new card has its foil on and a code of the right shape', () => {
  const s = fresh();
  assert.equal(s.phase, 'covered');
  assert.equal(s.total, SC_COLS * SC_ROWS);
  assert.ok(scProgress(s) < 0.06, 'the ragged edge is not counted as progress');
  assert.match(s.code, /^[A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4}$/);
  assert.equal(s.crumbCount, 0);
});

test('the same seed gives the same card, grain and code', () => {
  const a = fresh();
  const b = fresh();
  assert.equal(a.code, b.code);
  assert.deepEqual(Array.from(a.mask), Array.from(b.mask));
  for (let i = 0; i < 50; i++) assert.equal(scGrain(i % SC_COLS, (i / SC_COLS) | 0), scGrain(i % SC_COLS, (i / SC_COLS) | 0));
  assert.equal(scHash(3, 7, 11), scHash(3, 7, 11));
  assert.ok(scHash(3, 7, 11) >= 0 && scHash(3, 7, 11) < 1);
});

test('codes avoid the letters that look like digits', () => {
  for (let i = 0; i < 40; i++) {
    const code = scMakeCode(i * 7919);
    assert.doesNotMatch(code, /[O0I1]/);
  }
});

test('the brush is a coin edge: a centre disc with a ring of smaller discs', () => {
  const b = scBrush(SC_BRUSH_R);
  assert.equal(b.box, Math.ceil(SC_BRUSH_R * 2) + 1);
  const half = (b.box - 1) / 2;
  assert.equal(b.cover[half * b.box + half], 1, 'solid at the centre');
  // a point at the nominal radius is covered, a point past the outer ring is not
  const atR = b.cover[half * b.box + Math.round(SC_BRUSH_R)];
  assert.ok(atR > 0.2, 'the scalloped edge reaches the nominal radius');
  assert.equal(b.cover[0], 0);
});

test('one stamp takes foil off the middle and leaves the corners', () => {
  const s = fresh();
  const cx = SC_FOIL.x + SC_FOIL.w / 2;
  const cy = SC_FOIL.y + SC_FOIL.h / 2;
  const gone = scStamp(s, cx, cy);
  assert.ok(gone > 200, 'a stamp clears a brush-sized patch');
  assert.ok(scProgress(s) > 0.02 && scProgress(s) < 0.12);
  assert.equal(scMaskBytes(s)[scCellAt(cx, cy)], 0);
  assert.ok(scMaskBytes(s)[scCellAt(SC_FOIL.x + 3, SC_FOIL.y + 3)] > 128, 'far corner untouched');
  assert.equal(s.phase, 'scratching');
});

test('the grain makes a torn edge: cells on the rim come away partially', () => {
  const s = fresh();
  scStamp(s, SC_FOIL.x + SC_FOIL.w / 2, SC_FOIL.y + SC_FOIL.h / 2);
  let partial = 0;
  for (let i = 0; i < s.mask.length; i++) if (s.mask[i] > 0 && s.mask[i] < 250) partial++;
  assert.ok(partial > 20, `expected a ragged shoulder, found ${partial} partial cells`);
});

test('a drag is a continuous streak, not a row of dots', () => {
  const s = fresh();
  const y = SC_FOIL.y + SC_FOIL.h / 2;
  scStroke(s, SC_FOIL.x + 20, y);
  for (let x = SC_FOIL.x + 24; x < SC_FOIL.x + SC_FOIL.w - 20; x += 6) scStroke(s, x, y);
  for (let x = SC_FOIL.x + 22; x < SC_FOIL.x + SC_FOIL.w - 20; x += 2) {
    assert.equal(s.mask[scCellAt(x, y)], 0, `cell at ${x} should be gone`);
  }
  // and the line above it is still covered
  assert.ok(s.mask[scCellAt(SC_FOIL.x + 60, y - 20)] > 128);
});

test('progress never goes backwards while rubbing', () => {
  const s = fresh();
  let last = scProgress(s);
  for (let y = SC_FOIL.y; y < SC_FOIL.y + SC_FOIL.h; y += 7) {
    for (let x = SC_FOIL.x; x < SC_FOIL.x + SC_FOIL.w; x += 11) {
      scStamp(s, x, y);
      const p = scProgress(s);
      assert.ok(p >= last - 1e-9);
      last = p;
    }
  }
});

test('the rest lifts off in one sweep once sixty per cent is gone', () => {
  const s = fresh();
  rubAll(s);
  assert.ok(scProgress(s) >= SC_LIFT_AT);
  const events = scStep(s, 1 / 60);
  assert.ok(events.includes('lift'), 'the lift is reported once');
  assert.equal(s.phase, 'lifting');
  const startFront = s.frontX;
  scStep(s, 0.1);
  assert.ok(s.frontX > startFront, 'the front travels across the strip');
  // and the cells behind the front are gone
  const col = Math.floor(s.frontX - SC_FOIL.x) - 2;
  if (col > 0) assert.equal(s.mask[scCellAt(SC_FOIL.x + col, SC_FOIL.y + 10)], 0);
  for (let i = 0; i < 40; i++) scStep(s, 0.05);
  assert.equal(s.phase, 'revealed');
  assert.equal(scProgress(s), 1);
  assert.ok(s.mask.every((v) => v === 0));
});

test('the sweep takes about the time it says, and slow motion stretches it', () => {
  const fast = fresh();
  rubAll(fast);
  scStep(fast, 1 / 60);
  let frames = 0;
  while (fast.phase === 'lifting' && frames < 600) {
    scStep(fast, 1 / 60);
    frames++;
  }
  const seconds = frames / 60;
  assert.ok(seconds > SC_LIFT_TIME * 0.7 && seconds < SC_LIFT_TIME * 1.6, `took ${seconds}s`);

  const slow = fresh();
  rubAll(slow);
  scStep(slow, 1 / 60);
  for (let i = 0; i < 10; i++) scStep(slow, 1 / 60, true);
  const slowFront = slow.frontX;
  const quick = fresh();
  rubAll(quick);
  scStep(quick, 1 / 60);
  for (let i = 0; i < 10; i++) scStep(quick, 1 / 60, false);
  assert.ok(slowFront < quick.frontX, 'slow motion holds the peel back');
});

test('crumbs come off the foil, stay on the card and settle', () => {
  const s = fresh();
  rubAcross(s);
  assert.ok(s.crumbCount > 0, 'rubbing sheds crumbs');
  assert.ok(s.crumbCount <= SC_MAX_CRUMBS);
  for (let i = 0; i < 240; i++) scStep(s, 1 / 60);
  const floor = SC_CARD.y + SC_CARD.h - 3;
  for (let k = 0; k < s.crumbCount; k++) {
    const x = s.crumbs[k * SC_CRUMB_STRIDE];
    const y = s.crumbs[k * SC_CRUMB_STRIDE + 1];
    assert.ok(x >= SC_CARD.x && x <= SC_CARD.x + SC_CARD.w, 'crumb stayed on the card');
    assert.ok(y <= floor + 0.01, 'crumb did not fall through the card');
  }
  const moving = Array.from({ length: s.crumbCount }, (_, k) => Math.abs(s.crumbs[k * SC_CRUMB_STRIDE + 3]));
  assert.ok(moving.filter((v) => v > 1).length === 0, 'they come to rest');
});

test('crumbs never outnumber the cap', () => {
  const s = fresh();
  for (let y = SC_FOIL.y; y < SC_FOIL.y + SC_FOIL.h; y += 4) rubAcross(s, y, 6);
  assert.ok(s.crumbCount <= SC_MAX_CRUMBS);
});

test('the code cannot be copied until the foil is off', () => {
  const s = fresh();
  assert.equal(scCopy(s), null);
  assert.equal(scHitCopy(s, SC_COPY.x + 4, SC_COPY.y + 4), false);
  scReveal(s, true);
  assert.equal(s.phase, 'revealed');
  assert.equal(scHitCopy(s, SC_COPY.x + 4, SC_COPY.y + 4), true);
  assert.equal(scHitCopy(s, 4, 4), false);
  const code = scCopy(s);
  assert.equal(code, s.code);
  assert.ok(s.copyT > 0, 'the pill is on Copied');
  scStep(s, 0.5);
  assert.ok(s.copyT > 0);
  for (let i = 0; i < 60; i++) scStep(s, 0.1);
  assert.equal(s.copyT, 0, 'and drops back');
});

test('reveal is instant for a screen reader and idempotent', () => {
  const s = fresh();
  scReveal(s, true);
  assert.equal(s.phase, 'revealed');
  assert.equal(scProgress(s), 1);
  const before = s.code;
  scReveal(s);
  assert.equal(s.phase, 'revealed');
  assert.equal(s.code, before);
});

test('a new card puts the foil back and changes the code', () => {
  const s = fresh();
  const first = s.code;
  scReveal(s, true);
  scReset(s);
  assert.equal(s.phase, 'covered');
  assert.equal(s.crumbCount, 0);
  assert.ok(scProgress(s) < 0.06);
  assert.equal(s.mask[scCellAt(SC_FOIL.x + SC_FOIL.w / 2, SC_FOIL.y + SC_FOIL.h / 2)], 255);
  assert.notEqual(s.code, first);
});

test('reduce motion lifts the rest at once instead of sweeping', () => {
  const s = fresh();
  rubAll(s);
  scStep(s, 1 / 60, false, true);
  assert.equal(s.phase, 'revealed');
  assert.equal(scProgress(s), 1);
  assert.equal(s.sheenT, -1, 'no sheen under reduce motion');
});

test('the mask only ever loses foil, and the alpha texture follows it', () => {
  const s = fresh();
  const start = Array.from(s.mask);
  rubAll(s);
  for (let i = 0; i < s.mask.length; i++) assert.ok(s.mask[i] <= start[i]);
  const bytes = scMaskBytes(s);
  assert.equal(bytes.length, s.total);
});

test('the description says where the card is up to', () => {
  const s = fresh();
  assert.match(scDescribe(s), /rub the foil/i);
  scStamp(s, SC_FOIL.x + SC_FOIL.w / 2, SC_FOIL.y + SC_FOIL.h / 2);
  assert.match(scDescribe(s), /per cent/);
  scReveal(s, true);
  assert.match(scDescribe(s), new RegExp(s.code));
  scCopy(s);
  assert.match(scDescribe(s), /copied/i);
});

test('a stamp outside the strip does nothing', () => {
  const s = fresh();
  assert.equal(scStamp(s, SC_FOIL.x - 40, SC_FOIL.y - 40), 0);
  assert.equal(s.phase, 'covered');
  assert.equal(scCellAt(0, 0), -1);
});

test('the strip is one cell per point', () => {
  assert.equal(SC_CELL, 1);
  assert.equal(SC_COLS, SC_FOIL.w);
  assert.equal(SC_ROWS, SC_FOIL.h);
});
