import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TT_H,
  TT_HEIGHT,
  TT_W,
  createTensegrity,
  stepTensegrity,
  ttDragScreen,
  ttLoads,
  ttPick,
  ttProject,
  ttRelease,
  ttReset,
  ttScene,
  ttSetOptions,
  ttStats,
} from './tensegrityMath.ts';

const settle = (s, seconds, dt = 1 / 120) => {
  for (let t = 0; t < seconds; t += dt) stepTensegrity(s, dt);
};

test('the assembly stands at rest', () => {
  const s = createTensegrity();
  settle(s, 3);
  const st = ttStats(s);
  assert.ok(Math.abs(st.lift - TT_HEIGHT) < 6, `top should sit near its assembled height, got ${st.lift}`);
  assert.ok(st.sway < 2, `it should hang centred, sway was ${st.sway}`);
});

test('every cord is in tension and every strut in compression at rest', () => {
  const s = createTensegrity();
  settle(s, 3);
  const loads = ttLoads(s);
  assert.ok(loads.cordMin > 0.05, `the slackest cord must still pull, got ${loads.cordMin}`);
  assert.ok(loads.strutLoad > 0.2, `the struts must carry compression, got ${loads.strutLoad}`);
});

test('without prestress the uprights go slack', () => {
  const s = createTensegrity({ prestress: 1 });
  settle(s, 3);
  const loads = ttLoads(s);
  assert.equal(loads.cordMin, 0, 'with full-length cords nothing should be pre-tensioned');
  assert.ok(loads.strutLoad > 0.2, 'the struts still carry the weight');
});

test('a drag moves the platform and the release brings it back', () => {
  const s = createTensegrity();
  settle(s, 3);
  const p = ttProject(s.nodes[4].p);
  assert.ok(ttPick(s, p.x, p.y), 'the grab should land on a top node');
  ttDragScreen(s, p.x + 52, p.y - 38);
  settle(s, 0.8);
  const dragged = ttStats(s);
  assert.ok(dragged.sway > 10, `the platform should follow the finger, sway was ${dragged.sway}`);
  ttRelease(s);
  settle(s, 5);
  const after = ttStats(s);
  assert.ok(after.sway < 4, `it should settle back under the platform, sway was ${after.sway}`);
  assert.ok(Math.abs(after.lift - TT_HEIGHT) < 8, `it should return to height, got ${after.lift}`);
});

test('the drag never snaps: it stays finite and inside its reach', () => {
  const s = createTensegrity();
  settle(s, 2);
  const p = ttProject(s.nodes[4].p);
  ttPick(s, p.x, p.y);
  for (let i = 0; i < 60; i += 1) {
    ttDragScreen(s, p.x + 4000 * (i % 2 ? 1 : -1), p.y + 4000);
    stepTensegrity(s, 1 / 120);
  }
  for (const n of s.nodes) {
    assert.ok(Number.isFinite(n.p.x) && Number.isFinite(n.p.y) && Number.isFinite(n.p.z));
    assert.ok(Math.abs(n.p.x) < 400 && Math.abs(n.p.y) < 400 && Math.abs(n.p.z) < 400, 'a hard drag must stay bounded');
  }
});

test('the base nodes are pinned to the table', () => {
  const s = createTensegrity();
  const before = s.nodes.slice(0, 3).map((n) => ({ ...n.p }));
  settle(s, 2);
  ttPick(s, ttProject(s.nodes[4].p).x, ttProject(s.nodes[4].p).y);
  ttDragScreen(s, 200, 60);
  settle(s, 1);
  s.nodes.slice(0, 3).forEach((n, i) => {
    assert.ok(Math.abs(n.p.x - before[i].x) < 1e-9);
    assert.ok(Math.abs(n.p.y - before[i].y) < 1e-9);
    assert.ok(Math.abs(n.p.z - before[i].z) < 1e-9);
  });
});

test('the same clock gives the same table', () => {
  const a = createTensegrity();
  const b = createTensegrity();
  settle(a, 1.5);
  settle(b, 1.5);
  for (let i = 0; i < 6; i += 1) {
    assert.ok(Math.abs(a.nodes[i].p.x - b.nodes[i].p.x) < 1e-9);
    assert.ok(Math.abs(a.nodes[i].p.y - b.nodes[i].p.y) < 1e-9);
  }
});

test('the table stays on the card', () => {
  const s = createTensegrity();
  settle(s, 2);
  for (const n of s.nodes) {
    const p = ttProject(n.p);
    assert.ok(p.x > -20 && p.x < TT_W + 20, `x off card: ${p.x}`);
    assert.ok(p.y > -20 && p.y < TT_H + 20, `y off card: ${p.y}`);
  }
});

test('a grab far from the table does nothing', () => {
  const s = createTensegrity();
  assert.equal(ttPick(s, 2, 2), false);
  assert.equal(s.held, -1);
});

test('reset puts the assembly back', () => {
  const s = createTensegrity();
  settle(s, 2);
  ttPick(s, ttProject(s.nodes[4].p).x, ttProject(s.nodes[4].p).y);
  ttDragScreen(s, 240, 90);
  settle(s, 1);
  ttReset(s);
  assert.equal(s.held, -1);
  settle(s, 2.5);
  const st = ttStats(s);
  assert.ok(Math.abs(st.lift - TT_HEIGHT) < 6, `reset should stand it back up, lift was ${st.lift}`);
});

test('the scene is built and stays a picture', () => {
  const s = createTensegrity();
  settle(s, 1);
  const scene = ttScene(s);
  assert.ok(scene.marks.length > 30, `expected a full picture, got ${scene.marks.length} marks`);
  for (const m of scene.marks) assert.ok(typeof m.d === 'string' && m.d.length > 4);
});

test('a stiffer cord stretches less', () => {
  const soft = createTensegrity({ compliance: 0.0012 });
  const stiff = createTensegrity({ compliance: 0.00006 });
  settle(soft, 3);
  settle(stiff, 3);
  assert.ok(ttStats(soft).lift < ttStats(stiff).lift, 'softer cords should sag further');
});

test('changing the prestress while it runs is picked up', () => {
  const s = createTensegrity();
  settle(s, 2);
  assert.ok(ttLoads(s).cordMin > 0.05, 'prestressed to start with');
  ttSetOptions(s, { prestress: 1 });
  settle(s, 3);
  assert.equal(ttLoads(s).cordMin, 0, 'the uprights should go slack once the cords get their full length');
  ttSetOptions(s, { prestress: 0.96 });
  settle(s, 3);
  assert.ok(ttLoads(s).cordMin > 0.05, 'and taut again when the prestress comes back');
});
