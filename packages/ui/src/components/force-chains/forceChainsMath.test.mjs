import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FC_H,
  FC_PLATE,
  FC_W,
  createForceChains,
  fcFringeColor,
  forceChainsMove,
  forceChainsPress,
  forceChainsRaster,
  forceChainsRelease,
  forceChainsSetPolarizer,
  forceChainsStats,
  forceChainsTouch,
  stepForceChains,
} from './forceChainsMath.ts';

const run = (s, sec) => {
  for (let t = 0; t < sec; t += 1 / 60) stepForceChains(s, 1 / 60);
};

const brightness = (raster) => {
  let sum = 0;
  for (let i = 0; i < raster.data.length; i += 4) sum += raster.data[i] + raster.data[i + 1] + raster.data[i + 2];
  return sum / (raster.data.length / 4);
};

test('a fresh pile fills the plate with discs that carry load', () => {
  const s = createForceChains();
  const st = forceChainsStats(s);
  assert.ok(st.discs > 100, `expected a full pile, got ${st.discs}`);
  assert.ok(st.contacts > 200, `expected a loaded pile, got ${st.contacts}`);
  for (const d of s.discs) {
    assert.ok(d.x - d.r >= FC_PLATE.x - 1, 'disc inside the left wall');
    assert.ok(d.x + d.r <= FC_PLATE.x + FC_PLATE.w + 1, 'disc inside the right wall');
    assert.ok(d.y - d.r >= FC_PLATE.y - 1 && d.y + d.r <= FC_PLATE.y + FC_PLATE.h + 1, 'disc inside the floor and lid');
  }
});

test('the pile rests without sinking into itself', () => {
  const s = createForceChains();
  run(s, 1.5);
  const st = forceChainsStats(s);
  assert.ok(st.maxOverlap < 4, `overlap ${st.maxOverlap}`);
  for (const d of s.discs) assert.ok(Math.abs(d.vx) + Math.abs(d.vy) < 40, 'pile is at rest');
});

test('the same seed builds the same pile', () => {
  const a = createForceChains(41);
  const b = createForceChains(41);
  run(a, 0.5);
  run(b, 0.5);
  for (let i = 0; i < a.discs.length; i++) {
    assert.equal(a.discs[i].x.toFixed(4), b.discs[i].x.toFixed(4));
    assert.equal(a.discs[i].y.toFixed(4), b.discs[i].y.toFixed(4));
  }
});

test('pressing the jaw raises the load carried by the pile', () => {
  const s = createForceChains();
  run(s, 0.5);
  const before = forceChainsStats(s);
  forceChainsPress(s, true);
  s.jawTarget = s.restJaw - 40;
  run(s, 2.5);
  const after = forceChainsStats(s);
  assert.ok(after.jaw < before.jaw - 30, `jaw moved from ${before.jaw} to ${after.jaw}`);
  assert.ok(after.jawForce > before.jawForce * 2, `jaw load ${before.jawForce} -> ${after.jawForce}`);
  assert.ok(Number.isFinite(after.peakForce) && after.peakForce > before.peakForce);
});

test('the fringe field lights up where the load runs', () => {
  const s = createForceChains();
  const raster = forceChainsRaster(s, 0.5);
  assert.equal(raster.w, Math.round(FC_W * 0.5));
  assert.equal(raster.h, Math.round(FC_H * 0.5));
  let lit = 0;
  for (let i = 0; i < raster.data.length; i += 4) if (raster.data[i] + raster.data[i + 1] + raster.data[i + 2] > 60) lit++;
  assert.ok(lit > raster.data.length / 40, `expected bright fringes, got ${lit} lit pixels`);
  const faint = createForceChains(7, { gain: 0.004 });
  const strong = createForceChains(7, { gain: 0.03 });
  assert.ok(brightness(forceChainsRaster(strong, 0.4)) > brightness(forceChainsRaster(faint, 0.4)), 'more gain, more light');
});

test('a linear polariscope adds isoclinics the circular one does not show', () => {
  const s = createForceChains();
  const circ = forceChainsRaster(s, 0.4).data.slice();
  forceChainsSetPolarizer(s, 'linear');
  const lin = forceChainsRaster(s, 0.4).data;
  let diff = 0;
  for (let i = 0; i < circ.length; i += 4) if (Math.abs(circ[i] - lin[i]) > 8) diff++;
  assert.ok(diff > circ.length / 400, `expected the linear view to differ, got ${diff} pixels`);
});

test('a grabbed disc follows the finger and the pile stays finite', () => {
  const s = createForceChains();
  const target = s.discs[Math.floor(s.discs.length / 2)];
  const fromX = target.x;
  const fromY = target.y;
  assert.ok(forceChainsTouch(s, target.x, target.y), 'the disc was grabbed');
  forceChainsMove(s, target.x + 40, target.y - 30);
  run(s, 0.4);
  assert.ok(Math.hypot(target.x - fromX, target.y - fromY) > 20, 'the disc followed the finger');
  for (const d of s.discs) {
    assert.ok(Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.vx), 'no blow-ups');
  }
  forceChainsRelease(s);
  run(s, 0.6);
  const st = forceChainsStats(s);
  assert.ok(st.maxOverlap < 3, `overlap after release ${st.maxOverlap}`);
});

test('retardation maps to black then to the first orders', () => {
  const black = fcFringeColor(0);
  assert.ok(black[0] < 0.02 && black[1] < 0.02 && black[2] < 0.02);
  const yellow = fcFringeColor(320);
  assert.ok(yellow[0] > 0.6 && yellow[2] < yellow[0], 'first order runs warm');
  const second = fcFringeColor(1100);
  assert.ok(Math.abs(second[0] - fcFringeColor(0)[0]) > 0.1, 'higher orders cycle');
});

test('the load paths run as threads through the pile', () => {
  const s = createForceChains();
  run(s, 0.5);
  assert.ok(s.links.length > s.discs.length, `expected a contact network, got ${s.links.length} links`);
  const byForce = [...s.links].sort((a, b) => b.f - a.f);
  const strong = byForce[Math.floor(byForce.length * 0.02)];
  const weak = byForce[byForce.length - 1];
  const raster = forceChainsRaster(s, 1);
  const sample = (l) => {
    const x = Math.min(raster.w - 1, Math.max(0, Math.round((l.ax + l.bx) / 2)));
    const y = Math.min(raster.h - 1, Math.max(0, Math.round((l.ay + l.by) / 2)));
    const o = (y * raster.w + x) * 4;
    return raster.data[o] + raster.data[o + 1] + raster.data[o + 2];
  };
  assert.ok(sample(strong) > sample(weak) * 1.5, `the loaded path is the bright one (${sample(strong)} vs ${sample(weak)})`);
});
