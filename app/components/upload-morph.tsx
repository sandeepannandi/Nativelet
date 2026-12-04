"use client";
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ARROW, CHECK, CLOUD, UP_DURATION, UP_H, UP_W, MARK, uploadFrame } from '../../packages/ui/src/components/upload-morph/uploadMath';
import styles from './upload-morph.module.css';

const GREEN = '#128143';
const FONT = "-apple-system, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif";

function File({ x, y, rot, s, a, ring }: { x: number; y: number; rot: number; s: number; a: number; ring: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} opacity={a}>
    <rect x={-13} y={-17} width={26} height={34} rx={3} fill="#fff" stroke="#d9d6d6" />
    <rect x={-8} y={-11} width={13} height={2} rx={1} fill="#c9c6c6" /><rect x={-8} y={-6.5} width={16} height={2} rx={1} fill="#c9c6c6" /><rect x={-8} y={-2} width={10} height={2} rx={1} fill="#c9c6c6" />
    <rect x={-12} y={5} width={14} height={7} rx={1.6} fill="#d52b2b" /><text x={-5} y={10.6} fontSize={5} fontWeight={700} fill="#fff" textAnchor="middle" fontFamily={FONT}>PDF</text>
    <circle cx={13} cy={-8} r={2.2} fill="#fff" stroke="#9a9797" strokeWidth={0.8} opacity={ring} />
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
      if (latest.current.reduced) { clock.current = MARK.shrink1 + 0.8; } else clock.current += dt * (latest.current.slow ? 0.25 : 1);
      setT(clock.current);
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [run]);
  const f = uploadFrame(t);
  const x0 = f.pillX - f.pillW / 2, y0 = f.pillY - f.pillH / 2, rx = f.pillH / 2;
  const mixc = (k: number) => '#' + [0xe7, 0xe5, 0xe1].map((c, i) => Math.round(c + ([0xde, 0xeb, 0xe0][i] - c) * k).toString(16).padStart(2, '0')).join('');
  const body = mixc(f.hover);
  const lump = (grow: number, fill: string) => f.lumpH > 0 ? <rect x={f.lumpX - f.lumpW / 2 - grow} y={f.lumpY - f.lumpH / 2 - grow} width={f.lumpW + grow * 2} height={f.lumpH + grow * 2} rx={Math.min(f.lumpW, f.lumpH) / 2 + grow} fill={fill} /> : null;
  const shape = (grow: number, fill: string) => <><rect x={x0 - grow} y={y0 - grow} width={f.pillW + grow * 2} height={f.pillH + grow * 2} rx={rx + grow} fill={fill} />{lump(grow, fill)}</>;
  const edge = x0 + 211 + 10 - 260 * f.green;
  const ink = f.iconWhite ? '#fff' : '#555';
  const pctFill = f.pctTone === 'green' ? GREEN : f.pctTone === 'amber' ? '#b08a3e' : '#666';
  return <div className={styles.stage}>
    <svg className={styles.svg} viewBox={`0 0 ${UP_W} ${UP_H}`} role="img" aria-label="Upload button animation. A file drops onto the pill, the pill stretches around it like liquid, a percentage counts up, the pill fills green and settles into an Uploaded check.">
      <defs>
        <filter id="um-goo" x="-30%" y="-80%" width="160%" height="260%" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation="6.5" /><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 30 -12.5" /></filter>
        <filter id="um-goo2" x="-30%" y="-150%" width="160%" height="400%" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation="7.5" /><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 30 -12.5" /></filter>
        <filter id="um-sh" x="-20%" y="-60%" width="140%" height="240%"><feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000" floodOpacity="0.12" /></filter>
        <linearGradient id="um-wipe" gradientUnits="userSpaceOnUse" x1={edge} y1="0" x2={edge + 24} y2="0"><stop offset="0" stopColor={GREEN} stopOpacity="0" /><stop offset="1" stopColor={GREEN} /></linearGradient>
        <clipPath id="um-up"><rect x={f.pillX - 35} y={0} width={80 * f.labels[3].clip} height={UP_H} /></clipPath>
        <pattern id="um-dash" width="6.5" height="6.5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="4" height="6.5" fill="#6b8f7d" /></pattern>
        <mask id="um-ring" maskUnits="userSpaceOnUse" x="0" y="0" width={UP_W} height={UP_H}><g filter="url(#um-goo)">{shape(0.9, '#fff')}</g><g filter="url(#um-goo)">{shape(-0.9, '#000')}</g></mask>
        <mask id="um-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={UP_W} height={UP_H}><g filter="url(#um-goo)">{shape(0, '#fff')}</g></mask>
      </defs>
      <g filter="url(#um-sh)"><g filter="url(#um-goo)">{shape(3.5, '#fefafb')}</g></g>
      <g filter="url(#um-goo)">{shape(0, body)}</g>
      {f.bubbles.length > 0 && <g filter="url(#um-goo2)">{shape(0, GREEN)}{f.bubbles.map((b, i) => <circle key={i} cx={b.x} cy={b.y} r={b.r} fill={GREEN} />)}</g>}
      {f.green > 0 && <g mask="url(#um-mask)"><rect x={edge} y={0} width={UP_W} height={UP_H} fill="url(#um-wipe)" /><rect x={edge + 24} y={0} width={UP_W} height={UP_H} fill={GREEN} /></g>}
      {f.cap > 0 && <rect x={x0 + 49} y={y0} width={2} height={f.pillH} fill="#fff" opacity={f.cap} />}
      {f.hover > 0 && <g mask="url(#um-ring)" opacity={f.hover}><rect x={0} y={0} width={UP_W} height={UP_H} fill="url(#um-dash)" /></g>}
      <g transform={`translate(${f.iconX} ${f.pillY}) scale(${f.iconScale * f.iconSx} ${f.iconScale * f.iconSy}) translate(-12 -12)`} opacity={f.iconAlpha} fill="none" stroke={ink} strokeWidth={f.icon === 'check' ? 0.9 : 1.5} strokeLinecap="round" strokeLinejoin="round">
        {f.icon === 'cloud' && <><path d={CLOUD} /><path d={ARROW} opacity={f.arrow} /></>}
        {f.icon === 'check' && <path d={CHECK} />}
      </g>
      {f.labels.map((l, i) => l.alpha > 0.01 && <text key={i} x={l.x} y={f.pillY + 5.4} textAnchor="middle" fontSize={i === 3 ? 15 : 15.5} fontWeight={700} fontFamily={FONT} fill={i === 3 ? '#fff' : '#222'} opacity={l.alpha * (i === 2 ? 0.9 : 1)} clipPath={i === 3 ? 'url(#um-up)' : undefined}>{l.text}</text>)}
      <File x={f.fileX} y={f.fileY} rot={f.fileRot} s={1.6} a={f.fileAlpha} ring={f.ring} />
      <text x={f.pctX} y={f.pctY} fontSize={12.5} fontWeight={700} fontFamily={FONT} fill={pctFill} opacity={f.pctAlpha} textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>{f.pct}%</text>
      {f.cursor.a > 0.01 && <path d="M0 0v13l3.2-3 2.4 5.2 2-.9-2.4-5.1H10Z" transform={`translate(${f.cursor.x} ${f.cursor.y})`} fill="#222" stroke="#fff" strokeWidth={1} opacity={f.cursor.a} />}
    </svg>
    <div className={styles.controls}>
      <button onClick={() => setRun(r => r + 1)}>Replay</button>
      <button aria-pressed={slow} onClick={() => setSlow(v => !v)}>{slow ? 'Slow motion on' : 'Slow motion'}</button>
    </div>
    <p className={styles.hint}>Drop, upload, done. Loops every {UP_DURATION.toFixed(1)} seconds.</p>
  </div>;
}
