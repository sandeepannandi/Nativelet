"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  FC_H,
  FC_W,
  createForceChains,
  forceChainsMove,
  forceChainsPress,
  forceChainsRelease,
  forceChainsScene,
  forceChainsSetPolarizer,
  forceChainsTouch,
  stepForceChains,
  type FcMark,
} from '../../packages/ui/src/components/force-chains/forceChainsMath';
import styles from './force-chains.module.css';

function drawMark(ctx: CanvasRenderingContext2D, m: FcMark) {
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

export function ForceChainsPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(createForceChains());
  const [pressed, setPressed] = useState(false);
  const [linear, setLinear] = useState(false);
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
    el.width = FC_W * dpr;
    el.height = FC_H * dpr;
    const field = document.createElement('canvas');
    const fieldCtx = field.getContext('2d');
    if (!fieldCtx) {
      setUnavailable(true);
      return;
    }
    let raf = 0;
    let last = 0;
    let alive = true;
    let lastVersion = -1;
    let fieldImageData: ImageData | null = null;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      const busy = s.grab >= 0 || s.jawHeld || Math.abs(s.jawTarget - s.jaw) > 0.5;
      stepForceChains(s, dt * (latest.current.reduced ? 0.5 : 1), latest.current.reduced);
      const scene = forceChainsScene(s, busy ? 0.55 : 1);
      const { raster } = scene;
      if (raster.version === lastVersion) return;
      lastVersion = raster.version;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, FC_W, FC_H);
      for (const m of scene.marks) if (!m.over) drawMark(ctx, m);
      if (!fieldImageData || fieldImageData.width !== raster.w || fieldImageData.height !== raster.h) {
        field.width = raster.w;
        field.height = raster.h;
        fieldImageData = fieldCtx.createImageData(raster.w, raster.h);
      }
      fieldImageData.data.set(raster.data);
      fieldCtx.putImageData(fieldImageData, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(field, 0, 0, FC_W, FC_H);
      ctx.globalCompositeOperation = 'source-over';
      for (const m of scene.marks) if (m.over) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * FC_W, ((e.clientY - r.top) / r.height) * FC_H] as const;
    };
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      el.setPointerCapture(pointer);
      const [x, y] = pos(e);
      forceChainsTouch(sim.current, x, y);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [x, y] = pos(e);
      forceChainsMove(sim.current, x, y);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      forceChainsRelease(sim.current);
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

  const togglePress = () => {
    const next = !pressed;
    setPressed(next);
    forceChainsPress(sim.current, next);
  };
  const togglePolarizer = () => {
    const next = !linear;
    setLinear(next);
    forceChainsSetPolarizer(sim.current, next ? 'linear' : 'circular');
  };

  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        role="img"
        aria-label="A pile of clear plastic discs squeezed between a press and a fixed wall, seen through a polariscope. Rainbow fringes trace the force chains carrying the load."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            togglePress();
          }
        }}
      />
      <div className={styles.controls}>
        <button aria-pressed={pressed} onClick={togglePress}>{pressed ? 'Release' : 'Press'}</button>
        <button aria-pressed={linear} onClick={togglePolarizer}>{linear ? 'Linear polarizer' : 'Circular polarizer'}</button>
      </div>
    </div>
  );
}
