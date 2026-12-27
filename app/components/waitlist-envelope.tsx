"use client";
import { useEffect, useRef, useState } from 'react';
import {
  WL_H,
  WL_W,
  wlBlur,
  wlCreate,
  wlDescribe,
  wlFocus,
  wlReset,
  wlScene,
  wlStep,
  wlSubmit,
  wlType,
  type WlMark,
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

function drawMark(ctx: CanvasRenderingContext2D, m: WlMark, family = 'Geist, system-ui, sans-serif') {
  if (m.k === 'rect') {
    const r = Math.min(m.r, m.w / 2, m.h / 2);
    ctx.beginPath();
    if (r > 0.5) {
      ctx.roundRect(m.x, m.y, m.w, m.h, r);
    } else {
      ctx.rect(m.x, m.y, m.w, m.h);
    }
    if (m.fill && m.fill !== 'transparent') {
      ctx.fillStyle = m.fill;
      ctx.fill();
    }
    if (m.stroke) {
      ctx.strokeStyle = m.stroke;
      ctx.lineWidth = m.sw ?? 1;
      ctx.stroke();
    }
    return;
  }
  if (m.k === 'circle') {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fillStyle = m.fill;
    ctx.fill();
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
      ctx.stroke(p);
    }
    return;
  }
  ctx.save();
  ctx.font = `${m.weight ?? '400'} ${m.size}px ${family}`;
  ctx.fillStyle = m.color;
  ctx.textAlign = m.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(m.s, m.x, m.y);
  ctx.restore();
}

export type WaitlistEnvelopePreviewProps = {
  /** Called with the address once the card has come out of the envelope. */
  onSubmit?: (email: string) => void;
  placeholder?: string;
  buttonLabel?: string;
  /** Open the preview in a given state, for the site's own screenshot harness. */
  demo?: 'typing' | 'valid' | 'invalid' | 'opened';
};

export function WaitlistEnvelopePreview({ onSubmit, placeholder, buttonLabel, demo }: WaitlistEnvelopePreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sim = useRef(wlCreate());
  const [said, setSaid] = useState('');
  const [value, setValue] = useState('');
  const [opened, setOpened] = useState(false);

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
      const was = s.phase;
      wlStep(s, dt);
      if (was !== 'opened' && s.phase === 'opened') {
        setOpened(true);
        onSubmit?.(s.sent);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, WL_W, WL_H);
      for (const m of wlScene(s)) drawMark(ctx, m, family);
      if (++tick % 10 === 0) setSaid(wlDescribe(s));
    };
    if (demo) {
      const s0 = sim.current;
      wlFocus(s0);
      wlType(s0, demo === 'invalid' ? 'ada@lovelace' : demo === 'typing' ? 'ada@lov' : 'ada@lovelace.dev');
      if (demo === 'invalid' || demo === 'opened') wlSubmit(s0);
      if (demo === 'opened') for (let i = 0; i < 80; i++) wlStep(s0, 0.02);
      if (demo === 'invalid') for (let i = 0; i < 4; i++) wlStep(s0, 0.02);
      setValue(s0.text);
    }
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [onSubmit, demo]);

  const submit = () => {
    const ok = wlSubmit(sim.current);
    if (ok) {
      input.current?.blur();
      setValue(sim.current.text);
    }
  };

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
          aria-label={placeholder ?? 'Your email address'}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            wlType(sim.current, e.target.value);
          }}
          onFocus={() => wlFocus(sim.current)}
          onBlur={() => wlBlur(sim.current)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
        />
        <button type="button" className={styles.button} onClick={submit}>
          {buttonLabel ?? 'Join the waitlist'}
        </button>
        {opened ? (
          <button
            type="button"
            className={styles.again}
            onClick={() => {
              wlReset(sim.current);
              setValue('');
              setOpened(false);
              input.current?.focus();
            }}
          >
            Start again
          </button>
        ) : null}
      </div>
      <p className={styles.said} role="status" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
