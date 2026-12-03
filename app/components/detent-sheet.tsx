"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { DS_H, DS_W, createDs, dsMove, dsRelease, dsScene, dsSnapTo, dsTouch, stepDs, type DetentName, type DsMark } from '../../packages/ui/src/components/detent-sheet/sheetMath';
import styles from './detent-sheet.module.css';

function drawMark(ctx: CanvasRenderingContext2D, m: DsMark, clips: Path2D[]) {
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

export function DetentSheetPreview() {
  const canvas = useRef<HTMLCanvasElement>(null), sim = useRef(createDs());
  const [unavailable, setUnavailable] = useState(false);
  const [slow, setSlow] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced }); latest.current = { slow, reduced };
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) { setUnavailable(true); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = DS_W * dpr; el.height = DS_H * dpr;
    let raf = 0, last = 0, alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      stepDs(sim.current, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduced);
      const scene = dsScene(sim.current);
      const clips = scene.clips.map(d => new Path2D(d));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, DS_W, DS_H);
      for (const m of scene.marks) drawMark(ctx, m, clips);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const posY = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return ((e.clientY - r.top) / r.height) * DS_H; };
    const posX = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * DS_W; };
    const down = (e: PointerEvent) => { if (pointer !== -1) return; if (dsTouch(sim.current, posX(e), posY(e)) !== 'grab') return; pointer = e.pointerId; el.setPointerCapture(pointer); };
    const move = (e: PointerEvent) => { if (e.pointerId !== pointer) return; dsMove(sim.current, posY(e)); };
    const up = (e: PointerEvent) => { if (e.pointerId !== pointer) return; pointer = -1; dsRelease(sim.current); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { alive = false; cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);
  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  const snap = (name: DetentName) => dsSnapTo(sim.current, name);
  return <div className={styles.stage}>
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label="Bottom sheet with three stops: collapsed, half and full. Drag up or down to move it. A hard fling skips the stop in between." tabIndex={0}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); snap('half'); } if (e.key === 'ArrowUp') { e.preventDefault(); snap('full'); } if (e.key === 'ArrowDown') { e.preventDefault(); snap('collapsed'); } }} />
    <div className={styles.controls}>
      <button onClick={() => snap('collapsed')}>Collapse</button>
      <button onClick={() => snap('half')}>Half</button>
      <button onClick={() => snap('full')}>Full</button>
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
  </div>;
}
