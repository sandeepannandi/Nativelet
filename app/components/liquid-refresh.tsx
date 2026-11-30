"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { LQ_H, LQ_W, createLq, lqBegin, lqDrag, lqFinish, lqRelease, lqScene, lqTouch, stepLq, takeEvents, type LqMark } from '../../packages/ui/src/components/liquid-refresh/refreshMath';
import styles from './liquid-refresh.module.css';

function roundRect(p: Path2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r); p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath();
}

function drawMark(ctx: CanvasRenderingContext2D, m: LqMark, blob: Path2D | null) {
  if (m.clip && !blob) return;
  ctx.save();
  if (m.clip && blob) { ctx.clip(blob); if (m.clipTo) ctx.clip(new Path2D(m.clipTo)); }
  if (m.xf) { ctx.translate(m.xf[2], m.xf[3]); ctx.scale(m.xf[0], m.xf[1]); }
  ctx.globalAlpha = m.alpha ?? 1;
  let style: string | CanvasGradient = m.color ?? '#000';
  if (m.grad) {
    const g = m.grad.radial ? ctx.createRadialGradient(m.grad.x0, m.grad.y0, 0, m.grad.x0, m.grad.y0, m.grad.radius ?? 1) : ctx.createLinearGradient(m.grad.x0, m.grad.y0, m.grad.x1, m.grad.y1);
    for (const [t, c] of m.grad.stops) g.addColorStop(t, c);
    style = g;
  }
  let p: Path2D;
  if (m.rect) { p = new Path2D(); roundRect(p, ...m.rect); }
  else if (m.circ) { p = new Path2D(); p.arc(m.circ[0], m.circ[1], m.circ[2], 0, Math.PI * 2); }
  else p = new Path2D(m.path ?? '');
  if (m.stroke) { ctx.strokeStyle = style; ctx.lineWidth = m.stroke; ctx.lineJoin = 'round'; ctx.lineCap = m.cap ?? 'butt'; ctx.stroke(p); }
  else { ctx.fillStyle = style; ctx.fill(p); }
  ctx.restore();
}

export function LiquidRefreshPreview() {
  const canvas = useRef<HTMLCanvasElement>(null), sim = useRef(createLq());
  const [unavailable, setUnavailable] = useState(false);
  const [slow, setSlow] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced }); latest.current = { slow, reduced };
  const dirty = useRef(true);
  const nudge = () => { dirty.current = true; };
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) { setUnavailable(true); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = LQ_W * dpr; el.height = LQ_H * dpr;
    let raf = 0, last = 0, alive = true;
    const timers: number[] = [];
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const s = sim.current;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      if (s.phase === 'idle' && !dirty.current) return;
      dirty.current = false;
      stepLq(s, dt * (latest.current.slow ? 0.22 : 1), latest.current.reduced);
      for (const e of takeEvents(s)) if (e === 'refresh') timers.push(window.setTimeout(() => lqFinish(sim.current), 1900));
      const scene = lqScene(s);
      const blob = scene.blob ? new Path2D(scene.blob) : null;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, LQ_W, LQ_H);
      for (const m of scene.marks) drawMark(ctx, m, blob);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1, x0 = 0, y0 = 0;
    const scaleOf = () => LQ_W / el.getBoundingClientRect().width;
    const down = (e: PointerEvent) => { if (pointer !== -1) return; if (lqTouch(sim.current, 0) === 'busy') return; pointer = e.pointerId; x0 = e.clientX; y0 = e.clientY; el.setPointerCapture(pointer); dirty.current = true; };
    const move = (e: PointerEvent) => { if (e.pointerId !== pointer) return; const k = scaleOf(); lqDrag(sim.current, (e.clientX - x0) * k, (e.clientY - y0) * k); dirty.current = true; };
    const up = (e: PointerEvent) => { if (e.pointerId !== pointer) return; pointer = -1; lqRelease(sim.current); dirty.current = true; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { alive = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);
  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return <div className={styles.stage}>
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label="Liquid pull to refresh. Pull the list down to draw a drop of water out of the top edge, then release to refresh." tabIndex={0}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); lqBegin(sim.current); nudge(); } }} />
    <div className={styles.controls}>
      <button onClick={() => { lqBegin(sim.current); nudge(); }}>Refresh</button>
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
  </div>;
}
