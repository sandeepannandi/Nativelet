"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ARROW, CHECK, CLOUD, UP_DURATION, UP_H, UP_W, MARK, uploadFrame } from '../../packages/ui/src/components/upload-morph/uploadMath';
import styles from './upload-morph.module.css';

const GREEN = '#118647';
const FONT = "-apple-system, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif";

function File({ x, y, rot, s, a }: { x: number; y: number; rot: number; s: number; a: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} opacity={a}>
    <rect x={-13} y={-17} width={26} height={34} rx={3} fill="#fff" stroke="#d9d6d6" />
    <rect x={-8} y={-11} width={13} height={2} rx={1} fill="#c9c6c6" /><rect x={-8} y={-6.5} width={16} height={2} rx={1} fill="#c9c6c6" /><rect x={-8} y={-2} width={10} height={2} rx={1} fill="#c9c6c6" />
    <rect x={-12} y={5} width={14} height={7} rx={1.6} fill="#d52b2b" /><text x={-5} y={10.6} fontSize={5} fontWeight={700} fill="#fff" textAnchor="middle" fontFamily={FONT}>PDF</text>
  </g>;
}

export function UploadMorphPreview() {
  const [t, setT] = useState(0);
  const [slow, setSlow] = useState(false);
  const [run, setRun] = useState(0);
  const reduced = !!useReducedMotion();
  const clock = useRef(0), latest = useRef({ slow, reduced }); latest.current = { slow, reduced };
  useEffect(() => {
    clock.current = 0; let raf = 0, last = 0, alive = true;
    const frame = (now: number) => {
      if (!alive) return; raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      if (latest.current.reduced) { clock.current = MARK.shrink + 0.9; } else clock.current += dt * (latest.current.slow ? 0.25 : 1);
      setT(clock.current);
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [run]);
  const f = uploadFrame(t);
  const x0 = f.pillX - f.pillW / 2, y0 = f.pillY - f.pillH / 2, rx = f.pillH / 2;
  const fade = t > UP_DURATION - 0.3 ? Math.max(0, (UP_DURATION - t) / 0.3) : 1;
  const body = f.hover > 0 ? '#' + [0xe6, 0xe3, 0xdf].map((c, i) => Math.round(c + ([0xcf, 0xe9, 0xd8][i] - c) * f.hover).toString(16).padStart(2, '0')).join('') : '#e6e3df';
  const lump = (grow: number, fill: string) => f.lumpH > 0 ? <rect x={f.lumpX - f.lumpW / 2 - grow} y={f.lumpY - f.lumpH / 2 - grow} width={f.lumpW + grow * 2} height={f.lumpH + grow * 2} rx={Math.min(f.lumpW, f.lumpH) / 2 + grow} fill={fill} /> : null;
  const shape = (grow: number, fill: string) => <><rect x={x0 - grow} y={y0 - grow} width={f.pillW + grow * 2} height={f.pillH + grow * 2} rx={rx + grow} fill={fill} />{lump(grow, fill)}</>;
  const edge = x0 + f.pillW + 36 - (f.pillW + 60) * f.green;
  return <div className={styles.stage}>
    <svg className={styles.svg} viewBox={`0 0 ${UP_W} ${UP_H}`} role="img" aria-label="Upload button animation. A file drops onto the pill, the pill stretches around it like liquid, a percentage counts up, the pill fills green and settles into an Uploaded check.">
      <defs>
        <filter id="um-goo" x="-30%" y="-80%" width="160%" height="260%" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation="7.5" /><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 30 -12.5" /></filter>
        <filter id="um-sh" x="-20%" y="-60%" width="140%" height="240%"><feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000" floodOpacity="0.13" /></filter>
        <linearGradient id="um-wipe" gradientUnits="userSpaceOnUse" x1={edge - 30} y1="0" x2={edge} y2="0"><stop offset="0" stopColor={GREEN} stopOpacity="0" /><stop offset="1" stopColor={GREEN} /></linearGradient>
        <clipPath id="um-pill"><rect x={x0} y={y0} width={f.pillW} height={f.pillH} rx={rx} /></clipPath>
        <mask id="um-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={UP_W} height={UP_H}><g filter="url(#um-goo)">{shape(0, '#fff')}</g></mask>
      </defs>
      <g opacity={fade}>
        <g filter="url(#um-sh)"><g filter="url(#um-goo)">{shape(3.5, '#fff')}</g></g>
        {!f.done && <g filter="url(#um-goo)">{shape(0, body)}</g>}
        {f.done && <g filter="url(#um-goo)">{shape(0, GREEN)}{f.bubbles.map((b, i) => <circle key={i} cx={b.x} cy={b.y} r={b.r} fill={GREEN} />)}</g>}
        {!f.done && f.green > 0 && <g mask="url(#um-mask)"><rect x={edge - 30} y={0} width={UP_W} height={UP_H} fill="url(#um-wipe)" /><rect x={edge} y={0} width={UP_W} height={UP_H} fill={GREEN} /></g>}
        {f.cap > 0 && <rect x={x0} y={y0} width={50} height={f.pillH} fill="#d8d5d0" opacity={f.cap * (1 - f.hover * 0.5)} clipPath="url(#um-pill)" />}
        {f.dashed > 0 && <rect x={x0 - 1} y={y0 - 1} width={f.pillW + 2} height={f.pillH + 2} rx={rx + 1} fill="none" stroke={GREEN} strokeWidth={1.4} strokeDasharray="4 3" opacity={f.dashed} />}
        {f.icon !== 'none' && f.icon !== 'tick-text' && <g transform={`translate(${f.iconX} ${f.pillY}) scale(${f.iconScale}) translate(-12 -12)`} opacity={f.iconAlpha} fill="none" stroke={f.green > 0.5 || f.icon === 'check' ? '#fff' : '#2c2c2c'} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
          {f.icon === 'cloud' && <><path d={CLOUD} /><path d={ARROW} opacity={f.arrow} /></>}
          {f.icon === 'check' && <path d={CHECK} strokeWidth={2.2} />}
        </g>}
        {f.icon === 'tick-text' && <g transform={`translate(${f.iconX} ${f.pillY}) scale(${f.iconScale * 1.1}) translate(-12 -12)`} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" opacity={f.labelAlpha}><path d={CHECK} /></g>}
        <text x={f.icon === 'tick-text' ? f.pillX + 8 : f.pillX + 18} y={f.pillY + 4.5} textAnchor="middle" fontSize={13} fontWeight={600} fontFamily={FONT} fill={f.icon === 'tick-text' ? '#fff' : '#2a2a2a'} opacity={f.labelAlpha}>{f.label}</text>
        <File x={f.fileX} y={f.fileY} rot={f.fileRot} s={f.fileScale} a={f.fileAlpha} />
        <text x={x0 + 30} y={y0 - 8} fontSize={10} fontWeight={600} fontFamily={FONT} fill={f.pct >= 100 ? GREEN : f.pct >= 80 ? '#c88a1a' : '#777'} opacity={f.pctAlpha} textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>{f.pct}%</text>
      </g>
    </svg>
    <div className={styles.controls}>
      <button onClick={() => setRun(r => r + 1)}>Replay</button>
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
    <p className={styles.hint}>Drop, upload, done. Loops every {UP_DURATION.toFixed(1)} seconds.</p>
  </div>;
}
