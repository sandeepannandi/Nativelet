# Rubik's Cube

A 3D cube you turn like a real one.

- Press a sticker and drag. The layer under your finger turns and follows it. Let go and it coasts on your release speed, then clicks onto the nearest quarter turn with a small overshoot.
- Press empty space and drag to turn the whole cube. It keeps spinning and slows down on its own.
- Built-in Scramble, Undo, Solve (replays your moves backwards) and Reset, driven by ticks from props.
- Each cubie is a rounded block lit by a key light, a fill light and an ambient term. Stickers are glossy rounded tiles with a hot spot that moves as the cube turns.
- Cubie positions and orientations are exact integers after each turn, so nothing drifts.

## Use

Copy `RubiksCube.tsx`, `cubeMath.ts` and `cubeDesign.ts` together and keep `LICENSE`. Needs `@shopify/react-native-skia` and `react-native-gesture-handler` (wrap the app in `GestureHandlerRootView`, the component already does for itself).

```tsx
<RubiksCube scrambleTick={n} undoTick={u} solveTick={s} resetTick={r} onMove={(moves, solved) => {}} onFeedback={(event) => {}} />
```

`onFeedback` events: `grab`, `tick` (a layer passes a quarter turn), `snap`, `scramble`, `solved`. Hook haptics there.

Honest limits: the picture is built on the JS thread with a painter's sort, so frame rate depends on the device; stickers reflect lights, not the room.
