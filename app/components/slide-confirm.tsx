"use client";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  SC_H,
  SC_KNOB_Y,
  SC_W,
  scConfirm,
  scCreate,
  scDescribe,
  scDragBegin,
  scDragEnd,
  scDragTo,
  scScene,
  scStep,
  scTap,
  type ScGrad,
  type ScMark,
} from "../../packages/ui/src/components/slide-to-confirm/slideMath";
import styles from "./slide-confirm.module.css";

function paint(ctx: CanvasRenderingContext2D, p: string | ScGrad) {
  if (typeof p === "string") return p;
  const g = p.radial
    ? ctx.createRadialGradient(p.x0, p.y0, 0, p.x0, p.y0, p.radius ?? 1)
    : ctx.createLinearGradient(p.x0, p.y0, p.x1 ?? p.x0, p.y1 ?? p.y0);
  for (const [t, c] of p.stops) g.addColorStop(Math.max(0, Math.min(1, t)), c);
  return g;
}

const paths = new Map<string, Path2D>();
function path2d(d: string) {
  const hit = paths.get(d);
  if (hit) return hit;
  const p = new Path2D(d);
  paths.set(d, p);
  return p;
}

function geometry(ctx: CanvasRenderingContext2D, m: Extract<ScMark, { k: "rect" | "circ" | "path" }>) {
  if (m.k === "rect") {
    const r = Math.max(0, Math.min(m.r ?? 0, Math.min(m.w, m.h) / 2));
    ctx.beginPath();
    ctx.roundRect(m.x, m.y, m.w, m.h, r);
  } else if (m.k === "circ") {
    ctx.beginPath();
    ctx.arc(m.x, m.y, Math.max(0.1, m.r), 0, Math.PI * 2);
  } else {
    ctx.beginPath();
    ctx.stroke(path2d(m.d));
    return;
  }
  if (m.stroke) ctx.stroke();
  else ctx.fill();
}

function drawMark(ctx: CanvasRenderingContext2D, m: ScMark, family: string, inherited = 1) {
  if (m.k === "group") {
    ctx.save();
    ctx.transform(m.m[0], m.m[1], m.m[2], m.m[3], m.m[4], m.m[5]);
    const alpha = inherited * (m.alpha ?? 1);
    for (const child of m.marks) drawMark(ctx, child, family, alpha);
    ctx.restore();
    return;
  }
  const alpha = inherited * (m.alpha ?? 1);
  if (alpha <= 0.002) return;
  ctx.save();
  ctx.globalAlpha = alpha;

  if (m.k === "text") {
    ctx.font = `${m.weight && m.weight >= 600 ? 600 : 400} ${m.size}px ${family}`;
    ctx.fillStyle = m.fill;
    ctx.textAlign = m.align === "center" ? "center" : m.align === "right" ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(m.text, m.x, m.y);
    ctx.restore();
    return;
  }

  const stroke = m.stroke;
  if (m.shadow) {
    ctx.save();
    ctx.shadowColor = m.shadow.color;
    ctx.shadowBlur = Math.max(0.6, m.shadow.blur);
    ctx.shadowOffsetX = m.shadow.dx;
    ctx.shadowOffsetY = m.shadow.dy;
    ctx.fillStyle = paint(ctx, m.fill ?? "rgba(0,0,0,0.001)");
    if (m.k === "rect") {
      ctx.beginPath();
      ctx.roundRect(m.x, m.y, m.w, m.h, Math.max(0, Math.min(m.r ?? 0, Math.min(m.w, m.h) / 2)));
      ctx.fill();
    } else if (m.k === "circ") {
      ctx.beginPath();
      ctx.arc(m.x, m.y, Math.max(0.1, m.r), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.stroke(path2d(m.d));
    }
    ctx.restore();
  }

  ctx.fillStyle = m.fill ? paint(ctx, m.fill) : stroke ?? "#000";
  ctx.strokeStyle = stroke ?? "#000";
  ctx.lineWidth = m.sw ?? 1;
  ctx.lineCap = m.k === "path" && m.cap === "round" ? "round" : "butt";
  ctx.lineJoin = "round";
  geometry(ctx, m);
  ctx.restore();
}

export function SlideToConfirmPreview() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sim = useRef(scCreate());
  const [said, setSaid] = useState("");
  const systemReduce = useReducedMotion();
  const latest = useRef({ reduce: !!systemReduce });
  latest.current = { reduce: !!systemReduce };
  const drag = useRef({ down: false, x: 0, y: 0, moved: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SC_W * dpr;
    canvas.height = SC_H * dpr;
    const family = getComputedStyle(document.body).fontFamily || "Geist, system-ui, sans-serif";
    let alive = true;
    let last = 0;
    let latches = 0;
    const frame = (now: number) => {
      if (!alive) return;
      requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      scStep(s, dt, { reduced: latest.current.reduce });
      if (s.latches !== latches) {
        latches = s.latches;
        setSaid(`Confirmed. Tap to reset.`);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SC_W, SC_H);
      for (const m of scScene(s).marks) drawMark(ctx, m, family);
    };
    requestAnimationFrame(frame);
    return () => {
      alive = false;
    };
  }, []);

  const toStage = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * SC_W,
      y: ((event.clientY - rect.top) / rect.height) * SC_H,
    };
  };

  return (
    <div className={styles.stage}>
      <div className={styles.frame} style={{ aspectRatio: `${SC_W} / ${SC_H}` }}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          role="img"
          tabIndex={0}
          aria-label="Slide to confirm: a 2,480 rupee payment card with a knob on a machined track. Drag the knob to the socket at the right end; a magnet catches it near the socket and confirms. Tap or press Enter after it confirms to reset."
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            const p = toStage(event);
            drag.current = { down: true, x: p.x, y: p.y, moved: 0 };
            const s = sim.current;
            if (scTap(s, p.x, p.y) === "reset") {
              setSaid("Reset.");
              return;
            }
            if (scDragBegin(s, p.x, p.y)) scDragTo(s, p.x);
          }}
          onPointerMove={(event) => {
            if (!drag.current.down) return;
            const p = toStage(event);
            drag.current.moved = Math.max(drag.current.moved, Math.abs(p.x - drag.current.x));
            scDragTo(sim.current, p.x);
          }}
          onPointerUp={(event) => {
            if (!drag.current.down) return;
            drag.current.down = false;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
            scDragEnd(sim.current, 0);
          }}
          onPointerCancel={() => {
            if (!drag.current.down) return;
            drag.current.down = false;
            scDragEnd(sim.current, 0);
          }}
          onKeyDown={(event) => {
            const s = sim.current;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (s.phase === "confirmed") {
                if (scTap(s, SC_W / 2, SC_H / 2) === "reset") setSaid("Reset.");
                return;
              }
              scConfirm(s);
              setSaid("Confirming.");
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              if (s.phase === "confirmed") return;
              scConfirm(s);
              setSaid("Confirming.");
            }
          }}
        />
        <p className={styles.said} role="status" aria-live="polite">
          {said || scDescribe(sim.current)}
        </p>
      </div>
    </div>
  );
}
