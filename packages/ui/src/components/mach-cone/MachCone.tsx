import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, FillType, Group, PaintStyle, Picture, Skia, StrokeCap, TileMode, type SkPicture } from '@shopify/react-native-skia';
import {
  MC_DEFAULTS,
  MC_H,
  MC_PRESETS,
  MC_W,
  createMachCone,
  machReset,
  machScene,
  machSetOptions,
  machStats,
  stepMach,
  type McMark,
  type McOptions,
} from './machMath';

export type { McOptions } from './machMath';
export { MC_DEFAULTS, MC_PRESETS, MC_WAVE } from './machMath';

export type MachConeProps = {
  /** Speed in multiples of the wave speed, plus emission rate and memory. Any subset, changeable while it runs. */
  options?: Partial<McOptions>;
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the source. */
  paused?: boolean;
  /** Show the speed buttons and the cone readout. Default true. */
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

function drawMark(c: Rec, m: McMark) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (m.plus) paint.setBlendMode(Skia.BlendMode.Plus);
  if (m.grad) {
    const colors = m.grad.stops.map((s) => Skia.Color(s[1]));
    const pos = m.grad.stops.map((s) => s[0]);
    paint.setShader(
      m.grad.radial
        ? Skia.Shader.MakeRadialGradient({ x: m.grad.x0, y: m.grad.y0 }, m.grad.radius ?? 1, colors, pos, TileMode.Clamp)
        : Skia.Shader.MakeLinearGradient({ x: m.grad.x0, y: m.grad.y0 }, { x: m.grad.x1 ?? m.grad.x0, y: m.grad.y1 ?? m.grad.y0 }, colors, pos, TileMode.Clamp),
    );
  } else paint.setColor(Skia.Color(m.color ?? '#000000'));
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  if (m.stroke) {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.stroke);
    if (m.cap === 'round') paint.setStrokeCap(StrokeCap.Round);
  } else paint.setStyle(PaintStyle.Fill);
  if (m.rect) c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3]), m.rect[4], m.rect[4]), paint);
  else if (m.circ) c.drawCircle(m.circ[0], m.circ[1], m.circ[2], paint);
  else if (m.path) {
    const p = makePath(m.path);
    if (p) c.drawPath(p, paint);
  }
}

const SPEEDS = [
  { key: 'sub', label: '0.7c' },
  { key: 'sonic', label: '1.1c' },
  { key: 'super', label: '1.8c' },
  { key: 'fast', label: '2.7c' },
] as const;

export function MachCone({ options, size, paused = false, showControls = true, reducedMotion, style }: MachConeProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / MC_W) : Math.min(1, available / MC_W));
  const sim = useRef(createMachCone(options));
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [mach, setMach] = useState(sim.current.options.mach);
  const [readout, setReadout] = useState({ mach: sim.current.machLive, cone: 0, theory: 0 });
  const [systemReduce, setSystemReduce] = useState(false);
  const live = useRef({ paused, reduce: false });
  const lastRead = useRef(0);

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
    if (options) {
      machSetOptions(sim.current, options);
      setMach(sim.current.options.mach);
    }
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
      if (!live.current.paused) stepMach(s, dt * (live.current.reduce ? 0.45 : 1));
      const scene = machScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, MC_W, MC_H));
      for (const m of scene.marks) drawMark(c, m);
      setPicture(rec.finishRecordingAsPicture());
      if (now - lastRead.current > 200) {
        lastRead.current = now;
        const live = machStats(s);
        setReadout({ mach: live.mach, cone: live.coneDeg, theory: live.theoryDeg });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const pick = (key: (typeof SPEEDS)[number]['key']) => {
    machSetOptions(sim.current, MC_PRESETS[key]);
    setMach(MC_PRESETS[key].mach ?? sim.current.options.mach);
  };

  return (
    <View style={[styles.root, style]} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`A source flying at Mach ${mach.toFixed(1)}, emitting wavefronts. Above the wave speed the fronts pile up into a shock cone of about ${readout.cone.toFixed(0)} degrees.`}
      >
        <Canvas style={{ width: MC_W * scale, height: MC_H * scale, borderRadius: 18 * scale }}>
          {picture ? <Picture picture={picture} /> : <Group />}
        </Canvas>
      </View>
      {showControls ? (
        <View style={styles.controls}>
          {SPEEDS.map((s) => (
            <Pressable
              key={s.key}
              accessibilityRole="button"
              accessibilityState={{ selected: Math.abs(mach - (MC_PRESETS[s.key].mach ?? 0)) < 1e-6 }}
              onPress={() => pick(s.key)}
              style={[styles.button, Math.abs(mach - (MC_PRESETS[s.key].mach ?? 0)) < 1e-6 ? styles.buttonOn : null]}
            >
              <Text style={styles.label}>{s.label}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => machReset(sim.current)} style={styles.button}>
            <Text style={styles.label}>Reset</Text>
          </Pressable>
        </View>
      ) : null}
      {showControls ? (
        <Text style={styles.readout}>
          Mach {readout.mach.toFixed(2)} · cone {readout.cone.toFixed(1)}° · asin(c/v) = {readout.theory.toFixed(1)}°
        </Text>
        <Text style={styles.caption}>Drawn in the source frame: the source holds still and the medium streams past it.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: '#3d4a63', borderRadius: 8 },
  buttonOn: { backgroundColor: '#1d2637' },
  label: { color: '#a9b8d6', fontSize: 12 },
  readout: { color: '#7f8fab', fontSize: 12, marginTop: 10 },
  caption: { color: '#5d6b83', fontSize: 11, marginTop: 4, textAlign: 'center', maxWidth: 280 },
});
