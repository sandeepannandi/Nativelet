import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPath, type SkPicture, type SkShader } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  SS_H,
  SS_W,
  ssCreate,
  ssNewSheet,
  ssReleaseFinger,
  ssScene,
  ssSetFinger,
  ssSetPaper,
  ssStep,
  type SsGrad,
  type SsMark,
} from './seismoMath';

export type { SsSim } from './seismoMath';
export { SS_WN, SS_ZETA, ssPaperSpeed, ssPenTravel } from './seismoMath';

export type SeismographProps = {
  /** Width of the instrument in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Stop the clock and leave the trace where it is. */
  paused?: boolean;
  /** Paper speed on load: 0 slow, 1 medium, 2 fast. */
  paperSpeed?: number;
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
const shaders = new WeakMap<SsGrad, SkShader>();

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

function makeShader(grad: SsGrad) {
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

function drawMark(c: Rec, m: SsMark) {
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
    c.drawPath(p, paint);
  } else if (m.k === 'rect') c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r, m.r), paint);
  else if (m.k === 'circ') c.drawCircle(m.x, m.y, m.r, paint);
  else {
    const p = makePath(m.d);
    if (p) c.drawPath(p, paint);
  }
  if (xf) c.restore();
}

const KNOB = { x: 274, y: 338, r: 16 };
const LEVER = { x: 44, y: 338, r: 15 };

export function Seismograph({ size, paused = false, paperSpeed = 1, reducedMotion, style }: SeismographProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / SS_W) : Math.min(1, available / SS_W));
  const sim = useRef(ssCreate());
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
    const s = ssCreate();
    ssSetPaper(s, paperSpeed);
    sim.current = s;
  }, [paperSpeed]);

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce) };

  useEffect(() => {
    const bounds = Skia.XYWHRect(0, 0, SS_W, SS_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const step = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) ssStep(s, step);
      const scene = ssScene(s);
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
  const grab = useRef({ x: 0, y: 0 });
  const drag = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      grab.current = { x, y };
      if (Math.hypot(x - KNOB.x, y - KNOB.y) < KNOB.r) control.current = 'paper';
      else if (Math.hypot(x - LEVER.x, y - LEVER.y) < LEVER.r) control.current = 'sheet';
      else {
        control.current = '';
        holding.current = true;
        ssSetFinger(sim.current, 0, 0);
      }
    })
    .onUpdate((e) => {
      if (!holding.current) return;
      const x = e.x / scale;
      const y = e.y / scale;
      ssSetFinger(sim.current, x - grab.current.x, (y - grab.current.y) * 0.35);
    })
    .onFinalize((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      const moved = Math.hypot((e.translationX ?? 0) / scale, (e.translationY ?? 0) / scale);
      if (control.current === 'paper') {
        ssSetPaper(sim.current, (sim.current.paperIdx + 1) % 3);
      } else if (control.current === 'sheet') {
        ssNewSheet(sim.current);
      } else if (holding.current) {
        ssReleaseFinger(sim.current);
        if (moved < 6 && y > 114 && y < 218 && x > 182 && x < 294) ssNewSheet(sim.current);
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
            accessibilityLabel="A dark cast-iron drum seismograph on a black steel base. Drag the plinth to shake the ground: the heavy mass hangs back while the frame moves under it, and a needle on the mass scratches the motion as a fine pale line through the soot on a smoked-paper drum that turns at a fixed paper speed. Shake it slowly and the pen barely moves, shake it at its own 0.7 Hz and the trace climbs until it pins at the paper edge, shake it quickly and the pen copies your hand. The brass knob on the plinth sets the paper speed, the lever starts a fresh sheet, and a tap on the paper does the same."
          >
            <Canvas style={{ width: SS_W * scale, height: SS_H * scale, borderRadius: 18 * scale }}>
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
