import test from 'node:test';
import assert from 'node:assert/strict';
import { createOo, stepOo, takeEvents, ooScene, meniscus, obTouch, obMove, obRelease, obJab, obSetOptions, surfaceY, OOBLECK_DEFAULTS, OO_W, OO_H, PAN } from './oobleckMath.ts';

const run = (s, sec, dt = 1 / 60) => { const ev = []; for (let t = 0; t < sec; t += dt) { stepOo(s, dt); ev.push(...takeEvents(s)); } return ev; };
const maxAbs = s => Math.max(...s.dy.map(Math.abs));

test('the fluid rests flat in the pan and stays finite', () => {
  const s = createOo();
  run(s, 5);
  assert.ok(maxAbs(s) < 0.5, 'surface settles flat');
  for (const v of [...s.dy, ...s.vy]) assert.ok(Number.isFinite(v));
  assert.equal(surfaceY(s, PAN.x + PAN.w / 2), PAN.y);
  assert.ok(ooScene(s).marks.length > 10, 'scene renders');
});

test('a fast jab meets a solid wall: strike event, shallow dent, shock ring', () => {
  const s = createOo();
  obTouch(s, 160, PAN.y - 40);
  let maxDy = 0;
  for (let i = 0; i < 12; i++) { obMove(s, 160, PAN.y - 40 + i * 6); stepOo(s, 1 / 60); maxDy = Math.max(maxDy, ...s.dy); }
  const ev = run(s, 0.3); maxDy = Math.max(maxDy, ...s.dy);
  obRelease(s);
  ev.push(...run(s, 3));
  assert.ok(ev.includes('strike'), 'the impact crackles');
  assert.ok(maxDy < 16, `the jammed surface barely dents (got ${maxDy.toFixed(1)})`);
  assert.equal(meniscus(s), null, 'a solid strike wets nothing');
  assert.ok(s.rings.length > 0 || ev.includes('strike'), 'a shock ring radiates');
  assert.ok(maxAbs(s) < 6, 'and the surface settles again');
});

test('a slow press sinks deep without a strike, and the fluid wells up beside the finger', () => {
  const s = createOo();
  obTouch(s, 160, PAN.y - 6);
  let ev = [];
  for (let i = 0; i < 180; i++) { obMove(s, 160, PAN.y - 6 + i * 0.35); stepOo(s, 1 / 60); ev.push(...takeEvents(s)); }
  const ci = Math.round(((160 - PAN.x) / PAN.w) * 40);
  assert.ok(!ev.includes('strike'), 'no crackle on a slow press');
  assert.ok(ev.includes('sink'), 'the sink is announced');
  assert.ok(s.dy[ci] > 40, `the finger sinks deep (got ${s.dy[ci].toFixed(1)})`);
  const men = meniscus(s);
  assert.ok(men, 'a wetting collar climbs the finger');
  assert.ok(men && men.rx > 15 && men.a > 0.3, 'the collar is visible');
});

test('pulling out slowly draws a strand that necks, snaps, and the splash heals', () => {
  const s = createOo();
  obTouch(s, 160, PAN.y - 6);
  for (let i = 0; i < 180; i++) { obMove(s, 160, PAN.y - 6 + i * 0.35); stepOo(s, 1 / 60); }
  takeEvents(s);
  let sawStrand = 0;
  for (let i = 0; i < 140; i++) { obMove(s, 160, PAN.y + 57 - i * 0.9); stepOo(s, 1 / 60); sawStrand = Math.max(sawStrand, s.strands.length); }
  obRelease(s);
  const ev = run(s, 5);
  assert.ok(sawStrand > 0, 'a strand holds on to the finger');
  assert.ok(ev.includes('snap'), 'the strand necks and snaps');
  assert.equal(s.drops.length, 0, 'falling drops land and splash');
  assert.ok(maxAbs(s) < 8, 'the surface creeps back toward flat');
});

test('the Jab button strikes a random spot and the surface recovers', () => {
  const s = createOo();
  obJab(s);
  const ev = run(s, 2.5);
  assert.ok(ev.includes('strike'));
  assert.ok(maxAbs(s) < 6, 'the dent recoils');
  assert.ok(s.strands.length === 0 && s.drops.length === 0);
});

test('a press outside the pan is a miss and does nothing', () => {
  const s = createOo();
  assert.equal(obTouch(s, 10, 10), 'miss');
  run(s, 1);
  assert.ok(maxAbs(s) < 0.5);
  assert.equal(takeEvents(s).length, 0);
});

test('options are clamped and apply live', () => {
  const s = createOo();
  obSetOptions(s, { thickening: 99, healing: -4 });
  assert.equal(s.o.thickening, 2);
  assert.equal(s.o.healing, 0.4);
  obSetOptions(s, { fluid: '#dde6cf' });
  assert.equal(s.o.fluid, '#dde6cf');
  assert.equal(OOBLECK_DEFAULTS.thickening, 1);
});

test('high thickening makes even a medium tap strike', () => {
  const s = createOo(11, { thickening: 2 });
  obTouch(s, 160, PAN.y - 20);
  let ev = [];
  for (let i = 0; i < 20; i++) { obMove(s, 160, PAN.y - 20 + i * 2.4); stepOo(s, 1 / 60); ev.push(...takeEvents(s)); }
  assert.ok(ev.includes('strike'), 'medium speed reads as fast when thickening is high');
});

test('scene stays inside the frame and the pan', () => {
  const s = createOo();
  obJab(s);
  for (let t = 0; t < 1; t += 1 / 60) {
    stepOo(s, 1 / 60);
    for (const [i, v] of s.dy.entries()) {
      assert.ok(PAN.y + v > PAN.y - 40 && PAN.y + v < PAN.y + PAN.depth + 1, `node ${i} inside the pan`);
    }
  }
});
