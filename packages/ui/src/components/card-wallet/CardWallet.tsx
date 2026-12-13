import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { BlurStyle, Canvas, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPath, type SkPicture, type SkShader } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  CW_H,
  CW_W,
  cwCreate,
  cwDrag,
  cwGrab,
  cwRelease,
  cwScene,
  cwStep,
  cwToggle,
  type CwGrad,
  type CwMark,
} from './walletMath';

export type { CwCard, CwFace, CwSim } from './walletMath';
export { CW_FACES, CW_LABELS } from './walletMath';

export type CardWalletProps = {
  /** Number of cards in the wallet, 2 to 5. Default 5. */
  count?: number;
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the springs. */
  paused?: boolean;
  /** Open the wallet on mount. */
  defaultOpen?: boolean;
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

// Static material paths are shared by all frames. The current foil shader is
// generated from the turn angle and can be collected after its picture retires.
const paths = new Map<string, SkPath>();
const shaders = new WeakMap<CwGrad, SkShader>();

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

function makeShader(grad: CwGrad) {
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

function drawMark(c: Rec, m: CwMark) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (typeof m.fill === 'object') paint.setShader(makeShader(m.fill));
  else paint.setColor(skColor(m.fill ?? m.stroke ?? '#000000'));
  if (m.blur) paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, m.blur, true));
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  if (m.stroke) {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.sw ?? 1);
    paint.setStrokeCap(StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);
  } else paint.setStyle(PaintStyle.Fill);

  const xf = m.xf;
  if (xf) {
    c.save();
    c.translate(xf.ox, xf.oy);
    if (xf.rot) c.rotate((xf.rot * 180) / Math.PI, 0, 0);
    if (xf.sx != null && xf.sx !== 1) c.scale(xf.sx, 1);
  }
  if (m.k === 'rect') c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r, m.r), paint);
  else if (m.k === 'circ') c.drawCircle(m.x, m.y, m.r, paint);
  else {
    const p = makePath(m.d);
    if (p) c.drawPath(p, paint);
  }
  if (xf) c.restore();
}

export function CardWallet({ count = 5, size, paused = false, defaultOpen = false, reducedMotion, style }: CardWalletProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / CW_W) : Math.min(1, available / CW_W));
  const sim = useRef(cwCreate(count));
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
    sim.current = cwCreate(count);
    if (defaultOpen) cwToggle(sim.current);
  }, [count, defaultOpen]);

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce) };

  useEffect(() => {
    // Cache the fixed leather strokes in a picture; only the cards move.
    const bounds = Skia.XYWHRect(0, 0, CW_W, CW_H);
    const leatherRec = Skia.PictureRecorder();
    const leatherCanvas = leatherRec.beginRecording(bounds);
    const initial = cwScene(sim.current);
    for (let i = initial.artFrom; i < initial.marks.length; i++) drawMark(leatherCanvas, initial.marks[i]);
    const leather = leatherRec.finishRecordingAsPicture();
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) cwStep(s, dt * (live.current.reduce ? 0.6 : 1));
      const scene = cwScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(bounds);
      for (let i = 0; i < scene.artFrom; i++) drawMark(c, scene.marks[i]);
      c.drawPicture(leather);
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const grabbed = useRef(-1);
  const drag = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      grabbed.current = cwGrab(sim.current, e.x / scale, e.y / scale);
    })
    .onUpdate((e) => {
      if (grabbed.current >= 0) cwDrag(sim.current, e.x / scale, e.y / scale);
    })
    .onFinalize((e) => {
      const moved = Math.hypot(e.translationX ?? 0, e.translationY ?? 0) / scale;
      if (grabbed.current >= 0) cwRelease(sim.current);
      // A press that never moved is a tap, on a card or on the leather: it opens or closes the wallet.
      if (moved < 8) cwToggle(sim.current);
      grabbed.current = -1;
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={drag}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel="A tan leather card wallet holding five embossed cards. Tap the wallet to fan the cards out, then drag a card away from the fan and it lifts and turns to show its striped back."
          >
            <Canvas style={{ width: CW_W * scale, height: CW_H * scale, borderRadius: 18 * scale }}>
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
