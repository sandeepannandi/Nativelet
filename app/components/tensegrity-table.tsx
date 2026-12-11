"use client";
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  TT_H,
  TT_W,
  createTensegrity,
  stepTensegrity,
  ttDragScreen,
  ttPick,
  ttRelease,
  ttReset,
  ttScene,
  type TtMark,
} from '../../packages/ui/src/components/tensegrity-table/tensegrityMath';
import styles from './tensegrity-table.module.css';

function paintOf(ctx: CanvasRenderingContext2D, m: TtMark): string | CanvasGradient {
  if (!m.fill) return '#000';
  if (typeof m.fill === 'string') return m.fill;
  if ('rad' in m.fill) {
    const g = ctx.createRadialGradient(m.fill.rad[0], m.fill.rad[1], 0, m.fill.rad[0], m.fill.rad[1], m.fill.rad[2]);
    for (const [t, c] of m.fill.stops) g.addColorStop(t, c);
    return g;
  }
  const g = ctx.createLinearGradient(m.fill.lin[0], m.fill.lin[1], m.fill.lin[2], m.fill.lin[3]);
  for (const [t, c] of m.fill.stops) g.addColorStop(t, c);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: TtMark) {
  ctx.save();
  ctx.globalAlpha = m.alpha ?? 1;
  ctx.globalCompositeOperation = m.op === 'lighter' ? 'lighter' : 'source-over';
  const style = paintOf(ctx, m);
  const p = new Path2D(m.d);
  if (m.stroke) {
    ctx.strokeStyle = m.stroke;
    ctx.lineWidth = m.sw ?? 1;
    ctx.lineCap = m.cap === 'round' ? 'round' : 'butt';
    ctx.stroke(p);
  } else {
    ctx.fillStyle = style;
    ctx.fill(p);
  }
  ctx.restore();
}

export function TensegrityTablePreview() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const sim = useRef(createTensegrity());
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = TT_W * dpr;
    el.height = TT_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      stepTensegrity(sim.current, dt * (reduce ? 0.5 : 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, TT_W, TT_H);
      for (const m of ttScene(sim.current).marks) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [reduce]);

  const local = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * TT_W, y: ((e.clientY - r.top) / r.height) * TT_H };
  };

  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        style={{ width: TT_W, height: TT_H }}
        tabIndex={0}
        aria-label="A tensegrity table: two platforms held apart by three struts in compression and nine cords in tension. Drag the top platform."
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = local(e);
          ttPick(sim.current, p.x, p.y);
        }}
        onPointerMove={(e) => {
          if (sim.current.held < 0) return;
          const p = local(e);
          ttDragScreen(sim.current, p.x, p.y);
        }}
        onPointerUp={() => ttRelease(sim.current)}
        onPointerCancel={() => ttRelease(sim.current)}
      />
      <div className={styles.controls}>
        <button type="button" onClick={() => ttReset(sim.current)}>
          Reset
        </button>
      </div>
      <p className={styles.caption}>
        Three struts in compression, nine cords in tension. Nothing touches: the top platform floats, and every cord is already pulling at rest.
      </p>
    </div>
  );
}
