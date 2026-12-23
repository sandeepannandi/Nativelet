"use client";
import { useEffect, useRef, useState } from 'react';
import {
  CP_H,
  CP_SCALE,
  CP_W,
  cpCreate,
  cpDescribe,
  cpDragSlider,
  cpDragWheel,
  cpGrabSlider,
  cpGrabWheel,
  cpRelease,
  cpHotspots,
  cpScene,
  cpStep,
  cpToggleLock,
  cpZero,
  type CpMark,
} from '../../packages/ui/src/components/caliper/caliperMath';
import styles from './caliper.module.css';

const paths = new Map<string, Path2D>();

export function drawMark(ctx: CanvasRenderingContext2D, m: CpMark) {
  if (m.k === 'group') {
    ctx.save();
    ctx.transform(m.m[0], m.m[1], m.m[2], m.m[3], m.m[4], m.m[5]);
    for (const child of m.marks) drawMark(ctx, child);
    ctx.restore();
    return;
  }
  if (m.k === 'clip') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(m.x, m.y, m.w, m.h);
    ctx.clip();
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

export function CaliperPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(cpCreate());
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
    el.width = CP_W * dpr;
    el.height = CP_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    let tick = 0;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const frameDt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      cpStep(sim.current, frameDt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, CP_W, CP_H);
      const scene = cpScene(sim.current);
      for (const m of scene.marks) drawMark(ctx, m);
      if (++tick % 12 === 0) setSaid(cpDescribe(sim.current));
    };
    raf = requestAnimationFrame(frame);

    let pointer = -1;
    let mode: 'none' | 'slider' | 'wheel' | 'lock' | 'zero' = 'none';
    let x0 = 0;
    let open0 = 0;
    let prevX = 0;
    let prevT = 0;
    let vpx = 0;
    let moved = 0;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * CP_W, ((e.clientY - r.top) / r.height) * CP_H] as const;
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
      const s = sim.current;
      const hit = cpHotspots(s);
      x0 = x;
      open0 = s.open;
      prevX = x;
      prevT = performance.now();
      vpx = 0;
      moved = 0;
      if (Math.hypot(x - hit.lock.x, y - hit.lock.y) < hit.lock.r) mode = 'lock';
      else if (Math.hypot(x - hit.zero.x, y - hit.zero.y) < hit.zero.r) mode = 'zero';
      else if (Math.hypot(x - hit.wheel.x, y - hit.wheel.y) < hit.wheel.r) {
        mode = 'wheel';
        cpGrabWheel(s);
      } else {
        mode = 'slider';
        cpGrabSlider(s);
      }
      el.focus();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [x] = pos(e);
      const s = sim.current;
      const now = performance.now();
      const dt = Math.max(1, now - prevT) / 1000;
      vpx = (x - prevX) / dt;
      moved = Math.max(moved, Math.abs(x - x0));
      if (mode === 'slider') cpDragSlider(s, open0 + (x - x0) / CP_SCALE);
      else if (mode === 'wheel') cpDragWheel(s, (x - prevX) / 12);
      prevX = x;
      prevT = now;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      const s = sim.current;
      if (moved < 5) {
        if (mode === 'lock') cpToggleLock(s);
        else if (mode === 'zero') cpZero(s);
      }
      if (mode === 'slider') cpRelease(s, vpx / CP_SCALE);
      else if (mode === 'wheel') cpRelease(s, 0);
      mode = 'none';
    };
    const key = (e: KeyboardEvent) => {
      const s = sim.current;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.1;
        cpDragSlider(s, s.open + (e.key === 'ArrowRight' ? step : -step));
      } else if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        cpDragSlider(s, s.open + (e.key === ']' ? 0.02 : -0.02));
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        cpToggleLock(s);
      } else if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        cpZero(s);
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
        aria-label={`A stainless vernier caliper: a millimetre scale on the beam, a slider with a fifty-division vernier that reads to two hundredths of a millimetre, a knurled thumb roller on a screw, a lock screw and a mechanical counter. Drag the slider or turn the roller to open the jaws; tap the brass screw to lock the slide and the small slotted screw to zero the vernier. Keys: arrows move the slide, square brackets move it one division, L locks, Z zeros. ${said}`}
      />
    </div>
  );
}
