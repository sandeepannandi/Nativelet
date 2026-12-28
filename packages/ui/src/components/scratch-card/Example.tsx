import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ScratchCard } from './ScratchCard';

export default function Example() {
  const [slow, setSlow] = useState(false);
  const [card, setCard] = useState(0);
  const [said, setSaid] = useState('Rub the foil strip.');
  return (
    <View style={styles.page}>
      <ScratchCard
        key={card}
        size={320}
        slowMotion={slow}
        onReveal={(code) => setSaid(`The code is ${code}.`)}
        onCopy={(code) => setSaid(`${code} copied.`)}
      />
      <View style={styles.row}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: slow }}
          accessibilityLabel="Slow motion"
          onPress={() => setSlow((v) => !v)}
          style={[styles.pill, slow && styles.pillOn]}
        >
          <Text style={styles.pillText}>Slow motion: {slow ? 'on' : 'off'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Start a new card" onPress={() => setCard((n) => n + 1)} style={styles.pill}>
          <Text style={styles.pillText}>New card</Text>
        </Pressable>
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.said}>
        {said}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', paddingVertical: 24 },
  row: { flexDirection: 'row', gap: 8, marginTop: 16 },
  pill: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: '#d6d1c4' },
  pillOn: { backgroundColor: '#e9e4d7' },
  pillText: { fontSize: 12, color: '#4a5058' },
  said: { marginTop: 12, fontSize: 12, color: '#7d848d' },
});
