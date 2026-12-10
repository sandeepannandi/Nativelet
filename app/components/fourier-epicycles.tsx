"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  FE_H,
  FE_PRESETS,
  FE_W,
  createFourierEpicycles,
  feReplay,
  feReset,
  feScene,
  feSetOptions,
  feSetStroke,
  stepFe,
  type FeMark,
} from '../../packages/ui/src/components/fourier-epicycles/fourierMath';
import styles from './fourier-epicycles.module.css';

function drawMark(ctx: CanvasRenderingContext2D, m: FeMark) {
  ctx.save();
  ctx.globalAlpha = m.alpha ?? 1;
  let style: string | CanvasGradient = m.color ?? '#000';
  if (m.grad) {
    const g = m.grad.radial
      ? ctx.createRadialGradient(m.grad.x0, m.grad.y0, 0, m.grad.x0, m.grad.y0, m.grad.radius ?? 1)
      : ctx.createLinearGradient(m.grad.x0, m.grad.y0, m.grad.x1 ?? m.grad.x0, m.grad.y1 ?? m.grad.y0);
    for (const [t, c] of m.grad.stops) g.addColorStop(t, c);
    style = g;
  }
  let p: Path2D;
  if (m.rect) {
    p = new Path2D();
    p.roundRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3], m.rect[4]);
  } else if (m.circ) {
    p = new Path2D();
    p.arc(m.circ[0], m.circ[1], m.circ[2], 0, Math.PI * 2);
  } else p = new Path2D(m.path ?? '');
  if (m.stroke) {
    ctx.strokeStyle = style;
    ctx.lineWidth = m.stroke;
    ctx.lineJoin = 'round';
    ctx.lineCap = m.cap ?? 'butt';
    ctx.stroke(p);
  } else {
    ctx.fillStyle = style;
    ctx.fill(p, 'evenodd');
  }
  ctx.restore();
}

const DETAILS = ['simple', 'trace', 'detail'] as const;
type DetailName = (typeof DETAILS)[number];

export function FourierEpicyclesPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(createFourierEpicycles());
  const [detail, setDetail] = useState<DetailName>('trace');
  const [unavailable, setUnavailable] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ reduced });
  latest.current = { reduced };

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) {
      setUnavailable(true);
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = FE_W * dpr;
    el.height = FE_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    let ink: { x: number; y: number }[] = [];
    let drawing = false;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      stepFe(sim.current, dt * (latest.current.reduced ? 0.5 : 1));
      const scene = feScene(sim.current);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, FE_W, FE_H);
      for (const m of scene.marks) if (!m.over) drawMark(ctx, m);
      if (drawing && ink.length > 1) {
        let d = `M ${ink[0].x} ${ink[0].y}`;
        for (let i = 1; i < ink.length; i += 1) d += ` L ${ink[i].x} ${ink[i].y}`;
        drawMark(ctx, { path: d, stroke: 2, color: '#f6bd63', alpha: 0.85, cap: 'round' });
      }
      for (const m of scene.marks) if (m.over) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * FE_W, y: ((e.clientY - r.top) / r.height) * FE_H };
    };
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      el.setPointerCapture(pointer);
      ink = [pos(e)];
      drawing = true;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const p = pos(e);
      const prev = ink[ink.length - 1];
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 2) ink.push(p);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      drawing = false;
      if (ink.length > 3) feSetStroke(sim.current, ink);
      ink = [];
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);

  const cycleDetail = () => {
    const next = DETAILS[(DETAILS.indexOf(detail) + 1) % DETAILS.length];
    setDetail(next);
    feSetOptions(sim.current, FE_PRESETS[next]);
  };

  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        role="img"
        aria-label="A Fourier epicycle machine. The circles are the harmonics of a drawn path and their tips add up to the path itself. Draw a stroke to replace it."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            feReplay(sim.current);
          }
        }}
      />
      <div className={styles.controls}>
        <button onClick={() => feReplay(sim.current)}>Replay</button>
        <button onClick={() => feReset(sim.current)}>Reset</button>
        <button aria-pressed={detail !== 'trace'} onClick={cycleDetail}>
          {detail === 'simple' ? '10 circles' : detail === 'trace' ? '48 circles' : '110 circles'}
        </button>
      </div>
    </div>
  );
}
