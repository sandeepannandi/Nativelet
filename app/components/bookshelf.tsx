"use client";
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  BS_H,
  BS_W,
  bsDrag,
  bsGrab,
  bsHover,
  bsInit,
  bsRelease,
  bsReset,
  bsScene,
  bsStep,
  type BsState,
  type Fill,
  type Mark,
  type P2,
} from '../../packages/ui/src/components/bookshelf/shelfMath';
import styles from './bookshelf.module.css';
import coverWalden from '../../packages/ui/src/components/bookshelf/covers/walden.jpg';
import coverMeditations from '../../packages/ui/src/components/bookshelf/covers/meditations.jpg';
import coverArtOfWar from '../../packages/ui/src/components/bookshelf/covers/art-of-war.jpg';
import coverMiddlemarch from '../../packages/ui/src/components/bookshelf/covers/middlemarch.jpg';
import coverMobyDick from '../../packages/ui/src/components/bookshelf/covers/moby-dick.jpg';
import coverFrankenstein from '../../packages/ui/src/components/bookshelf/covers/frankenstein.jpg';
import coverThePrince from '../../packages/ui/src/components/bookshelf/covers/the-prince.jpg';
import coverOdyssey from '../../packages/ui/src/components/bookshelf/covers/odyssey.jpg';
import coverEssays from '../../packages/ui/src/components/bookshelf/covers/essays.jpg';

/** The real jacket for each book, keyed by the id the scene asks for. */
const COVERS: Record<string, string> = {
  walden: coverWalden.src,
  meditations: coverMeditations.src,
  'art-of-war': coverArtOfWar.src,
  middlemarch: coverMiddlemarch.src,
  'moby-dick': coverMobyDick.src,
  frankenstein: coverFrankenstein.src,
  'the-prince': coverThePrince.src,
  odyssey: coverOdyssey.src,
  essays: coverEssays.src,
};

const loaded = new Map<string, HTMLImageElement>();

/** The cover for a book, or null while it is still decoding. */
function coverImage(id: string): HTMLImageElement | null {
  let img = loaded.get(id);
  if (!img) {
    const src = COVERS[id];
    if (!src) return null;
    img = new Image();
    img.decoding = 'async';
    img.src = src;
    loaded.set(id, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** The affine transform that carries one triangle onto another. */
function triangleTo(s: P2[], d: P2[]): [number, number, number, number, number, number] {
  const u1x = s[1].x - s[0].x;
  const u1y = s[1].y - s[0].y;
  const u2x = s[2].x - s[0].x;
  const u2y = s[2].y - s[0].y;
  const det = u1x * u2y - u2x * u1y;
  if (!det) return [1, 0, 0, 1, 0, 0];
  const v1x = d[1].x - d[0].x;
  const v1y = d[1].y - d[0].y;
  const v2x = d[2].x - d[0].x;
  const v2y = d[2].y - d[0].y;
  const a = (v1x * u2y - v2x * u1y) / det;
  const c = (v2x * u1x - v1x * u2x) / det;
  const b = (v1y * u2y - v2y * u1y) / det;
  const e = (v2y * u1x - v1y * u2x) / det;
  return [a, b, c, e, d[0].x - (a * s[0].x + c * s[0].y), d[0].y - (b * s[0].x + e * s[0].y)];
}

/**
 * Draw a picture onto a four-cornered face. A perspective quad is not affine,
 * so the picture goes down as two triangles, each with its own transform; the
 * corners are pushed out a hair along the shared diagonal so no hairline of
 * board shows through where the two halves meet.
 */
function drawQuadImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, q: P2[]) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const src = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  for (const tri of [[0, 1, 2], [0, 2, 3]]) {
    const cx = (q[tri[0]].x + q[tri[1]].x + q[tri[2]].x) / 3;
    const cy = (q[tri[0]].y + q[tri[1]].y + q[tri[2]].y) / 3;
    const grow = (p: P2): P2 => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const l = Math.hypot(dx, dy) || 1;
      return { x: p.x + (dx / l) * 0.45, y: p.y + (dy / l) * 0.45 };
    };
    const dest = tri.map((i) => q[i]);
    const m = triangleTo(tri.map((i) => src[i]), dest);
    const clip = dest.map(grow);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(clip[0].x, clip[0].y);
    ctx.lineTo(clip[1].x, clip[1].y);
    ctx.lineTo(clip[2].x, clip[2].y);
    ctx.closePath();
    ctx.clip();
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }
}

function paintOf(ctx: CanvasRenderingContext2D, fill: Fill): string | CanvasGradient {
  if (typeof fill === 'string') return fill;
  const g = ctx.createLinearGradient(fill.lin[0], fill.lin[1], fill.lin[2], fill.lin[3]);
  for (const [t, c] of fill.stops) g.addColorStop(t, c);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: Mark) {
  ctx.save();
  ctx.globalAlpha = 'alpha' in m && m.alpha != null ? m.alpha : 1;
  if (m.k === 'img') {
    const img = coverImage(m.src);
    if (img) drawQuadImage(ctx, img, m.pts);
    ctx.restore();
    return;
  }
  if (m.k === 'text') {
    ctx.translate(m.x, m.y);
    if (m.rot) ctx.rotate(m.rot);
    ctx.fillStyle = m.color;
    ctx.font = `${m.weight ?? 400} ${m.size}px "Iowan Old Style", Palatino, Georgia, serif`;
    ctx.textAlign = m.align === 'center' ? 'center' : m.align === 'right' ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.text, 0, 0);
    ctx.restore();
    return;
  }
  if (m.k === 'line') {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = m.w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(m.a.x, m.a.y);
    ctx.lineTo(m.b.x, m.b.y);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  m.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = paintOf(ctx, m.fill);
  ctx.fill();
  ctx.restore();
}

export function BookshelfPreview() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const sim = useRef<BsState>(bsInit());
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = BS_W * dpr;
    el.height = BS_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      bsStep(sim.current, dt * (reduce ? 0.6 : 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, BS_W, BS_H);
      for (const m of bsScene(sim.current)) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [reduce]);

  const local = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * BS_W, y: ((e.clientY - r.top) / r.height) * BS_H };
  };

  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        style={{ width: BS_W, height: BS_H }}
        tabIndex={0}
        aria-label="A shelf of nine books in their own printed jackets. Hover a spine and it leans out; drag it towards you to take it out, and it turns to show its real front cover."
        onPointerDown={(e) => {
          const p = local(e);
          if (bsGrab(sim.current, p.x, p.y) < 0) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* capture is a nicety; the drag works without it */
          }
        }}
        onPointerMove={(e) => {
          const p = local(e);
          if (sim.current.held >= 0) bsDrag(sim.current, p.x, p.y);
          else bsHover(sim.current, p.x, p.y);
        }}
        onPointerUp={() => bsRelease(sim.current)}
        onPointerCancel={() => bsRelease(sim.current)}
        onPointerLeave={() => {
          if (sim.current.held < 0) bsHover(sim.current, -50, -50);
        }}
      />
      <div className={styles.controls}>
        <button type="button" onClick={() => bsReset(sim.current)}>
          Reset
        </button>
      </div>
      <p className={styles.caption}>
        Nine books in their own printed jackets. Hover a spine and it leans out; drag it towards you and it comes out of the row and turns to show its real cover.
      </p>
    </div>
  );
}
