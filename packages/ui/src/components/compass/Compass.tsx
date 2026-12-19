import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPath, type SkPicture, type SkShader } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  CS_C,
  CS_H,
  CS_R_GRIP_IN,
  CS_R_OUT,
  CS_W,
  csCreate,
  csDescribe,
  csDragBezel,
  csGrabBezel,
  csGrabCase,
  csRelease,
  csStep,
  csScene,
  csTap,
  csTilt,
  csTurn,
  type CsGrad,
  type CsMark,
} from './compassMath';

export type { CsSim } from './compassMath';
export { CS_DETENT, csBearing, csDipError, csReading, csTiltMag } from './compassMath';

export type CompassProps = {
  /** Width of the instrument in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Stop the clock and leave the card where it is. */
  paused?: boolean;
  /** Heading in degrees from a magnetometer, if the app has one. The card turns to it instead of to north. */
  heading?: number | null;
  /** Tilt in radians from the device's motion sensor, if the app has one. `{ x }` is heeled right, `{ y }` toward the user. */
  tilt?: { x: number; y: number } | null;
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
const shaders = new WeakMap<CsGrad, SkShader>();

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

function makeShader(g: CsGrad) {
  const cached = shaders.get(g);
  if (cached) return cached;
  const colors = g.stops.map((s) => skColor(s[1]));
  const pos = g.stops.map((s) => s[0]);
  const shader = g.radial
    ? Skia.Shader.MakeRadialGradient({ x: g.x0, y: g.y0 }, g.radius ?? 1, colors, pos, TileMode.Clamp)
    : Skia.Shader.MakeLinearGradient({ x: g.x0, y: g.y0 }, { x: g.x1 ?? g.x0, y: g.y1 ?? g.y0 }, colors, pos, TileMode.Clamp);
  if (shader) shaders.set(g, shader);
  return shader;
}

function drawMark(c: Rec, m: CsMark) {
  if (m.k === 'group') {
    c.save();
    c.concat(Skia.Matrix([m.m[0], m.m[2], m.m[4], m.m[1], m.m[3], m.m[5], 0, 0, 1]));
    for (const child of m.marks) drawMark(c, child);
    c.restore();
    return;
  }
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

export function Compass({ size, paused = false, heading = null, tilt = null, reducedMotion, style }: CompassProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / CS_W) : Math.min(1, available / CS_W));
  const sim = useRef(csCreate());
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const live = useRef({ paused, reduce: false, heading, tilt });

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

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce), heading, tilt };

  useEffect(() => {
    const bounds = Skia.XYWHRect(0, 0, CS_W, CS_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const step = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      // A magnetometer, when the app has one, sets the case heading; without
      // it the card still settles to north and the case stays where it is.
      const h = live.current.heading;
      if (h != null && Number.isFinite(h)) {
        const rad = (h * Math.PI) / 180;
        s.heading = Math.atan2(Math.sin(rad), Math.cos(rad));
      }
      const t = live.current.tilt;
      if (t) csTilt(s, t.x, t.y);
      if (!live.current.paused) csStep(s, step);
      const scene = csScene(s);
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

  const holding = useRef({ mode: 'none' as 'none' | 'bezel' | 'case', aPrev: 0, base: 0, acc: 0, moved: 0 });
  const gesture = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      const s = sim.current;
      const dx = e.x / scale - CS_C.x;
      const dy = e.y / scale - CS_C.y;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dx, -dy);
      if (r >= CS_R_GRIP_IN - 6 && r <= CS_R_OUT + 8) {
        holding.current = { mode: 'bezel', aPrev: a, base: s.bezel, acc: 0, moved: 0 };
        csGrabBezel(s);
      } else {
        holding.current = { mode: 'case', aPrev: a, base: s.heading, acc: 0, moved: 0 };
        csGrabCase(s);
      }
    })
    .onUpdate((e) => {
      const s = sim.current;
      const dx = e.x / scale - CS_C.x;
      const dy = e.y / scale - CS_C.y;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dx, -dy);
      const h = holding.current;
      const d = wrapDelta(a - h.aPrev);
      h.aPrev = a;
      h.acc += d;
      h.moved = Math.max(h.moved, Math.hypot(e.translationX ?? 0, e.translationY ?? 0) / scale);
      if (h.mode === 'bezel') csDragBezel(s, h.base + h.acc);
      else csTurn(s, d);
      // The pointer away from the centre is the stand-in for a heel.
      const f = Math.min(1, r / CS_R_GRIP_IN);
      csTilt(s, (dx / (r || 1)) * f * 0.3, (dy / (r || 1)) * f * 0.3);
    })
    .onFinalize(() => {
      const s = sim.current;
      csRelease(s);
      if (holding.current.moved < 6) csTap(s);
      holding.current = { mode: 'none', aPrev: 0, base: 0, acc: 0, moved: 0 };
      // Let go and the instrument comes back level, so the card settles true.
      csTilt(s, 0, 0);
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={gesture}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel="A hand-bearing compass: a black lacquered brass body with a knurled bezel, a graduated ring, and under the glass a printed card floating in fluid. Drag the bezel to set its marker on a bearing; it clicks round in two-degree steps. Drag the glass to turn the case: the card stays on north and settles, so the reading under the lubber line is your heading. Holding the pointer away from the centre heels the instrument, the bubble runs to the high side, and the card reads off by the dip error. Tap the glass and the card rings down."
          >
            <Canvas style={{ width: CS_W * scale, height: CS_H * scale, borderRadius: 18 * scale }}>
              {picture ? <Picture picture={picture} /> : null}
            </Canvas>
          </View>
        </GestureDetector>
      </View>
    </GestureHandlerRootView>
  );
}

/** The shortest way round from one angle to another. */
function wrapDelta(a: number) {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
});
