"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  CH, CW, advance, createWorld, isSolved, pointerDown, pointerMove, pointerUp, reset, scramble, settleNow, solve, undo, type CubeWorld,
} from '../../packages/ui/src/components/rubiks-cube/cubeMath';
import { buildFrame, staticScene, type Item } from '../../packages/ui/src/components/rubiks-cube/cubeDesign';
import styles from './rubiks-cube.module.css';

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

export function RubiksCubePreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [slow, setSlow] = useState(false);
  const [moves, setMoves] = useState(0);
  const [solved, setSolved] = useState(true);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced });
  latest.current.slow = slow; latest.current.reduced = reduced;
  const actions = useRef<{ scramble: () => void; undo: () => void; solve: () => void; fresh: () => void }>({ scramble: () => {}, undo: () => {}, solve: () => {}, fresh: () => {} });

  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = CW * dpr; el.height = CH * dpr;
    let w: CubeWorld = createWorld(7);
    (el as unknown as { __world: () => CubeWorld }).__world = () => w;
    const bg = document.createElement('canvas');
    bg.width = CW * dpr; bg.height = CH * dpr;
    const bx = bg.getContext('2d')!;
    bx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintItems(bx, staticScene(), dpr);
    let raf = 0, last = 0;
    const sync = () => { setMoves(w.moves); setSolved(isSolved(w)); };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      w.slowRate = latest.current.slow ? 0.3 : 1;
      w.reduced = latest.current.reduced;
      advance(w, dt * w.slowRate);
      if (w.events.length) {
        if (w.events.includes('snap') || w.events.includes('solved')) sync();
        w.events.length = 0;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.drawImage(bg, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintItems(ctx, buildFrame(w), dpr);
    };
    raf = requestAnimationFrame(tick);
    actions.current = {
      scramble: () => { scramble(w); if (latest.current.reduced) { settleNow(w); sync(); } },
      undo: () => { if (undo(w) && latest.current.reduced) { settleNow(w); sync(); } },
      solve: () => { if (solve(w) && latest.current.reduced) { settleNow(w); sync(); } },
      fresh: () => { w = reset(w); (el as unknown as { __world: () => CubeWorld }).__world = () => w; sync(); },
    };
    const pos = (e: PointerEvent): [number, number] => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * CW, ((e.clientY - r.top) / r.height) * CH];
    };
    const down = (e: PointerEvent) => {
      const [x, y] = pos(e);
      el.setPointerCapture(e.pointerId);
      pointerDown(w, x, y);
    };
    const move = (e: PointerEvent) => { if (!w.drag) return; const [x, y] = pos(e); pointerMove(w, x, y); };
    const up = () => pointerUp(w);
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

  return (
    <div className={styles.stage}>
      <canvas ref={canvas} className={styles.canvas} role="img" aria-label="A Rubik's Cube. Drag a sticker to turn that layer, drag the background to turn the whole cube. Use the buttons to scramble, undo, solve or reset." />
      <div className={styles.readout} aria-live="polite">{solved ? (moves ? 'Solved' : 'Drag a face to turn a layer') : `${moves} moves`}</div>
      <div className={styles.controls}>
        <button type="button" onClick={() => actions.current.scramble()}>Scramble</button>
        <button type="button" onClick={() => actions.current.undo()}>Undo</button>
        <button type="button" onClick={() => actions.current.solve()}>Solve</button>
        <button type="button" onClick={() => actions.current.fresh()}>Reset</button>
        <button type="button" aria-pressed={slow} onClick={() => setSlow((v) => !v)}>Slow motion: {slow ? 'on' : 'off'}</button>
      </div>
    </div>
  );
}
