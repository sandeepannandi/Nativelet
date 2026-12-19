"use client";
import { useEffect, useRef, useState } from 'react';
import {
  CS_C,
  CS_H,
  CS_R_GRIP_IN,
  CS_R_OUT,
  CS_W,
  csCreate,
  csDescribe,
  csDragBezel,
  csGrabBezel,
  csGrabCase,
  csRelease,
  csScene,
  csStep,
  csTap,
  csTilt,
  csTurn,
  type CsMark,
} from '../../packages/ui/src/components/compass/compassMath';
import styles from './compass.module.css';

const paths = new Map<string, Path2D>();

function drawMark(ctx: CanvasRenderingContext2D, m: CsMark) {
  if (m.k === 'group') {
    ctx.save();
    ctx.transform(m.m[0], m.m[1], m.m[2], m.m[3], m.m[4], m.m[5]);
    for (const child of m.marks) drawMark(ctx, child);
    ctx.restore();
    return;
  }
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
    p.roundRect(m.x, m.y, m.w, m.h, m.r ?? 0);
  } else if (m.k === 'circ') {
    p = new Path2D();
    p.arc(m.x, m.y, m.r, 0, Math.PI * 2);
  } else if (m.k === 'poly') {
    p = new Path2D();
    for (let i = 0; i < m.pts.length; i += 2) {
      if (i === 0) p.moveTo(m.pts[i], m.pts[i + 1]);
      else p.lineTo(m.pts[i], m.pts[i + 1]);
    }
    p.closePath();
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

const wrapDelta = (a: number) => {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
};

export function CompassPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(csCreate());
  const [unavailable, setUnavailable] = useState(false);
  const [said, setSaid] = useState('');

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) {
      setUnavailable(true);
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = CS_W * dpr;
    el.height = CS_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    let tick = 0;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const frameDt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      csStep(sim.current, frameDt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, CS_W, CS_H);
      const scene = csScene(sim.current);
      for (const m of scene.marks) drawMark(ctx, m);
      if (++tick % 10 === 0) setSaid(csDescribe(sim.current));
    };
    raf = requestAnimationFrame(frame);

    let pointer = -1;
    let mode: 'none' | 'bezel' | 'case' = 'none';
    let aPrev = 0;
    let base = 0;
    let acc = 0;
    let moved = 0;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * CS_W;
      const y = ((e.clientY - r.top) / r.height) * CS_H;
      return [x, y] as const;
    };
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      try {
        el.setPointerCapture(pointer);
      } catch {
        // a pointer that is already gone cannot be captured; the drag still works
      }
      const [x, y] = pos(e);
      const dx = x - CS_C.x;
      const dy = y - CS_C.y;
      const rad = Math.hypot(dx, dy);
      const a = Math.atan2(dx, -dy);
      aPrev = a;
      acc = 0;
      moved = 0;
      if (rad >= CS_R_GRIP_IN - 6 && rad <= CS_R_OUT + 8) {
        mode = 'bezel';
        base = sim.current.bezel;
        csGrabBezel(sim.current);
      } else {
        mode = 'case';
        base = sim.current.heading;
        csGrabCase(sim.current);
      }
      el.focus();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [x, y] = pos(e);
      const dx = x - CS_C.x;
      const dy = y - CS_C.y;
      const rad = Math.hypot(dx, dy);
      const a = Math.atan2(dx, -dy);
      const d = wrapDelta(a - aPrev);
      aPrev = a;
      acc += d;
      moved = Math.max(moved, Math.abs(d) * Math.max(rad, 1));
      if (mode === 'bezel') csDragBezel(sim.current, base + acc);
      else csTurn(sim.current, d);
      // With no gyro on the web, the pointer away from the centre stands in for a heel.
      const f = Math.min(1, rad / CS_R_GRIP_IN);
      csTilt(sim.current, (dx / (rad || 1)) * f * 0.3, (dy / (rad || 1)) * f * 0.3);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      csRelease(sim.current);
      if (moved < 8) csTap(sim.current);
      mode = 'none';
      // Let go and the instrument comes back level, so the card settles true.
      csTilt(sim.current, 0, 0);
    };
    const key = (e: KeyboardEvent) => {
      const s = sim.current;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        csTurn(s, (e.key === 'ArrowRight' ? 1 : -1) * (5 * Math.PI) / 180);
      } else if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        csDragBezel(s, s.bezel + (e.key === ']' ? 1 : -1) * (2 * Math.PI) / 180);
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        csTap(s);
      }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', key);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('keydown', key);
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
        aria-label={`A hand-bearing compass: a black lacquered brass body with a knurled bezel, a graduated ring, and under the glass a printed card floating in fluid. Drag the bezel to set its marker on a bearing, in two-degree clicks. Drag the glass to turn the case: the card stays on north and settles, so the reading under the lubber line is your heading. Holding the pointer away from the centre heels the instrument, the bubble runs to the high side and the card reads off by the dip error. Keys: left and right arrows turn the case, square brackets click the bezel, space taps the glass. ${said}`}
      />
    </div>
  );
}
