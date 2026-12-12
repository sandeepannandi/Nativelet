"use client";
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  BS_H,
  BS_W,
  PULL_MAX,
  bsHitBox,
  bsInit,
  bsScene,
  bsSettle,
  bsStep,
  type BsState,
  type Fill,
  type Mark,
} from '../../packages/ui/src/components/bookshelf/shelfMath';
import styles from './bookshelf.module.css';

function paintOf(ctx: CanvasRenderingContext2D, fill: Fill): string | CanvasGradient {
  if (typeof fill === 'string') return fill;
  const g = ctx.createLinearGradient(fill.lin[0], fill.lin[1], fill.lin[2], fill.lin[3]);
  for (const [t, c] of fill.stops) g.addColorStop(t, c);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: Mark) {
  ctx.save();
  ctx.globalAlpha = 'alpha' in m && m.alpha != null ? m.alpha : 1;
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
  const drag = useRef<{ y0: number; pull0: number } | null>(null);
  const input = useRef<{ pull: number; release: boolean }>({ pull: 0, release: false });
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
      bsStep(sim.current, input.current, dt * (reduce ? 0.6 : 1));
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
        aria-label="A shelf of nine cloth-bound books. Drag the navy Moby-Dick towards you to pull it clear; let go and it falls open."
        onPointerDown={(e) => {
          const p = local(e);
          const box = bsHitBox(sim.current);
          if (p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* capture is a nicety; the drag works without it */
          }
          drag.current = { y0: p.y, pull0: 0 };
          input.current.release = false;
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = local(e);
          input.current.pull = Math.max(0, Math.min(1, d.pull0 + (p.y - d.y0) / PULL_MAX));
        }}
        onPointerUp={() => {
          if (!drag.current) return;
          drag.current = null;
          input.current.release = true;
        }}
        onPointerCancel={() => {
          if (!drag.current) return;
          drag.current = null;
          input.current.release = true;
        }}
      />
      <div className={styles.controls}>
        <button
          type="button"
          onClick={() => {
            sim.current = bsInit();
            input.current = { pull: 0, release: false };
          }}
        >
          Reset
        </button>
        <button
          type="button"
          onClick={() => {
            input.current = { pull: 1, release: true };
            bsSettle(sim.current, input.current, 6);
          }}
        >
          Let it fall
        </button>
      </div>
      <p className={styles.caption}>
        Nine cloth spines on a paper shelf. Pull the navy volume out until it clears the row, let go, and gravity takes the cover.
      </p>
    </div>
  );
}
