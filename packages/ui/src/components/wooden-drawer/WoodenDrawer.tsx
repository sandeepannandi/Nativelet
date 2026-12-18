import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPath, type SkPicture, type SkShader } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  DW_H,
  DW_TRAVEL,
  DW_W,
  dwCreate,
  dwDescribe,
  dwGrab,
  dwPressAt,
  dwRelease,
  dwScene,
  dwSetTarget,
  dwStep,
  type DwGrad,
  type DwMark,
} from './drawerMath';

export type { DwSim } from './drawerMath';
export { DW_TRAVEL, dwOpen } from './drawerMath';

export type WoodenDrawerProps = {
  /** Width of the cabinet in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Stop the clock and leave the drawer where it is. */
  paused?: boolean;
  /** How far the drawer starts out, 0 closed to 1 fully open. */
  open?: number;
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

const paths = new Map<string, SkPath>();
const shaders = new WeakMap<DwGrad, SkShader>();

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

function makeShader(grad: DwGrad) {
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

function drawMark(c: Rec, m: DwMark) {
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
  if (m.k === 'poly') {
    const p = Skia.Path.Make();
    for (let i = 0; i < m.pts.length; i += 2) {
      if (i === 0) p.moveTo(m.pts[i], m.pts[i + 1]);
      else p.lineTo(m.pts[i], m.pts[i + 1]);
    }
    p.close();
    c.drawPath(p, paint);
  } else if (m.k === 'rect') c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r ?? 0, m.r ?? 0), paint);
  else if (m.k === 'circ') c.drawCircle(m.x, m.y, m.r, paint);
  else {
    const p = makePath(m.d);
    if (p) c.drawPath(p, paint);
  }
  if (xf) c.restore();
}

export function WoodenDrawer({ size, paused = false, open, reducedMotion, style }: WoodenDrawerProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / DW_W) : Math.min(1, available / DW_W));
  const sim = useRef(dwCreate());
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
    const s = dwCreate();
    if (open != null) {
      s.x = Math.max(0, Math.min(1, open)) * DW_TRAVEL;
    }
    sim.current = s;
  }, [open]);

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce) };

  useEffect(() => {
    const bounds = Skia.XYWHRect(0, 0, DW_W, DW_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const step = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) dwStep(s, step);
      const scene = dwScene(s);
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
  const grab = useRef({ y: 0, target: 0 });
  const drag = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      grab.current = { y: e.y / scale, target: sim.current.x };
      holding.current = true;
      dwGrab(sim.current);
    })
    .onUpdate((e) => {
      if (!holding.current) return;
      dwSetTarget(sim.current, grab.current.target + (e.y / scale - grab.current.y));
    })
    .onFinalize((e) => {
      const moved = Math.hypot((e.translationX ?? 0) / scale, (e.translationY ?? 0) / scale);
      if (holding.current) dwRelease(sim.current);
      if (moved < 6) dwPressAt(sim.current, e.x / scale, e.y / scale);
      holding.current = false;
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={drag}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel="An oak cabinet with a single drawer, standing on a floor. Drag the drawer down and it comes out: it has weight, the runners stop it with a knock at the end of its travel, and pushing it back lets the catch seat it. Inside, on the drawer floor, are its fittings: a turned knob with three notches, a brass latch and a lever on a brass runner."
          >
            <Canvas style={{ width: DW_W * scale, height: DW_H * scale, borderRadius: 18 * scale }}>
              {picture ? <Picture picture={picture} /> : null}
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
