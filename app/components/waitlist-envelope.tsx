"use client";
import { useEffect, useRef, useState } from 'react';
import {
  WL_FIELD_LEFT,
  WL_FIELD_TOP,
  WL_FIELD_H,
  WL_FIELD_W,
  WL_H,
  WL_KEY_H,
  WL_KEY_W,
  WL_TEXT_H,
  WL_TEXT_LEFT,
  WL_TEXT_TOP,
  WL_TEXT_W,
  WL_W,
  wlAccepted,
  wlBlur,
  wlCreate,
  wlDescribe,
  wlFocus,
  wlRejected,
  wlReset,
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

function stops(g: CanvasGradient, list: WlStop[]) {
  for (const [at, colour] of list) g.addColorStop(at, colour);
  return g;
}

function drawMark(ctx: CanvasRenderingContext2D, m: WlMark, family: string) {
  if (m.k === 'glow') {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.scale(1, m.ry / m.rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, m.rx);
    const base = m.color;
    g.addColorStop(0, `rgba(${base},${m.a})`);
    g.addColorStop(0.55, `rgba(${base},${(m.a * 0.34).toFixed(3)})`);
    g.addColorStop(1, `rgba(${base},0)`);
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
    ctx.translate(m.xf.dx, 0);
    ctx.translate(m.xf.cx, m.xf.cy);
    ctx.rotate((m.xf.deg * Math.PI) / 180);
    ctx.translate(-m.xf.cx, -m.xf.cy);
  }

  if (m.k === 'rect') {
    const r = Math.min(m.r ?? 0, m.w / 2, m.h / 2);
    ctx.beginPath();
    if (r > 0.5) ctx.roundRect(m.x, m.y, m.w, m.h, r);
    else ctx.rect(m.x, m.y, m.w, m.h);
    if (m.lin) {
      const g = ctx.createLinearGradient(m.x, m.y, m.x, m.y + m.h);
      ctx.fillStyle = stops(g, m.lin);
      ctx.fill();
    } else if (m.rad) {
      const g = ctx.createRadialGradient(
        m.x + m.w * 0.36,
        m.y + m.h * 0.32,
        Math.max(0.5, Math.min(m.w, m.h) * 0.08),
        m.x + m.w / 2,
        m.y + m.h / 2,
        Math.max(m.w, m.h) / 2,
      );
      ctx.fillStyle = stops(g, m.rad);
      ctx.fill();
    } else if (m.fill && m.fill !== 'transparent') {
      ctx.fillStyle = m.fill;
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

  if (m.k === 'circle') {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    if (m.lin) {
      const g = ctx.createLinearGradient(m.x, m.y - m.r, m.x, m.y + m.r);
      ctx.fillStyle = stops(g, m.lin);
      ctx.fill();
    } else if (m.rad) {
      const g = ctx.createRadialGradient(m.x - m.r * 0.3, m.y - m.r * 0.3, m.r * 0.1, m.x, m.y, m.r);
      ctx.fillStyle = stops(g, m.rad);
      ctx.fill();
    } else if (m.fill && m.fill !== 'transparent') {
      ctx.fillStyle = m.fill;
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

  if (m.k === 'path') {
    const p = path2d(m.d);
    if (m.fill && m.fill !== 'transparent') {
      ctx.fillStyle = m.fill;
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

  ctx.font = `${WEIGHT[m.weight ?? 'normal']} ${m.size}px ${m.mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : family}`;
  if (m.ls) ctx.letterSpacing = `${m.ls}px`;
  ctx.fillStyle = m.color;
  ctx.textAlign = m.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(m.s, m.x, m.y);
  ctx.restore();
}

export type WaitlistEnvelopePreviewProps = {
  /** Called with the address once the card has landed. */
  onSubmit?: (email: string) => void | Promise<unknown>;
  placeholder?: string;
  buttonLabel?: string;
};

export function WaitlistEnvelopePreview({
  onSubmit,
  placeholder = 'you@example.com',
  buttonLabel = 'Seal it',
}: WaitlistEnvelopePreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sim = useRef(wlCreate(false));
  const [value, setValue] = useState('');
  const [slow, setSlow] = useState(false);
  const slowRef = useRef(slow);
  slowRef.current = slow;
  const said = useRef('');
  const cracked = useRef(false);
  const [readout, setReadout] = useState('');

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
    const family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      wlStep(s, dt * (slowRef.current ? 0.35 : 1));
      if (s.cracked && !cracked.current) cracked.current = true;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, WL_W, WL_H);
      for (const m of wlScene(s)) drawMark(ctx, m, family);
      if (++tick % 8 === 0) {
        const line = wlDescribe(s);
        if (line !== said.current) {
          said.current = line;
          setReadout(line);
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const submit = async () => {
    const s = sim.current;
    const ok = wlSubmit(s);
    if (!ok) return;
    input.current?.blur();
    setValue(s.text);
    try {
      await Promise.resolve(onSubmit ? onSubmit(s.sent) : undefined);
      wlAccepted(s);
    } catch {
      wlRejected(s);
    }
  };

  const pct = (v: number, total: number) => `${(v / total) * 100}%`;

  return (
    <div className={styles.stage}>
      <div className={styles.frame}>
        <canvas ref={canvas} className={styles.canvas} style={{ aspectRatio: `${WL_W} / ${WL_H}` }} />
        <input
          ref={input}
          className={styles.input}
          type="email"
          inputMode="email"
          autoComplete="email"
          aria-label={placeholder}
          placeholder={placeholder}
          value={value}
          style={{
            left: pct(WL_TEXT_LEFT, WL_W),
            top: pct(WL_TEXT_TOP, WL_H),
            width: pct(WL_TEXT_W, WL_W),
            height: pct(WL_TEXT_H, WL_H),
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
          className={styles.key}
          aria-label={buttonLabel}
          style={{
            left: pct(WL_FIELD_LEFT + WL_FIELD_W - WL_KEY_W - 6, WL_W),
            top: pct(WL_FIELD_TOP + (WL_FIELD_H - WL_KEY_H) / 2, WL_H),
            width: pct(WL_KEY_W, WL_W),
            height: pct(WL_KEY_H, WL_H),
          }}
          onClick={() => void submit()}
        />
      </div>
      <div className={styles.row}>
        <button type="button" className={slow ? styles.chipOn : styles.chip} aria-pressed={slow} onClick={() => setSlow((v) => !v)}>
          Slow motion: {slow ? 'on' : 'off'}
        </button>
        <button
          type="button"
          className={styles.chip}
          onClick={() => {
            wlReset(sim.current);
            cracked.current = false;
            setValue('');
            input.current?.focus();
          }}>
          Again
        </button>
      </div>
      <p className={styles.said} role="status" aria-live="polite">
        {readout}
      </p>
    </div>
  );
}
