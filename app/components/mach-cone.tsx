"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  MC_H,
  MC_PRESETS,
  MC_W,
  createMachCone,
  machConeAngle,
  machReset,
  machScene,
  machSetOptions,
  machStats,
  stepMach,
  type McMark,
} from '../../packages/ui/src/components/mach-cone/machMath';
import styles from './mach-cone.module.css';

function drawMark(ctx: CanvasRenderingContext2D, m: McMark) {
  ctx.save();
  ctx.globalAlpha = m.alpha ?? 1;
  ctx.globalCompositeOperation = m.plus ? 'lighter' : 'source-over';
  let style: string | CanvasGradient = m.color ?? '#000';
  if (m.grad) {
    const g = m.grad.radial
      ? ctx.createRadialGradient(m.grad.x0, m.grad.y0, 0, m.grad.x0, m.grad.y0, m.grad.radius ?? 1)
      : ctx.createLinearGradient(m.grad.x0, m.grad.y0, m.grad.x1 ?? m.grad.x0, m.grad.y1 ?? m.grad.y0);
    for (const [t, c] of m.grad.stops) g.addColorStop(t, c);
    style = g;
  }
  let p: Path2D;
  if (m.rect) {
    p = new Path2D();
    p.roundRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3], m.rect[4]);
  } else if (m.circ) {
    p = new Path2D();
    p.arc(m.circ[0], m.circ[1], m.circ[2], 0, Math.PI * 2);
  } else p = new Path2D(m.path ?? '');
  if (m.stroke) {
    ctx.strokeStyle = style;
    ctx.lineWidth = m.stroke;
    ctx.lineJoin = 'round';
    ctx.lineCap = m.cap ?? 'butt';
    ctx.stroke(p);
  } else {
    ctx.fillStyle = style;
    ctx.fill(p, 'evenodd');
  }
  ctx.restore();
}

const SPEEDS = [
  { key: 'sub', label: '0.7c' },
  { key: 'sonic', label: '1.1c' },
  { key: 'super', label: '1.8c' },
  { key: 'fast', label: '2.7c' },
] as const;

export function MachConePreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef(createMachCone());
  const [mach, setMach] = useState(sim.current.options.mach);
  const [readout, setReadout] = useState({ mach: sim.current.machLive, cone: 0, theory: 0 });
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
    el.width = MC_W * dpr;
    el.height = MC_H * dpr;
    let raf = 0;
    let last = 0;
    let alive = true;
    let lastRead = 0;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      stepMach(sim.current, dt * (latest.current.reduced ? 0.45 : 1));
      const scene = machScene(sim.current);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, MC_W, MC_H);
      for (const m of scene.marks) drawMark(ctx, m);
      if (now - lastRead > 200) {
        lastRead = now;
        const live = machStats(sim.current);
        setReadout({ mach: live.mach, cone: live.coneDeg, theory: live.theoryDeg });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const pick = (key: (typeof SPEEDS)[number]['key']) => {
    machSetOptions(sim.current, MC_PRESETS[key]);
    setMach(MC_PRESETS[key].mach ?? sim.current.options.mach);
  };

  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        role="img"
        aria-label={`A source at Mach ${mach.toFixed(1)}, emitting wavefronts into a medium streaming past it. Above the wave speed the fronts pile up into a shock cone of about ${readout.cone.toFixed(0)} degrees.`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            machReset(sim.current);
          }
        }}
      />
      <div className={styles.controls}>
        {SPEEDS.map((s) => (
          <button key={s.key} aria-pressed={Math.abs(mach - (MC_PRESETS[s.key].mach ?? 0)) < 1e-6} onClick={() => pick(s.key)}>
            {s.label}
          </button>
        ))}
        <button onClick={() => machReset(sim.current)}>Reset</button>
      </div>
      <p className={styles.readout}>
        Mach {readout.mach.toFixed(2)} · cone {readout.cone.toFixed(1)}° · asin(c/v) = {readout.theory.toFixed(1)}°
      </p>
      <p className={styles.caption}>Drawn in the source frame: the source holds still and the medium streams past it.</p>
    </div>
  );
}
