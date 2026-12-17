"use client";
import { useEffect, useRef, useState } from 'react';
import {
  SS_H,
  SS_PEN_Y,
  SS_W,
  ssCreate,
  ssNewSheet,
  ssPaperSpeed,
  ssReleaseFinger,
  ssScene,
  ssSetFinger,
  ssSetPaper,
  ssStep,
  type SsMark,
} from '../../packages/ui/src/components/seismograph/seismoMath';
import styles from './seismograph.module.css';

const paths = new Map<string, Path2D>();

function drawMark(ctx: CanvasRenderingContext2D, m: SsMark) {
  ctx.save();
  ctx.globalAlpha = m.alpha ?? 1;
  const xf = m.xf;
  if (xf) {
    const px = xf.px ?? 0;
    const py = xf.py ?? 0;
    ctx.translate(xf.ox + px, xf.oy + py);
    if (xf.rot) ctx.rotate(xf.rot);
    if ((xf.sx != null && xf.sx !== 1) || (xf.sy != null && xf.sy !== 1)) ctx.scale(xf.sx ?? 1, xf.sy ?? 1);
    ctx.translate(-px, -py);
  }
  if (m.k === 'poly') {
    ctx.beginPath();
    for (let i = 0; i < m.pts.length; i += 2) {
      if (i === 0) ctx.moveTo(m.pts[i], m.pts[i + 1]);
      else ctx.lineTo(m.pts[i], m.pts[i + 1]);
    }
    ctx.strokeStyle = m.stroke ?? '#000';
    ctx.lineWidth = m.sw ?? 1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    return;
  }
  const paint = m.fill;
  let style: string | CanvasGradient = typeof paint === 'string' ? paint : m.stroke ?? '#000';
  if (paint && typeof paint === 'object') {
    const g = paint.radial
      ? ctx.createRadialGradient(paint.x0, paint.y0, 0, paint.x0, paint.y0, paint.radius ?? 1)
      : ctx.createLinearGradient(paint.x0, paint.y0, paint.x1 ?? paint.x0, paint.y1 ?? paint.y0);
    for (const [t, c] of paint.stops) g.addColorStop(t, c);
    style = g;
  }
  let p: Path2D;
  if (m.k === 'rect') {
    p = new Path2D();
    p.roundRect(m.x, m.y, m.w, m.h, m.r);
  } else if (m.k === 'circ') {
    p = new Path2D();
    p.arc(m.x, m.y, m.r, 0, Math.PI * 2);
  } else {
    p = paths.get(m.d) ?? new Path2D(m.d);
    paths.set(m.d, p);
  }
  if (m.stroke) {
    ctx.strokeStyle = style;
    ctx.lineWidth = m.sw ?? 1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'cap' in m && m.cap === 'round' ? 'round' : 'butt';
    ctx.stroke(p);
  } else {
    ctx.fillStyle = style;
    ctx.fill(p, 'evenodd');
  }
  ctx.restore();
}

const KNOB = { x: 274, y: 338, r: 16 };
const LEVER = { x: 44, y: 338, r: 15 };

export function SeismographPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(ssCreate());
  const [unavailable, setUnavailable] = useState(false);
  const [paper, setPaper] = useState(1);
  const [drawn, setDrawn] = useState(0);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) {
      setUnavailable(true);
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = SS_W * dpr;
    el.height = SS_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    let frameDt = 1 / 60;
    let tick = 0;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      frameDt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      ssStep(sim.current, frameDt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SS_W, SS_H);
      const scene = ssScene(sim.current);
      for (const m of scene.marks) drawMark(ctx, m);
      if (++tick % 12 === 0) setDrawn(Math.round(sim.current.peak));
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * SS_W, ((e.clientY - r.top) / r.height) * SS_H] as const;
    };
    let startX = 0;
    let startY = 0;
    let moved = 0;
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      try {
        el.setPointerCapture(pointer);
      } catch {
        // a pointer that is already gone cannot be captured; the drag still works
      }
      const [x, y] = pos(e);
      startX = x;
      startY = y;
      moved = 0;
      if (Math.hypot(x - KNOB.x, y - KNOB.y) < KNOB.r) {
        const next = (sim.current.paperIdx + 1) % 3;
        ssSetPaper(sim.current, next);
        setPaper(next);
        return;
      }
      if (Math.hypot(x - LEVER.x, y - LEVER.y) < LEVER.r) {
        ssNewSheet(sim.current);
        setDrawn(0);
        return;
      }
      ssSetFinger(sim.current, 0, 0);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [x, y] = pos(e);
      moved = Math.max(moved, Math.hypot(x - startX, y - startY));
      ssSetFinger(sim.current, x - startX, (y - startY) * 0.35);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      ssReleaseFinger(sim.current);
      if (moved < 6) {
        // a tap on the paper lifts the stylus and starts a fresh sheet
        const [x, y] = pos(e);
        if (y > 114 && y < 218 && x > 182 && x < 294) {
          ssNewSheet(sim.current);
          setDrawn(0);
        }
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        ssSetFinger(sim.current, e.key === 'ArrowLeft' ? -10 : 10, 0);
      } else if (e.key === 'p' || e.key === 'P') {
        const next = (sim.current.paperIdx + 1) % 3;
        ssSetPaper(sim.current, next);
        setPaper(next);
      } else if (e.key === 'n' || e.key === 'N') {
        ssNewSheet(sim.current);
        setDrawn(0);
      }
    };
    const keyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ssReleaseFinger(sim.current);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', key);
    el.addEventListener('keyup', keyUp);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('keydown', key);
      el.removeEventListener('keyup', keyUp);
    };
  }, []);

  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        tabIndex={0}
        role="img"
        aria-label={`A dark cast-iron drum seismograph on a black steel base. Drag the plinth to shake the ground: the heavy mass hangs back while the frame moves under it, and a needle on the mass scratches the motion as a fine pale line through the soot on a smoked-paper drum that turns at a fixed paper speed of ${ssPaperSpeed({ paperIdx: paper } as never)} units a second. Shake it slowly and the pen barely moves, shake it at its own 0.7 Hz and the trace climbs until it pins at the paper edge, shake it quickly and the pen copies your hand. The brass knob on the plinth sets the paper speed and the lever starts a fresh sheet. Keys: left and right arrows shake the plinth, P changes paper speed, N starts a fresh sheet. Peak pen travel so far: ${drawn} of 32 units.`}
      />
    </div>
  );
}
