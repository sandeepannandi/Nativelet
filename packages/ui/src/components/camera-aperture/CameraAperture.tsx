import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Canvas, Picture, Skia, type SkCanvas, type SkFont, type SkPicture } from '@shopify/react-native-skia';
import {
  AP_CX,
  AP_CY,
  AP_H,
  AP_W,
  apCreate,
  apDragEnd,
  apDragMove,
  apDragStart,
  apF,
  apLabel,
  apNudge,
  apReset,
  apScene,
  apSetStop,
  apStep,
  type ApFill,
  type ApMark,
  type ApSim,
} from './apertureMath';

export type { ApSim } from './apertureMath';
export { apF, apLabel } from './apertureMath';

export type CameraApertureProps = {
  /** Width in points. It keeps its proportions. Default 360, clamped to 260..440. */
  size?: number;
  /** Fires as the blades move and on every detent, so the app can play its own
   *  sound and run expo-haptics. The core has no audio or haptics dependency. */
  onFeedback?: (kind: 'slide' | 'click') => void;
  /** Called with the f-number whenever the ring settles on a stop. */
  onStop?: (f: number) => void;
  /** The ring snaps straight to the detent instead of springing to it. */
  reducedMotion?: boolean;
  style?: ViewStyle;
};

const paints = new Map<string, ReturnType<typeof Skia.Paint>>();
function paintFor(key: string, make: () => ReturnType<typeof Skia.Paint>) {
  const hit = paints.get(key);
  if (hit) return hit;
  const p = make();
  paints.set(key, p);
  return p;
}
function fill(colour: string) {
  return paintFor(`f|${colour}`, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(Skia.Color(colour));
    return p;
  });
}
function stroke(colour: string, width: number) {
  return paintFor(`s|${colour}|${width}`, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setStyle(1);
    p.setStrokeWidth(width);
    p.setColor(Skia.Color(colour));
    return p;
  });
}
function gradient(key: string, f: Extract<ApFill, object>) {
  return paintFor(key, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setShader(
      Skia.Shader.MakeLinearGradient(
        Skia.Point(f.x0, f.y0),
        Skia.Point(f.x1, f.y1),
        f.stops.map((s) => Skia.Color(s[1])),
        f.stops.map((s) => s[0]),
        0,
      ),
    );
    return p;
  });
}
function fillFor(f: ApFill, key: string) {
  return typeof f === 'string' ? fill(f) : gradient(`${key}|${f.stops.map((s) => s.join(':')).join(',')}|${f.x0},${f.y0},${f.x1},${f.y1}`, f);
}

const paths = new Map<string, ReturnType<typeof Skia.Path.MakeFromSVGString>>();
function pathOf(d: string) {
  const hit = paths.get(d);
  if (hit) return hit;
  const p = Skia.Path.MakeFromSVGString(d);
  if (p) paths.set(d, p);
  return p;
}

const fonts = new Map<number, SkFont>();
function fontFor(size: number) {
  const hit = fonts.get(size);
  if (hit) return hit;
  const f = Skia.Font(undefined, size);
  fonts.set(size, f);
  return f;
}

function drawMark(c: SkCanvas, m: ApMark) {
  if (m.k === 'glow') {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setShader(
      Skia.Shader.MakeRadialGradient(
        Skia.Point(0, 0),
        m.r,
        [Skia.Color(`rgba(${m.color},${m.a})`), Skia.Color(`rgba(${m.color},${(m.a * 0.42).toFixed(3)})`), Skia.Color(`rgba(${m.color},0)`)],
        [0, 0.45, 1],
        0,
      ),
    );
    c.save();
    c.translate(m.x, m.y);
    c.drawCircle(0, 0, m.r, p);
    c.restore();
    return;
  }
  if (m.k === 'circle') {
    if (m.fill) c.drawCircle(m.x, m.y, m.r, fillFor(m.fill, 'c'));
    if (m.stroke) c.drawCircle(m.x, m.y, m.r, stroke(m.stroke, m.sw ?? 1));
    return;
  }
  if (m.k === 'path') {
    const p = pathOf(m.d);
    if (!p) return;
    if (m.fill) {
      const paint = fillFor(m.fill, 'p');
      if (m.a !== undefined) paint.setAlphaf(m.a);
      c.drawPath(p, paint);
    }
    if (m.stroke) {
      const paint = stroke(m.stroke, m.sw ?? 1);
      if (m.a !== undefined) paint.setAlphaf(m.a);
      c.drawPath(p, paint);
    }
    return;
  }
  if (m.k === 'line') {
    const paint = stroke(m.stroke, m.sw);
    if (m.a !== undefined) paint.setAlphaf(m.a);
    c.drawLine(m.x1, m.y1, m.x2, m.y2, paint);
    return;
  }
  const f = fontFor(m.size);
  const width = f.getTextWidth(m.s);
  const x = m.align === 'center' ? m.x - width / 2 : m.align === 'right' ? m.x - width : m.x;
  const paint = fill(m.color);
  if (m.a !== undefined) paint.setAlphaf(m.a);
  c.save();
  if (m.rot) c.rotate(m.rot, m.x, m.y);
  c.drawText(m.s, x, m.y, paint, f);
  c.restore();
}

export function CameraAperture({ size = 360, onFeedback, onStop, reducedMotion = false, style }: CameraApertureProps) {
  const px = Math.max(260, Math.min(440, size));
  const sim = useRef<ApSim>(apCreate(reducedMotion));
  const [, setFrame] = useState(0);
  const clicks = useRef(0);
  const settled = useRef(4);
  const cb = useRef({ onFeedback, onStop });
  cb.current = { onFeedback, onStop };

  useEffect(() => {
    sim.current.reduce = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let tick = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      apStep(s, dt);
      if (s.clicks !== clicks.current) {
        clicks.current = s.clicks;
        cb.current.onFeedback?.('click');
      }
      if (s.speed > 0.25 && ++tick % 4 === 0) cb.current.onFeedback?.('slide');
      if (s.settled && Math.round(s.pos) !== settled.current) {
        settled.current = Math.round(s.pos);
        cb.current.onStop?.(apF(s));
      }
      setFrame((n) => n + 1);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const picture = React.useMemo(() => {
    const recorder = Skia.PictureRecorder();
    const c = recorder.beginRecording(Skia.XYWHRect(0, 0, AP_W, AP_H));
    for (const m of apScene(sim.current)) drawMark(c, m);
    return recorder.finishRecordingAsPicture();
  }, [sim.current.pos, sim.current.speed, sim.current.clicks]);

  const angle = (x: number, y: number) => Math.atan2(y - AP_CY, x - AP_CX);
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => apDragStart(sim.current, angle(e.x, e.y)))
    .onUpdate((e) => apDragMove(sim.current, angle(e.x, e.y)))
    .onFinalize(() => apDragEnd(sim.current));

  return (
    <View style={[styles.stage, { width: px }, style]}>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Aperture ring"
          accessibilityValue={{ text: apLabel(sim.current) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            apNudge(sim.current, e.nativeEvent.actionName === 'increment' ? 1 : -1);
          }}
          style={{ width: px, height: (px * AP_H) / AP_W }}
        >
          <Canvas style={StyleSheet.absoluteFill}>
            <Picture picture={picture as SkPicture} />
          </Canvas>
        </View>
      </GestureDetector>
      <View style={styles.srOnly}>
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Reset the aperture to f/5.6"
          onAccessibilityTap={() => {
            apReset(sim.current);
            clicks.current = 0;
          }}
        />
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Open the aperture to f/1.4"
          onAccessibilityTap={() => apSetStop(sim.current, 0)}
        />
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Stop the aperture down to f/22"
          onAccessibilityTap={() => apSetStop(sim.current, 8)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
});
