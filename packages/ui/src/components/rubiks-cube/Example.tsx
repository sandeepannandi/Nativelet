import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { RubiksCube, type RubiksCubeProps } from "./RubiksCube";

export default function Example({ onFeedback }: { onFeedback?: RubiksCubeProps["onFeedback"] }) {
  const [slow, setSlow] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [scrambleTick, setScrambleTick] = useState(0);
  const [undoTick, setUndoTick] = useState(0);
  const [solveTick, setSolveTick] = useState(0);
  const [resetTick, setResetTick] = useState(0);
  const [moves, setMoves] = useState(0);
  const [solved, setSolved] = useState(true);
  const chip = (on: boolean) => ({
    paddingVertical: 9, paddingHorizontal: 13, borderRadius: 24, borderWidth: 1,
    backgroundColor: on ? "#315843" : "#eeeade", borderColor: on ? "#315843" : "#c7caba",
  });
  const text = (on: boolean) => ({ fontSize: 12, color: on ? "#fff" : "#315843", fontFamily: "Geist-Regular" });
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 14 }}>
      <RubiksCube
        slowMotion={slow}
        reducedMotion={reduce}
        scrambleTick={scrambleTick}
        undoTick={undoTick}
        solveTick={solveTick}
        resetTick={resetTick}
        onMove={(m, s) => { setMoves(m); setSolved(s); }}
        onFeedback={onFeedback}
      />
      <Text accessibilityLiveRegion="polite" style={{ fontSize: 15, color: "#1f3a2a", fontFamily: "Geist-Regular", minHeight: 20 }}>
        {solved ? (moves ? "Solved" : "Drag a face to turn a layer") : `${moves} moves`}
      </Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <Pressable accessibilityRole="button" onPress={() => setScrambleTick((v) => v + 1)} style={chip(false)}><Text style={text(false)}>Scramble</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => setUndoTick((v) => v + 1)} style={chip(false)}><Text style={text(false)}>Undo</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => setSolveTick((v) => v + 1)} style={chip(false)}><Text style={text(false)}>Solve</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => { setResetTick((v) => v + 1); setMoves(0); setSolved(true); }} style={chip(false)}><Text style={text(false)}>Reset</Text></Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: slow }} onPress={() => setSlow((v) => !v)} style={chip(slow)}><Text style={text(slow)}>Slow motion: {slow ? "on" : "off"}</Text></Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: reduce }} onPress={() => setReduce((v) => !v)} style={chip(reduce)}><Text style={text(reduce)}>Reduce motion: {reduce ? "on" : "off"}</Text></Pressable>
      </View>
    </View>
  );
}
