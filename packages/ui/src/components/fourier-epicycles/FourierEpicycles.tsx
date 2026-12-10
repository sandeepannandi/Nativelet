import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  FE_DEFAULTS,
  FE_H,
  FE_PRESETS,
  FE_W,
  createFourierEpicycles,
  feReplay,
  feReset,
  feScene,
  feSetOptions,
  feSetStroke,
  stepFe,
  type FeMark,
  type FeOptions,
  type Pt,
} from './fourierMath';

export type { FeOptions } from './fourierMath';
export { FE_DEFAULTS, FE_PRESETS } from './fourierMath';

export type FourierEpicyclesProps = {
  /** Harmonic count, loop speed and what the scene draws. Any subset, changeable while it runs. */
  options?: Partial<FeOptions>;
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the machine. */
  paused?: boolean;
  /** Show the Replay, Reset and Detail buttons. Default true. */
  showControls?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function makePath(d: string) {
  const p = Skia.Path.MakeFromSVGString(d);
  if (p) p.setFillType(FillType.EvenOdd);
  return p;
}

function drawMark(c: Rec, m: FeMark) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (m.grad) {
    const colors = m.grad.stops.map((s) => Skia.Color(s[1]));
    const pos = m.grad.stops.map((s) => s[0]);
    paint.setShader(
      m.grad.radial
        ? Skia.Shader.MakeRadialGradient({ x: m.grad.x0, y: m.grad.y0 }, m.grad.radius ?? 1, colors, pos, TileMode.Clamp)
        : Skia.Shader.MakeLinearGradient({ x: m.grad.x0, y: m.grad.y0 }, { x: m.grad.x1 ?? m.grad.x0, y: m.grad.y1 ?? m.grad.y0 }, colors, pos, TileMode.Clamp),
    );
  } else paint.setColor(Skia.Color(m.color ?? '#000000'));
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  if (m.stroke) {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.stroke);
    if (m.cap === 'round') paint.setStrokeCap(StrokeCap.Round);
  } else paint.setStyle(PaintStyle.Fill);
  if (m.rect) c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3]), m.rect[4], m.rect[4]), paint);
  else if (m.circ) c.drawCircle(m.circ[0], m.circ[1], m.circ[2], paint);
  else if (m.path) {
    const p = makePath(m.path);
    if (p) c.drawPath(p, paint);
  }
}

const DETAILS = ['simple', 'trace', 'detail'] as const;
type DetailName = (typeof DETAILS)[number];

export function FourierEpicycles({ options, size, paused = false, showControls = true, reducedMotion, style }: FourierEpicyclesProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / FE_W) : Math.min(1, available / FE_W));
  const sim = useRef(createFourierEpicycles(options));
  const ink = useRef<Pt[]>([]);
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [detail, setDetail] = useState<DetailName>('trace');
  const [systemReduce, setSystemReduce] = useState(false);
  const live = useRef({ paused, reduce: false, drawing: false });

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (alive) setSystemReduce(on);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (options) feSetOptions(sim.current, options);
  }, [options]);

  live.current = { ...live.current, paused, reduce: !!(reducedMotion ?? systemReduce) };

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) stepFe(s, dt * (live.current.reduce ? 0.5 : 1));
      const scene = feScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, FE_W, FE_H));
      for (const m of scene.marks) if (!m.over) drawMark(c, m);
      if (live.current.drawing && ink.current.length > 1) {
        let d = `M ${ink.current[0].x.toFixed(2)} ${ink.current[0].y.toFixed(2)}`;
        for (let i = 1; i < ink.current.length; i += 1) d += ` L ${ink.current[i].x.toFixed(2)} ${ink.current[i].y.toFixed(2)}`;
        drawMark(c, { path: d, stroke: 2, color: '#f6bd63', alpha: 0.85, cap: 'round' });
      }
      for (const m of scene.marks) if (m.over) drawMark(c, m);
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => {
      ink.current = [{ x: e.x / scale, y: e.y / scale }];
      live.current = { ...live.current, drawing: true };
    })
    .onUpdate((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      const last = ink.current[ink.current.length - 1];
      if (!last || Math.hypot(x - last.x, y - last.y) > 2) ink.current.push({ x, y });
    })
    .onFinalize(() => {
      live.current = { ...live.current, drawing: false };
      if (ink.current.length > 3) feSetStroke(sim.current, ink.current);
      ink.current = [];
    });

  const cycleDetail = () => {
    const next = DETAILS[(DETAILS.indexOf(detail) + 1) % DETAILS.length];
    setDetail(next);
    feSetOptions(sim.current, FE_PRESETS[next]);
  };

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={pan}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel="A Fourier epicycle machine. The circles are the harmonics of a drawn path and their tips add up to the path itself. Draw a stroke to replace it."
          >
            <Canvas style={{ width: FE_W * scale, height: FE_H * scale, borderRadius: 18 * scale }}>
              {picture ? <Picture picture={picture} /> : <Group />}
            </Canvas>
          </View>
        </GestureDetector>
        {showControls ? (
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" onPress={() => feReplay(sim.current)} style={styles.button}>
              <Text style={styles.label}>Replay</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => feReset(sim.current)} style={styles.button}>
              <Text style={styles.label}>Reset</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: detail }} onPress={cycleDetail} style={styles.button}>
              <Text style={styles.label}>{detail === 'simple' ? '10 circles' : detail === 'trace' ? '48 circles' : '110 circles'}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: '#3d4a63', borderRadius: 8 },
  label: { color: '#a9b8d6', fontSize: 12 },
});
