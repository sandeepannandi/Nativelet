"use client";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  BA_H,
  BA_PRODUCTS,
  BA_W,
  baAdd,
  baCreate,
  baProductAt,
  baScene,
  baScrollBegin,
  baScrollEnd,
  baScrollTo,
  baStep,
  baTap,
  baWheel,
  type BaGrad,
  type BaMark,
} from "../../packages/ui/src/components/add-to-basket/basketMath";
import styles from "./add-to-basket.module.css";

function paint(ctx: CanvasRenderingContext2D, p: string | BaGrad) {
  if (typeof p === "string") return p;
  const g = p.radial
    ? ctx.createRadialGradient(p.x0, p.y0, 0, p.x0, p.y0, p.radius ?? 1)
    : ctx.createLinearGradient(p.x0, p.y0, p.x1 ?? p.x0, p.y1 ?? p.y0);
  for (const [t, c] of p.stops) g.addColorStop(t, c);
  return g;
}

function drawMark(
  ctx: CanvasRenderingContext2D,
  m: BaMark,
  family: string,
  photo: (key: string) => HTMLImageElement | undefined,
  inherited = 1,
) {
  if (m.k === "group") {
    ctx.save();
    ctx.transform(m.m[0], m.m[1], m.m[2], m.m[3], m.m[4], m.m[5]);
    const alpha = inherited * (m.alpha ?? 1);
    for (const child of m.marks) drawMark(ctx, child, family, photo, alpha);
    ctx.restore();
    return;
  }
  const alpha = inherited * (m.alpha ?? 1);
  if (alpha <= 0.002) return;

  if (m.k === "img") {
    const img = photo(m.src);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.roundRect(m.x, m.y, m.w, m.h, m.r ?? 0);
    ctx.clip();
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, m.x, m.y, m.w, m.h);
    } else {
      ctx.fillStyle = "#ece7db";
      ctx.fillRect(m.x, m.y, m.w, m.h);
    }
    ctx.restore();
    return;
  }

  if (m.k === "text") {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = m.fill;
    ctx.font = `${m.weight ?? 400} ${m.size}px ${family}`;
    ctx.textAlign = m.align === "center" ? "center" : m.align === "right" ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(m.text, m.x, m.y);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  if (m.shadow) {
    ctx.shadowColor = m.shadow.color;
    ctx.shadowBlur = m.shadow.blur;
    ctx.shadowOffsetX = m.shadow.dx;
    ctx.shadowOffsetY = m.shadow.dy;
  }
  // "none" is how the scene says stroke-only; canvas would paint it black.
  const fill = m.fill && m.fill !== "none" ? paint(ctx, m.fill) : null;
  if (m.k === "rect") {
    ctx.beginPath();
    ctx.roundRect(m.x, m.y, m.w, m.h, m.r ?? 0);
  } else if (m.k === "circ") {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
  } else {
    ctx.beginPath();
    const p = new Path2D(m.d);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(p);
      // The shadow belongs to the shape, not to the stroke over it.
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
    ctx.stroke();
  }
  ctx.restore();
}

/** The product photographs, loaded once and drawn as they arrive. */
function usePhotos() {
  const cache = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    for (const p of BA_PRODUCTS) {
      if (cache.current.has(p.photo)) continue;
      const img = new Image();
      img.src = `/add-to-basket/${p.photo}.jpg`;
      cache.current.set(p.photo, img);
    }
    // The basket is a cutout, so it keeps its alpha.
    const basket = new Image();
    basket.src = "/add-to-basket/basket.png";
    cache.current.set("basket", basket);
  }, []);
  return cache;
}

export function AddToBasketPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sim = useRef(baCreate());
  const photos = usePhotos();
  const [said, setSaid] = useState("");
  const systemReduce = useReducedMotion();
  const reduce = !!systemReduce;
  const latest = useRef({ reduce });
  latest.current = { reduce };
  const drag = useRef({ down: false, x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = BA_W * dpr;
    canvas.height = BA_H * dpr;
    const family = getComputedStyle(document.body).fontFamily || "Geist, system-ui, sans-serif";
    let alive = true;
    let last = 0;
    let landed = 0;
    const frame = (now: number) => {
      if (!alive) return;
      requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      baStep(s, dt);
      if (s.landed !== landed) {
        landed = s.landed;
        setSaid(s.count === 1 ? "1 item in the basket" : `${s.count} items in the basket`);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, BA_W, BA_H);
      for (const m of baScene(s).marks) drawMark(ctx, m, family, (key) => photos.current.get(key));
    };
    requestAnimationFrame(frame);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      baWheel(sim.current, event.deltaY);
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      alive = false;
      canvas.removeEventListener("wheel", wheel);
    };
  }, []);

  const toStage = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * BA_W, y: ((event.clientY - rect.top) / rect.height) * BA_H };
  };

  const throwAt = (x: number, y: number) => {
    const s = sim.current;
    const hit = baTap(s, x, y);
    if (hit.kind === "basket") {
      s.squashV += 2.2;
      return;
    }
    if (hit.kind !== "add") return;
    baAdd(s, hit.index, latest.current.reduce);
  };

  return (
    <div className={styles.stage}>
      <div className={styles.frame} style={{ aspectRatio: `${BA_W} / ${BA_H}` }}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          role="img"
          tabIndex={0}
          aria-label="Add to basket: a shop list of eight products with a basket. Press Add on a product and its picture is thrown in an arc into the basket, which takes the weight and counts it."
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            const p = toStage(event);
            drag.current = { down: true, x: p.x, y: p.y };
            baScrollBegin(sim.current, p.y);
          }}
          onPointerMove={(event) => {
            if (!drag.current.down) return;
            baScrollTo(sim.current, toStage(event).y);
          }}
          onPointerUp={(event) => {
            if (!drag.current.down) return;
            drag.current.down = false;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
            const s = sim.current;
            baScrollEnd(s, 0);
            if (s.moved < 8) throwAt(drag.current.x, drag.current.y);
          }}
          onPointerCancel={() => {
            drag.current.down = false;
            baScrollEnd(sim.current, 0);
          }}
          onKeyDown={(event) => {
            const s = sim.current;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              baWheel(s, 64);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              baWheel(s, -64);
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              const index = s.count % BA_PRODUCTS.length;
              baAdd(s, index, latest.current.reduce);
            }
          }}
        />
        <p className={styles.said} role="status" aria-live="polite">
          {said}
        </p>
        <div className={styles.srOnly}>
          {BA_PRODUCTS.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                baAdd(sim.current, i, latest.current.reduce);
                setSaid(`${baProductAt(i).name} added`);
              }}
            >
              Add {p.name} to the basket
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
