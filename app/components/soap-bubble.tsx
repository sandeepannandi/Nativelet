"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { BB_H, BB_W, bbBlowOne, bbMove, bbPopAll, bbRelease, bbScene, bbTouch, createBb, stepBb, type BbMark } from '../../packages/ui/src/components/soap-bubble/bubbleMath';
import styles from './soap-bubble.module.css';

function drawMark(ctx: CanvasRenderingContext2D, m: BbMark, clips: Path2D[]) {
  ctx.save();
  if (m.clip != null) ctx.clip(clips[m.clip]);
  ctx.globalAlpha = m.alpha ?? 1;
  let style: string | CanvasGradient = m.color ?? '#000';
  if (m.grad) {
    const g = m.grad.radial ? ctx.createRadialGradient(m.grad.x0, m.grad.y0, 0, m.grad.x0, m.grad.y0, m.grad.radius ?? 1) : ctx.createLinearGradient(m.grad.x0, m.grad.y0, m.grad.x1, m.grad.y1);
    for (const [t, c] of m.grad.stops) g.addColorStop(t, c);
    style = g;
  }
  let p: Path2D;
  if (m.rect) { p = new Path2D(); p.rect(m.rect[0], m.rect[1], m.rect[2], m.rect[3]); }
  else if (m.circ) { p = new Path2D(); p.arc(m.circ[0], m.circ[1], m.circ[2], 0, Math.PI * 2); }
  else p = new Path2D(m.path ?? '');
  if (m.stroke) { ctx.strokeStyle = style; ctx.lineWidth = m.stroke; ctx.lineJoin = 'round'; ctx.lineCap = m.cap ?? 'butt'; ctx.stroke(p); }
  else { ctx.fillStyle = style; ctx.fill(p); }
  ctx.restore();
}

export function SoapBubblePreview() {
  const canvas = useRef<HTMLCanvasElement>(null), sim = useRef(createBb());
  const [unavailable, setUnavailable] = useState(false);
  const [slow, setSlow] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced }); latest.current = { slow, reduced };
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) { setUnavailable(true); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = BB_W * dpr; el.height = BB_H * dpr;
    let raf = 0, last = 0, alive = true;
    if (!sim.current.bubbles.length) { bbBlowOne(sim.current); }
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      stepBb(sim.current, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduced);
      const scene = bbScene(sim.current);
      const clips = scene.clips.map(d => new Path2D(d));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, BB_W, BB_H);
      for (const m of scene.marks) drawMark(ctx, m, clips);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * BB_W, ((e.clientY - r.top) / r.height) * BB_H] as const; };
    const down = (e: PointerEvent) => { if (pointer !== -1) return; pointer = e.pointerId; el.setPointerCapture(pointer); const [x, y] = pos(e); bbTouch(sim.current, x, y); };
    const move = (e: PointerEvent) => { if (e.pointerId !== pointer) return; const [x, y] = pos(e); bbMove(sim.current, x, y); };
    const up = (e: PointerEvent) => { if (e.pointerId !== pointer) return; pointer = -1; bbRelease(sim.current); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { alive = false; cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);
  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return <div className={styles.stage}>
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label="Soap bubbles. Press and hold to blow a bubble, release to let it drift, tap a bubble to pop it." tabIndex={0}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); bbBlowOne(sim.current); } }} />
    <div className={styles.controls}>
      <button onClick={() => bbBlowOne(sim.current)}>Blow a bubble</button>
      <button onClick={() => bbPopAll(sim.current, latest.current.reduced)}>Pop all</button>
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
  </div>;
}
