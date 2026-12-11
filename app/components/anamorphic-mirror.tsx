"use client";
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  MM_H,
  MM_W,
  MARK,
  createMirror,
  mmBakePrint,
  mmDragTo,
  mmPick,
  mmRelease,
  mmReset,
  mmScene,
  stepMirror,
  type MirrorScene,
  type MirrorState,
  type PrintTable,
} from '../../packages/ui/src/components/anamorphic-mirror/mirrorMath';
import styles from './anamorphic-mirror.module.css';

function pathOf(pts: [number, number][], hole?: [number, number][]) {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  p.closePath();
  if (hole) {
    hole.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
    p.closePath();
  }
  return p;
}

function drawBackdrop(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 0, 0, MM_H);
  g.addColorStop(0, '#fbf9f3');
  g.addColorStop(0.45, '#f4f1e8');
  g.addColorStop(1, '#e9e5da');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, MM_W, MM_H);
  const pool = ctx.createRadialGradient(MM_W / 2, 148, 0, MM_W / 2, 148, 200);
  pool.addColorStop(0, 'rgba(122,152,206,0.16)');
  pool.addColorStop(0.55, 'rgba(110,138,190,0.06)');
  pool.addColorStop(1, 'rgba(110,140,190,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, MM_W, MM_H);
}

function drawTable(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 150, 0, MM_H);
  g.addColorStop(0, '#e6e1d5');
  g.addColorStop(0.5, '#ded9cc');
  g.addColorStop(1, '#cfc9bb');
  ctx.fillStyle = g;
  ctx.fillRect(0, 150, MM_W, MM_H - 150);
}

function drawSheet(ctx: CanvasRenderingContext2D, scene: MirrorScene) {
  const p = pathOf(scene.sheet);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  const g = ctx.createLinearGradient(60, 180, 300, 420);
  g.addColorStop(0, '#f8f4e9');
  g.addColorStop(0.42, '#f1ece0');
  g.addColorStop(1, '#e4ded0');
  ctx.fillStyle = g;
  ctx.fill(p);
  ctx.restore();
  ctx.save();
  ctx.clip(p);
  const sheen = ctx.createLinearGradient(40, 170, 320, 420);
  sheen.addColorStop(0, 'rgba(255,248,232,0.12)');
  sheen.addColorStop(0.45, 'rgba(255,248,232,0.02)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, MM_W, MM_H);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,246,228,0.20)';
  ctx.lineWidth = 0.9;
  ctx.stroke(p);
  ctx.restore();
}

function drawPrint(ctx: CanvasRenderingContext2D, scene: MirrorScene) {
  for (const s of scene.print) {
    ctx.fillStyle = `rgb(${Math.round(s.color[0])},${Math.round(s.color[1])},${Math.round(s.color[2])})`;
    ctx.fill(pathOf(s.pts, s.hole), 'evenodd');
  }
}

function drawContact(ctx: CanvasRenderingContext2D, scene: MirrorScene) {
  const { x, y, r } = scene.contact;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.4);
  ctx.translate(-x, -y);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCap(ctx: CanvasRenderingContext2D, scene: MirrorScene) {
  const { cx, cy, rx, ry } = scene.cap;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
  // The same studio response as the body: the panel above caught across the
  // middle of the cap, falling off to the rim so it reads as one object.
  const g = ctx.createRadialGradient(cx, cy - ry * 0.22, Math.max(0.5, ry * 0.12), cx, cy, Math.max(0.6, rx));
  g.addColorStop(0, '#e2e6ec');
  g.addColorStop(0.55, '#b9c0ca');
  g.addColorStop(1, '#7f8792');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(226,236,250,0.38)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();
}

export function AnamorphicMirrorPreview() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const sim = useRef<MirrorState>(createMirror());
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = MM_W * dpr;
    el.height = MM_H * dpr;

    const table: PrintTable = mmBakePrint(MARK, 256);
    const buf = document.createElement('canvas');
    const bctx = buf.getContext('2d');
    let raf = 0;
    let last = 0;
    let alive = true;
    let cachedKey = '';
    let cached: ImageData | null = null;

    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      stepMirror(sim.current, dt * (reduce ? 0.6 : 1));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, MM_W, MM_H);
      drawBackdrop(ctx);
      drawTable(ctx);
      const scene = mmScene(sim.current, table);
      drawSheet(ctx, scene);
      drawPrint(ctx, scene);
      drawContact(ctx, scene);
      const m = scene.mirror;
      const key = `${sim.current.cyl.x.toFixed(2)}|${sim.current.cyl.z.toFixed(2)}`;
      if (key !== cachedKey) {
        cachedKey = key;
        cached = new ImageData(new Uint8ClampedArray(m.data), m.w, m.h);
      }
      if (bctx && cached) {
        if (buf.width !== m.w || buf.height !== m.h) {
          buf.width = m.w;
          buf.height = m.h;
        }
        bctx.putImageData(cached, 0, 0);
        ctx.drawImage(buf, m.x0, m.y0);
      }
      drawCap(ctx, scene);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [reduce]);

  const local = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * MM_W, y: ((e.clientY - r.top) / r.height) * MM_H };
  };

  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        style={{ width: MM_W, height: MM_H }}
        tabIndex={0}
        aria-label="An anamorphic mirror: a printed sheet on a table with a mirrored cylinder standing on it. Drag the cylinder onto the marked spot and the smear on the paper resolves into a picture in the mirror."
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = local(e);
          mmPick(sim.current, p.x, p.y);
        }}
        onPointerMove={(e) => {
          if (!sim.current.held) return;
          const p = local(e);
          mmDragTo(sim.current, p.x, p.y);
        }}
        onPointerUp={() => mmRelease(sim.current)}
        onPointerCancel={() => mmRelease(sim.current)}
      />
      <div className={styles.controls}>
        <button type="button" onClick={() => mmReset(sim.current)}>
          Reset
        </button>
      </div>
      <p className={styles.caption}>
        The print on the sheet is the preimage of the picture under the cylinder&apos;s reflection. Drag the cylinder onto the mark and the smear reads as a picture in the mirror.
      </p>
    </div>
  );
}
