import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BA_ADD_X,
  BA_BASKET,
  BA_H,
  BA_LIST_H,
  BA_MOUTH_AT,
  BA_PRODUCTS,
  BA_ROW_H,
  BA_W,
  baAdd,
  baAddRect,
  baContentHeight,
  baCreate,
  baDescribe,
  baMaxScroll,
  baMoney,
  baPose,
  baRowTop,
  baScene,
  baScrollBegin,
  baScrollEnd,
  baScrollTo,
  baWheel,
  baStep,
  baTap,
  baThumbRect,
} from './basketMath.ts';

const textsOf = (marks) => {
  const out = [];
  for (const m of marks) {
    if (m.k === 'text') out.push(m.text);
    else if (m.k === 'group') out.push(...textsOf(m.marks));
  }
  return out;
};

const run = (s, seconds, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) baStep(s, dt);
};

test('eight products, laid out without overlap inside the card', () => {
  assert.equal(BA_PRODUCTS.length, 8);
  for (let i = 0; i < BA_PRODUCTS.length; i += 1) {
    const add = baAddRect(i);
    const thumb = baThumbRect(i);
    assert.ok(add.x >= 0 && add.x + add.w <= BA_W, 'add pill off the card');
    assert.ok(thumb.x + thumb.w < add.x, 'thumb and pill overlap');
    assert.ok(add.y >= baRowTop(i) && add.y + add.h <= baRowTop(i) + BA_ROW_H, 'pill outside its row');
    if (i > 0) assert.equal(baRowTop(i), baRowTop(i - 1) + BA_ROW_H);
  }
  assert.ok(baContentHeight() > BA_LIST_H, 'the list must be scrollable');
  assert.equal(baMaxScroll(), baContentHeight() - BA_LIST_H);
});

test('the basket sits in the bar, not over the list', () => {
  assert.ok(BA_BASKET.rimY > BA_LIST_H, 'basket must start below the list');
  assert.ok(BA_BASKET.botY <= BA_H - 4, 'basket must sit inside the card');
  assert.ok(BA_BASKET.cx + BA_BASKET.halfTop < BA_W);
});

test('a tap on a row finds its Add button, and on the basket finds the basket', () => {
  const s = baCreate();
  const add = baAddRect(2);
  assert.deepEqual(baTap(s, add.x + add.w / 2, add.y + add.h / 2), { kind: 'add', index: 2 });
  const thumb = baThumbRect(4);
  assert.deepEqual(baTap(s, thumb.x + 10, thumb.y + 10), { kind: 'add', index: 4 });
  assert.equal(baTap(s, BA_BASKET.cx, BA_BASKET.rimY).kind, 'basket');
  assert.equal(baTap(s, 180, 20).kind, 'none');
});

test('the tap follows the list as it scrolls', () => {
  const s = baCreate();
  s.scrollY = 76;
  const add = baAddRect(3);
  assert.deepEqual(baTap(s, add.x + 4, add.y - 76 + 4), { kind: 'add', index: 3 });
  // The same screen point now shows the row below it.
  assert.deepEqual(baTap(s, add.x + 4, add.y + 4), { kind: 'add', index: 4 });
});

test('the item lands in the basket mouth, once, and the row takes it back', () => {
  const s = baCreate();
  const f = baAdd(s, 1);
  assert.ok(f);
  assert.equal(s.out[1], 1);
  assert.equal(baPose({ ...f, t: 1 }).x, f.x1);
  assert.equal(baPose({ ...f, t: 1 }).y, f.y1);
  assert.ok(Math.abs(f.x1 - BA_MOUTH_AT.x) <= 6.5, 'lands at the mouth');
  assert.ok(f.y1 > BA_BASKET.rimY, 'lands behind the rim');
  run(s, 1.4);
  assert.equal(s.count, 1);
  assert.equal(s.landed, 1);
  assert.equal(s.out[1], 0);
  assert.equal(s.flights.length, 0);
});

test('the arc rises above the straight line between row and basket', () => {
  const s = baCreate();
  const f = baAdd(s, 3);
  const mid = baPose({ ...f, t: 0.5 });
  const straight = (f.y0 + f.y1) / 2;
  assert.ok(mid.y < straight - 40, `arc only reached ${mid.y} against ${straight}`);
  // and it leaves the row moving up, not sideways first
  const early = baPose({ ...f, t: 0.12 });
  assert.ok(early.y < f.y0 - 10);
});

test('it shrinks and spins on the way in', () => {
  const s = baCreate();
  const f = baAdd(s, 0);
  const start = baPose({ ...f, t: 0.01 });
  const end = baPose({ ...f, t: 0.99 });
  assert.ok(start.scale > 1 && start.scale < 1.1);
  assert.ok(end.scale < 0.4 && end.scale > 0.3);
  assert.ok(Math.abs(end.rot) > Math.abs(start.rot) + 1);
});

test('the basket takes one impulse per catch and rings back to rest', () => {
  const s = baCreate();
  baAdd(s, 0);
  let min = 0;
  for (let i = 0; i < 120; i += 1) {
    baStep(s, 1 / 60);
    min = Math.min(min, s.squash);
  }
  assert.ok(min < -0.05, `basket never bounced back (${min})`);
  assert.ok(Math.abs(s.squash) < 0.01, 'basket did not settle');
});

test('two catches in quick succession stack rather than restart', () => {
  const s = baCreate();
  baAdd(s, 0);
  run(s, 0.7);
  baAdd(s, 0);
  run(s, 1.4);
  assert.equal(s.count, 2);
  assert.ok(Math.abs(s.squash) < 0.02);
});

test('a burst of four taps never puts two items on top of each other', () => {
  const s = baCreate();
  baAdd(s, 0);
  baStep(s, 1 / 60);
  baAdd(s, 0);
  baStep(s, 1 / 60);
  baAdd(s, 1);
  baStep(s, 1 / 60);
  baAdd(s, 2);
  let worst = Infinity;
  for (let i = 0; i < 200; i += 1) {
    const live = s.flights.filter((f) => f.delay <= 0);
    for (let a = 0; a < live.length; a += 1) {
      for (let b = a + 1; b < live.length; b += 1) {
        const pa = baPose(live[a]);
        const pb = baPose(live[b]);
        worst = Math.min(worst, Math.hypot(pa.x - pb.x, pa.y - pb.y));
      }
    }
    baStep(s, 1 / 120);
  }
  assert.ok(worst > 14, `two items came within ${worst.toFixed(1)} points`);
  assert.equal(s.count, 4);
});

test('every tap in a burst eventually lands', () => {
  const s = baCreate();
  for (let i = 0; i < 6; i += 1) {
    baAdd(s, i);
    baStep(s, 1 / 60);
  }
  run(s, 3);
  assert.equal(s.count, 6);
  assert.equal(s.flights.length, 0);
  assert.deepEqual(s.out, BA_PRODUCTS.map(() => 0));
});

test('the list scrolls with momentum and stops at the end', () => {
  const s = baCreate();
  baScrollBegin(s, 300);
  baScrollTo(s, 120);
  assert.equal(s.scrollY, 180);
  baScrollEnd(s, -2400);
  run(s, 3);
  assert.equal(s.scrollY, baMaxScroll());
  assert.equal(s.vel, 0);
});

test('the list rubber-bands past its ends and springs back', () => {
  const s = baCreate();
  baScrollBegin(s, 300);
  baScrollTo(s, 500);
  assert.ok(s.scrollY < 0 && s.scrollY > -120, `rubber band gave ${s.scrollY}`);
  baScrollEnd(s, 0);
  run(s, 2);
  assert.equal(s.scrollY, 0);
});

test('the wheel moves the list and the ends hold', () => {
  const s = baCreate();
  baWheel(s, 120);
  assert.equal(s.scrollY, 120);
  baWheel(s, -400);
  assert.ok(s.scrollY < 0 && s.scrollY > -120, `wheel rubber band gave ${s.scrollY}`);
  run(s, 2);
  assert.equal(s.scrollY, 0);
});

test('a fling the other way cannot scroll above the top', () => {
  const s = baCreate();
  s.scrollY = 200;
  baScrollEnd(s, 3000);
  run(s, 3);
  assert.equal(s.scrollY, 0);
});

test('scrolling the list mid-flight leaves the item in the air on its path', () => {
  const a = baCreate();
  const b = baCreate();
  baAdd(a, 0);
  baAdd(b, 0);
  run(a, 0.2);
  run(b, 0.2);
  const before = baPose(b.flights[0]);
  baScrollBegin(b, 300);
  baScrollTo(b, 120);
  baScrollEnd(b, -900);
  for (let i = 0; i < 6; i += 1) {
    baStep(a, 1 / 60);
    baStep(b, 1 / 60);
  }
  const after = baPose(b.flights[0]);
  const control = baPose(a.flights[0]);
  assert.ok(b.scrollY > 0, 'the list should have moved');
  assert.ok(Math.abs(after.x - control.x) < 1e-9, 'the scroll moved the item in the air');
  assert.ok(Math.abs(after.y - control.y) < 1e-9, 'the scroll moved the item in the air');
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) > 5, 'the flight should still be moving');
  run(a, 1.2);
  run(b, 1.2);
  assert.equal(a.count, 1);
  assert.equal(b.count, 1);
});

test('Reduce Motion counts the item without throwing it', () => {
  const s = baCreate();
  const f = baAdd(s, 2, true);
  assert.equal(f, null);
  assert.equal(s.flights.length, 0);
  assert.equal(s.count, 1);
  assert.equal(s.total, 1150);
  assert.equal(s.out[2], 0);
});

test('the total is the sum of what landed', () => {
  const s = baCreate();
  baAdd(s, 0);
  baAdd(s, 2);
  baAdd(s, 7);
  run(s, 3);
  assert.equal(s.count, 3);
  assert.equal(s.total, 680 + 1150 + 260);
  assert.equal(baMoney(s.total), '\u20b92,090');
});

test('money reads in lakh grouping', () => {
  assert.equal(baMoney(0), '\u20b90');
  assert.equal(baMoney(260), '\u20b9260');
  assert.equal(baMoney(2400), '\u20b92,400');
  assert.equal(baMoney(125000), '\u20b91,25,000');
});

test('the same inputs give the same scene', () => {
  const build = () => {
    const s = baCreate();
    baAdd(s, 3);
    baStep(s, 1 / 60);
    baAdd(s, 5);
    run(s, 0.4);
    return JSON.stringify(baScene(s).marks);
  };
  assert.equal(build(), build());
});

test('the scene draws the list, the basket and the count', () => {
  const s = baCreate();
  baAdd(s, 0);
  run(s, 1.5);
  const { marks, count } = baScene(s);
  assert.equal(count, 1);
  assert.ok(marks.length > 30);
  const texts = textsOf(marks);
  for (const p of BA_PRODUCTS.slice(0, 5)) assert.ok(texts.includes(p.name), `${p.name} missing`);
  assert.ok(texts.includes('Add'));
  assert.ok(texts.includes('1'));
  assert.ok(baDescribe(s).includes('1 item'));
});

test('the scene survives a deep scroll without drawing rows off the card', () => {
  const s = baCreate();
  s.scrollY = baMaxScroll();
  const { marks } = baScene(s);
  const names = textsOf(marks);
  assert.ok(!names.includes(BA_PRODUCTS[0].name), 'the first row should be scrolled away');
  assert.ok(names.includes(BA_PRODUCTS[7].name), 'the last row should be in view');
});

test('the drawn basket keeps the current catch target and count badge placement', () => {
  const s = baCreate();
  baAdd(s, 0, true);
  const sceneMarks = baScene(s).marks;
  const flatten = (marks) => marks.flatMap((m) => [m, ...(m.k === 'group' ? flatten(m.marks) : [])]);
  const marks = flatten(sceneMarks);
  assert.equal(BA_MOUTH_AT.x, 291.24);
  assert.equal(BA_MOUTH_AT.y, 410.16);
  const basket = sceneMarks.find((m) => m.k === 'group' && m.marks.some((child) => child.k === 'path' && child.d.startsWith('M259 398')));
  assert.ok(basket, 'the basket should have a drawn body path');
  const basketPaths = basket.marks.filter((m) => m.k === 'path');
  assert.ok(basketPaths.some((m) => m.d.startsWith('M259 398') && m.d.includes('C262 414') && m.d.includes('L324 448') && typeof m.fill === 'object'), 'the basket body should be filled');
  assert.ok(basketPaths.some((m) => m.d.startsWith('M257 398') && m.fill === '#bb8550'), 'the basket rim should be drawn');
  assert.ok(marks.some((m) => m.k === 'circ' && m.x === 326 && m.y === 386), 'the count badge position should stay fixed');
  assert.ok(!marks.some((m) => m.k === 'img' && m.src === 'basket'), 'the basket should not load a photograph');
});

test('the Add pill is inside the row at every index', () => {
  for (let i = 0; i < BA_PRODUCTS.length; i += 1) {
    assert.ok(BA_ADD_X + 62 <= BA_W);
    assert.equal(baAddRect(i).x, BA_ADD_X);
  }
});
