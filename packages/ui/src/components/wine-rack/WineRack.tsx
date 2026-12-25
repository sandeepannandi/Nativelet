import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, PaintStyle, Picture, Skia, StrokeCap, TileMode, useTypeface, type SkFont, type SkPicture } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  WR_H,
  WR_W,
  wrDrag,
  wrGrab,
  wrHover,
  wrInit,
  wrRelease,
  wrReset,
  wrScene,
  wrStep,
  type Fill,
  type Mark,
  type WrState,
} from './rackMath';

export type WineRackProps = {
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the bottles. */
  paused?: boolean;
  /** Show the reset button and the caption. Default true. */
  showControls?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function paintFor(fill: Fill) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (typeof fill === 'string') {
    paint.setColor(Skia.Color(fill));
  } else if ('lin' in fill) {
    paint.setShader(
      Skia.Shader.MakeLinearGradient(
        { x: fill.lin[0], y: fill.lin[1] },
        { x: fill.lin[2], y: fill.lin[3] },
        fill.stops.map((s) => Skia.Color(s[1])),
        fill.stops.map((s) => s[0]),
        TileMode.Clamp,
      ),
    );
  } else {
    paint.setShader(
      Skia.Shader.MakeRadialGradient(
        { x: fill.rad[0], y: fill.rad[1] },
        fill.rad[2],
        fill.stops.map((s) => Skia.Color(s[1])),
        fill.stops.map((s) => s[0]),
        TileMode.Clamp,
      ),
    );
  }
  return paint;
}

/** Paint one draw-list entry into the recorder. */
function paint(c: Rec, m: Mark, font: (size: number, weight?: number) => ReturnType<typeof Skia.Font> | null) {
  if (m.k === 'text') {
    const f = font(m.size, m.weight);
    if (!f) return;
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(Skia.Color(m.color));
    if (m.alpha != null) p.setAlphaf(m.alpha);
    const w = f.getTextWidth(m.text);
    c.save();
    c.translate(m.x, m.y);
    if (m.rot) c.rotate((m.rot * 180) / Math.PI, 0, 0);
    c.drawText(m.text, m.align === 'center' ? -w / 2 : m.align === 'right' ? -w : 0, 0, p, f);
    c.restore();
    p.dispose();
    return;
  }
  if (m.k === 'line') {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setStyle(PaintStyle.Stroke);
    p.setStrokeWidth(m.w);
    p.setStrokeCap(StrokeCap.Round);
    p.setColor(Skia.Color(m.color));
    if (m.alpha != null) p.setAlphaf(m.alpha);
    c.drawLine(m.a.x, m.a.y, m.b.x, m.b.y, p);
    p.dispose();
    return;
  }
  const p = paintFor(m.fill);
  p.setStyle(PaintStyle.Fill);
  if (m.alpha != null) p.setAlphaf(m.alpha);
  if (m.k === 'circ') {
    c.drawCircle(m.c.x, m.c.y, m.r, p);
    p.dispose();
    return;
  }
  const path = Skia.Path.Make();
  m.pts.forEach((q, i) => (i ? path.lineTo(q.x, q.y) : path.moveTo(q.x, q.y)));
  path.close();
  path.setFillType(FillType.Winding);
  c.drawPath(path, p);
  p.dispose();
  path.dispose();
}

export function WineRack({ size, paused = false, showControls = true, reducedMotion, style }: WineRackProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / WR_W) : Math.min(1, available / WR_W));
  const regular = useTypeface(require('./fonts/CrimsonText-Regular.ttf'));
  const semibold = useTypeface(require('./fonts/CrimsonText-SemiBold.ttf'));
  const bold = useTypeface(require('./fonts/CrimsonText-Bold.ttf'));
  const sim = useRef<WrState>(wrInit());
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
    let raf = 0;
    let last = 0;
    let alive = true;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) wrStep(s, dt * (live.current.reduce ? 0.6 : 1));
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, WR_W, WR_H));
      const cache = new Map<string, SkFont>();
      const font = (px: number, weight?: number) => {
        const key = `${weight ?? 400}:${px.toFixed(2)}`;
        let f = cache.get(key);
        if (!f) {
          const face = weight && weight >= 700 ? bold ?? semibold ?? regular : weight && weight >= 600 ? semibold ?? regular : regular;
          if (!face) return null;
          f = Skia.Font(face, px);
          cache.set(key, f);
        }
        return f;
      };
      for (const m of wrScene(s)) paint(c, m, font);
      setPicture(rec.finishRecordingAsPicture());
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [regular, semibold, bold]);

  const at = (x: number, y: number) => ({ x: x / scale, y: y / scale });

  // Press a bottle and drag down: the bottle rolls out of its cradle, and the
  // label comes round to face you as it turns. Push back and it settles in.
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => {
      const p = at(e.x, e.y);
      wrGrab(sim.current, p.x, p.y);
    })
    .onUpdate((e) => {
      const p = at(e.x, e.y);
      if (sim.current.held >= 0) wrDrag(sim.current, p.x, p.y, 1 / 60);
      else wrHover(sim.current, p.x, p.y);
    })
    .onFinalize(() => wrRelease(sim.current));

  return (
    <View style={[styles.root, style]} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
      <GestureDetector gesture={pan}>
        <View
          style={{ width: WR_W * scale, height: WR_H * scale }}
          accessible
          accessibilityRole="image"
          accessibilityLabel="A wooden cellar rack of three bottles lying in shaped cradles. Drag a bottle down and it rolls out of its cradle, turning until its printed label faces you; push it back and it settles into the notch."
        >
          <Canvas style={{ width: WR_W * scale, height: WR_H * scale }}>
            {picture ? <Picture picture={picture} /> : null}
          </Canvas>
        </View>
      </GestureDetector>
      {showControls ? (
        <View style={styles.row}>
          <Pressable style={styles.button} onPress={() => wrReset(sim.current)} accessibilityRole="button" accessibilityLabel="Put the bottles back in their cradles">
            <Text style={styles.buttonText}>Reset</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={styles.caption}>
        Three bottles in a wooden cellar rack. Drag one down and it rolls out of its cradle and turns its label to you; push it back and it settles into the notch.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' },
  button: { borderWidth: 1, borderColor: '#6b4f2a', borderRadius: 8, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  buttonText: { color: '#6b4f2a', fontSize: 12 },
  caption: { color: '#6d5b45', fontSize: 11, marginTop: 10, textAlign: 'center', maxWidth: 280 },
});
