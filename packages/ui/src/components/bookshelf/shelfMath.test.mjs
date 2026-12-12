import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bsInit,
  bsStep,
  bsSettle,
  bsClearZ,
  bsClearance,
  bsCoverTorque,
  bsFallTorque,
  bsScene,
  bsProject,
  bsSlots,
  BS_BOOKS,
  BS_PULLED,
  BS_W,
  BS_H,
  PULL_MAX,
  PHI_MAX,
  GAMMA_OPEN,
} from './shelfMath.ts';

const DEG = Math.PI / 180;
const near = (a, b, tol) => Math.abs(a - b) <= tol;

test('a shelf at rest is shut: nothing pulled, nothing fallen, row closed', () => {
  const s = bsInit();
  assert.equal(s.z, 0);
  assert.equal(s.gamma, 0);
  assert.equal(s.phi, 0);
  for (const o of s.off) assert.equal(o, 0);
});

test('the pull follows the finger and settles without overshoot', () => {
  const s = bsInit();
  let peak = 0;
  const h = 1 / 240;
  for (let i = 0; i < 240 * 3; i += 1) {
    bsStep(s, { pull: 1, release: true }, h);
    peak = Math.max(peak, s.z);
  }
  assert.ok(near(s.z, PULL_MAX, PULL_MAX * 0.02), `settled at ${s.z.toFixed(1)}, wanted ${PULL_MAX}`);
  assert.ok(peak < PULL_MAX * 1.03, `overshot to ${peak.toFixed(1)}`);
});

test('a book still in the row cannot fall over', () => {
  const s = bsInit();
  const clear = bsClearZ(s.books[s.pulled]);
  bsSettle(s, { pull: 0.2, release: true }, 4);
  assert.ok(s.z < clear, `book should still be in the row, z=${s.z.toFixed(1)}`);
  assert.equal(s.gamma, 0, 'an upright book held in the row must not tip');
  assert.equal(s.phi, 0);
});

test('clear of the row, the book falls over under its own weight', () => {
  const s = bsInit();
  bsSettle(s, { pull: 1, release: true }, 6);
  assert.ok(s.gamma > 85 * DEG, `book should have fallen, gamma=${(s.gamma / DEG).toFixed(1)} deg`);
  assert.ok(s.gamma <= Math.PI / 2 + 1e-9, 'the shelf stops the fall at flat');
});

test('the hinge is vertical while the book stands, so gravity cannot open the cover', () => {
  // The physical claim, stated directly: zero torque about a vertical hinge.
  assert.equal(bsCoverTorque(0, 0.4), 0);
  assert.equal(bsCoverTorque(GAMMA_OPEN * 0.5, 1.0), 0);
  assert.ok(bsCoverTorque(60 * DEG, 0) > 0, 'once the book has fallen the cover must have weight');
  // And the fall itself is a pendulum: no torque standing, most torque sideways.
  assert.equal(bsFallTorque(0), 0);
  assert.ok(bsFallTorque(90 * DEG) > bsFallTorque(20 * DEG));
});

test('the cover only starts to move once the hinge has tilted off vertical', () => {
  // The causal claim, measured on the solver rather than asserted in prose: the
  // cover is still shut when the fall begins, and only moves after the book has
  // gone past the angle at which the hinge stops being vertical.
  const s = bsInit();
  const h = 1 / 240;
  let gammaAtFirstMove = null;
  for (let i = 0; i < 240 * 6; i += 1) {
    bsStep(s, { pull: 1, release: true }, h);
    if (gammaAtFirstMove === null && s.phi > 1e-4) gammaAtFirstMove = s.gamma;
  }
  assert.ok(gammaAtFirstMove !== null, 'the cover should open at some point in the fall');
  assert.ok(gammaAtFirstMove >= GAMMA_OPEN - 1e-6, `cover moved at gamma=${(gammaAtFirstMove / DEG).toFixed(2)} deg, before the hinge tilted`);
  assert.ok(gammaAtFirstMove < 30 * DEG, 'but it should not wait until the book is flat');
});

test('after the fall the cover swings open and stops at the joint', () => {
  const s = bsInit();
  bsSettle(s, { pull: 1, release: true }, 8);
  assert.ok(s.phi > 80 * DEG, `cover should be open, phi=${(s.phi / DEG).toFixed(1)} deg`);
  assert.ok(s.phi <= PHI_MAX + 1e-9, 'the hinge must stop the cover');
});

test('the neighbours close the gap the pulled book leaves, in proportion to its depth', () => {
  const s = bsInit();
  const w = s.books[s.pulled].w;
  // Part way out: some of the gap closes, not all of it.
  const part = bsInit();
  bsSettle(part, { pull: 0.12, release: false }, 3);
  const clearPart = bsClearance(part);
  assert.ok(clearPart > 0.05 && clearPart < 0.95, `partial pull should free part of the gap, clearance=${clearPart.toFixed(2)}`);
  assert.ok(Math.abs(part.off[BS_PULLED - 1]) < w / 2 - 1, 'the gap cannot be fully closed while the book is still in the row');

  bsSettle(s, { pull: 1, release: true }, 6);
  const left = s.off[BS_PULLED - 1];
  const right = s.off[BS_PULLED + 1];
  assert.ok(near(left, w / 2, w * 0.12), `left neighbour should take half the gap, got ${left.toFixed(1)} of ${(w / 2).toFixed(1)}`);
  assert.ok(near(right, -w / 2, w * 0.12), `right neighbour should take half the gap, got ${right.toFixed(1)}`);
  // Books further along are not dragged along with it.
  assert.ok(Math.abs(s.off[0]) < w * 0.06, 'a book two places away should barely move');
});

test('putting the book back closes the row and stands it up again', () => {
  const s = bsInit();
  bsSettle(s, { pull: 1, release: true }, 6);
  bsSettle(s, { pull: 0, release: false }, 6);
  assert.ok(s.z < 2, `book should be home, z=${s.z.toFixed(2)}`);
  assert.ok(s.gamma < 1 * DEG, `book should be standing again, gamma=${(s.gamma / DEG).toFixed(2)}`);
  assert.ok(s.phi < 0.01, 'the cover should be shut');
  for (const o of s.off) assert.ok(Math.abs(o) < 0.5, `row should be closed, offset ${o.toFixed(2)}`);
});

test('the same drag twice gives the same shelf', () => {
  const run = () => {
    const s = bsInit();
    bsSettle(s, { pull: 1, release: true }, 2.5);
    return [s.z, s.gamma, s.phi, ...s.off];
  };
  const a = run();
  const b = run();
  for (let i = 0; i < a.length; i += 1) assert.equal(a[i], b[i]);
});

test('the scene stays on the card and carries the title', () => {
  const s = bsInit();
  bsSettle(s, { pull: 1, release: true }, 6);
  const marks = bsScene(s);
  assert.ok(marks.length > 60, `expected a full scene, got ${marks.length} marks`);
  let text = '';
  for (const m of marks) {
    if (m.k === 'poly') {
      for (const p of m.pts) {
        assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), 'no NaN in the geometry');
        assert.ok(p.x > -4 && p.x < BS_W + 4, `x off the card: ${p.x.toFixed(1)}`);
        assert.ok(p.y > -4 && p.y < BS_H + 4, `y off the card: ${p.y.toFixed(1)}`);
      }
    }
    if (m.k === 'text') text += `${m.text} `;
  }
  assert.ok(text.includes(BS_BOOKS[BS_PULLED].title), 'the pulled book should show its title');
  assert.ok(text.includes(BS_BOOKS[0].title), 'the rest of the row should still be lettered');
});

test('the row is laid out in order with no overlap', () => {
  const slots = bsSlots();
  for (let i = 1; i < slots.length; i += 1) {
    assert.ok(slots[i].x0 >= slots[i - 1].x1, 'slots must not overlap');
  }
  const width = slots[slots.length - 1].x1 - slots[0].x0;
  assert.ok(width < 300, `the row should fit the card, got ${width.toFixed(1)}`);
});

test('the projection puts the shelf on the card and shrinks what is further away', () => {
  const nearPt = bsProject({ x: 0, y: 0, z: 0 });
  const farPt = bsProject({ x: 0, y: 0, z: -40 });
  assert.ok(nearPt.y > 300 && nearPt.y < 360, `shelf line at ${nearPt.y.toFixed(1)}`);
  assert.ok(Math.abs(farPt.y - nearPt.y) > 4, 'the far edge of the shelf should sit higher');
  const a = bsProject({ x: 40, y: 100, z: 0 });
  const b = bsProject({ x: 40, y: 100, z: 100 });
  assert.ok(b.x - 160 > a.x - 160, 'a book pulled toward the viewer is wider');
});
