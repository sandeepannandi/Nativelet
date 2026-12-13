import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  AL_H,
  AL_PLATE_MAX_Y,
  AL_PLATE_MIN_Y,
  AL_W,
  alCreate,
  alCycleFrequency,
  alReset,
  alScene,
  alSetPlate,
  alStep,
  type AlMark,
  type AlSim,
} from './levitationMath';

export type AcousticLevitationProps = {
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the simulation. */
  paused?: boolean;
  /** Show the Frequency and Reset buttons. Default true. */
  showControls?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function paintFor(fill: AlMark['fill'], alpha?: number) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (fill && typeof fill === 'object') {
    const colors = fill.stops.map((s) => Skia.Color(s[1]));
    const pos = fill.stops.map((s) => s[0]);
    paint.setShader(
      fill.radial
        ? Skia.Shader.MakeRadialGradient({ x: fill.x0, y: fill.y0 }, fill.radius ?? 1, colors, pos, TileMode.Clamp)
        : Skia.Shader.MakeLinearGradient({ x: fill.x0, y: fill.y0 }, { x: fill.x1 ?? fill.x0, y: fill.y1 ?? fill.y0 }, colors, pos, TileMode.Clamp),
    );
  } else paint.setColor(Skia.Color(fill ?? '#000000'));
  if (alpha != null) paint.setAlphaf(alpha);
  return paint;
}

function drawMark(c: Rec, m: AlMark) {
  if (m.k === 'line') {
    const paint = paintFor(m.color, m.alpha);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.w);
    paint.setStrokeCap(StrokeCap.Round);
    c.drawLine(m.a.x, m.a.y, m.b.x, m.b.y, paint);
    return;
  }
  if (m.k === 'rect') {
    const paint = paintFor(m.fill, m.alpha);
    if (m.stroke) {
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeWidth(m.sw ?? 1);
    }
    c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r, m.r), paint);
    return;
  }
  if (m.k === 'circ') {
    const paint = paintFor(m.fill, m.alpha);
    if (m.stroke) {
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeWidth(m.sw ?? 1);
    }
    c.drawCircle(m.x, m.y, m.r, paint);
    return;
  }
  const path = Skia.Path.MakeFromSVGString(m.d);
  if (!path) return;
  path.setFillType(FillType.Winding);
  if (m.fill) c.drawPath(path, paintFor(m.fill, m.alpha));
  if (m.stroke) {
    const paint = paintFor(m.stroke, m.alpha);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.sw ?? 1);
    c.drawPath(path, paint);
  }
}

export function AcousticLevitation({ size, paused = false, showControls = true, reducedMotion, style }: AcousticLevitationProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / AL_W) : Math.min(1, available / AL_W));
  const sim = useRef<AlSim>(alCreate());
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [freq, setFreq] = useState(sim.current.f);
  const [systemReduce, setSystemReduce] = useState(false);
  const live = useRef({ paused, reduce: false });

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

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce) };

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      if (!live.current.paused) alStep(sim.current, dt * (live.current.reduce ? 0.5 : 1));
      const scene = alScene(sim.current);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, AL_W, AL_H));
      for (const m of scene.marks) drawMark(c, m);
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const grab = useRef(0);
  const pan = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      grab.current = sim.current.plateY - e.y / scale;
    })
    .onUpdate((e) => {
      const next = Math.max(AL_PLATE_MIN_Y, Math.min(AL_PLATE_MAX_Y, e.y / scale + grab.current));
      alSetPlate(sim.current, next);
      sim.current.plateY = next;
    });

  const cycle = () => {
    alCycleFrequency(sim.current);
    setFreq(sim.current.f);
  };
  const reset = () => {
    alReset(sim.current);
    setFreq(sim.current.f);
  };

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={pan}>
          <View accessible accessibilityRole="image" accessibilityLabel="An ultrasonic levitator. A brass transducer faces a polished reflector across a gap of air, and six small beads hang in rows between them, held at the pressure nodes of the standing wave. Drag up or down to move the reflector and retune the cavity.">
            <Canvas style={{ width: AL_W * scale, height: AL_H * scale, borderRadius: 18 * scale }}>
              {picture ? <Picture picture={picture} /> : <Group />}
            </Canvas>
          </View>
        </GestureDetector>
        {showControls ? (
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" onPress={cycle} style={styles.button}>
              <Text style={styles.label}>{(freq / 1000).toFixed(1)} kHz</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={reset} style={styles.button}>
              <Text style={styles.label}>Reset</Text>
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
