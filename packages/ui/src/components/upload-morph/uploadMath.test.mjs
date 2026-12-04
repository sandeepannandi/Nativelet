import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadFrame, uploadProgress, UP_DURATION, MARK } from './uploadMath.ts';

test('progress is monotone, uneven, and ends at 100', () => {
  let prev = -1, steps = [];
  for (let i = 0; i <= 200; i++) { const p = uploadProgress(i / 200); assert.ok(p >= prev); steps.push(p - prev); prev = p; }
  assert.equal(uploadProgress(1), 100); assert.equal(uploadProgress(0), 0);
  assert.ok(Math.max(...steps.slice(1)) > 3 * Math.min(...steps.slice(1).filter(s => s > 0)), 'uneven pace');
});
test('stages appear in the order of the reel', () => {
  assert.equal(uploadFrame(0.3).label, 'Drop file to upload');
  assert.equal(uploadFrame(1.4).label, 'Release to upload');
  assert.ok(uploadFrame(1.4).dashed > 0.9);
  assert.equal(uploadFrame(3).label, 'Q3-report.pdf');
  assert.ok(uploadFrame(3).pct > 0 && uploadFrame(3).pct < 100);
  assert.equal(uploadFrame(MARK.wipe + 0.1).pct, 100);
  assert.ok(uploadFrame(MARK.wipe + 0.6).green === 1);
  assert.equal(uploadFrame(MARK.check + 0.2).icon, 'check');
  assert.equal(uploadFrame(MARK.shrink + 0.9).label, 'Uploaded');
  assert.ok(uploadFrame(MARK.bubbles + 0.5).bubbles.length > 0);
});
test('the file rides left to right with progress', () => {
  assert.ok(uploadFrame(2.6).fileX < uploadFrame(3.4).fileX && uploadFrame(3.4).fileX < uploadFrame(3.95).fileX);
});
test('the pill ends smaller than it starts and the loop is seamless', () => {
  assert.ok(uploadFrame(MARK.shrink + 0.9).pillW < uploadFrame(0).pillW);
  const a = uploadFrame(0), b = uploadFrame(UP_DURATION);
  assert.deepEqual(a, b);
  const e = uploadFrame(UP_DURATION - 0.01);
  assert.ok(e.pillW < 130 && uploadFrame(0).pillW > 200, 'jump at loop is hidden by the replay fade');
});
test('every number is finite across the timeline', () => {
  for (let i = 0; i < 700; i++) { const f = uploadFrame(i / 100); for (const v of Object.values(f)) if (typeof v === 'number') assert.ok(Number.isFinite(v)); }
});
