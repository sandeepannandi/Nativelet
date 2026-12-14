"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  TW_H,
  TW_W,
  tapeCreate,
  tapeDrag,
  tapeGrab,
  tapeHitLock,
  tapeDragLock,
  tapeRelease,
  tapeReleaseLock,
  tapeScene,
  tapeStep,
  tapeToggleLock,
  type TwMark,
} from '../../packages/ui/src/components/tape-measure/tapeMath';
import styles from './tape-measure.module.css';

const paths = new Map<string, Path2D>();

function drawMark(ctx: CanvasRenderingContext2D, m: TwMark) {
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

export function TapeMeasurePreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(tapeCreate());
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
    el.width = TW_W * dpr;
    el.height = TW_H * dpr;
    // Open with the blade half out and the lock down, so the component reads
    // as a tape measure before anyone touches it.
    sim.current.len = 170;
    sim.current.reach = 170;
    sim.current.dir = 0.34;
    sim.current.locked = true;
    let raf = 0;
    let last = 0;
    let alive = true;
    let grabbed = false;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      tapeStep(sim.current, dt * (latest.current.reduced ? 0.6 : 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, TW_W, TW_H);
      const scene = tapeScene(sim.current);
      for (const m of scene.marks) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    let onLock = false;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * TW_W, ((e.clientY - r.top) / r.height) * TW_H] as const;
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
      onLock = tapeHitLock(x, y);
      grabbed = onLock ? false : tapeGrab(sim.current, x, y);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [x, y] = pos(e);
      moved = Math.max(moved, Math.hypot(x - fromX, y - fromY));
      if (onLock) tapeDragLock(sim.current, y);
      else if (grabbed) tapeDrag(sim.current, x, y);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      if (onLock) tapeReleaseLock(sim.current);
      else if (grabbed) tapeRelease(sim.current);
      // A press that never moved is a tap on the case: the thumb lock slides.
      else if (moved < 8) tapeToggleLock(sim.current);
      grabbed = false;
      onLock = false;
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
        aria-label="A yellow tape measure. Pull the blade out in any direction and it follows your finger, bending where you pull. Slide the thumb lock on the case to hold it, then let go and the blade springs back and stops with a rattle."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            tapeToggleLock(sim.current);
          }
        }}
      />
    </div>
  );
}
