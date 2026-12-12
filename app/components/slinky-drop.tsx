"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  SD_H,
  SD_W,
  sdInit,
  sdRelease,
  sdReset,
  sdScene,
  sdStep,
  type Fill,
  type SdMark,
} from '../../packages/ui/src/components/slinky-drop/slinkyMath';
import styles from './slinky-drop.module.css';

function paintOf(ctx: CanvasRenderingContext2D, fill: Fill | undefined): string | CanvasGradient {
  if (!fill) return '#000';
  if (typeof fill === 'string') return fill;
  if ('rad' in fill) {
    const g = ctx.createRadialGradient(fill.rad[0], fill.rad[1], 0, fill.rad[0], fill.rad[1], fill.rad[2]);
    for (const [t, c] of fill.stops) g.addColorStop(t, c);
    return g;
  }
  const g = ctx.createLinearGradient(fill.lin[0], fill.lin[1], fill.lin[2], fill.lin[3]);
  for (const [t, c] of fill.stops) g.addColorStop(t, c);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: SdMark) {
  ctx.save();
  if (m.k === 'poly') {
    ctx.beginPath();
    m.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = paintOf(ctx, m.fill);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (m.k === 'line') {
    ctx.globalAlpha = m.alpha ?? 1;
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
  const path = new Path2D(m.d);
  if (m.stroke) {
    ctx.strokeStyle = paintOf(ctx, m.stroke);
    ctx.lineWidth = m.sw ?? 1;
    ctx.lineCap = 'round';
    ctx.stroke(path);
  } else if (m.fill) {
    ctx.fillStyle = paintOf(ctx, m.fill);
    ctx.fill(path);
  }
  ctx.restore();
}

export function SlinkyDropPreview() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const sim = useRef(sdInit());
  const [hanging, setHanging] = useState(true);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = SD_W * dpr;
    el.height = SD_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      sdStep(sim.current, dt * (reduce ? 0.5 : 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SD_W, SD_H);
      for (const m of sdScene(sim.current).marks) drawMark(ctx, m);
      setHanging((was) => (was === sim.current.held ? was : sim.current.held));
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [reduce]);

  const act = () => {
    if (sim.current.held) sdRelease(sim.current);
    else sdReset(sim.current);
  };

  return (
    <div className={styles.stage}>
      <canvas ref={canvas} className={styles.canvas} style={{ width: SD_W, height: SD_H }} aria-label="A slinky hanging from a hook by its top coil. Let go and the bottom hangs in the air while the collapse runs down the coil." />
      <div className={styles.controls}>
        <button type="button" onClick={act}>
          {hanging ? 'Let go' : 'Hang it again'}
        </button>
      </div>
      <p className={styles.caption}>
        A slinky hangs from a hook by its top coil. Let go and the bottom does not fall: it hangs there while the collapse runs down the
        coil, and only then does the whole thing fold up and drop.
      </p>
    </div>
  );
}
