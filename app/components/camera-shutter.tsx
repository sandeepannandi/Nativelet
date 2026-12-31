"use client";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  SH_BUTTON,
  SH_H,
  SH_SLOW_BUTTON,
  SH_W,
  shCreate,
  shDescribe,
  shHitButton,
  shHitSlow,
  shPress,
  shScene,
  shStep,
  shTapFocus,
  shToggleSlow,
  type ShGrad,
  type ShMark,
} from "../../packages/ui/src/components/camera-shutter/shutterMath";
import styles from "./camera-shutter.module.css";

function paint(ctx: CanvasRenderingContext2D, p: string | ShGrad) {
  if (typeof p === "string") return p;
  const g = p.radial
    ? ctx.createRadialGradient(p.x0, p.y0, 0, p.x0, p.y0, p.radius ?? 1)
    : ctx.createLinearGradient(p.x0, p.y0, p.x1 ?? p.x0, p.y1 ?? p.y0);
  for (const [t, c] of p.stops) g.addColorStop(Math.max(0, Math.min(1, t)), c);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: ShMark, family: string) {
  const alpha = m.alpha ?? 1;
  if (alpha <= 0.002) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  // The defocus: one blur per object, from the thin-lens circle of confusion.
  if (m.blur && m.blur > 0.35) ctx.filter = `blur(${Math.min(30, m.blur).toFixed(2)}px)`;
  const shadow = "shadow" in m ? m.shadow : undefined;
  if (shadow) {
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur;
    ctx.shadowOffsetX = shadow.dx;
    ctx.shadowOffsetY = shadow.dy;
  }
  const fill = m.fill && m.fill !== "none" ? paint(ctx, m.fill) : null;

  if (m.k === "text") {
    ctx.fillStyle = m.fill;
    ctx.font = `${m.weight ?? 400} ${m.size}px ${family}`;
    ctx.textAlign = m.align === "center" ? "center" : m.align === "right" ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(m.text, m.x, m.y);
    ctx.restore();
    return;
  }

  ctx.beginPath();
  if (m.k === "rect") ctx.roundRect(m.x, m.y, m.w, m.h, m.r ?? 0);
  else if (m.k === "circ") ctx.arc(m.x, m.y, Math.max(0.01, m.rad), 0, Math.PI * 2);
  else if (m.k === "poly") {
    ctx.moveTo(m.pts[0], m.pts[1]);
    for (let i = 2; i < m.pts.length; i += 2) ctx.lineTo(m.pts[i], m.pts[i + 1]);
    ctx.closePath();
  } else {
    // "none" is how the scene says stroke-only; canvas would paint it black.
    const p = new Path2D(m.d);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(p);
      ctx.shadowColor = "transparent";
    }
    if (m.stroke) {
      ctx.strokeStyle = m.stroke;
      ctx.lineWidth = m.sw ?? 1;
      ctx.lineCap = m.cap === "round" ? "round" : "butt";
      ctx.lineJoin = "round";
      ctx.stroke(p);
    }
    ctx.restore();
    return;
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowColor = "transparent";
  }
  if (m.stroke) {
    ctx.strokeStyle = m.stroke;
    ctx.lineWidth = m.sw ?? 1;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
  }
  ctx.restore();
}

export function CameraShutterPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sim = useRef(shCreate());
  const [said, setSaid] = useState("");
  const systemReduce = useReducedMotion();
  const reduce = !!systemReduce;
  const latest = useRef({ reduce });
  latest.current = { reduce };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SH_W * dpr;
    canvas.height = SH_H * dpr;
    const family = getComputedStyle(document.body).fontFamily || "Geist, system-ui, sans-serif";
    let alive = true;
    let last = 0;
    let seen = { shots: 0, locks: 0, captures: 0 };
    const frame = (now: number) => {
      if (!alive) return;
      requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      shStep(s, dt);
      if (s.locks !== seen.locks) {
        seen.locks = s.locks;
        setSaid(`Focus locked on the ${s.af.subject}`);
      } else if (s.captures !== seen.captures) {
        seen.captures = s.captures;
        setSaid(`Frame ${s.count} taken at ${s.shots[0]?.focus.toFixed(1)} metres`);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SH_W, SH_H);
      for (const m of shScene(s)) drawMark(ctx, m, family);
    };
    requestAnimationFrame(frame);
    return () => {
      alive = false;
    };
  }, []);

  const toStage = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * SH_W, y: ((event.clientY - rect.top) / rect.height) * SH_H };
  };

  const tap = (x: number, y: number) => {
    const s = sim.current;
    if (shHitButton(x, y)) {
      if (shPress(s)) setSaid("Shutter");
      return;
    }
    if (shHitSlow(x, y)) {
      const on = shToggleSlow(s);
      setSaid(on ? "Slow motion on" : "Slow motion off");
      return;
    }
    const subject = shTapFocus(s, x, y, latest.current.reduce);
    setSaid(latest.current.reduce ? `Focused on the ${subject.id}` : `Focusing on the ${subject.id}`);
  };

  return (
    <div className={styles.stage}>
      <div className={styles.frame} style={{ aspectRatio: `${SH_W} / ${SH_H}` }}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          role="img"
          tabIndex={0}
          aria-label="Camera shutter: a viewfinder looking out of a window at dusk, with a mug on the sill and a plant in the near corner. Tap to focus: the lens hunts past the subject and locks, and everything at another distance goes soft. Press the shutter button and five iris blades sweep in, meet and open again, and the frame goes into the film strip."
          onPointerDown={(event) => {
            const p = toStage(event);
            tap(p.x, p.y);
          }}
          onKeyDown={(event) => {
            const s = sim.current;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (shPress(s)) setSaid("Shutter");
            } else if (event.key === "f" || event.key === "F") {
              shTapFocus(s, 128, 288, latest.current.reduce);
              setSaid("Focusing on the mug");
            } else if (event.key === "s" || event.key === "S") {
              setSaid(shToggleSlow(s) ? "Slow motion on" : "Slow motion off");
            }
          }}
        />
        <p className={styles.said} role="status" aria-live="polite">
          {said}
        </p>
        <div className={styles.srOnly}>
          <button type="button" onClick={() => { shTapFocus(sim.current, 128, 288, latest.current.reduce); setSaid("Focusing on the mug"); }}>
            Focus on the mug
          </button>
          <button type="button" onClick={() => { shTapFocus(sim.current, 40, 400, latest.current.reduce); setSaid("Focusing on the plant"); }}>
            Focus on the plant
          </button>
          <button type="button" onClick={() => { if (shPress(sim.current)) setSaid("Shutter"); }}>
            Press the shutter
          </button>
          <button type="button" onClick={() => setSaid(shToggleSlow(sim.current) ? "Slow motion on" : "Slow motion off")}>
            Toggle slow motion
          </button>
          <p>{shDescribe(sim.current)}</p>
        </div>
      </div>
    </div>
  );
}
