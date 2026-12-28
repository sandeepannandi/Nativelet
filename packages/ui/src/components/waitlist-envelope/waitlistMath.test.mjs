import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WL_CARD_LAND_TOP,
  WL_CARD_OUT,
  WL_ENV_BOTTOM,
  WL_ENV_TOP,
  WL_H,
  WL_SEAL_X,
  WL_SEAL_Y,
  WL_W,
  wlAccepted,
  wlCreate,
  wlDescribe,
  wlName,
  wlRejected,
  wlReset,
  wlScene,
  wlStep,
  wlSubmit,
  wlType,
  wlValid,
} from './waitlistMath.ts';

const ADDRESS = 'ada.lovelace@example.dev';

function run(sim, seconds, dt = 1 / 120) {
  let t = 0;
  while (t < seconds) {
    wlStep(sim, dt);
    t += dt;
  }
}

function pressed(address = ADDRESS) {
  const sim = wlCreate();
  wlType(sim, address);
  wlSubmit(sim);
  return sim;
}

test('an address is only an address when it really is one', () => {
  for (const good of ['a@b.co', 'ada.lovelace@example.dev', 'x_y+z@mail.example.org']) {
    assert.equal(wlValid(good), true, good);
  }
  for (const bad of ['', 'ada', 'ada@', '@example.dev', 'ada@example', 'ada@@example.dev', 'ada lovelace@example.dev', '.ada@example.dev', 'ada..b@example.dev', 'ada@example..dev', 'ada@example.d']) {
    assert.equal(wlValid(bad), false, bad);
  }
});

test('the card is named from the address', () => {
  assert.equal(wlName('ada.lovelace@example.dev'), 'Ada Lovelace');
  assert.equal(wlName('grace_hopper@navy.mil'), 'Grace Hopper');
  assert.equal(wlName('@'), 'there');
});

test('an empty slip seals nothing and shakes', () => {
  const sim = wlCreate();
  assert.equal(wlSubmit(sim), false);
  assert.equal(sim.phase, 'idle');
  assert.equal(sim.error, 'empty');
  assert.ok(sim.shake > 5);
});

test('a slip that is not an address seals nothing', () => {
  const sim = wlCreate();
  wlType(sim, 'ada@lovelace');
  assert.equal(wlSubmit(sim), false);
  assert.equal(sim.error, 'format');
  assert.equal(sim.cracked, false);
  assert.equal(sim.phase, 'idle');
});

test('a real address starts the seal and names the card', () => {
  const sim = pressed();
  assert.equal(sim.phase, 'sealing');
  assert.equal(sim.since, 0);
  assert.equal(sim.sent, ADDRESS);
});

test('the crease holds the flap shut until the seal breaks', () => {
  const sim = wlCreate();
  run(sim, 6);
  assert.ok(sim.theta < 1e-6, `theta ${sim.theta}`);
  assert.equal(sim.cracked, false);
});

test('the stamp comes down before the wax breaks', () => {
  const sim = pressed();
  run(sim, 0.22);
  assert.ok(sim.stamp > 0.95, `stamp ${sim.stamp}`);
  assert.ok(sim.press > 0.2, `press ${sim.press}`);
  assert.equal(sim.cracked, false);
});

test('the flap is carried over the crease and settles open', () => {
  const sim = pressed();
  run(sim, 1.6);
  assert.ok(sim.theta > 3.0, `theta ${sim.theta}`);
  run(sim, 3);
  assert.ok(Math.abs(Math.PI - sim.theta) < 0.12, `settled at ${sim.theta}`);
  assert.ok(sim.cracked);
});

test('the wax breaks into pieces that fall and come to rest inside the frame', () => {
  const sim = pressed();
  run(sim, 4);
  assert.equal(sim.shards.length, 3);
  for (const sh of sim.shards) {
    assert.equal(sh.rest, true);
    assert.ok(sh.x > 0 && sh.x < WL_W, `x ${sh.x}`);
    assert.ok(sh.y > WL_ENV_TOP && sh.y < WL_ENV_BOTTOM + 10, `y ${sh.y}`);
  }
});

test('the card is pushed out, slowed by friction, and stops at the lip', () => {
  const sim = pressed();
  let maxV = 0;
  let last = 0;
  let backwards = false;
  let moving = 0;
  for (let i = 0; i < 120 * 4; i++) {
    wlStep(sim, 1 / 120);
    maxV = Math.max(maxV, sim.outV);
    if (sim.out < last - 1e-9) backwards = true;
    if (sim.outV > 20) moving += 1 / 120;
    last = sim.out;
  }
  assert.equal(backwards, false, 'the card never slides back into the pocket');
  assert.ok(maxV > 100, `peak speed ${maxV}`);
  assert.ok(moving > 0.25, `slid for ${moving}s`);
  assert.equal(sim.out, WL_CARD_OUT);
});

test('the card lands face up on the envelope', () => {
  const sim = pressed();
  run(sim, 4);
  assert.equal(sim.phase, 'open');
  assert.equal(sim.landed, true);
  const top = WL_ENV_TOP + 2 - sim.out + sim.fallY;
  assert.ok(Math.abs(top - WL_CARD_LAND_TOP) < 0.5, `card top ${top}`);
});

test('the scene shows the seal until it breaks and the card only once it is out', () => {
  const idle = wlScene(wlCreate());
  const idleText = idle.filter((m) => m.k === 'text').map((m) => m.s);
  assert.ok(!idleText.some((s) => s.includes('on the list')), 'no card while the envelope is shut');

  const sealing = pressed();
  run(sealing, 0.5);
  const beforeCrack = wlScene(sealing);
  assert.ok(beforeCrack.some((m) => m.k === 'rect' && m.rad && m.x < WL_SEAL_X && m.y < WL_SEAL_Y), 'the wax is there');

  run(sealing, 2.5);
  const open = wlScene(sealing);
  const openText = open.filter((m) => m.k === 'text').map((m) => m.s);
  assert.ok(openText.some((s) => s.includes('on the list')), 'the card has come out');
  assert.ok(!open.some((m) => m.k === 'rect' && m.rad && m.w < 40), 'the seal is gone');
});

test('reduced motion reaches the same end at once', () => {
  const sim = wlCreate(true);
  wlType(sim, ADDRESS);
  wlSubmit(sim);
  assert.equal(sim.phase, 'open');
  assert.equal(sim.landed, true);
  assert.ok(Math.abs(sim.theta - Math.PI) < 1e-9);
});

test('a refused request shuts the envelope again', () => {
  const sim = pressed();
  run(sim, 0.4);
  wlRejected(sim);
  assert.equal(sim.phase, 'refused');
  assert.equal(sim.theta, 0);
  assert.equal(sim.out, 0);
  assert.ok(wlDescribe(sim).includes('stayed shut'));
});

test('a request that comes back only records the answer', () => {
  const sim = pressed();
  run(sim, 0.2);
  wlAccepted(sim);
  assert.equal(sim.accepted, true);
  assert.equal(sim.phase, 'sealing', 'the envelope still has to open');
  run(sim, 3);
  assert.equal(sim.phase, 'open');
});

test('again puts it back', () => {
  const sim = pressed();
  run(sim, 3);
  wlReset(sim);
  assert.equal(sim.phase, 'idle');
  assert.equal(sim.text, '');
  assert.equal(sim.theta, 0);
  assert.equal(sim.shards.length, 0);
});

test('a long run stays inside its bounds and stays finite', () => {
  const sim = pressed();
  run(sim, 60, 1 / 60);
  for (const v of [sim.theta, sim.omega, sim.rock, sim.out, sim.outV, sim.fallY, sim.stamp, sim.wax]) {
    assert.ok(Number.isFinite(v), 'finite');
  }
  assert.ok(sim.theta >= 0 && sim.theta <= Math.PI + 1e-9);
  assert.ok(sim.out >= 0 && sim.out <= WL_CARD_OUT);
  assert.ok(Math.abs(sim.rock) < 0.2);
  assert.ok(sim.t > 59);
  assert.ok(Math.abs(WL_H - 404) < 1e-9);
});
