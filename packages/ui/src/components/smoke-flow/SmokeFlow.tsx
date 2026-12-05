import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { AlphaType, Canvas, ColorType, FilterMode, Group, Image, MipmapMode, Skia, type SkImage } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SF_N, SF_SIZE, clearFlow, createFlow, flowSetOptions, stepFlow, flowPixels, stirEnd, stirMove, stirStart, type SmokeOptions } from './smokeMath';

export type { SmokeOptions } from './smokeMath';
export { SMOKE_DEFAULTS } from './smokeMath';

export type SmokeFlowProps = {
  /** Tune the smoke: ambient stream, buoyancy, fade, vorticity. Any subset, changeable while it runs. */
  options?: Partial<SmokeOptions>;
  /** Width of the scene in points. It keeps its square proportions. Default: fills the available width, up to 320. */
  size?: number;
  paused?: boolean;
  showControls?: boolean;
  reducedMotion?: boolean;
  slowMotion?: boolean;
  style?: ViewStyle;
};

export function SmokeFlow({ options, size, paused = false, showControls = true, reducedMotion, slowMotion = false, style }: SmokeFlowProps) {
  const windowWidth = useWindowDimensions().width;
  const [available, setAvailable] = useState(windowWidth - 32);
  const scale = Math.max(0.1, size ? Math.min(3, size / SF_SIZE) : Math.min(1, available / SF_SIZE));
  const sim = useRef(createFlow(options));
  const [image, setImage] = useState<SkImage | null>(null);
  const [slow, setSlow] = useState(false);
  const [systemReduce, setSystemReduce] = useState(false);
  const latest = useRef({ reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused });
  latest.current = { reduce: reducedMotion ?? systemReduce, slow: slowMotion || slow, paused };

  const optionsKey = JSON.stringify(options ?? {});
  useEffect(() => { flowSetOptions(sim.current, options ?? {}); }, [optionsKey]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (mounted) setSystemReduce(v); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduce);
    return () => { mounted = false; sub.remove(); };
  }, []);

  useEffect(() => {
    let alive = true, raf = 0, last = 0;
    const px = new Uint8ClampedArray(SF_N * SF_N * 4);
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
      if (!latest.current.paused) stepFlow(sim.current, dt * (latest.current.slow ? 0.25 : 1), latest.current.reduce);
      flowPixels(sim.current, px);
      const data = Skia.Data.fromBytes(new Uint8Array(px.buffer.slice(0)));
      const img = Skia.Image.MakeImage({ width: SF_N, height: SF_N, alphaType: AlphaType.Opaque, colorType: ColorType.RGBA_8888 }, data, SF_N * 4);
      if (img) setImage(img);
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  const pan = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin(e => { stirStart(sim.current, e.x / scale, e.y / scale); })
    .onUpdate(e => { stirMove(sim.current, e.x / scale, e.y / scale); })
    .onFinalize(() => { stirEnd(sim.current); });

  const w = SF_SIZE * scale;
  return <GestureHandlerRootView onLayout={e => setAvailable(e.nativeEvent.layout.width)} style={[styles.root, style]}>
    <GestureDetector gesture={pan}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel="Smoke panel. Drag through the smoke to stir it into vortices; the dye follows your finger and slowly rises and fades."
        accessibilityActions={[{ name: 'activate', label: 'Puff new smoke' }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'activate') { stirStart(sim.current, SF_SIZE / 2, SF_SIZE * 0.7); stirMove(sim.current, SF_SIZE / 2, SF_SIZE * 0.3); stirEnd(sim.current); } }}
        style={[styles.panel, { width: w, height: w }]}>
        <Canvas style={{ width: w, height: w }}><Group transform={[{ scale: w / SF_N }]}>{image ? <Image image={image} x={0} y={0} width={SF_N} height={SF_N} fit="fill" sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.None }} /> : null}</Group></Canvas>
      </View>
    </GestureDetector>
    {showControls ? <View style={styles.controls}>
      <Pressable accessibilityRole="button" onPress={() => clearFlow(sim.current)} style={styles.button}><Text style={styles.label}>Clear</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={slowMotion} accessibilityState={{ selected: slowMotion || slow, disabled: slowMotion }} onPress={() => setSlow(v => !v)} style={[styles.button, (slowMotion || slow) && styles.active]}><Text style={styles.label}>Slow motion</Text></Pressable>
    </View> : null}
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', width: '100%' },
  panel: { borderRadius: 14, overflow: 'hidden', backgroundColor: '#0b0d12' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#3d4457' },
  active: { backgroundColor: '#20263a' },
  label: { fontSize: 12, color: '#c9d2e8' },
});
