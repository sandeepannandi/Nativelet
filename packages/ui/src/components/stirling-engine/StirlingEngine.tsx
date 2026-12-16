import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPath, type SkPicture, type SkShader } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  ST_H,
  ST_MUG,
  ST_W,
  ST_WHEEL,
  stCreate,
  stDrag,
  stDragControl,
  stFlick,
  stGrab,
  stGrabControl,
  stRelease,
  stReleaseControl,
  stScene,
  stSetMug,
  stStep,
  type StGrad,
  type StMark,
} from './stirlingMath';

export type { StSim } from './stirlingMath';
export { ST_AMBIENT, ST_STOP } from './stirlingMath';

export type StirlingEngineProps = {
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the engine where it is. */
  paused?: boolean;
  /** Start with the flywheel already turning at this speed, in radians per second. */
  defaultSpeed?: number;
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
const shaders = new WeakMap<StGrad, SkShader>();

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

function makeShader(grad: StGrad) {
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

function drawMark(c: Rec, m: StMark) {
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

export function StirlingEngine({ size, paused = false, defaultSpeed = 0, reducedMotion, style }: StirlingEngineProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / ST_W) : Math.min(1, available / ST_W));
  const sim = useRef(stCreate());
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const live = useRef({ paused, reduce: false });
  const dt = useRef(1 / 60);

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
    const s = stCreate();
    if (defaultSpeed) stFlick(s, defaultSpeed);
    else stFlick(s, 11);
    sim.current = s;
  }, [defaultSpeed]);

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce) };

  useEffect(() => {
    const bounds = Skia.XYWHRect(0, 0, ST_W, ST_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const step = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      dt.current = step;
      const s = sim.current;
      if (!live.current.paused) stStep(s, step * (live.current.reduce ? 0.6 : 1));
      const scene = stScene(s);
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
  const control = useRef('');
  const drag = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      // a control first: the burner knob, the brake strap, or the mug
      control.current = stGrabControl(sim.current, x, y);
      holding.current = control.current ? false : stGrab(sim.current, x, y);
    })
    .onUpdate((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      if (control.current) stDragControl(sim.current, x, y);
      else if (holding.current) stDrag(sim.current, x, y, dt.current);
    })
    .onFinalize((e) => {
      const moved = Math.hypot(e.translationX ?? 0, e.translationY ?? 0) / scale;
      const x = e.x / scale;
      const y = e.y / scale;
      if (control.current) stReleaseControl(sim.current);
      else if (holding.current) stRelease(sim.current);
      // A press that never moved is a tap: on the wheel it gives it a spin, on
      // the mug it puts a fresh hot mug under the engine.
      else if (moved < 8) {
        if (y > ST_MUG.y) stSetMug(sim.current, true);
        else if (Math.hypot(x - ST_WHEEL.x, y - ST_WHEEL.y) < ST_WHEEL.r + 20) stFlick(sim.current, 9);
      }
      holding.current = false;
      control.current = '';
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={drag}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel="A Stirling engine on a mug of hot water, with a console of instruments below it. Drag the flywheel to turn it over and let go: flicked fast enough it catches, flicked slowly it dies, and it settles at its own speed. Drag the knob on the console up and down to set the burner, drag the strap over the flywheel to put the brake on, and drag the mug sideways to slide it off the hot plate. The dial reads the crank speed and the thermometer reads the mug."
          >
            <Canvas style={{ width: ST_W * scale, height: ST_H * scale, borderRadius: 18 * scale }}>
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
