import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPicture } from '@shopify/react-native-skia';
import {
  SD_DEFAULTS,
  SD_H,
  SD_W,
  sdInit,
  sdRelease,
  sdReset,
  sdScene,
  sdStep,
  type Fill,
  type SdMark,
  type SdOptions,
  type SdState,
} from './slinkyMath';

export type { SdOptions } from './slinkyMath';
export { SD_DEFAULTS } from './slinkyMath';

export type SlinkyDropProps = {
  /** Coils, stiffness and gravity. Any subset, changeable while it hangs. */
  options?: Partial<SdOptions>;
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the physics. */
  paused?: boolean;
  /** Show the let go button and the caption. Default true. */
  showControls?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

/** Point a paint at a fill: a flat colour, or a linear or radial gradient. */
function setFill(paint: ReturnType<typeof Skia.Paint>, fill: Fill | undefined) {
  if (!fill) return;
  if (typeof fill === 'string') {
    paint.setColor(Skia.Color(fill));
    return;
  }
  const colors = fill.stops.map((s) => Skia.Color(s[1]));
  const pos = fill.stops.map((s) => s[0]);
  paint.setShader(
    'rad' in fill
      ? Skia.Shader.MakeRadialGradient({ x: fill.rad[0], y: fill.rad[1] }, fill.rad[2], colors, pos, TileMode.Clamp)
      : Skia.Shader.MakeLinearGradient(
          { x: fill.lin[0], y: fill.lin[1] },
          { x: fill.lin[2], y: fill.lin[3] },
          colors,
          pos,
          TileMode.Clamp,
        ),
  );
}

function drawMark(c: Rec, m: SdMark) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (m.k === 'poly') {
    setFill(paint, m.fill);
    paint.setStyle(PaintStyle.Fill);
    const p = Skia.Path.Make();
    m.pts.forEach((pt, i) => (i ? p.lineTo(pt.x, pt.y) : p.moveTo(pt.x, pt.y)));
    p.close();
    c.drawPath(p, paint);
    p.dispose();
    paint.dispose();
    return;
  }
  if (m.k === 'line') {
    paint.setColor(Skia.Color(m.color));
    if (m.alpha != null) paint.setAlphaf(m.alpha);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.w);
    paint.setStrokeCap(StrokeCap.Round);
    c.drawLine(m.a.x, m.a.y, m.b.x, m.b.y, paint);
    paint.dispose();
    return;
  }
  const p = Skia.Path.MakeFromSVGString(m.d);
  if (!p) {
    paint.dispose();
    return;
  }
  if (m.stroke) {
    setFill(paint, m.stroke);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.sw ?? 1);
    paint.setStrokeCap(StrokeCap.Round);
    c.drawPath(p, paint);
  } else if (m.fill) {
    setFill(paint, m.fill);
    paint.setStyle(PaintStyle.Fill);
    p.setFillType(FillType.Winding);
    c.drawPath(p, paint);
  }
  p.dispose();
  paint.dispose();
}

export function SlinkyDrop({ options, size, paused = false, showControls = true, reducedMotion, style }: SlinkyDropProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / SD_W) : Math.min(1, available / SD_W));
  const sim = useRef<SdState>(sdInit(options));
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [hanging, setHanging] = useState(true);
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
      if (!live.current.paused) sdStep(s, dt * (live.current.reduce ? 0.5 : 1));
      const scene = sdScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, SD_W, SD_H));
      for (const m of scene.marks) drawMark(c, m);
      setPicture(rec.finishRecordingAsPicture());
      setHanging((was) => (was === s.held ? was : s.held));
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <View style={[styles.root, style]} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
      <View style={{ width: SD_W * scale, height: SD_H * scale }}>
        <Canvas style={{ width: SD_W * scale, height: SD_H * scale }}>
          {picture ? <Picture picture={picture} /> : null}
        </Canvas>
      </View>
      {showControls ? (
        <View style={styles.row}>
          <Pressable
            style={styles.button}
            onPress={() => (sim.current.held ? sdRelease(sim.current) : sdReset(sim.current))}
            accessibilityRole="button"
            accessibilityLabel={hanging ? 'Let go of the slinky' : 'Hang the slinky back up'}
          >
            <Text style={styles.buttonText}>{hanging ? 'Let go' : 'Hang it again'}</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={styles.caption}>
        A slinky hangs from a hook by its top coil. Let go and the bottom does not fall: it hangs there while the collapse runs down the
        coil, and only then does the whole thing fold up and drop.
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
