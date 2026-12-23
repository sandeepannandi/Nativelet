import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  CP_H,
  CP_RANGE,
  CP_SCALE,
  CP_W,
  cpCreate,
  cpDragSlider,
  cpDragWheel,
  cpGrabSlider,
  cpGrabWheel,
  cpRelease,
  cpScene,
  cpStep,
  cpToggleLock,
  cpZero,
  type CpGrad,
  type CpMark,
} from './caliperMath';

export type { CpSim } from './caliperMath';
export { CP_RANGE, CP_RES, cpCoincide, cpQuantise, cpReading } from './caliperMath';

export type CaliperProps = {
  /** Width of the instrument in points. It keeps its proportions. Default: fills the available width, up to 400. */
  size?: number;
  /** Stop the clock. The slide holds where it is. */
  paused?: boolean;
  /** Opening in millimetres, if the app owns the value. */
  value?: number | null;
  /** The instrument's zero error in millimetres: what it reads with the jaws shut. Default 0.04. */
  zeroError?: number;
  /** Called with the opening in millimetres while the slide moves. */
  onChange?: (open: number) => void;
  /** Called when the lock screw is tapped. */
  onLockChange?: (locked: boolean) => void;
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

const paths = new Map<string, ReturnType<typeof Skia.Path.Make> | null>();
const shaders = new Map<CpGrad, ReturnType<typeof Skia.Shader.MakeRadialGradient> | null>();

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

function makeShader(g: CpGrad) {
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

function drawMark(c: Rec, m: CpMark) {
  if (m.k === 'group') {
    c.save();
    c.concat(Skia.Matrix([m.m[0], m.m[2], m.m[4], m.m[1], m.m[3], m.m[5], 0, 0, 1]));
    for (const child of m.marks) drawMark(c, child);
    c.restore();
    return;
  }
  if (m.k === 'clip') {
    c.save();
    c.clipRect(Skia.XYWHRect(m.x, m.y, m.w, m.h));
    for (const child of m.marks) drawMark(c, child);
    c.restore();
    return;
  }
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (typeof m.fill === 'object') {
    const sh = makeShader(m.fill);
    if (sh) paint.setShader(sh);
  } else paint.setColor(skColor(m.fill ?? m.stroke ?? '#000000'));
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

/** Where the controls sit, in scene units, for a given opening. */
const at = (open: number) => {
  const px = 42 + open * CP_SCALE;
  return { px, wheel: { x: px + 36, y: 158 }, lock: { x: px + 36, y: 74 }, zero: { x: px + 127, y: 143 } };
};

export function Caliper({ size, paused = false, value = null, zeroError = 0.04, onChange, onLockChange, reducedMotion, style }: CaliperProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / CP_W) : Math.min(1, available / CP_W));
  const sim = useRef(cpCreate(zeroError));
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const live = useRef({ paused, value, onChange, onLockChange });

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

  live.current = { paused, value, onChange, onLockChange };

  useEffect(() => {
    sim.current.zeroErr = zeroError;
  }, [zeroError]);

  useEffect(() => {
    const bounds = Skia.XYWHRect(0, 0, CP_W, CP_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    let reported = -1;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const step = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      const v = live.current.value;
      if (v != null && Number.isFinite(v)) {
        s.open = Math.max(0, Math.min(CP_RANGE, v));
        s.vel = 0;
      }
      if (!live.current.paused) cpStep(s, step);
      if (s.open !== reported) {
        reported = s.open;
        live.current.onChange?.(s.open);
      }
      const scene = cpScene(s);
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

  const holding = useRef({ mode: 'none' as 'none' | 'slider' | 'wheel' | 'lock' | 'zero', x0: 0, open0: 0, moved: 0, lastX: 0, lastT: 0, vpx: 0 });
  const gesture = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      const s = sim.current;
      const x = e.x / scale;
      const y = e.y / scale;
      const p = at(s.open);
      const near = (a: { x: number; y: number }, r: number) => Math.hypot(x - a.x, y - a.y) < r;
      if (near(p.lock, 13)) holding.current = { mode: 'lock', x0: x, open0: s.open, moved: 0, lastX: x, lastT: Date.now(), vpx: 0 };
      else if (near(p.zero, 10)) holding.current = { mode: 'zero', x0: x, open0: s.open, moved: 0, lastX: x, lastT: Date.now(), vpx: 0 };
      else if (near(p.wheel, 16)) {
        holding.current = { mode: 'wheel', x0: x, open0: s.open, moved: 0, lastX: x, lastT: Date.now(), vpx: 0 };
        cpGrabWheel(s);
      } else {
        holding.current = { mode: 'slider', x0: x, open0: s.open, moved: 0, lastX: x, lastT: Date.now(), vpx: 0 };
        cpGrabSlider(s);
      }
    })
    .onUpdate((e) => {
      const s = sim.current;
      const h = holding.current;
      const x = e.x / scale;
      const prevX = h.lastX;
      h.moved = Math.max(h.moved, Math.abs(x - h.x0));
      const now = Date.now();
      const dt = Math.max(1, now - h.lastT) / 1000;
      h.vpx = (x - prevX) / dt;
      h.lastX = x;
      h.lastT = now;
      if (h.mode === 'slider') cpDragSlider(s, h.open0 + (x - h.x0) / CP_SCALE);
      else if (h.mode === 'wheel') cpDragWheel(s, (x - prevX) / 12);
    })
    .onFinalize(() => {
      const s = sim.current;
      const h = holding.current;
      const vmm = h.vpx / CP_SCALE;
      if (h.moved < 5) {
        if (h.mode === 'lock') {
          cpToggleLock(s);
          live.current.onLockChange?.(s.locked);
        } else if (h.mode === 'zero') cpZero(s);
      }
      if (h.mode === 'slider') cpRelease(s, vmm);
      else if (h.mode === 'wheel') cpRelease(s, 0);
      holding.current = { mode: 'none', x0: 0, open0: 0, moved: 0, lastX: 0, lastT: 0, vpx: 0 };
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={gesture}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel="A vernier caliper: a stainless beam with a millimetre scale, a slider carrying a fifty-division vernier that reads to two hundredths of a millimetre, a knurled thumb roller on a screw, a lock screw and a mechanical counter. Drag the slider or turn the roller to open and close the jaws; the jaws read the gap. Tap the brass screw on top to lock the slide, and the small slotted screw on the plate to zero the vernier. A tap anywhere else closes nothing."
          >
            <Canvas style={{ width: CP_W * scale, height: CP_H * scale, borderRadius: 16 * scale }}>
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
