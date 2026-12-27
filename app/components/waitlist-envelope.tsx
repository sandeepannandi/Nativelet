"use client";
import { useEffect, useRef, useState } from 'react';
import {
  WL_BUTTON_H,
  WL_BUTTON_W,
  WL_FIELD_H,
  WL_FIELD_TOP,
  WL_H,
  WL_W,
  wlAccepted,
  wlBlur,
  wlCreate,
  wlDescribe,
  wlFocus,
  wlRejected,
  wlScene,
  wlStep,
  wlSubmit,
  wlType,
  type WlMark,
  type WlStop,
} from '../../packages/ui/src/components/waitlist-envelope/waitlistMath';
import styles from './waitlist-envelope.module.css';

const paths = new Map<string, Path2D>();

function path2d(d: string) {
  const hit = paths.get(d);
  if (hit) return hit;
  const p = new Path2D(d);
  paths.set(d, p);
  return p;
}

const WEIGHT: Record<string, string> = { normal: '400', medium: '500', semibold: '600' };

function ramp(ctx: CanvasRenderingContext2D, stops: WlStop[], x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: WlMark, family: string) {
  if (m.k === 'glow') {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.scale(1, m.ry / m.rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, m.rx);
    const base = m.color.replace(/[\d.]+\)$/, '');
    g.addColorStop(0, `${base}${m.a})`);
    g.addColorStop(0.6, `${base}${(m.a * 0.27).toFixed(3)})`);
    g.addColorStop(1, `${base}0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, m.rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  if (m.a !== undefined) ctx.globalAlpha = m.a;
  if (m.xf) {
    ctx.translate(m.xf.dx, m.xf.dy);
    ctx.translate(m.xf.cx, m.xf.cy);
    ctx.rotate((m.xf.rot * Math.PI) / 180);
    ctx.translate(-m.xf.cx, -m.xf.cy);
  }

  if (m.k === 'rect') {
    const r = Math.min(m.r, m.w / 2, m.h / 2);
    ctx.beginPath();
    if (r > 0.5) ctx.roundRect(m.x, m.y, m.w, m.h, r);
    else ctx.rect(m.x, m.y, m.w, m.h);
    if (m.shadow) {
      ctx.shadowColor = m.shadow.color;
      ctx.shadowBlur = m.shadow.blur;
      ctx.shadowOffsetY = m.shadow.dy;
    }
    if (m.sweep) {
      const cx = m.x + m.w / 2;
      const cy = m.y + m.h / 2;
      const g = ctx.createConicGradient(((m.sweep.angle - 90) * Math.PI) / 180, cx, cy);
      for (const [at, colour] of m.sweep.stops) g.addColorStop(at, colour);
      ctx.fillStyle = g;
      ctx.fill();
    } else if (m.lin) {
      ctx.fillStyle = ramp(ctx, m.lin, m.x, m.y, m.x, m.y + m.h);
      ctx.fill();
    } else if (m.fill && m.fill !== 'transparent') {
      ctx.fillStyle = m.fill;
      ctx.fill();
    }
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    if (m.stroke) {
      ctx.strokeStyle = m.stroke;
      ctx.lineWidth = m.sw ?? 1;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (m.k === 'path') {
    const p = path2d(m.d);
    if (m.fill && m.fill !== 'transparent') {
      ctx.fillStyle = m.fill;
      ctx.fill(p);
    }
    if (m.lin) {
      const b = p ? null : null;
      void b;
      ctx.fillStyle = ramp(ctx, m.lin, 0, 0, 0, 150);
      ctx.fill(p);
    }
    if (m.stroke) {
      ctx.strokeStyle = m.stroke;
      ctx.lineWidth = m.sw ?? 1;
      ctx.lineJoin = 'round';
      ctx.stroke(p);
    }
    ctx.restore();
    return;
  }

  const mono = m.mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : family;
  ctx.font = `${WEIGHT[m.weight ?? 'normal']} ${m.size}px ${mono}`;
  if (m.ls) ctx.letterSpacing = `${m.ls}px`;
  ctx.fillStyle = m.color;
  ctx.textAlign = m.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(m.s, m.x, m.y);
  ctx.restore();
}

export type WaitlistEnvelopePreviewProps = {
  /** Called with the address once the card has come out of the envelope. */
  onSubmit?: (email: string) => void | Promise<unknown>;
  placeholder?: string;
  buttonLabel?: string;
  pendingLabel?: string;
  successTitle?: string;
  successDescription?: string;
  /** Open the preview in a given state, for the site's own screenshot harness. */
  demo?: 'typing' | 'valid' | 'invalid' | 'joining' | 'opened';
};

export function WaitlistEnvelopePreview({
  onSubmit,
  placeholder,
  buttonLabel,
  successTitle,
  successDescription,
  demo,
}: WaitlistEnvelopePreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sim = useRef(wlCreate(false, successTitle, successDescription));
  const [said, setSaid] = useState('');
  const [value, setValue] = useState('');

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = WL_W * dpr;
    el.height = WL_H * dpr;
    let raf = 0;
    let last = 0;
    let tick = 0;
    const family = getComputedStyle(document.body).fontFamily || 'Geist, system-ui, sans-serif';
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      wlStep(s, dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, WL_W, WL_H);
      for (const m of wlScene(s)) drawMark(ctx, m, family);
      if (++tick % 10 === 0) setSaid(wlDescribe(s));
    };
    if (demo) {
      const s0 = sim.current;
      wlFocus(s0);
      const address = demo === 'invalid' ? 'ada@lovelace' : demo === 'typing' ? 'ada@lov' : 'ada@lovelace.dev';
      wlType(s0, address);
      setValue(address);
      if (demo === 'invalid') {
        wlSubmit(s0);
        for (let i = 0; i < 4; i++) wlStep(s0, 0.02);
      }
      if (demo === 'joining') {
        wlSubmit(s0);
        for (let i = 0; i < 8; i++) wlStep(s0, 0.02);
      }
      if (demo === 'opened') {
        wlSubmit(s0);
        wlAccepted(s0);
        for (let i = 0; i < 150; i++) wlStep(s0, 0.02);
      }
    }
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [onSubmit, demo]);

  const submit = async () => {
    const ok = wlSubmit(sim.current);
    if (!ok) return;
    input.current?.blur();
    setValue(sim.current.text);
    try {
      // the reference keeps the button in "Joining…" while the request runs
      await Promise.resolve(onSubmit ? onSubmit(sim.current.sent) : undefined);
      wlAccepted(sim.current);
    } catch {
      wlRejected(sim.current);
    }
  };

  const field = { left: 1, top: WL_FIELD_TOP + 1, width: WL_W - 2, height: WL_FIELD_H - 2 };
  const button = { left: WL_W - 8 - WL_BUTTON_W, top: WL_FIELD_TOP + (WL_FIELD_H - WL_BUTTON_H) / 2, width: WL_BUTTON_W, height: WL_BUTTON_H };

  return (
    <div className={styles.stage}>
      <div className={styles.frame}>
        <canvas ref={canvas} className={styles.canvas} style={{ aspectRatio: `${WL_W} / ${WL_H}` }} />
        <input
          ref={input}
          className={styles.input}
          hidden={sim.current.phase === 'success'}
          type="email"
          inputMode="email"
          autoComplete="email"
          aria-label={placeholder ?? 'Enter your email'}
          placeholder={placeholder ?? 'Enter your email'}
          value={value}
          style={{
            left: field.left,
            top: field.top,
            width: button.left - field.left - 6,
            height: field.height,
          }}
          onChange={(e) => {
            setValue(e.target.value);
            wlType(sim.current, e.target.value);
          }}
          onFocus={() => wlFocus(sim.current)}
          onBlur={() => wlBlur(sim.current)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void submit();
          }}
        />
        <button
          type="button"
          className={styles.button}
          aria-label={buttonLabel ?? 'Join waitlist'}
          style={{ left: button.left, top: button.top, width: button.width, height: button.height }}
          onClick={() => void submit()}
        />
      </div>
      <p className={styles.said} role="status" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
