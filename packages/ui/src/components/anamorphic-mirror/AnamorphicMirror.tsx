import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, Image as SkImage, PaintStyle, Picture, Skia, TileMode, type SkImage as SkImageType, type SkPicture } from '@shopify/react-native-skia';
import {
  MARK,
  MM_H,
  MM_W,
  createMirror,
  mmBakePrint,
  mmDragTo,
  mmPick,
  mmRelease,
  mmReset,
  mmScene,
  stepMirror,
  type MirrorScene,
  type MirrorState,
  type PrintTable,
} from './mirrorMath';

export type AnamorphicMirrorProps = {
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the slide. */
  paused?: boolean;
  /** Show the reset button and the caption. Default true. */
  showControls?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function pathFrom(pts: [number, number][], hole?: [number, number][]) {
  const p = Skia.Path.Make();
  p.setFillType(FillType.EvenOdd);
  pts.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  p.close();
  if (hole) {
    hole.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
    p.close();
  }
  return p;
}

function paintOf(colors: string[], pos: number[], from: { x: number; y: number }, to: { x: number; y: number }) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setShader(
    Skia.Shader.MakeLinearGradient(
      from,
      to,
      colors.map((c) => Skia.Color(c)),
      pos,
      TileMode.Clamp,
    ),
  );
  return paint;
}

function drawScene(c: Rec, scene: MirrorScene, image: SkImageType | null) {
  // Backdrop and table.
  const back = paintOf(['#0d1119', '#121822', '#080a0e'], [0, 0.45, 1], { x: 0, y: 0 }, { x: 0, y: MM_H });
  c.drawRect(Skia.XYWHRect(0, 0, MM_W, MM_H), back);
  const pool = Skia.Paint();
  pool.setAntiAlias(true);
  pool.setShader(
    Skia.Shader.MakeRadialGradient(
      { x: MM_W / 2, y: 148 },
      200,
      [Skia.Color('rgba(122,152,206,0.16)'), Skia.Color('rgba(110,138,190,0.06)'), Skia.Color('rgba(110,140,190,0)')],
      [0, 0.55, 1],
      TileMode.Clamp,
    ),
  );
  c.drawRect(Skia.XYWHRect(0, 0, MM_W, MM_H), pool);
  const table = paintOf(['#1b1f27', '#23272f', '#15181e'], [0, 0.5, 1], { x: 0, y: 150 }, { x: 0, y: MM_H });
  c.drawRect(Skia.XYWHRect(0, 150, MM_W, MM_H - 150), table);

  // The sheet, with its shadow.
  const sheet = pathFrom(scene.sheet);
  const shadow = Skia.Paint();
  shadow.setAntiAlias(true);
  shadow.setColor(Skia.Color('rgba(0,0,0,0.5)'));
  shadow.setMaskFilter(Skia.MaskFilter.MakeBlur(0, 5));
  c.save();
  c.translate(0, 3);
  c.drawPath(sheet, shadow);
  c.restore();
  c.drawPath(sheet, paintOf(['#615d54', '#514e48', '#33322e'], [0, 0.42, 1], { x: 60, y: 180 }, { x: 300, y: 420 }));
  const edge = Skia.Paint();
  edge.setAntiAlias(true);
  edge.setStyle(PaintStyle.Stroke);
  edge.setStrokeWidth(0.9);
  edge.setColor(Skia.Color('rgba(255,246,228,0.20)'));
  c.drawPath(sheet, edge);

  // The printed smear.
  for (const s of scene.print) {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(`rgb(${Math.round(s.color[0])},${Math.round(s.color[1])},${Math.round(s.color[2])})`));
    c.drawPath(pathFrom(s.pts, s.hole), paint);
  }

  // Contact shadow under the cylinder.
  const contact = Skia.Paint();
  contact.setAntiAlias(true);
  contact.setShader(
    Skia.Shader.MakeRadialGradient(
      { x: scene.contact.x, y: scene.contact.y },
      scene.contact.r,
      [Skia.Color('rgba(0,0,0,0.62)'), Skia.Color('rgba(0,0,0,0.28)'), Skia.Color('rgba(0,0,0,0)')],
      [0, 0.5, 1],
      TileMode.Clamp,
    ),
  );
  const oval = Skia.Path.Make();
  oval.addOval(Skia.XYWHRect(scene.contact.x - scene.contact.r, scene.contact.y - scene.contact.r * 0.4, scene.contact.r * 2, scene.contact.r * 0.8));
  c.drawPath(oval, contact);

  // The mirror itself.
  if (image) c.drawImage(image, scene.mirror.x0, scene.mirror.y0);

  // The cap.
  const cap = Skia.Path.Make();
  cap.addOval(Skia.XYWHRect(scene.cap.cx - scene.cap.rx, scene.cap.cy - scene.cap.ry, scene.cap.rx * 2, scene.cap.ry * 2));
  const capPaint = Skia.Paint();
  capPaint.setAntiAlias(true);
  capPaint.setShader(
    Skia.Shader.MakeRadialGradient(
      { x: scene.cap.cx, y: scene.cap.cy - scene.cap.ry * 0.22 },
      Math.max(0.6, scene.cap.rx),
      [Skia.Color('#aab6c8'), Skia.Color('#7d899b'), Skia.Color('#333a46')],
      [0, 0.55, 1],
      TileMode.Clamp,
    ),
  );
  c.drawPath(cap, capPaint);
  const capEdge = Skia.Paint();
  capEdge.setAntiAlias(true);
  capEdge.setStyle(PaintStyle.Stroke);
  capEdge.setStrokeWidth(0.9);
  capEdge.setColor(Skia.Color('rgba(226,236,250,0.38)'));
  c.drawPath(cap, capEdge);
}

export function AnamorphicMirror({ size, paused = false, showControls = true, reducedMotion, style }: AnamorphicMirrorProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / MM_W) : Math.min(1, available / MM_W));
  const sim = useRef<MirrorState>(createMirror());
  const table = useRef<PrintTable | null>(null);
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

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce) };

  useEffect(() => {
    table.current = mmBakePrint(MARK, 256);
    let raf = 0;
    let last = 0;
    let alive = true;
    let imgKey = '';
    let img: SkImageType | null = null;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) stepMirror(s, dt * (live.current.reduce ? 0.6 : 1));
      const scene = mmScene(s, table.current as PrintTable);
      const key = `${s.cyl.x.toFixed(2)}|${s.cyl.z.toFixed(2)}`;
      if (key !== imgKey) {
        imgKey = key;
        img = Skia.Image.MakeImage(
          { width: scene.mirror.w, height: scene.mirror.h, colorType: Skia.ColorType.RGBA_8888, alphaType: Skia.AlphaType.Unpremul },
          new Uint8Array(scene.mirror.data.buffer),
          scene.mirror.w * 4,
        );
      }
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, MM_W, MM_H));
      drawScene(c, scene, img);
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const at = (x: number, y: number) => ({ x: x / scale, y: y / scale });

  return (
    <View style={[styles.root, style]} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
      <View
        style={{ width: MM_W * scale, height: MM_H * scale }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          const p = at(e.nativeEvent.locationX, e.nativeEvent.locationY);
          mmPick(sim.current, p.x, p.y);
        }}
        onResponderMove={(e) => {
          const p = at(e.nativeEvent.locationX, e.nativeEvent.locationY);
          mmDragTo(sim.current, p.x, p.y);
        }}
        onResponderRelease={() => mmRelease(sim.current)}
        onResponderTerminate={() => mmRelease(sim.current)}
        accessibilityLabel="An anamorphic mirror: a printed sheet on a table with a mirrored cylinder standing on it. Drag the cylinder onto the marked spot and the smear on the paper resolves into a picture in the mirror."
        accessibilityRole="image"
      >
        <Canvas style={{ width: MM_W * scale, height: MM_H * scale }}>
          {picture ? <Picture picture={picture} /> : null}
        </Canvas>
      </View>
      {showControls ? (
        <View style={styles.row}>
          <Pressable style={styles.button} onPress={() => mmReset(sim.current)} accessibilityRole="button" accessibilityLabel="Put the cylinder back on the mark">
            <Text style={styles.buttonText}>Reset</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={styles.caption}>
        The print on the sheet is the preimage of the picture under the cylinder&apos;s reflection. Drag the cylinder onto the mark and the smear reads as a picture in the mirror.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' },
  button: { borderWidth: 1, borderColor: '#3d4a63', borderRadius: 8, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  buttonText: { color: '#a9b8d6', fontSize: 12 },
  caption: { color: '#5d6b83', fontSize: 11, marginTop: 10, textAlign: 'center', maxWidth: 280 },
});
