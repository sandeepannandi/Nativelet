"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  CH, CW, advance, busy, createWorld, pointerDown, pointerMove, pointerUp, reset, shake, status, zoom, type JengaWorld,
} from '../../packages/ui/src/components/jenga-tower/jengaMath';
import { buildFrame, staticScene, type Item } from '../../packages/ui/src/components/jenga-tower/jengaDesign';
import styles from './jenga-tower.module.css';

/* Paint a draw list with Canvas2D. Blur uses the shadow trick so it works in every browser. */
export function paintItems(ctx: CanvasRenderingContext2D, items: Item[], dpr: number) {
  for (const it of items) {
    ctx.save();
    ctx.globalAlpha = it.alpha ?? 1;
    let fill: string | CanvasGradient = it.color;
    if (it.rgrad) {
      const g = ctx.createRadialGradient(it.rgrad.cx, it.rgrad.cy, 0, it.rgrad.cx, it.rgrad.cy, it.rgrad.r);
      g.addColorStop(0, it.rgrad.c0); g.addColorStop(1, it.rgrad.c1);
      fill = g;
    } else if (it.grad) {
      const g = ctx.createLinearGradient(it.grad.x0, it.grad.y0, it.grad.x1, it.grad.y1);
      g.addColorStop(0, it.grad.c0); g.addColorStop(1, it.grad.c1);
      fill = g;
    }
    const OFF = 6000;
    if (it.blur) {
      ctx.shadowColor = it.color;
      ctx.shadowBlur = it.blur * dpr;
      ctx.shadowOffsetX = OFF * dpr;
      ctx.translate(-OFF, 0);
    }
    ctx.beginPath();
    for (let i = 0; i < it.pts.length; i += 2) {
      if (i) ctx.lineTo(it.pts[i], it.pts[i + 1]); else ctx.moveTo(it.pts[i], it.pts[i + 1]);
    }
    ctx.closePath();
    if (it.stroke !== undefined) {
      ctx.strokeStyle = fill;
      ctx.lineWidth = it.stroke;
      ctx.lineJoin = 'round';
      ctx.stroke();
    } else {
      ctx.fillStyle = fill;
      ctx.fill('nonzero');
    }
    ctx.restore();
  }
}

export function JengaTowerPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [slow, setSlow] = useState(false);
  const [removed, setRemoved] = useState(0);
  const [fell, setFell] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced });
  latest.current.slow = slow; latest.current.reduced = reduced;
  const actions = useRef<{ bump: () => void; fresh: () => void }>({ bump: () => {}, fresh: () => {} });

  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = CW * dpr; el.height = CH * dpr;
    let w: JengaWorld = createWorld(3);
    (el as unknown as { __world: () => JengaWorld }).__world = () => w;
    const bg = document.createElement('canvas');
    bg.width = CW * dpr; bg.height = CH * dpr;
    const bx = bg.getContext('2d')!;
    bx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintItems(bx, staticScene(), dpr);
    let raf = 0, last = 0, dirty = true, wasBusy = true, sig = '';
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      w.slowRate = latest.current.slow ? 0.3 : 1;
      w.reduced = latest.current.reduced;
      const b = busy(w);
      if (b) advance(w, dt * w.slowRate);
      w.events.length = 0;
      if (!(b || wasBusy || dirty)) return;
      dirty = false; wasBusy = b;
      const st = status(w);
      const s = `${st.removed}|${st.fell}`;
      if (s !== sig) { sig = s; setRemoved(st.removed); setFell(st.fell); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.drawImage(bg, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintItems(ctx, buildFrame(w), dpr);
    };
    raf = requestAnimationFrame(tick);
    actions.current = {
      bump: () => { shake(w); dirty = true; },
      fresh: () => { w = reset(w); (el as unknown as { __world: () => JengaWorld }).__world = () => w; dirty = true; setRemoved(0); setFell(false); },
    };
    const pos = (e: PointerEvent | WheelEvent): [number, number] => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * CW, ((e.clientY - r.top) / r.height) * CH];
    };
    const down = (e: PointerEvent) => {
      const [x, y] = pos(e);
      el.setPointerCapture(e.pointerId);
      pointerDown(w, x, y); dirty = true;
    };
    const move = (e: PointerEvent) => { if (!w.pointer) return; const [x, y] = pos(e); pointerMove(w, x, y); dirty = true; };
    const up = () => { pointerUp(w); dirty = true; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(w, Math.exp(-e.deltaY * 0.0015)); dirty = true; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }, []);

  return (
    <div className={styles.stage}>
      <canvas ref={canvas} className={styles.canvas} role="img" aria-label="A Jenga tower. Drag a block to pull it out, drag the background to turn the view, scroll or pinch to zoom. Use the buttons to build a new tower or bump the table." />
      <div className={styles.readout} aria-live="polite">{fell ? 'The tower fell' : removed ? `${removed} block${removed === 1 ? '' : 's'} pulled out` : 'Drag a block to pull it out'}</div>
      <div className={styles.controls}>
        <button type="button" onClick={() => actions.current.fresh()}>New tower</button>
        <button type="button" onClick={() => actions.current.bump()}>Bump table</button>
        <button type="button" aria-pressed={slow} onClick={() => setSlow((v) => !v)}>Slow motion: {slow ? 'on' : 'off'}</button>
      </div>
    </div>
  );
}
