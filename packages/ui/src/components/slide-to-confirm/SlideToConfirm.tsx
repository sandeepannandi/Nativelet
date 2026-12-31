import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import {
  BlurStyle,
  Canvas,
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
  SC_H,
  SC_W,
  scConfirm,
  scCreate,
  scDescribe,
  scDragBegin,
  scDragEnd,
  scDragTo,
  scScene,
  scStep,
  scTap,
  type ScGrad,
  type ScMark,
} from './slideMath';

export type SlideToConfirmProps = {
  /** Width of the card in points. It keeps its proportions. Default: fills the available width, up to 360. */
  size?: number;
  /** Called once the knob has seated and the control has confirmed. */
  onConfirm?: () => void;
  /** Called when the control is tapped back to its start. */
  onReset?: () => void;
  /** Called for the magnetic catch and for the confirm, so the screen can answer with haptics. */
  onFeedback?: (kind: 'catch' | 'confirm') => void;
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

function makeShader(g: ScGrad) {
  const colors = g.stops.map((s) => Skia.Color(s[1]));
  const pos = g.stops.map((s) => s[0]);
  if (g.radial) {
    return Skia.Shader.MakeRadialGradient({ x: g.x0, y: g.y0 }, g.radius ?? 1, colors, pos, TileMode.Clamp);
  }
  return Skia.Shader.MakeLinearGradient({ x: g.x0, y: g.y0 }, { x: g.x1 ?? g.x0, y: g.y1 ?? g.y0 }, colors, pos, TileMode.Clamp);
}

function geometry(c: Rec, m: Extract<ScMark, { k: 'rect' | 'circ' | 'path' }>, paint: ReturnType<typeof Skia.Paint>) {
  if (m.k === 'rect') {
    c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r ?? 0, m.r ?? 0), paint);
  } else if (m.k === 'circ') {
    c.drawCircle(m.x, m.y, m.r, paint);
  } else {
    const p = svgPath(m.d);
    if (p) c.drawPath(p, paint);
  }
}

/** Draw the scene. Text is the one mark that needs a face, so it is passed in. */
function drawMark(c: Rec, m: ScMark, fontFor: (weight: 400 | 600 | undefined, px: number) => SkFont | null, inherited = 1) {
  if (m.k === 'group') {
    c.save();
    c.concat(Skia.Matrix([m.m[0], m.m[2], m.m[4], m.m[1], m.m[3], m.m[5], 0, 0, 1]));
    const alpha = inherited * (m.alpha ?? 1);
    for (const child of m.marks) drawMark(c, child, fontFor, alpha);
    c.restore();
    return;
  }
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
  if (m.shadow) {
    const sp = Skia.Paint();
    sp.setAntiAlias(true);
    sp.setColor(Skia.Color(m.shadow.color));
    sp.setAlphaf(alpha);
    sp.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, Math.max(0.6, m.shadow.blur / 2)));
    c.save();
    c.translate(m.shadow.dx, m.shadow.dy);
    geometry(c, m, sp);
    c.restore();
    sp.dispose();
  }
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  // "none" is how the scene says stroke-only; Skia would paint it black.
  const fill = typeof m.fill === 'string' && m.fill !== 'none' ? m.fill : undefined;
  if (m.fill && typeof m.fill === 'object') paint.setShader(makeShader(m.fill));
  else paint.setColor(Skia.Color(fill ?? m.stroke ?? '#000000'));
  paint.setAlphaf(alpha);
  if (m.stroke) {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.sw ?? 1);
    paint.setStrokeCap(m.k === 'path' && m.cap === 'round' ? StrokeCap.Round : StrokeCap.Butt);
    paint.setStrokeJoin(StrokeJoin.Round);
  } else paint.setStyle(PaintStyle.Fill);
  geometry(c, m, paint);
  paint.dispose();
}

export function SlideToConfirm({ size, onConfirm, onReset, onFeedback, paused = false, reducedMotion, style }: SlideToConfirmProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(2, size / SC_W) : Math.min(1, available / SC_W));
  const sim = useRef(scCreate());
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const regular = useTypeface(require('./fonts/Geist-Regular.ttf'));
  const semibold = useTypeface(require('./fonts/Geist-SemiBold.ttf'));
  const faces = useRef<(SkTypeface | null)[]>([]);
  faces.current = [regular, semibold];
  const fonts = useRef(new Map<string, SkFont>());
  const live = useRef({ paused, reduce: false, onConfirm, onReset, onFeedback });
  const start = useRef({ x: 0, y: 0 });
  const seen = useRef({ latches: 0, caught: false });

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

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce), onConfirm, onReset, onFeedback };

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
    const bounds = Skia.XYWHRect(0, 0, SC_W, SC_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) scStep(s, dt, { reduced: live.current.reduce });
      if (s.phase === 'latch' && !seen.current.caught) {
        seen.current.caught = true;
        live.current.onFeedback?.('catch');
      }
      if (s.latches > seen.current.latches) {
        seen.current.latches = s.latches;
        live.current.onFeedback?.('confirm');
        live.current.onConfirm?.();
      }
      if (s.phase === 'idle') seen.current.caught = false;
      const scene = scScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(bounds);
      for (const m of scene.marks) drawMark(c, m, fontFor);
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
    if (scTap(s, x, y) === 'reset') {
      live.current.onReset?.();
      return;
    }
    if (!scDragBegin(s, x, y)) return;
    scDragTo(s, x);
  };

  const gesture = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      start.current = { x, y };
      tap(x, y);
    })
    .onUpdate((e) => {
      scDragTo(sim.current, e.x / scale);
    })
    .onEnd((e) => {
      scDragEnd(sim.current, e.velocityX / scale);
    })
    .onFinalize(() => {
      if (sim.current.dragging) scDragEnd(sim.current, 0);
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={gesture}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel="Slide to confirm. A payment of 2,480 rupees. Drag the knob at the left end of the track to the socket at the right end; a magnet catches it near the socket and confirms. Tap after it confirms to reset."
            accessibilityValue={{ text: scDescribe(sim.current) }}
            accessibilityHint="Confirms the payment"
            accessibilityActions={[{ name: 'activate', label: 'Confirm' }]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName !== 'activate') return;
              const s = sim.current;
              if (s.phase === 'confirmed') {
                if (scTap(s, SC_W / 2, SC_H / 2) === 'reset') live.current.onReset?.();
                return;
              }
              scConfirm(s);
            }}
          >
            <Canvas style={{ width: SC_W * scale, height: SC_H * scale, borderRadius: 18 * scale }}>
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

export default SlideToConfirm;
