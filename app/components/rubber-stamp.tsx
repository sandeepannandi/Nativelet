"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  RS_H,
  RS_W,
  rsCreate,
  rsDrag,
  rsGrab,
  rsRelease,
  rsScene,
  rsStep,
  rsTap,
  type RsMark,
} from '../../packages/ui/src/components/rubber-stamp/stampMath';
import styles from './rubber-stamp.module.css';

const paths = new Map<string, Path2D>();

function drawMark(ctx: CanvasRenderingContext2D, m: RsMark) {
  ctx.save();
  ctx.globalAlpha = m.alpha ?? 1;
  const xf = m.xf;
  if (xf) {
    const px = xf.px ?? 0;
    const py = xf.py ?? 0;
    ctx.translate(xf.ox + px, xf.oy + py);
    if (xf.rot) ctx.rotate(xf.rot);
    if ((xf.sx != null && xf.sx !== 1) || (xf.sy != null && xf.sy !== 1)) ctx.scale(xf.sx ?? 1, xf.sy ?? 1);
    ctx.translate(-px, -py);
  }
  const paint = m.fill;
  let style: string | CanvasGradient = typeof paint === 'string' ? paint : m.stroke ?? '#000';
  if (paint && typeof paint === 'object') {
    const g = paint.radial
      ? ctx.createRadialGradient(paint.x0, paint.y0, 0, paint.x0, paint.y0, paint.radius ?? 1)
      : ctx.createLinearGradient(paint.x0, paint.y0, paint.x1 ?? paint.x0, paint.y1 ?? paint.y0);
    for (const [t, c] of paint.stops) g.addColorStop(t, c);
    style = g;
  }
  let p: Path2D;
  if (m.k === 'rect') {
    p = new Path2D();
    p.roundRect(m.x, m.y, m.w, m.h, m.r);
  } else if (m.k === 'circ') {
    p = new Path2D();
    p.arc(m.x, m.y, m.r, 0, Math.PI * 2);
  } else {
    p = paths.get(m.d) ?? new Path2D(m.d);
    paths.set(m.d, p);
  }
  if (m.stroke) {
    ctx.strokeStyle = style;
    ctx.lineWidth = m.sw ?? 1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'cap' in m && m.cap === 'round' ? 'round' : 'butt';
    ctx.stroke(p);
  } else {
    ctx.fillStyle = style;
    ctx.fill(p, 'evenodd');
  }
  ctx.restore();
}

export function RubberStampPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(rsCreate());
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
    el.width = RS_W * dpr;
    el.height = RS_H * dpr;
    // Open with one impression on the page so the mark is there to see.
    rsTap(sim.current, RS_W / 2);
    sim.current.ink = 0.66;
    let raf = 0;
    let last = 0;
    let alive = true;
    let grabbed = false;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      rsStep(sim.current, dt * (latest.current.reduced ? 0.6 : 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, RS_W, RS_H);
      const scene = rsScene(sim.current);
      for (const m of scene.marks) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * RS_W, ((e.clientY - r.top) / r.height) * RS_H] as const;
    };
    let moved = 0;
    let fromX = 0;
    let fromY = 0;
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      try {
        el.setPointerCapture(pointer);
      } catch {
        // A pointer that is already gone cannot be captured; the drag still works.
      }
      const [x, y] = pos(e);
      fromX = x;
      fromY = y;
      moved = 0;
      grabbed = rsGrab(sim.current, x, y);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [x, y] = pos(e);
      moved = Math.max(moved, Math.hypot(x - fromX, y - fromY));
      if (grabbed) rsDrag(sim.current, x, y);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      const [x] = pos(e);
      if (grabbed) rsRelease(sim.current);
      // A press that never moved is a tap: the stamp comes down there and prints.
      else if (moved < 8) rsTap(sim.current, x);
      grabbed = false;
      moved = 0;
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

  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        role="img"
        aria-label="A wooden rubber stamp on a document. Drag it down onto the page to print an APPROVED mark, or drag it across to the ink pad to re-ink it."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            rsTap(sim.current, RS_W / 2);
          }
        }}
      />
    </div>
  );
}
