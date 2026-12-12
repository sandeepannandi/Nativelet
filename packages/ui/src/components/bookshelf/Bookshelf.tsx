import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import {
  Canvas,
  ClipOp,
  FillType,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  TileMode,
  useImage,
  useTypeface,
  type SkFont,
  type SkImage,
  type SkPicture,
  type SkTypeface,
} from '@shopify/react-native-skia';
import {
  BS_H,
  BS_W,
  bsDrag,
  bsGrab,
  bsHover,
  bsInit,
  bsRelease,
  bsReset,
  bsScene,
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

  // The real jackets, one file per book, named for the book's id. They are the
  // same pictures the web build imports; see ./covers and the README for where
  // each one comes from and what licence it carries.
  const coverWalden = useImage(require('./covers/walden.jpg'));
  const coverMeditations = useImage(require('./covers/meditations.jpg'));
  const coverArtOfWar = useImage(require('./covers/art-of-war.jpg'));
  const coverMiddlemarch = useImage(require('./covers/middlemarch.jpg'));
  const coverMobyDick = useImage(require('./covers/moby-dick.jpg'));
  const coverFrankenstein = useImage(require('./covers/frankenstein.jpg'));
  const coverThePrince = useImage(require('./covers/the-prince.jpg'));
  const coverOdyssey = useImage(require('./covers/odyssey.jpg'));
  const coverEssays = useImage(require('./covers/essays.jpg'));
  const covers: Record<string, SkImage | null> = {
    walden: coverWalden,
    meditations: coverMeditations,
    'art-of-war': coverArtOfWar,
    middlemarch: coverMiddlemarch,
    'moby-dick': coverMobyDick,
    frankenstein: coverFrankenstein,
    'the-prince': coverThePrince,
    odyssey: coverOdyssey,
    essays: coverEssays,
  };

  const sim = useRef<BsState>(bsInit());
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
      if (!live.current.paused) bsStep(s, dt * (live.current.reduce ? 0.6 : 1));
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
        if (m.k === 'img') {
          // The cover art, clipped to the board and carried onto it by the
          // affine that the board's top-left, top-right and bottom-left
          // corners define. The face is flat, so that transform is exact to
          // within the perspective of the fourth corner.
          const img = covers[m.src];
          if (!img) continue;
          const w = img.width();
          const h = img.height();
          const [tl, tr, br, bl] = m.pts;
          const a = (tr.x - tl.x) / w;
          const b = (tr.y - tl.y) / w;
          const c2 = (bl.x - tl.x) / h;
          const d2 = (bl.y - tl.y) / h;
          const path = Skia.Path.Make();
          path.moveTo(tl.x, tl.y);
          path.lineTo(tr.x, tr.y);
          path.lineTo(br.x, br.y);
          path.lineTo(bl.x, bl.y);
          path.close();
          const paint = Skia.Paint();
          paint.setAntiAlias(true);
          c.save();
          c.clipPath(path, ClipOp.Intersect, true);
          c.concat(Skia.Matrix([a, b, 0, c2, d2, 0, tl.x, tl.y, 1]));
          c.drawImageRect(img, Skia.XYWHRect(0, 0, w, h), Skia.XYWHRect(0, 0, w, h), paint);
          c.restore();
          paint.dispose();
          path.dispose();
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
  }, [regular, semibold, bold, coverWalden, coverMeditations, coverArtOfWar, coverMiddlemarch, coverMobyDick, coverFrankenstein, coverThePrince, coverOdyssey, coverEssays]);

  const at = (x: number, y: number) => ({ x: x / scale, y: y / scale });

  return (
    <View style={[styles.root, style]} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
      <View
        style={{ width: BS_W * scale, height: BS_H * scale }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          const p = at(e.nativeEvent.locationX, e.nativeEvent.locationY);
          bsGrab(sim.current, p.x, p.y);
        }}
        onResponderMove={(e) => {
          const p = at(e.nativeEvent.locationX, e.nativeEvent.locationY);
          if (sim.current.held >= 0) bsDrag(sim.current, p.x, p.y);
          else bsHover(sim.current, p.x, p.y);
        }}
        onResponderRelease={() => bsRelease(sim.current)}
        onResponderTerminate={() => bsRelease(sim.current)}
        accessibilityLabel="A shelf of nine books in their own printed jackets. Hover a spine and it leans out; drag it towards you to take it out, and it turns to show its real front cover."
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
            onPress={() => bsReset(sim.current)}
            accessibilityRole="button"
            accessibilityLabel="Reset the shelf"
          >
            <Text style={styles.buttonText}>Reset</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={styles.caption}>
        Nine books in their own printed jackets. Hover a spine and it leans out; drag it towards you and it comes out of the row and turns to show its real cover.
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
