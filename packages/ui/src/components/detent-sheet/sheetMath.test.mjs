import test from 'node:test';
import assert from 'node:assert/strict';
import { createDs, stepDs, takeEvents, dsScene, dsTouch, dsMove, dsRelease, dsSnapTo, dsSetOptions, dsState, DETENTS, FULL_Y, HALF_Y, COLLAPSED_Y, DS_W, DS_H, SHEET_DEFAULTS } from './sheetMath.ts';

const run = (s, sec, dt = 1 / 60) => { const ev = []; for (let t = 0; t < sec; t += dt) { stepDs(s, dt); ev.push(...takeEvents(s)); } return ev; };
const settle = (s) => { const ev = []; for (let i = 0; i < 600 && !s.settled; i++) { stepDs(s, 1 / 60); ev.push(...takeEvents(s)); } return ev; };

test('the sheet rests at collapsed on creation and stays finite', () => {
  const s = createDs();
  assert.equal(s.y, COLLAPSED_Y);
  assert.equal(dsState(s).detent, 'collapsed');
  run(s, 3);
  assert.ok(Number.isFinite(s.y + s.v));
  assert.equal(s.y, COLLAPSED_Y, 'it does not drift from its stop');
});

test('a gentle drag past the midpoint snaps to half', () => {
  const s = createDs();
  assert.equal(dsTouch(s, DS_W / 2, COLLAPSED_Y + 20), 'grab');
  for (let y = COLLAPSED_Y + 20; y > 280; y -= 12) { dsMove(s, y); stepDs(s, 1 / 60); } // slow drag, no fling speed
  s.fingerV = 0; // a gentle let-go
  dsRelease(s);
  const ev = settle(s);
  assert.equal(dsState(s).detent, 'half');
  assert.equal(s.y, HALF_Y);
  assert.ok(ev.includes('snap') && ev.includes('snap:half'), 'the landing is announced');
});

test('a short drag that stays near collapsed falls back to collapsed', () => {
  const s = createDs();
  dsTouch(s, DS_W / 2, COLLAPSED_Y + 20);
  for (let y = COLLAPSED_Y + 20; y > 330; y -= 8) { dsMove(s, y); stepDs(s, 1 / 60); }
  s.fingerV = 0;
  dsRelease(s);
  settle(s);
  assert.equal(dsState(s).detent, 'collapsed');
});

test('a hard fling up from collapsed sails past half and lands at full', () => {
  const s = createDs();
  dsTouch(s, DS_W / 2, COLLAPSED_Y + 20);
  for (let i = 0; i < 4; i++) { dsMove(s, COLLAPSED_Y + 20 - (i + 1) * 26); stepDs(s, 1 / 60); } // fast: about -1500 px/s
  dsRelease(s);
  const ev = settle(s);
  assert.equal(dsState(s).detent, 'full');
  assert.equal(s.y, FULL_Y);
  assert.ok(ev.includes('snap:full'));
});

test('a hard fling down from full sails past half and lands at collapsed', () => {
  const s = createDs();
  dsSnapTo(s, 'full');
  settle(s);
  dsTouch(s, DS_W / 2, FULL_Y + 30);
  for (let i = 0; i < 4; i++) { dsMove(s, FULL_Y + 30 + (i + 1) * 26); stepDs(s, 1 / 60); }
  dsRelease(s);
  settle(s);
  assert.equal(dsState(s).detent, 'collapsed');
});

test('dragging past the ends rubber-bands instead of leaving the frame', () => {
  const s = createDs();
  assert.equal(dsTouch(s, DS_W / 2, 400), 'grab'); // grab inside the visible sheet
  dsMove(s, -300); // far above full
  assert.ok(s.y <= FULL_Y, 'the sheet can stretch past full only by rubber banding');
  assert.ok(s.y > FULL_Y - 40, 'resistance keeps the overshoot small');
  dsRelease(s);
  settle(s);
  assert.equal(s.y, FULL_Y, 'and it still settles exactly at full');
  dsTouch(s, DS_W / 2, FULL_Y + 10);
  dsMove(s, DS_H + 200); // far below collapsed
  assert.ok(s.y < COLLAPSED_Y + 30);
  dsRelease(s);
  settle(s);
  assert.equal(s.y, COLLAPSED_Y);
});

test('dsSnapTo moves the sheet to a named stop and announces it once', () => {
  const s = createDs();
  dsSnapTo(s, 'full');
  const ev = settle(s);
  assert.equal(dsState(s).detent, 'full');
  assert.equal(ev.filter(e => e === 'snap').length, 1, 'one snap event per landing');
  run(s, 2);
  assert.deepEqual(takeEvents(s), [], 'no repeated events while resting');
});

test('options clamp and apply, the scene draws marks in every state, pressing outside misses', () => {
  const s = createDs(0, { springiness: 99 });
  assert.equal(s.o.springiness, 1.8);
  dsSetOptions(s, { springiness: -4 });
  assert.equal(s.o.springiness, 0.6);
  assert.equal(dsTouch(s, DS_W / 2, 20), 'miss', 'above the sheet there is nothing to grab');
  for (const name of ['collapsed', 'half', 'full']) {
    dsSnapTo(s, name);
    settle(s);
    const scene = dsScene(s);
    assert.ok(scene.marks.length > 10);
    assert.ok(scene.clips.length === 1);
    for (const m of scene.marks) assert.ok(m.path || m.rect || m.circ, 'every mark draws something');
  }
  assert.deepEqual(DETENTS.map(d => d.name), ['full', 'half', 'collapsed']);
  assert.ok(SHEET_DEFAULTS.sheet.length > 0);
});
