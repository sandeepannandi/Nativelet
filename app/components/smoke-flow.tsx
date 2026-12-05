"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { SF_N, SF_SIZE, clearFlow, createFlow, stepFlow, flowPixels, stirEnd, stirMove, stirStart } from '../../packages/ui/src/components/smoke-flow/smokeMath';
import styles from './smoke-flow.module.css';

export function SmokeFlowPreview() {
  const canvas = useRef<HTMLCanvasElement>(null), sim = useRef(createFlow());
  const [unavailable, setUnavailable] = useState(false);
  const [slow, setSlow] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced }); latest.current = { slow, reduced };
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) { setUnavailable(true); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = SF_SIZE * dpr; el.height = SF_SIZE * dpr;
    const off = document.createElement('canvas'); off.width = SF_N; off.height = SF_N;
    const octx = off.getContext('2d')!;
    const img = octx.createImageData(SF_N, SF_N);
    let raf = 0, last = 0, alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      stepFlow(sim.current, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduced);
      flowPixels(sim.current, img.data);
      octx.putImageData(img, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(off, 0, 0, SF_SIZE, SF_SIZE);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * SF_SIZE, ((e.clientY - r.top) / r.height) * SF_SIZE] as const; };
    const down = (e: PointerEvent) => { if (pointer !== -1) return; pointer = e.pointerId; el.setPointerCapture(pointer); const [x, y] = pos(e); stirStart(sim.current, x, y); };
    const move = (e: PointerEvent) => { if (e.pointerId !== pointer) return; const [x, y] = pos(e); stirMove(sim.current, x, y); };
    const up = (e: PointerEvent) => { if (e.pointerId !== pointer) return; pointer = -1; stirEnd(sim.current); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { alive = false; cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);
  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  const puff = () => { stirStart(sim.current, SF_SIZE / 2, SF_SIZE * 0.72); stirMove(sim.current, SF_SIZE / 2, SF_SIZE * 0.28); stirEnd(sim.current); };
  return <div className={styles.stage}>
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label="Smoke panel. Drag through the smoke to stir it into vortices; the dye follows your finger, then rises and fades." tabIndex={0}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); puff(); } }} />
    <div className={styles.controls}>
      <button onClick={() => clearFlow(sim.current)}>Clear</button>
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
    <p className={styles.hint}>Drag through the smoke. A real Navier-Stokes solver drives every wisp: advection, vortices, diffusion and fade.</p>
  </div>;
}
