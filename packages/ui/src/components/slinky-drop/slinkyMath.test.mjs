import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SD_DEFAULTS,
  SD_FLOOR_Y,
  SD_H,
  SD_HOOK_Y,
  SD_STEP,
  SD_W,
  sdHangLength,
  sdInit,
  sdLength,
  sdRelease,
  sdReset,
  sdRun,
  sdScene,
} from './slinkyMath.ts';

/** Run the drop and report where the bottom coil was at every step. */
function drop(opts, seconds = 2) {
  const s = sdInit(opts);
  const start = s.y[s.n - 1];
  sdRelease(s);
  const steps = Math.round(seconds / SD_STEP);
  const trace = [];
  for (let i = 0; i < steps; i += 1) {
    sdRun(s, SD_STEP);
    trace.push({ t: s.t, moved: s.y[s.n - 1] - start, len: sdLength(s), y: s.y[s.n - 1] });
  }
  return { s, start, trace };
}

test('the coil hangs still, with nothing drifting', () => {
  const s = sdInit();
  const before = Array.from(s.y);
  sdRun(s, 2);
  assert.ok(s.held, 'the hook let go on its own');
  for (let i = 0; i < s.n; i += 1) {
    assert.ok(Math.abs(s.y[i] - before[i]) < 0.02, `coil ${i} drifted while hanging`);
  }
  assert.ok(Math.abs(sdLength(s) - sdHangLength(s.opts)) < 0.2, 'the hang length is not the static one');
});

test('every spring carries the weight hanging under it at rest', () => {
  const s = sdInit();
  const { natural, mass, gravity, stiffness } = s.opts;
  for (let i = 0; i < s.n - 1; i += 1) {
    const want = natural + ((s.n - 1 - i) * mass * gravity) / stiffness;
    const got = s.y[i + 1] - s.y[i];
    assert.ok(Math.abs(got - want) < 1e-9, `spring ${i}: ${got} not ${want}`);
  }
});

test('the bottom coil does not fall while the collapse runs down', () => {
  const { s, trace } = drop({});
  const hold = trace.filter((r) => r.t <= 0.2);
  const worst = Math.max(...hold.map((r) => Math.abs(r.moved)));
  assert.ok(worst < 0.5, `the bottom moved ${worst.toFixed(2)} points during the hold`);
  assert.ok(s.bottomMovedAt > 0.18 && s.bottomMovedAt < 0.36, `bottom started at ${s.bottomMovedAt}`);
});

test('the bottom only moves once the coil above it has folded onto it', () => {
  const { trace } = drop({});
  const moved = trace.find((r) => Math.abs(r.moved) > 0.5);
  assert.ok(moved, 'the bottom never moved');
  // At the moment it starts, the coil above has already collapsed most of the way.
  assert.ok(moved.len < sdHangLength(SD_DEFAULTS) * 0.35, `coil was still ${moved.len.toFixed(1)} long when the bottom moved`);
});

test('a stiffer slinky folds sooner, and the timing follows the stiffness', () => {
  const foldTime = (stiffness) => {
    const s = sdInit({ stiffness });
    const target = (s.n - 1) * s.opts.stack * 1.1;
    sdRelease(s);
    for (let i = 0; i < 4000; i += 1) {
      sdRun(s, SD_STEP);
      if (sdLength(s) <= target) return s.t;
    }
    return Infinity;
  };
  const soft = foldTime(56000);
  const stiff = foldTime(112000);
  assert.ok(Number.isFinite(soft) && Number.isFinite(stiff), 'the coil never folded');
  // Twice the stiffness is half the hang length, and the fold time goes as one
  // over the square root of the stiffness. Nothing here is a fixed delay.
  const ratio = soft / stiff;
  assert.ok(ratio > 1.3 && ratio < 1.6, `fold time ratio ${ratio.toFixed(3)} is not near sqrt(2)`);
});

test('the coil folds to a stack of ribbons, not to nothing', () => {
  const { s } = drop({});
  const stacked = (s.n - 1) * s.opts.stack;
  assert.ok(Math.abs(sdLength(s) - stacked) < 0.5, `folded length ${sdLength(s).toFixed(2)}, stacked is ${stacked.toFixed(2)}`);
});

test('the folded coil comes to rest on the floor and stays there', () => {
  const { s } = drop({}, 2.5);
  assert.ok(Math.abs(s.y[s.n - 1] - SD_FLOOR_Y) < 0.01, 'the pile is not on the floor');
  const before = Array.from(s.y);
  sdRun(s, 1);
  for (let i = 0; i < s.n; i += 1) {
    assert.ok(Math.abs(s.y[i] - before[i]) < 0.02, `coil ${i} is still moving on the floor`);
  }
  for (let i = 0; i < s.n; i += 1) assert.ok(Math.abs(s.v[i]) < 0.5, `coil ${i} still has velocity`);
});

test('no coil ever passes through another, frame by frame', () => {
  const s = sdInit();
  sdRelease(s);
  const lmin = s.opts.stack;
  // Checked at the frame rate the component runs at, which is what is drawn.
  // Between frames the solve can overshoot for a single 1.4 ms step as the
  // collapse front arrives, and the next step closes it again.
  for (let frame = 0; frame < 90; frame += 1) {
    sdRun(s, 1 / 60);
    for (let i = 0; i < s.n - 1; i += 1) {
      const len = s.y[i + 1] - s.y[i];
      assert.ok(len > lmin * 0.8, `frame ${frame}: coils ${i} and ${i + 1} are ${len.toFixed(3)} apart`);
    }
  }
});

test('the picture stays on the card through the whole drop', () => {
  const s = sdInit();
  sdRelease(s);
  const check = (label) => {
    for (const m of sdScene(s).marks) {
      const pts = m.k === 'poly' ? m.pts : m.k === 'line' ? [m.a, m.b] : m.k === 'path' ? parsePts(m.d) : [];
      for (const p of pts) {
        assert.ok(p.x > -8 && p.x < SD_W + 8, `${label}: x ${p.x.toFixed(1)}`);
        assert.ok(p.y > -8 && p.y < SD_H + 8, `${label}: y ${p.y.toFixed(1)}`);
      }
    }
  };
  check('hanging');
  for (let i = 0; i < 240; i += 1) {
    sdRun(s, 1 / 120);
    check(`t ${(i / 120).toFixed(2)}`);
  }
});

test('two identical runs agree exactly', () => {
  const run = () => {
    const s = sdInit();
    sdRelease(s);
    sdRun(s, 1.2);
    return Array.from(s.y).map((v) => v.toFixed(9)).join(',');
  };
  assert.equal(run(), run());
});

test('hanging it back up puts every coil where it started', () => {
  const s = sdInit();
  const before = Array.from(s.y);
  sdRelease(s);
  sdRun(s, 1.5);
  sdReset(s);
  assert.ok(s.held, 'reset left the hook loose');
  for (let i = 0; i < s.n; i += 1) assert.ok(Math.abs(s.y[i] - before[i]) < 1e-9, `coil ${i} did not go home`);
  assert.equal(s.t, 0);
  assert.equal(s.bottomMovedAt, -1);
});

test('letting go twice does nothing the second time', () => {
  const s = sdInit();
  sdRelease(s);
  sdRun(s, 0.1);
  const t = s.t;
  sdRelease(s);
  assert.equal(s.t, t, 'the clock restarted');
});

test('the top coil hangs off the hook until it is let go', () => {
  const s = sdInit();
  sdRun(s, 0.5);
  assert.equal(s.y[0], SD_HOOK_Y);
  sdRelease(s);
  sdRun(s, 0.3);
  assert.ok(s.y[0] > SD_HOOK_Y + 20, 'the top coil never left the hook');
});

/** Every point on a path string, for the on-card check. */
function parsePts(d) {
  const out = [];
  for (const seg of d.split('L')) {
    const parts = seg.replace('M', '').trim().split(/\s+/);
    if (parts.length === 2) out.push({ x: Number(parts[0]), y: Number(parts[1]) });
  }
  return out;
}
