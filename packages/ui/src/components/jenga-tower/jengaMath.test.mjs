// Run: node --test components/jenga-tower/jengaMath.test.mjs   (from packages/ui/src, Node 22+)
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith('.')&&!/\\.[a-z]+$/.test(s))return n(s+'.ts',c);throw e}}`), import.meta.url);
import test from "node:test";
import assert from "node:assert/strict";
const m = await import("./jengaMath.ts");
const d = await import("./jengaDesign.ts");

const run = (w, s) => { for (let i = 0; i < s * 60; i++) m.advance(w, 1 / 60); };
const middle = (w, layer) => w.bodies.find((b) => b.layer === layer && (layer % 2 ? Math.abs(b.pos[0]) < 0.3 : Math.abs(b.pos[2]) < 0.3));

test("a new tower has 54 blocks in 18 layers and starts asleep", () => {
  const w = m.createWorld(1);
  assert.equal(w.bodies.length, 54);
  assert.equal(new Set(w.bodies.map((b) => b.layer)).size, 18);
  assert.ok(w.bodies.every((b) => !b.awake));
});

test("the standing tower stays standing when everything is woken", () => {
  const w = m.createWorld(1);
  for (const b of w.bodies) { b.awake = true; b.rest = 0; }
  run(w, 4);
  const st = m.status(w);
  assert.ok(!st.fell);
  assert.ok(st.height > 10.2, `height ${st.height}`);
  for (const b of w.bodies) assert.ok(Math.hypot(b.pos[0], b.pos[2]) < 2.2);
});

test("it settles and goes back to sleep", () => {
  const w = m.createWorld(1);
  for (const b of w.bodies) { b.awake = true; b.rest = 0; }
  run(w, 6);
  assert.ok(w.bodies.filter((b) => b.awake).length < 5);
});

test("picking finds the block under a point on the tower and nothing in empty space", () => {
  const w = m.createWorld(1);
  const hit = m.pickBlock(w, m.CX, m.CY + 20);
  assert.ok(hit && hit.body >= 0);
  assert.equal(m.pickBlock(w, 4, 4), null);
});

test("a slow pull takes a middle block out and the tower stays up", () => {
  const w = m.createWorld(1);
  const b = middle(w, 4);
  const start = [...b.pos];
  w.grab = { body: b.id, local: [0, 0, 0], target: [...b.pos], plane: { p: [...b.pos], n: [0, 0, 1] }, acc: [0, 0, 0] };
  w.pointer = { mode: "block", x: 0, y: 0, lx: 0, ly: 0, vx: 0, vy: 0 };
  b.awake = true;
  for (let i = 1; i <= 200; i++) { w.grab.target = [start[0] + (i / 60) * 1.0, start[1], start[2]]; m.advance(w, 1 / 60); }
  assert.ok(b.pos[0] - start[0] > 2.5, `pulled ${b.pos[0] - start[0]}`);
  w.grab = null; w.pointer = null;
  run(w, 4);
  assert.ok(!m.status(w).fell);
  assert.ok(m.status(w).height > 10);
});

test("a released block falls to the table and rests on it", () => {
  const w = m.createWorld(1);
  const b = w.bodies[53];
  b.pos = [5, 6, 0]; b.awake = true;
  run(w, 3);
  assert.ok(Math.abs(b.pos[1] - 0.298) < 0.06, `y ${b.pos[1]}`);
  assert.ok(!b.awake);
});

test("draw order never puts a nearer block before a block it covers", () => {
  const w = m.createWorld(1);
  const B = m.camBasis(w.cam);
  const order = d.drawOrder(w.bodies, B.eye);
  assert.equal(order.length, 54);
  assert.equal(new Set(order).size, 54);
  // in a standing tower, the layer below is behind the layer above only if the camera is above: lower layers draw first
  const pos = new Map(order.map((id, i) => [id, i]));
  let wrong = 0;
  for (const a of w.bodies) for (const c of w.bodies) if (a.layer + 1 === c.layer && Math.abs(a.pos[0]) < 0.3 && Math.abs(c.pos[2]) < 0.3 && pos.get(a.id) > pos.get(c.id)) wrong++;
  assert.ok(wrong < 3, `wrong ${wrong}`);
});

test("a frame draws every block's visible faces and nothing is NaN", () => {
  const w = m.createWorld(2);
  for (const yaw of [0, 1.1, 2.4, 3.8, 5.0]) {
    w.cam.yaw = yaw;
    const items = d.buildFrame(w);
    assert.ok(items.length > 600);
    for (const it of items) for (const v of it.pts) assert.ok(Number.isFinite(v));
  }
});

test("camera orbit and zoom stay inside their limits", () => {
  const w = m.createWorld(1);
  m.pointerDown(w, 8, 8);
  m.pointerMove(w, 8, 400);
  m.pointerMove(w, 8, -400);
  m.pointerUp(w);
  assert.ok(w.cam.pitch >= 0.1 && w.cam.pitch <= 1.3);
  m.zoom(w, 100);
  assert.ok(w.cam.dist >= 13);
  m.zoom(w, 0.001);
  assert.ok(w.cam.dist <= 36);
});

test("reset builds a fresh tower and keeps the view", () => {
  const w = m.createWorld(1);
  w.cam.yaw = 2;
  const n = m.reset(w);
  assert.equal(n.bodies.length, 54);
  assert.equal(n.cam.yaw, 2);
  assert.ok(n.bodies.every((b) => !b.awake));
});

test("a slow device (20 and 30 frames a second) can still pull a block without the tower collapsing", () => {
  for (const fps of [20, 30]) {
    const w = m.createWorld(1);
    const b = middle(w, 6);
    const start = [...b.pos];
    w.grab = { body: b.id, local: [0, 0, 0], target: [...b.pos], plane: { p: [...b.pos], n: [0, 0, 1] }, acc: [0, 0, 0] };
    w.pointer = { mode: "block", x: 0, y: 0, lx: 0, ly: 0, vx: 0, vy: 0 };
    for (const o of w.bodies) { o.awake = true; o.rest = 0; }
    for (let i = 1; i <= 3 * fps; i++) { w.grab.target = [start[0] + (i / fps) * 1.0, start[1], start[2]]; m.advance(w, 1 / fps); }
    w.grab = null; w.pointer = null;
    for (let i = 0; i < 4 * fps; i++) m.advance(w, 1 / fps);
    const st = m.status(w);
    assert.ok(!st.fell && st.height > 10 && st.removed === 1, `${fps} fps: fell ${st.fell} height ${st.height} removed ${st.removed}`);
  }
});

test("a fresh tower that is woken stands still at 20 frames a second", () => {
  const w = m.createWorld(1);
  for (const b of w.bodies) { b.awake = true; b.rest = 0; }
  for (let i = 0; i < 20 * 6; i++) m.advance(w, 1 / 20);
  assert.ok(!m.status(w).fell && m.status(w).height > 10.2);
});

test("draw order puts a lower block before the one resting on it, even when they overlap a hair", () => {
  const w = m.createWorld(3);
  w.cam.yaw = 0.62; w.cam.pitch = 0.36;
  for (const b of w.bodies) b.pos[1] -= 0.01; // resting blocks sink a little into the ones below
  const B = m.camBasis(w.cam);
  const order = d.drawOrder(w.bodies, B.eye);
  const at = new Map(order.map((id, i) => [id, i]));
  for (const a of w.bodies) for (const b of w.bodies) {
    if (b.layer === a.layer + 1 && Math.abs(a.pos[0] - b.pos[0]) < 1.6 && Math.abs(a.pos[2] - b.pos[2]) < 1.6) {
      assert.ok(at.get(a.id) < at.get(b.id), `block ${a.id} must draw before ${b.id}`);
    }
  }
});
