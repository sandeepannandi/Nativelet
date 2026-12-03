import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, ClipOp, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPath, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { DS_H, DS_W, createDs, dsMove, dsRelease, dsScene, dsSetOptions, dsSnapTo, dsTouch, stepDs, takeEvents, type DetentName, type DsMark, type SheetOptions } from './sheetMath';

export type { DetentName, SheetOptions } from './sheetMath';
export { SHEET_DEFAULTS, SHEET_PRESETS } from './sheetMath';

export type DetentSheetProps = {
  /** Control the sheet: colours, springiness, dim, rows. Any subset, changeable while it runs. */
  options?: Partial<SheetOptions>;
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the simulation. */
  paused?: boolean;
  /** Show the stop and Slow motion buttons. Default true. */
  showControls?: boolean;
  /** Called when the sheet lands on a stop, with its name. */
  onSnap?: (detent: DetentName) => void;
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

function drawMark(c: Rec, m: DsMark, clips: (SkPath | null)[]) {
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

export function DetentSheet({ onSnap, reducedMotion, slowMotion = false, style, options, size, paused = false, showControls = true }: DetentSheetProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / DS_W) : Math.min(1, available / DS_W));
  const sim = useRef(createDs(0, options));
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const [slow, setSlow] = useState(false);
  const latest = useRef({ reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused, onSnap });
  latest.current = { reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused, onSnap };

  const optionsKey = JSON.stringify(options ?? {});
  useEffect(() => { dsSetOptions(sim.current, options ?? {}); }, [optionsKey]);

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
      if (!latest.current.paused) stepDs(s, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduce);
      for (const e of takeEvents(s)) {
        if (e.startsWith('snap:')) latest.current.onSnap?.(e.slice(5) as DetentName);
      }
      const scene = dsScene(s);
      const clips = scene.clips.map(makePath);
      const recorder = Skia.PictureRecorder();
      const c = recorder.beginRecording({ x: 0, y: 0, width: DS_W, height: DS_H });
      for (const m of scene.marks) drawMark(c, m, clips);
      setPicture(recorder.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  const pan = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin(e => { dsTouch(sim.current, e.x / scale, e.y / scale); })
    .onUpdate(e => { dsMove(sim.current, e.y / scale); })
    .onFinalize(() => { dsRelease(sim.current); });

  const stopButton = (name: DetentName, label: string) => (
    <Pressable key={name} accessibilityRole="button" onPress={() => dsSnapTo(sim.current, name)} style={styles.button}><Text style={styles.label}>{label}</Text></Pressable>
  );

  return <GestureHandlerRootView onLayout={e => setAvailable(e.nativeEvent.layout.width)} style={[styles.root, style]}>
    <GestureDetector gesture={pan}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel="Bottom sheet with three stops: collapsed, half and full. Drag up or down to move it. A hard fling skips the stop in between."
        accessibilityActions={[{ name: 'activate', label: 'Open the sheet to the next stop' }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'activate') { const s = sim.current; dsSnapTo(s, s.target === 2 ? 'half' : s.target === 1 ? 'full' : 'collapsed'); } }}
        style={[styles.panel, { width: DS_W * scale, height: DS_H * scale }]}>
        <Canvas style={{ width: DS_W * scale, height: DS_H * scale }}><Group transform={[{ scale }]}>{picture ? <Picture picture={picture} /> : null}</Group></Canvas>
      </View>
    </GestureDetector>
    {showControls ? <View style={styles.controls}>
      {stopButton('collapsed', 'Collapse')}
      {stopButton('half', 'Half')}
      {stopButton('full', 'Full')}
      <Pressable accessibilityRole="button" disabled={slowMotion} accessibilityState={{ selected: slowMotion || slow, disabled: slowMotion }} onPress={() => setSlow(v => !v)} style={[styles.button, (slowMotion || slow) && styles.active]}><Text style={styles.label}>Slow motion</Text></Pressable>
    </View> : null}
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', width: '100%' },
  panel: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#e8eef4' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#b9c8d4' },
  active: { backgroundColor: '#dde9f2' },
  label: { fontSize: 12, color: '#24506b' },
});
