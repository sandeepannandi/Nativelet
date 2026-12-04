import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadFrame, uploadProgress, UP_DURATION, MARK, PILL_W, END_W } from './uploadMath.ts';

const shown = (f) => f.labels.filter(l => l.alpha > 0.5).map(l => l.text);
test('progress follows the percentages read off the reel and is uneven', () => {
  assert.equal(uploadProgress(2.4), 0);
  assert.equal(Math.round(uploadProgress(2.7)), 7);
  assert.equal(Math.round(uploadProgress(3.0)), 15);
  assert.equal(Math.round(uploadProgress(3.3)), 54);
  assert.equal(Math.round(uploadProgress(3.6)), 98);
  assert.equal(uploadProgress(3.7), 100);
  let prev = -1; for (let i = 0; i <= 700; i++) { const p = uploadProgress(i / 100); assert.ok(p >= prev); prev = p; }
});
test('hover flickers on twice before the drop, like the reel', () => {
  assert.ok(uploadFrame(0.3).hover < 0.05);
  assert.ok(uploadFrame(0.9).hover > 0.9);
  assert.ok(uploadFrame(1.25).hover < 0.1);
  assert.ok(uploadFrame(1.7).hover > 0.9);
  assert.deepEqual(shown(uploadFrame(0.3)), ['Drop file to upload']);
  assert.deepEqual(shown(uploadFrame(0.9)), ['Release to upload']);
});
test('stages appear in order', () => {
  assert.deepEqual(shown(uploadFrame(3.0)), ['Q3-report.pdf']);
  assert.equal(uploadFrame(3.7).pct, 100);
  assert.equal(uploadFrame(3.7).pctTone, 'green');
  assert.equal(uploadFrame(3.4).pctTone, 'amber');
  assert.equal(uploadFrame(2.7).pctTone, 'gray');
  assert.equal(uploadFrame(4.2).green, 1);
  assert.equal(uploadFrame(4.9).icon, 'check');
  assert.deepEqual(shown(uploadFrame(5.6)), ['Uploaded']);
  assert.ok(uploadFrame(6.3).bubbles.length > 0);
});
test('the file rides left to right with the percentage and the label follows it', () => {
  const a = uploadFrame(2.7), b = uploadFrame(3.1), c = uploadFrame(3.55);
  assert.ok(a.fileX < b.fileX && b.fileX < c.fileX);
  assert.ok(Math.abs(b.pctX - b.fileX) < 1);
  assert.ok(b.lumpH > 60 && Math.abs(b.lumpX - b.fileX) < 1, 'the goo lump wraps the file');
  assert.equal(uploadFrame(4.2).lumpH, 0);
});
test('the pill keeps its size, then shrinks smoothly and without squashing', () => {
  assert.equal(uploadFrame(0).pillW, PILL_W);
  assert.equal(uploadFrame(4.5).pillW, PILL_W);
  assert.equal(uploadFrame(6).pillW, END_W);
  let prev = PILL_W; for (let t = 5.2; t <= 5.5; t += 0.01) { const w = uploadFrame(t).pillW; assert.ok(w <= prev + 1e-9); prev = w; assert.equal(uploadFrame(t).pillH, 50); }
});
test('the loop is seamless and every number is finite', () => {
  assert.deepEqual(uploadFrame(0), uploadFrame(UP_DURATION));
  for (let i = 0; i < 700; i++) { const f = uploadFrame(i / 100); for (const v of Object.values(f)) if (typeof v === 'number') assert.ok(Number.isFinite(v)); }
});
