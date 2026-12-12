import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BS_BOOKS,
  BS_H,
  BS_W,
  HOVER_Z,
  PRESENT_YAW,
  PULL_MAX,
  REST_Z,
  bsBox,
  bsClearZ,
  bsDrag,
  bsGrab,
  bsHover,
  bsInit,
  bsPick,
  bsRelease,
  bsReset,
  bsScene,
  bsSettle,
  bsSlots,
  bsStep,
} from './shelfMath.ts';

const find = (s, i) => {
  for (let x = 4; x < BS_W - 4; x += 1) {
    for (let y = 150; y < 420; y += 2) if (bsPick(s, x, y) === i) return { x, y };
  }
  return null;
};

test('the row is nine books, shoulder to shoulder, inside the card', () => {
  const slots = bsSlots();
  assert.equal(slots.length, 9);
  assert.equal(BS_BOOKS.length, 9);
  for (let i = 1; i < slots.length; i += 1) assert.ok(slots[i].x0 > slots[i - 1].x1, 'slots overlap');
  assert.ok(slots[0].x0 > -128 && slots[slots.length - 1].x1 < 128);
});

test('at rest every book is home and upright', () => {
  const s = bsInit();
  bsSettle(s, 1);
  for (const b of s.book) {
    assert.ok(Math.abs(b.z) < 0.01, `z ${b.z}`);
    assert.ok(Math.abs(b.yaw) < 1e-6, `yaw ${b.yaw}`);
  }
});

test('hovering a spine lifts that book out and it settles back', () => {
  const s = bsInit();
  bsSettle(s, 0.5);
  const at = find(s, 3);
  assert.ok(at, 'no pointer spot on book 3');
  bsHover(s, at.x, at.y);
  bsSettle(s, 1.2);
  assert.ok(s.book[3].z > HOVER_Z * 0.8, `hover lift ${s.book[3].z}`);
  assert.ok(s.book[3].tilt > 0.02, `hover tilt ${s.book[3].tilt}`);
  bsHover(s, 2, 2);
  bsSettle(s, 1.5);
  assert.ok(s.book[3].z < 0.6, `back home ${s.book[3].z}`);
});

test('any book can be taken hold of, not just one', () => {
  for (const i of [0, 4, 8]) {
    const s = bsInit();
    bsSettle(s, 0.4);
    const at = find(s, i);
    assert.ok(at, `no pointer spot on book ${i}`);
    assert.equal(bsGrab(s, at.x, at.y), i);
    assert.equal(s.held, i);
    bsDrag(s, at.x, at.y + 60);
    assert.ok(s.book[i].z > 40, `pull on book ${i}: ${s.book[i].z}`);
    bsRelease(s);
    assert.equal(s.held, -1);
  }
});

test('a book let go clear of the row stays out and turns its cover to the viewer', () => {
  const s = bsInit();
  bsSettle(s, 0.4);
  const at = find(s, 4);
  bsGrab(s, at.x, at.y);
  bsDrag(s, at.x, at.y + 100);
  bsRelease(s);
  assert.ok(s.book[4].z > bsClearZ(BS_BOOKS[4]), 'not clear when released');
  bsSettle(s, 2.5);
  assert.ok(s.book[4].out, 'did not latch out');
  assert.ok(Math.abs(s.book[4].yaw - PRESENT_YAW) < 0.05, `yaw ${s.book[4].yaw}`);
  assert.ok(Math.abs(s.book[4].z - REST_Z) < 1.5, `rest z ${s.book[4].z}`);
});

test('a book let go while still in the row slides back and stays shut', () => {
  const s = bsInit();
  bsSettle(s, 0.4);
  const at = find(s, 4);
  bsGrab(s, at.x, at.y);
  bsDrag(s, at.x, at.y + 12);
  bsRelease(s);
  bsHover(s, -50, -50);
  assert.ok(!s.book[4].out, 'should not latch out');
  bsSettle(s, 2);
  assert.ok(s.book[4].z < 1, `z ${s.book[4].z}`);
  assert.ok(Math.abs(s.book[4].yaw) < 0.02, `yaw ${s.book[4].yaw}`);
});

test('a presented book goes back in the row when it is pushed home', () => {
  const s = bsInit();
  bsSettle(s, 0.4);
  const at = find(s, 6);
  bsGrab(s, at.x, at.y);
  bsDrag(s, at.x, at.y + 100);
  bsRelease(s);
  bsSettle(s, 2);
  assert.ok(s.book[6].out);
  const spot = find(s, 6) ?? { x: at.x, y: at.y };
  bsGrab(s, spot.x, spot.y);
  bsDrag(s, spot.x, spot.y - 140);
  bsRelease(s);
  bsHover(s, -50, -50);
  bsSettle(s, 2.5);
  assert.ok(!s.book[6].out, 'still out after pushing home');
  assert.ok(s.book[6].z < 1.5, `z ${s.book[6].z}`);
  assert.ok(Math.abs(s.book[6].yaw) < 0.05, `yaw ${s.book[6].yaw}`);
});

test('the neighbours close the gap and open it again', () => {
  const s = bsInit();
  bsSettle(s, 0.4);
  const at = find(s, 4);
  bsGrab(s, at.x, at.y);
  bsDrag(s, at.x, at.y + 100);
  bsRelease(s);
  bsSettle(s, 2.5);
  assert.ok(s.off[3] > 4, `left neighbour ${s.off[3]}`);
  assert.ok(s.off[5] < -4, `right neighbour ${s.off[5]}`);
  const spot = find(s, 4) ?? at;
  bsGrab(s, spot.x, spot.y);
  bsDrag(s, spot.x, spot.y - 140);
  bsRelease(s);
  bsSettle(s, 3);
  assert.ok(Math.abs(s.off[3]) < 0.6 && Math.abs(s.off[5]) < 0.6, `row did not close: ${s.off[3]} ${s.off[5]}`);
});

test('nothing jitters or leaves its limits, at the drag extremes too', () => {
  const s = bsInit();
  bsSettle(s, 0.4);
  const at = find(s, 2);
  bsGrab(s, at.x, at.y);
  for (const dy of [0, 400, -400, 120, -50, 0]) {
    bsDrag(s, at.x, at.y + dy);
    bsSettle(s, 0.5);
    assert.ok(s.book[2].z >= 0 && s.book[2].z <= PULL_MAX, `z out of limits ${s.book[2].z}`);
  }
  bsRelease(s);
  bsSettle(s, 3);
  for (const b of s.book) {
    assert.ok(Math.abs(b.vz) < 0.5, `vz ${b.vz}`);
    assert.ok(Math.abs(b.vyaw) < 0.05, `vyaw ${b.vyaw}`);
    assert.ok(Math.abs(b.vtilt) < 0.02, `vtilt ${b.vtilt}`);
  }
});

test('two identical runs agree exactly', () => {
  const run = () => {
    const s = bsInit();
    bsSettle(s, 0.4);
    const at = find(s, 5);
    bsGrab(s, at.x, at.y);
    bsDrag(s, at.x, at.y + 90);
    bsRelease(s);
    bsSettle(s, 2);
    return JSON.stringify(s.book.map((b) => [b.z, b.yaw, b.tilt]));
  };
  assert.equal(run(), run());
});

test('every book presents its own real cover when it is pulled out', () => {
  for (let i = 0; i < BS_BOOKS.length; i += 1) {
    const s = bsInit();
    bsSettle(s, 0.4);
    const at = find(s, i);
    assert.ok(at, `no pointer spot on book ${i}`);
    bsGrab(s, at.x, at.y);
    bsDrag(s, at.x, at.y + 110);
    bsRelease(s);
    bsSettle(s, 2.5);
    const marks = bsScene(s);
    // The board wears the edition's own jacket, so the cover is a picture
    // rather than type, and it is that book's picture, not its neighbour's.
    // At rest a book seen from the side shows a sliver of its own cover, so
    // the presented one is the picture with a face wide enough to read.
    const mine = marks.filter((m) => m.k === 'img' && m.src === BS_BOOKS[i].id);
    assert.ok(mine.length >= 1, `book ${i} shows no cover at all`);
    const face = mine.find((m) => Math.hypot(m.pts[1].x - m.pts[0].x, m.pts[1].y - m.pts[0].y) > 40);
    assert.ok(face, `book ${i} does not turn its cover to the viewer`);
    assert.equal(face.pts.length, 4, `book ${i} cover is not a four-cornered face`);
  }
});

test('every book carries its title on its spine at rest', () => {
  const s = bsInit();
  bsSettle(s, 1);
  const marks = bsScene(s);
  for (const b of BS_BOOKS) {
    const titles = marks.filter((m) => m.k === 'text' && m.text === b.title);
    assert.equal(titles.length, 1, `${b.id} spine type: ${titles.length}`);
    // Spine type runs up the spine, so it is turned a quarter turn on the card.
    assert.ok(Math.abs(Math.abs(titles[0].rot ?? 0) - Math.PI / 2) < 0.35, `${b.id} spine type is not turned on the spine`);
  }
});

test('the picture stays on the card in every pose', () => {
  const check = (s, label) => {
    for (const m of bsScene(s)) {
      const pts = m.k === 'poly' || m.k === 'img' ? m.pts : m.k === 'line' ? [m.a, m.b] : [{ x: m.x, y: m.y }];
      for (const p of pts) {
        assert.ok(p.x > -2 && p.x < BS_W + 2, `${label}: x ${p.x.toFixed(1)}`);
        assert.ok(p.y > -2 && p.y < BS_H + 2, `${label}: y ${p.y.toFixed(1)}`);
      }
    }
  };
  const rest = bsInit();
  bsSettle(rest, 1);
  check(rest, 'rest');
  for (let i = 0; i < BS_BOOKS.length; i += 1) {
    const s = bsInit();
    bsSettle(s, 0.4);
    const at = find(s, i);
    bsHover(s, at.x, at.y);
    bsSettle(s, 1.2);
    check(s, `hover ${i}`);
    bsGrab(s, at.x, at.y);
    bsDrag(s, at.x, at.y + 110);
    bsRelease(s);
    bsSettle(s, 2.5);
    check(s, `present ${i}`);
  }
});

test('reset puts the shelf back', () => {
  const s = bsInit();
  bsSettle(s, 0.4);
  const at = find(s, 1);
  bsGrab(s, at.x, at.y);
  bsDrag(s, at.x, at.y + 120);
  bsRelease(s);
  bsSettle(s, 2);
  assert.ok(s.book[1].out);
  bsReset(s);
  bsSettle(s, 1);
  for (const b of s.book) {
    assert.ok(b.z < 0.01 && !b.out, 'reset left a book out');
  }
  assert.equal(s.held, -1);
});

test('a book only moves when it is the one under the pointer', () => {
  const s = bsInit();
  bsSettle(s, 0.4);
  const at = find(s, 7);
  bsGrab(s, at.x, at.y);
  bsDrag(s, at.x, at.y + 80);
  bsSettle(s, 0.6);
  for (let i = 0; i < s.book.length; i += 1) {
    if (i === 7) continue;
    assert.ok(s.book[i].z < 0.01, `book ${i} moved on its own: ${s.book[i].z}`);
  }
  const box = bsBox(s, 7);
  assert.ok(box.w > 10 && box.h > 20);
});

test('stepping is frame-rate independent enough to land in the same place', () => {
  const a = bsInit();
  const b = bsInit();
  for (let i = 0; i < 240; i += 1) bsStep(a, 1 / 240);
  for (let i = 0; i < 60; i += 1) bsStep(b, 1 / 60);
  assert.ok(Math.abs(a.book[0].z - b.book[0].z) < 1e-9);
  assert.ok(Math.abs(a.t - b.t) < 1e-9);
});
