import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import {
  BlurStyle,
  Canvas,
  FillType,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  useTypeface,
  type SkFont,
  type SkPicture,
  type SkTypeface,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  SH_H,
  SH_W,
  shCreate,
  shDescribe,
  shHitButton,
  shHitSlow,
  shPress,
  shScene,
  shStep,
  shTapFocus,
  shToggleSlow,
  type ShGrad,
  type ShMark,
  type ShShot,
} from './shutterMath';

export type { ShShot } from './shutterMath';

export type CameraShutterProps = {
  /** Width of the card in points. It keeps its proportions. Default: fills the available width, up to 360. */
  size?: number;
  /** Called the moment the blades meet, with the frame that was taken. */
  onCapture?: (shot: ShShot) => void;
  /** Called for the focus lock and for the shutter, so the screen can answer with haptics. */
  onFeedback?: (kind: 'lock' | 'shutter') => void;
  /** Stop the clock and leave everything where it is. */
  paused?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

const svgPaths = new Map<string, ReturnType<typeof Skia.Path.Make> | null>();
function svgPath(d: string) {
  if (!svgPaths.has(d)) svgPaths.set(d, Skia.Path.MakeFromSVGString(d));
  return svgPaths.get(d) ?? null;
}

function makeShader(g: ShGrad) {
  const colors = g.stops.map((s) => Skia.Color(s[1]));
  const pos = g.stops.map((s) => Math.max(0, Math.min(1, s[0])));
  if (g.radial) {
    return Skia.Shader.MakeRadialGradient({ x: g.x0, y: g.y0 }, Math.max(0.01, g.radius ?? 1), colors, pos, TileMode.Clamp);
  }
  return Skia.Shader.MakeLinearGradient({ x: g.x0, y: g.y0 }, { x: g.x1 ?? g.x0, y: g.y1 ?? g.y0 }, colors, pos, TileMode.Clamp);
}

function polyPath(pts: number[]) {
  const p = Skia.Path.Make();
  if (pts.length < 4) return p;
  p.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
  p.close();
  return p;
}

function geometry(c: Rec, m: Extract<ShMark, { k: 'rect' | 'circ' | 'path' | 'poly' }>, paint: ReturnType<typeof Skia.Paint>) {
  if (m.k === 'rect') {
    c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r ?? 0, m.r ?? 0), paint);
  } else if (m.k === 'circ') {
    c.drawCircle(m.x, m.y, Math.max(0.01, m.rad), paint);
  } else if (m.k === 'poly') {
    c.drawPath(polyPath(m.pts), paint);
  } else {
    const p = svgPath(m.d);
    if (p) c.drawPath(p, paint);
  }
}

/** Draw the scene. Text is the one mark that needs a face, so it is passed in. */
function drawMark(c: Rec, m: ShMark, fontFor: (weight: 400 | 600 | undefined, px: number) => SkFont | null, inherited = 1) {
  const alpha = inherited * (m.alpha ?? 1);
  if (alpha <= 0.002) return;

  if (m.k === 'text') {
    const font = fontFor(m.weight, m.size);
    if (!font) return;
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(m.fill));
    paint.setAlphaf(alpha);
    const w = font.getTextWidth(m.text);
    c.drawText(m.text, m.x - (m.align === 'center' ? w / 2 : m.align === 'right' ? w : 0), m.y, paint, font);
    paint.dispose();
    return;
  }

  const shadow = "shadow" in m ? m.shadow : undefined;
  if (shadow) {
    const sp = Skia.Paint();
    sp.setAntiAlias(true);
    sp.setColor(Skia.Color(shadow.color));
    sp.setAlphaf(alpha);
    sp.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, Math.max(0.6, shadow.blur / 2)));
    c.save();
    c.translate(shadow.dx, shadow.dy);
    geometry(c, m, sp);
    c.restore();
    sp.dispose();
  }

  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  // The defocus: one blur per object, from the thin-lens circle of confusion.
  if (m.blur && m.blur > 0.35) paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, m.blur));
  // "none" is how the scene says stroke-only; Skia would paint it black.
  const fill = typeof m.fill === 'string' && m.fill !== 'none' ? m.fill : undefined;
  if (m.fill && typeof m.fill === 'object') paint.setShader(makeShader(m.fill));
  else paint.setColor(Skia.Color(fill ?? m.stroke ?? '#000000'));
  paint.setAlphaf(alpha);
  if (m.stroke) {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.sw ?? 1);
    paint.setStrokeCap(m.cap === 'round' ? StrokeCap.Round : StrokeCap.Butt);
    paint.setStrokeJoin(StrokeJoin.Round);
  } else paint.setStyle(PaintStyle.Fill);
  geometry(c, m, paint);
  paint.dispose();
}

export function CameraShutter({ size, onCapture, onFeedback, paused = false, reducedMotion, style }: CameraShutterProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(2, size / SH_W) : Math.min(1, available / SH_W));
  const sim = useRef(shCreate());
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const regular = useTypeface(require('./fonts/Geist-Regular.ttf'));
  const semibold = useTypeface(require('./fonts/Geist-SemiBold.ttf'));
  const faces = useRef<(SkTypeface | null)[]>([]);
  faces.current = [regular, semibold];
  const fonts = useRef(new Map<string, SkFont>());
  const live = useRef({ paused, reduce: false, onCapture, onFeedback });
  const seen = useRef({ locks: 0, captures: 0 });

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

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce), onCapture, onFeedback };

  const fontFor = (weight: 400 | 600 | undefined, px: number) => {
    const [r, s] = faces.current;
    const face = weight && weight >= 600 ? (s ?? r) : r;
    if (!face) return null;
    const key = `${weight ?? 400}:${px.toFixed(2)}`;
    let f = fonts.current.get(key);
    if (!f) {
      f = Skia.Font(face, px);
      fonts.current.set(key, f);
    }
    return f;
  };

  useEffect(() => {
    const bounds = Skia.XYWHRect(0, 0, SH_W, SH_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) shStep(s, dt);
      if (s.locks !== seen.current.locks) {
        seen.current.locks = s.locks;
        live.current.onFeedback?.('lock');
      }
      if (s.captures !== seen.current.captures) {
        seen.current.captures = s.captures;
        live.current.onFeedback?.('shutter');
        const shot = s.shots[0];
        if (shot) live.current.onCapture?.(shot);
      }
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(bounds);
      for (const m of shScene(s)) drawMark(c, m, fontFor);
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const tap = (x: number, y: number) => {
    const s = sim.current;
    if (shHitButton(x, y)) {
      if (shPress(s)) live.current.onFeedback?.('shutter');
      return;
    }
    if (shHitSlow(x, y)) {
      shToggleSlow(s);
      return;
    }
    shTapFocus(s, x, y, live.current.reduce);
  };

  const gesture = Gesture.Tap()
    .runOnJS(true)
    .maxDistance(14)
    .onEnd((e) => {
      tap(e.x / scale, e.y / scale);
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={gesture}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel="Camera shutter. A viewfinder looking out of a window at dusk, with a mug on the sill and a plant in the near corner. Tap to focus and everything at another distance goes soft; press the shutter button and five iris blades close and open again, and the frame goes into the film strip."
            accessibilityValue={{ text: shDescribe(sim.current) }}
            accessibilityHint="Takes a frame"
            accessibilityActions={[{ name: 'activate', label: 'Take a frame' }]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName !== 'activate') return;
              if (shPress(sim.current)) live.current.onFeedback?.('shutter');
            }}
          >
            <Canvas style={{ width: SH_W * scale, height: SH_H * scale, borderRadius: 18 * scale }}>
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

export default CameraShutter;
