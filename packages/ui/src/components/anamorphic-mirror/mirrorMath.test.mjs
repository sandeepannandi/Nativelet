import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAND_Y0,
  BAND_Y1,
  CYL_R,
  EYE,
  MARK,
  MAX_OFF,
  PAPER_TONE,
  PRINT_R,
  clamp,
  createMirror,
  mmArtAt,
  mmArtCoordOf,
  mmBakePrint,
  mmCardFromArt,
  mmDragTo,
  mmHitCylinder,
  mmHitTable,
  mmPick,
  mmPrintPolys,
  mmProject,
  mmReflect,
  mmRelease,
  mmRenderMirror,
  mmSamplePrint,
  mmShadeMirror,
  mmSurfacePoint,
  mmTableAt,
  stepMirror,
} from './mirrorMath.ts';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('every ray obeys the reflection law on the solved map', () => {
  for (let i = 0; i < 40; i += 1) {
    const u = -0.95 + (1.9 * i) / 39;
    const v = (i % 7) / 6;
    const { Q, N } = mmSurfacePoint(u, v, MARK);
    const P = mmCardFromArt(u, v, MARK);
    assert.ok(P, 'the map should reach the paper');
    // Incident from the eye, reflected about the surface normal, then to the paper.
    const d = { x: Q.x - EYE.x, y: Q.y - EYE.y, z: Q.z - EYE.z };
    const l = Math.hypot(d.x, d.y, d.z);
    const dir = { x: d.x / l, y: d.y / l, z: d.z / l };
    const r = mmReflect(dir, N);
    const hit = mmHitTable(Q, r);
    near(hit.x, P.x, 1e-9, 'reflected ray lands where the map says (x)');
    near(hit.z, P.z, 1e-9, 'reflected ray lands where the map says (z)');
    // Equal angles: the normal is the bisector, so the incident and reflected
    // rays make the same angle with it.
    const inAngle = Math.abs(dir.x * N.x + dir.y * N.y + dir.z * N.z);
    const outAngle = Math.abs(r.x * N.x + r.y * N.y + r.z * N.z);
    near(inAngle, outAngle, 1e-12, 'angle of incidence equals angle of reflection');
    assert.ok(r.y < 0, 'the reflected ray travels down to the table');
    near(N.y, 0, 1e-12, 'the cylinder wall is vertical');
    near(Math.hypot(N.x, N.z), 1, 1e-12, 'the wall normal is a unit radial vector');
  }
});

test('the print stays on the sheet', () => {
  let checked = 0;
  for (let iv = 0; iv <= 24; iv += 1) {
    for (let iu = 0; iu <= 48; iu += 1) {
      const u = (iu / 48) * 2 - 1;
      const v = iv / 24;
      if (!mmArtAt(u, v)) continue;
      const P = mmCardFromArt(u, v, MARK);
      assert.ok(P, 'a printed point has to land on the paper');
      const r = Math.hypot(P.x, P.z);
      assert.ok(r < PRINT_R, `print radius ${r.toFixed(1)} has to stay inside the sheet ${PRINT_R}`);
      assert.ok(r > CYL_R, 'the print stays clear of the cylinder');
      checked += 1;
    }
  }
  assert.ok(checked > 300, `expected a full picture, checked ${checked} points`);
});

test('the reflection map does not fold over itself', () => {
  // The map has to stay one-to-one: no quad of the picture may turn inside out,
  // or two parts of the print would land on the same place on the paper.
  const N = 24;
  let minArea = Infinity;
  for (let iv = 0; iv < N; iv += 1) {
    for (let iu = 0; iu < N; iu += 1) {
      const u0 = -1 + (2 * iu) / N;
      const u1 = -1 + (2 * (iu + 1)) / N;
      const v0 = iv / N;
      const v1 = (iv + 1) / N;
      const a = mmCardFromArt(u0, v0, MARK);
      const b = mmCardFromArt(u1, v0, MARK);
      const c = mmCardFromArt(u0, v1, MARK);
      if (!a || !b || !c) continue;
      const area = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
      assert.ok(area > 0, `quad at (${u0.toFixed(2)}, ${v0.toFixed(2)}) folded: area ${area}`);
      minArea = Math.min(minArea, area);
    }
  }
  assert.ok(minArea > 0, 'the whole picture keeps its orientation');
});

test('the baked print is the preimage of the picture', () => {
  const tab = mmBakePrint(MARK, 256);
  let worst = 0;
  let n = 0;
  const flat = (u, v) => {
    const c = mmArtAt(u, v);
    if (!c) return false;
    for (const [du, dv] of [[0.012, 0], [-0.012, 0], [0, 0.012], [0, -0.012]]) {
      const o = mmArtAt(u + du, v + dv);
      if (!o || o[0] !== c[0] || o[1] !== c[1] || o[2] !== c[2]) return false;
    }
    return true;
  };
  for (let i = 0; i < 900; i += 1) {
    const u = -0.85 + (1.7 * ((i * 37) % 900)) / 900;
    const v = 0.04 + (0.92 * ((i * 71) % 900)) / 900;
    if (!flat(u, v)) continue;
    const want = mmArtAt(u, v);
    const P = mmCardFromArt(u, v, MARK);
    const got = mmSamplePrint(tab, P);
    if (!got) continue;
    const err = Math.max(Math.abs(got[0] - want[0]), Math.abs(got[1] - want[1]), Math.abs(got[2] - want[2]));
    worst = Math.max(worst, err);
    n += 1;
  }
  assert.ok(n > 200, `sampled enough of the print (${n})`);
  assert.ok(worst < 26, `the print reproduces the picture through the reflection (worst ${worst.toFixed(1)} of 255)`);
});

/** Share of mirror pixels whose reflection shows the picture it should. */
function agreement(cyl, tab) {
  let hit = 0;
  let good = 0;
  const steps = 96;
  for (let iy = 0; iy < steps; iy += 1) {
    for (let ix = 0; ix < steps; ix += 1) {
      const sx = 120 + (80 * ix) / steps;
      const sy = 170 + (80 * iy) / steps;
      const h = mmHitCylinder(sx, sy, cyl);
      if (!h) continue;
      const { u, v } = mmArtCoordOf(h.Q, cyl);
      if (v < 0 || v > 1 || Math.abs(u) > 0.95) continue;
      const want = mmArtAt(u, v);
      if (!want) continue;
      // Only the ink is worth judging: bare paper and the deep disc look alike
      // through a chrome reflection, so agreement there proves nothing.
      const ink = Math.max(Math.abs(want[0] - PAPER_TONE[0]), Math.abs(want[1] - PAPER_TONE[1]), Math.abs(want[2] - PAPER_TONE[2]));
      if (ink < 60) continue;
      const r = mmReflect(h.d, h.N);
      const P = mmHitTable(h.Q, r);
      const got = P ? mmSamplePrint(tab, P) : null;
      hit += 1;
      if (got) {
        const err = Math.max(Math.abs(got[0] - want[0]), Math.abs(got[1] - want[1]), Math.abs(got[2] - want[2]));
        if (err < 42) good += 1;
      }
    }
  }
  assert.ok(hit > 100, `enough ink pixels on the mirror to judge (${hit})`);
  return good / hit;
}

test('the picture resolves on the mark and falls apart when the cylinder moves', () => {
  const tab = mmBakePrint(MARK, 256);
  const onMark = agreement({ x: 0, z: 0 }, tab);
  const nudged = agreement({ x: 10, z: -4 }, tab);
  const away = agreement({ x: 22, z: -10 }, tab);
  const far = agreement({ x: 40, z: -18 }, tab);
  assert.ok(onMark > 0.85, `the mirror shows the picture at the mark (${(onMark * 100).toFixed(0)}%)`);
  assert.ok(nudged < 0.55, `a 10 point nudge breaks most of it (${(nudged * 100).toFixed(0)}%)`);
  assert.ok(away < 0.35, `off the mark the picture is gone (${(away * 100).toFixed(0)}%)`);
  assert.ok(far < 0.12, `further off it is a smear of the wrong thing (${(far * 100).toFixed(0)}%)`);
});

test('the picture is legible at card size and not flipped', () => {
  // The monogram has to be wide enough in screen pixels to read, and the
  // reflection must not mirror left for right: the picture's left edge has to
  // appear on the left of the mirror.
  const left = mmSurfacePoint(-0.6, 0.5, MARK);
  const right = mmSurfacePoint(0.6, 0.5, MARK);
  const pl = mmProject(left.Q);
  const pr = mmProject(right.Q);
  assert.ok(pr.x > pl.x, 'the picture reads the same way round in the mirror');
  const width = Math.abs(pr.x - pl.x);
  assert.ok(width > 40, `the picture spans ${width.toFixed(0)} screen points, wide enough to read`);
  // The monogram's strokes are 0.17 of the picture wide, so this is the width
  // the letter's own strokes get in the mirror.
  const stroke = width * (0.17 / 1.2);
  assert.ok(stroke > 4, `the monogram strokes are ${stroke.toFixed(1)} points wide in the mirror`);
});

test('the smear on the paper is unreadable and fixed', () => {
  // The print is a smear: the picture's ring, mapped to the paper, is far from
  // circular, and it does not move when the cylinder does.
  const polys = mmPrintPolys();
  assert.ok(polys.length >= 5, `the print has its shapes (${polys.length})`);
  const ring = polys[1].pts;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const aspect = (maxX - minX) / (maxY - minY);
  assert.ok(aspect > 2.2, `the ring is stretched into a smear (aspect ${aspect.toFixed(1)})`);
  const again = mmPrintPolys();
  for (let i = 0; i < ring.length; i += 1) {
    near(again[1].pts[i][0], ring[i][0], 1e-12, 'the print does not move');
    near(again[1].pts[i][1], ring[i][1], 1e-12, 'the print does not move');
  }
});

test('the mirror is deterministic and inside the card', () => {
  const tab = mmBakePrint(MARK, 96);
  const a = mmRenderMirror(MARK, tab);
  const b = mmRenderMirror(MARK, tab);
  assert.equal(a.w, b.w);
  assert.equal(a.h, b.h);
  for (let i = 0; i < a.data.length; i += 97) assert.equal(a.data[i], b.data[i], 'same input, same pixels');
  assert.ok(a.x0 >= 0 && a.y0 >= 0, 'the mirror box starts inside the card');
  assert.ok(a.x0 + a.w <= 320 && a.y0 + a.h <= 440, 'the mirror box ends inside the card');
  // The shade function must decline pixels that miss the cylinder entirely.
  assert.equal(mmShadeMirror(6, 6, MARK, tab), null);
  assert.ok(mmShadeMirror(160, 200, MARK, tab), 'and shade the ones that hit it');
});

test('the cylinder slides on a spring, stays where it is let go, and eases home near the mark', () => {
  const s = createMirror();
  assert.ok(mmTableAt(160, 240), 'the base of the card is on the table');
  assert.ok(mmPick(s, 160, 215), 'the cylinder is under the finger');
  mmDragTo(s, 236, 232);
  for (let i = 0; i < 30; i += 1) stepMirror(s, 1 / 60);
  const off = Math.hypot(s.cyl.x - MARK.x, s.cyl.z - MARK.z);
  assert.ok(off > 12, `the drag moves the cylinder (${off.toFixed(1)} points)`);
  assert.ok(off <= MAX_OFF + 0.5, `and the soft limit holds it on the sheet (${off.toFixed(1)})`);
  // Let go far from the mark: it stays there, the way a real cylinder would.
  mmRelease(s);
  const released = { x: s.cyl.x, z: s.cyl.z };
  for (let i = 0; i < 180; i += 1) stepMirror(s, 1 / 60);
  near(s.cyl.x, released.x, 1.5, 'it settles where it was let go (x)');
  near(s.cyl.z, released.z, 1.5, 'it settles where it was let go (z)');
  assert.ok(Math.hypot(s.vel.x, s.vel.z) < 2, 'and it comes to rest');

  // Let go close to the mark and the pull eases it the rest of the way.
  const t = createMirror();
  t.cyl = { x: 12, z: -6 };
  t.target = { x: 12, z: -6 };
  for (let i = 0; i < 300; i += 1) stepMirror(t, 1 / 60);
  const rest = Math.hypot(t.cyl.x - MARK.x, t.cyl.z - MARK.z);
  assert.ok(rest < 1.2, `a short slide eases onto the mark (${rest.toFixed(2)} points)`);
  assert.ok(Math.hypot(t.vel.x, t.vel.z) < 2, 'without hunting around it');
});

test('the drag is smooth at every step of the slide', () => {
  // Nothing jitters: the position changes by a bounded amount per frame, and
  // never jumps back and forth between frames.
  const s = createMirror();
  mmPick(s, 160, 215);
  let prev = { x: s.cyl.x, z: s.cyl.z };
  let maxStep = 0;
  let reversals = 0;
  let lastDir = 0;
  for (let i = 0; i < 90; i += 1) {
    const t = i / 89;
    mmDragTo(s, 160 + 70 * t, 232 - 10 * t);
    stepMirror(s, 1 / 60);
    const dx = s.cyl.x - prev.x;
    const dz = s.cyl.z - prev.z;
    maxStep = Math.max(maxStep, Math.hypot(dx, dz));
    if (i > 4) {
      const dir = Math.sign(dx * 0.9 + dz * 0.1);
      if (lastDir && dir && dir !== lastDir) reversals += 1;
      if (dir) lastDir = dir;
    }
    prev = { x: s.cyl.x, z: s.cyl.z };
  }
  assert.ok(maxStep < 6, `no frame jumps more than ${maxStep.toFixed(2)} points`);
  assert.ok(reversals <= 2, `the slide does not jitter (${reversals} reversals)`);
});
