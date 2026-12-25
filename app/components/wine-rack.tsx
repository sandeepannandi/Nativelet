"use client";
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  WR_H,
  WR_W,
  wrDrag,
  wrGrab,
  wrHover,
  wrInit,
  wrRelease,
  wrReset,
  wrScene,
  wrStep,
  type Fill,
  type Mark,
  type WrState,
} from '../../packages/ui/src/components/wine-rack/rackMath';
import styles from './wine-rack.module.css';

function paintOf(ctx: CanvasRenderingContext2D, fill: Fill): string | CanvasGradient {
  if (typeof fill === 'string') return fill;
  if ('lin' in fill) {
    const g = ctx.createLinearGradient(fill.lin[0], fill.lin[1], fill.lin[2], fill.lin[3]);
    for (const [t, c] of fill.stops) g.addColorStop(t, c);
    return g;
  }
  const g = ctx.createRadialGradient(fill.rad[0], fill.rad[1], 0, fill.rad[0], fill.rad[1], fill.rad[2]);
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
    ctx.font = `${m.weight ?? 400} ${m.size}px "Crimson Text", "Iowan Old Style", Palatino, Georgia, serif`;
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
  if (m.k === 'circ') {
    ctx.beginPath();
    ctx.arc(m.c.x, m.c.y, m.r, 0, Math.PI * 2);
    ctx.fillStyle = paintOf(ctx, m.fill);
    ctx.fill();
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

export function WineRackPreview() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const sim = useRef<WrState>(wrInit());
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = WR_W * dpr;
    el.height = WR_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      wrStep(sim.current, dt * (reduce ? 0.6 : 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, WR_W, WR_H);
      for (const m of wrScene(sim.current)) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [reduce]);

  const local = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * WR_W, y: ((e.clientY - r.top) / r.height) * WR_H };
  };

  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        style={{ width: WR_W, height: WR_H }}
        tabIndex={0}
        aria-label="A wooden cellar rack of three bottles lying in shaped cradles. Hover a bottle and it lifts off its rest; drag it down and it rolls out of its cradle, turning until its printed label faces you. Push it back and it settles into the notch."
        onPointerDown={(e) => {
          const p = local(e);
          if (wrGrab(sim.current, p.x, p.y) < 0) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* capture is a nicety; the drag works without it */
          }
        }}
        onPointerMove={(e) => {
          const p = local(e);
          if (sim.current.held >= 0) wrDrag(sim.current, p.x, p.y);
          else wrHover(sim.current, p.x, p.y);
        }}
        onPointerUp={() => wrRelease(sim.current)}
        onPointerCancel={() => wrRelease(sim.current)}
        onPointerLeave={() => {
          if (sim.current.held < 0) wrHover(sim.current, -50, -50);
        }}
      />
      <div className={styles.controls}>
        <button type="button" onClick={() => wrReset(sim.current)}>
          Reset
        </button>
      </div>
      <p className={styles.caption}>
        Hover a bottle and it lifts off its rest. Drag it down and it rolls out of its cradle, turning its label to you; push it back and it settles into the notch.
      </p>
    </div>
  );
}
