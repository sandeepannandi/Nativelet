// Run: node --test components/rubiks-cube/cubeMath.test.mjs   (from packages/ui/src, Node 22+)
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith('.')&&!/\\.[a-z]+$/.test(s))return n(s+'.ts',c);throw e}}`), import.meta.url);
import test from "node:test";
import assert from "node:assert/strict";
const m = await import("./cubeMath.ts");
const d = await import("./cubeDesign.ts");

const run = (w, s) => { for (let i = 0; i < s * 60; i++) m.advance(w, 1 / 60); };

test("a new cube is solved and every cubie is on an integer cell", () => {
  const w = m.createWorld(1);
  assert.equal(w.cubies.length, 27);
  assert.ok(m.isSolved(w));
});

test("scramble then solve returns to solved and leaves no history", () => {
  const w = m.createWorld(5);
  assert.ok(m.scramble(w, 20));
  run(w, 12);
  assert.ok(!m.isSolved(w));
  assert.equal(w.hist.length, 20);
  assert.ok(m.solve(w));
  run(w, 20);
  assert.ok(m.isSolved(w));
  assert.equal(w.hist.length, 0);
});

test("undo reverses exactly the last move", () => {
  const w = m.createWorld(2);
  m.scramble(w, 6);
  run(w, 6);
  const before = JSON.stringify(w.cubies.map((c) => [c.pos, c.m]));
  m.scramble(w, 1);
  run(w, 2);
  assert.notEqual(JSON.stringify(w.cubies.map((c) => [c.pos, c.m])), before);
  assert.ok(m.undo(w));
  run(w, 2);
  assert.equal(JSON.stringify(w.cubies.map((c) => [c.pos, c.m])), before);
});

test("cubie matrices stay exact integers after many turns", () => {
  const w = m.createWorld(9);
  for (let i = 0; i < 5; i++) { m.scramble(w, 20); run(w, 14); }
  for (const c of w.cubies) {
    assert.ok(c.m.every(Number.isInteger));
    assert.ok(c.pos.every(Number.isInteger));
  }
});

test("dragging a front face sideways turns the layer under the finger and snaps to a quarter turn", () => {
  const w = m.createWorld(1);
  // find a point on the front-left face of the cube, near the centre of the view
  const hit = m.pick(w, 190, 230);
  assert.ok(hit, "ray hits the cube");
  m.pointerDown(w, 190, 230);
  for (let i = 1; i <= 20; i++) { m.pointerMove(w, 190 + i * 4, 230); m.advance(w, 1 / 60); }
  assert.equal(w.layer?.held, true);
  const lvl = w.layer.level;
  m.pointerUp(w);
  run(w, 2);
  assert.equal(w.layer, null);
  assert.equal(w.hist.length >= 1, true);
  assert.equal(w.hist[0].level, lvl);
  assert.ok(!m.isSolved(w));
  // a drag back the other way reverses it
  m.undo(w);
  run(w, 2);
  assert.ok(m.isSolved(w));
});

test("a short drag springs back and does not count as a move", () => {
  const w = m.createWorld(1);
  m.pointerDown(w, 190, 230);
  for (let i = 1; i <= 6; i++) { m.pointerMove(w, 190 + i * 2, 230); m.advance(w, 1 / 60); }
  m.pointerUp(w);
  run(w, 2);
  assert.equal(w.hist.length, 0);
  assert.ok(m.isSolved(w));
});

test("dragging empty space orbits the whole cube with inertia that dies out", () => {
  const w = m.createWorld(1);
  const q0 = w.q.join();
  m.pointerDown(w, 10, 20);
  for (let i = 1; i <= 15; i++) { m.pointerMove(w, 10 + i * 6, 20 + i); m.advance(w, 1 / 60); }
  m.pointerUp(w);
  assert.notEqual(w.q.join(), q0);
  const spin = Math.hypot(...w.wv);
  assert.ok(spin > 0.5);
  run(w, 8);
  assert.ok(Math.hypot(...w.wv) < 0.05);
  assert.ok(m.isSolved(w));
});

test("the layer overshoots a little then settles (spring, not a snap)", () => {
  const w = m.createWorld(1);
  m.pointerDown(w, 190, 230);
  for (let i = 1; i <= 10; i++) { m.pointerMove(w, 190 + i * 7, 230); m.advance(w, 1 / 60); }
  m.pointerUp(w);
  const L = w.layer;
  let max = 0;
  for (let i = 0; i < 120; i++) { m.advance(w, 1 / 60); if (w.layer) max = Math.max(max, Math.abs(L.angle)); }
  assert.equal(w.layer, null);
  assert.ok(max >= Math.PI / 2 - 0.01);
});

test("the draw list is built for any state, including mid-turn, in a few milliseconds", () => {
  const w = m.createWorld(3);
  m.scramble(w, 3);
  for (let i = 0; i < 4; i++) {
    m.advance(w, 1 / 60);
    const t = performance.now();
    const items = d.buildFrame(w);
    assert.ok(items.length > 100 && items.length < 1500);
    assert.ok(performance.now() - t < 40);
    for (const it of items) for (const v of it.pts) assert.ok(Number.isFinite(v));
  }
});

test("reduced motion finishes a scramble instantly", () => {
  const w = m.createWorld(4);
  w.reduced = true;
  m.scramble(w, 10);
  m.advance(w, 1 / 60);
  assert.equal(m.busy(w), false);
  assert.equal(w.hist.length, 10);
});

test("the face follows the finger in screen space for drags in every direction and from several faces", () => {
  let checked = 0, good = 0;
  for (const [sx, sy] of [[190, 230], [120, 200], [230, 260], [175, 150], [140, 290], [250, 200]]) {
    for (const ang of [0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8, 5.6]) {
      const w = m.createWorld(1);
      const hit = m.pick(w, sx, sy);
      if (!hit) continue;
      const base = m.project(m.viewPoint(w, hit.p));
      m.pointerDown(w, sx, sy);
      const dx = Math.cos(ang), dy = Math.sin(ang);
      for (let i = 1; i <= 12; i++) { m.pointerMove(w, sx + dx * i * 3, sy + dy * i * 3); m.advance(w, 1 / 60); }
      assert.equal(w.layer?.held, true);
      const R = m.axisAngleM(w.layer.axis, w.layer.angle);
      const moved = m.project(m.viewPoint(w, m.mulV(R, hit.p)));
      const along = (moved[0] - base[0]) * dx + (moved[1] - base[1]) * dy;
      // A drag square across a strongly foreshortened face lines up with neither of its axes and may not follow.
      if (along > 3) good++;
      checked++;
    }
  }
  assert.ok(checked > 20);
  assert.ok(good / checked > 0.85, `${good}/${checked} followed the finger`);
});

test("after any moves, every one of the 54 outer faces and no inner face is drawn", () => {
  const w = m.createWorld(11);
  for (let round = 0; round < 6; round++) {
    m.scramble(w, 7 + round * 3);
    run(w, 14);
    let faces = 0, stickers = 0;
    for (const c of w.cubies) for (const f of d.FACET_LIST) {
      if (f.face && d.isExposed(c, f)) {
        faces++;
        const wd = m.mulV(c.m, f.dir).map(Math.round);
        // the sticker of this cubie on that outer side exists
        assert.ok(c.stickers.some((s) => { const n = m.stickerNormal(c, s).map(Math.round); return n[0] === wd[0] && n[1] === wd[1] && n[2] === wd[2]; }));
        stickers++;
      }
    }
    assert.equal(faces, 54);
    assert.equal(stickers, 54);
    // the draw list holds a sticker rim for each outer face that looks toward the camera
    const items = d.buildFrame(w);
    const rims = items.filter((i) => i.stroke !== undefined).length;
    const Q = m.qM(w.q);
    let facing = 0;
    for (const c of w.cubies) for (const s of c.stickers) {
      const n = m.mulV(Q, m.stickerNormal(c, s));
      const p = m.mulV(Q, c.pos);
      const vc = [-p[0], -p[1], -m.DIST - p[2]];
      if (n[0] * vc[0] + n[1] * vc[1] + n[2] * vc[2] > 0) facing++;
    }
    assert.equal(rims, facing, `round ${round}: drew ${rims} sticker tiles, ${facing} face the camera`);
  }
});

test("sticker colours keep their hue and stay saturated from every side", () => {
  const w = m.createWorld(2);
  for (let k = 0; k < 8; k++) {
    w.q = m.qnorm(m.qmul(m.quatAxis(1, 0, 0, 0.7 * k), m.quatAxis(0, 1, 0, 1.1 * k + 0.3)));
    const items = d.buildFrame(w).filter((i) => i.grad);
    for (const it of items) {
      const c = it.color.match(/\d+/g).map(Number);
      const mx = Math.max(...c), mn = Math.min(...c);
      if (mx > 150 && mx - mn > 60) continue; // coloured sticker: already vivid
      // white sticker: stays bright
      if (mn > 90) assert.ok(mn > 150, `white sticker went grey: ${it.color}`);
    }
  }
});
