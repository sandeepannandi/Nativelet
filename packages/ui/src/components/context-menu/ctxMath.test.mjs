import test from 'node:test';
import assert from 'node:assert/strict';
import { CTX_W, CTX_H, HOLD_S, ITEMS, CtxSim, inCard, hitItem } from './ctxMath.ts';

const run = (s, seconds, reduced = false) => {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) s.step(1 / 60, reduced);
};

test('a spring-driven open settles with the menu fully visible', () => {
  const s = new CtxSim();
  s.press();
  run(s, HOLD_S + 0.02);
  assert.equal(s.phase, 'open');
  run(s, 1.2);
  const f = s.frame();
  assert.ok(f.dim > 0.4, `dim ${f.dim}`);
  assert.ok(f.blur > 13, `blur ${f.blur}`);
  assert.ok(f.menu.alpha > 0.99, `menu alpha ${f.menu.alpha}`);
  f.items.forEach((it, i) => assert.ok(it.alpha > 0.99, `item ${i} alpha ${it.alpha}`));
});

test('menu items cascade with a stagger, last behind first', () => {
  const s = new CtxSim();
  s.forceOpen();
  run(s, 0.09);
  const f = s.frame();
  assert.ok(f.items[0].alpha > f.items[3].alpha, `${f.items[0].alpha} vs ${f.items[3].alpha}`);
  assert.ok(f.items[3].alpha < 0.5, `last item too early: ${f.items[3].alpha}`);
});

test('a short press cancels and the card springs back to rest', () => {
  const s = new CtxSim();
  s.press();
  run(s, 0.2);
  assert.equal(s.phase, 'hold');
  const squeezed = s.frame().card.scale;
  assert.ok(squeezed < 1, `scale ${squeezed}`);
  s.release();
  run(s, 0.8);
  const f = s.frame();
  assert.equal(f.phase, 'idle');
  assert.ok(Math.abs(f.card.scale - 1) < 0.01, `rest scale ${f.card.scale}`);
  assert.ok(f.dim < 0.01 && f.menu.alpha < 0.01);
});

test('picking an item flashes it and closes back to idle', () => {
  const s = new CtxSim();
  s.forceOpen();
  run(s, 0.8);
  s.pick(2);
  run(s, 0.05);
  assert.ok(s.frame().items[2].flash > 0.3, `flash ${s.frame().items[2].flash}`);
  run(s, 1.5);
  const f = s.frame();
  assert.equal(f.phase, 'idle');
  assert.equal(f.picked, -1);
  assert.ok(f.dim < 0.01 && f.menu.alpha < 0.01);
  assert.ok(Math.abs(f.card.cy - (110 + 150 / 2)) < 1, `card y ${f.card.cy}`);
});

test('dismissing returns everything to rest', () => {
  const s = new CtxSim();
  s.forceOpen();
  run(s, 0.8);
  s.dismiss();
  run(s, 1.5);
  const f = s.frame();
  assert.equal(f.phase, 'idle');
  assert.ok(f.dim < 0.01 && f.blur < 0.1 && f.menu.alpha < 0.01);
});

test('hit tests match the drawn geometry', () => {
  const s = new CtxSim();
  s.forceOpen();
  run(s, 0.8);
  const f = s.frame();
  assert.ok(inCard(CTX_W / 2, 110 + 75));
  assert.ok(!inCard(20, 20));
  const m = f.menu;
  assert.equal(hitItem(f, m.x + m.w / 2, m.y + 8 + 22), 0);
  assert.equal(hitItem(f, m.x + m.w / 2, m.y + 8 + 3 * 44 + 22), 3);
  assert.equal(hitItem(f, 10, 10), -1);
});

test('reduced motion jumps to targets without oscillation', () => {
  const s = new CtxSim();
  s.forceOpen();
  run(s, 0.05, true);
  const f = s.frame();
  assert.ok(f.dim > 0.41 && f.menu.alpha > 0.99);
});

test('a long random session never produces NaN or leaves the scene', () => {
  const s = new CtxSim();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) {
    const r = rnd();
    if (r < 0.25) s.press();
    else if (r < 0.4) s.release();
    else if (r < 0.55) s.dismiss();
    else if (r < 0.7) s.pick(Math.floor(rnd() * ITEMS.length));
    else if (r < 0.8) s.forceOpen();
    s.step(1 / 60);
  }
  run(s, 2);
  const f = s.frame();
  for (const v of [f.dim, f.blur, f.card.cx, f.card.cy, f.card.scale, f.menu.alpha, ...f.items.map(it => it.alpha)]) {
    assert.ok(Number.isFinite(v), `NaN in frame`);
  }
  assert.ok(f.card.cy > 0 && f.card.cy < CTX_H);
});
