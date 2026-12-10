import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FE_H,
  FE_W,
  chainAt,
  createFourierEpicycles,
  defaultStroke,
  dft,
  feReplay,
  feScene,
  feSetOptions,
  feSetStroke,
  feStats,
  reconstruct,
  resampleClosed,
  selectTop,
  stepFe,
  traceCurve,
} from './fourierMath.ts';

const run = (s, sec) => {
  for (let t = 0; t < sec; t += 1 / 60) stepFe(s, 1 / 60);
};

const circle = (r, n = 128) =>
  Array.from({ length: n }, (_, i) => {
    const u = (i / n) * Math.PI * 2;
    return { x: 160 + r * Math.cos(u), y: 200 + r * Math.sin(u) };
  });

const square = (side = 120, per = 40) => {
  const pts = [];
  const corners = [
    [160 - side / 2, 200 - side / 2],
    [160 + side / 2, 200 - side / 2],
    [160 + side / 2, 200 + side / 2],
    [160 - side / 2, 200 + side / 2],
  ];
  for (let c = 0; c < 4; c += 1) {
    const a = corners[c];
    const b = corners[(c + 1) % 4];
    for (let i = 0; i < per; i += 1) {
      const u = i / per;
      pts.push({ x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u });
    }
  }
  return pts;
};

test('a drawn stroke is resampled to even arc-length steps and closes into a loop', () => {
  const smooth = Array.from({ length: 90 }, (_, i) => {
    const u = (i / 90) * Math.PI * 2;
    return { x: 160 + 120 * Math.cos(u), y: 200 + 74 * Math.sin(u) };
  });
  const curve = resampleClosed(smooth, 256);
  assert.equal(curve.length, 256);
  const gaps = [];
  for (let i = 0; i < curve.length; i += 1) {
    const a = curve[i];
    const b = curve[(i + 1) % curve.length];
    gaps.push(Math.hypot(b.x - a.x, b.y - a.y));
  }
  const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
  const worst = Math.max(...gaps.map((g) => Math.abs(g - mean)));
  assert.ok(worst / mean < 0.02, `steps should be even, worst deviation ${(worst / mean).toFixed(4)}`);

  // The default figure pinches to a point at each petal, so its chords are not
  // even, but every step still moves and the loop still closes on itself.
  const rose = resampleClosed(defaultStroke(), 256);
  assert.equal(rose.length, 256);
  assert.ok(rose.every((p, i) => Math.hypot(p.x - rose[(i + 1) % 256].x, p.y - rose[(i + 1) % 256].y) > 0.2));
});

test('the full spectrum rebuilds the path it came from', () => {
  const curve = resampleClosed(defaultStroke(), 256);
  let mx = 0;
  let my = 0;
  for (const p of curve) {
    mx += p.x;
    my += p.y;
  }
  mx /= curve.length;
  my /= curve.length;
  const centred = curve.map((p) => ({ x: p.x - mx, y: p.y - my }));
  const coeffs = dft(centred);
  let worst = 0;
  for (let i = 0; i < centred.length; i += 1) {
    const p = reconstruct(coeffs, i / centred.length);
    worst = Math.max(worst, Math.hypot(p.x - centred[i].x, p.y - centred[i].y));
  }
  assert.ok(worst < 1e-9, `round trip should be exact, worst ${worst}`);
});

test('the coefficients carry the energy of the path', () => {
  const curve = resampleClosed(defaultStroke(), 128);
  const coeffs = dft(curve);
  const energy = coeffs.reduce((s, c) => s + c.mag * c.mag, 0);
  const mean = curve.reduce((s, p) => s + p.x * p.x + p.y * p.y, 0) / curve.length;
  assert.ok(Math.abs(energy - mean) < 1e-9 * Math.max(1, mean), `Parseval: ${energy} vs ${mean}`);
});

test('a circle is one harmonic, and that harmonic is the circle', () => {
  const curve = resampleClosed(circle(70), 256);
  const coeffs = dft(curve);
  const top = selectTop(coeffs, 1)[0];
  assert.equal(Math.abs(top.k), 1);
  assert.ok(Math.abs(top.mag - 70) < 0.05, `radius should be 70, got ${top.mag}`);
  const rebuilt = traceCurve([top], 64);
  const radii = rebuilt.map((p) => Math.hypot(p.x, p.y));
  const worst = Math.max(...radii.map((r) => Math.abs(r - top.mag)));
  assert.ok(worst < 1e-6, `one epicycle draws a circle of its own radius, worst ${worst}`);
});

test('the kept harmonics come out strongest first and skip the constant term', () => {
  const s = createFourierEpicycles();
  assert.ok(s.chosen.length === s.options.harmonics, `kept ${s.chosen.length}`);
  assert.ok(s.chosen.every((c) => c.k !== 0));
  for (let i = 1; i < s.chosen.length; i += 1) assert.ok(s.chosen[i - 1].mag >= s.chosen[i].mag - 1e-12);
  assert.equal(s.coeffs.length, 512);
});

test('the chain tip is the value of the series', () => {
  const s = createFourierEpicycles();
  for (const t of [0, 0.17, 0.5, 0.83]) {
    const { tip } = chainAt(s.chosen, t, s.anchor);
    const direct = reconstruct(s.chosen, t);
    assert.ok(Math.hypot(tip.x - (direct.x + s.anchor.x), tip.y - (direct.y + s.anchor.y)) < 1e-9);
  }
});

test('the machine starts from rest and settles at its set speed', () => {
  const s = createFourierEpicycles({ spinUp: 0.6, loopsPerSecond: 0.5 });
  const before = s.phase;
  for (let i = 0; i < 6; i += 1) stepFe(s, 1 / 60);
  const early = s.phase - before;
  for (let i = 0; i < 120; i += 1) stepFe(s, 1 / 60);
  const settled = s.phase;
  for (let i = 0; i < 6; i += 1) stepFe(s, 1 / 60);
  const late = s.phase - settled;
  assert.ok(early > 0, 'it turns');
  assert.ok(late > early * 3, `the chain speeds up: ${early.toFixed(4)} then ${late.toFixed(4)}`);
  assert.ok(Math.abs(late / 0.1 - 0.5) < 0.02, `steady speed should be 0.5 loops/s, got ${(late / 0.1).toFixed(3)}`);
});

test('the trace is drawn progressively, then holds the whole path', () => {
  const s = createFourierEpicycles();
  run(s, 0.8);
  const partial = feScene(s);
  const partialPath = partial.marks.filter((m) => m.stroke === 1.5).pop();
  assert.ok(partialPath, 'a pen stroke is on screen');
  const commands = (partialPath.path.match(/L/g) || []).length;
  assert.ok(commands > 20 && commands < s.trace.length - 2, `partial trace, ${commands} of ${s.trace.length}`);
  run(s, 4);
  assert.ok(s.phase > 1, 'at least one loop done');
  const full = feScene(s);
  const fullPath = full.marks.filter((m) => m.stroke === 1.5).pop();
  assert.equal((fullPath.path.match(/L/g) || []).length, s.trace.length - 1);
});

test('a new stroke rebuilds the machine and replays from the start', () => {
  const s = createFourierEpicycles();
  run(s, 1.5);
  assert.ok(s.phase > 0.2);
  const before = s.version;
  feSetStroke(s, circle(60));
  assert.ok(s.version > before, 'the machine rebuilt');
  assert.equal(s.phase, 0);
  assert.ok(Math.abs(selectTop(s.coeffs, 1)[0].mag - 60) < 2, 'the new circle is what the machine holds');
  run(s, 0.5);
  feReplay(s);
  assert.equal(s.phase, 0);
});

test('more harmonics track a hard-cornered path more closely', () => {
  const s = createFourierEpicycles({ harmonics: 6 });
  feSetStroke(s, square());
  const coarse = s.error;
  feSetOptions(s, { harmonics: 64 });
  const fine = s.error;
  assert.ok(coarse > fine * 3, `fewer harmonics should miss more: ${coarse.toFixed(4)} vs ${fine.toFixed(4)}`);
  assert.ok(fine < 0.2, `64 harmonics should be close, got ${fine.toFixed(4)}`);
});

test('the same stroke always builds the same machine', () => {
  const a = createFourierEpicycles();
  const b = createFourierEpicycles();
  for (let i = 0; i < 8; i += 1) {
    assert.equal(a.chosen[i].k, b.chosen[i].k);
    assert.equal(a.chosen[i].mag, b.chosen[i].mag);
  }
  assert.equal(a.error, b.error);
});

test('the scene draws the rings, the arm, the trace and the pen, inside the stage', () => {
  const s = createFourierEpicycles();
  run(s, 1.2);
  const { marks, tip, loops } = feScene(s);
  const rings = marks.filter((m) => m.circ && m.stroke).length;
  assert.ok(rings > 10, `expected epicycle rings, got ${rings}`);
  assert.ok(marks.some((m) => m.stroke === 1.5), 'pen trace');
  assert.ok(marks.some((m) => m.over && m.circ), 'pen head');
  assert.ok(tip.x > 0 && tip.x < FE_W && tip.y > 0 && tip.y < FE_H, `pen inside the stage: ${tip.x},${tip.y}`);
  assert.equal(loops, 0, 'still on the first pass');
  run(s, 4);
  assert.equal(feScene(s).loops, 1, 'one loop done');
  const stats = feStats(s);
  assert.equal(stats.harmonics, s.options.harmonics);
  assert.ok(stats.error >= 0 && stats.error < 0.3);
});

test('the drawn path stays on the card, however big the stroke was', () => {
  const s = createFourierEpicycles();
  feSetStroke(s, circle(900, 200));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of s.trace) {
    minX = Math.min(minX, p.x + s.anchor.x);
    maxX = Math.max(maxX, p.x + s.anchor.x);
    minY = Math.min(minY, p.y + s.anchor.y);
    maxY = Math.max(maxY, p.y + s.anchor.y);
  }
  assert.ok(minX > 4 && maxX < FE_W - 4 && minY > 4 && maxY < FE_H - 4, `fits the stage: ${minX},${maxX},${minY},${maxY}`);
});
