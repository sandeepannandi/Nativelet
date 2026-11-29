import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ClockworkGears, type ClockworkGearsProps } from "./ClockworkGears";

export default function Example({ onFeedback }: { onFeedback?: ClockworkGearsProps["onFeedback"] }) {
  const [slow, setSlow] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [free, setFree] = useState(false);
  const [resetTick, setResetTick] = useState(0);
  const [kickTick, setKickTick] = useState(0);
  const [wind, setWind] = useState(0.55);
  const [ticking, setTicking] = useState(true);
  const chip = (on: boolean) => ({
    paddingVertical: 9, paddingHorizontal: 13, borderRadius: 24, borderWidth: 1,
    backgroundColor: on ? "#315843" : "#eeeade", borderColor: on ? "#315843" : "#c7caba",
  });
  const text = (on: boolean) => ({ fontSize: 12, color: on ? "#fff" : "#315843", fontFamily: "Geist-Regular" });
  const pct = Math.round(wind * 100);
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 14 }}>
      <ClockworkGears
        slowMotion={slow}
        reducedMotion={reduce}
        freeRun={free}
        resetTick={resetTick}
        kickTick={kickTick}
        onStatus={(wd, t) => { setWind(wd); setTicking(t); }}
        onFeedback={onFeedback}
      />
      <Text accessibilityLiveRegion="polite" style={{ fontSize: 15, color: "#1f3a2a", fontFamily: "Geist-Regular", minHeight: 20 }}>
        {free ? `Free run, spring ${pct}%` : ticking ? `Ticking, spring ${pct}%` : pct < 3 ? "Spring spent. Drag the crown to wind" : "Stopped. Kick the balance"}
      </Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <Pressable accessibilityRole="button" onPress={() => setKickTick((v) => v + 1)} style={chip(false)}><Text style={text(false)}>Kick balance</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => { setResetTick((v) => v + 1); setFree(false); }} style={chip(false)}><Text style={text(false)}>Rewind</Text></Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: free }} onPress={() => setFree((v) => !v)} style={chip(free)}><Text style={text(free)}>Free run: {free ? "on" : "off"}</Text></Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: slow }} onPress={() => setSlow((v) => !v)} style={chip(slow)}><Text style={text(slow)}>Slow motion: {slow ? "on" : "off"}</Text></Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: reduce }} onPress={() => setReduce((v) => !v)} style={chip(reduce)}><Text style={text(reduce)}>Reduce motion: {reduce ? "on" : "off"}</Text></Pressable>
      </View>
    </View>
  );
}
