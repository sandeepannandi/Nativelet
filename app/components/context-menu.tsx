"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { CARD, CTX_H, CTX_W, ITEMS, ITEM_H, ITEM_PAD, CtxSim, hitItem, inCard, type CtxFrame } from '../../packages/ui/src/components/context-menu/ctxMath';
import styles from './context-menu.module.css';

const INK = '#1c1c22';
const RED = '#e0342f';
let paths: Path2D[] = [];
const iconPaths = () => (paths.length ? paths : (paths = ITEMS.map(it => new Path2D(it.icon))));

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

function cardArt(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, shadow: number) {
  const w = CARD.w * scale, h = CARD.h * scale, x = cx - w / 2, y = cy - h / 2;
  ctx.save();
  if (shadow > 0.02) { ctx.shadowColor = '#1a1c2e'; ctx.shadowBlur = 18 * shadow; ctx.shadowOffsetY = 10 * shadow; ctx.globalAlpha = 1; }
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#ff9a56'); g.addColorStop(0.55, '#e0559a'); g.addColorStop(1, '#7a5cff');
  rr(ctx, x, y, w, h, CARD.r); ctx.fillStyle = g; ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, x, y, w, h, CARD.r); ctx.clip();
  ctx.globalAlpha = 0.95; ctx.fillStyle = '#fff3d6';
  ctx.beginPath(); ctx.arc(x + w * 0.68, y + h * 0.36, w * 0.09, 0, 7); ctx.fill();
  ctx.globalAlpha = 0.25;
  ctx.beginPath(); ctx.arc(x + w * 0.68, y + h * 0.36, w * 0.14, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${15.5 * scale}px sans-serif`; ctx.textBaseline = 'alphabetic';
  ctx.fillText('Kyoto, Japan', x + 16 * scale, y + h - 26 * scale);
  ctx.globalAlpha = 0.82;
  ctx.font = `${11 * scale}px sans-serif`;
  ctx.fillText('Shared album · 24 photos', x + 16 * scale, y + h - 10 * scale);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, f: CtxFrame, dpr: number) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, CTX_W, CTX_H);
  // Backdrop content: nav, the card at rest, list rows. Blurred as one group when the menu opens.
  ctx.save();
  if (f.blur > 0.05) ctx.filter = `blur(${f.blur}px)`;
  ctx.fillStyle = '#d8d4de'; ctx.beginPath(); ctx.arc(40, 44, 10, 0, 7); ctx.fill();
  ctx.fillStyle = '#ddd9e3'; rr(ctx, 58, 38, 92, 12, 6); ctx.fill();
  ctx.fillStyle = '#e4e0ea'; rr(ctx, 268, 36, 44, 16, 8); ctx.fill();
  cardArt(ctx, CTX_W / 2, CARD.y + CARD.h / 2, 1, 0);
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = '#e0dce6'; rr(ctx, 28, 288 + i * 48, 36, 36, 9); ctx.fill();
    ctx.fillStyle = '#ddd9e3'; rr(ctx, 76, 296 + i * 48, 150 - i * 34, 9, 4.5); ctx.fill();
    ctx.fillStyle = '#e6e3eb'; rr(ctx, 76, 311 + i * 48, 96 - i * 20, 8, 4); ctx.fill();
  }
  ctx.restore();
  // Dim.
  if (f.dim > 0.004) { ctx.globalAlpha = f.dim; ctx.fillStyle = '#101223'; ctx.fillRect(0, 0, CTX_W, CTX_H); ctx.globalAlpha = 1; }
  // Floating card.
  if (f.blur > 0.05 || Math.abs(f.card.scale - 1) > 0.002) cardArt(ctx, f.card.cx, f.card.cy, f.card.scale, Math.max(0, Math.min(1, f.blur / 8)));
  // Hint.
  if (f.hint > 0.02) {
    ctx.globalAlpha = f.hint; ctx.fillStyle = '#8d8a99'; ctx.font = '11.5px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Press and hold the photo', CTX_W / 2, CARD.y + CARD.h + 26); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
  }
  // Menu.
  const m = f.menu;
  if (m.alpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = m.alpha;
    ctx.translate(m.x + m.w / 2, m.y); ctx.scale(m.scale, m.scale); ctx.translate(-(m.x + m.w / 2), -m.y);
    ctx.shadowColor = '#1a1c2e'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8;
    rr(ctx, m.x, m.y, m.w, m.h, 16); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    rr(ctx, m.x, m.y, m.w, m.h, 16); ctx.clip();
    ITEMS.forEach((it, i) => {
      const p = f.items[i];
      if (p.alpha <= 0.01) return;
      const y0 = m.y + ITEM_PAD + i * ITEM_H + p.dy;
      const ink = it.red ? RED : INK;
      ctx.globalAlpha = m.alpha * p.alpha;
      if (p.flash > 0.01) { ctx.globalAlpha = m.alpha * p.alpha * 0.1 * p.flash; rr(ctx, m.x + 5, y0 + 3, m.w - 10, ITEM_H - 6, 10); ctx.fillStyle = ink; ctx.fill(); ctx.globalAlpha = m.alpha * p.alpha; }
      ctx.save();
      ctx.translate(m.x + 15, y0 + 11); ctx.scale(0.92, 0.92);
      ctx.strokeStyle = ink; ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(iconPaths()[i]);
      ctx.restore();
      ctx.fillStyle = ink; ctx.font = '13.5px sans-serif'; ctx.textBaseline = 'middle';
      ctx.fillText(it.label, m.x + 44, y0 + ITEM_H / 2 + 1);
      ctx.textBaseline = 'alphabetic';
      if (i < ITEMS.length - 1) { ctx.globalAlpha = m.alpha * p.alpha * 0.08; ctx.fillRect(m.x + 44, y0 + ITEM_H - 0.5, m.w - 52, 0.5); }
    });
    ctx.restore();
  }
}

export function ContextMenuPreview() {
  const canvas = useRef<HTMLCanvasElement>(null), sim = useRef(new CtxSim());
  const [unavailable, setUnavailable] = useState(false);
  const [slow, setSlow] = useState(false);
  const reduced = !!useReducedMotion();
  const latest = useRef({ slow, reduced }); latest.current = { slow, reduced };
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx) { setUnavailable(true); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = CTX_W * dpr; el.height = CTX_H * dpr;
    let raf = 0, last = 0, alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      sim.current.step(dt * (latest.current.slow ? 0.25 : 1), latest.current.reduced);
      draw(ctx, sim.current.frame(), dpr);
    };
    raf = requestAnimationFrame(frame);
    let pointer = -1, fromHold = false;
    const pos = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * CTX_W, ((e.clientY - r.top) / r.height) * CTX_H] as const; };
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return; pointer = e.pointerId; el.setPointerCapture(pointer);
      const [x, y] = pos(e);
      if (sim.current.phase !== 'open' && inCard(x, y)) { sim.current.press(); fromHold = true; }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return; pointer = -1;
      const [x, y] = pos(e);
      if (sim.current.phase === 'open') {
        if (fromHold) { fromHold = false; return; } // the lift that ends the hold keeps the menu open
        const i = hitItem(sim.current.frame(), x, y);
        if (i >= 0) sim.current.pick(i); else sim.current.dismiss();
      } else { fromHold = false; sim.current.release(); }
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { alive = false; cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);
  if (unavailable) return <p role="status">Canvas preview is unavailable in this browser. The native source is in the Code tab.</p>;
  const toggle = () => { if (sim.current.phase === 'open') sim.current.dismiss(); else sim.current.forceOpen(); };
  return <div className={styles.stage}>
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label="Context menu animation. Press and hold the photo card: it lifts out with a spring while the screen behind it blurs, and a menu cascades in. Tap a menu item or tap outside to dismiss." tabIndex={0}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(); } }} />
    <div className={styles.controls}>
      <button onClick={toggle}>Open menu</button>
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
    <p className={styles.hint}>Press and hold the photo. Every curve is a real spring: the squeeze, the pop, the lift, the blur and the staggered cascade of the menu rows.</p>
  </div>;
}
