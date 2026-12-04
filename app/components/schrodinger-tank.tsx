"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { LAYOUTS, LAYOUT_LABEL, SQ_N, SQ_SIZE, aimEnd, aimMove, aimStart, createTank, setLayout, stepTank, tankPixels, type Layout } from '../../packages/ui/src/components/schrodinger-tank/schrodingerMath';
import styles from './schrodinger-tank.module.css';

export function SchrodingerTankPreview() {
  const canvas = useRef<HTMLCanvasElement>(null), sim = useRef(createTank('double'));
  const [unavailable, setUnavailable] = useState(false);
  const [slow, setSlow] = useState(false);
  const [mode, setMode] = useState<Layout>('double');
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced }); latest.current = { slow, reduced };
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) { setUnavailable(true); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = SQ_SIZE * dpr; el.height = SQ_SIZE * dpr;
    const off = document.createElement('canvas'); off.width = SQ_N; off.height = SQ_N;
    const octx = off.getContext('2d')!;
    const img = octx.createImageData(SQ_N, SQ_N);
    let raf = 0, last = 0, alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      stepTank(sim.current, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduced);
      tankPixels(sim.current, img.data);
      octx.putImageData(img, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(off, 0, 0, SQ_SIZE, SQ_SIZE);
      const a = sim.current.aim;
      if (a.on) { // aim arrow
        const sx = (a.x / SQ_N) * SQ_SIZE, sy = (a.y / SQ_N) * SQ_SIZE;
        ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + a.px * 120, sy + a.py * 120); ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.stroke();
      }
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * SQ_SIZE, ((e.clientY - r.top) / r.height) * SQ_SIZE] as const; };
    const down = (e: PointerEvent) => { if (pointer !== -1) return; pointer = e.pointerId; el.setPointerCapture(pointer); const [x, y] = pos(e); aimStart(sim.current, x, y); };
    const move = (e: PointerEvent) => { if (e.pointerId !== pointer) return; const [x, y] = pos(e); aimMove(sim.current, x, y); };
    const up = (e: PointerEvent) => { if (e.pointerId !== pointer) return; pointer = -1; aimEnd(sim.current); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { alive = false; cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);
  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return <div className={styles.stage}>
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label="Quantum wavepacket tank. Press to place a packet, drag to set its momentum and release to fire it. Colour is phase, brightness is probability." tabIndex={0}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setLayout(sim.current, mode); } }} />
    <div className={styles.controls}>
      {LAYOUTS.map(l => <button key={l} aria-pressed={mode === l} onClick={() => { setMode(l); setLayout(sim.current, l); }}>{LAYOUT_LABEL[l]}</button>)}
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
    <p className={styles.hint}>Press, drag and release to fire a packet. Hue is phase, brightness is probability.</p>
  </div>;
}
