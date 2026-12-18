"use client";
import { useEffect, useRef, useState } from 'react';
import {
  DW_H,
  DW_W,
  dwCreate,
  dwDescribe,
  dwGrab,
  dwPressAt,
  dwRelease,
  dwScene,
  dwSetTarget,
  dwStep,
  type DwMark,
} from '../../packages/ui/src/components/wooden-drawer/drawerMath';
import styles from './wooden-drawer.module.css';

const paths = new Map<string, Path2D>();

function drawMark(ctx: CanvasRenderingContext2D, m: DwMark) {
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
  if (m.k === 'poly') {
    ctx.beginPath();
    for (let i = 0; i < m.pts.length; i += 2) {
      if (i === 0) ctx.moveTo(m.pts[i], m.pts[i + 1]);
      else ctx.lineTo(m.pts[i], m.pts[i + 1]);
    }
    ctx.closePath();
    if (m.stroke) {
      ctx.strokeStyle = style;
      ctx.lineWidth = m.sw ?? 1;
      ctx.lineJoin = 'round';
      ctx.lineCap = m.cap === 'round' ? 'round' : 'butt';
      ctx.stroke();
    } else {
      ctx.fillStyle = style;
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  let p: Path2D;
  if (m.k === 'rect') {
    p = new Path2D();
    p.roundRect(m.x, m.y, m.w, m.h, m.r ?? 0);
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

export function WoodenDrawerPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(dwCreate());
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
    el.width = DW_W * dpr;
    el.height = DW_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    let tick = 0;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const frameDt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      dwStep(sim.current, frameDt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, DW_W, DW_H);
      const scene = dwScene(sim.current);
      for (const m of scene.marks) drawMark(ctx, m);
      if (++tick % 10 === 0) setSaid(dwDescribe(sim.current));
    };
    raf = requestAnimationFrame(frame);

    let pointer = -1;
    let startY = 0;
    let baseTarget = 0;
    let moved = 0;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * DW_W, ((e.clientY - r.top) / r.height) * DW_H] as const;
    };
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      try {
        el.setPointerCapture(pointer);
      } catch {
        // a pointer that is already gone cannot be captured; the drag still works
      }
      const [, y] = pos(e);
      startY = y;
      baseTarget = sim.current.x;
      moved = 0;
      dwGrab(sim.current);
      el.focus();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [, y] = pos(e);
      moved = Math.max(moved, Math.abs(y - startY));
      dwSetTarget(sim.current, baseTarget + (y - startY));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      dwRelease(sim.current);
      if (moved < 6) {
        const [x, y] = pos(e);
        dwPressAt(sim.current, x, y);
      }
    };
    const key = (e: KeyboardEvent) => {
      const s = sim.current;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        dwSetTarget(s, s.x + (e.key === 'ArrowDown' ? 24 : -24));
        setTimeout(() => dwRelease(s), 90);
      } else if (e.key === 't' || e.key === 'T') {
        s.toggle = !s.toggle;
        s.touched = `toggle ${s.toggle ? 'on' : 'off'}`;
      } else if (e.key === 's' || e.key === 'S') {
        s.segment = (s.segment + 1) % 3;
        s.touched = `segment ${s.segment + 1}`;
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
        aria-label={`An oak cabinet with a single drawer, standing on a floor. Drag the drawer down and it comes out: it has weight, the runners stop it with a knock at the end of its travel, and pushing it back lets the catch seat it. Inside, on the drawer floor, are its fittings: a turned knob with three notches, a brass latch and a lever on a brass runner, with a brass maker plate let into the wood. Keys: up and down arrows move the drawer, T clicks the latch over, S turns the knob. ${said}`}
      />
    </div>
  );
}
