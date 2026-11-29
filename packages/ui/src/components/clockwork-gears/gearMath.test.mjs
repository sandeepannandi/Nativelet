// Run: node --test components/clockwork-gears/gearMath.test.mjs   (from packages/ui/src, Node 22+)
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith('.')&&!/\\.[a-z]+$/.test(s))return n(s+'.ts',c);throw e}}`), import.meta.url);
import test from "node:test";
import assert from "node:assert/strict";
const m = await import("./gearMath.ts");
const d = await import("./gearDesign.ts");

const run = (w, s) => { for (let i = 0; i < s * 60; i++) m.advance(w, 1 / 60); };

test("the escapement beats five times a second", () => {
  const w = m.createWorld();
  run(w, 2);
  const t0 = w.tickCount;
  run(w, 8);
  assert.ok(Math.abs((w.tickCount - t0) / 8 - 5) < 0.3, `rate ${(w.tickCount - t0) / 8}`);
});

test("the spring runs down slowly while the clock ticks", () => {
  const w = m.createWorld();
  const w0 = m.windFraction(w);
  run(w, 10);
  const used = w0 - m.windFraction(w);
  assert.ok(used > 0.001 && used < 0.05, `used ${used}`);
});

test("free run turns the last wheel about 27 times for each barrel turn", () => {
  const w = m.createWorld();
  m.setFreeRun(w, true);
  run(w, 3);
  const r = w.th[3] / w.th[0];
  assert.ok(Math.abs(r) > 22 && Math.abs(r) < 32, `ratio ${r}`);
});

test("a nearly spent spring stops the clock and a kick alone does not run it", () => {
  const w = m.createWorld();
  w.wind = 0.01;
  run(w, 6);
  const t = w.tickCount;
  m.kick(w);
  run(w, 4);
  assert.ok(w.tickCount - t < 8);
});

test("dragging the crown winds the spring and clicks", () => {
  const w = m.createWorld();
  w.wind = 0.5;
  const c = m.CROWN_C;
  const V = m.VIEW;
  const sx = (p) => p[0] * V.s + V.ox, sy = (p) => p[1] * V.s + V.oy;
  m.pointerDown(w, sx(c) + 10, sy(c));
  assert.equal(w.grab?.kind, "crown");
  const before = w.wind;
  for (let i = 1; i <= 40; i++) {
    const a = i * 0.08;
    m.pointerMove(w, sx(c) + 10 * Math.cos(a), sy(c) + 10 * Math.sin(a));
    m.advance(w, 1 / 60);
  }
  m.pointerUp(w);
  assert.ok(w.wind > before + 0.05, `wind ${before} -> ${w.wind}`);
  assert.ok(w.events.some((e) => e.e === "click"));
});

test("the draw list is finite and sized for the canvas", () => {
  const w = m.createWorld();
  run(w, 1);
  const items = [...d.staticScene(), ...d.buildFrame(w)];
  assert.ok(items.length > 100);
  for (const it of items) for (const v of it.pts) assert.ok(Number.isFinite(v));
});
