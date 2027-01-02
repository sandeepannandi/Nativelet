"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AP_CX,
  AP_CY,
  AP_H,
  AP_RING_R,
  AP_RING_W,
  AP_W,
  apCreate,
  apDescribe,
  apDragEnd,
  apDragMove,
  apDragStart,
  apLabel,
  apNudge,
  apReset,
  apScene,
  apSetStop,
  apStep,
  type ApFill,
  type ApMark,
  type ApSim,
} from "../../packages/ui/src/components/camera-aperture/apertureMath";
import styles from "./camera-aperture.module.css";

const WEIGHT: Record<string, string> = { normal: "400", medium: "500", semibold: "600", bold: "700" };
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

function paint(ctx: CanvasRenderingContext2D, fill: ApFill) {
  if (typeof fill === "string") return fill;
  const g = ctx.createLinearGradient(fill.x0, fill.y0, fill.x1, fill.y1);
  for (const [at, colour] of fill.stops) g.addColorStop(at, colour);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: ApMark) {
  switch (m.k) {
    case "glow": {
      ctx.save();
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
      g.addColorStop(0, `rgba(${m.color},${m.a})`);
      g.addColorStop(0.45, `rgba(${m.color},${(m.a * 0.42).toFixed(3)})`);
      g.addColorStop(1, `rgba(${m.color},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    case "circle": {
      ctx.save();
      ctx.globalAlpha = m.a ?? 1;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      if (m.fill) {
        ctx.fillStyle = paint(ctx, m.fill);
        ctx.fill();
      }
      if (m.stroke) {
        ctx.strokeStyle = m.stroke;
        ctx.lineWidth = m.sw ?? 1;
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    case "path": {
      ctx.save();
      ctx.globalAlpha = m.a ?? 1;
      const p = new Path2D(m.d);
      if (m.fill) {
        ctx.fillStyle = paint(ctx, m.fill);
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
    case "line": {
      ctx.save();
      ctx.globalAlpha = m.a ?? 1;
      ctx.strokeStyle = m.stroke;
      ctx.lineWidth = m.sw;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    case "text": {
      ctx.save();
      ctx.globalAlpha = m.a ?? 1;
      ctx.translate(m.x, m.y);
      if (m.rot) ctx.rotate((m.rot * Math.PI) / 180);
      ctx.fillStyle = m.color;
      ctx.font = `${WEIGHT[m.weight ?? "normal"]} ${m.size}px ${m.mono ? MONO : "system-ui, sans-serif"}`;
      ctx.textAlign = m.align ?? "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(m.s, 0, 0);
      ctx.restore();
      return;
    }
  }
}

/* The sound: a band of filtered noise that follows the blades, and a click on
 * every detent. Made here rather than loaded, so there are no assets. */
type Sound = { ctx: AudioContext; slide: GainNode; band: BiquadFilterNode; noise: AudioBuffer; muted: boolean };

function makeSound(): Sound | null {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 1700;
  band.Q.value = 0.8;
  const slide = ctx.createGain();
  slide.gain.value = 0;
  src.connect(band).connect(slide).connect(ctx.destination);
  src.start();
  return { ctx, slide, band, noise: buf, muted: false };
}

function playClick(s: Sound) {
  if (s.muted) return;
  const t = s.ctx.currentTime;
  const n = s.ctx.createBufferSource();
  n.buffer = s.noise;
  const hp = s.ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 2400;
  const g = s.ctx.createGain();
  g.gain.setValueAtTime(0.5, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  n.connect(hp).connect(g).connect(s.ctx.destination);
  n.start(t);
  n.stop(t + 0.06);
  const o = s.ctx.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(2300, t);
  o.frequency.exponentialRampToValueAtTime(1150, t + 0.035);
  const og = s.ctx.createGain();
  og.gain.setValueAtTime(0.16, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
  o.connect(og).connect(s.ctx.destination);
  o.start(t);
  o.stop(t + 0.07);
}

export function CameraAperturePreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef<ApSim>(apCreate());
  const sound = useRef<Sound | null>(null);
  const clicks = useRef(0);
  const [muted, setMuted] = useState(false);
  const [readout, setReadout] = useState("Aperture f/5.6");
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = AP_W * dpr;
    el.height = AP_H * dpr;
    let raf = 0;
    let last = 0;
    let tick = 0;
    let said = "";
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      apStep(s, dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, AP_W, AP_H);
      for (const m of apScene(s)) drawMark(ctx, m);
      if (s.clicks !== clicks.current) {
        clicks.current = s.clicks;
        if (sound.current) playClick(sound.current);
      }
      if (sound.current) {
        const g = sound.current;
        g.muted = mutedRef.current;
        const level = g.muted ? 0 : Math.min(0.22, s.speed * 0.1);
        g.slide.gain.setTargetAtTime(level, g.ctx.currentTime, 0.04);
        g.band.frequency.setTargetAtTime(1200 + Math.min(1, s.speed / 6) * 2600, g.ctx.currentTime, 0.05);
      }
      if (++tick % 8 === 0) {
        const line = apDescribe(s);
        if (line !== said) {
          said = line;
          setReadout(line);
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const ensureSound = useCallback(() => {
    if (!sound.current) sound.current = makeSound();
    void sound.current?.ctx.resume();
  }, []);

  const angleOf = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * AP_W - AP_CX;
    const y = ((e.clientY - box.top) / box.height) * AP_H - AP_CY;
    return Math.atan2(y, x);
  };

  return (
    <div className={styles.stage}>
      <div className={styles.frame}>
        <canvas
          ref={canvas}
          className={styles.canvas}
          style={{ aspectRatio: `${AP_W} / ${AP_H}` }}
          role="slider"
          tabIndex={0}
          aria-label="Aperture ring"
          aria-valuemin={1.4}
          aria-valuemax={22}
          aria-valuetext={apLabel(sim.current)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            ensureSound();
            apDragStart(sim.current, angleOf(e));
          }}
          onPointerMove={(e) => {
            if (sim.current.dragging) apDragMove(sim.current, angleOf(e));
          }}
          onPointerUp={() => apDragEnd(sim.current)}
          onPointerCancel={() => apDragEnd(sim.current)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              ensureSound();
              apNudge(sim.current, 1);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              ensureSound();
              apNudge(sim.current, -1);
            } else if (e.key === "Home") {
              e.preventDefault();
              apSetStop(sim.current, 0);
            } else if (e.key === "End") {
              e.preventDefault();
              apSetStop(sim.current, 8);
            }
          }}
        />
      </div>
      <div className={styles.row}>
        <button className={styles.chip} type="button" onClick={() => { ensureSound(); apSetStop(sim.current, 0); }}>Open up</button>
        <button className={styles.chip} type="button" onClick={() => { ensureSound(); apSetStop(sim.current, 8); }}>Stop down</button>
        <button className={styles.chip} type="button" onClick={() => { apReset(sim.current); clicks.current = 0; }}>Reset</button>
        <button
          className={muted ? styles.chip : styles.chipOn}
          type="button"
          aria-pressed={!muted}
          onClick={() => { setMuted((v) => !v); ensureSound(); }}
        >
          {muted ? "Sound off" : "Sound on"}
        </button>
      </div>
      <p className={styles.said} aria-live="polite">{readout}</p>
    </div>
  );
}
