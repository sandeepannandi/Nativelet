import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { BlurStyle, Canvas, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPath, type SkPicture, type SkShader } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  TW_H,
  TW_W,
  tapeCreate,
  tapeDrag,
  tapeGrab,
  tapeDragLock,
  tapeHitLock,
  tapeReleaseLock,
  tapeRelease,
  tapeScene,
  tapeStep,
  tapeToggleLock,
  TW_MAX,
  TW_MM_MAX,
  type TwGrad,
  type TwMark,
} from './tapeMath';

export type { TwSim } from './tapeMath';
export { TW_MM_MAX, TW_MAX } from './tapeMath';

export type TapeMeasureProps = {
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the springs. */
  paused?: boolean;
  /** Start with the blade pulled out to this length in millimetres. */
  defaultMm?: number;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function skColor(v: string) {
  const s = v.trim();
  try {
    return Skia.Color(s);
  } catch {
    const h = s.replace('#', '');
    if (h.length >= 6) {
      const n = parseInt(h.slice(0, 6), 16);
      return Skia.Color(`rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 1)`);
    }
    return Skia.Color('rgba(0, 0, 0, 1)');
  }
}

// Static material paths are shared by all frames. Gradients are rebuilt per
// scene, so they live in a weak map keyed by the gradient object.
const paths = new Map<string, SkPath>();
const shaders = new WeakMap<TwGrad, SkShader>();

function makePath(d: string) {
  const cached = paths.get(d);
  if (cached) return cached;
  const p = Skia.Path.MakeFromSVGString(d);
  if (p) {
    p.setFillType(FillType.EvenOdd);
    paths.set(d, p);
  }
  return p;
}

function makeShader(grad: TwGrad) {
  const cached = shaders.get(grad);
  if (cached) return cached;
  const colors = grad.stops.map((s) => skColor(s[1]));
  const pos = grad.stops.map((s) => s[0]);
  const shader = grad.radial
    ? Skia.Shader.MakeRadialGradient({ x: grad.x0, y: grad.y0 }, grad.radius ?? 1, colors, pos, TileMode.Clamp)
    : Skia.Shader.MakeLinearGradient({ x: grad.x0, y: grad.y0 }, { x: grad.x1 ?? grad.x0, y: grad.y1 ?? grad.y0 }, colors, pos, TileMode.Clamp);
  if (shader) shaders.set(grad, shader);
  return shader;
}

function drawMark(c: Rec, m: TwMark) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (typeof m.fill === 'object') paint.setShader(makeShader(m.fill));
  else paint.setColor(skColor(m.fill ?? m.stroke ?? '#000000'));
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  if (m.stroke) {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.sw ?? 1);
    paint.setStrokeCap('cap' in m && m.cap === 'round' ? StrokeCap.Round : StrokeCap.Butt);
    paint.setStrokeJoin(StrokeJoin.Round);
  } else paint.setStyle(PaintStyle.Fill);

  const xf = m.xf;
  if (xf) {
    const px = xf.px ?? 0;
    const py = xf.py ?? 0;
    c.save();
    c.translate(xf.ox + px, xf.oy + py);
    if (xf.rot) c.rotate((xf.rot * 180) / Math.PI, 0, 0);
    if ((xf.sx != null && xf.sx !== 1) || (xf.sy != null && xf.sy !== 1)) c.scale(xf.sx ?? 1, xf.sy ?? 1);
    c.translate(-px, -py);
  }
  if (m.k === 'rect') c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r, m.r), paint);
  else if (m.k === 'circ') c.drawCircle(m.x, m.y, m.r, paint);
  else {
    const p = makePath(m.d);
    if (p) c.drawPath(p, paint);
  }
  if (xf) c.restore();
}

export function TapeMeasure({ size, paused = false, defaultMm = 0, reducedMotion, style }: TapeMeasureProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / TW_W) : Math.min(1, available / TW_W));
  const sim = useRef(tapeCreate());
  const [picture, setPicture] = useState<SkPicture | null>(null);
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
    const s = tapeCreate();
    s.len = Math.max(0, Math.min(TW_MAX, (defaultMm / TW_MM_MAX) * TW_MAX));
    s.reach = s.len;
    s.locked = s.len > 0;
    sim.current = s;
  }, [defaultMm]);

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce) };

  useEffect(() => {
    const bounds = Skia.XYWHRect(0, 0, TW_W, TW_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) tapeStep(s, dt * (live.current.reduce ? 0.6 : 1));
      const scene = tapeScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(bounds);
      for (const m of scene.marks) drawMark(c, m);
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const holding = useRef(false);
  const onLock = useRef(false);
  const drag = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      onLock.current = tapeHitLock(x, y);
      holding.current = onLock.current ? false : tapeGrab(sim.current, x, y);
    })
    .onUpdate((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      if (onLock.current) tapeDragLock(sim.current, y);
      else if (holding.current) tapeDrag(sim.current, x, y);
    })
    .onFinalize((e) => {
      const moved = Math.hypot(e.translationX ?? 0, e.translationY ?? 0) / scale;
      if (onLock.current) tapeReleaseLock(sim.current);
      else if (holding.current) tapeRelease(sim.current);
      // A press that never moved is a tap: the thumb lock slides over.
      else if (moved < 8) tapeToggleLock(sim.current);
      holding.current = false;
      onLock.current = false;
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={drag}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel="A yellow tape measure. Pull the hook at the end of the blade out and the blade stands up, then leans over as it gets longer. Tap the case to slide the thumb lock, then let go and the blade springs back into the case and stops with a rattle."
          >
            <Canvas style={{ width: TW_W * scale, height: TW_H * scale, borderRadius: 18 * scale }}>
              {picture ? <Picture picture={picture} /> : <Group />}
            </Canvas>
          </View>
        </GestureDetector>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
});
