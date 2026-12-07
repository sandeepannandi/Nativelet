import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, ClipOp, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPath, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SR_H, SR_W, createStorm, stormMove, stormRelease, stormRestrike, stormScene, stormSetOptions, stormTouch, stepStorm, takeStormEvents, type SrMark, type StormOptions } from './stormMath';

export type { StormOptions } from './stormMath';
export { STORM_DEFAULTS, STORM_PRESETS } from './stormMath';

export type StormRodProps = {
  /** Control the storm: arc colour, branching exponent eta, growth speed, wand visibility. Any subset, changeable while it runs. */
  options?: Partial<StormOptions>;
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the simulation. */
  paused?: boolean;
  /** Show the Restrike and Slow motion buttons. Default true. */
  showControls?: boolean;
  /** Called when the arc strikes a ground rod. */
  onStrike?: () => void;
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

function drawMark(c: Rec, m: SrMark, clips: (SkPath | null)[]) {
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

export function StormRod({ onStrike, reducedMotion, slowMotion = false, style, options, size, paused = false, showControls = true }: StormRodProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / SR_W) : Math.min(1, available / SR_W));
  const sim = useRef(createStorm(11, options));
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const [slow, setSlow] = useState(false);
  const latest = useRef({ reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused, onStrike });
  latest.current = { reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused, onStrike };

  const optionsKey = JSON.stringify(options ?? {});
  useEffect(() => { stormSetOptions(sim.current, options ?? {}); }, [optionsKey]);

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
      if (!latest.current.paused) stepStorm(s, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduce);
      for (const e of takeStormEvents(s)) { if (e === 'strike') latest.current.onStrike?.(); }
      const scene = stormScene(s);
      const clips = scene.clips.map(makePath);
      const recorder = Skia.PictureRecorder();
      const c = recorder.beginRecording({ x: 0, y: 0, width: SR_W, height: SR_H });
      for (const m of scene.marks) drawMark(c, m, clips);
      setPicture(recorder.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  const pan = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin(e => { stormTouch(sim.current, e.x / scale, e.y / scale); })
    .onUpdate(e => { stormMove(sim.current, e.x / scale, e.y / scale); })
    .onFinalize(() => { stormRelease(sim.current); });

  return <GestureHandlerRootView onLayout={e => setAvailable(e.nativeEvent.layout.width)} style={[styles.root, style]}>
    <GestureDetector gesture={pan}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel="A charged wand over three brass ground rods. Drag the wand and fractal lightning forks from its tip until it strikes a rod."
        accessibilityActions={[{ name: 'activate', label: 'Restrike the lightning' }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'activate') stormRestrike(sim.current); }}
        style={[styles.panel, { width: SR_W * scale, height: SR_H * scale }]}>
        <Canvas style={{ width: SR_W * scale, height: SR_H * scale }}><Group transform={[{ scale }]}>{picture ? <Picture picture={picture} /> : null}</Group></Canvas>
      </View>
    </GestureDetector>
    {showControls ? <View style={styles.controls}>
      <Pressable accessibilityRole="button" onPress={() => stormRestrike(sim.current)} style={styles.button}><Text style={styles.label}>Restrike</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={slowMotion} accessibilityState={{ selected: slowMotion || slow, disabled: slowMotion }} onPress={() => setSlow(v => !v)} style={[styles.button, (slowMotion || slow) && styles.active]}><Text style={styles.label}>Slow motion</Text></Pressable>
    </View> : null}
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', width: '100%' },
  panel: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#0d1020' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#4a5180' },
  active: { backgroundColor: '#232a4d' },
  label: { fontSize: 12, color: '#aab3e8' },
});
