"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { LL_H, LL_W, createLl, llMove, llRelease, llScene, llSetHeat, llStir, llTouch, stepLl, type LlMark } from '../../packages/ui/src/components/lava-lamp/lavaMath';
import styles from './lava-lamp.module.css';

function drawMark(ctx: CanvasRenderingContext2D, m: LlMark, clips: Path2D[]) {
  ctx.save();
  for (const i of m.clip ?? []) ctx.clip(clips[i], 'evenodd');
  ctx.globalAlpha = m.alpha ?? 1;
  let style: string | CanvasGradient = m.color ?? '#000';
  if (m.grad) {
    const g = m.grad.radial ? ctx.createRadialGradient(m.grad.x0, m.grad.y0, 0, m.grad.x0, m.grad.y0, m.grad.radius ?? 1) : ctx.createLinearGradient(m.grad.x0, m.grad.y0, m.grad.x1, m.grad.y1);
    for (const [t, c] of m.grad.stops) g.addColorStop(t, c);
    style = g;
  }
  let p: Path2D;
  if (m.rect) { p = new Path2D(); p.roundRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3], m.rect[4]); }
  else if (m.circ) { p = new Path2D(); p.arc(m.circ[0], m.circ[1], m.circ[2], 0, Math.PI * 2); }
  else p = new Path2D(m.path ?? '');
  if (m.stroke) { ctx.strokeStyle = style; ctx.lineWidth = m.stroke; ctx.lineJoin = 'round'; ctx.lineCap = m.cap ?? 'butt'; ctx.stroke(p); }
  else { ctx.fillStyle = style; ctx.fill(p, 'evenodd'); }
  ctx.restore();
}

export function LavaLampPreview() {
  const canvas = useRef<HTMLCanvasElement>(null), sim = useRef(createLl());
  const [unavailable, setUnavailable] = useState(false);
  const [slow, setSlow] = useState(false);
  const [hot, setHot] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced }); latest.current = { slow, reduced };
  useEffect(() => { llSetHeat(sim.current, hot ? 1 : 0.6); }, [hot]);
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) { setUnavailable(true); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = LL_W * dpr; el.height = LL_H * dpr;
    let raf = 0, last = 0, alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      stepLl(sim.current, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduced);
      const scene = llScene(sim.current);
      const clips = scene.clips.map(d => new Path2D(d));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, LL_W, LL_H);
      for (const m of scene.marks) drawMark(ctx, m, clips);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * LL_W, ((e.clientY - r.top) / r.height) * LL_H] as const; };
    const down = (e: PointerEvent) => { if (pointer !== -1) return; pointer = e.pointerId; el.setPointerCapture(pointer); const [x, y] = pos(e); llTouch(sim.current, x, y); };
    const move = (e: PointerEvent) => { if (e.pointerId !== pointer) return; const [x, y] = pos(e); llMove(sim.current, x, y); };
    const up = (e: PointerEvent) => { if (e.pointerId !== pointer) return; pointer = -1; llRelease(sim.current); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { alive = false; cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);
  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return <div className={styles.stage}>
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label="Lava lamp. Press near the wax to warm it and drag to pull it along. Press at the base to heat the pool." tabIndex={0}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); llStir(sim.current); } }} />
    <div className={styles.controls}>
      <button onClick={() => llStir(sim.current)}>Stir</button>
      <button aria-pressed={hot} onClick={() => setHot(v => !v)}>{hot ? 'Heat: high' : 'Heat: normal'}</button>
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
  </div>;
}
