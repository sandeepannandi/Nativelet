import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CS_DETENT,
  CS_DIP,
  csBearing,
  csCreate,
  csDescribe,
  csDipError,
  csDragBezel,
  csReading,
  csStep,
  csTap,
  csTilt,
  csTurn,
} from './compassMath.ts';

const run = (s, seconds, dt = 1 / 60) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) csStep(s, dt);
};

const deg = (rad) => (rad * 180) / Math.PI;

test('the card settles to north when nothing moves it', () => {
  const s = csCreate();
  run(s, 4);
  assert.ok(Math.abs(s.card) < 1e-3, `card at ${s.card}`);
  assert.ok(Math.abs(csReading(s)) < 0.1);
});

test('a tap makes the card swing past north and come back: a damped oscillator, not a snap', () => {
  const s = csCreate();
  csTap(s);
  let peak = 0;
  for (let i = 0; i < 60 * 6; i++) {
    csStep(s, 1 / 60);
    peak = Math.max(peak, Math.abs(s.card));
  }
  assert.ok(peak > 0.15, `it should swing: peak ${deg(peak).toFixed(1)} deg`);
  assert.ok(Math.abs(s.card) < 0.01 && Math.abs(s.cardV) < 0.05, 'and settle inside six seconds');
});

test('its period is two and a quarter seconds, and it rings through north on the way', () => {
  const s = csCreate();
  s.card = 0.05; // small enough to stay in the linear part of the swing
  const crossings = [];
  let prev = s.card;
  for (let i = 0; i < 60 * 8; i++) {
    csStep(s, 1 / 60);
    if (prev < 0 && s.card >= 0) crossings.push(s.t);
    prev = s.card;
  }
  assert.ok(crossings.length >= 3, `it should ring down through north more than once: ${crossings.length}`);
  const gap = crossings[1] - crossings[0];
  // 0.5 Hz undamped, and a damping ratio of 0.45 stretches the period to 2.24 s.
  assert.ok(gap > 2.0 && gap < 2.4, `period ${gap.toFixed(2)} s should sit near 2.2 s`);
});

test('the swing decays at the damping ratio it claims', () => {
  const s = csCreate();
  csTap(s);
  const first = [];
  let lastSign = 0;
  let extreme = 0;
  for (let i = 0; i < 60 * 5; i++) {
    csStep(s, 1 / 60);
    const sign = Math.sign(s.cardV);
    if (lastSign !== 0 && sign !== lastSign) {
      first.push(Math.abs(s.card));
      if (first.length >= 2) break;
    }
    lastSign = sign || lastSign;
    extreme = Math.max(extreme, Math.abs(s.card));
  }
  assert.equal(first.length, 2, 'two turning points');
  const overshoot = first[1] / first[0];
  assert.ok(overshoot > 0.1 && overshoot < 0.4, `overshoot ${(overshoot * 100).toFixed(0)}% should sit near 20%`);
});

test('the restoring torque goes as sin, so a bigger deflection is slower', () => {
  const small = csCreate();
  small.card = 0.05;
  const big = csCreate();
  big.card = 1.2;
  const firstCross = (s) => {
    for (let i = 0; i < 60 * 8; i++) {
      csStep(s, 1 / 60);
      if (s.card <= 0) return s.t;
    }
    return Infinity;
  };
  const a = firstCross(small);
  const b = firstCross(big);
  assert.ok(b > a * 1.05, `a large deflection should take longer to cross north: ${b.toFixed(2)} vs ${a.toFixed(2)} s`);
});

test('turning the case does not turn the card: the reading follows the case', () => {
  const s = csCreate();
  run(s, 3);
  csTurn(s, (90 * Math.PI) / 180);
  run(s, 4);
  assert.ok(Math.abs(s.card) < 0.02, `the card stays on north, at ${deg(s.card).toFixed(1)} deg`);
  assert.ok(Math.abs(csReading(s) - 90) < 1.5, `reading ${csReading(s).toFixed(1)} should be 90`);
});

test('the bezel snaps into two-degree detents and clicks once per step', () => {
  const s = csCreate();
  csDragBezel(s, (36.8 * Math.PI) / 180);
  assert.ok(Math.abs(deg(s.bezelTarget) - 36) < 0.01, `target ${deg(s.bezelTarget)} should snap to 36`);
  assert.equal(s.clicks, 18);
  run(s, 1);
  assert.ok(Math.abs(deg(s.bezel) - 36) < 0.2, `the bezel should spring to its detent: ${deg(s.bezel).toFixed(2)}`);
  const before = s.clicks;
  csDragBezel(s, (36 * Math.PI) / 180);
  assert.equal(s.clicks, before, 'staying in the same detent is not a click');
  csDragBezel(s, (40 * Math.PI) / 180);
  assert.equal(s.clicks, before + 2);
});

test('the marker reads the bearing it sits on', () => {
  const s = csCreate();
  run(s, 3);
  csTurn(s, (40 * Math.PI) / 180);
  csDragBezel(s, (12 * Math.PI) / 180);
  run(s, 3);
  assert.ok(Math.abs(csReading(s) - 40) < 1.5, `heading ${csReading(s).toFixed(1)}`);
  assert.ok(Math.abs(csBearing(s) - 52) < 1.5, `bearing ${csBearing(s).toFixed(1)} should be heading plus the bezel`);
});

test('the dip error is zero level, worst across the heading, and changes sign with the heel', () => {
  const s = csCreate();
  assert.equal(csDipError(s), 0);
  // Heeled to the east while pointing north: the error is at its largest.
  csTilt(s, 0.2, 0);
  run(s, 0.5);
  const across = csDipError(s);
  assert.ok(across > 0.1, `heeled across, the error should be large: ${deg(across).toFixed(1)} deg`);
  // Heeled along the heading instead: no error.
  csTilt(s, 0, 0);
  csTilt(s, 0, 0.2);
  run(s, 0.5);
  assert.ok(Math.abs(csDipError(s)) < 0.02, `heeled along the heading, error ${deg(csDipError(s)).toFixed(2)} deg`);
  // The other way, the error flips.
  csTilt(s, 0, 0);
  csTilt(s, -0.2, 0);
  run(s, 0.5);
  assert.ok(Math.abs(csDipError(s) + across) < 0.02, 'the error mirrors with the heel');
});

test('the dip error pulls the card off north and lets go when the instrument is level', () => {
  const s = csCreate();
  csTilt(s, 0.25, 0);
  run(s, 6);
  const off = Math.abs(s.card);
  assert.ok(off > 0.1, `the card should sit off north: ${deg(off).toFixed(1)} deg`);
  csTilt(s, 0, 0);
  run(s, 6);
  assert.ok(Math.abs(s.card) < 0.01, 'level again, and the card comes back to north');
});

test('the bubble runs to the high side and is overdamped', () => {
  const s = csCreate();
  csTilt(s, 0.25, 0);
  let peak = 0;
  for (let i = 0; i < 60 * 4; i++) {
    csStep(s, 1 / 60);
    peak = Math.min(peak, s.bubX);
  }
  // Heeled to the right, the right side is low, so the bubble goes left.
  assert.ok(s.bubX < -60, `bubble at ${s.bubX.toFixed(1)} should sit left of centre`);
  assert.ok(peak > s.bubX - 3, `overdamped: it should not overshoot past ${s.bubX.toFixed(1)} (peak ${peak.toFixed(1)})`);
  assert.ok(Math.abs(s.bubY) < 1, 'and stay on the axis of the heel');
});

test('the reading wraps at north instead of running past 360', () => {
  const s = csCreate();
  csTurn(s, (-10 * Math.PI) / 180);
  run(s, 3);
  assert.ok(Math.abs(csReading(s) - 350) < 1.5, `reading ${csReading(s).toFixed(1)} should be 350`);
});

test('a violent shake stays finite and settles', () => {
  const s = csCreate();
  for (let i = 0; i < 200; i++) {
    csStep(s, 0.5);
    csTurn(s, 0.3);
    csTilt(s, Math.sin(i) * 5, Math.cos(i) * 5);
  }
  assert.ok(Number.isFinite(s.card) && Number.isFinite(s.bezel) && Number.isFinite(s.bubX));
  csTilt(s, 0, 0);
  run(s, 12);
  assert.ok(Math.abs(s.card) < 0.02, `settled at ${deg(s.card).toFixed(2)} deg`);
});

test('the same inputs give the same compass', () => {
  const a = csCreate();
  const b = csCreate();
  for (const s of [a, b]) {
    csTap(s);
    csTurn(s, 0.4);
    csTilt(s, 0.1, -0.05);
    run(s, 3);
  }
  assert.equal(a.card, b.card);
  assert.equal(a.bubX, b.bubX);
  assert.equal(a.bezel, b.bezel);
});

test('the description says what the instrument reads', () => {
  const s = csCreate();
  csTurn(s, (37 * Math.PI) / 180);
  csDragBezel(s, (15 * Math.PI) / 180);
  run(s, 5);
  const said = csDescribe(s);
  assert.match(said, /Heading 03[67]°/);
  assert.match(said, /marker on 05[12]°/);
  assert.match(said, /Level\./);
  csTilt(s, 0.2, 0);
  run(s, 1);
  assert.match(csDescribe(s), /Tilted \d+°, dip error [\d.]+°\./);
});

test('the detent is two degrees and the dip is forty five', () => {
  assert.ok(Math.abs(deg(CS_DETENT) - 2) < 1e-9);
  assert.ok(Math.abs(deg(CS_DIP) - 45) < 1e-9);
});
