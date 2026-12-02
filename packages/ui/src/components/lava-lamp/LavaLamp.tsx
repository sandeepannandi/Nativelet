import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, ClipOp, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPath, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { LL_H, LL_W, createLl, llMove, llRelease, llScene, llSetOptions, llStir, llTouch, stepLl, takeEvents, type LavaOptions, type LlMark } from './lavaMath';

export type { LavaOptions, Metal } from './lavaMath';
export { LAVA_DEFAULTS, LAVA_PRESETS } from './lavaMath';

export type LavaLampProps = {
  /** Full control of the wax and the lamp: heat, blob count and size, speed, thickness, buoyancy, convection, colours, glow, metal finish. Any subset, changeable while it runs. */
  options?: Partial<LavaOptions>;
  /** Width of the lamp in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the simulation. */
  paused?: boolean;
  /** Show the Stir, Heat and Slow motion buttons. Default true. */
  showControls?: boolean;
  /** Called when two blobs of wax join. */
  onMerge?: () => void;
  /** Called when a blob pinches in two. */
  onSplit?: () => void;
  reducedMotion?: boolean;
  slowMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function makePath(d: string) {
  const p = Skia.Path.MakeFromSVGString(d);
  if (p) p.setFillType(FillType.EvenOdd);
  return p;
}

function drawMark(c: Rec, m: LlMark, clips: (SkPath | null)[]) {
  const paint = Skia.Paint(); paint.setAntiAlias(true);
  if (m.grad) {
    const colors = m.grad.stops.map(s => Skia.Color(s[1])), pos = m.grad.stops.map(s => s[0]);
    paint.setShader(m.grad.radial
      ? Skia.Shader.MakeRadialGradient({ x: m.grad.x0, y: m.grad.y0 }, m.grad.radius ?? 1, colors, pos, TileMode.Clamp)
      : Skia.Shader.MakeLinearGradient({ x: m.grad.x0, y: m.grad.y0 }, { x: m.grad.x1, y: m.grad.y1 }, colors, pos, TileMode.Clamp));
  } else paint.setColor(Skia.Color(m.color ?? '#000000'));
  if (m.stroke) { paint.setStyle(PaintStyle.Stroke); paint.setStrokeWidth(m.stroke); if (m.cap === 'round') paint.setStrokeCap(StrokeCap.Round); }
  else paint.setStyle(PaintStyle.Fill);
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  c.save();
  for (const i of m.clip ?? []) { const clip = clips[i]; if (!clip) { c.restore(); return; } c.clipPath(clip, ClipOp.Intersect, true); }
  if (m.rect) c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3]), m.rect[4], m.rect[4]), paint);
  else if (m.circ) c.drawCircle(m.circ[0], m.circ[1], m.circ[2], paint);
  else if (m.path) { const p = makePath(m.path); if (p) c.drawPath(p, paint); }
  c.restore();
}

export function LavaLamp({ onMerge, onSplit, reducedMotion, slowMotion = false, style, options, size, paused = false, showControls = true }: LavaLampProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / LL_W) : Math.min(1, available / LL_W));
  const sim = useRef(createLl(7, options));
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const [slow, setSlow] = useState(false);
  const [hot, setHot] = useState(false);
  const latest = useRef({ reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused, onMerge, onSplit });
  latest.current = { reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused, onMerge, onSplit };

  const optionsKey = JSON.stringify(options ?? {});
  useEffect(() => { llSetOptions(sim.current, options ?? {}); }, [optionsKey]);
  useEffect(() => { llSetOptions(sim.current, { heat: hot ? 1 : (options?.heat ?? 0.6) }); }, [hot, optionsKey]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (mounted) setSystemReduce(v); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduce);
    return () => { mounted = false; sub.remove(); };
  }, []);

  useEffect(() => {
    let alive = true, raf = 0, last = 0;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const s = sim.current;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      if (!latest.current.paused) stepLl(s, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduce);
      for (const e of takeEvents(s)) { if (e === 'merge') latest.current.onMerge?.(); else if (e === 'split') latest.current.onSplit?.(); }
      const scene = llScene(s);
      const clips = scene.clips.map(makePath);
      const recorder = Skia.PictureRecorder();
      const c = recorder.beginRecording({ x: 0, y: 0, width: LL_W, height: LL_H });
      for (const m of scene.marks) drawMark(c, m, clips);
      setPicture(recorder.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  const pan = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin(e => { llTouch(sim.current, e.x / scale, e.y / scale); })
    .onUpdate(e => { llMove(sim.current, e.x / scale, e.y / scale); })
    .onFinalize(() => { llRelease(sim.current); });

  return <GestureHandlerRootView onLayout={e => setAvailable(e.nativeEvent.layout.width)} style={[styles.root, style]}>
    <GestureDetector gesture={pan}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel="Lava lamp. Press near the wax to warm it and drag to pull it along. Press at the base to heat the pool."
        accessibilityActions={[{ name: 'activate', label: 'Stir the lamp' }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'activate') llStir(sim.current); }}
        style={[styles.panel, { width: LL_W * scale, height: LL_H * scale }]}>
        <Canvas style={{ width: LL_W * scale, height: LL_H * scale }}><Group transform={[{ scale }]}>{picture ? <Picture picture={picture} /> : null}</Group></Canvas>
      </View>
    </GestureDetector>
    {showControls ? <View style={styles.controls}>
      <Pressable accessibilityRole="button" onPress={() => llStir(sim.current)} style={styles.button}><Text style={styles.label}>Stir</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: hot }} onPress={() => setHot(v => !v)} style={[styles.button, hot && styles.active]}><Text style={styles.label}>{hot ? 'Heat: high' : 'Heat: normal'}</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={slowMotion} accessibilityState={{ selected: slowMotion || slow, disabled: slowMotion }} onPress={() => setSlow(v => !v)} style={[styles.button, (slowMotion || slow) && styles.active]}><Text style={styles.label}>Slow motion</Text></Pressable>
    </View> : null}
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', width: '100%' },
  panel: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#0b0813' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#d9b9c4' },
  active: { backgroundColor: '#f6dde4' },
  label: { fontSize: 12, color: '#7a2a52' },
});
