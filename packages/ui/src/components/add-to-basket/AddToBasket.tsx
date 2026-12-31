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
  useImage,
  useTypeface,
  type SkFont,
  type SkImage,
  type SkPicture,
  type SkTypeface,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  BA_H,
  BA_PRODUCTS,
  BA_W,
  baAdd,
  baCreate,
  baDescribe,
  baProductAt,
  baScene,
  baScrollBegin,
  baScrollEnd,
  baScrollTo,
  baStep,
  baTap,
  type BaGrad,
  type BaMark,
  type BaProduct,
} from './basketMath';

export type { BaProduct } from './basketMath';

export type AddToBasketProps = {
  /** Width of the card in points. It keeps its proportions. Default: fills the available width, up to 360. */
  size?: number;
  /** Called when an item is thrown. */
  onAdd?: (product: BaProduct) => void;
  /** Called for the throw and for the catch, so the screen can answer with haptics. */
  onFeedback?: (kind: 'add' | 'catch') => void;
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

function skColor(c: string) {
  return Skia.Color(c);
}

function makeShader(g: BaGrad) {
  const colors = g.stops.map((s) => Skia.Color(s[1]));
  const pos = g.stops.map((s) => s[0]);
  if (g.radial) {
    return Skia.Shader.MakeRadialGradient({ x: g.x0, y: g.y0 }, g.radius ?? 1, colors, pos, TileMode.Clamp);
  }
  return Skia.Shader.MakeLinearGradient({ x: g.x0, y: g.y0 }, { x: g.x1 ?? g.x0, y: g.y1 ?? g.y0 }, colors, pos, TileMode.Clamp);
}

function geometry(c: Rec, m: Extract<BaMark, { k: 'rect' | 'circ' | 'path' }>, paint: ReturnType<typeof Skia.Paint>) {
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
function drawMark(
  c: Rec,
  m: BaMark,
  fontFor: (weight: 400 | 600 | undefined, px: number) => SkFont | null,
  photo: (key: string) => SkImage | null,
  inherited = 1,
) {
  if (m.k === 'group') {
    c.save();
    c.concat(Skia.Matrix([m.m[0], m.m[2], m.m[4], m.m[1], m.m[3], m.m[5], 0, 0, 1]));
    const alpha = inherited * (m.alpha ?? 1);
    for (const child of m.marks) drawMark(c, child, fontFor, photo, alpha);
    c.restore();
    return;
  }
  const alpha = inherited * (m.alpha ?? 1);
  if (alpha <= 0.002) return;

  if (m.k === 'img') {
    const img = photo(m.src);
    if (!img) return;
    c.save();
    c.clipRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r ?? 0, m.r ?? 0), true);
    const paint = Skia.Paint();
    paint.setAlphaf(alpha);
    c.drawImageRect(img, Skia.XYWHRect(0, 0, img.width(), img.height()), Skia.XYWHRect(m.x, m.y, m.w, m.h), paint);
    paint.dispose();
    c.restore();
    return;
  }
  if (m.k === 'text') {
    const font = fontFor(m.weight, m.size);
    if (!font) return;
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(skColor(m.fill));
    paint.setAlphaf(alpha);
    const w = font.getTextWidth(m.text);
    c.drawText(m.text, m.x - (m.align === 'center' ? w / 2 : m.align === 'right' ? w : 0), m.y, paint, font);
    paint.dispose();
    return;
  }
  if (m.shadow) {
    const sp = Skia.Paint();
    sp.setAntiAlias(true);
    sp.setColor(skColor(m.shadow.color));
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
  else paint.setColor(skColor(fill ?? m.stroke ?? '#000000'));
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

export function AddToBasket({ size, onAdd, onFeedback, paused = false, reducedMotion, style }: AddToBasketProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(2, size / BA_W) : Math.min(1, available / BA_W));
  const sim = useRef(baCreate());
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  // The product photographs, decoded once by Skia.
  const mugPhoto = useImage(require('./photos/mug.jpg'));
  const throwPhoto = useImage(require('./photos/throw.jpg'));
  const candlePhoto = useImage(require('./photos/candle.jpg'));
  const notebookPhoto = useImage(require('./photos/notebook.jpg'));
  const glassPhoto = useImage(require('./photos/glass.jpg'));
  const totePhoto = useImage(require('./photos/tote.jpg'));
  const planterPhoto = useImage(require('./photos/planter.jpg'));
  const soapPhoto = useImage(require('./photos/soap.jpg'));
  const basketPhoto = useImage(require('./photos/basket.png'));
  const photos = useRef(new Map<string, SkImage | null>());
  photos.current = new Map([
    ['mug', mugPhoto],
    ['throw', throwPhoto],
    ['candle', candlePhoto],
    ['notebook', notebookPhoto],
    ['glass', glassPhoto],
    ['tote', totePhoto],
    ['planter', planterPhoto],
    ['soap', soapPhoto],
    ['basket', basketPhoto],
  ]);
  const regular = useTypeface(require('./fonts/Geist-Regular.ttf'));
  const semibold = useTypeface(require('./fonts/Geist-SemiBold.ttf'));
  const faces = useRef<(SkTypeface | null)[]>([]);
  faces.current = [regular, semibold];
  const fonts = useRef(new Map<string, SkFont>());
  const live = useRef({ paused, reduce: false, onAdd, onFeedback });
  const start = useRef({ x: 0, y: 0 });
  const landed = useRef(0);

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

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce), onAdd, onFeedback };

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
    const bounds = Skia.XYWHRect(0, 0, BA_W, BA_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) baStep(s, dt);
      if (s.landed > landed.current) {
        landed.current = s.landed;
        live.current.onFeedback?.('catch');
      }
      const scene = baScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(bounds);
      for (const m of scene.marks) drawMark(c, m, fontFor, (key) => photos.current.get(key) ?? null);
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const throwAt = (x: number, y: number) => {
    const s = sim.current;
    const hit = baTap(s, x, y);
    if (hit.kind === 'basket') {
      s.squashV += 2.2;
      return;
    }
    if (hit.kind !== 'add') return;
    baAdd(s, hit.index, live.current.reduce);
    live.current.onFeedback?.('add');
    live.current.onAdd?.(baProductAt(hit.index));
  };

  const gesture = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      const x = e.x / scale;
      const y = e.y / scale;
      start.current = { x, y };
      baScrollBegin(sim.current, y);
    })
    .onUpdate((e) => {
      baScrollTo(sim.current, e.y / scale);
    })
    .onEnd((e) => {
      const s = sim.current;
      baScrollEnd(s, -e.velocityY / scale);
      if (s.moved < 8) throwAt(start.current.x, start.current.y);
    })
    .onFinalize(() => {
      sim.current.dragging = false;
    });

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={gesture}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel="Add to basket. A shop list of eight products with a basket. Press Add on a product and its picture is thrown in an arc into the basket, which takes the weight and counts it."
            accessibilityValue={{ text: baDescribe(sim.current) }}
            accessibilityHint="Adds the next product to the basket"
            accessibilityActions={[{ name: 'activate', label: 'Add the next product' }]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName !== 'activate') return;
              const s = sim.current;
              const index = s.count % BA_PRODUCTS.length;
              baAdd(s, index, live.current.reduce);
              live.current.onAdd?.(baProductAt(index));
            }}
          >
            <Canvas style={{ width: BA_W * scale, height: BA_H * scale, borderRadius: 18 * scale }}>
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

export default AddToBasket;
