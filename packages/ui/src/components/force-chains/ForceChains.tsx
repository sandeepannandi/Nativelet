import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkImage, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  FC_DEFAULTS,
  FC_H,
  FC_W,
  createForceChains,
  forceChainsMove,
  forceChainsPress,
  forceChainsRelease,
  forceChainsScene,
  forceChainsSetPolarizer,
  forceChainsTouch,
  stepForceChains,
  type FcMark,
  type FcOptions,
} from './forceChainsMath';

export type { FcOptions, FcPolarizer } from './forceChainsMath';
export { FC_DEFAULTS, FC_PRESETS } from './forceChainsMath';

export type ForceChainsProps = {
  /** Stress-optic sensitivity and polariscope mode. Any subset, changeable while it runs. */
  options?: Partial<FcOptions>;
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the simulation. */
  paused?: boolean;
  /** Show the Press and Polarizer buttons. Default true. */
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

function drawMark(c: Rec, m: FcMark) {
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

function fieldImage(raster: { w: number; h: number; data: Uint8ClampedArray }): SkImage | null {
  try {
    const bytes = Skia.Data.fromBytes(new Uint8Array(raster.data));
    return Skia.Image.MakeImage(
      { width: raster.w, height: raster.h, colorType: Skia.ColorType.RGBA_8888, alphaType: Skia.AlphaType.Unpremul },
      bytes,
      raster.w * 4,
    );
  } catch {
    return null;
  }
}

export function ForceChains({ options, size, paused = false, showControls = true, reducedMotion, style }: ForceChainsProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / FC_W) : Math.min(1, available / FC_W));
  const sim = useRef(createForceChains(7, options));
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [pressed, setPressed] = useState(false);
  const [linear, setLinear] = useState(false);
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

  useEffect(() => {
    if (options) {
      sim.current.options = { ...sim.current.options, ...options };
      sim.current.dirty = true;
      if (options.polarizer) setLinear(options.polarizer === 'linear');
    }
  }, [options]);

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
      const s = sim.current;
      if (!live.current.paused) stepForceChains(s, dt * (live.current.reduce ? 0.5 : 1), live.current.reduce);
      const busy = s.grab >= 0 || s.jawHeld || Math.abs(s.jawTarget - s.jaw) > 0.5;
      const scene = forceChainsScene(s, busy ? 0.5 : 0.9);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, FC_W, FC_H));
      for (const m of scene.marks) if (!m.over) drawMark(c, m);
      const img = fieldImage(scene.raster);
      if (img) {
        const paint = Skia.Paint();
        paint.setBlendMode(Skia.BlendMode.Plus);
        c.drawImageRect(
          img,
          Skia.XYWHRect(0, 0, scene.raster.w, scene.raster.h),
          Skia.XYWHRect(0, 0, FC_W, FC_H),
          paint,
        );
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
    .onBegin((e) => forceChainsTouch(sim.current, e.x / scale, e.y / scale))
    .onUpdate((e) => forceChainsMove(sim.current, e.x / scale, e.y / scale))
    .onFinalize(() => forceChainsRelease(sim.current));

  const togglePress = () => {
    const next = !pressed;
    setPressed(next);
    forceChainsPress(sim.current, next);
  };
  const togglePolarizer = () => {
    const next = !linear;
    setLinear(next);
    forceChainsSetPolarizer(sim.current, next ? 'linear' : 'circular');
  };

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={pan}>
          <View accessible accessibilityRole="image" accessibilityLabel="A pile of clear plastic discs squeezed between a press and a fixed wall, seen through a polariscope. Rainbow fringes trace the force chains carrying the load. Drag a disc or the press.">
            <Canvas style={{ width: FC_W * scale, height: FC_H * scale, borderRadius: 18 * scale }}>
              {picture ? <Picture picture={picture} /> : <Group />}
            </Canvas>
          </View>
        </GestureDetector>
        {showControls ? (
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: pressed }} onPress={togglePress} style={styles.button}>
              <Text style={styles.label}>{pressed ? 'Release' : 'Press'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: linear }} onPress={togglePolarizer} style={styles.button}>
              <Text style={styles.label}>{linear ? 'Linear polarizer' : 'Circular polarizer'}</Text>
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
