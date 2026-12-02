import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LavaLamp, LAVA_PRESETS, type LavaOptions } from './LavaLamp';

type NumKey = 'heat' | 'maxBlobs' | 'blobSize' | 'speed' | 'viscosity' | 'waxAmount' | 'glow';
const ROWS: { key: NumKey; label: string; step: number; min: number; max: number }[] = [
  { key: 'heat', label: 'Heat', step: 0.1, min: 0, max: 1 },
  { key: 'maxBlobs', label: 'Blobs', step: 1, min: 2, max: 14 },
  { key: 'blobSize', label: 'Blob size', step: 0.1, min: 0.5, max: 1.8 },
  { key: 'speed', label: 'Speed', step: 0.25, min: 0.25, max: 3 },
  { key: 'viscosity', label: 'Thickness', step: 0.2, min: 0.4, max: 2.5 },
  { key: 'waxAmount', label: 'Wax', step: 0.1, min: 0.5, max: 1.6 },
  { key: 'glow', label: 'Glow', step: 0.25, min: 0, max: 1.5 },
];

export default function Example() {
  const [o, setO] = useState<Partial<LavaOptions>>({ heat: 0.6, maxBlobs: 9, blobSize: 1, speed: 1, viscosity: 1, waxAmount: 1, glow: 1 });
  const bump = (k: NumKey, d: number, min: number, max: number) => setO(p => ({ ...p, [k]: Math.round(Math.max(min, Math.min(max, (p[k] ?? 1) + d)) * 100) / 100 }));
  return <View style={styles.root}>
    <LavaLamp options={o} />
    <View style={styles.row}>{Object.keys(LAVA_PRESETS).map(n => <Pressable key={n} accessibilityRole="button" onPress={() => setO(p => ({ ...p, ...LAVA_PRESETS[n] }))} style={styles.chip}><Text style={styles.label}>{n}</Text></Pressable>)}</View>
    {ROWS.map(r => <View key={r.key} style={styles.row}>
      <Text style={[styles.label, styles.name]}>{r.label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Less ${r.label}`} onPress={() => bump(r.key, -r.step, r.min, r.max)} style={styles.step}><Text style={styles.label}>-</Text></Pressable>
      <Text style={[styles.label, styles.value]}>{o[r.key]}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`More ${r.label}`} onPress={() => bump(r.key, r.step, r.min, r.max)} style={styles.step}><Text style={styles.label}>+</Text></Pressable>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  chip: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#d9b9c4' },
  step: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#d9b9c4' },
  name: { width: 80 }, value: { width: 40, textAlign: 'center' },
  label: { fontSize: 13, color: '#7a2a52' },
});
