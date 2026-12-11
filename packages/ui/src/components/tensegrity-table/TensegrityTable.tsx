import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPicture } from '@shopify/react-native-skia';
import {
  TT_DEFAULTS,
  TT_H,
  TT_W,
  createTensegrity,
  stepTensegrity,
  ttDragScreen,
  ttPick,
  ttRelease,
  ttReset,
  ttScene,
  ttSetOptions,
  type TtMark,
  type TtOptions,
} from './tensegrityMath';

export type { TtOptions } from './tensegrityMath';
export { TT_DEFAULTS } from './tensegrityMath';

export type TensegrityTableProps = {
  /** Cord prestress, compliance and the studio floor. Any subset, changeable while it runs. */
  options?: Partial<TtOptions>;
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the physics. */
  paused?: boolean;
  /** Show the reset button and the caption. Default true. */
  showControls?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function makePath(d: string) {
  const p = Skia.Path.MakeFromSVGString(d);
  if (p) p.setFillType(FillType.EvenOdd);
  return p;
}

function drawMark(c: Rec, m: TtMark) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (m.op === 'lighter') paint.setBlendMode(Skia.BlendMode.Plus);
  if (m.fill && typeof m.fill === 'object') {
    const colors = m.fill.stops.map((s) => Skia.Color(s[1]));
    const pos = m.fill.stops.map((s) => s[0]);
    paint.setShader(
      'rad' in m.fill
        ? Skia.Shader.MakeRadialGradient({ x: m.fill.rad[0], y: m.fill.rad[1] }, m.fill.rad[2], colors, pos, TileMode.Clamp)
        : Skia.Shader.MakeLinearGradient(
            { x: m.fill.lin[0], y: m.fill.lin[1] },
            { x: m.fill.lin[2], y: m.fill.lin[3] },
            colors,
            pos,
            TileMode.Clamp,
          ),
    );
  } else if (m.fill) paint.setColor(Skia.Color(m.fill));
  else paint.setColor(Skia.Color('#000000'));
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  if (m.stroke) {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.sw ?? 1);
    if (m.cap === 'round') paint.setStrokeCap(StrokeCap.Round);
  } else paint.setStyle(PaintStyle.Fill);
  const p = makePath(m.d);
  if (p) c.drawPath(p, paint);
}

export function TensegrityTable({ options, size, paused = false, showControls = true, reducedMotion, style }: TensegrityTableProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / TT_W) : Math.min(1, available / TT_W));
  const sim = useRef(createTensegrity(options));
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

  useEffect(() => {
    if (options) ttSetOptions(sim.current, options);
  }, [options]);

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
      if (!live.current.paused) stepTensegrity(s, dt * (live.current.reduce ? 0.5 : 1));
      const scene = ttScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, TT_W, TT_H));
      for (const m of scene.marks) drawMark(c, m);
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
        style={{ width: TT_W * scale, height: TT_H * scale }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          const p = at(e.nativeEvent.locationX, e.nativeEvent.locationY);
          ttPick(sim.current, p.x, p.y);
        }}
        onResponderMove={(e) => {
          const p = at(e.nativeEvent.locationX, e.nativeEvent.locationY);
          ttDragScreen(sim.current, p.x, p.y);
        }}
        onResponderRelease={() => ttRelease(sim.current)}
        onResponderTerminate={() => ttRelease(sim.current)}
        accessibilityLabel="A tensegrity table: two platforms held apart by three struts in compression and nine cords in tension. Drag the top platform."
        accessibilityRole="image"
      >
        <Canvas style={{ width: TT_W * scale, height: TT_H * scale }}>
          {picture ? <Picture picture={picture} /> : null}
        </Canvas>
      </View>
      {showControls ? (
        <View style={styles.row}>
          <Pressable style={styles.button} onPress={() => ttReset(sim.current)} accessibilityRole="button" accessibilityLabel="Reset the table">
            <Text style={styles.buttonText}>Reset</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={styles.caption}>
        Three struts in compression, nine cords in tension. Nothing touches: the top platform floats, and every cord is already pulling at rest.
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
