import test from 'node:test';
import assert from 'node:assert/strict';
import { createJp, stepJp, takeEvents, jpScene, jpTouch, jpMove, jpRelease, jpWobble, jpSetOptions, bodyArea, JELLY_DEFAULTS, JP_W, JP_H, PLATE_Y } from './jellyMath.ts';

const run = (s, sec, dt = 1 / 60) => { const ev = []; for (let t = 0; t < sec; t += dt) { stepJp(s, dt); ev.push(...takeEvents(s)); } return ev; };
const spread = s => Math.max(...s.pts.map(p => Math.hypot(p.x - p.rx, p.y - p.ry)));

test('the jelly sits on the plate at rest and stays finite', () => {
  const s = createJp();
  run(s, 6);
  for (const p of s.pts) {
    assert.ok(Number.isFinite(p.x + p.y + p.vx + p.vy));
    assert.ok(p.y <= PLATE_Y + 0.01, 'no point sinks through the plate');
    assert.ok(p.x > 0 && p.x < JP_W && p.y > 0 && p.y < JP_H);
  }
  assert.ok(spread(s) < 40, 'rest shape roughly holds under gravity');
});

test('a poke dents the jelly, emits squish, and the wobble settles back', () => {
  const s = createJp();
  const top = s.pts[4]; // a point on the top edge
  assert.equal(jpTouch(s, top.x, top.y + 4), 'poke');
  const ev = takeEvents(s);
  assert.ok(ev.includes('squish'));
  let maxD = 0;
  for (let t = 0; t < 1.5; t += 1 / 60) { stepJp(s, 1 / 60); maxD = Math.max(maxD, Math.hypot(top.x - top.rx, top.y - top.ry)); }
  assert.ok(maxD > 2, 'the poke visibly displaces the surface');
  run(s, 6);
  assert.ok(spread(s) < 12, 'the wobble dies out and the cube reforms');
});

test('the wobble propagates through the body', () => {
  const s = createJp();
  const left = s.pts[0], right = s.pts[9]; // opposite top corners
  jpTouch(s, left.x, left.y + 4);
  let moved = 0;
  for (let t = 0; t < 1.2; t += 1 / 60) { stepJp(s, 1 / 60); moved = Math.max(moved, Math.hypot(right.x - right.rx, right.y - right.ry)); }
  assert.ok(moved > 0.5, 'a poke on one corner reaches the far corner');
});

test('dragging pulls the grabbed point toward the finger and releasing flings it', () => {
  const s = createJp();
  const top = s.pts[4];
  jpTouch(s, top.x, top.y);
  for (let t = 0; t < 0.6; t += 1 / 60) { jpMove(s, top.x + 60, top.y - 30); stepJp(s, 1 / 60); }
  assert.ok(top.x > top.rx + 20, 'the grabbed point follows the drag');
  const vx0 = top.vx;
  jpRelease(s);
  assert.equal(s.grab, -1);
  run(s, 5);
  assert.ok(spread(s) < 12, 'it settles after the fling');
  assert.ok(Number.isFinite(vx0));
});

test('a miss does not grab, and wobble shakes the cube without breaking it', () => {
  const s = createJp();
  assert.equal(jpTouch(s, 20, 60), 'miss');
  jpWobble(s);
  const ev = run(s, 4);
  assert.ok(!JSON.stringify(jpScene(s)).includes('NaN'));
  assert.ok(spread(s) < 40);
});

test('the scene is finite and well formed', () => {
  const s = createJp(); run(s, 3);
  const sc = jpScene(s);
  assert.ok(sc.marks.length > 10);
  assert.ok(sc.marks.some(m => m.path && m.path.startsWith('M') && m.path.endsWith('Z')), 'body path closes');
  assert.ok(!JSON.stringify(sc).includes('NaN'));
});

test('options clamp, apply live and change the behaviour', () => {
  const s = createJp(7, { firmness: 99, bounciness: -3, size: 'x' });
  assert.equal(s.o.firmness, 2); assert.equal(s.o.bounciness, 0.4); assert.equal(s.o.size, 1);
  jpSetOptions(s, { size: 0.8 });
  const w = Math.max(...s.pts.map(p => p.rx)) - Math.min(...s.pts.map(p => p.rx));
  assert.ok(Math.abs(w - 152 * 0.8) < 1, 'the rest shape resizes live');
  const firm = createJp(7, { firmness: 2 }), soft = createJp(7, { firmness: 0.5 });
  jpTouch(firm, firm.pts[4].x, firm.pts[4].y + 4); jpTouch(soft, soft.pts[4].x, soft.pts[4].y + 4);
  run(firm, 3); run(soft, 3);
  assert.ok(spread(firm) < spread(soft), 'firm jelly holds its shape better');
  assert.ok(JELLY_DEFAULTS.jelly.startsWith('#'));
  for (const m of jpScene(createJp(7, { jelly: 'bad', specks: false })).marks) assert.ok(m);
});

test('the body conserves volume: a hard dent bulges instead of shrinking it', () => {
  const s = createJp();
  run(s, 3);
  const A0 = bodyArea(s);
  const top = s.pts[4]; // middle of the top edge
  jpTouch(s, top.x, top.y);
  let minA = A0;
  for (let t = 0; t < 0.35; t += 1 / 60) { jpMove(s, top.x, top.y + 42); stepJp(s, 1 / 60); minA = Math.min(minA, bodyArea(s)); }
  jpRelease(s);
  for (let t = 0; t < 1; t += 1 / 60) { stepJp(s, 1 / 60); minA = Math.min(minA, bodyArea(s)); }
  assert.ok(minA / A0 > 0.6, `volume holds under a hard dent (min ${(minA / A0).toFixed(2)} of rest)`);
  run(s, 8);
  assert.ok(Math.abs(bodyArea(s) - A0) / A0 < 0.05, 'the rest volume is recovered');
});

test('a poke travels through the body as a wave, not an instant whole-body wobble', () => {
  const s = createJp();
  run(s, 3);
  const left = s.pts[3 * 10], right = s.pts[3 * 10 + 9]; // same row, opposite edges
  const r0 = { x: right.x, y: right.y }; // where the far side sits at poke time (it sags at rest)
  jpTouch(s, left.x - 4, left.y);
  for (let i = 0; i < 3; i++) stepJp(s, 1 / 120);
  const early = Math.hypot(right.x - r0.x, right.y - r0.y);
  assert.ok(early < 0.6, `the far side is still at rest right after the poke (${early.toFixed(3)})`);
  let late = 0;
  for (let t = 0; t < 0.6; t += 1 / 60) { stepJp(s, 1 / 60); late = Math.max(late, Math.hypot(right.x - r0.x, right.y - r0.y)); }
  assert.ok(late > 0.6, 'the wave reaches the far side later');
});

test('the rim is lit edge by edge from the light, and the highlight sits on the litest point', () => {
  const s = createJp();
  const scene = jpScene(s);
  const segs = scene.marks.filter(m => m.stroke && m.cap === 'round' && m.path);
  assert.ok(segs.length >= 20, 'the rim is drawn as lit segments');
  const alphas = segs.map(m => m.alpha ?? 1);
  assert.ok(Math.max(...alphas) - Math.min(...alphas) > 0.2, 'brightness varies with the surface normal');
  assert.ok(scene.marks.some(m => m.circ && m.circ[2] === 7.5), 'the specular highlight is drawn');
});

test('a poke raises an expanding ripple ring, and the plate shows a caustic', () => {
  const s = createJp();
  run(s, 1);
  const top = s.pts[4];
  jpTouch(s, top.x, top.y);
  const scene = jpScene(s);
  const ring = scene.marks.find(m => m.circ && m.stroke && m.cap === 'round');
  assert.ok(ring, 'a ripple ring is drawn after a poke');
  assert.ok((ring.alpha ?? 1) > 0.2, 'the ring starts bright');
  run(s, 1);
  assert.ok(!jpScene(s).marks.some(m => m.circ && m.stroke && m.cap === 'round'), 'the ring fades away');
  const s2 = createJp();
  assert.ok(jpScene(s2).clips.length === 1, 'the body clips its inner shading layers');
});
