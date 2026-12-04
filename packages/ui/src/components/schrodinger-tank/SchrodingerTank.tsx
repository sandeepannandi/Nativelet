import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { AlphaType, Canvas, ColorType, FilterMode, Group, Image, MipmapMode, Skia, type SkImage } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { LAYOUTS, LAYOUT_LABEL, SQ_N, SQ_SIZE, aimEnd, aimMove, aimStart, createTank, setLayout, stepTank, tankPixels, type Layout } from './schrodingerMath';

export type SchrodingerTankProps = {
  /** Barrier layout to start with. */
  layout?: Layout;
  /** Width of the tank in points. Default: fills the available width, up to 320. */
  size?: number;
  paused?: boolean;
  showControls?: boolean;
  reducedMotion?: boolean;
  slowMotion?: boolean;
  style?: ViewStyle;
};

export function SchrodingerTank({ layout = 'double', size, paused = false, showControls = true, reducedMotion, slowMotion = false, style }: SchrodingerTankProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / SQ_SIZE) : Math.min(1, available / SQ_SIZE));
  const sim = useRef(createTank(layout));
  const [image, setImage] = useState<SkImage | null>(null);
  const [mode, setMode] = useState<Layout>(layout);
  const [slow, setSlow] = useState(false);
  const [systemReduce, setSystemReduce] = useState(false);
  const latest = useRef({ reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused });
  latest.current = { reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused };

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (mounted) setSystemReduce(v); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduce);
    return () => { mounted = false; sub.remove(); };
  }, []);

  useEffect(() => {
    let alive = true, raf = 0, last = 0;
    const px = new Uint8ClampedArray(SQ_N * SQ_N * 4);
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      if (!latest.current.paused) stepTank(sim.current, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduce);
      tankPixels(sim.current, px);
      const data = Skia.Data.fromBytes(new Uint8Array(px.buffer.slice(0)));
      const img = Skia.Image.MakeImage({ width: SQ_N, height: SQ_N, alphaType: AlphaType.Opaque, colorType: ColorType.RGBA_8888 }, data, SQ_N * 4);
      if (img) setImage(img);
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  const pan = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin(e => { aimStart(sim.current, e.x / scale, e.y / scale); })
    .onUpdate(e => { aimMove(sim.current, e.x / scale, e.y / scale); })
    .onFinalize(() => { aimEnd(sim.current); });

  const pick = (l: Layout) => { setMode(l); setLayout(sim.current, l); };
  const w = SQ_SIZE * scale;
  return <GestureHandlerRootView onLayout={e => setAvailable(e.nativeEvent.layout.width)} style={[styles.root, style]}>
    <GestureDetector gesture={pan}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel="Quantum wavepacket tank. Press to place a packet and drag to set its momentum, release to fire it at the barrier. Colour is the phase, brightness is probability."
        accessibilityActions={[{ name: 'activate', label: 'Fire a new wavepacket' }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'activate') setLayout(sim.current, mode); }}
        style={[styles.panel, { width: w, height: w }]}>
        <Canvas style={{ width: w, height: w }}><Group transform={[{ scale: w / SQ_N }]}>{image ? <Image image={image} x={0} y={0} width={SQ_N} height={SQ_N} fit="fill" sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.None }} /> : null}</Group></Canvas>
      </View>
    </GestureDetector>
    {showControls ? <View style={styles.controls}>
      {LAYOUTS.map(l => <Pressable key={l} accessibilityRole="button" accessibilityState={{ selected: mode === l }} onPress={() => pick(l)} style={[styles.button, mode === l && styles.active]}><Text style={styles.label}>{LAYOUT_LABEL[l]}</Text></Pressable>)}
      <Pressable accessibilityRole="button" disabled={slowMotion} accessibilityState={{ selected: slowMotion || slow, disabled: slowMotion }} onPress={() => setSlow(v => !v)} style={[styles.button, (slowMotion || slow) && styles.active]}><Text style={styles.label}>Slow motion</Text></Pressable>
    </View> : null}
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', width: '100%' },
  panel: { borderRadius: 14, overflow: 'hidden', backgroundColor: '#07091a' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#3a4a8a' },
  active: { backgroundColor: '#1d2750' },
  label: { fontSize: 12, color: '#c8d2ff' },
});
