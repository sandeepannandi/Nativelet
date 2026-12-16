"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  ST_H,
  ST_MUG,
  ST_W,
  ST_WHEEL,
  stCreate,
  stDrag,
  stDragControl,
  stFlick,
  stGrab,
  stGrabControl,
  stRelease,
  stReleaseControl,
  stScene,
  stSetLoad,
  stSetMug,
  stSetTemp,
  stStep,
  type StMark,
} from '../../packages/ui/src/components/stirling-engine/stirlingMath';
import styles from './stirling-engine.module.css';

const paths = new Map<string, Path2D>();

function drawMark(ctx: CanvasRenderingContext2D, m: StMark) {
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

export function StirlingEnginePreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(stCreate());
  const [unavailable, setUnavailable] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ reduced });
  latest.current = { reduced };

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) {
      setUnavailable(true);
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = ST_W * dpr;
    el.height = ST_H * dpr;
    // Open with the engine already running, so it reads as a machine that
    // works before anyone touches it.
    stSetTemp(sim.current, 0.85);
    stFlick(sim.current, 11);
    let raf = 0;
    let last = 0;
    let alive = true;
    let grabbed = false;
    let ctl = '';
    let frameDt = 1 / 60;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      frameDt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      stStep(sim.current, frameDt * (latest.current.reduced ? 0.6 : 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, ST_W, ST_H);
      const scene = stScene(sim.current);
      for (const m of scene.marks) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * ST_W, ((e.clientY - r.top) / r.height) * ST_H] as const;
    };
    let moved = 0;
    let fromX = 0;
    let fromY = 0;
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      try {
        el.setPointerCapture(pointer);
      } catch {
        // A pointer that is already gone cannot be captured; the drag still works.
      }
      const [x, y] = pos(e);
      fromX = x;
      fromY = y;
      moved = 0;
      // a control first: the knob, the brake, or the mug
      ctl = stGrabControl(sim.current, x, y);
      grabbed = ctl ? false : stGrab(sim.current, x, y);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [x, y] = pos(e);
      moved = Math.max(moved, Math.hypot(x - fromX, y - fromY));
      if (ctl) stDragControl(sim.current, x, y);
      else if (grabbed) stDrag(sim.current, x, y, frameDt);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      const [x, y] = pos(e);
      if (ctl) stReleaseControl(sim.current);
      else if (grabbed) stRelease(sim.current);
      // A press that never moved is a tap: on the wheel it gives it a spin, on
      // the mug it puts a fresh hot mug under the engine.
      else if (moved < 8) {
        if (y > ST_MUG.y) stSetMug(sim.current, true);
        else if (Math.hypot(x - ST_WHEEL.x, y - ST_WHEEL.y) < ST_WHEEL.r + 20) stFlick(sim.current, 9);
      }
      grabbed = false;
      ctl = '';
      moved = 0;
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);

  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        role="img"
        aria-label="A Stirling engine on a mug of hot water, with its instruments on the front of the mug. Drag the flywheel to turn it over and let go: flicked fast enough it catches, flicked slowly it dies, and it settles at its own speed. Drag the knob on the left of the panel up and down to set the burner, drag the strap over the top of the flywheel down to put the brake on and up to release it, and drag the mug sideways to slide it off the hot plate. The dial reads the crank speed and the thermometer reads the mug. Keys: space or enter spins the flywheel, arrow up and down set the burner, B toggles the brake, M slides the mug."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            stFlick(sim.current, 9);
          } else if (e.key === 'm' || e.key === 'M') {
            e.preventDefault();
            stSetMug(sim.current, sim.current.mugSlide > 0.5);
            sim.current.mugSlide = sim.current.mugSlide > 0.5 ? 0 : 1;
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            stSetTemp(sim.current, sim.current.temp + 0.1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            stSetTemp(sim.current, sim.current.temp - 0.1);
          } else if (e.key === 'b' || e.key === 'B') {
            e.preventDefault();
            stSetLoad(sim.current, sim.current.load > 0.5 ? 0 : 1);
          }
        }}
      />
    </div>
  );
}
