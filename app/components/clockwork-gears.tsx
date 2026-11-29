"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  CH, CW, advance, busy, createWorld, kick, pointerDown, pointerMove, pointerUp, reset, setFreeRun, status, type World,
} from '../../packages/ui/src/components/clockwork-gears/gearMath';
import { buildFrame, staticScene, type Item } from '../../packages/ui/src/components/clockwork-gears/gearDesign';
import styles from './clockwork-gears.module.css';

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

export function ClockworkGearsPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [slow, setSlow] = useState(false);
  const [free, setFree] = useState(false);
  const [wind, setWind] = useState(0.55);
  const [ticking, setTicking] = useState(true);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced, free });
  latest.current.slow = slow; latest.current.reduced = reduced; latest.current.free = free;
  const actions = useRef<{ kick: () => void; fresh: () => void }>({ kick: () => {}, fresh: () => {} });

  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = CW * dpr; el.height = CH * dpr;
    let w: World = createWorld();
    (el as unknown as { __world: () => World }).__world = () => w;
    const bg = document.createElement('canvas');
    bg.width = CW * dpr; bg.height = CH * dpr;
    const bx = bg.getContext('2d')!;
    bx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintItems(bx, staticScene(), dpr);
    let raf = 0, last = 0, dirty = true, wasBusy = true, sig = '', dragging = false;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      setFreeRun(w, latest.current.free);
      w.slowRate = latest.current.slow ? 0.3 : 1;
      w.reduced = latest.current.reduced;
      const b = busy(w);
      if (b) advance(w, dt * w.slowRate);
      w.events.length = 0;
      if (!(b || wasBusy || dirty)) return;
      dirty = false; wasBusy = b;
      const st = status(w);
      const s = `${Math.round(st.wind * 100)}|${st.ticking}`;
      if (s !== sig) { sig = s; setWind(st.wind); setTicking(st.ticking); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.drawImage(bg, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintItems(ctx, buildFrame(w), dpr);
    };
    raf = requestAnimationFrame(tick);
    actions.current = {
      kick: () => { kick(w); dirty = true; },
      fresh: () => { w = reset(); (el as unknown as { __world: () => World }).__world = () => w; setFree(false); dirty = true; },
    };
    const pos = (e: PointerEvent): [number, number] => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * CW, ((e.clientY - r.top) / r.height) * CH];
    };
    const down = (e: PointerEvent) => {
      const [x, y] = pos(e);
      el.setPointerCapture(e.pointerId);
      dragging = true;
      pointerDown(w, x, y); dirty = true;
    };
    const move = (e: PointerEvent) => { if (!dragging) return; const [x, y] = pos(e); pointerMove(w, x, y); dirty = true; };
    const up = () => { dragging = false; pointerUp(w); dirty = true; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);

  const pct = Math.round(wind * 100);
  return (
    <div className={styles.stage}>
      <canvas ref={canvas} className={styles.canvas} role="img" aria-label="A clockwork movement with meshing brass gears, a lever escapement and a balance wheel. Drag the crown to wind the spring, drag a gear to turn it, drag the balance to hold it. Use the buttons to kick the balance, run the train free, or slow time." />
      <div className={styles.readout} aria-live="polite">{free ? `Free run, spring ${pct}%` : ticking ? `Ticking, spring ${pct}%` : pct < 3 ? 'Spring spent. Drag the crown to wind' : 'Stopped. Kick the balance'}</div>
      <div className={styles.controls}>
        <button type="button" onClick={() => actions.current.kick()}>Kick balance</button>
        <button type="button" onClick={() => actions.current.fresh()}>Rewind</button>
        <button type="button" aria-pressed={free} onClick={() => setFree((v) => !v)}>Free run: {free ? 'on' : 'off'}</button>
        <button type="button" aria-pressed={slow} onClick={() => setSlow((v) => !v)}>Slow motion: {slow ? 'on' : 'off'}</button>
      </div>
    </div>
  );
}
