"use client";
import { useEffect, useRef, useState } from 'react';
import {
  GT_H,
  GT_W,
  gtCreate,
  gtDescribe,
  gtNudgeTemp,
  gtOnScale,
  gtReading,
  gtScene,
  gtSetTemp,
  gtStep,
  gtYToTemp,
  type GtGrad,
  type GtMark,
} from '../../packages/ui/src/components/galileo-thermometer/galileoMath';
import styles from './galileo-thermometer.module.css';

function paint(ctx: CanvasRenderingContext2D, p: string | GtGrad) {
  if (typeof p === 'string') return p;
  const g = p.radial
    ? ctx.createRadialGradient(p.x0, p.y0, 0, p.x0, p.y0, p.radius ?? 1)
    : ctx.createLinearGradient(p.x0, p.y0, p.x1 ?? p.x0, p.y1 ?? p.y0);
  for (const [t, c] of p.stops) g.addColorStop(t, c);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: GtMark) {
  if (m.k === 'group') {
    ctx.save();
    ctx.transform(m.m[0], m.m[1], m.m[2], m.m[3], m.m[4], m.m[5]);
    for (const child of m.marks) drawMark(ctx, child);
    ctx.restore();
    return;
  }
  ctx.save();
  if (m.alpha != null) ctx.globalAlpha = m.alpha;
  if (m.shadow) {
    ctx.shadowColor = m.shadow.color;
    ctx.shadowBlur = m.shadow.blur;
    ctx.shadowOffsetX = m.shadow.dx;
    ctx.shadowOffsetY = m.shadow.dy;
  }
  const fill = m.fill ? paint(ctx, m.fill) : null;
  const stroke = m.stroke ?? null;
  if (m.k === 'rect') {
    ctx.beginPath();
    ctx.roundRect(m.x, m.y, m.w, m.h, m.r ?? 0);
  } else if (m.k === 'circ') {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
  } else if (m.k === 'path') {
    ctx.beginPath();
    const p = new Path2D(m.d);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(p);
      // The shadow belongs to the shape, not to the stroke over it.
      ctx.shadowColor = 'transparent';
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = m.sw ?? 1;
      ctx.lineCap = m.cap === 'round' ? 'round' : 'butt';
      ctx.lineJoin = 'round';
      ctx.stroke(p);
    }
    ctx.restore();
    return;
  } else {
    ctx.beginPath();
    for (let i = 0; i < m.pts.length; i += 2) {
      if (i === 0) ctx.moveTo(m.pts[i], m.pts[i + 1]);
      else ctx.lineTo(m.pts[i], m.pts[i + 1]);
    }
    if (!stroke) ctx.closePath();
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowColor = 'transparent';
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = m.sw ?? 1;
    ctx.lineCap = m.k === 'poly' && m.cap === 'round' ? 'round' : 'butt';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

export function GalileoThermometerPreview() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const sim = useRef(gtCreate(21));
  const [unavailable, setUnavailable] = useState(false);
  const [readout, setReadout] = useState<string>('22 °C');
  const [said, setSaid] = useState('');
  const [room, setRoom] = useState(21);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) {
      setUnavailable(true);
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = GT_W * dpr;
    el.height = GT_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    let tick = 0;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      gtStep(sim.current, dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, GT_W, GT_H);
      for (const m of gtScene(sim.current).marks) drawMark(ctx, m);
      if (++tick % 12 === 0) {
        const r = gtReading(sim.current);
        setReadout(r == null ? 'No bulb afloat' : `${r} °C`);
        setSaid(gtDescribe(sim.current));
        setRoom(sim.current.temp);
      }
    };
    raf = requestAnimationFrame(frame);

    let pointer = -1;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * GT_W, ((e.clientY - r.top) / r.height) * GT_H] as const;
    };
    const setFrom = (x: number, y: number) => {
      const s = sim.current;
      gtSetTemp(s, gtYToTemp(y));
      setRoom(s.temp);
    };
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      const [x, y] = pos(e);
      if (!gtOnScale(x, y)) return;
      pointer = e.pointerId;
      try {
        el.setPointerCapture(pointer);
      } catch {
        // a pointer that is already gone cannot be captured; the drag still works
      }
      sim.current.dragging = true;
      setFrom(x, y);
      el.focus();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const [x, y] = pos(e);
      setFrom(x, y);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      sim.current.dragging = false;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        e.preventDefault();
        gtNudgeTemp(sim.current, 0.5);
        setRoom(sim.current.temp);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        e.preventDefault();
        gtNudgeTemp(sim.current, -0.5);
        setRoom(sim.current.temp);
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
        aria-label={`A Galileo thermometer: a sealed glass cylinder of clear spirit with six tagged bulbs of graded density in it. Drag the brass knob on the right-hand scale to set the room between 15 and 25 degrees. The spirit changes density with the temperature, so the bulbs rise and sink one at a time, each crossing at its own tag, and the coldest bulb still afloat is the reading. Arrow keys move the knob half a degree. ${said}`}
      />
      <div className={styles.readout}>
        <span className={styles.value}>{readout}</span>
        <span className={styles.label}>reading · room at {room.toFixed(1)} °C</span>
        <span className={styles.said} aria-live="polite">{said}</span>
      </div>
    </div>
  );
}
