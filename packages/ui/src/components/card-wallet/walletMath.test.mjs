import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CW_CARD_H,
  CW_CARD_W,
  CW_H,
  CW_POCKET,
  CW_PIVOT,
  CW_STACK_STEP,
  CW_W,
  cwCreate,
  cwDrag,
  cwGrab,
  cwHomePose,
  cwPick,
  cwRelease,
  cwReset,
  cwRun,
  cwScene,
  cwStep,
  cwToggle,
  cwIsOpen,
  cwFanPose,
} from './walletMath.ts';

const near = (a, b, eps) => Math.abs(a - b) <= eps;

// The visible part of a card in the fan, found by scanning around its home pose.
// Cards are drawn back to front, so a covered centre is not a grab point.
function grabPoint(sim, i) {
  const home = cwFanPose(sim, i);
  for (let r = 0; r <= 90; r += 3) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) {
      const x = home.x + Math.cos(a) * r;
      const y = home.y + Math.sin(a) * r;
      if (cwPick(sim, x, y) === i) return { x, y };
    }
  }
  return null;
}

test('a fresh wallet is a closed stack', () => {
  const sim = cwCreate();
  assert.equal(sim.cards.length, 5);
  assert.ok(sim.open < 1e-6);
  assert.ok(!cwIsOpen(sim));
  for (let i = 0; i < sim.cards.length; i++) {
    const card = sim.cards[i];
    assert.ok(near(card.x, CW_PIVOT.x, 1e-6));
    assert.ok(near(card.y, CW_POCKET.y - i * 3.2, 1e-6));
    assert.ok(near(card.rot, 0, 1e-6));
  }
});

test('tapping opens the fan and the cards take their fan poses', () => {
  const sim = cwCreate();
  cwToggle(sim);
  assert.ok(cwIsOpen(sim));
  cwRun(sim, 1.2);
  assert.ok(sim.open > 0.98);
  for (let i = 0; i < sim.cards.length; i++) {
    const home = cwFanPose(sim, i);
    assert.ok(near(sim.cards[i].x, home.x, 0.6), `card ${i} x ${sim.cards[i].x} vs ${home.x}`);
    assert.ok(near(sim.cards[i].y, home.y, 0.6));
    assert.ok(near(sim.cards[i].rot, home.rot, 0.01));
  }
});

test('the fan is symmetric and ordered', () => {
  const sim = cwCreate();
  cwToggle(sim);
  cwRun(sim, 1.2);
  const n = sim.cards.length;
  for (let i = 0; i < n; i++) {
    assert.ok(near(sim.cards[i].rot, -sim.cards[n - 1 - i].rot, 1e-6));
    if (i > 0) assert.ok(sim.cards[i].x > sim.cards[i - 1].x, 'cards fan left to right');
  }
  assert.ok(near(sim.cards[Math.floor(n / 2)].rot, 0, 1e-6));
});

test('the drag carries the pose, the lift and the turn together', () => {
  const sim = cwCreate();
  cwToggle(sim);
  cwRun(sim, 1.2);
  const home = cwFanPose(sim, 4);
  const i = cwGrab(sim, home.x, home.y);
  assert.ok(i >= 0);
  const card = sim.cards[i];
  assert.equal(sim.selected, i);
  cwDrag(sim, home.x, home.y);
  assert.ok(card.lift < 0.05, 'no drag means no lift');
  assert.ok(card.turn < 1e-9, 'no drag means no turn');
  cwDrag(sim, home.x, home.y - 40);
  const lift40 = card.lift;
  const turn40 = card.turn;
  assert.ok(lift40 > 0.4 && lift40 < 0.7, `lift at 40 px was ${lift40}`);
  assert.ok(turn40 > 0 && turn40 < 0.2, `turn at 40 px was ${turn40}`);
  cwDrag(sim, home.x, home.y - 90);
  assert.ok(card.lift > 0.95);
  assert.ok(card.turn > 0.55, `turn at 90 px was ${card.turn}`);
  cwDrag(sim, home.x, home.y - 140);
  assert.ok(near(card.turn, 1, 1e-6));
});

test('the turn rides the gesture and does not animate on its own', () => {
  const sim = cwCreate();
  cwToggle(sim);
  cwRun(sim, 1.2);
  const home = cwFanPose(sim, 2);
  const spot = grabPoint(sim, 2);
  assert.ok(spot, 'card 2 has an exposed part');
  const i = cwGrab(sim, spot.x, spot.y);
  assert.equal(i, 2);
  cwDrag(sim, home.x + 10, home.y - 70);
  const turn = sim.cards[i].turn;
  assert.ok(turn > 0.3, `turn was ${turn}`);
  for (let k = 0; k < 30; k++) cwStep(sim, 1 / 60);
  assert.ok(near(sim.cards[i].turn, turn, 1e-9), 'holding still must hold the turn');
});

test('releasing springs the card back into the fan', () => {
  const sim = cwCreate();
  cwToggle(sim);
  cwRun(sim, 1.2);
  const home = cwFanPose(sim, 4);
  cwGrab(sim, home.x, home.y);
  cwDrag(sim, home.x + 30, home.y - 110);
  cwRelease(sim);
  cwRun(sim, 1.4);
  const card = sim.cards[4];
  assert.ok(near(card.x, home.x, 0.8));
  assert.ok(near(card.y, home.y, 0.8));
  assert.ok(near(card.lift, 0, 0.02));
  assert.ok(near(card.turn, 0, 0.02));
});

test('the pick takes the topmost card and misses outside', () => {
  const sim = cwCreate();
  assert.equal(cwPick(sim, CW_PIVOT.x, CW_POCKET.y), 0);
  assert.equal(cwPick(sim, 4, 4), -1);
  cwToggle(sim);
  cwRun(sim, 1.2);
  for (let i = 0; i < sim.cards.length; i++) {
    const spot = grabPoint(sim, i);
    assert.ok(spot, `card ${i} has an exposed part to grab`);
    assert.equal(cwPick(sim, spot.x, spot.y), i);
  }
});

test('the pick follows the paint order, not the nearest centre', () => {
  const sim = cwCreate();
  // (160, 250) is inside every card of the closed stack and nearest card 4 by
  // centre, but card 0 is drawn last, so card 0 is the one you can see there.
  assert.equal(cwPick(sim, 160, 250), 0);
  // The top edge of the stack is card 4's alone, so that part picks card 4.
  const stackTop = CW_POCKET.y - (sim.cards.length - 1) * CW_STACK_STEP - CW_CARD_H / 2 + 2;
  assert.equal(cwPick(sim, 160, stackTop), 4);
  const scene = cwScene(sim);
  assert.equal(scene.order[scene.order.length - 1], 0);
});

test('the grabbed card is drawn last and the stack is drawn back to front', () => {
  const sim = cwCreate();
  const closed = cwScene(sim);
  assert.deepEqual(closed.order, [4, 3, 2, 1, 0]);
  cwToggle(sim);
  cwRun(sim, 1.2);
  const spot = grabPoint(sim, 1);
  assert.ok(spot);
  cwGrab(sim, spot.x, spot.y);
  const dragged = cwScene(sim);
  assert.equal(dragged.order[dragged.order.length - 1], 1);
  assert.equal(dragged.order.length, 5);
});

test('the wallet settles inside the card, closed and open', () => {
  const sim = cwCreate();
  for (const open of [false, true]) {
    if (open) cwToggle(sim);
    cwRun(sim, 1.2);
    for (const card of sim.cards) {
      assert.ok(card.x - CW_CARD_W / 2 >= -2, 'left edge inside');
      assert.ok(card.x + CW_CARD_W / 2 <= CW_W + 2, 'right edge inside');
      assert.ok(card.y - CW_CARD_H / 2 >= -2, 'top edge inside');
      assert.ok(card.y + CW_CARD_H / 2 <= CW_H + 2, 'bottom edge inside');
    }
  }
});

test('the same steps give the same picture', () => {
  const a = cwCreate();
  const b = cwCreate();
  for (const sim of [a, b]) {
    cwToggle(sim);
    cwRun(sim, 0.4);
    cwGrab(sim, cwFanPose(sim, 3).x, cwFanPose(sim, 3).y);
    cwDrag(sim, 190, 150);
    cwRelease(sim);
    cwRun(sim, 0.5);
  }
  a.cards.forEach((card, i) => assert.ok(near(card.x, b.cards[i].x, 1e-9)));
});

test('reset closes the wallet and drops the grab', () => {
  const sim = cwCreate();
  cwToggle(sim);
  cwRun(sim, 1);
  cwGrab(sim, cwFanPose(sim, 2).x, cwFanPose(sim, 2).y);
  cwDrag(sim, 150, 120);
  cwReset(sim);
  assert.equal(sim.grabbed, -1);
  assert.equal(sim.selected, 0);
  assert.ok(sim.open < 1e-6);
  assert.ok(near(sim.cards[0].x, CW_PIVOT.x, 1e-6));
});

test('every mark stays on the card at rest', () => {
  const sim = cwCreate();
  cwRun(sim, 0.6);
  const { marks } = cwScene(sim);
  assert.ok(marks.length > 60);
  for (const m of marks) {
    if (m.xf) continue;
    if (m.k === 'rect') {
      assert.ok(m.x >= -1 && m.x + m.w <= CW_W + 1);
      assert.ok(m.y >= -1 && m.y + m.h <= CW_H + 1);
    }
  }
});

test('the home pose moves with the fan and the card count', () => {
  const sim = cwCreate(3);
  assert.equal(sim.cards.length, 3);
  const closed = cwHomePose(sim, 1);
  assert.ok(near(closed.rot, 0, 1e-9));
  sim.open = 1;
  const open = cwHomePose(sim, 1);
  assert.ok(near(open.rot, 0, 1e-9), 'the middle card of three sits upright');
  assert.ok(open.y < closed.y, 'the fan lifts the cards above the stack');
});
