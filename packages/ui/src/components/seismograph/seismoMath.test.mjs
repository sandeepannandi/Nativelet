import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SS_DRUM,
  SS_GAIN,
  SS_PAPER_SPEEDS,
  SS_PEN_Y,
  SS_PEN_MAX,
  SS_WN,
  SS_X_MAX,
  SS_ZETA,
  ssAngle,
  ssCreate,
  ssNewSheet,
  ssPaperSpeed,
  ssPenTravel,
  ssReleaseFinger,
  ssSetFinger,
  ssSetPaper,
  ssStep,
  ssTracePoint,
  ssWindowSeconds,
} from './seismoMath.ts';

const DT = 1 / 60;

/** Shake the plinth at one frequency and report how the mass answered. */
function shake({ hz, amp, seconds = 40, from = 12, paper = 1 }) {
  const s = ssCreate();
  ssSetPaper(s, paper);
  const steps = Math.round(seconds / DT);
  let gLo = Infinity, gHi = -Infinity, xLo = Infinity, xHi = -Infinity, peak = 0, stops = 0;
  for (let i = 0; i < steps; i++) {
    const t = i * DT;
    ssSetFinger(s, amp * Math.sin(2 * Math.PI * hz * t), 0);
    ssStep(s, DT);
    if (t >= from) {
      gLo = Math.min(gLo, s.gx); gHi = Math.max(gHi, s.gx);
      xLo = Math.min(xLo, s.x); xHi = Math.max(xHi, s.x);
      peak = Math.max(peak, Math.abs(ssPenTravel(s)));
      if (s.atStop) stops += 1;
    }
  }
  return { s, ground: gHi - gLo, mass: xHi - xLo, gain: (xHi - xLo) / (gHi - gLo), peak, stops };
}

test('below its natural frequency the instrument ignores slow drift', () => {
  const r = shake({ hz: 0.2, amp: 6 });
  assert.ok(r.gain < 0.2, `gain ${r.gain.toFixed(3)} should be small while the plinth moves ${r.ground.toFixed(1)} units`);
  assert.ok(r.ground > 10, 'the plinth really did move');
});

test('above its natural frequency the pen draws the hand one to one', () => {
  for (const hz of [2, 3, 4]) {
    const r = shake({ hz, amp: 6 });
    assert.ok(r.gain > 0.85 && r.gain < 1.2, `at ${hz} Hz gain ${r.gain.toFixed(3)} should be about 1`);
  }
});

test('at the natural frequency the trace climbs towards the damping limit', () => {
  const r = shake({ hz: SS_WN / (2 * Math.PI), amp: 6 });
  const limit = 1 / (2 * SS_ZETA);
  assert.ok(r.gain > 3, `gain ${r.gain.toFixed(2)} should climb`);
  assert.ok(r.gain < limit * 1.15, `gain ${r.gain.toFixed(2)} should not pass the damping limit ${limit.toFixed(2)}`);
});

test('the faithful band sits above the resonance, as a real instrument', () => {
  const slow = shake({ hz: 0.2, amp: 6 });
  const fast = shake({ hz: 3, amp: 6 });
  const tuned = shake({ hz: SS_WN / (2 * Math.PI), amp: 6 });
  assert.ok(slow.gain < tuned.gain && tuned.gain < fast.gain + 10, 'the peak sits between them');
  assert.ok(fast.gain > 0.85, 'fast shaking is drawn');
});

test('a strong shake at resonance drives the pen onto its stop at the paper edge', () => {
  const r = shake({ hz: SS_WN / (2 * Math.PI), amp: 12 });
  assert.ok(r.stops > 0, 'the pen should hit its stop');
  assert.ok(r.peak >= SS_PEN_MAX - 1e-9 && r.peak <= SS_PEN_MAX + 1e-9, `peak ${r.peak}`);
  assert.ok(Number.isFinite(r.s.x) && Number.isFinite(r.s.vx));
});

test('a fling cannot blow the instrument up, and it settles', () => {
  const s = ssCreate();
  ssSetFinger(s, 200, 200);
  for (let i = 0; i < 30; i++) ssStep(s, DT);
  ssReleaseFinger(s);
  let worst = 0;
  for (let i = 0; i < 600; i++) {
    ssStep(s, DT);
    worst = Math.max(worst, Math.abs(s.x), Math.abs(s.gx));
    for (const k of ['gx', 'gy', 'gvx', 'gvy', 'x', 'vx', 'y', 'vy']) {
      assert.ok(Number.isFinite(s[k]), `${k} went non-finite`);
    }
  }
  assert.ok(worst <= SS_X_MAX + 1e-9, `displacement ${worst} stayed inside its stop`);
  assert.ok(Math.abs(s.x) < 0.5 && Math.abs(s.gx) < 0.5, 'the instrument came back to rest');
});

test('a NaN from outside cannot freeze the pen', () => {
  const s = ssCreate();
  ssSetFinger(s, 5, 0);
  ssStep(s, DT);
  s.x = NaN;
  ssStep(s, DT);
  assert.ok(Number.isFinite(s.x) && Number.isFinite(s.gx));
  ssStep(s, Number.NaN);
  assert.ok(Number.isFinite(s.x));
});

test('the drum is an honest time axis: paper distance is paper speed times time', () => {
  const s = ssCreate();
  ssSetPaper(s, 1);
  for (let i = 0; i < 600; i++) ssStep(s, DT);
  const speed = ssPaperSpeed(s);
  assert.ok(Math.abs(s.paperDist - speed * s.t) < 1e-6, `${s.paperDist} vs ${speed * s.t}`);
  const newest = s.trace[s.trace.length - 1];
  assert.ok(Math.abs(ssAngle(s, newest)) < 1e-9, 'the newest sample sits under the stylus');
  const oldest = s.trace[0];
  const window = Math.PI * SS_DRUM.r;
  assert.ok(s.paperDist - oldest.s <= window + 1e-6, 'nothing older than half a turn is kept');
});

test('samples slide round the drum and leave the view at the edge', () => {
  const s = ssCreate();
  const sample = { s: 0, v: 0 };
  s.paperDist = 0;
  assert.deepEqual(ssTracePoint(s, sample), { x: SS_DRUM.x, y: SS_PEN_Y, depth: 1 });
  s.paperDist = (Math.PI * SS_DRUM.r) / 2;
  const edge = ssTracePoint(s, sample);
  assert.ok(Math.abs(edge.x - (SS_DRUM.x + SS_DRUM.r)) < 1e-6, 'a quarter turn puts it at the edge');
  s.paperDist = Math.PI * SS_DRUM.r;
  assert.equal(ssTracePoint(s, sample), null, 'half a turn and it is out of sight');
});

test('changing the drum speed rescales the time axis and keeps old paper where it was', () => {
  const s = ssCreate();
  ssSetPaper(s, 1);
  for (let i = 0; i < 300; i++) ssStep(s, DT);
  const before = s.trace[0].s;
  ssSetPaper(s, 2);
  for (let i = 0; i < 300; i++) ssStep(s, DT);
  const kept = s.trace.find((p) => Math.abs(p.s - before) < 1e-9);
  assert.ok(kept, 'the older samples keep their paper distance');
  assert.ok(ssWindowSeconds(s) < ssWindowSeconds({ ...s, paperIdx: 0 }), 'faster paper shows a shorter window');
  assert.deepEqual([...SS_PAPER_SPEEDS], [3, 6, 12]);
});

test('a fresh sheet clears the trace and the peak', () => {
  const s = ssCreate();
  ssSetFinger(s, 6, 0);
  for (let i = 0; i < 120; i++) ssStep(s, DT);
  assert.ok(s.trace.length > 0);
  ssNewSheet(s);
  assert.equal(s.trace.length, 0);
  assert.equal(s.peak, 0);
});

test('the same drive draws the same trace', () => {
  const draw = () => {
    const s = ssCreate();
    for (let i = 0; i < 240; i++) {
      ssSetFinger(s, 6 * Math.sin(2 * Math.PI * 1.1 * (i * DT)), 0);
      ssStep(s, DT);
    }
    return s.trace.map((p) => `${p.s.toFixed(6)}:${p.v.toFixed(6)}`).join('|');
  };
  assert.equal(draw(), draw());
});

test('the pen stays on its scale', () => {
  assert.ok(Math.abs(ssPenTravel({ x: 1e6 })) <= SS_PEN_MAX);
  assert.ok(Math.abs(ssPenTravel({ x: -1e6 })) <= SS_PEN_MAX);
  assert.ok(Math.abs(ssPenTravel({ x: 10 }) - 10 * SS_GAIN) < 1e-9);
});
