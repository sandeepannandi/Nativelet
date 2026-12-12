import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import {
  Canvas,
  FillType,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  TileMode,
  useTypeface,
  type SkFont,
  type SkPicture,
  type SkTypeface,
} from '@shopify/react-native-skia';
import {
  BS_H,
  BS_W,
  PULL_MAX,
  bsHitBox,
  bsInit,
  bsScene,
  bsSettle,
  bsStep,
  type BsState,
  type Fill,
  type Mark,
} from './shelfMath';

export type BookshelfProps = {
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the physics. */
  paused?: boolean;
  /** Show the reset and drop buttons, and the caption. Default true. */
  showControls?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

/** Foil is a fill colour, so a mark's colour doubles as its foil. */
function paintFor(m: Mark, fill: Fill | undefined, colour: string | undefined) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (fill && typeof fill === 'object') {
    const colors = fill.stops.map((s) => Skia.Color(s[1]));
    const pos = fill.stops.map((s) => s[0]);
    paint.setShader(
      Skia.Shader.MakeLinearGradient({ x: fill.lin[0], y: fill.lin[1] }, { x: fill.lin[2], y: fill.lin[3] }, colors, pos, TileMode.Clamp),
    );
  } else {
    paint.setColor(Skia.Color((typeof fill === 'string' ? fill : colour) ?? '#000000'));
  }
  return paint;
}

export function Bookshelf({ size, paused = false, showControls = true, reducedMotion, style }: BookshelfProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / BS_W) : Math.min(1, available / BS_W));

  const regular = useTypeface(require('./fonts/CrimsonText-Regular.ttf'));
  const semibold = useTypeface(require('./fonts/CrimsonText-SemiBold.ttf'));
  const bold = useTypeface(require('./fonts/CrimsonText-Bold.ttf'));

  const sim = useRef<BsState>(bsInit());
  const input = useRef({ pull: 0, release: false });
  const drag = useRef<{ y0: number; pull0: number } | null>(null);
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [systemReduce, setSystemReduce] = useState(false);
  const live = useRef({ paused, reduce: false });
  const fonts = useRef(new Map<string, SkFont>());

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

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce) };

  const fontFor = (weight: number | undefined, px: number, faces: (SkTypeface | null)[]) => {
    const [r, s, b] = faces;
    const face = weight && weight >= 700 ? (b ?? s ?? r) : weight && weight >= 600 ? (s ?? r) : r;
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
    const faces = [regular, semibold, bold];
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) bsStep(s, input.current, dt * (live.current.reduce ? 0.6 : 1));
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, BS_W, BS_H));
      for (const m of bsScene(s)) {
        if (m.k === 'text') {
          const paint = Skia.Paint();
          paint.setAntiAlias(true);
          paint.setColor(Skia.Color(m.color));
          paint.setAlphaf('alpha' in m && m.alpha != null ? m.alpha : 1);
          const font = fontFor(m.weight, m.size, faces);
          if (!font) continue;
          const w = font.getTextWidth(m.text);
          c.save();
          c.translate(m.x, m.y);
          if (m.rot) c.rotate((m.rot * 180) / Math.PI, 0, 0);
          c.drawText(m.text, m.align === 'center' ? -w / 2 : m.align === 'right' ? -w : 0, 0, paint, font);
          c.restore();
          paint.dispose();
          continue;
        }
        if (m.k === 'line') {
          const paint = Skia.Paint();
          paint.setAntiAlias(true);
          paint.setStyle(PaintStyle.Stroke);
          paint.setStrokeWidth(m.w);
          paint.setStrokeCap(StrokeCap.Round);
          paint.setColor(Skia.Color(m.color));
          if (m.alpha != null) paint.setAlphaf(m.alpha);
          c.drawLine(m.a.x, m.a.y, m.b.x, m.b.y, paint);
          paint.dispose();
          continue;
        }
        const paint = paintFor(m, m.fill, undefined);
        paint.setStyle(PaintStyle.Fill);
        if (m.alpha != null) paint.setAlphaf(m.alpha);
        const path = Skia.Path.Make();
        m.pts.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
        path.close();
        path.setFillType(FillType.Winding);
        c.drawPath(path, paint);
        paint.dispose();
        path.dispose();
      }
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [regular, semibold, bold]);

  const at = (x: number, y: number) => ({ x: x / scale, y: y / scale });

  return (
    <View style={[styles.root, style]} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
      <View
        style={{ width: BS_W * scale, height: BS_H * scale }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          const p = at(e.nativeEvent.locationX, e.nativeEvent.locationY);
          const box = bsHitBox(sim.current);
          if (p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h) return;
          drag.current = { y0: p.y, pull0: 0 };
          input.current.release = false;
        }}
        onResponderMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = at(e.nativeEvent.locationX, e.nativeEvent.locationY);
          input.current.pull = Math.max(0, Math.min(1, d.pull0 + (p.y - d.y0) / PULL_MAX));
        }}
        onResponderRelease={() => {
          if (!drag.current) return;
          drag.current = null;
          input.current.release = true;
        }}
        onResponderTerminate={() => {
          if (!drag.current) return;
          drag.current = null;
          input.current.release = true;
        }}
        accessibilityLabel="A shelf of nine cloth-bound books. Drag the navy Moby-Dick towards you to pull it clear; let go and it falls open."
        accessibilityRole="image"
      >
        <Canvas style={{ width: BS_W * scale, height: BS_H * scale }}>
          {picture ? <Picture picture={picture} /> : null}
        </Canvas>
      </View>
      {showControls ? (
        <View style={styles.row}>
          <Pressable
            style={styles.button}
            onPress={() => {
              sim.current = bsInit();
              input.current = { pull: 0, release: false };
              drag.current = null;
            }}
            accessibilityRole="button"
            accessibilityLabel="Reset the shelf"
          >
            <Text style={styles.buttonText}>Reset</Text>
          </Pressable>
          <Pressable
            style={styles.button}
            onPress={() => {
              input.current = { pull: 1, release: true };
              bsSettle(sim.current, input.current, 6);
            }}
            accessibilityRole="button"
            accessibilityLabel="Pull the book clear and drop it"
          >
            <Text style={styles.buttonText}>Let it fall</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={styles.caption}>
        Nine cloth spines on a paper shelf. Pull the navy volume out until it clears the row, let go, and gravity takes the cover.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' },
  button: { borderWidth: 1, borderColor: '#3d4a63', borderRadius: 8, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  buttonText: { color: '#3d4a63', fontSize: 12 },
  caption: { color: '#5d6b83', fontSize: 11, marginTop: 10, textAlign: 'center', maxWidth: 280 },
});
