// Run: node --test packages/ui/src/components/camera-shutter/shutterMath.test.mjs   (Node 22+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SH_AF_LOCK_T,
  SH_BLADES,
  SH_BLUR_MAX,
  SH_BUTTON,
  SH_CLOSE_T,
  SH_HOLD_T,
  SH_IRIS_OPEN,
  SH_OPEN_T,
  SH_SLOW,
  SH_STRIP,
  SH_SUBJECTS,
  SH_W,
  SH_H,
  shAperturePolygon,
  shBladeEdge,
  shBladePolygon,
  shBlur,
  shCreate,
  shDescribe,
  shHitButton,
  shHitSlow,
  shOpen,
  shPentagon,
  shPolygonArea,
  shPress,
  shScene,
  shSnapping,
  shStep,
  shSubjectAt,
  shTapFocus,
  shToggleSlow,
} from './shutterMath.ts';

const run = (s, seconds, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) shStep(s, dt);
};

const marks = (list) => {
  const out = [];
  for (const m of list) {
    if (m.k === 'text') out.push(m.text);
    else out.push(m.k);
  }
  return out;
};

test('the five blades tile the frame outside the aperture, and the hole closes', () => {
  assert.equal(SH_BLADES, 5);
  const areas = [];
  for (const open of [0, 0.2, 0.5, 0.8]) {
    let sum = 0;
    for (let i = 0; i < SH_BLADES; i += 1) {
      const a = shPolygonArea(shBladePolygon(i, open));
      assert.ok(a > 0, 'a blade vanished while the iris was moving');
      sum += a;
    }
    areas.push(sum);
  }
  // Every blade of a closed iris is the same sheet, turned.
  const closed = [0, 1, 2, 3, 4].map((i) => shPolygonArea(shBladePolygon(i, 0)));
  for (const a of closed) assert.ok(Math.abs(a - closed[0]) / closed[0] < 0.001, 'the five blades are not congruent');
  // The further open the iris, the less of the frame the blades cover.
  for (let i = 1; i < areas.length; i += 1) assert.ok(areas[i] < areas[i - 1], 'the blades do not retract');
  // Wide open, nothing of the picture is covered at all.
  for (let i = 0; i < SH_BLADES; i += 1) assert.equal(shBladePolygon(i, 1).length, 0);
  assert.ok(shBladeEdge(1) >= SH_IRIS_OPEN - 1e-6);
});

test('the aperture is a pentagon that shrinks to nothing', () => {
  const wide = shPolygonArea(shAperturePolygon(1));
  const half = shPolygonArea(shAperturePolygon(0.5));
  const shut = shPolygonArea(shAperturePolygon(0));
  assert.ok(wide > half && half > shut, 'the aperture does not close');
  assert.equal(shut, 0);
  assert.equal(shAperturePolygon(1).length, SH_BLADES * 2);
});

test('defocus is the thin-lens one: zero on the plane of focus, equal at equal dioptre error', () => {
  assert.equal(shBlur(1.35, 1.35), 0);
  // A leaf at 0.82 and a wall at 6.0 can sit the same distance from the plane.
  const near = shBlur(1.35, 0.82);
  const far = shBlur(1.35, 4.5);
  assert.ok(near > 0 && far > 0);
  // A thing at 0.8 m and a thing at 1.333 m are the same dioptre error from 1 m.
  assert.ok(Math.abs(shBlur(1.0, 0.8) - shBlur(1.0, 4 / 3)) < 1e-6, 'equal dioptre error must give equal blur');
  assert.ok(shBlur(1.35, 12) <= SH_BLUR_MAX);
  // Racking focus from the mug to the street softens the mug and sharpens the sky.
  assert.ok(shBlur(1.35, 12) > shBlur(12, 12));
  assert.ok(shBlur(12, 12) === 0);
});

test('autofocus hunts past the target, comes back and locks', () => {
  const s = shCreate();
  const start = s.focus;
  shTapFocus(s, 60, 400); // the plant, at 0.82 m
  assert.equal(s.target, 0.82);
  assert.equal(s.af.phase, 'hunting');
  let overshoot = false;
  let lockedAt = -1;
  for (let t = 0; t < 1; t += 1 / 60) {
    shStep(s, 1 / 60);
    if (s.focus < 0.82 - 1e-3) overshoot = true;
    if (s.af.phase === 'locked' && lockedAt < 0) lockedAt = t;
  }
  assert.ok(overshoot, 'a real focus hunt goes past the target');
  assert.ok(lockedAt > 0 && lockedAt <= SH_AF_LOCK_T + 1 / 60, 'the lock should come when the hunt ends');
  assert.equal(s.af.phase, 'locked');
  assert.equal(s.focus, 0.82);
  assert.equal(s.locks, 1);
  assert.notEqual(s.focus, start);
});

test('reduce motion locks at once, without the hunt', () => {
  const s = shCreate();
  shTapFocus(s, 60, 400, true);
  assert.equal(s.af.phase, 'locked');
  assert.equal(s.focus, 0.82);
  assert.equal(s.locks, 1);
});

test('the blades close, hold for a frame, open, and take exactly one frame', () => {
  const s = shCreate();
  assert.ok(shPress(s));
  assert.equal(s.shutter.phase, 'closing');
  assert.ok(shSnapping(s));
  let closes = 0;
  let opens = 0;
  let prev = s.shutter.phase;
  for (let t = 0; t < 0.3; t += 1 / 60) {
    shStep(s, 1 / 60);
    if (s.shutter.phase === 'closed' && prev !== 'closed') closes += 1;
    if (s.shutter.phase === 'opening' && prev !== 'opening') opens += 1;
    prev = s.shutter.phase;
  }
  assert.equal(closes, 1);
  assert.equal(opens, 1);
  assert.equal(s.shutter.phase, 'open');
  assert.equal(s.count, 1);
  assert.equal(s.shots.length, 1);
  assert.ok(SH_CLOSE_T + SH_HOLD_T + SH_OPEN_T < 0.2, 'a leaf shutter is quicker than a fifth of a second');
  // Pressing again while the blades are moving is ignored.
  shPress(s);
  assert.equal(shPress(s), false);
  assert.equal(s.count, 1);
});

test('a frame records the plane of focus it was taken with', () => {
  const s = shCreate();
  shTapFocus(s, 60, 400, true); // the plant
  shPress(s);
  run(s, 0.1);
  assert.equal(s.shots[0].focus, 0.82);
  shTapFocus(s, 300, 60, true); // the sky
  shPress(s);
  run(s, 0.1);
  assert.equal(s.shots[0].focus, 12);
  assert.equal(s.shots[1].focus, 0.82);
  assert.equal(s.count, 2);
});

test('the strip keeps the newest frames and drops the rest', () => {
  const s = shCreate();
  for (let i = 0; i < 6; i += 1) {
    shPress(s);
    run(s, 0.2);
  }
  assert.equal(s.count, 6);
  assert.equal(s.shots.length, SH_STRIP);
  assert.deepEqual(s.shots.map((x) => x.id), [6, 5, 4]);
});

test('slow motion stretches the snap and nothing else', () => {
  const fast = shCreate();
  const slow = shCreate();
  shToggleSlow(slow);
  assert.equal(slow.slow, true);
  shPress(fast);
  shPress(slow);
  run(fast, SH_CLOSE_T * 0.5, 1 / 240);
  run(slow, SH_CLOSE_T * 0.5, 1 / 240);
  assert.equal(fast.shutter.phase, 'closing');
  assert.equal(slow.shutter.phase, 'closing');
  run(fast, SH_CLOSE_T, 1 / 240);
  assert.equal(fast.count, 1, 'normal speed has taken the frame');
  assert.equal(slow.count, 0, 'slow motion has not');
  run(slow, SH_CLOSE_T * SH_SLOW, 1 / 240);
  assert.equal(slow.count, 1);
});

test('a tap goes to the nearest thing under it', () => {
  assert.equal(shSubjectAt(40, 400).id, 'plant');
  assert.equal(shSubjectAt(130, 280).id, 'mug');
  assert.equal(shSubjectAt(300, 350).id, 'sill');
  assert.equal(shSubjectAt(300, 60).id, 'sky');
  assert.equal(SH_SUBJECTS.length, 4);
  // Nearest first, so the boxes are ordered by distance.
  for (let i = 1; i < SH_SUBJECTS.length; i += 1) assert.ok(SH_SUBJECTS[i].depth > SH_SUBJECTS[i - 1].depth);
});

test('the shutter button and the clock are where the drawing says they are', () => {
  assert.ok(shHitButton(SH_BUTTON.x, SH_BUTTON.y));
  assert.ok(!shHitButton(SH_BUTTON.x, SH_BUTTON.y - SH_BUTTON.r - 14));
  assert.ok(shHitSlow(SH_W - 34, SH_H - 44));
  assert.ok(!shHitSlow(SH_BUTTON.x, SH_BUTTON.y));
});

test('the scene draws every subject with the blur its distance earns', () => {
  const s = shCreate(); // focused on the mug
  const list = shScene(s);
  assert.ok(list.length > 40, 'the scene is not that sparse');
  const sky = list.find((m) => m.k === 'rect' && m.y === 0 && m.w === SH_W);
  assert.ok(sky && sky.blur > 10, 'the window should be well out of focus');
  const mug = list.find((m) => m.k === 'path' && typeof m.d === 'string' && m.d.startsWith('M97 264'));
  assert.ok(mug && (mug.blur ?? 0) === 0, 'the mug is the plane of focus');
  // Racking to the street turns the frame around: the mug goes soft.
  const far = shCreate();
  shTapFocus(far, 300, 60, true);
  const farMug = shScene(far).find((m) => m.k === 'path' && typeof m.d === 'string' && m.d.startsWith('M97 264'));
  assert.ok((farMug.blur ?? 0) > 8);
});

test('the iris is drawn only while the blades are moving', () => {
  const s = shCreate();
  const open = shScene(s).filter((m) => m.k === 'poly');
  assert.ok(open.length > 0, 'the bokeh is made of polygons too');
  shPress(s);
  run(s, 0.03);
  const moving = shScene(s).filter((m) => m.k === 'poly').length;
  assert.ok(moving > open.length, 'the blades should be on the frame while they close');
  assert.ok(shOpen(s) < 1);
  run(s, 0.3);
  assert.equal(shOpen(s), 1);
});

test('the counter and the strip are chrome, and they stay sharp', () => {
  const s = shCreate();
  shPress(s);
  run(s, 0.1);
  shTapFocus(s, 300, 60, true);
  const list = shScene(s);
  const texts = marks(list).filter((k) => typeof k === 'string' && /^\d+$/.test(k));
  assert.deepEqual(texts, ['1']);
  const thumbs = list.filter((m) => m.k === 'rect' && m.r === 5);
  assert.ok(thumbs.length >= 1, 'the frame that was taken should be in the strip');
  for (const t of thumbs) assert.equal(t.blur ?? 0, 0, 'the strip is not behind the lens');
});

test('the same state draws the same frame', () => {
  const a = shCreate();
  const b = shCreate();
  shTapFocus(a, 100, 360);
  shTapFocus(b, 100, 360);
  run(a, 0.4);
  run(b, 0.4);
  assert.deepEqual(shScene(a), shScene(b));
});

test('the pentagon a highlight is drawn with is the aperture shape', () => {
  const p = shPentagon(10, 10, 5, 0);
  assert.equal(p.length, SH_BLADES * 2);
  const area = shPolygonArea(p);
  const regular = (5 / 2) * 5 * 5 * Math.sin((2 * Math.PI) / 5) / Math.pow(Math.cos(Math.PI / 5), 2);
  assert.ok(area > regular * 0.99 && area < regular * 1.01, 'the bokeh is a regular pentagon of the given inradius');
});

test('the description names the focus, the count and slow motion', () => {
  const s = shCreate();
  assert.match(shDescribe(s), /ready/);
  shTapFocus(s, 60, 400, true);
  shPress(s);
  run(s, 0.1);
  shToggleSlow(s);
  const said = shDescribe(s);
  assert.match(said, /focused on the plant/);
  assert.match(said, /1 frame taken/);
  assert.match(said, /slow motion on/);
});
