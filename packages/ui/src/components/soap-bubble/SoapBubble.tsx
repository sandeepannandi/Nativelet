import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, ClipOp, Group, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPath, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { BB_H, BB_W, bbBlowOne, bbMove, bbPopAll, bbRelease, bbScene, bbTouch, createBb, stepBb, takeEvents, type BbMark } from './bubbleMath';

export type SoapBubbleProps = {
  /** Called when a bubble bursts. A good place for a haptic tick. */
  onPop?: () => void;
  /** Called when two bubbles join. */
  onMerge?: () => void;
  reducedMotion?: boolean;
  slowMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function drawMark(c: Rec, m: BbMark, clips: (SkPath | null)[]) {
  const clip = m.clip != null ? clips[m.clip] : null;
  if (m.clip != null && !clip) return;
  const paint = Skia.Paint(); paint.setAntiAlias(true);
  if (m.grad) {
    const colors = m.grad.stops.map(s => Skia.Color(s[1])), pos = m.grad.stops.map(s => s[0]);
    paint.setShader(m.grad.radial
      ? Skia.Shader.MakeRadialGradient({ x: m.grad.x0, y: m.grad.y0 }, m.grad.radius ?? 1, colors, pos, TileMode.Clamp)
      : Skia.Shader.MakeLinearGradient({ x: m.grad.x0, y: m.grad.y0 }, { x: m.grad.x1, y: m.grad.y1 }, colors, pos, TileMode.Clamp));
  } else paint.setColor(Skia.Color(m.color ?? '#000000'));
  if (m.stroke) { paint.setStyle(PaintStyle.Stroke); paint.setStrokeWidth(m.stroke); if (m.cap) paint.setStrokeCap(StrokeCap.Round); }
  else paint.setStyle(PaintStyle.Fill);
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  c.save();
  if (clip) c.clipPath(clip, ClipOp.Intersect, true);
  if (m.rect) c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3]), m.rect[4], m.rect[4]), paint);
  else if (m.circ) c.drawCircle(m.circ[0], m.circ[1], m.circ[2], paint);
  else if (m.path) { const p = Skia.Path.MakeFromSVGString(m.path); if (p) c.drawPath(p, paint); }
  c.restore();
}

export function SoapBubble({ onPop, onMerge, reducedMotion, slowMotion = false, style }: SoapBubbleProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, Math.min(1, available / BB_W));
  const sim = useRef(createBb());
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const [slow, setSlow] = useState(false);
  const latest = useRef({ reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, onPop, onMerge });
  latest.current = { reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, onPop, onMerge };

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
      stepBb(s, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduce);
      for (const e of takeEvents(s)) { if (e === 'pop') latest.current.onPop?.(); else if (e === 'merge') latest.current.onMerge?.(); }
      const scene = bbScene(s);
      const clips = scene.clips.map(d => Skia.Path.MakeFromSVGString(d));
      const recorder = Skia.PictureRecorder();
      const c = recorder.beginRecording({ x: 0, y: 0, width: BB_W, height: BB_H });
      for (const m of scene.marks) drawMark(c, m, clips);
      setPicture(recorder.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  const pan = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin(e => { bbTouch(sim.current, e.x / scale, e.y / scale); })
    .onUpdate(e => { bbMove(sim.current, e.x / scale, e.y / scale); })
    .onFinalize(() => { bbRelease(sim.current); });

  return <GestureHandlerRootView onLayout={e => setAvailable(e.nativeEvent.layout.width)} style={[styles.root, style]}>
    <GestureDetector gesture={pan}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel="Soap bubbles. Press and hold to blow a bubble, release to let it drift, tap a bubble to pop it."
        accessibilityActions={[{ name: 'activate', label: 'Blow a bubble' }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'activate') bbBlowOne(sim.current); }}
        style={[styles.panel, { width: BB_W * scale, height: BB_H * scale }]}>
        <Canvas style={{ width: BB_W * scale, height: BB_H * scale }}><Group transform={[{ scale }]}>{picture ? <Picture picture={picture} /> : null}</Group></Canvas>
      </View>
    </GestureDetector>
    <View style={styles.controls}>
      <Pressable accessibilityRole="button" onPress={() => bbBlowOne(sim.current)} style={styles.button}><Text style={styles.label}>Blow a bubble</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => bbPopAll(sim.current, latest.current.reduce)} style={styles.button}><Text style={styles.label}>Pop all</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={slowMotion} accessibilityState={{ selected: slowMotion || slow, disabled: slowMotion }} onPress={() => setSlow(v => !v)} style={[styles.button, (slowMotion || slow) && styles.active]}><Text style={styles.label}>Slow motion</Text></Pressable>
    </View>
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', width: '100%' },
  panel: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#152c39' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#bfd3da' },
  active: { backgroundColor: '#dcecf1' },
  label: { fontSize: 12, color: '#1f566a' },
});
