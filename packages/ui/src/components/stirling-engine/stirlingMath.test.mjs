import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ST_LEAD,
  ST_MUG,
  ST_STOP,
  ST_W,
  ST_H,
  stCreate,
  stDisplacer,
  stDrag,
  stFlick,
  stGrab,
  stHit,
  stPiston,
  stRelease,
  stRun,
  stScene,
  stSetLoad,
  stSetMug,
  stSetMugSlide,
  stSetTemp,
  stStep,
} from './stirlingMath.ts';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/** A fresh engine, flicked and left alone for a while. */
function settle(om0, seconds = 50) {
  const s = stCreate();
  if (om0) stFlick(s, om0);
  stRun(s, seconds);
  return s;
}

test('a cold engine does not start on its own', () => {
  const sim = settle(0, 20);
  assert.equal(sim.om, 0);
  assert.equal(sim.revs, 0, 'and it has not turned at all');
});

test('turned too slowly it will not catch', () => {
  for (const om0 of [0.6, 0.8, 1]) {
    const sim = settle(om0, 20);
    assert.ok(Math.abs(sim.om) < ST_STOP, `left at ${om0} it dies, om ${sim.om.toFixed(3)}`);
    assert.ok(Math.abs(sim.revs) < 0.2, `and it barely turns over, ${sim.revs.toFixed(2)} revs`);
  }
});

test('turned fast enough it catches and keeps running', () => {
  for (const om0 of [1.2, 2, 8, 20]) {
    const sim = settle(om0, 20);
    assert.ok(sim.om > 4, `left at ${om0} it runs, om ${sim.om.toFixed(2)}`);
    assert.ok(sim.revs > 2, 'and it has gone round more than twice');
  }
});

test('it settles at its own speed instead of holding the one it was given', () => {
  const gentle = settle(2);
  const hard = settle(30);
  const again = settle(2);
  assert.ok(gentle.om > 8 && gentle.om < 13, `left at 2 it settles at ${gentle.om.toFixed(2)}`);
  assert.ok(hard.om > 8 && hard.om < 13, `left at 30 it settles at ${hard.om.toFixed(2)}`);
  assert.ok(Math.abs(hard.om - gentle.om) < 1.5, 'and both flicks land on the same speed, so it is not a canned loop');
  assert.ok(near(again.om, gentle.om, 1e-9), 'the model is deterministic');
});

test('a hard flick runs down to the running speed rather than dropping straight to it', () => {
  const sim = stCreate();
  stFlick(sim, 30);
  stRun(sim, 0.5);
  const early = sim.om;
  stRun(sim, 4);
  const later = sim.om;
  assert.ok(early > 15, `it starts out spinning fast, ${early.toFixed(1)}`);
  assert.ok(later < early - 3, `and the gas drags it down, ${later.toFixed(1)}`);
});

test('no heat, no engine', () => {
  const sim = stCreate();
  stSetMug(sim, false);
  stFlick(sim, 12);
  stRun(sim, 200);
  assert.ok(Math.abs(sim.om) < ST_STOP, `cold the flywheel only coasts down and stops, om ${sim.om.toFixed(3)}`);
  stSetMug(sim, true);
  stFlick(sim, 12);
  stRun(sim, 10);
  assert.ok(sim.om > 4, 'with a hot mug back under it, it runs again');
});

test('the mug runs down and the engine stops when it does', () => {
  const sim = stCreate();
  stFlick(sim, 12);
  stRun(sim, 60);
  assert.ok(sim.om > 4, 'running on a fresh mug');
  assert.ok(sim.water < 1, 'the mug is losing its heat');
  const before = sim.revs;
  stRun(sim, 2400);
  assert.ok(sim.water < 0.02, `the mug has gone cold, ${sim.water.toFixed(4)}`);
  assert.ok(Math.abs(sim.om) < ST_STOP, `and the engine has stopped, om ${sim.om.toFixed(3)}`);
  assert.ok(sim.revs > before + 100, 'after running a long while first');
});

test('the displacer leads the power piston by a quarter turn', () => {
  assert.equal(ST_LEAD, Math.PI / 2);
  for (let i = 0; i < 40; i++) {
    const th = -4 + i * 0.2;
    assert.ok(near(stDisplacer(th), stPiston(th - ST_LEAD), 1e-9), `at ${th.toFixed(2)} the displacer is where the piston will be a quarter turn later`);
  }
  let worst = 0;
  for (let i = 0; i < 40; i++) {
    const th = i * 0.2;
    worst = Math.max(worst, Math.abs(stDisplacer(th) - stPiston(th)));
  }
  assert.ok(worst > 0.7, `and the two are genuinely out of phase, ${worst.toFixed(2)}`);
});

test('the finger turns the wheel and letting go leaves it spinning', () => {
  assert.equal(stHit(0, 0), false, 'empty paper is not the wheel');
  const sim = stCreate();
  assert.ok(stGrab(sim, 56, 156), 'the rim of the flywheel can be grabbed');
  assert.equal(sim.held, true);
  for (let i = 0; i < 24; i++) {
    const a = -Math.PI / 2 + (i + 1) * 0.16;
    stDrag(sim, 56 + Math.cos(a) * 44, 200 + Math.sin(a) * 44, 1 / 60);
  }
  assert.ok(sim.th > 2, `the crank followed the hand, th ${sim.th.toFixed(2)}`);
  assert.ok(sim.om > 3, `and the hand set the speed, om ${sim.om.toFixed(2)}`);
  stRelease(sim);
  assert.equal(sim.held, false);
  const om = sim.om;
  stStep(sim, 1 / 60);
  assert.ok(sim.om > om * 0.9, 'the wheel keeps its speed after the finger leaves');
});

test('the engine is drawn as a machine, and the same state draws the same scene', () => {
  const sim = settle(10, 4);
  const scene = stScene(sim);
  assert.ok(scene.marks.length > 40, `it draws ${scene.marks.length} marks`);
  assert.equal(scene.running, true);
  // the hot plate the engine stands on: a brass gradient on the mug's rim
  const brass = scene.marks.filter((m) => typeof m.fill === 'object' && m.fill && String(m.fill.stops[0][1]).toLowerCase().includes('#fbe8b8'));
  assert.ok(brass.length > 0, 'the brass plate is in the scene');
  assert.ok(brass[0].y > ST_MUG.y - 4 && brass[0].y < ST_MUG.y + 12, 'and it sits on the rim of the mug');
  const paths = scene.marks.filter((m) => m.k === 'path').length;
  assert.ok(paths > 8, `the linkage is drawn as paths, ${paths}`);
  assert.equal(JSON.stringify(stScene(sim).marks), JSON.stringify(scene.marks), 'the same state draws the same marks');
  assert.equal(stScene(stCreate()).running, false);
});

test('the crank turns the parts it is bolted to', () => {
  const a = stCreate();
  const b = stCreate();
  b.th = a.th + 1.2;
  const ma = stScene(a).marks;
  const mb = stScene(b).marks;
  assert.notEqual(JSON.stringify(ma), JSON.stringify(mb), 'a different crank angle is a different picture');
  assert.equal(ma.length, mb.length, 'and the same parts, in the same order');
  for (const m of ma) {
    if (m.k === 'circ') assert.ok(m.x > -40 && m.x < ST_W + 40 && m.y > -40 && m.y < ST_H + 40, 'nothing is drawn far off the card');
  }
});

test('the burner sets how fast it runs', () => {
  const at = (temp) => {
    const s = stCreate();
    stSetTemp(s, temp);
    stFlick(s, 12);
    stRun(s, 120);
    return s;
  };
  const cold = at(0.35);
  const warm = at(0.6);
  const hot = at(1);
  assert.ok(cold.om < warm.om, `a cooler plate runs slower, ${cold.om.toFixed(2)} against ${warm.om.toFixed(2)}`);
  assert.ok(warm.om < hot.om, `and a hotter one runs faster, ${warm.om.toFixed(2)} against ${hot.om.toFixed(2)}`);
  assert.ok(hot.om > 9, 'full heat runs near ten radians a second');
  // the mug takes a few minutes to follow the burner down, then it stops
  const starved = stCreate();
  stSetTemp(starved, 0.05);
  stFlick(starved, 12);
  stRun(starved, 600);
  assert.ok(Math.abs(starved.om) < ST_STOP, `with the burner barely lit it stops, om ${starved.om.toFixed(3)}`);
});

test('the brake slows it and can stall it, and letting go lets it run again', () => {
  const withLoad = (load) => {
    const s = stCreate();
    stSetTemp(s, 1);
    stSetLoad(s, load);
    stFlick(s, 12);
    stRun(s, 120);
    return s;
  };
  const free = withLoad(0);
  const light = withLoad(0.4);
  const hard = withLoad(1);
  assert.ok(light.om < free.om - 1, `a light brake drags the speed down, ${light.om.toFixed(2)} against ${free.om.toFixed(2)}`);
  assert.ok(Math.abs(hard.om) < ST_STOP, `a brake hard on stalls it, om ${hard.om.toFixed(3)}`);
  stSetLoad(hard, 0);
  stFlick(hard, 12);
  stRun(hard, 60);
  assert.ok(hard.om > 8, `and it runs again once the brake is off, om ${hard.om.toFixed(2)}`);
});

test('sliding the mug off the plate stops it, sliding it back runs it', () => {
  const sim = stCreate();
  stSetTemp(sim, 1);
  stFlick(sim, 12);
  stRun(sim, 60);
  assert.ok(sim.om > 8, 'running on the plate');
  stSetMugSlide(sim, 1);
  assert.equal(sim.mugOn, false);
  stRun(sim, 120);
  assert.ok(Math.abs(sim.om) < ST_STOP, `off the plate it stops, om ${sim.om.toFixed(3)}`);
  stSetMugSlide(sim, 0);
  assert.equal(sim.mugOn, true);
  stFlick(sim, 12);
  stRun(sim, 60);
  assert.ok(sim.om > 8, 'back on the plate it runs again');
});

test('the controls do not make it easy to start', () => {
  for (const temp of [0.5, 1]) {
    for (const flick of [0.8, 1]) {
      const s = stCreate();
      stSetTemp(s, temp);
      stFlick(s, flick);
      stRun(s, 60);
      assert.ok(Math.abs(s.om) < ST_STOP, `even at burner ${temp}, a flick of ${flick} still dies`);
    }
    const s = stCreate();
    stSetTemp(s, temp);
    stFlick(s, 1.2);
    stRun(s, 60);
    assert.ok(s.om > 8, `and at burner ${temp} a flick of 1.2 still catches`);
  }
});
