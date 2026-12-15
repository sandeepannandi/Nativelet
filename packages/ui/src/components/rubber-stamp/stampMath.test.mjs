import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RS_FACE,
  RS_H,
  RS_PAD,
  RS_SURFACE,
  RS_W,
  RS_HOVER,
  rsBody,
  rsCreate,
  rsDesign,
  rsDrag,
  rsGrab,
  rsHit,
  rsImpression,
  rsOverPad,
  rsRelease,
  rsReset,
  rsRun,
  rsScene,
  rsStamp,
  rsStep,
  rsTap,
} from './stampMath.ts';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('a fresh stamp hovers over the page with nothing printed', () => {
  const sim = rsCreate();
  assert.equal(sim.marks.length, 0);
  assert.equal(sim.ink, 1);
  assert.ok(near(sim.lift, RS_HOVER), 'it rests above the paper');
});

test('the body is a whole object, not a block with a handle', () => {
  const sim = rsCreate();
  const marks = rsBody(sim);
  const fills = marks.filter((m) => m.fill).length;
  const strokes = marks.filter((m) => m.stroke).length;
  assert.ok(fills >= 6, `every part is drawn, got ${fills} filled shapes`);
  assert.ok(strokes > 6, 'and its edges and grain are drawn');
  // the rubber die, the walnut block, the brass ferrule and the turned handle
  const hasRubber = marks.some((m) => typeof m.fill === 'object' && m.fill.stops.some(([, c]) => /#9b4a3c|#7c332a/.test(c)));
  const hasWalnut = marks.some((m) => typeof m.fill === 'object' && m.fill.stops.some(([, c]) => /#8a5730|#6b4023/.test(c)));
  const hasBrass = marks.some((m) => typeof m.fill === 'object' && m.fill.stops.some(([, c]) => /#e8cf8a|#b8923f/.test(c)));
  const hasHandle = marks.some((m) => typeof m.fill === 'object' && m.fill.stops.some(([, c]) => /#e0b077|#c08a4e/.test(c)));
  assert.ok(hasRubber, 'the die is there');
  assert.ok(hasWalnut, 'the block is there');
  assert.ok(hasBrass, 'the ferrule is there');
  assert.ok(hasHandle, 'the turned handle is there');
});

test('the die face is the design mirrored, and the paper gets it the right way round', () => {
  const design = rsDesign();
  const die = rsBody(rsCreate()).filter((m) => m.k === 'path' && m.xf && m.xf.sx === -1);
  assert.ok(die.length > 0, 'the die carries the design');
  assert.ok(design.length > 0, 'and the design exists');
  const impression = rsImpression({ x: 160, y: RS_SURFACE, ink: 1, seed: 3, age: 0 });
  const ink = impression.filter((m) => m.k === 'path' && m.stroke === '#7c2733');
  assert.equal(ink.length, design.length, 'every stroke of the die prints once');
  assert.ok(ink.every((m) => !m.xf || !m.xf.sx || m.xf.sx === 1), 'the impression is not mirrored');
});

test('pressing prints where the die landed', () => {
  const sim = rsCreate();
  const h = { x: sim.x, y: RS_SURFACE - sim.lift - 40 };
  assert.ok(rsHit(sim, h.x, h.y), 'the stamp can be grabbed');
  assert.ok(rsGrab(sim, h.x, h.y));
  rsDrag(sim, 210, RS_SURFACE + 4);
  assert.equal(sim.marks.length, 1, 'one impression');
  assert.ok(near(sim.marks[0].x, 210, 1), 'printed where the die was');
  assert.ok(near(sim.marks[0].y, RS_SURFACE, 0.001), 'on the paper surface');
  assert.ok(sim.press > 0.3, 'and the rubber gave');
  rsRelease(sim);
  rsRun(sim, 1.4);
  assert.ok(sim.lift > RS_HOVER - 2, 'the stamp springs back up');
  assert.equal(sim.marks.length, 1, 'without printing again on the way up');
});

test('each press spends ink and the pad gives it back', () => {
  const sim = rsCreate();
  const first = rsTap(sim, 120);
  assert.equal(first, true);
  const afterOne = sim.ink;
  assert.ok(afterOne < 1, 'the die is drier');
  assert.ok(sim.marks[0].ink > afterOne, 'and the mark carries the ink it had');
  rsTap(sim, 150);
  rsTap(sim, 180);
  assert.ok(sim.ink < afterOne, 'three presses leave it drier still');
  assert.equal(sim.marks.length, 3);
  // dip it on the pad
  assert.ok(rsOverPad(RS_PAD.x + 20));
  assert.ok(!rsOverPad(RS_W / 2));
  const h = { x: sim.x, y: RS_SURFACE - sim.lift - 40 };
  rsGrab(sim, h.x, h.y);
  rsDrag(sim, RS_PAD.x + 20, RS_SURFACE + 4);
  assert.ok(near(sim.ink, 1), 'the pad refills the die');
  assert.equal(sim.marks.length, 3, 'and pressing on the pad prints nothing');
});

test('a dry die prints nothing', () => {
  const sim = rsCreate();
  sim.ink = 0;
  assert.equal(rsStamp(sim), false);
  assert.equal(sim.marks.length, 0);
});

test('impressions stay on the page and the oldest fall away', () => {
  const sim = rsCreate();
  for (let i = 0; i < 9; i++) {
    sim.ink = 1;
    rsTap(sim, 60 + i * 24);
  }
  assert.ok(sim.marks.length <= 6, 'a page only holds so many');
  for (const m of sim.marks) {
    assert.ok(m.x > 0 && m.x < RS_W, 'on the sheet sideways');
    assert.ok(m.y > 0 && m.y < RS_H, 'and down the sheet');
  }
});

test('the ink is uneven across the impression', () => {
  const marks = rsImpression({ x: 160, y: RS_SURFACE, ink: 1, seed: 11, age: 0 });
  const alphas = marks.filter((m) => m.k === 'path' && m.stroke === '#7c2733').map((m) => m.alpha);
  assert.ok(new Set(alphas).size > 1, 'no two strokes carry quite the same ink');
  const flecks = marks.filter((m) => m.k === 'circ');
  assert.ok(flecks.length > 6, 'and the fine lines break up');
  const bleed = marks.filter((m) => m.k === 'path' && m.stroke === '#5a1d24');
  assert.ok(bleed.length > 0, 'with a bleed under the ink');
});

test('the scene draws the sheet, the pad, the marks and the stamp', () => {
  const sim = rsCreate();
  rsTap(sim, 160);
  const scene = rsScene(sim);
  assert.ok(scene.marks.length > 40, 'a full scene');
  assert.equal(scene.marks_count, 1);
  assert.ok(scene.marks[0].k === 'rect', 'the desk comes first');
});

test('the same input gives the same scene', () => {
  const a = rsCreate();
  const b = rsCreate();
  rsTap(a, 140);
  rsTap(b, 140);
  assert.equal(JSON.stringify(rsScene(a).marks), JSON.stringify(rsScene(b).marks));
});

test('reset clears the page', () => {
  const sim = rsCreate();
  rsTap(sim, 140);
  rsRun(sim, 1);
  rsReset(sim);
  assert.equal(sim.marks.length, 0);
  assert.equal(sim.ink, 1);
  assert.ok(near(sim.lift, RS_HOVER));
  assert.equal(RS_FACE.w > 0, true);
});
