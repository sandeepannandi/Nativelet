import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { JengaTower, type JengaTowerProps } from "./JengaTower";

export default function Example({ onFeedback }: { onFeedback?: JengaTowerProps["onFeedback"] }) {
  const [slow, setSlow] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [resetTick, setResetTick] = useState(0);
  const [shakeTick, setShakeTick] = useState(0);
  const [removed, setRemoved] = useState(0);
  const [fell, setFell] = useState(false);
  const chip = (on: boolean) => ({
    paddingVertical: 9, paddingHorizontal: 13, borderRadius: 24, borderWidth: 1,
    backgroundColor: on ? "#315843" : "#eeeade", borderColor: on ? "#315843" : "#c7caba",
  });
  const text = (on: boolean) => ({ fontSize: 12, color: on ? "#fff" : "#315843", fontFamily: "Geist-Regular" });
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 14 }}>
      <JengaTower
        slowMotion={slow}
        reducedMotion={reduce}
        resetTick={resetTick}
        shakeTick={shakeTick}
        onStatus={(r, _h, f) => { setRemoved(r); setFell(f); }}
        onFeedback={onFeedback}
      />
      <Text accessibilityLiveRegion="polite" style={{ fontSize: 15, color: "#1f3a2a", fontFamily: "Geist-Regular", minHeight: 20 }}>
        {fell ? "The tower fell" : removed ? `${removed} block${removed === 1 ? "" : "s"} pulled out` : "Drag a block to pull it out"}
      </Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <Pressable accessibilityRole="button" onPress={() => { setResetTick((v) => v + 1); setRemoved(0); setFell(false); }} style={chip(false)}><Text style={text(false)}>New tower</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => setShakeTick((v) => v + 1)} style={chip(false)}><Text style={text(false)}>Bump table</Text></Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: slow }} onPress={() => setSlow((v) => !v)} style={chip(slow)}><Text style={text(slow)}>Slow motion: {slow ? "on" : "off"}</Text></Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: reduce }} onPress={() => setReduce((v) => !v)} style={chip(reduce)}><Text style={text(reduce)}>Reduce motion: {reduce ? "on" : "off"}</Text></Pressable>
      </View>
    </View>
  );
}
