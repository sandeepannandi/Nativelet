import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { BlurStyle, Canvas, FillType, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPicture, type SkShader } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  GT_H,
  GT_W,
  gtCreate,
  gtDescribe,
  gtNudgeTemp,
  gtOnScale,
  gtReading,
  gtScene,
  gtSetTemp,
  gtStep,
  gtYToTemp,
  type GtGrad,
  type GtMark,
} from './galileoMath';

export type { GtSim } from './galileoMath';
export { GT_TAGS, gtLiquidDensity, gtReadingAt, gtTempToY } from './galileoMath';

export type GalileoThermometerProps = {
  /** Width of the instrument in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Hold the room at one temperature. Leave it out and the knob sets it. */
  temperature?: number;
  /** Called with the new temperature whenever the knob moves. */
  onTemperatureChange?: (temperature: number) => void;
  /** Stop the clock and leave the bulbs where they are. */
  paused?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

const shaders = new WeakMap<GtGrad, SkShader>();

function skColor(v: string) {
  try {
    return Skia.Color(v);
  } catch {
    return Skia.Color('rgba(0,0,0,1)');
  }
}

function makeShader(g: GtGrad) {
  const cached = shaders.get(g);
  if (cached) return cached;
  const colors = g.stops.map((s) => skColor(s[1]));
  const pos = g.stops.map((s) => s[0]);
  const shader = g.radial
    ? Skia.Shader.MakeRadialGradient({ x: g.x0, y: g.y0 }, g.radius ?? 1, colors, pos, TileMode.Clamp)
    : Skia.Shader.MakeLinearGradient({ x: g.x0, y: g.y0 }, { x: g.x1 ?? g.x0, y: g.y1 ?? g.y0 }, colors, pos, TileMode.Clamp);
  if (shader) shaders.set(g, shader);
  return shader;
}

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

const svgPaths = new Map<string, ReturnType<typeof Skia.Path.Make> | null>();
function svgPath(d: string) {
  if (!svgPaths.has(d)) svgPaths.set(d, Skia.Path.MakeFromSVGString(d));
  return svgPaths.get(d) ?? null;
}

/** Draw one mark's geometry with a given paint. */
function geometry(c: Rec, m: GtMark, paint: ReturnType<typeof Skia.Paint>) {
  if (m.k === 'rect') {
    c.drawRRect(Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), m.r ?? 0, m.r ?? 0), paint);
  } else if (m.k === 'circ') {
    c.drawCircle(m.x, m.y, m.r, paint);
  } else if (m.k === 'path') {
    const p = svgPath(m.d);
    if (p) c.drawPath(p, paint);
  } else if (m.k === 'poly') {
    const p = Skia.Path.Make();
    for (let i = 0; i < m.pts.length; i += 2) {
      if (i === 0) p.moveTo(m.pts[i], m.pts[i + 1]);
      else p.lineTo(m.pts[i], m.pts[i + 1]);
    }
    if (!m.stroke) p.close();
    if (m.stroke) p.setFillType(FillType.Winding);
    c.drawPath(p, paint);
  }
}

function drawMark(c: Rec, m: GtMark) {
  if (m.k === 'group') {
    c.save();
    c.concat(Skia.Matrix([m.m[0], m.m[2], m.m[4], m.m[1], m.m[3], m.m[5], 0, 0, 1]));
    for (const child of m.marks) drawMark(c, child);
    c.restore();
    return;
  }
  // A soft shadow first, drawn as the same geometry with a blurred paint.
  if (m.shadow) {
    const sp = Skia.Paint();
    sp.setAntiAlias(true);
    sp.setColor(skColor(m.shadow.color));
    sp.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, Math.max(0.6, m.shadow.blur / 2)));
    c.save();
    c.translate(m.shadow.dx, m.shadow.dy);
    geometry(c, m, sp);
    c.restore();
  }
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  if (m.fill && typeof m.fill === 'object') paint.setShader(makeShader(m.fill));
  else paint.setColor(skColor((typeof m.fill === 'string' ? m.fill : undefined) ?? m.stroke ?? '#000000'));
  if (m.alpha != null) paint.setAlphaf(m.alpha);
  if (m.stroke) {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(m.sw ?? 1);
    paint.setStrokeCap(m.cap === 'round' ? StrokeCap.Round : StrokeCap.Butt);
    paint.setStrokeJoin(StrokeJoin.Round);
  } else paint.setStyle(PaintStyle.Fill);
  geometry(c, m, paint);
}

export function GalileoThermometer({ size, temperature, onTemperatureChange, paused = false, reducedMotion, style }: GalileoThermometerProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / GT_W) : Math.min(1, available / GT_W));
  const sim = useRef(gtCreate(temperature ?? 21));
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [reading, setReading] = useState(() => gtReading(sim.current));
  const [room, setRoom] = useState(() => sim.current.temp);
  const [systemReduce, setSystemReduce] = useState(false);
  const live = useRef({ paused, reduce: false, temperature });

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

  live.current = { paused, reduce: !!(reducedMotion ?? systemReduce), temperature };

  useEffect(() => {
    if (temperature == null) return;
    gtSetTemp(sim.current, temperature);
  }, [temperature]);

  useEffect(() => {
    const bounds = Skia.XYWHRect(0, 0, GT_W, GT_H);
    let raf = 0;
    let last = 0;
    let alive = true;
    let tick = 0;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const step = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      if (!live.current.paused) gtStep(s, live.current.reduce ? step * 0.35 : step);
      const scene = gtScene(s);
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(bounds);
      for (const m of scene.marks) drawMark(c, m);
      setPicture(rec.finishRecordingAsPicture());
      if (++tick % 12 === 0) {
        setReading(scene.reading);
        setRoom(s.temp);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  const setFromPointer = (x: number, y: number) => {
    const s = sim.current;
    gtSetTemp(s, gtYToTemp(y));
    onTemperatureChange?.(s.temp);
  };

  const gesture = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      if (!gtOnScale(e.x / scale, e.y / scale)) return;
      sim.current.dragging = true;
      setFromPointer(e.x / scale, e.y / scale);
    })
    .onUpdate((e) => {
      if (!sim.current.dragging) return;
      setFromPointer(e.x / scale, e.y / scale);
    })
    .onFinalize(() => {
      sim.current.dragging = false;
    });

  const readout = reading == null ? 'No bulb afloat' : `${reading} °C`;
  const said = gtDescribe(sim.current);

  return (
    <GestureHandlerRootView style={style}>
      <View style={styles.root} onLayout={(e) => setAvailable(e.nativeEvent.layout.width - 32)}>
        <GestureDetector gesture={gesture}>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="A Galileo thermometer: a sealed glass cylinder of clear spirit with six tagged bulbs of graded density in it. Drag the brass knob on the scale to set the room from 15 to 25 degrees; the bulbs rise and sink one at a time as the spirit's density changes, and the coldest bulb still afloat is the reading. Each bulb carries the temperature at which it crosses."
            accessibilityValue={{ text: `${readout}, room at ${room.toFixed(1)} degrees` }}
            accessibilityActions={[{ name: 'increment', label: 'Warmer' }, { name: 'decrement', label: 'Cooler' }]}
            onAccessibilityAction={(e) => {
              const s = sim.current;
              gtNudgeTemp(s, e.nativeEvent.actionName === 'increment' ? 0.5 : -0.5);
              onTemperatureChange?.(s.temp);
            }}
          >
            <Canvas style={{ width: GT_W * scale, height: GT_H * scale, borderRadius: 18 * scale }}>
              {picture ? <Picture picture={picture} /> : null}
            </Canvas>
          </View>
        </GestureDetector>
        <View style={styles.readout}>
          <Text style={styles.value}>{readout}</Text>
          <Text style={styles.label}>reading · room at {room.toFixed(1)} °C</Text>
          <Text style={styles.said} accessibilityLiveRegion="polite">{said}</Text>
        </View>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  readout: { alignItems: 'center', marginTop: 10 },
  value: { color: '#2f3a33', fontSize: 26, fontWeight: '600' },
  label: { color: '#6c7a70', fontSize: 12, marginTop: 2 },
  said: { color: '#8a968c', fontSize: 11, marginTop: 4, textAlign: 'center', maxWidth: 280 },
});

export default GalileoThermometer;
