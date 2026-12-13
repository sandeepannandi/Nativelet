"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  AL_H,
  AL_PLATE_MAX_Y,
  AL_PLATE_MIN_Y,
  AL_W,
  alCreate,
  alCycleFrequency,
  alReset,
  alScene,
  alSetPlate,
  alStep,
  type AlGrad,
  type AlMark,
} from '../../packages/ui/src/components/acoustic-levitation/levitationMath';
import styles from './acoustic-levitation.module.css';

function paintOf(ctx: CanvasRenderingContext2D, fill: string | AlGrad | undefined) {
  if (!fill) return '#000';
  if (typeof fill === 'string') return fill;
  const g = fill.radial
    ? ctx.createRadialGradient(fill.x0, fill.y0, 0, fill.x0, fill.y0, fill.radius ?? 1)
    : ctx.createLinearGradient(fill.x0, fill.y0, fill.x1 ?? fill.x0, fill.y1 ?? fill.y0);
  for (const [t, c] of fill.stops) g.addColorStop(t, c);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: AlMark) {
  ctx.save();
  if (m.alpha != null) ctx.globalAlpha = m.alpha;
  if (m.k === "line") {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = m.w;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(m.a.x, m.a.y);
    ctx.lineTo(m.b.x, m.b.y);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (m.k === "rect") {
    const p = new Path2D();
    p.roundRect(m.x, m.y, m.w, m.h, m.r);
    if (m.fill) {
      ctx.fillStyle = paintOf(ctx, m.fill);
      ctx.fill(p);
    }
    if (m.stroke) {
      ctx.strokeStyle = m.stroke;
      ctx.lineWidth = m.sw ?? 1;
      ctx.stroke(p);
    }
    ctx.restore();
    return;
  }
  if (m.k === "circ") {
    const p = new Path2D();
    p.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    if (m.fill) {
      ctx.fillStyle = paintOf(ctx, m.fill);
      ctx.fill(p);
    }
    if (m.stroke) {
      ctx.strokeStyle = m.stroke;
      ctx.lineWidth = m.sw ?? 1;
      ctx.stroke(p);
    }
    ctx.restore();
    return;
  }
  const p = new Path2D(m.d);
  if (m.fill) {
    ctx.fillStyle = paintOf(ctx, m.fill);
    ctx.fill(p, "evenodd");
  }
  if (m.stroke) {
    ctx.strokeStyle = paintOf(ctx, m.stroke);
    ctx.lineWidth = m.sw ?? 1;
    ctx.stroke(p);
  }
  ctx.restore();
}

export function AcousticLevitationPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(alCreate());
  const [freq, setFreq] = useState(sim.current.f);
  const [unavailable, setUnavailable] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ reduced });
  latest.current = { reduced };

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) {
      setUnavailable(true);
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = AL_W * dpr;
    el.height = AL_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      alStep(sim.current, dt * (latest.current.reduced ? 0.5 : 1));
      const scene = alScene(sim.current);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, AL_W, AL_H);
      for (const m of scene.marks) drawMark(ctx, m);
    };
    raf = requestAnimationFrame(frame);

    let pointer = -1;
    let grab = 0;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return ((e.clientY - r.top) / r.height) * AL_H;
    };
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      el.setPointerCapture(pointer);
      grab = sim.current.plateY - pos(e);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const next = Math.max(AL_PLATE_MIN_Y, Math.min(AL_PLATE_MAX_Y, pos(e) + grab));
      alSetPlate(sim.current, next);
      sim.current.plateY = next;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, []);

  const cycle = () => {
    alCycleFrequency(sim.current);
    setFreq(sim.current.f);
  };
  const reset = () => {
    alReset(sim.current);
    setFreq(sim.current.f);
  };

  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        role="img"
        aria-label="An ultrasonic levitator. A brass transducer faces a polished reflector across a gap of air, and six small beads hang in rows between them, held at the pressure nodes of the standing wave. Drag up or down to move the reflector and retune the cavity."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const next = sim.current.plateY + (e.key === "ArrowUp" ? -6 : 6);
            alSetPlate(sim.current, next);
            sim.current.plateY = Math.max(AL_PLATE_MIN_Y, Math.min(AL_PLATE_MAX_Y, next));
          }
        }}
      />
      <div className={styles.controls}>
        <button onClick={cycle}>{(freq / 1000).toFixed(1)} kHz</button>
        <button onClick={reset}>Reset</button>
      </div>
    </div>
  );
}
