import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, ClipOp, Group, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPath, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { LQ_H, LQ_W, createLq, lqBegin, lqDrag, lqFinish, lqRelease, lqScene, lqTouch, stepLq, takeEvents, type LqMark } from './refreshMath';

export type LiquidRefreshProps = {
  /** Called when a pull passes the threshold and is released. Return a promise to hold the refresh until it settles. */
  onRefresh?: () => void | Promise<void>;
  /** Called once when the pull passes the threshold (a good place for a haptic tick). */
  onThreshold?: () => void;
  /** Minimum time the drop stays out, in ms. */
  minHold?: number;
  /** How long the demo refresh lasts when no onRefresh is given, in ms. */
  refreshDuration?: number;
  reducedMotion?: boolean;
  slowMotion?: boolean;
  style?: ViewStyle;
};

function drawMark(c: ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>, m: LqMark, blob: SkPath | null) {
  if (m.clip && !blob) return;
  const paint = Skia.Paint(); paint.setAntiAlias(true);
  if (m.grad) {
    const colors = m.grad.stops.map(s => Skia.Color(s[1])), pos = m.grad.stops.map(s => s[0]);
    paint.setShader(m.grad.radial
      ? Skia.Shader.MakeRadialGradient({ x: m.grad.x0, y: m.grad.y0 }, m.grad.radius ?? 1, colors, pos, TileMode.Clamp)
      : Skia.Shader.MakeLinearGradient({ x: m.grad.x0, y: m.grad.y0 }, { x: m.grad.x1, y: m.grad.y1 }, colors, pos, TileMode.Clamp));
  } else paint.setColor(Skia.Color(m.color ?? '#000000'));
  if (m.stroke) { paint.setStyle(PaintStyle.Stroke); paint.setStrokeWidth(m.stroke); paint.setStrokeJoin(StrokeJoin.Round); if (m.cap) paint.setStrokeCap(StrokeCap.Round); }
  else paint.setStyle(PaintStyle.Fill);
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  c.save();
  if (m.clip && blob) {
    c.clipPath(blob, ClipOp.Intersect, true);
    if (m.clipTo) { const lens = Skia.Path.MakeFromSVGString(m.clipTo); if (lens) c.clipPath(lens, ClipOp.Intersect, true); }
  }
  if (m.xf) { c.translate(m.xf[2], m.xf[3]); c.scale(m.xf[0], m.xf[1]); }
  if (m.rect) c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3]), m.rect[4], m.rect[4]), paint);
  else if (m.circ) c.drawCircle(m.circ[0], m.circ[1], m.circ[2], paint);
  else if (m.path) { const p = Skia.Path.MakeFromSVGString(m.path); if (p) c.drawPath(p, paint); }
  c.restore();
}

export function LiquidRefresh({ onRefresh, onThreshold, minHold = 900, refreshDuration = 1900, reducedMotion, slowMotion = false, style }: LiquidRefreshProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, Math.min(1, available / LQ_W));
  const sim = useRef(createLq());
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const [slow, setSlow] = useState(false);
  const latest = useRef({ reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, onRefresh, onThreshold, minHold, refreshDuration });
  latest.current = { reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, onRefresh, onThreshold, minHold, refreshDuration };
  const dirty = useRef(true);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (mounted) setSystemReduce(v); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduce);
    return () => { mounted = false; sub.remove(); };
  }, []);

  useEffect(() => {
    let alive = true, raf = 0, last = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const startWork = () => {
      const { onRefresh: work, minHold: hold, refreshDuration: dur } = latest.current;
      const started = Date.now();
      const done = () => { const wait = Math.max(0, hold - (Date.now() - started)); timers.push(setTimeout(() => { if (alive) lqFinish(sim.current); }, wait)); };
      if (work) { try { Promise.resolve(work()).then(done, done); } catch { done(); } }
      else timers.push(setTimeout(() => { if (alive) lqFinish(sim.current); }, dur));
    };
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const s = sim.current;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      if (s.phase === 'idle' && !dirty.current) return;
      dirty.current = false;
      stepLq(s, dt * (latest.current.slow ? 0.22 : 1), latest.current.reduce);
      for (const e of takeEvents(s)) { if (e === 'refresh') startWork(); else if (e === 'armed') latest.current.onThreshold?.(); }
      const scene = lqScene(s);
      const blob = scene.blob ? Skia.Path.MakeFromSVGString(scene.blob) : null;
      const recorder = Skia.PictureRecorder();
      const c = recorder.beginRecording({ x: 0, y: 0, width: LQ_W, height: LQ_H });
      for (const m of scene.marks) drawMark(c, m, blob);
      setPicture(recorder.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
  }, []);

  const pan = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin(e => { lqTouch(sim.current, e.x / scale); dirty.current = true; })
    .onUpdate(e => { lqDrag(sim.current, e.translationX / scale, e.translationY / scale); dirty.current = true; })
    .onFinalize(() => { lqRelease(sim.current); dirty.current = true; });
  const refreshNow = () => { lqBegin(sim.current); dirty.current = true; };

  return <GestureHandlerRootView onLayout={e => setAvailable(e.nativeEvent.layout.width)} style={[styles.root, style]}>
    <GestureDetector gesture={pan}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel="Liquid pull to refresh. Pull the list down to draw a drop of water out of the top edge, then release to refresh."
        accessibilityActions={[{ name: 'activate', label: 'Refresh the list' }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'activate') refreshNow(); }}
        style={[styles.panel, { width: LQ_W * scale, height: LQ_H * scale }]}>
        <Canvas style={{ width: LQ_W * scale, height: LQ_H * scale }}><Group transform={[{ scale }]}>{picture ? <Picture picture={picture} /> : null}</Group></Canvas>
      </View>
    </GestureDetector>
    <View style={styles.controls}>
      <Pressable accessibilityRole="button" onPress={refreshNow} style={styles.button}><Text style={styles.label}>Refresh</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={slowMotion} accessibilityState={{ selected: slowMotion || slow, disabled: slowMotion }} onPress={() => setSlow(v => !v)} style={[styles.button, (slowMotion || slow) && styles.active]}><Text style={styles.label}>Slow motion</Text></Pressable>
    </View>
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', width: '100%' },
  panel: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#eef1f3' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#bfd3da' },
  active: { backgroundColor: '#dcecf1' },
  label: { fontSize: 12, color: '#1f566a' },
});
