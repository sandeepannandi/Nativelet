"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  CW_H,
  CW_W,
  cwCreate,
  cwDrag,
  cwGrab,
  cwRelease,
  cwScene,
  cwStep,
  cwToggle,
  type CwMark,
} from '../../packages/ui/src/components/card-wallet/walletMath';
import styles from './card-wallet.module.css';

const paths = new Map<string, Path2D>();

function drawMark(ctx: CanvasRenderingContext2D, m: CwMark) {
  ctx.save();
  ctx.globalAlpha = m.alpha ?? 1;
  if (m.blur) ctx.filter = `blur(${m.blur * ctx.getTransform().a}px)`;
  const xf = m.xf;
  if (xf) {
    ctx.translate(xf.ox, xf.oy);
    if (xf.rot) ctx.rotate(xf.rot);
    if (xf.sx != null && xf.sx !== 1) ctx.scale(xf.sx, 1);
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
    ctx.lineCap = 'round';
    ctx.stroke(p);
  } else {
    ctx.fillStyle = style;
    ctx.fill(p, 'evenodd');
  }
  ctx.restore();
}

export function CardWalletPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(cwCreate(5));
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
    el.width = CW_W * dpr;
    el.height = CW_H * dpr;
    // Pebbled leather has thousands of tiny strokes. Raster it once per
    // instance at the display density, not once per animation frame.
    const leather = document.createElement('canvas');
    leather.width = el.width;
    leather.height = el.height;
    const leatherCtx = leather.getContext('2d');
    if (leatherCtx) {
      leatherCtx.scale(dpr, dpr);
      const scene = cwScene(sim.current);
      for (let i = scene.artFrom; i < scene.marks.length; i++) drawMark(leatherCtx, scene.marks[i]);
    }
    let raf = 0;
    let last = 0;
    let alive = true;
    let grabbed = -1;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      cwStep(sim.current, dt * (latest.current.reduced ? 0.6 : 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, CW_W, CW_H);
      const scene = cwScene(sim.current);
      const end = leatherCtx ? scene.artFrom : scene.marks.length;
      for (let i = 0; i < end; i++) drawMark(ctx, scene.marks[i]);
      if (leatherCtx) ctx.drawImage(leather, 0, 0, CW_W, CW_H);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * CW_W, ((e.clientY - r.top) / r.height) * CW_H] as const;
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
      grabbed = cwGrab(sim.current, x, y);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer || grabbed < 0) return;
      const [x, y] = pos(e);
      moved = Math.max(moved, Math.hypot(x - fromX, y - fromY));
      cwDrag(sim.current, x, y);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      if (grabbed >= 0) cwRelease(sim.current);
      // A press that never moved is a tap, on a card or on the leather: it opens or closes the wallet.
      if (moved < 8) cwToggle(sim.current);
      grabbed = -1;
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
        aria-label="A tan leather card wallet holding five cards. Tap the wallet to fan the cards out, then drag a card away from the fan and it lifts and turns to show its striped back."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            cwToggle(sim.current);
          }
        }}
      />
    </div>
  );
}
